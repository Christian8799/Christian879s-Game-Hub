import { newState, applyMove, legalMoves, landingRow, eliminate } from './rules.js';

/**
 * Spiel-Engine (läuft im Browser des Hosts). Schnittstelle, die jedes Spiel erfüllt:
 *   awaiting()      -> Liste der Spieler-IDs, die gerade ziehen müssen
 *   act(id, aktion) -> { ok } oder { ok:false, error }
 *   view(id)        -> was der jeweilige Spieler sehen darf (JSON)
 *   result()        -> null oder { winners:[ids], draw, loser? }
 *   tick(jetzt)     -> true, wenn sich durch Zeitablauf etwas geändert hat
 */
export class TttEngine {
  constructor(cfg, seats, rng = Math.random, clock = Date.now) {
    this.cfg = cfg;
    this.seats = seats;
    this.rng = rng;
    this.clock = clock;
    this.s = newState(cfg, seats.length);
    this.s.turn = cfg.first === 'random' ? Math.floor(rng() * seats.length) : 0;
    this.deadline = 0;
    this.armTimer();
  }

  armTimer() {
    this.deadline = this.cfg.timer > 0 && !this.s.over ? this.clock() + this.cfg.timer * 1000 : 0;
  }

  seatIndex(id) { return this.seats.findIndex((x) => x.id === id); }

  awaiting() { return this.s.over ? [] : [this.seats[this.s.turn].id]; }

  act(id, a) {
    const s = this.s;
    if (s.over) return { ok: false, error: 'Das Spiel ist beendet.' };
    const p = this.seatIndex(id);
    if (p < 0) return { ok: false, error: 'Du spielst nicht mit.' };
    if (p !== s.turn) return { ok: false, error: 'Du bist nicht dran.' };
    if (!a || a.t !== 'place') return { ok: false, error: 'Unbekannte Aktion.' };
    const c = a.c;
    if (!Number.isInteger(c) || c < 0 || c >= s.size) return { ok: false, error: 'Ungültiges Feld.' };
    let idx;
    if (s.gravity) {
      const r = landingRow(s, c);
      if (r < 0) return { ok: false, error: 'Diese Spalte ist voll.' };
      idx = r * s.size + c;
    } else {
      if (!Number.isInteger(a.r) || a.r < 0 || a.r >= s.size) return { ok: false, error: 'Ungültiges Feld.' };
      idx = a.r * s.size + c;
      if (s.cells[idx] >= 0) return { ok: false, error: 'Das Feld ist schon belegt.' };
    }
    applyMove(s, p, idx);
    this.armTimer();
    return { ok: true };
  }

  tick(now = this.clock()) {
    const s = this.s;
    if (s.over || !this.deadline || now < this.deadline) return false;
    if (this.cfg.onTimeout === 'forfeit') {
      eliminate(s, s.turn);
    } else {
      const moves = legalMoves(s);
      applyMove(s, s.turn, moves[Math.floor(this.rng() * moves.length)]);
    }
    this.armTimer();
    return true;
  }

  result() {
    const s = this.s;
    if (!s.over) return null;
    if (s.draw) return { winners: [], draw: true };
    if (s.misere && s.loser >= 0) {
      return {
        winners: this.seats.filter((x, i) => i !== s.loser && !s.out[i]).map((x) => x.id),
        draw: false,
        loser: this.seats[s.loser].id,
      };
    }
    return { winners: [this.seats[s.winner].id], draw: false };
  }

  view(id) {
    const s = this.s;
    const nextRemove = s.maxMarks > 0 && !s.over && s.queues[s.turn].length >= s.maxMarks ? s.queues[s.turn][0] : -1;
    return {
      game: 'tictactoe',
      size: s.size,
      win: s.win,
      n: s.n,
      gravity: s.gravity,
      misere: s.misere,
      maxMarks: s.maxMarks,
      symbols: this.cfg.symbols,
      seats: this.seats.map((x, i) => ({ id: x.id, name: x.name, bot: !!x.bot, out: s.out[i] })),
      cells: s.cells.slice(),
      turn: s.over ? -1 : s.turn,
      you: this.seatIndex(id),
      line: s.line,
      last: s.last,
      removed: s.removed,
      nextRemove,
      moves: s.moves,
      timer: this.deadline && !s.over ? { left: Math.max(0, this.deadline - this.clock()), total: this.cfg.timer * 1000 } : null,
      outcome: this.result(),
    };
  }
}
