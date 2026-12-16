// Spiel-Engine für Stadt Land Fluss (läuft im Browser des Hosts). Dieselbe Schnittstelle wie bei jedem Spiel:
// awaiting(), act(id, aktion), view(id), result(), tick(jetzt).
//
// Phasen einer Runde: letter (Buchstabe, 3 s) → write (alle schreiben) → collect (Nachspielzeit, Endstände einsammeln)
// → review (Mitspieler prüfen, nur bei „vote“) → scores (Punkte) → nächste Runde oder over.
//
// Aktionen (alles andere wird abgelehnt):
//   { t: 'draft', answers }          Entwurf sichern (write/collect), wird niemandem gezeigt
//   { t: 'submit', answers }         Endstand (collect); Bots dürfen schon in write abgeben und dabei mit stop: true stoppen
//   { t: 'stop', answers? }          „Stopp!“ (write); answers sichert den letzten Stand gleich mit
//   { t: 'flag', cat, who, on }      Antwort anzweifeln (review, nur „vote“)
//   { t: 'done', flags? }            Prüfung abgeschlossen; Bots dürfen ihre Zweifel [{ cat, who }] gleich mitschicken
//   { t: 'next' }                    Weiter nach den Punkten
import { BOT_MIN_MS, BOT_PACE, categoriesOf, checkAnswers, drawLetter, evaluate, isFilled, votesNeeded } from './rules.js';

const LETTER_MS = 3000; // Anzeige des Buchstabens vor dem Start
const SCORES_MS = 15000; // danach geht es automatisch weiter
const COLLECT_SLACK_MS = 3000; // so lange dürfen Clients nach der Nachspielzeit noch ihren Endstand schicken
const BOT_WAIT_MS = 45000; // Obergrenze, falls ein Bot nicht mehr antwortet

const fail = (error) => ({ ok: false, error });
const OK = { ok: true };

export class SlfEngine {
  constructor(cfg, seats, rng = Math.random, clock = Date.now) {
    this.cfg = cfg;
    this.seats = seats;
    this.rng = rng;
    this.clock = clock;
    this.cats = categoriesOf(cfg);
    this.roundId = Math.floor(rng() * 1e9).toString(36);
    this.totals = seats.map(() => 0);
    this.history = [];
    this.used = [];
    this.round = 0;
    this.seen = 0; // zuletzt an tick() übergebene Zeit
    this.sig = '';
    this.scored = null;
    this.startRound(clock());
  }

  // ------------------------------------------------------------ Zeit und Hilfen

  now() { return Math.max(this.clock(), this.seen); }

  seatIndex(id) { return this.seats.findIndex((s) => s.id === id); }

  blank() { return this.cats.map(() => ''); }

  votesOf(c, p) { return this.flags.get(c + ':' + p)?.size ?? 0; }

  /** Wann der Bot im Sitz i mit dem Schreiben „fertig“ ist (simuliert, abhängig von seiner Stärke). */
  botReadyAt(i) {
    const pace = BOT_PACE[this.seats[i].diff] ?? BOT_PACE.mittel;
    return this.writeStart + Math.max(BOT_MIN_MS, pace * this.cats.length * this.jitter[i]);
  }

  evaluation() {
    return evaluate({
      answers: this.answers,
      letter: this.letter,
      categories: this.cats,
      cfg: this.cfg,
      votes: (c, p) => this.votesOf(c, p),
      stoppedBy: this.stoppedBy,
    });
  }

  // ------------------------------------------------------------ Phasenwechsel

  startRound(now) {
    this.round += 1;
    this.letter = drawLetter(this.used, this.cfg.hardLetters, this.rng);
    this.used.push(this.letter);
    this.answers = this.seats.map(() => this.blank());
    this.submitted = this.seats.map(() => false);
    this.submitAt = this.seats.map(() => -1);
    this.flags = new Map();
    this.done = this.seats.map(() => false);
    this.confirmed = this.seats.map(() => false);
    this.stoppedBy = -1;
    this.scored = null;
    this.phase = 'letter';
    this.deadline = now + LETTER_MS;
    this.deadlineTotal = LETTER_MS;
    this.graceEnd = 0;
  }

  beginWrite(now) {
    this.phase = 'write';
    this.writeStart = now;
    this.jitter = this.seats.map(() => 0.75 + 0.5 * this.rng());
    this.deadline = this.cfg.roundTime > 0 ? now + this.cfg.roundTime * 1000 : 0;
    this.deadlineTotal = this.cfg.roundTime * 1000;
  }

  beginCollect(now, by) {
    this.phase = 'collect';
    this.stoppedBy = by;
    this.graceEnd = now + this.cfg.grace * 1000;
    this.deadline = this.cfg.grace > 0 ? this.graceEnd : 0;
    this.deadlineTotal = this.cfg.grace * 1000;
  }

  /** Alle Endstände da? Menschen liefern ihren Endstand frühestens nach der Nachspielzeit, Bots antworten immer. */
  collectDone(now) {
    if (now < this.graceEnd) return false;
    const humansIn = this.seats.every((s, i) => s.bot || this.submitAt[i] >= this.graceEnd);
    const botsIn = this.seats.every((s, i) => !s.bot || this.submitted[i]);
    return (humansIn || now >= this.graceEnd + COLLECT_SLACK_MS) && (botsIn || now >= this.graceEnd + BOT_WAIT_MS);
  }

  afterCollect(now) {
    if (this.cfg.validation === 'vote') {
      this.phase = 'review';
      this.deadline = this.cfg.voteTime > 0 ? now + this.cfg.voteTime * 1000 : 0;
      this.deadlineTotal = this.cfg.voteTime * 1000;
    } else {
      this.beginScores(now);
    }
  }

  beginScores(now) {
    this.scored = this.evaluation();
    this.totals = this.totals.map((t, p) => t + this.scored.totals[p]);
    this.history.push({ letter: this.letter, scores: this.scored.totals.slice() });
    this.phase = 'scores';
    this.deadline = now + SCORES_MS;
    this.deadlineTotal = SCORES_MS;
  }

  nextRound(now) {
    const noLetter = drawLetter(this.used, this.cfg.hardLetters, () => 0) === null;
    if (this.round >= this.cfg.rounds || noLetter) {
      this.phase = 'over';
      this.deadline = 0;
    } else {
      this.startRound(now);
    }
  }

  /** Ein Phasenwechsel, falls seine Bedingung erfüllt ist. */
  advance(now) {
    switch (this.phase) {
      case 'letter':
        if (now < this.deadline) return false;
        this.beginWrite(now);
        return true;
      case 'write':
        if (!this.deadline || now < this.deadline) return false;
        this.beginCollect(now, -1);
        return true;
      case 'collect':
        if (!this.collectDone(now)) return false;
        this.afterCollect(now);
        return true;
      case 'review':
        if (!(this.deadline && now >= this.deadline) && !this.done.every(Boolean)) return false;
        this.beginScores(now);
        return true;
      case 'scores':
        if (now < this.deadline && !this.confirmed.every(Boolean)) return false;
        this.nextRound(now);
        return true;
      default:
        return false;
    }
  }

  /** Führt fällige Phasenwechsel aus; true, wenn sich dabei oder durch fertige Bots etwas geändert hat. */
  step(now) {
    let changed = false;
    for (let guard = 0; guard < 8 && this.advance(now); guard++) changed = true;
    const sig = this.awaiting().join('|');
    if (sig !== this.sig) { this.sig = sig; changed = true; }
    return changed;
  }

  tick(now = this.clock()) {
    this.seen = Math.max(this.seen, now);
    return this.step(this.seen);
  }

  // ------------------------------------------------------------ Schnittstelle

  /** Sitze, von denen das Spiel gerade wirklich etwas erwartet. */
  awaiting() {
    const now = this.now();
    const ids = [];
    this.seats.forEach((s, i) => {
      let waits = false;
      if (this.phase === 'write') waits = !!s.bot && !this.submitted[i] && now >= this.botReadyAt(i);
      else if (this.phase === 'collect') waits = s.bot ? !this.submitted[i] : this.submitAt[i] < this.graceEnd;
      else if (this.phase === 'review') waits = !this.done[i];
      else if (this.phase === 'scores') waits = !this.confirmed[i];
      if (waits) ids.push(s.id);
    });
    return ids;
  }

  act(id, a) {
    try {
      const r = this.dispatch(id, a);
      if (r.ok) this.step(this.now());
      return r;
    } catch (e) {
      return fail('Ungültige Aktion.');
    }
  }

  dispatch(id, a) {
    const p = this.seatIndex(id);
    if (p < 0) return fail('Du spielst nicht mit.');
    if (!a || typeof a !== 'object' || Array.isArray(a)) return fail('Unbekannte Aktion.');
    if (this.phase === 'over') return fail('Das Spiel ist beendet.');
    const now = this.now();
    const bot = !!this.seats[p].bot;

    switch (a.t) {
      case 'draft': {
        if (this.phase !== 'write' && this.phase !== 'collect') return fail('Entwürfe gibt es nur beim Schreiben.');
        if (bot) return fail('Bots schreiben keine Entwürfe.');
        const r = checkAnswers(a.answers, this.cats.length);
        if (!r.ok) return r;
        if (!(this.phase === 'collect' && this.submitAt[p] >= this.graceEnd)) this.answers[p] = r.answers;
        return OK;
      }
      case 'submit': {
        if (this.phase === 'write' ? !bot : this.phase !== 'collect') return fail('Abgeben ist erst nach „Stopp!“ möglich.');
        if (a.stop !== undefined && typeof a.stop !== 'boolean') return fail('Ungültige Aktion.');
        const r = checkAnswers(a.answers, this.cats.length);
        if (!r.ok) return r;
        if (a.stop === true) {
          if (!bot || this.phase !== 'write') return fail('Nur Bots dürfen beim Abgeben stoppen.');
          if (this.cfg.stopRule === 'full' && !isFilled(r.answers)) return fail('Stopp ist erst möglich, wenn alle Felder ausgefüllt sind.');
        }
        this.answers[p] = r.answers;
        this.submitted[p] = true;
        this.submitAt[p] = now;
        if (a.stop === true) this.beginCollect(now, p);
        return OK;
      }
      case 'stop': {
        if (this.phase !== 'write') return fail('Stopp ist nur während der Schreibzeit möglich.');
        let answers = this.answers[p];
        if (a.answers !== undefined) {
          const r = checkAnswers(a.answers, this.cats.length);
          if (!r.ok) return r;
          answers = r.answers;
        }
        if (this.cfg.stopRule === 'full' && !isFilled(answers)) return fail('Stopp ist erst möglich, wenn alle Felder ausgefüllt sind.');
        this.answers[p] = answers; // erst nach allen Prüfungen: eine abgelehnte Aktion ändert nichts
        this.beginCollect(now, p);
        return OK;
      }
      case 'flag': {
        const c = this.checkFlag(p, a.cat, a.who);
        if (!c.ok) return c;
        if (typeof a.on !== 'boolean') return fail('Ungültige Aktion.');
        this.setFlag(c.cat, c.q, p, a.on);
        return OK;
      }
      case 'done': {
        if (this.phase !== 'review') return fail('Die Prüfung läuft gerade nicht.');
        if (a.flags !== undefined) {
          if (!bot) return fail('Zweifel schickt man einzeln.');
          if (!Array.isArray(a.flags) || a.flags.length > this.cats.length * this.seats.length) return fail('Ungültige Aktion.');
          const list = [];
          for (const f of a.flags) {
            const c = f && typeof f === 'object' ? this.checkFlag(p, f.cat, f.who) : fail('Ungültige Aktion.');
            if (!c.ok) return c;
            list.push(c);
          }
          for (const c of list) this.setFlag(c.cat, c.q, p, true);
        }
        this.done[p] = true;
        return OK;
      }
      case 'next':
        if (this.phase !== 'scores') return fail('Gerade gibt es nichts zu bestätigen.');
        this.confirmed[p] = true;
        return OK;
      default:
        return fail('Unbekannte Aktion.');
    }
  }

  /** Darf Sitz p die Antwort von „who“ in Kategorie „cat“ anzweifeln? */
  checkFlag(p, cat, who) {
    if (this.phase !== 'review') return fail('Zweifeln ist nur in der Prüfphase möglich.');
    if (this.cfg.validation !== 'vote') return fail('Hier wird nicht abgestimmt.');
    if (!Number.isInteger(cat) || cat < 0 || cat >= this.cats.length) return fail('Ungültige Kategorie.');
    const q = typeof who === 'string' ? this.seatIndex(who) : -1;
    if (q < 0) return fail('Unbekannter Spieler.');
    if (q === p) return fail('Eigene Antworten kannst du nicht anzweifeln.');
    const cell = this.evaluation().rows[cat][q];
    if (cell.status === 'empty') return fail('Hier steht keine Antwort.');
    if (cell.known) return fail('Dieses Wort steht im Wörterbuch.');
    if (!cell.flaggable) return fail('Diese Antwort ist schon ungültig.');
    return { ok: true, cat, q };
  }

  setFlag(c, q, p, on) {
    const key = c + ':' + q;
    if (!this.flags.has(key)) this.flags.set(key, new Set());
    const set = this.flags.get(key);
    if (on) set.add(p); else set.delete(p);
  }

  result() {
    if (this.phase !== 'over') return null;
    const best = Math.max(...this.totals);
    const top = this.seats.filter((_, i) => this.totals[i] === best);
    if (top.length === this.seats.length) return { winners: [], draw: true, reason: 'Alle haben ' + best + ' Punkte.' };
    return {
      winners: top.map((s) => s.id),
      draw: false,
      reason: 'Höchste Punktzahl: ' + best + ' nach ' + this.history.length + (this.history.length === 1 ? ' Runde.' : ' Runden.'),
    };
  }

  timer() {
    if (!this.deadline || this.phase === 'over') return null;
    return { left: Math.max(0, this.deadline - this.now()), total: this.deadlineTotal };
  }

  /** Sicht für einen Sitz (oder Zuschauer, you = -1). Vor der Prüfung stehen hier nur die eigenen Antworten. */
  view(id) {
    const me = this.seatIndex(id);
    const showReview = this.phase === 'review' || this.phase === 'scores' || this.phase === 'over';
    const ev = showReview ? (this.scored ?? this.evaluation()) : null;
    const scored = !!this.scored;
    const mine = (c, q) => me >= 0 && !!this.flags.get(c + ':' + q)?.has(me);
    return {
      game: 'slf',
      roundId: this.roundId,
      seats: this.seats.map((s) => ({ id: s.id, name: s.name, bot: !!s.bot, out: false })),
      you: me,
      outcome: this.result(),
      timer: this.timer(),
      phase: this.phase,
      round: this.round,
      rounds: this.cfg.rounds,
      letter: this.letter,
      categories: this.cats.slice(),
      rules: {
        stopRule: this.cfg.stopRule,
        validation: this.cfg.validation,
        scoring: this.cfg.scoring,
        dictionary: this.cfg.dictionary,
        grace: this.cfg.grace,
        stopBonus: this.cfg.stopBonus,
        roundTime: this.cfg.roundTime,
        need: votesNeeded(this.seats.length),
      },
      answers: me >= 0 ? this.answers[me].slice() : [],
      submitted: this.seats.map((_, i) => this.submitted[i] && (this.phase === 'write' || this.phase === 'collect')),
      stoppedBy: this.phase === 'write' || this.phase === 'letter' ? -1 : this.stoppedBy,
      review: ev ? ev.rows.map((cells, c) => ({
        cat: this.cats[c],
        cells: cells.map((x, q) => ({
          text: x.text,
          status: x.status,
          known: x.known,
          flaggable: x.flaggable && this.cfg.validation === 'vote' && !scored && this.phase === 'review' && q !== me && me >= 0,
          votes: x.votes,
          mine: mine(c, q),
          pts: scored ? x.pts : null,
        })),
      })) : null,
      bonus: ev && scored ? ev.bonus.slice() : null,
      ready: this.phase === 'review' ? this.done.slice() : this.phase === 'scores' ? this.confirmed.slice() : [],
      roundScores: ev && scored ? ev.totals.slice() : null,
      totals: this.totals.slice(),
      history: this.history.map((h) => ({ letter: h.letter, scores: h.scores.slice() })),
    };
  }
}
