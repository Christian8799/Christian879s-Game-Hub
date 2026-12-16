// Schach – Spiel-Engine (läuft im Browser des Hosts). Dieselbe Schnittstelle wie bei jedem Spiel:
// awaiting(), act(id, aktion), view(id), result(), tick(jetzt).
//
// Aktionen (Felder als Text 'e2'; alles von Clients ist unvertrauenswürdig und wird geprüft):
//   { t: 'move', from, to, promo? }   nur der Spieler am Zug, nur legale Züge, promo 'q'|'r'|'b'|'n'
//   { t: 'resign' } · { t: 'offerDraw' } · { t: 'acceptDraw' } · { t: 'declineDraw' }  (beide Sitze jederzeit)

import {
  Position, startFen, WHITE, BLACK, parseSq, moveFrom, moveTo, movePromo, PROMO_CHARS, PIECE_STR,
  boardArray, sqName, moveStr,
} from './rules.js';

/** Sperre in ms, bevor dieselbe Seite erneut Remis anbieten darf. */
export const OFFER_LOCK_MS = 8000;

let rounds = 0;

const isPlainObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isPromoChar = (x) => typeof x === 'string' && x.length === 1 && 'qrbn'.includes(x);
const PROMO_OF = { q: 5, r: 4, b: 3, n: 2 };

export class SchachEngine {
  constructor(cfg, seats, rng = Math.random, clock = Date.now) {
    this.cfg = cfg;
    this.seats = seats;
    this.rng = rng;
    this.clock = clock;
    this.roundId = 'r' + (++rounds);
    this.white = cfg.colors === 'first' ? 0 : (rng() < 0.5 ? 0 : 1);

    // Vorgabe: Dem Gegner der begünstigten Seite fehlt zu Beginn eine Figur.
    let victim = BLACK;
    if (cfg.handicap !== 'none') {
      const favoured = cfg.handicapFor === 'second' ? 1 : 0;
      this.handicapVictim = 1 - favoured;
      victim = this.handicapVictim === this.white ? WHITE : BLACK;
    } else {
      this.handicapVictim = -1;
    }
    this.startFen = startFen(cfg.handicap, victim);
    this.pos = Position.fromFEN(this.startFen);

    this.log = []; // { san, uci, from, to }
    this.captured = { w: [], b: [] }; // geschlagene weiße bzw. schwarze Figuren ('wP', 'bn' …)
    this.end = null; // { winner: Sitz | -1, draw, code, reason }
    this.offer = null; // { from: Sitz }
    this.lock = [0, 0];
    this.dirty = false;
    this.legalCache = null;

    this.timed = cfg.minutes > 0;
    this.increment = this.timed ? cfg.increment * 1000 : 0;
    this.left = [cfg.minutes * 60000, cfg.minutes * 60000];
    this.turnStart = clock();
  }

  // ---------------------------------------------------------- Hilfen

  seatIndex(id) { return this.seats.findIndex((x) => x.id === id); }
  colorOf(seat) { return seat === this.white ? WHITE : BLACK; }
  seatOfColor(color) { return color === WHITE ? this.white : 1 - this.white; }
  moverSeat() { return this.seatOfColor(this.pos.turn); }

  legal() {
    if (!this.legalCache || this.legalCache.ply !== this.log.length) {
      this.legalCache = { ply: this.log.length, list: this.pos.legalMoves() };
    }
    return this.legalCache.list;
  }

  /** Verbleibende Zeit einer Farbe in ms (Infinity ohne Uhr). */
  remaining(color, now = this.clock()) {
    if (!this.timed) return Infinity;
    let ms = this.left[color];
    if (!this.end && color === this.pos.turn) ms -= Math.max(0, now - this.turnStart);
    return Math.max(0, ms);
  }

  awaiting() {
    if (this.end) return [];
    const ids = [this.seats[this.moverSeat()].id];
    if (this.offer) {
      const responder = this.seats[1 - this.offer.from].id;
      if (!ids.includes(responder)) ids.push(responder);
    }
    return ids;
  }

  // ---------------------------------------------------------- Spielende

  finish(code, winner, reason) {
    this.end = { code, winner, draw: winner < 0, reason };
    this.offer = null;
    this.dirty = true;
  }

  name(seat) { return this.seats[seat].name; }

  endByTimeout() {
    const loser = this.pos.turn;
    this.left[loser] = 0;
    const winnerSeat = this.seatOfColor(loser ^ 1);
    if (!this.pos.canMate(loser ^ 1)) {
      this.finish('timeoutDraw', -1, 'Zeit abgelaufen, aber der Gegner kann nicht mehr matt setzen.');
    } else {
      this.finish('timeout', winnerSeat, 'Zeit abgelaufen: ' + this.name(this.seatOfColor(loser)) + ' hat keine Zeit mehr.');
    }
  }

  /** Beendet die Partie, falls die Zeit des Spielers am Zug abgelaufen ist. */
  settleFlag(now) {
    if (this.end || !this.timed || this.remaining(this.pos.turn, now) > 0) return false;
    this.endByTimeout();
    return true;
  }

  endByRule(kind) {
    const mover = this.seatOfColor(this.pos.turn ^ 1); // wer den letzten Zug gemacht hat
    const texts = {
      mate: 'Schachmatt.',
      stalemate: 'Patt.',
      insufficient: 'Unzureichendes Material: Niemand kann mehr matt setzen.',
      repetition5: 'Fünffache Stellungswiederholung.',
      moves75: '75-Züge-Regel.',
      repetition3: 'Dreifache Stellungswiederholung.',
      moves50: '50-Züge-Regel.',
    };
    this.finish(kind, kind === 'mate' ? mover : -1, texts[kind]);
  }

  /** Zeitsteuerung: gibt true zurück, wenn sich etwas geändert hat (auch durch eine Aktion, die die Zeit beendet hat). */
  tick(now = this.clock()) {
    let changed = this.dirty;
    this.dirty = false;
    if (this.settleFlag(now)) { changed = true; this.dirty = false; }
    return changed;
  }

  // ---------------------------------------------------------- Aktionen

  result() {
    if (!this.end) return null;
    return {
      winners: this.end.winner >= 0 ? [this.seats[this.end.winner].id] : [],
      draw: this.end.draw,
      reason: this.end.reason,
    };
  }

  act(id, a) {
    try {
      const r = this.run(id, a);
      if (r.ok) this.dirty = false; // der Aufrufer (Session) verschickt nach einer gelungenen Aktion ohnehin
      return r;
    } catch {
      return { ok: false, error: 'Diese Aktion konnte nicht ausgeführt werden.' };
    }
  }

  run(id, a) {
    const now = this.clock();
    this.settleFlag(now);
    if (this.end) return { ok: false, error: 'Die Partie ist beendet.' };
    const seat = this.seatIndex(id);
    if (seat < 0) return { ok: false, error: 'Du spielst nicht mit.' };
    if (!isPlainObject(a) || typeof a.t !== 'string') return { ok: false, error: 'Unbekannte Aktion.' };

    switch (a.t) {
      case 'move': return this.doMove(seat, a, now);
      case 'resign':
        this.freezeClock(now);
        this.finish('resign', 1 - seat, this.name(seat) + ' hat aufgegeben.');
        return { ok: true };
      case 'offerDraw': return this.doOffer(seat, now);
      case 'acceptDraw': {
        const err = this.offerCheck(seat);
        if (err) return { ok: false, error: err };
        this.freezeClock(now);
        this.finish('agreement', -1, 'Remis durch Einigung.');
        return { ok: true };
      }
      case 'declineDraw': {
        const err = this.offerCheck(seat);
        if (err) return { ok: false, error: err };
        this.offer = null;
        return { ok: true };
      }
      default: return { ok: false, error: 'Unbekannte Aktion.' };
    }
  }

  freezeClock(now) {
    if (this.timed) this.left[this.pos.turn] = this.remaining(this.pos.turn, now);
  }

  offerCheck(seat) {
    if (!this.cfg.drawOffers) return 'Remisangebote sind in dieser Partie ausgeschaltet.';
    if (!this.offer) return 'Es liegt kein Remisangebot vor.';
    if (this.offer.from === seat) return 'Auf dein eigenes Angebot kannst du nicht antworten.';
    return null;
  }

  doOffer(seat, now) {
    if (!this.cfg.drawOffers) return { ok: false, error: 'Remisangebote sind in dieser Partie ausgeschaltet.' };
    if (this.offer) {
      if (this.offer.from === seat) return { ok: false, error: 'Du hast bereits Remis angeboten.' };
      // beide wollen Remis: gilt als Einigung
      this.freezeClock(now);
      this.finish('agreement', -1, 'Remis durch Einigung.');
      return { ok: true };
    }
    if (now < this.lock[seat]) return { ok: false, error: 'Bitte warte einen Moment, bevor du erneut Remis anbietest.' };
    this.offer = { from: seat };
    this.lock[seat] = now + OFFER_LOCK_MS;
    return { ok: true };
  }

  doMove(seat, a, now) {
    if (seat !== this.moverSeat()) return { ok: false, error: 'Du bist nicht dran.' };
    const from = parseSq(a.from);
    const to = parseSq(a.to);
    if (from < 0 || to < 0) return { ok: false, error: 'Ungültiges Feld.' };
    const hasPromo = a.promo !== undefined && a.promo !== null;
    if (hasPromo && !isPromoChar(a.promo)) return { ok: false, error: 'Ungültige Umwandlungsfigur.' };

    const legal = this.legal();
    const cands = legal.filter((m) => moveFrom(m) === from && moveTo(m) === to);
    if (!cands.length) return { ok: false, error: 'Dieser Zug ist nicht erlaubt.' };
    let move;
    if (movePromo(cands[0])) {
      if (!hasPromo) return { ok: false, error: 'Wähle eine Figur für die Umwandlung.' };
      move = cands.find((m) => movePromo(m) === PROMO_OF[a.promo]);
    } else {
      if (hasPromo) return { ok: false, error: 'Hier ist keine Umwandlung möglich.' };
      move = cands[0];
    }

    const pos = this.pos;
    const us = pos.turn;
    const san = pos.san(move, legal);
    let victim = pos.b[to];
    if (!victim && (pos.b[from] & 7) === 1 && to === pos.ep) victim = pos.b[to + (us === WHITE ? -16 : 16)];
    const timeLeft = this.remaining(us, now); // vor dem Ziehen: danach ist der Gegner am Zug
    pos.make(move);
    if (victim) (victim >> 3 ? this.captured.b : this.captured.w).push(PIECE_STR[victim]);
    this.log.push({ san, uci: moveStr(move), from: sqName(from), to: sqName(to) });

    if (this.timed) this.left[us] = timeLeft + this.increment;
    this.turnStart = now;
    if (this.offer && this.offer.from !== seat) this.offer = null;

    const end = pos.gameEnd(this.cfg.autoDraw);
    if (end) this.endByRule(end.kind);
    return { ok: true };
  }

  // ---------------------------------------------------------- Sicht

  view(id) {
    const me = this.seatIndex(id);
    const now = this.clock();
    const pos = this.pos;
    const over = !!this.end;
    const mover = this.moverSeat();
    const board = boardArray(pos);
    const check = pos.inCheck() ? sqName(pos.king[pos.turn]) : null;
    let legal = null;
    if (!over && me === mover && this.cfg.hints) {
      legal = this.legal().map((m) => {
        const o = { from: sqName(moveFrom(m)), to: sqName(moveTo(m)) };
        if (movePromo(m)) o.promo = PROMO_CHARS[movePromo(m)];
        return o;
      });
    }
    const lastMove = this.log[this.log.length - 1];
    const last = lastMove ? { from: lastMove.from, to: lastMove.to } : null;
    return {
      game: 'schach',
      roundId: this.roundId,
      seats: this.seats.map((x) => ({ id: x.id, name: x.name, bot: !!x.bot, out: false })),
      you: me,
      outcome: this.result(),
      timer: null,
      board,
      white: this.white,
      toMove: over ? -1 : mover,
      legal,
      check,
      last,
      captured: { w: this.captured.w.slice(), b: this.captured.b.slice() },
      material: pos.materialDiff(),
      moves: this.log.map((x) => x.san),
      uci: this.log.map((x) => x.uci),
      startFen: this.startFen,
      clocks: this.timed
        ? { w: Math.round(this.remaining(WHITE, now)), b: Math.round(this.remaining(BLACK, now)), running: over ? null : (pos.turn === WHITE ? 'w' : 'b') }
        : null,
      drawOffer: this.offer ? this.offer.from : null,
      status: over ? 'over' : (check ? 'check' : 'running'),
      reasonCode: this.end ? this.end.code : null,
      opts: {
        hints: !!this.cfg.hints,
        drawOffers: !!this.cfg.drawOffers,
        autoDraw: !!this.cfg.autoDraw,
        minutes: this.cfg.minutes,
        increment: this.cfg.increment,
        handicap: this.cfg.handicap,
        handicapVictim: this.handicapVictim,
      },
    };
  }
}
