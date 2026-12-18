// Spiel-Engine des Halbmond-Duells: Match mit mehreren Brettern, Draft der Wildcards, Zugfolge, Zeitablauf,
// Punkte und die privaten Sichten der Spieler. Die reinen Regeln (Punkte, Zyklen) stehen in rules.js,
// die Wildcard-Effekte in effects.js, die Brett- und Monatsdaten in maps.js und months.js.

import { shuffle } from '../../util.js';
import { getMonth, getWildcard } from './months.js';
import { getBoard } from './maps.js';
import { makeTopology, evaluatePlay, applyPlay, playableSlots, freeSlots, countOwned, addNeutrals } from './rules.js';
import { checkEffect, applyEffect, readyEffect, describeEffect, targetOf } from './effects.js';
import { isPhase, PHASE_COUNT } from './phases.js';
import { sanitize } from './config.js';

const NEXT_MS = 15000; // so lange wartet das Spiel am Brettende auf "Weiter"
const DRAFT_MIN_MS = 20000; // Mindestzeit für die Wildcard-Wahl, wenn eine Zugzeit eingestellt ist

const ok = () => ({ ok: true });

/** Die öffentlichen Angaben eines Monats für die Ansicht (ohne die Wildcards). */
function monthInfo(id) {
  const { name, fullMoon, palette, facts } = getMonth(id);
  return { id, name, fullMoon, palette, facts };
}
const fail = (error) => ({ ok: false, error });
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Welche Bretter (Monat, Nummer) das Match spielt, in dieser Reihenfolge. */
function planMatch(cfg, rng) {
  const n = cfg.boards;
  let months;
  if (cfg.month === 'mixed') months = shuffle(Array.from({ length: 12 }, (_, i) => i + 1), rng).slice(0, n);
  else {
    const m = cfg.month === 'random' ? 1 + Math.floor(rng() * 12) : cfg.month;
    months = Array(n).fill(m);
  }
  let indexes;
  if (cfg.boardOrder === 'descending') indexes = Array.from({ length: n }, (_, i) => 9 - i);
  else if (cfg.boardOrder === 'random') indexes = shuffle(Array.from({ length: 9 }, (_, i) => i + 1), rng).slice(0, n);
  else indexes = Array.from({ length: n }, (_, i) => i + 1);
  return months.map((month, i) => ({ month, index: indexes[i] }));
}

/**
 * Spiel-Engine für das Halbmond-Duell (läuft im Browser des Hosts). Zwei Spieler, ein Match aus mehreren
 * Brettern. Dieselbe Schnittstelle wie bei jedem Spiel: awaiting(), act(id, aktion), view(id), result(), tick(jetzt).
 *
 * Aktionen:
 *   { t: 'draft', ids: [id, id] }                      zwei Wildcards des Monats wählen (nur bei "Zwei aus vier")
 *   { t: 'wildcard', id, args? }                       Wildcard einsetzen (vor dem Legen)
 *   { t: 'play', card, slot, phase? }                  Handkarte (Index) auf ein freies Feld legen
 *   { t: 'next' }                                      am Brettende "Weiter"
 */
export class HalbmondEngine {
  constructor(cfg, seats, rng = Math.random, clock = Date.now) {
    this.cfg = sanitize(cfg);
    this.seats = seats;
    this.rng = rng;
    this.clock = clock;
    this.seq = 0;
    this.roundId = Math.floor(rng() * 1e9).toString(36);
    this.plan = planMatch(this.cfg, rng);
    this.first = this.cfg.first === 'random' ? Math.floor(rng() * 2) : 0;
    this.used = [new Set(), new Set()];
    this.picks = [null, null];
    this.cycleBonus = [0, 0];
    this.history = [];
    this.confirmed = [false, false];
    this.boardNo = -1;
    this.b = null;
    this.turn = null;
    this.last = null;
    this.lastWild = null;
    this.res = null;
    this.deadline = 0;
    this.timerTotal = 0;
    if (this.cfg.wildcards === 'draft') {
      this.phase = 'draft';
      this.armTimer();
    } else {
      this.startBoard(0);
    }
  }

  seatIndex(id) { return this.seats.findIndex((x) => x.id === id); }

  // ------------------------------------------------------------ Zeit

  armTimer() {
    let ms = 0;
    if (this.phase === 'play') ms = this.cfg.timer * 1000;
    else if (this.phase === 'draft' && this.cfg.timer > 0) ms = Math.max(this.cfg.timer * 1000, DRAFT_MIN_MS);
    else if (this.phase === 'boardOver') ms = NEXT_MS;
    this.timerTotal = ms;
    this.deadline = ms > 0 ? this.clock() + ms : 0;
  }

  // ------------------------------------------------------------ Aufbau eines Bretts

  startBoard(no) {
    const { cfg, rng } = this;
    const def = getBoard(this.plan[no].month, this.plan[no].index);
    const topo = makeTopology(def.slots.length, def.links);
    const cards = Array(def.slots.length).fill(null);
    if (cfg.neutral !== 'none') for (const nu of def.neutral) cards[nu.slot] = { phase: nu.phase, owner: -1, shield: false };
    if (cfg.neutral === 'extra') addNeutrals(topo, cards, Math.floor(cards.length / 3), rng);
    const free = cards.filter((c) => !c).length;
    const perPhase = Math.ceil((free + 2 * cfg.hand) / PHASE_COUNT) + 1;
    const deck = shuffle(Array.from({ length: perPhase * PHASE_COUNT }, (_, i) => i % PHASE_COUNT), rng);
    this.b = {
      def,
      topo,
      cards,
      locks: [],
      hands: [[], []],
      target: [cfg.hand, cfg.hand],
      deck,
      discard: [],
      perPhase,
      seen: Array(PHASE_COUNT).fill(0),
      pts: [0, 0],
      bonus: [0, 0],
      fx: [{ pairBonus: 0, stealPoints: false, peek: false }, { pairBonus: 0, stealPoints: false, peek: false }],
      start: (this.first + no) % 2,
    };
    for (let i = 0; i < cfg.hand; i++) {
      this.b.hands[0].push(this.drawCard());
      this.b.hands[1].push(this.drawCard());
    }
    this.boardNo = no;
    this.last = null;
    this.lastWild = null;
    this.phase = 'play';
    this.turn = { p: this.b.start, playsLeft: 1, played: 0, wildUsed: false, wildPhase: false, pending: null };
    this.armTimer();
  }

  /** Zieht die oberste Karte; ist der Stapel leer, wird der Ablagestapel gemischt (zur Not ein frischer Satz). */
  drawCard() {
    const b = this.b;
    if (!b.deck.length) {
      b.deck = b.discard.length
        ? shuffle(b.discard.splice(0), this.rng)
        : shuffle(Array.from({ length: PHASE_COUNT }, (_, i) => i), this.rng);
    }
    return b.deck.pop();
  }

  refill(p) {
    const b = this.b;
    while (b.hands[p].length < b.target[p]) b.hands[p].push(this.drawCard());
  }

  paramsFor(p) {
    const { cfg, b } = this;
    return { pairPhase: cfg.pairPhase, pairFull: cfg.pairFull, cycleMin: cfg.cycleMin, pairBonus: b.fx[p].pairBonus, cycleBonus: this.cycleBonus[p] };
  }

  /** Wildcards, die ein Spieler in dieser Phase des Matches zur Verfügung hat. */
  availIds(p) {
    if (this.cfg.wildcards === 'off') return [];
    if (this.cfg.wildcards === 'draft') return this.picks[p] || [];
    return getMonth(this.plan[Math.max(this.boardNo, 0)].month).wildcards.map((w) => w.id);
  }

  // ------------------------------------------------------------ Schnittstelle zum Hub

  awaiting() {
    if (this.phase === 'over') return [];
    if (this.phase === 'draft') return this.seats.filter((s, i) => !this.picks[i]).map((s) => s.id);
    if (this.phase === 'boardOver') return this.seats.filter((s, i) => !s.bot && !this.confirmed[i]).map((s) => s.id);
    return [this.seats[this.turn.p].id];
  }

  act(id, a) {
    try {
      return this.run(id, a);
    } catch (e) {
      return fail('Ungültige Aktion.');
    }
  }

  run(id, a) {
    if (this.phase === 'over') return fail('Das Spiel ist beendet.');
    const p = this.seatIndex(id);
    if (p < 0) return fail('Du spielst nicht mit.');
    if (!isObj(a)) return fail('Unbekannte Aktion.');
    switch (a.t) {
      case 'draft': return this.actDraft(p, a);
      case 'next': return this.actNext(p);
      case 'wildcard': return this.actWildcard(p, a);
      case 'play': return this.actPlay(p, a);
      default: return fail('Unbekannte Aktion.');
    }
  }

  tick(now = this.clock()) {
    if (this.phase === 'over') return false;
    if (this.phase === 'boardOver') {
      if (!this.allConfirmed() && !(this.deadline && now >= this.deadline)) return false;
      this.startBoard(this.boardNo + 1);
      return true;
    }
    if (!this.deadline || now < this.deadline) return false;
    if (this.phase === 'draft') {
      const options = getMonth(this.plan[0].month).wildcards.map((w) => w.id);
      for (let p = 0; p < 2; p++) if (!this.picks[p]) this.picks[p] = shuffle(options.slice(), this.rng).slice(0, 2);
      this.startBoard(0);
      return true;
    }
    this.timeoutMove();
    return true;
  }

  // ------------------------------------------------------------ Aktionen

  actDraft(p, a) {
    if (this.phase !== 'draft') return fail('Die Wildcards sind schon gewählt.');
    if (this.picks[p]) return fail('Du hast deine Wildcards schon gewählt.');
    const options = getMonth(this.plan[0].month).wildcards.map((w) => w.id);
    const ids = a.ids;
    if (!Array.isArray(ids) || ids.length !== 2 || ids[0] === ids[1] || !ids.every((x) => typeof x === 'string' && options.includes(x))) {
      return fail('Wähle zwei verschiedene Wildcards des Monats.');
    }
    this.picks[p] = ids.slice();
    if (this.picks[0] && this.picks[1]) this.startBoard(0);
    return ok();
  }

  allConfirmed() { return this.seats.every((s, i) => s.bot || this.confirmed[i]); }

  actNext(p) {
    if (this.phase !== 'boardOver') return fail('Gerade gibt es nichts zu bestätigen.');
    this.confirmed[p] = true;
    if (this.allConfirmed()) this.startBoard(this.boardNo + 1);
    return ok();
  }

  actWildcard(p, a) {
    if (this.phase !== 'play') return fail('Gerade wird nicht gespielt.');
    const t = this.turn;
    if (t.p !== p) return fail('Du bist nicht dran.');
    const wc = typeof a.id === 'string' ? getWildcard(a.id) : null;
    const args = isObj(a.args) ? a.args : {};
    if (t.pending) {
      if (!wc || wc.id !== t.pending.id) return fail('Beende zuerst die offene Wildcard.');
      if (args.card === undefined) return fail('Wähle eine Karte deines Gegners.');
      const e = checkEffect(this, p, wc, args);
      if (e) return fail(e);
      applyEffect(this, p, wc, args);
      t.pending = null;
      return ok();
    }
    if (t.played > 0) return fail('Wildcards setzt du vor dem Legen ein.');
    if (t.wildUsed) return fail('Du darfst nur eine Wildcard pro Zug einsetzen.');
    if (!wc || !this.availIds(p).includes(wc.id)) return fail('Diese Wildcard hast du nicht.');
    if (this.used[p].has(wc.id)) return fail('Diese Wildcard hast du schon eingesetzt.');
    const e = checkEffect(this, p, wc, args);
    if (e) return fail(e);
    this.used[p].add(wc.id);
    t.wildUsed = true;
    this.lastWild = { seq: ++this.seq, player: p, id: wc.id, name: wc.name, popup: wc.popup, effect: wc.effect };
    if (wc.effect === 'stealCard' && args.card === undefined) {
      t.pending = { id: wc.id };
      return ok();
    }
    applyEffect(this, p, wc, args);
    return ok();
  }

  actPlay(p, a) {
    if (this.phase !== 'play') return fail('Gerade wird nicht gespielt.');
    const t = this.turn;
    const b = this.b;
    if (t.p !== p) return fail('Du bist nicht dran.');
    if (t.pending) return fail('Wähle zuerst eine Karte deines Gegners.');
    if (!Number.isInteger(a.card) || a.card < 0 || a.card >= b.hands[p].length) return fail('Ungültige Handkarte.');
    if (!Number.isInteger(a.slot) || a.slot < 0 || a.slot >= b.cards.length) return fail('Ungültiges Feld.');
    if (b.cards[a.slot]) return fail('Dieses Feld ist schon belegt.');
    if (!playableSlots(b.cards, b.locks, p).includes(a.slot)) return fail('Dieses Feld ist gesperrt.');
    let phase = b.hands[p][a.card];
    if (a.phase !== undefined) {
      if (!t.wildPhase) return fail('Du darfst die Phase nicht wählen.');
      if (!isPhase(a.phase)) return fail('Ungültige Phase.');
      phase = a.phase;
    }
    this.doPlay(p, a.card, a.slot, phase, false);
    return ok();
  }

  /** Zug nach Ablauf der Zeit: offene Kartenwahl zufällig beenden, dann zufällig legen. */
  timeoutMove() {
    const { rng } = this;
    const t = this.turn;
    const p = t.p;
    const b = this.b;
    if (t.pending) {
      const wc = getWildcard(t.pending.id);
      applyEffect(this, p, wc, { card: Math.floor(rng() * b.hands[1 - p].length) });
      t.pending = null;
    }
    const ci = Math.floor(rng() * b.hands[p].length);
    const slots = playableSlots(b.cards, b.locks, p);
    this.doPlay(p, ci, slots[Math.floor(rng() * slots.length)], b.hands[p][ci], true);
  }

  // ------------------------------------------------------------ Legen, Zugende, Brettende

  doPlay(p, ci, slot, phase, timeout) {
    const { b, turn: t } = this;
    const o = 1 - p;
    const ev = evaluatePlay(b.topo, b.cards, slot, phase, p, this.paramsFor(p));
    const stolen = ev.takeover.filter((s) => b.cards[s].owner === o).length;
    const claimed = ev.takeover.length - stolen;
    const face = b.hands[p].splice(ci, 1)[0];
    b.seen[phase]++;
    applyPlay(b.cards, ev, p);
    b.locks = b.locks.filter((l) => l.slot !== slot); // ein belegtes Feld braucht keine Sperre mehr
    if (ev.cycle) this.cycleBonus[p] = 0;
    const to = b.fx[o].stealPoints ? o : p;
    b.pts[to] += ev.total;
    this.last = {
      seq: ++this.seq,
      player: p,
      slot,
      phase,
      wild: phase !== face,
      timeout,
      pairSlots: ev.pairSlots,
      fullSlots: ev.fullSlots,
      cycle: ev.cycle ? ev.cycle.slots : [],
      takeover: ev.takeover,
      stolen,
      claimed,
      points: { pair: ev.pairPts, full: ev.fullPts, cycle: ev.cyclePts, total: ev.total, to },
    };
    t.wildPhase = false;
    t.played++;
    t.playsLeft--;
    this.refill(p);
    if (!freeSlots(b.cards).length) { this.endBoard(); return; }
    if (t.playsLeft > 0) { this.armTimer(); return; }
    this.endTurn();
  }

  endTurn() {
    const b = this.b;
    const q = this.turn.p;
    for (const l of b.locks) if (l.by !== q) l.left--;
    b.locks = b.locks.filter((l) => l.left > 0);
    this.turn = { p: 1 - q, playsLeft: 1, played: 0, wildUsed: false, wildPhase: false, pending: null };
    this.armTimer();
  }

  endBoard() {
    const b = this.b;
    for (let p = 0; p < 2; p++) {
      b.bonus[p] = this.cfg.endBonus ? countOwned(b.cards, p) : 0;
      b.pts[p] += b.bonus[p];
    }
    b.locks = [];
    const winner = b.pts[0] > b.pts[1] ? 0 : b.pts[1] > b.pts[0] ? 1 : -1;
    this.history.push({ id: b.def.id, name: b.def.name, month: b.def.month, index: b.def.index, points: b.pts.slice(), bonus: b.bonus.slice(), winner });
    this.turn = null;
    if (this.boardNo + 1 >= this.plan.length) { this.finishMatch(); return; }
    this.phase = 'boardOver';
    this.confirmed = [false, false];
    this.armTimer();
  }

  totals() {
    const points = [0, 0];
    const won = [0, 0];
    for (const h of this.history) {
      points[0] += h.points[0];
      points[1] += h.points[1];
      if (h.winner >= 0) won[h.winner]++;
    }
    return { points, won };
  }

  finishMatch() {
    const { points, won } = this.totals();
    const cmp = (x, y) => (x > y ? 0 : y > x ? 1 : -1);
    const byBoards = this.cfg.matchWin === 'boards';
    const primary = byBoards ? cmp(won[0], won[1]) : cmp(points[0], points[1]);
    const w = primary >= 0 ? primary : byBoards ? cmp(points[0], points[1]) : cmp(won[0], won[1]);
    const decidedByBoards = byBoards === (primary >= 0);
    const [x, y] = w === 1 ? [1, 0] : [0, 1];
    const boardsText = won[x] + ' : ' + won[y] + ' Brettern';
    const pointsText = points[x] + ' : ' + points[y] + ' Punkten';
    if (w < 0) {
      this.res = { winners: [], draw: true, reason: 'Gleichstand nach Brettern (' + won[0] + ' : ' + won[1] + ') und Punkten (' + points[0] + ' : ' + points[1] + ').' };
    } else {
      this.res = {
        winners: [this.seats[w].id],
        draw: false,
        reason: this.seats[w].name + ' gewinnt das Match mit ' + (decidedByBoards ? boardsText + ' (Punkte ' + points[x] + ' : ' + points[y] + ')' : pointsText + ' (Bretter ' + won[x] + ' : ' + won[y] + ')') + '.',
      };
    }
    this.phase = 'over';
    this.deadline = 0;
    this.timerTotal = 0;
  }

  result() { return this.phase === 'over' ? this.res : null; }

  // ------------------------------------------------------------ Sicht eines Spielers

  /** Was dieser Spieler über seine Wildcards wissen darf und ob er sie gerade einsetzen kann. */
  wildcardViews(p) {
    const t = this.turn;
    const mine = this.phase === 'play' && t && t.p === p && !t.pending && !t.wildUsed && t.played === 0;
    return this.availIds(p).map((id) => {
      const wc = getWildcard(id);
      const used = this.used[p].has(id);
      const blocked = mine && !used ? readyEffect(this, p, wc) : null;
      return {
        id,
        name: wc.name,
        text: wc.text,
        popup: wc.popup,
        effect: wc.effect,
        params: wc.params,
        desc: describeEffect(wc.effect, wc.params),
        target: targetOf(wc),
        used,
        usable: !!mine && !used && !blocked,
        blocked: blocked || null,
      };
    });
  }

  /** Wildcards des Gegners: Namen und Wirkung sind öffentlich, ebenso ob sie schon benutzt wurden. */
  publicWildcards(p) {
    return this.availIds(p).map((id) => {
      const wc = getWildcard(id);
      return { id, name: wc.name, text: wc.text, effect: wc.effect, desc: describeEffect(wc.effect, wc.params), used: this.used[p].has(id) };
    });
  }

  /** Wirkende Effekte eines Spielers (für die Anzeige beider Seiten). */
  activeEffects(p) {
    const { b } = this;
    const out = [];
    const fx = b.fx[p];
    if (fx.pairBonus > 0) out.push({ effect: 'pairBonus', label: 'Paare +' + fx.pairBonus });
    if (fx.stealPoints) out.push({ effect: 'stealPoints', label: 'Punkte des Gegners' });
    if (fx.peek) out.push({ effect: 'peek', label: 'Sieht die Gegnerhand' });
    if (b.target[p] !== this.cfg.hand) out.push({ effect: 'stealCard', label: 'Hand ' + (b.target[p] > this.cfg.hand ? '+1' : '−1') });
    const shields = b.cards.filter((c) => c && c.shield && c.owner === p).length;
    if (shields) out.push({ effect: 'shield', label: 'Schutz auf ' + shields + (shields === 1 ? ' Karte' : ' Karten') });
    const locks = b.locks.filter((l) => l.by === p).length;
    if (locks) out.push({ effect: 'lockSlots', label: locks + (locks === 1 ? ' Feld gesperrt' : ' Felder gesperrt') });
    if (this.cycleBonus[p] > 0) out.push({ effect: 'cycleBonus', label: 'Nächster Zyklus +' + this.cycleBonus[p] });
    return out;
  }

  view(id) {
    const you = this.seatIndex(id);
    const b = this.b;
    const t = this.turn;
    const month = this.plan[Math.max(this.boardNo, 0)].month;
    const { points, won } = this.totals();
    const v = {
      game: 'halbmond',
      roundId: this.roundId,
      phase: this.phase,
      seats: this.seats.map((x) => ({ id: x.id, name: x.name, bot: !!x.bot, out: false })),
      you,
      turn: this.phase === 'play' ? t.p : -1,
      month: monthInfo(this.phase === 'draft' ? this.plan[0].month : month),
      boardIndex: Math.max(this.boardNo, 0),
      boardTotal: this.plan.length,
      scoring: { pairPhase: this.cfg.pairPhase, pairFull: this.cfg.pairFull, cycleMin: this.cfg.cycleMin, endBonus: this.cfg.endBonus },
      preview: this.cfg.preview,
      matchWin: this.cfg.matchWin,
      history: this.history.map((h) => ({ ...h, points: h.points.slice(), bonus: h.bonus.slice() })),
      confirmed: this.phase === 'boardOver' ? this.seats.map((s, i) => s.bot || this.confirmed[i]) : null,
      draft: null,
      board: null,
      timer: this.deadline && this.phase !== 'over' ? { left: Math.max(0, this.deadline - this.clock()), total: this.timerTotal } : null,
      outcome: this.result(),
    };
    if (this.phase === 'draft') {
      v.scores = { board: [0, 0], match: [0, 0], won: [0, 0] };
      v.draft = {
        options: getMonth(this.plan[0].month).wildcards.map((w) => ({ id: w.id, name: w.name, text: w.text, effect: w.effect, desc: describeEffect(w.effect, w.params) })),
        picked: this.picks.map((x) => !!x),
        mine: you >= 0 ? this.picks[you] : null,
      };
      return v;
    }
    const me = you >= 0 ? you : null;
    const opp = me === null ? null : 1 - me;
    // match = laufende Summe: abgeschlossene Bretter plus (solange gespielt wird) das aktuelle Brett
    v.scores = { board: b.pts.slice(), match: this.phase === 'play' ? [points[0] + b.pts[0], points[1] + b.pts[1]] : points, won };
    v.board = {
      id: b.def.id,
      name: b.def.name,
      month: b.def.month,
      index: b.def.index,
      rule: b.def.rule,
      slots: b.def.slots,
      links: b.def.links,
      cards: b.cards.map((c) => (c ? { phase: c.phase, owner: c.owner, neutral: c.owner < 0, shield: c.shield } : null)),
      locks: b.locks.map((l) => ({ slot: l.slot, by: l.by, left: l.left })),
    };
    v.bonus = b.bonus.slice();
    v.hand = me === null ? [] : b.hands[me].slice();
    v.handCounts = [b.hands[0].length, b.hands[1].length];
    v.deckCount = b.deck.length + b.discard.length;
    v.perPhase = b.perPhase;
    v.seen = b.seen.slice();
    v.fx = b.fx.map((f, p) => ({ pairBonus: f.pairBonus, stealPoints: f.stealPoints, cycleBonus: this.cycleBonus[p] }));
    v.wildActive = [this.activeEffects(0), this.activeEffects(1)];
    v.free = freeSlots(b.cards).length;
    v.playable = me !== null && this.phase === 'play' && t.p === me ? playableSlots(b.cards, b.locks, me) : [];
    v.wildcards = me === null ? [] : this.wildcardViews(me);
    v.oppWildcards = opp === null ? [] : this.publicWildcards(opp);
    v.peek = me !== null && b.fx[me].peek ? b.hands[opp].slice() : null;
    v.offer = me !== null && t && t.p === me && t.pending ? b.hands[opp].slice() : null;
    v.turnInfo = t ? { playsLeft: t.playsLeft, played: t.played, wildUsed: t.wildUsed, wildPhase: t.wildPhase, pending: !!t.pending } : null;
    v.last = this.last;
    v.lastWild = this.lastWild;
    return v;
  }
}
