import { newState, applyMove, legalMoves, FREE } from './rules.js';

/**
 * Spiel-Engine für Käsekästchen (läuft im Browser des Hosts). Dieselbe Schnittstelle wie bei jedem Spiel:
 * awaiting(), act(id, aktion), view(id), result(), tick(jetzt).
 * Aktion: { t: 'line', i: Linien-Nummer }
 */
export class DabEngine {
  constructor(cfg, seats, rng = Math.random, clock = Date.now) {
    this.cfg = cfg;
    this.seats = seats;
    this.rng = rng;
    this.clock = clock;
    this.s = newState(cfg, seats.length, rng);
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
    if (!a || a.t !== 'line') return { ok: false, error: 'Unbekannte Aktion.' };
    const i = a.i;
    if (!Number.isInteger(i) || i < 0 || i >= s.lines.length) return { ok: false, error: 'Ungültige Linie.' };
    if (s.lines[i] !== FREE) return { ok: false, error: 'Diese Linie ist schon gezogen.' };
    applyMove(s, p, i);
    this.armTimer();
    return { ok: true };
  }

  tick(now = this.clock()) {
    const s = this.s;
    if (s.over || !this.deadline || now < this.deadline) return false;
    const moves = legalMoves(s);
    applyMove(s, s.turn, moves[Math.floor(this.rng() * moves.length)]);
    this.armTimer();
    return true;
  }

  result() {
    const s = this.s;
    if (!s.over) return null;
    if (s.draw) return { winners: [], draw: true };
    return { winners: s.winners.map((i) => this.seats[i].id), draw: false };
  }

  view(id) {
    const s = this.s;
    return {
      game: 'kaesekaestchen',
      rows: s.rows,
      cols: s.cols,
      nH: s.nH,
      extra: s.extra,
      seats: this.seats.map((x) => ({ id: x.id, name: x.name, bot: !!x.bot, out: false })),
      lines: s.lines.slice(),
      boxes: s.boxes.slice(),
      scores: s.scores.slice(),
      turn: s.over ? -1 : s.turn,
      you: this.seatIndex(id),
      last: s.last,
      lastBoxes: s.lastBoxes.slice(),
      again: !s.over && s.extra && s.lastBoxes.length > 0 && s.lastPlayer === s.turn,
      freeLeft: s.freeLeft,
      timer: this.deadline && !s.over ? { left: Math.max(0, this.deadline - this.clock()), total: this.cfg.timer * 1000 } : null,
      outcome: this.result(),
    };
  }
}
