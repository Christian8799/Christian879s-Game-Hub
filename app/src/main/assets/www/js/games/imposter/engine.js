import {
  RESULT_SECONDS, GUESS_SECONDS, norm, checkHint, cleanGuess, guessMatches, leaksWord,
  pickSecret, clampImposters, assignRoles, tallyVotes,
} from './rules.js';
import { VAGUE_HINTS } from './words.js';
import { pick } from '../../util.js';

let SEQ = 0;

const ok = () => ({ ok: true });
const fail = (error) => ({ ok: false, error });

/**
 * Spiel-Engine für Imposter (läuft im Browser des Hosts). Schnittstelle wie bei jedem Spiel:
 * awaiting(), act(id, aktion), view(id), result(), tick(jetzt).
 *
 * Phasen:  reveal -> hints -> [discuss] -> vote -> voteResult -> (vote: Stichwahl | hints: nächste Runde | guess) -> over
 *
 * Aktionen:
 *   { t: 'ack' }                        Rolle gesehen (reveal)
 *   { t: 'hint', text }                 Hinweis (hints); im mündlichen Modus ohne Text = "Fertig"
 *   { t: 'ready' }                      Diskussion beenden (discuss) bzw. Ergebnis überspringen (voteResult)
 *   { t: 'vote', target }               Sitz-Id oder 'skip' (vote)
 *   { t: 'guess', text }                Wort-Tipp eines entlarvten Imposters (guess)
 *
 * Geheim bleiben Wort, Rollen und laufende Stimmen: view(id) enthält sie nur für den, der sie sehen darf.
 */
export class ImposterEngine {
  constructor(cfg, seats, rng = Math.random, clock = Date.now) {
    this.cfg = cfg;
    this.seats = seats;
    this.rng = rng;
    this.clock = clock;
    const n = this.n = seats.length;

    this.k = clampImposters(cfg.imposters, n);
    this.roles = assignRoles(n, this.k, rng);
    this.secret = pickSecret(cfg, rng);
    this.start = Math.floor(rng() * n);
    this.roundId = 'r' + (++SEQ) + '-' + Math.floor(rng() * 1e6).toString(36);

    this.out = new Array(n).fill(false);
    this.revealed = {}; // Sitz -> Rolle, nur bei "Rolle aufdecken"
    this.phase = 'reveal';
    this.acked = new Array(n).fill(false);
    this.cycle = 0;
    this.order = [];
    this.pos = 0;
    this.hints = [];
    this.ready = new Array(n).fill(false);
    this.votes = new Array(n).fill(null);
    this.changes = new Array(n).fill(0);
    this.runoff = null;
    this.pendingRunoff = null;
    this.resultReady = new Array(n).fill(false);
    this.lastResult = null;
    this.guessers = [];
    this.guesses = new Array(n).fill(null);
    this.winner = null;
    this.reason = '';
    this.deadline = 0;
    this.total = 0;
  }

  // ------------------------------------------------------------ Hilfen

  seatIndex(id) { return this.seats.findIndex((x) => x.id === id); }
  idOf(i) { return this.seats[i].id; }
  isAlive(i) { return !this.out[i]; }
  aliveSeats() { return this.seats.map((_, i) => i).filter((i) => !this.out[i]); }
  speaker() { return this.order[this.pos % this.order.length]; }

  arm(seconds) {
    this.total = seconds * 1000;
    this.deadline = seconds > 0 ? this.clock() + this.total : 0;
  }

  // ------------------------------------------------------------ Wer ist gefragt?

  awaiting() {
    const ids = (list) => list.map((i) => this.idOf(i));
    switch (this.phase) {
      case 'reveal': return ids(this.seats.map((_, i) => i).filter((i) => !this.acked[i]));
      case 'hints': return [this.idOf(this.speaker())];
      case 'discuss': return ids(this.aliveSeats().filter((i) => !this.ready[i]));
      case 'vote': return ids(this.aliveSeats().filter((i) => this.votes[i] === null));
      case 'guess': return ids(this.guessers.filter((i) => !this.guesses[i]));
      default: return []; // voteResult wartet nur auf die Zeit, over ist vorbei
    }
  }

  // ------------------------------------------------------------ Aktionen

  act(id, a) {
    if (this.phase === 'over') return fail('Das Spiel ist beendet.');
    const p = this.seatIndex(id);
    if (p < 0) return fail('Du spielst nicht mit.');
    if (!a || typeof a !== 'object' || typeof a.t !== 'string') return fail('Unbekannte Aktion.');
    switch (a.t) {
      case 'ack': return this.actAck(p);
      case 'hint': return this.actHint(p, a);
      case 'ready': return this.actReady(p);
      case 'vote': return this.actVote(p, a);
      case 'guess': return this.actGuess(p, a);
      default: return fail('Unbekannte Aktion.');
    }
  }

  actAck(p) {
    if (this.phase !== 'reveal') return fail('Die Rollen sind schon verteilt.');
    if (this.acked[p]) return fail('Du hast deine Rolle schon bestätigt.');
    this.acked[p] = true;
    if (this.acked.every(Boolean)) this.beginCycle();
    return ok();
  }

  actHint(p, a) {
    if (this.phase !== 'hints') return fail('Gerade wird kein Hinweis gegeben.');
    if (p !== this.speaker()) return fail('Du bist nicht dran.');
    if (this.cfg.hintMode === 'spoken') {
      if (a.text != null && a.text !== '') return fail('Der Hinweis wird laut gesagt – tippe auf „Fertig“.');
      this.pushHint(p, null, false);
      return ok();
    }
    let v = checkHint(a.text, this.secret.word);
    // Bots kennen das Wort als Imposter nicht und könnten es zufällig treffen. Ihr Hinweis wird dann unauffällig ersetzt,
    // damit ein Bot nie hängen bleibt und niemand an der Ablehnung erkennt, wer Imposter ist.
    if (!v.ok && v.leak && this.seats[p].bot) v = { ok: true, text: this.neutralHint() };
    if (!v.ok) return fail(v.error);
    this.pushHint(p, v.text, false);
    return ok();
  }

  actReady(p) {
    if (this.phase === 'discuss') {
      if (this.out[p]) return fail('Du bist ausgeschieden.');
      if (this.ready[p]) return fail('Du hast schon „Weiter“ gedrückt.');
      this.ready[p] = true;
      if (this.aliveSeats().every((i) => this.ready[i])) this.enterVote();
      return ok();
    }
    if (this.phase === 'voteResult') {
      if (this.out[p]) return fail('Du bist ausgeschieden.');
      if (this.resultReady[p]) return fail('Du hast schon „Weiter“ gedrückt.');
      this.resultReady[p] = true;
      const humans = this.aliveSeats().filter((i) => !this.seats[i].bot);
      if (humans.every((i) => this.resultReady[i])) this.endResult();
      return ok();
    }
    return fail('Das geht gerade nicht.');
  }

  actVote(p, a) {
    if (this.phase !== 'vote') return fail('Gerade wird nicht abgestimmt.');
    if (this.out[p]) return fail('Du bist ausgeschieden und darfst nicht abstimmen.');
    let val;
    if (a.target === 'skip') {
      if (!this.cfg.allowSkip) return fail('Enthaltung ist hier nicht erlaubt.');
      val = 'skip';
    } else {
      const t = typeof a.target === 'string' ? this.seatIndex(a.target) : -1;
      if (t < 0) return fail('Das ist kein Mitspieler.');
      if (t === p) return fail('Du kannst nicht für dich selbst stimmen.');
      if (this.out[t]) return fail('Dieser Spieler ist schon ausgeschieden.');
      if (this.runoff && !this.runoff.includes(t)) return fail('In der Stichwahl zählen nur die Spieler mit Stimmengleichstand.');
      val = t;
    }
    const prev = this.votes[p];
    if (prev === val) return ok(); // dieselbe Stimme nochmal: nichts zu tun
    if (prev !== null) {
      if (this.changes[p] >= 1) return fail('Du kannst deine Stimme nur einmal ändern.');
      this.changes[p]++;
    }
    this.votes[p] = val;
    if (this.aliveSeats().every((i) => this.votes[i] !== null)) this.finalizeVote();
    return ok();
  }

  actGuess(p, a) {
    if (this.phase !== 'guess') return fail('Gerade wird kein Wort geraten.');
    if (!this.guessers.includes(p)) return fail('Du darfst das Wort nicht raten.');
    if (this.guesses[p]) return fail('Du hast schon geraten.');
    const g = cleanGuess(a.text);
    if (!g.ok) return fail(g.error);
    const right = guessMatches(g.text, this.secret.word);
    this.guesses[p] = { text: g.text, ok: right };
    if (right) {
      this.finish('imposters', this.k === 1 ? 'Der Imposter hat das Wort erraten.' : 'Ein Imposter hat das Wort erraten.');
    } else if (this.guessers.every((i) => this.guesses[i])) {
      this.finish('crew', 'Die Crew hat alle Imposter entlarvt – der Wort-Tipp war falsch.');
    }
    return ok();
  }

  // ------------------------------------------------------------ Zeit

  tick(now = this.clock()) {
    if (this.phase === 'over' || !this.deadline || now < this.deadline) return false;
    switch (this.phase) {
      case 'hints': this.pushHint(this.speaker(), null, true); return true;
      case 'discuss': this.enterVote(); return true;
      case 'vote': this.finalizeVote(); return true;
      case 'voteResult': this.endResult(); return true;
      case 'guess':
        for (const i of this.guessers) if (!this.guesses[i]) this.guesses[i] = { text: null, ok: false };
        this.finish('crew', 'Die Crew hat alle Imposter entlarvt – der Wort-Tipp kam nicht rechtzeitig.');
        return true;
      default: return false;
    }
  }

  // ------------------------------------------------------------ Ablauf

  /** Neue Hinweis-Runde: Es beginnt reihum der nächste Sitz, ausgeschiedene Spieler fehlen. */
  beginCycle() {
    this.cycle++;
    this.order = [];
    for (let k = 0; k < this.n; k++) {
      const i = (this.start + k) % this.n;
      if (!this.out[i]) this.order.push(i);
    }
    this.start = (this.order[0] + 1) % this.n;
    this.pos = 0;
    this.phase = 'hints';
    this.arm(this.cfg.hintTime);
  }

  pushHint(p, text, skipped) {
    const round = Math.floor(this.pos / this.order.length) + 1;
    this.hints.push({ cycle: this.cycle, round, seat: p, text, skipped });
    this.pos++;
    if (this.pos >= this.order.length * this.cfg.hintRounds) {
      if (this.cfg.discussTime > 0) {
        this.phase = 'discuss';
        this.ready = new Array(this.n).fill(false);
        this.arm(this.cfg.discussTime);
      } else {
        this.enterVote();
      }
    } else {
      this.arm(this.cfg.hintTime);
    }
  }

  /** Ersatz-Hinweis für Bots: ein unverfängliches Wort, das noch nicht gesagt wurde. */
  neutralHint() {
    const used = new Set(this.hints.map((h) => norm(h.text)));
    const free = VAGUE_HINTS.filter((w) => !used.has(norm(w)) && !leaksWord(w, this.secret.word));
    return pick(free.length ? free : VAGUE_HINTS, this.rng);
  }

  enterVote(candidates = null) {
    this.phase = 'vote';
    this.votes = new Array(this.n).fill(null);
    this.changes = new Array(this.n).fill(0);
    this.runoff = candidates;
    this.arm(this.cfg.voteTime);
  }

  finalizeVote() {
    const alive = this.out.map((o) => !o);
    const t = tallyVotes(this.votes, alive);
    const rows = this.aliveSeats().map((i) => {
      const v = this.votes[i];
      return { voter: this.idOf(i), target: typeof v === 'number' ? this.idOf(v) : v === 'skip' ? 'skip' : null };
    });
    const counts = {};
    for (const [target, n] of t.counts) counts[this.idOf(target)] = n;

    let outcome;
    let gone = [];
    if (t.leaders.length === 0) outcome = 'nobody';
    else if (t.leaders.length === 1) { outcome = 'out'; gone = t.leaders; }
    else if (this.cfg.tieRule === 'all') { outcome = 'out'; gone = t.leaders; }
    else if (this.cfg.tieRule === 'revote' && !this.runoff) outcome = 'runoff';
    else outcome = 'tie';

    for (const i of gone) {
      this.out[i] = true;
      if (this.cfg.revealRole) this.revealed[i] = this.roles[i];
    }
    this.pendingRunoff = outcome === 'runoff' ? t.leaders : null;
    this.lastResult = {
      cycle: this.cycle,
      runoff: !!this.runoff,
      outcome,
      rows,
      counts,
      abstained: t.abstained,
      tied: t.leaders.length > 1 ? t.leaders.map((i) => this.idOf(i)) : [],
      out: gone.map((i) => (this.cfg.revealRole ? { id: this.idOf(i), role: this.roles[i] } : { id: this.idOf(i) })),
    };
    this.phase = 'voteResult';
    this.resultReady = new Array(this.n).fill(false);
    this.arm(RESULT_SECONDS);
  }

  endResult() {
    if (this.pendingRunoff) {
      const cand = this.pendingRunoff;
      this.pendingRunoff = null;
      this.enterVote(cand);
      return;
    }
    const aliveImp = this.aliveSeats().filter((i) => this.roles[i] === 'imposter').length;
    const aliveCrew = this.aliveSeats().length - aliveImp;
    if (aliveImp === 0) {
      if (this.cfg.imposterGuess) this.enterGuess();
      else this.finish('crew', 'Die Crew hat alle Imposter entlarvt.');
    } else if (aliveImp >= aliveCrew) {
      this.finish('imposters', 'Die Imposter sind nicht mehr in der Unterzahl.');
    } else if (this.cycle >= this.cfg.cycles) {
      this.finish('imposters', 'Die Imposter sind unentdeckt geblieben.');
    } else {
      this.beginCycle();
    }
  }

  enterGuess() {
    this.phase = 'guess';
    this.guessers = this.seats.map((_, i) => i).filter((i) => this.roles[i] === 'imposter');
    this.guesses = new Array(this.n).fill(null);
    this.arm(GUESS_SECONDS);
  }

  finish(team, reason) {
    this.phase = 'over';
    this.winner = team;
    this.reason = reason;
    this.deadline = 0;
  }

  // ------------------------------------------------------------ Ergebnis und Sicht

  result() {
    if (this.phase !== 'over') return null;
    const imp = this.winner === 'imposters';
    return {
      winners: this.seats.filter((_, i) => (this.roles[i] === 'imposter') === imp).map((s) => s.id),
      draw: false,
      team: this.winner,
      reason: this.reason,
    };
  }

  /**
   * Die Sicht eines Sitzes. Das Geheimwort steht nur bei lebenden Crew-Mitgliedern darin (am Ende bei allen),
   * fremde Rollen nur nach dem Ende (oder bei "Rolle aufdecken" für Ausgeschiedene), Stimmen erst nach der Auswertung.
   */
  view(id) {
    const me = this.seatIndex(id);
    const over = this.phase === 'over';
    const alive = me >= 0 && !this.out[me];
    const role = me >= 0 ? this.roles[me] : null;
    const cat = this.secret.category.name;
    const showCategory = me >= 0 && ((role === 'crew' && alive)
      || (role === 'imposter' && this.cfg.imposterKnowsCategory && (alive || this.phase === 'guess')));

    const v = {
      game: 'imposter',
      roundId: this.roundId,
      phase: this.phase,
      cycle: this.cycle,
      cycles: this.cfg.cycles,
      hintMode: this.cfg.hintMode,
      hintRounds: this.cfg.hintRounds,
      imposters: this.k,
      opts: {
        revealRole: this.cfg.revealRole,
        imposterGuess: this.cfg.imposterGuess,
        allowSkip: this.cfg.allowSkip,
        tieRule: this.cfg.tieRule,
        discuss: this.cfg.discussTime > 0,
      },
      seats: this.seats.map((s, i) => ({
        id: s.id,
        name: s.name,
        bot: !!s.bot,
        out: this.out[i],
        role: over ? this.roles[i] : (this.revealed[i] || null),
      })),
      you: me,
      me: me < 0 ? null : {
        role,
        word: alive && role === 'crew' ? this.secret.word : null,
        category: showCategory ? cat : null,
        mates: role === 'imposter' && this.cfg.imposterKnowEachOther
          ? this.seats.filter((_, i) => i !== me && this.roles[i] === 'imposter').map((s) => s.id) : [],
        done: this.phase === 'reveal' ? this.acked[me] : this.phase === 'discuss' ? this.ready[me]
          : this.phase === 'voteResult' ? this.resultReady[me] : false,
      },
      pending: this.awaiting(),
      turn: this.phase === 'hints' ? this.speaker() : -1,
      round: this.phase === 'hints' ? Math.floor(this.pos / this.order.length) + 1 : 0,
      order: this.order.slice(),
      hints: this.hints.map((h) => ({ cycle: h.cycle, round: h.round, seat: h.seat, text: h.text, skipped: h.skipped })),
      timer: this.deadline && !over ? { left: Math.max(0, this.deadline - this.clock()), total: this.total } : null,
      vote: null,
      result: null,
      guess: null,
      reveal: null,
      outcome: this.result(),
    };

    if (this.phase === 'vote') {
      const mine = me >= 0 ? this.votes[me] : null;
      v.vote = {
        runoff: !!this.runoff,
        candidates: this.runoff ? this.runoff.map((i) => this.idOf(i)) : null,
        mine: typeof mine === 'number' ? this.idOf(mine) : mine,
        changesLeft: me >= 0 && alive ? 1 - this.changes[me] : 0,
        voted: this.aliveSeats().filter((i) => this.votes[i] !== null).length,
        total: this.aliveSeats().length,
      };
    }
    if (this.lastResult && (this.phase === 'voteResult' || this.phase === 'guess' || over)) {
      v.result = this.lastResult;
    }
    if (this.phase === 'voteResult') {
      const humans = this.aliveSeats().filter((i) => !this.seats[i].bot);
      v.resultWait = { done: humans.filter((i) => this.resultReady[i]).length, need: humans.length };
    }
    if (this.phase === 'guess') {
      v.guess = {
        by: this.guessers.map((i) => this.idOf(i)),
        done: this.guessers.filter((i) => this.guesses[i]).map((i) => this.idOf(i)),
      };
    }
    if (over) {
      v.reveal = {
        word: this.secret.word,
        category: cat,
        winner: this.winner,
        reason: this.reason,
        guesses: this.guessers.filter((i) => this.guesses[i]).map((i) => ({ id: this.idOf(i), text: this.guesses[i].text, ok: this.guesses[i].ok })),
      };
    }
    return v;
  }
}
