import { newState, applyAction, validate, legalActions, removable, emptyPoints, baseActions, phaseOf, topology, total, forfeit } from './rules.js';

/**
 * Spiel-Engine für Mühle (läuft im Browser des Hosts). Dieselbe Schnittstelle wie bei jedem Spiel:
 * awaiting(), act(id, aktion), view(id), result(), tick(jetzt).
 * Aktionen: { t:'place', p } · { t:'move', from, to } · { t:'remove', p }
 */
export class MuehleEngine {
  constructor(cfg, seats, rng = Math.random, clock = Date.now) {
    this.cfg = cfg;
    this.seats = seats;
    this.rng = rng;
    this.clock = clock;
    this.s = newState(cfg);
    this.s.turn = cfg.first === 'random' ? Math.floor(rng() * 2) : 0;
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
    const err = validate(s, a);
    if (err) return { ok: false, error: err };
    applyAction(s, a);
    this.armTimer();
    return { ok: true };
  }

  tick(now = this.clock()) {
    const s = this.s;
    if (s.over || !this.deadline || now < this.deadline) return false;
    if (this.cfg.onTimeout === 'forfeit') {
      forfeit(s, 'timeout');
    } else {
      const pick = (arr) => arr[Math.floor(this.rng() * arr.length)];
      applyAction(s, pick(legalActions(s)));
      if (s.pending && !s.over) applyAction(s, pick(legalActions(s)));
    }
    this.armTimer();
    return true;
  }

  reasonText() {
    const s = this.s;
    if (!s.over) return '';
    const loser = s.winner >= 0 ? this.seats[1 - s.winner].name : '';
    switch (s.reason) {
      case 'few': return loser + ' hat nur noch zwei Steine.';
      case 'blocked': return loser + ' kann keinen Stein mehr ziehen.';
      case 'timeout': return loser + ' hat zu lange gebraucht.';
      case 'repeat': return 'Dieselbe Stellung gab es dreimal.';
      case 'quiet': return 'So viele Züge ohne Mühle: ' + s.drawAfter + '.';
      default: return '';
    }
  }

  result() {
    const s = this.s;
    if (!s.over) return null;
    if (s.draw) return { winners: [], draw: true, reason: this.reasonText() };
    return { winners: [this.seats[s.winner].id], draw: false, reason: this.reasonText() };
  }

  view(id) {
    const s = this.s;
    const me = this.seatIndex(id);
    const mine = !s.over && me === s.turn;
    const phase = s.over ? 'over' : s.pending ? 'remove' : phaseOf(s, s.turn);
    const mills = [];
    for (const m of topology(s.diag).mills) {
      const p = s.pts[m[0]];
      if (p >= 0 && m.every((x) => s.pts[x] === p)) mills.push({ p, cells: m });
    }
    let places = [];
    let rem = [];
    const dests = {};
    if (mine) {
      if (s.pending) rem = removable(s, 1 - s.turn);
      else if (phase === 'place') places = emptyPoints(s);
      else for (const a of baseActions(s)) (dests[a.from] ||= []).push(a.to);
    }
    return {
      game: 'muehle',
      diag: s.diag,
      stones: s.stones,
      fly: s.fly,
      protect: s.protect,
      seats: this.seats.map((x) => ({ id: x.id, name: x.name, bot: !!x.bot, out: false })),
      pts: s.pts.slice(),
      toPlace: s.toPlace.slice(),
      onBoard: s.onBoard.slice(),
      total: [total(s, 0), total(s, 1)],
      turn: s.over ? -1 : s.turn,
      you: me,
      pending: s.pending,
      phase,
      places,
      dests,
      removable: rem,
      mills,
      last: { ...s.last },
      timer: this.deadline && !s.over ? { left: Math.max(0, this.deadline - this.clock()), total: this.cfg.timer * 1000 } : null,
      outcome: this.result(),
    };
  }
}
