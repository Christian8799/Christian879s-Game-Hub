import { shuffle } from '../../util.js';
import { makeTopology, evaluatePlay, applyPlay, cloneCards, playableSlots, freeSlots } from './rules.js';
import { PHASE_COUNT } from './phases.js';

// Die Bots arbeiten nur mit ihrer eigenen Sicht (engine.view): Handkarten des Gegners kennen sie nicht.
// Sie wissen aber, wie viele Karten jeder Phase im Stapel waren und welche schon gespielt wurden, und
// schätzen daraus, was der Gegner auf der Hand haben kann.
//  - leicht:  meist zufällige Züge, nimmt Punkte nur manchmal mit, setzt Wildcards selten und zufällig ein
//  - mittel:  wählt den Zug mit dem besten Gewinn und zieht eine Einschätzung des Gegner-Zugs davon ab
//  - schwer:  wie mittel, aber mit Stichproben möglicher Gegnerhände (zwei Züge vorausgerechnet),
//             prüft alle Wildcards mit Zielwahl und rechnet deren Nutzen aus

const TOPO = new Map();
function topoOf(board) {
  let t = TOPO.get(board.id);
  if (!t) { t = makeTopology(board.slots.length, board.links); TOPO.set(board.id, t); }
  return t;
}

const pickOne = (arr, rng) => arr[Math.floor(rng() * arr.length)];

function argmax(items, score, rng) {
  let best = -Infinity;
  let cand = [];
  for (const it of items) {
    const s = score(it);
    if (s > best + 1e-9) { best = s; cand = [it]; } else if (Math.abs(s - best) <= 1e-9) cand.push(it);
  }
  return { item: cand.length ? pickOne(cand, rng) : null, score: best };
}

// ------------------------------------------------------------ Zustand aus der Sicht

function makeState(v, rng) {
  const me = v.you;
  const S = {
    v, rng, me, opp: 1 - me,
    topo: topoOf(v.board),
    cards: v.board.cards,
    locks: v.board.locks,
    hand: v.hand,
    endBonus: v.scoring.endBonus,
    fx: v.fx,
    free: v.free,
    playsLeft: v.turnInfo ? v.turnInfo.playsLeft : 1,
    wildPhase: !!(v.turnInfo && v.turnInfo.wildPhase),
    oppHandSize: v.handCounts[1 - me],
    peek: v.peek,
  };
  const counts = Array(PHASE_COUNT).fill(v.perPhase);
  for (let p = 0; p < PHASE_COUNT; p++) counts[p] -= v.seen[p];
  for (const ph of v.hand) counts[ph]--;
  S.weights = counts.map((c) => Math.max(0, c));
  return S;
}

const prmOf = (S, who) => ({
  pairPhase: S.v.scoring.pairPhase,
  pairFull: S.v.scoring.pairFull,
  cycleMin: S.v.scoring.cycleMin,
  pairBonus: S.fx[who].pairBonus,
  cycleBonus: S.fx[who].cycleBonus,
});

/** Wert eines Zugs aus Sicht des Spielers `who` (Punkte, Karten am Ende, übernommene Karten). */
function valueOf(S, cards, ev, who) {
  let x = S.fx[1 - who].stealPoints ? -ev.total : ev.total;
  if (S.endBonus) {
    x += 1;
    for (const s of ev.takeover) x += cards[s].owner < 0 ? 1 : 2;
  } else {
    x += 0.2 * ev.takeover.length;
  }
  return x;
}

const allowed = (S, cards, who) => playableSlots(cards, S.locks, who);

/** Alle Züge (verschiedene Phasen × erlaubte Felder) mit Bewertung. */
function movesFor(S, cards, who, phases) {
  const out = [];
  const slots = allowed(S, cards, who);
  const prm = prmOf(S, who);
  for (const phase of phases) {
    for (const slot of slots) {
      const ev = evaluatePlay(S.topo, cards, slot, phase, who, prm);
      out.push({ phase, slot, ev, val: valueOf(S, cards, ev, who) });
    }
  }
  return out;
}

const distinct = (phases) => [...new Set(phases)];
const ALL_PHASES = Array.from({ length: PHASE_COUNT }, (_, i) => i);

/** Bester Zugwert je Phase (für alle acht Phasen). */
function bestPerPhase(S, cards, who) {
  const bv = Array(PHASE_COUNT).fill(0);
  const slots = allowed(S, cards, who);
  if (!slots.length) return bv;
  const prm = prmOf(S, who);
  for (let ph = 0; ph < PHASE_COUNT; ph++) {
    let best = -Infinity;
    for (const slot of slots) {
      const x = valueOf(S, cards, evaluatePlay(S.topo, cards, slot, ph, who, prm), who);
      if (x > best) best = x;
    }
    bv[ph] = best;
  }
  return bv;
}

/** Erwartetes Maximum von h zufällig gezogenen Karten (Verteilung w) mit Phasenwerten bv. */
function expectedMax(bv, w, h) {
  let total = 0;
  for (const x of w) total += x;
  const weights = total > 0 ? w : Array(PHASE_COUNT).fill(1);
  if (total <= 0) total = PHASE_COUNT;
  const idx = ALL_PHASES.slice().sort((a, b) => bv[a] - bv[b]);
  let cum = 0;
  let prev = 0;
  let e = 0;
  for (const i of idx) {
    cum += weights[i] / total;
    const cur = Math.pow(Math.min(1, cum), h);
    e += bv[i] * (cur - prev);
    prev = cur;
  }
  return e;
}

/** Was der Gegner nach diesem Brettstand voraussichtlich als Bestes legen kann. */
function threat(S, cards) {
  if (!freeSlots(cards).length) return 0;
  const bv = bestPerPhase(S, cards, S.opp);
  if (S.peek) return Math.max(...S.peek.map((ph) => bv[ph]));
  return expectedMax(bv, S.weights, S.oppHandSize);
}

function afterPlay(cards, m, who) {
  const c = cloneCards(cards);
  applyPlay(c, m.ev, who);
  return c;
}

// ------------------------------------------------------------ Zugwahl

function easyMove(S, moves) {
  if (S.rng() < 0.35) {
    const scoring = moves.filter((m) => m.ev.total > 0);
    if (scoring.length) return pickOne(scoring, S.rng);
  }
  return pickOne(moves, S.rng);
}

function mediumMove(S, moves) {
  const top = moves.slice().sort((a, b) => b.val - a.val).slice(0, 6);
  const solo = S.playsLeft > 1;
  return argmax(top, (m) => m.val - (solo ? 0 : 0.85 * threat(S, afterPlay(S.cards, m, S.me))) + S.rng() * 0.05, S.rng).item;
}

/** Zufällige Gegnerhand aus dem Rest-Stapel (ohne Zurücklegen). */
function sampleHand(S, n, rng) {
  const w = S.weights.slice();
  const hand = [];
  for (let k = 0; k < n; k++) {
    let total = 0;
    for (const x of w) total += x;
    if (total <= 0) { hand.push(Math.floor(rng() * PHASE_COUNT)); continue; }
    let r = rng() * total;
    let i = 0;
    for (; i < PHASE_COUNT - 1; i++) { r -= w[i]; if (r < 0) break; }
    hand.push(i);
    if (w[i] > 0) w[i]--;
  }
  return hand;
}

function hardMove(S, moves, budgetMs) {
  const top = moves.slice().sort((a, b) => b.val - a.val).slice(0, 8);
  if (top.length === 1) return top[0];
  const solo = S.playsLeft > 1;
  const stats = top.map(() => ({ sum: 0, n: 0 }));
  const after = top.map((m) => afterPlay(S.cards, m, S.me));
  const deadline = Date.now() + budgetMs;
  let rounds = 0;
  do {
    const oppHand = S.peek ? S.peek.slice() : sampleHand(S, S.oppHandSize, S.rng);
    const draw = sampleHand(S, 1, S.rng)[0];
    top.forEach((m, i) => {
      const cards = after[i];
      let total = m.val;
      if (freeSlots(cards).length) {
        let cur = cards;
        if (!solo) {
          const reply = argmax(movesFor(S, cards, S.opp, distinct(oppHand)), (x) => x.val, S.rng).item;
          if (reply) { total -= reply.val; cur = afterPlay(cards, reply, S.opp); }
        }
        if (freeSlots(cur).length) {
          const mine = S.hand.slice();
          mine.splice(mine.indexOf(m.phase) >= 0 ? mine.indexOf(m.phase) : 0, 1);
          mine.push(draw);
          const follow = argmax(movesFor(S, cur, S.me, distinct(mine)), (x) => x.val, S.rng).item;
          if (follow) total += 0.6 * follow.val;
        }
      }
      stats[i].sum += total;
      stats[i].n++;
    });
    rounds++;
  } while (Date.now() < deadline && rounds < 300);
  let bi = 0;
  for (let i = 1; i < top.length; i++) if (stats[i].sum / stats[i].n > stats[bi].sum / stats[bi].n + 1e-9) bi = i;
  return top[bi];
}

/** Der Zug als Aktion (die Handkarte mit der Phase, bei freier Phasenwahl die schwächste Karte). */
function playAction(S, m) {
  const { v } = S;
  if (S.wildPhase) {
    const bv = bestPerPhase(S, S.cards, S.me);
    let ci = 0;
    v.hand.forEach((ph, i) => { if (bv[ph] < bv[v.hand[ci]]) ci = i; });
    return { t: 'play', card: ci, slot: m.slot, phase: m.phase };
  }
  return { t: 'play', card: v.hand.indexOf(m.phase), slot: m.slot };
}

function choosePlay(S, diff, budgetMs) {
  const phases = S.wildPhase ? ALL_PHASES : distinct(S.hand);
  const moves = movesFor(S, S.cards, S.me, phases);
  let m;
  if (diff === 'leicht') m = easyMove(S, moves);
  else if (diff === 'schwer' && !S.wildPhase) m = hardMove(S, moves, budgetMs);
  else m = mediumMove(S, moves);
  return playAction(S, m);
}

// ------------------------------------------------------------ Wildcards

const slotsFor = (S, pick) => {
  const locked = new Set(S.locks.map((l) => l.slot));
  const out = [];
  S.cards.forEach((c, i) => {
    if (pick === 'free' && !c && !locked.has(i)) out.push(i);
    else if (pick === 'filled' && c) out.push(i);
    else if (pick === 'neutral' && c && c.neutral) out.push(i);
    else if (pick === 'own' && c && c.owner === S.me && !c.shield) out.push(i);
  });
  return out;
};

/** Gültige zufällige Argumente für eine Wildcard (oder null, wenn kein Ziel möglich ist). */
function randomArgs(S, wc) {
  const t = wc.target;
  if (!t || t.kind === 'card') return {};
  const pool = slotsFor(S, t.pick);
  const need = t.exact || 1;
  if (pool.length < need) return null;
  const n = t.exact || 1 + Math.floor(S.rng() * Math.min(t.max, pool.length));
  const args = { slots: shuffle(pool.slice(), S.rng).slice(0, n) };
  if (t.dir) args.dir = S.rng() < 0.5 ? 1 : -1;
  return args;
}

const bestVal = (S, cards, phases) => {
  const m = movesFor(S, cards, S.me, phases);
  return m.length ? Math.max(...m.map((x) => x.val)) : 0;
};

const withCard = (cards, slot, patch) => {
  const c = cloneCards(cards);
  Object.assign(c[slot], patch);
  return c;
};

/** Zusammenstellung der Zielwahl und Schätzung des Nutzens (in Punkten) je Effekt. */
const PLAN = {
  pairBonus: (S, wc, X) => ({ args: {}, gain: wc.params.n * (0.5 + 0.5 * X.pairs) * X.ownPlays * 0.55 }),
  stealPoints: (S, wc, X) => ({ args: {}, gain: 1.4 * X.oppPlays * 1.2 }),
  cycleBonus: (S, wc, X) => ({ args: {}, gain: wc.params.n * (X.cycle ? 0.9 : 0.35) }),
  doubleTurn: (S, wc, X) => ({ args: {}, gain: S.free >= 3 ? X.best * 0.75 + 1 : 0 }),
  wildPhase: (S, wc, X) => ({ args: {}, gain: bestVal(S, S.cards, ALL_PHASES) - X.best }),
  stealCard: (S, wc, X) => ({ args: {}, gain: X.hard ? 1.8 : 1.4 }),
  peek: (S, wc, X) => ({ args: {}, gain: X.hard ? 1.2 : 0.4 }),
  clearNeutral: (S) => ({ args: {}, gain: S.cards.filter((c) => c && c.neutral).length >= 3 ? 0.8 : 0.3 }),
  redraw: (S, wc, X) => ({ args: {}, gain: expectedMax(bestPerPhase(S, S.cards, S.me), S.weights, S.hand.length + 1) - X.best }),
  swapHands: (S, wc, X) => {
    const bv = bestPerPhase(S, S.cards, S.me);
    const there = S.peek ? Math.max(...S.peek.map((ph) => bv[ph])) : expectedMax(bv, S.weights, S.oppHandSize);
    return { args: {}, gain: 0.6 * (there - X.best) };
  },
  shield: (S, wc) => {
    const own = slotsFor(S, 'own').map((i) => {
      let exp = 0;
      for (const nb of S.topo.adj[i]) {
        const c = S.cards[nb];
        if (!c) exp += 1;
        else if (c.owner !== S.me && (((c.phase - S.cards[i].phase) & 7) === 1 || ((S.cards[i].phase - c.phase) & 7) === 1)) exp += 1;
      }
      return { i, exp };
    }).sort((a, b) => b.exp - a.exp);
    const pickd = own.slice(0, wc.params.k);
    return { args: { slots: pickd.map((x) => x.i) }, gain: own.length ? 0.6 * pickd.filter((x) => x.exp > 0).length : 0 };
  },
  lockSlots: (S, wc) => {
    const free = slotsFor(S, 'free');
    if (!free.length) return { args: null, gain: 0 };
    const prm = prmOf(S, S.opp);
    const val = {};
    for (const s of free) {
      val[s] = ALL_PHASES.map((ph) => valueOf(S, S.cards, evaluatePlay(S.topo, S.cards, s, ph, S.opp, prm), S.opp));
    }
    const eMax = (cols) => {
      const bv = ALL_PHASES.map((ph) => Math.max(...cols.map((s) => val[s][ph])));
      return cols.length ? expectedMax(bv, S.weights, S.oppHandSize) : 0;
    };
    const left = free.slice();
    const chosen = [];
    const base = eMax(left);
    for (let k = 0; k < wc.params.k && left.length > 1; k++) {
      const r = argmax(left, (s) => -eMax(left.filter((x) => x !== s)), S.rng);
      chosen.push(r.item);
      left.splice(left.indexOf(r.item), 1);
    }
    return { args: { slots: chosen }, gain: (base - eMax(left)) * wc.params.t };
  },
  shiftPhase: (S, wc, X) => {
    let best = { gain: 0, args: null };
    const filled = slotsFor(S, 'filled');
    for (const dir of [1, -1]) {
      let cards = S.cards;
      const slots = [];
      let cur = X.best;
      for (let k = 0; k < wc.params.k; k++) {
        const r = argmax(filled.filter((s) => !slots.includes(s)), (s) => bestVal(S, withCard(cards, s, { phase: (cards[s].phase + dir + 8) & 7 }), distinct(S.hand)), S.rng);
        if (!r.item || r.score <= cur + 1e-9) break;
        cards = withCard(cards, r.item, { phase: (cards[r.item].phase + dir + 8) & 7 });
        slots.push(r.item);
        cur = r.score;
      }
      if (slots.length && cur - X.best > best.gain) best = { gain: cur - X.best, args: { dir, slots } };
    }
    return best;
  },
  claimNeutral: (S, wc) => {
    const neu = slotsFor(S, 'neutral').sort((a, b) => S.topo.adj[b].length - S.topo.adj[a].length);
    const pickd = neu.slice(0, wc.params.k);
    return { args: { slots: pickd }, gain: pickd.length * (S.endBonus ? 1.3 : 0.2) };
  },
  swapCards: (S, wc, X) => {
    const filled = slotsFor(S, 'filled').filter((s) => S.topo.adj[s].some((nb) => !S.cards[nb]) || S.cards[s].owner >= 0);
    let best = { gain: 0, args: null };
    for (let a = 0; a < filled.length; a++) {
      for (let b = a + 1; b < filled.length; b++) {
        const ca = S.cards[filled[a]];
        const cb = S.cards[filled[b]];
        if (ca.phase === cb.phase && ca.owner === cb.owner) continue;
        const cards = S.cards.slice();
        cards[filled[a]] = cb;
        cards[filled[b]] = ca;
        const g = bestVal(S, cards, distinct(S.hand)) - X.best;
        if (g > best.gain) best = { gain: g, args: { slots: [filled[a], filled[b]] } };
      }
    }
    return best;
  },
};

const MEDIUM_EFFECTS = new Set(['pairBonus', 'stealPoints', 'cycleBonus', 'doubleTurn', 'wildPhase', 'shield', 'claimNeutral', 'redraw', 'peek', 'stealCard']);

function wildcardAction(S, diff) {
  const { v, rng } = S;
  const usable = v.wildcards.filter((w) => w.usable);
  if (!usable.length) return null;
  if (diff === 'leicht') {
    if (rng() > 0.12) return null;
    const wc = pickOne(usable, rng);
    const args = randomArgs(S, wc);
    return args ? { t: 'wildcard', id: wc.id, args } : null;
  }
  const moves = movesFor(S, S.cards, S.me, distinct(S.hand));
  const best = moves.length ? Math.max(...moves.map((m) => m.val)) : 0;
  const bestMove = moves.find((m) => m.val === best);
  const X = {
    best,
    hard: diff === 'schwer',
    pairs: moves.reduce((n, m) => Math.max(n, m.ev.pairSlots.length + m.ev.fullSlots.length), 0),
    cycle: !!(bestMove && bestMove.ev.cycle),
    ownPlays: Math.ceil(S.free / 2),
    oppPlays: Math.floor(S.free / 2),
  };
  const late = (v.boardTotal - v.boardIndex - 1) / v.boardTotal;
  const threshold = (diff === 'schwer' ? 1.8 : 2.4) * (0.5 + 0.5 * late);
  const options = [];
  for (const wc of usable) {
    if (diff === 'mittel' && !MEDIUM_EFFECTS.has(wc.effect)) continue;
    const plan = PLAN[wc.effect](S, wc, X);
    if (plan.args && plan.gain >= threshold) options.push({ wc, ...plan });
  }
  const r = argmax(options, (o) => o.gain, rng);
  return r.item ? { t: 'wildcard', id: r.item.wc.id, args: r.item.args } : null;
}

// ------------------------------------------------------------ Karte des Gegners wählen / Draft

const DRAFT_WEIGHT = {
  doubleTurn: 5, stealPoints: 4.5, cycleBonus: 4, pairBonus: 3.5, wildPhase: 3.5, shield: 3, claimNeutral: 3,
  stealCard: 3, lockSlots: 2.5, redraw: 2.5, shiftPhase: 2.5, peek: 2.5, swapCards: 2, swapHands: 2, clearNeutral: 1.5,
};

function draftAction(v, diff, rng) {
  const ids = v.draft.options.map((o) => o.id);
  if (diff === 'leicht') return { t: 'draft', ids: shuffle(ids.slice(), rng).slice(0, 2) };
  const scored = v.draft.options.map((o) => ({ id: o.id, s: DRAFT_WEIGHT[o.effect] + rng() * 0.3 })).sort((a, b) => b.s - a.s);
  return { t: 'draft', ids: [scored[0].id, scored[1].id] };
}

function stealAction(S, diff, wcId) {
  const offer = S.v.offer;
  let idx;
  if (diff === 'leicht') idx = Math.floor(S.rng() * offer.length);
  else {
    const mine = bestPerPhase(S, S.cards, S.me);
    const theirs = bestPerPhase(S, S.cards, S.opp);
    idx = argmax(offer.map((ph, i) => i), (i) => mine[offer[i]] + 0.5 * theirs[offer[i]], S.rng).item;
  }
  return { t: 'wildcard', id: wcId, args: { card: idx } };
}

/**
 * Wählt die nächste Aktion eines Bots (der Hub ruft das für jede Aktion einzeln auf).
 * diff: 'leicht' | 'mittel' | 'schwer'. opts: { rng, budgetMs } (Standard: Zufall der Engine, 350 ms).
 */
export function chooseAction(engine, id, diff = 'mittel', opts = {}) {
  const rng = opts.rng || engine.rng || Math.random;
  const v = engine.view(id);
  if (v.you < 0) return null;
  if (v.phase === 'draft') return draftAction(v, diff, rng);
  if (v.phase === 'boardOver') return { t: 'next' };
  if (v.phase !== 'play' || v.turn !== v.you) return null;
  const S = makeState(v, rng);
  if (v.turnInfo.pending) return stealAction(S, diff, v.lastWild.id);
  if (!v.turnInfo.wildUsed && v.turnInfo.played === 0) {
    const w = wildcardAction(S, diff);
    if (w) return w;
  }
  return choosePlay(S, diff, opts.budgetMs ?? 350);
}
