// Spiel-Engine für „Schiffe versenken“: Platzieren, Schüsse, Zugfolge, Ausscheiden, Zeitlimits und die Sichten der Spieler.

import { fleetOf, checkFleet, autoPlace } from './rules.js';

let roundCounter = 0;

/**
 * Spiel-Engine für Schiffe versenken (läuft im Browser des Hosts). Dieselbe Schnittstelle wie bei jedem Spiel:
 * awaiting(), act(id, aktion), view(id), result(), tick(jetzt).
 *
 * Aktionen:
 *   { t: 'ready', ships: [{ r, c, len, dir }] }   Flotte melden und bereit sein (nur beim Platzieren)
 *   { t: 'unready' }                              doch noch nicht bereit (nur solange nicht alle bereit sind)
 *   { t: 'shoot', target: 'Sitz-ID', r, c }       Schuss auf Zeile r, Spalte c im Feld des Ziels
 *
 * Geheim ist nur die Lage der Schiffe: view(id) enthält sie nur für den eigenen Sitz (und für alle erst nach dem Ende).
 */
export class SchiffeEngine {
  constructor(cfg, seats, rng = Math.random, clock = Date.now) {
    this.cfg = cfg;
    this.seats = seats;
    this.rng = rng;
    this.clock = clock;
    this.n = cfg.size;
    this.fleet = fleetOf(cfg);
    this.roundId = ++roundCounter;
    // p[i]: ships (oder null), ready, shot[idx] (0 unbekannt, 1 Wasser, 2 Treffer), at[idx] (Schiffsnummer oder -1), left, out
    this.p = seats.map(() => ({
      ships: null,
      ready: false,
      shot: new Array(this.n * this.n).fill(0),
      at: new Array(this.n * this.n).fill(-1),
      left: 0,
      out: false,
    }));
    this.phase = 'place';
    this.turn = -1;
    this.shotsLeft = 0;
    this.last = null;
    this.lapse = -1;
    this.deadline = 0;
    this.timerTotal = 0;
    for (let i = 0; i < seats.length; i++) {
      if (cfg.placement === 'auto' || seats[i].bot) this.setShips(i, autoPlace(cfg, rng));
    }
    this.firstSeat = cfg.first === 'random' ? Math.floor(rng() * seats.length) : 0;
    if (this.p.every((q) => q.ready)) this.startBattle();
    else if (cfg.placeTime > 0) this.arm(cfg.placeTime);
  }

  seatIndex(id) { return this.seats.findIndex((x) => x.id === id); }

  arm(seconds) {
    this.deadline = seconds > 0 ? this.clock() + seconds * 1000 : 0;
    this.timerTotal = seconds * 1000;
  }

  setShips(i, ships) {
    const q = this.p[i];
    q.ships = ships.map((s) => ({ r: s.r, c: s.c, len: s.len, dir: s.dir, hits: 0 }));
    q.at.fill(-1);
    q.ships.forEach((s, k) => {
      for (let j = 0; j < s.len; j++) q.at[(s.dir === 'h' ? s.r : s.r + j) * this.n + (s.dir === 'h' ? s.c + j : s.c)] = k;
    });
    q.left = q.ships.length;
    q.ready = true;
  }

  startBattle() {
    this.phase = 'battle';
    this.turn = this.firstSeat;
    this.shotsLeft = this.shotsFor(this.turn);
    this.arm(this.cfg.timer);
  }

  shotsFor(i) { return this.cfg.shots === 'salvo' ? this.p[i].left : 1; }

  nextTurn() {
    const count = this.seats.length;
    let next = this.turn;
    do { next = (next + 1) % count; } while (this.p[next].out);
    this.turn = next;
    this.shotsLeft = this.shotsFor(next);
    this.arm(this.cfg.timer);
  }

  awaiting() {
    if (this.phase === 'over') return [];
    if (this.phase === 'battle') return [this.seats[this.turn].id];
    return this.seats.filter((x, i) => !this.p[i].ready).map((x) => x.id);
  }

  act(id, a) {
    if (this.phase === 'over') return { ok: false, error: 'Das Spiel ist beendet.' };
    const p = this.seatIndex(id);
    if (p < 0) return { ok: false, error: 'Du spielst nicht mit.' };
    if (!a || typeof a !== 'object') return { ok: false, error: 'Unbekannte Aktion.' };
    if (a.t === 'ready' || a.t === 'unready') return this.actPlace(p, a);
    if (a.t === 'shoot') return this.actShoot(p, a);
    return { ok: false, error: 'Unbekannte Aktion.' };
  }

  actPlace(p, a) {
    if (this.phase !== 'place') return { ok: false, error: 'Die Flotten sind schon platziert.' };
    const q = this.p[p];
    if (a.t === 'unready') {
      if (!q.ready) return { ok: false, error: 'Du bist noch nicht bereit.' };
      q.ready = false;
      return { ok: true };
    }
    if (q.ready) return { ok: false, error: 'Du bist schon bereit.' };
    const chk = checkFleet(this.cfg, a.ships);
    if (!chk.ok) return chk;
    this.setShips(p, chk.ships);
    if (this.p.every((x) => x.ready)) this.startBattle();
    return { ok: true };
  }

  actShoot(p, a) {
    if (this.phase !== 'battle') return { ok: false, error: 'Es wird noch platziert.' };
    if (p !== this.turn) return { ok: false, error: 'Du bist nicht dran.' };
    const t = typeof a.target === 'string' ? this.seatIndex(a.target) : -1;
    if (t < 0) return { ok: false, error: 'Unbekanntes Ziel.' };
    if (t === p) return { ok: false, error: 'Du kannst nicht auf dich selbst schießen.' };
    if (this.p[t].out) return { ok: false, error: 'Diese Flotte ist schon versenkt.' };
    const n = this.n;
    if (!Number.isInteger(a.r) || !Number.isInteger(a.c) || a.r < 0 || a.c < 0 || a.r >= n || a.c >= n) {
      return { ok: false, error: 'Dieses Feld gibt es nicht.' };
    }
    if (this.p[t].shot[a.r * n + a.c] !== 0) return { ok: false, error: 'Auf dieses Feld wurde schon geschossen.' };
    this.fire(p, t, a.r, a.c, false);
    return { ok: true };
  }

  /** Führt einen gültigen Schuss aus und regelt, wer als Nächstes schießt und ob das Spiel zu Ende ist. */
  fire(shooter, target, r, c, auto) {
    const tq = this.p[target];
    const idx = r * this.n + c;
    const k = tq.at[idx];
    let res = 'water';
    let len = 0;
    tq.shot[idx] = 1;
    if (k >= 0) {
      const ship = tq.ships[k];
      ship.hits++;
      tq.shot[idx] = 2;
      res = 'hit';
      if (ship.hits === ship.len) {
        res = 'sunk';
        len = ship.len;
        tq.left--;
        if (tq.left === 0) tq.out = true;
      }
    }
    this.last = { by: shooter, target, r, c, res, len, auto };
    this.lapse = -1;
    if (this.p.filter((q) => !q.out).length <= 1) {
      this.phase = 'over';
      this.turn = -1;
      this.shotsLeft = 0;
      this.deadline = 0;
      return;
    }
    if (this.cfg.shots === 'again' && res !== 'water') this.shotsLeft = 1;
    else this.shotsLeft--;
    if (this.shotsLeft <= 0) this.nextTurn();
    else this.arm(this.cfg.timer);
  }

  /** Zeitablauf: beim Platzieren wird für alle Unfertigen zufällig gesetzt, im Kampf schießt der Zufall oder der Zug verfällt. */
  tick(now = this.clock()) {
    if (this.phase === 'over' || !this.deadline || now < this.deadline) return false;
    if (this.phase === 'place') {
      this.seats.forEach((x, i) => { if (!this.p[i].ready) this.setShips(i, autoPlace(this.cfg, this.rng)); });
      this.startBattle();
      return true;
    }
    if (this.cfg.onTimeout === 'pass') {
      this.lapse = this.turn;
      this.shotsLeft = 0;
      this.nextTurn();
      return true;
    }
    const targets = this.seats.map((x, i) => i).filter((i) => i !== this.turn && !this.p[i].out);
    const target = targets[Math.floor(this.rng() * targets.length)];
    const free = [];
    this.p[target].shot.forEach((v, idx) => { if (v === 0) free.push(idx); });
    const idx = free[Math.floor(this.rng() * free.length)];
    this.fire(this.turn, target, Math.floor(idx / this.n), idx % this.n, true);
    return true;
  }

  result() {
    if (this.phase !== 'over') return null;
    const winner = this.p.findIndex((q) => !q.out);
    return { winners: [this.seats[winner].id], draw: false, reason: 'Alle anderen Flotten sind versenkt.' };
  }

  // ------------------------------------------------------------ Sicht

  rows(i) {
    const q = this.p[i];
    const n = this.n;
    const rows = [];
    for (let r = 0; r < n; r++) {
      let row = '';
      for (let c = 0; c < n; c++) {
        const idx = r * n + c;
        if (q.shot[idx] === 0) row += '.';
        else if (q.shot[idx] === 1) row += 'o';
        else row += this.cfg.sunkInfo && q.ships[q.at[idx]].hits === q.ships[q.at[idx]].len ? 's' : 'x';
      }
      rows.push(row);
    }
    return rows;
  }

  publicLast() {
    const l = this.last;
    if (!l) return null;
    const sunk = l.res === 'sunk' && this.cfg.sunkInfo;
    return { by: l.by, target: l.target, r: l.r, c: l.c, res: l.res === 'sunk' && !sunk ? 'hit' : l.res, len: sunk ? l.len : 0, out: this.p[l.target].out, auto: l.auto };
  }

  view(id) {
    const you = this.seatIndex(id);
    const cfg = this.cfg;
    const over = this.phase === 'over';
    const plain = (s) => ({ r: s.r, c: s.c, len: s.len, dir: s.dir });
    const ready = {};
    this.seats.forEach((x, i) => { ready[x.id] = this.p[i].ready; });
    return {
      game: 'schiffe',
      roundId: this.roundId,
      phase: this.phase,
      size: this.n,
      fleet: this.fleet.slice(),
      touch: cfg.touch,
      shots: cfg.shots,
      sunkInfo: cfg.sunkInfo,
      placement: cfg.placement,
      seats: this.seats.map((x, i) => ({ id: x.id, name: x.name, bot: !!x.bot, out: this.p[i].out })),
      you,
      turn: this.turn,
      shotsLeft: this.shotsLeft,
      ready,
      last: this.publicLast(),
      lapse: this.lapse,
      fields: this.seats.map((x, i) => ({
        grid: this.rows(i),
        sunk: cfg.sunkInfo ? (this.p[i].ships || []).filter((s) => s.hits === s.len).map(plain) : [],
        left: cfg.sunkInfo ? this.p[i].left : null,
      })),
      mine: you >= 0 && this.p[you].ships ? { ships: this.p[you].ships.map((s) => ({ ...plain(s), sunk: s.hits === s.len })) } : null,
      fleets: over ? this.p.map((q) => q.ships.map(plain)) : null,
      timer: this.deadline && !over ? { left: Math.max(0, this.deadline - this.clock()), total: this.timerTotal } : null,
      outcome: this.result(),
    };
  }
}
