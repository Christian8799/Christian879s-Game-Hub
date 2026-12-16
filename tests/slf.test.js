import test from 'node:test';
import assert from 'node:assert/strict';
import slf from '../app/src/main/assets/www/js/games/slf/index.js';
import { normalize, cleanAnswer } from '../app/src/main/assets/www/js/games/slf/text.js';
import * as rules from '../app/src/main/assets/www/js/games/slf/rules.js';
import { DICT, DICT_CATEGORIES, dictKeyOf, wordsFor, isKnown, dictSize } from '../app/src/main/assets/www/js/games/slf/dict.js';
import { botAct } from '../app/src/main/assets/www/js/games/slf/bot.js';
import { Emitter } from '../app/src/main/assets/www/js/util.js';
import { HostSession } from '../app/src/main/assets/www/js/session.js';

const seeded = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const T0 = 1_000_000;

/** Engine mit steuerbarer Uhr. rng = () => 0 zieht die Buchstaben der Reihe nach: A, B, C … */
function make(o = {}, n = 3, bots = [], rng = () => 0) {
  const clock = { t: T0 };
  const cfg = slf.sanitize({ players: n, validation: 'auto', ...o });
  const seats = Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'S' + (i + 1), bot: bots.includes(i), diff: 'mittel' }));
  const e = slf.createEngine(cfg, seats, rng, () => clock.t);
  const adv = (ms) => { clock.t += ms; return e.tick(clock.t); };
  return { e, clock, seats, cfg, adv };
}
const toWrite = (g) => { g.adv(3000); assert.equal(g.e.phase, 'write'); };
/** Antworten für „A“ aus dem Wörterbuch (klassische Kategorien), pick = Index je Kategorie. */
const WORDS_A = ['Augsburg', 'Argentinien', 'Aare', 'Anna', 'Affe', 'Arzt'];
const ids = (n) => Array.from({ length: n }, (_, i) => 'p' + (i + 1));

/** Spielt eine Runde mit festen Antworten bis zu den Punkten (auto) – p1 ruft Stopp. */
function playRound(g, answers, { stopper = 'p1' } = {}) {
  const { e } = g;
  toWrite(g);
  for (const [id, a] of Object.entries(answers)) if (id !== stopper) assert.ok(e.act(id, { t: 'draft', answers: a }).ok);
  assert.ok(e.act(stopper, { t: 'stop', answers: answers[stopper] }).ok);
  g.adv(g.cfg.grace * 1000);
  for (const [id, a] of Object.entries(answers)) assert.ok(e.act(id, { t: 'submit', answers: a }).ok, id);
}

// ------------------------------------------------------------ Texte und Wörterbuch

test('Normalisierung: Umlaute, Akzente, ß, Leerzeichen und Satzzeichen', () => {
  assert.equal(normalize('Äpfel'), 'apfel');
  assert.equal(normalize('Österreich'), 'osterreich');
  assert.equal(normalize('Übersetzer'), 'ubersetzer');
  assert.equal(normalize('Straße'), 'strasse');
  assert.equal(normalize('Yaoundé'), 'yaounde');
  assert.equal(normalize('  New   York '), 'newyork');
  assert.equal(normalize('Baden-Baden'), 'badenbaden');
  assert.equal(normalize('Œuvre'), 'oeuvre');
  assert.equal(normalize('Łódź'), 'lodz');
  assert.equal(normalize('---'), '');
  assert.equal(normalize(null), '');
  assert.equal(cleanAnswer('  a\tb\u0000c\u200b \n d  '), 'a bc d');
});

test('Wörterbuch: Umfang, Buchstaben, keine Dubletten, saubere Zeichen', () => {
  assert.equal(DICT_CATEGORIES.length, 10);
  assert.ok(dictSize() >= 1800, 'ungefähr 2000 Einträge: ' + dictSize());
  for (const cat of DICT_CATEGORIES) {
    let n = 0;
    for (const [letter, words] of Object.entries(DICT[cat])) {
      assert.match(letter, /^[A-Z]$/);
      const seen = new Set();
      for (const w of words) {
        n++;
        assert.ok(normalize(w).startsWith(letter.toLowerCase()), `${cat}/${letter}: „${w}“ beginnt nicht mit ${letter}`);
        assert.ok(!seen.has(normalize(w)), `${cat}/${letter}: Dublette „${w}“`);
        seen.add(normalize(w));
        assert.match(w, /^[\p{L}][\p{L} '-]*$/u, `${cat}: unerlaubte Zeichen in „${w}“`);
        assert.ok(w.length <= 30 && w === w.trim());
      }
    }
    assert.ok(n >= 120, cat + ' hat nur ' + n + ' Einträge');
  }
});

test('Wörterbuch: Abdeckung der Hauptkategorien über 70 % der Buchstaben, mindestens zwei Wörter je Buchstabe', () => {
  const normal = rules.letterPool(false);
  assert.equal(normal.length, 22);
  for (const cat of ['Stadt', 'Land', 'Name', 'Tier', 'Beruf']) {
    const covered = normal.filter((l) => wordsFor(cat, l).length > 0);
    assert.ok(covered.length / normal.length >= 0.7, cat);
    for (const l of normal) assert.ok(wordsFor(cat, l).length >= 2, `${cat} ${l}`);
  }
});

test('Wörterbuch: Zuordnung der Kategorienamen und Wortsuche', () => {
  assert.equal(dictKeyOf('tier'), 'Tier');
  assert.equal(dictKeyOf(' Vorname '), 'Name');
  assert.equal(dictKeyOf('essen UND trinken'), 'Essen und Trinken');
  assert.equal(dictKeyOf('Koerperteil'), 'Körperteil');
  assert.equal(dictKeyOf('Automarke'), null);
  assert.ok(isKnown('Tier', 'AFFE'));
  assert.ok(isKnown('Stadt', 'wurzburg'), 'Umlaute werden beim Vergleich ignoriert');
  assert.ok(isKnown('Essen und Trinken', 'Apfel') && isKnown('Essen und Trinken', 'äpfel'), 'Umlaut und Grundbuchstabe sind gleich');
  assert.ok(!isKnown('Tier', 'Aaaa'));
  assert.ok(!isKnown('Gibtsnicht', 'Affe'));
});

// ------------------------------------------------------------ Konfiguration

test('Konfiguration wird bereinigt', () => {
  const c = slf.sanitize({ players: 99, rounds: 0, roundTime: 31, grace: 99, voteTime: 7, stopBonus: 7, catSet: 'x', validation: 'y', scoring: 'z', stopRule: 'q', dictionary: 'nein', hardLetters: 1 });
  assert.equal(c.players, 10);
  assert.equal(c.rounds, 1);
  assert.equal(c.roundTime % 15, 0);
  assert.equal(c.grace, 30);
  assert.equal(c.voteTime % 5, 0);
  assert.equal(c.stopBonus % 5, 0);
  assert.equal(c.catSet, 'classic');
  assert.equal(c.validation, 'vote');
  assert.equal(c.scoring, 'classic');
  assert.equal(c.stopRule, 'full');
  assert.equal(c.dictionary, false, 'Text statt Wahrheitswert gilt als „aus“ (wie im gemeinsamen Schema)');
  assert.equal(c.hardLetters, false);
  assert.equal(slf.sanitize({ players: 1 }).players, 2);
});

test('Rundenzahl hängt von den schweren Buchstaben ab und die Bereinigung ist idempotent', () => {
  assert.equal(slf.sanitize({ rounds: 99 }).rounds, 22);
  assert.equal(slf.sanitize({ rounds: 99, hardLetters: true }).rounds, 26);
  assert.equal(slf.sanitize({ rounds: 26, hardLetters: true }).rounds, 26);
  assert.equal(slf.sanitize({ rounds: 26, hardLetters: false }).rounds, 22);
  for (const x of [{}, { rounds: 7, catSet: 'custom', categories: ' Tier ,tier, Auto,, Stadt ' }, { players: 5, hardLetters: true, rounds: 25 }]) {
    const once = slf.sanitize(x);
    assert.deepEqual(slf.sanitize(once), once);
  }
  assert.deepEqual(slf.sanitize(slf.defaults()), slf.defaults());
});

test('Konfiguration: Unsinnseingaben werfen nie', () => {
  for (const x of [null, undefined, 'text', 5, [], [1, 2], { players: {} }, { rounds: Symbol('x') }, { categories: { toString() { throw new Error('x'); } } }, { catSet: 'custom', categories: 12345 }]) {
    const c = slf.sanitize(x);
    assert.equal(typeof c.players, 'number');
    assert.deepEqual(slf.sanitize(c), c);
  }
});

test('Eigene Kategorien: bereinigt, begrenzt, leer fällt auf die klassischen zurück', () => {
  const long = Array.from({ length: 20 }, (_, i) => 'Kategorie' + String.fromCharCode(65 + i)).join(',');
  const c = slf.sanitize({ catSet: 'custom', categories: long });
  const list = rules.categoriesOf(c);
  assert.equal(list.length, 12);
  assert.ok(c.categories.length <= 200);
  assert.equal(rules.cleanCategories('A234567890123456789012345').join('').length, 20, 'Namen auf 20 Zeichen gekürzt');
  assert.deepEqual(rules.cleanCategories('Tier, tier , TIER,  Stadt ,\t,\u0000Auto'), ['Tier', 'Stadt', 'Auto']);
  assert.equal(slf.sanitize({ catSet: 'custom', categories: ' Tier ,tier,\tAuto ,, ' }).categories, 'Tier, Auto', 'der Text kommt bereinigt zurück');
  // „Eigene“ bleibt auswählbar, auch wenn der Text noch leer ist (sonst ließe sich das Textfeld nie öffnen)
  const empty = slf.sanitize({ catSet: 'custom', categories: ' , ' });
  assert.equal(empty.catSet, 'custom');
  assert.deepEqual(rules.categoriesOf(empty), rules.CAT_SETS.classic);
  assert.deepEqual(rules.categoriesOf(slf.sanitize({ catSet: 'short' })), ['Stadt', 'Land', 'Fluss']);
  assert.equal(rules.categoriesOf(slf.sanitize({ catSet: 'extended' })).length, 10);
});

test('Spielerzahl: players(cfg) legt Mindest- und Höchstzahl fest', () => {
  assert.deepEqual(slf.players(slf.sanitize({ players: 4 })), { min: 4, max: 4 });
});

// ------------------------------------------------------------ Buchstaben

test('Buchstaben: ohne schwere Buchstaben nie C, Q, X, Y – und jeder höchstens einmal', () => {
  for (const hard of [false, true]) {
    const rng = seeded(7);
    const used = [];
    for (;;) { const l = rules.drawLetter(used, hard, rng); if (!l) break; assert.ok(!used.includes(l)); used.push(l); }
    assert.equal(used.length, hard ? 26 : 22);
    if (!hard) for (const l of 'CQXY') assert.ok(!used.includes(l));
  }
  // in einer Partie
  const g = make({ rounds: 5 }, 2, [], seeded(3));
  const seen = new Set();
  for (let r = 0; r < 5; r++) {
    assert.ok(!seen.has(g.e.letter));
    seen.add(g.e.letter);
    assert.ok(!'CQXY'.includes(g.e.letter));
    toWrite(g);
    g.adv(g.cfg.roundTime * 1000); // Zeit läuft ab
    g.adv(g.cfg.grace * 1000);
    for (const id of ids(2)) g.e.act(id, { t: 'submit', answers: ['', '', '', '', '', ''] });
    assert.equal(g.e.phase, 'scores');
    g.adv(15000);
  }
  assert.equal(g.e.phase, 'over');
});

// ------------------------------------------------------------ Mehrheit der Zweifel

test('Zweifel: strikte Mehrheit der anderen Spieler', () => {
  assert.deepEqual([2, 3, 4, 5, 6, 10].map(rules.votesNeeded), [1, 2, 2, 3, 3, 5]);
  assert.ok(rules.isDoubted(1, 2));
  assert.ok(!rules.isDoubted(1, 3) && rules.isDoubted(2, 3));
  assert.ok(!rules.isDoubted(1, 4) && rules.isDoubted(2, 4));
  assert.ok(!rules.isDoubted(2, 5) && rules.isDoubted(3, 5));
});

test('Wörterbuchwörter bleiben gültig, egal wie viele Zweifel vorliegen (Regelebene)', () => {
  const cfg = slf.sanitize({ players: 3, validation: 'vote' });
  const answers = [['Augsburg', '', '', '', '', ''], ['Aaa', '', '', '', '', ''], ['', '', '', '', '', '']];
  const r = rules.evaluate({ answers, letter: 'A', categories: rules.CAT_SETS.classic, cfg, votes: () => 99 });
  assert.equal(r.rows[0][0].status, 'solo', 'Augsburg steht im Wörterbuch');
  assert.equal(r.rows[0][1].status, 'invalid', 'Aaa: Mehrheit der Zweifel');
  assert.equal(r.rows[0][0].known, true);
  assert.equal(r.rows[0][1].flaggable, true);
  assert.equal(r.rows[0][0].flaggable, false);
  const auto = rules.evaluate({ answers, letter: 'A', categories: rules.CAT_SETS.classic, cfg: { ...cfg, validation: 'auto' }, votes: () => 99 });
  assert.equal(auto.rows[0][0].votes, 0, 'bei „auto“ gibt es keine Zweifel');
});

// ------------------------------------------------------------ Punkte

const ROUND3 = {
  p1: ['Augsburg', 'Argentinien', 'Aare', 'Anna', 'Affe', 'Arzt'],
  p2: ['Aachen', 'Argentinien', 'Alster', 'anna', 'Ameise', 'ARZT'],
  p3: ['Aaa', '', 'Amur', 'Anja', 'Adler', 'Anwalt'],
};

test('Punkte klassisch: einzigartig 10, doppelt 5 (auch bei anderer Schreibweise), ungültig und leer 0', () => {
  const g = make({ rounds: 1 });
  playRound(g, ROUND3);
  assert.equal(g.e.phase, 'scores');
  const v = g.e.view('p1');
  const status = (c, p) => v.review[c].cells[p].status;
  assert.deepEqual([0, 1, 2].map((p) => status(0, p)), ['ok', 'ok', 'invalid'], 'Aaa ist nicht im Wörterbuch');
  assert.deepEqual([0, 1, 2].map((p) => status(1, p)), ['dup', 'dup', 'empty']);
  assert.deepEqual([0, 1, 2].map((p) => status(3, p)), ['dup', 'dup', 'ok'], 'Groß-/Kleinschreibung egal');
  assert.deepEqual(v.roundScores, [45, 45, 40]);
  assert.deepEqual(v.totals, [45, 45, 40]);
  assert.deepEqual(v.review[0].cells.map((c) => c.pts), [10, 10, 0]);
});

test('Punkte klassisch: 20 für die einzige gültige Antwort', () => {
  const g = make({ rounds: 1 });
  playRound(g, { p1: WORDS_A, p2: ['', '', '', '', '', ''], p3: ['Aaa', '', '', '', '', ''] });
  const v = g.e.view('p2');
  assert.equal(v.review[0].cells[0].status, 'solo');
  assert.equal(v.review[0].cells[0].pts, 20);
  assert.equal(v.roundScores[0], 20 + 20 + 20 + 20 + 20 + 20);
});

test('Punktearten: einfach und 1 pro Antwort', () => {
  const simple = make({ rounds: 1, scoring: 'simple' });
  playRound(simple, { p1: WORDS_A, p2: ['', '', '', '', '', ''], p3: ['', '', '', '', '', ''] });
  assert.deepEqual(simple.e.view('p1').roundScores, [60, 0, 0], 'allein = 10 statt 20');
  const dup = make({ rounds: 1, scoring: 'simple' });
  playRound(dup, { p1: WORDS_A, p2: WORDS_A, p3: ['', '', '', '', '', ''] });
  assert.deepEqual(dup.e.view('p1').roundScores, [30, 30, 0], 'doppelt = 5');
  const flat = make({ rounds: 1, scoring: 'flat' });
  playRound(flat, ROUND3);
  assert.deepEqual(flat.e.view('p1').roundScores, [6, 6, 4]);
});

test('Stopp-Bonus gibt es nur bei lauter gültigen Antworten des Stoppers', () => {
  const win = make({ rounds: 1, stopBonus: 10 });
  playRound(win, ROUND3, { stopper: 'p1' });
  assert.deepEqual(win.e.view('p1').bonus, [10, 0, 0]);
  assert.deepEqual(win.e.view('p1').roundScores, [55, 45, 40]);
  const lose = make({ rounds: 1, stopBonus: 10, stopRule: 'any' });
  playRound(lose, { p1: ['Augsburg', 'Argentinien', 'Aare', 'Anna', 'Affe', 'Aaaa'], p2: ROUND3.p2, p3: ROUND3.p3 }, { stopper: 'p1' });
  assert.deepEqual(lose.e.view('p1').bonus, [0, 0, 0]);
  const none = make({ rounds: 1, stopBonus: 0 });
  playRound(none, ROUND3);
  assert.deepEqual(none.e.view('p1').bonus, [0, 0, 0]);
});

test('Wörterbuch an/aus im Modus „nur Wörterbuch und Buchstabe“', () => {
  const answers = { p1: ['Augsburg', 'Atlantis', 'Aare', 'Anna', 'Affe', 'Arzt'], p2: ['Aachen', 'Aaa', 'Alster', 'Anja', 'Ameise', 'Anwalt'], p3: ['Amsterdam', 'Axx', 'Amur', 'Antje', 'Adler', 'Archäologe'] };
  const on = make({ rounds: 1, dictionary: true });
  playRound(on, answers);
  assert.equal(on.e.view('p1').review[1].cells[0].status, 'invalid', 'Atlantis ist kein Land im Wörterbuch');
  const off = make({ rounds: 1, dictionary: false });
  playRound(off, answers);
  assert.equal(off.e.view('p1').review[1].cells[0].status, 'ok', 'ohne Wörterbuch genügt der Anfangsbuchstabe');
  assert.equal(off.e.view('p1').review[1].cells[1].status, 'ok');
  // falscher Anfangsbuchstabe und zu kurze Antworten sind immer ungültig
  const bad = make({ rounds: 1, dictionary: false });
  playRound(bad, { p1: ['Berlin', 'A', 'Aare', 'Anna', 'Affe', 'Arzt'], p2: ['', '', '', '', '', ''], p3: ['', '', '', '', '', ''] });
  assert.equal(bad.e.view('p1').review[0].cells[0].status, 'invalid');
  assert.equal(bad.e.view('p1').review[1].cells[0].status, 'invalid');
});

test('Eigene Kategorien ohne Wörterbuch: gültig ist alles mit passendem Anfang', () => {
  const g = make({ rounds: 1, catSet: 'custom', categories: 'Automarke, Stadt' }, 2);
  playRound(g, { p1: ['Audi', 'Augsburg'], p2: ['Aston Martin', 'Aaa'] });
  const v = g.e.view('p1');
  assert.deepEqual(v.categories, ['Automarke', 'Stadt']);
  assert.equal(v.review[0].cells[0].status, 'ok');
  assert.equal(v.review[0].cells[1].status, 'ok');
  assert.equal(v.review[1].cells[0].status, 'solo', 'Augsburg bleibt allein übrig');
  assert.equal(v.review[1].cells[1].status, 'invalid', 'Aaa fällt im Stadt-Wörterbuch durch');
});

// ------------------------------------------------------------ Prüfen durch die Mitspieler

function reviewPhase(o = {}, n = 3, answers = ROUND3) {
  const g = make({ rounds: 1, validation: 'vote', voteTime: 30, ...o }, n);
  toWrite(g);
  for (const id of ids(n)) g.e.act(id, { t: 'draft', answers: answers[id] });
  assert.ok(g.e.act('p1', { t: 'stop' }).ok);
  g.adv(g.cfg.grace * 1000);
  for (const id of ids(n)) assert.ok(g.e.act(id, { t: 'submit', answers: answers[id] }).ok);
  assert.equal(g.e.phase, 'review');
  return g;
}

test('Prüfen: Wörterbuchwörter sind gültig, unbekannte zählen erst bei Mehrheit der Zweifel nicht', () => {
  const g = reviewPhase();
  const { e } = g;
  assert.equal(e.view('p1').review[0].cells[2].flaggable, true, 'Aaa kann angezweifelt werden');
  assert.equal(e.view('p1').review[0].cells[1].flaggable, false, 'Aachen steht im Wörterbuch');
  assert.equal(e.view('p3').review[0].cells[2].flaggable, false, 'nicht die eigene Antwort');
  assert.equal(e.view('p1').review[0].cells[2].status, 'ok', 'ohne Zweifel gültig (einzige gültige Aaa)');
  assert.ok(e.act('p1', { t: 'flag', cat: 0, who: 'p3', on: true }).ok);
  assert.equal(e.view('p2').review[0].cells[2].votes, 1);
  assert.equal(e.view('p2').review[0].cells[2].status, 'ok', 'ein Zweifel von zwei Mitspielern genügt noch nicht');
  assert.equal(e.view('p1').review[0].cells[2].mine, true);
  assert.equal(e.view('p2').review[0].cells[2].mine, false);
  assert.ok(e.act('p2', { t: 'flag', cat: 0, who: 'p3', on: true }).ok);
  assert.equal(e.view('p2').review[0].cells[2].status, 'invalid', 'Mehrheit (2 von 2)');
  assert.ok(e.act('p2', { t: 'flag', cat: 0, who: 'p3', on: false }).ok, 'Zweifel zurücknehmen');
  assert.equal(e.view('p2').review[0].cells[2].status, 'ok');
  assert.ok(e.act('p2', { t: 'flag', cat: 0, who: 'p3', on: true }).ok);
  for (const id of ids(3)) assert.ok(e.act(id, { t: 'done' }).ok);
  assert.equal(e.phase, 'scores');
  assert.equal(e.view('p1').review[0].cells[2].pts, 0);
  assert.deepEqual(e.view('p1').roundScores, [45, 45, 40]);
});

test('Prüfen: ungültige Zweifel werden abgelehnt', () => {
  const g = reviewPhase();
  const { e } = g;
  const bad = [
    ['p1', { t: 'flag', cat: 0, who: 'p1', on: true }, /eigene/i],
    ['p1', { t: 'flag', cat: 0, who: 'p2', on: true }, /Wörterbuch/],
    ['p1', { t: 'flag', cat: 1, who: 'p3', on: true }, /keine Antwort/],
    ['p1', { t: 'flag', cat: 9, who: 'p3', on: true }, /Kategorie/],
    ['p1', { t: 'flag', cat: '0', who: 'p3', on: true }, /Kategorie/],
    ['p1', { t: 'flag', cat: 0, who: 'zz', on: true }, /Unbekannt/],
    ['p1', { t: 'flag', cat: 0, who: 7, on: true }, /Unbekannt/],
    ['p1', { t: 'flag', cat: 0, who: 'p3', on: 'ja' }, /Ungültig/],
    ['zz', { t: 'flag', cat: 0, who: 'p3', on: true }, /nicht mit/],
  ];
  for (const [id, a, msg] of bad) {
    const r = e.act(id, a);
    assert.equal(r.ok, false, JSON.stringify(a));
    assert.match(r.error, msg);
  }
  assert.equal(e.view('p1').review[0].cells[2].votes, 0);
  // Bots dürfen mit „done“ Zweifel mitschicken, Menschen nicht
  assert.equal(e.act('p1', { t: 'done', flags: [{ cat: 0, who: 'p3' }] }).ok, false);
});

test('Zweifel gibt es nur im Prüfmodus „vote“; bei „auto“ entfällt die Prüfphase', () => {
  const g = make({ rounds: 1, validation: 'auto' });
  playRound(g, ROUND3);
  assert.equal(g.e.phase, 'scores', 'auto springt von collect direkt zu scores');
  assert.equal(g.e.act('p1', { t: 'flag', cat: 0, who: 'p3', on: true }).ok, false);
  assert.equal(g.e.act('p1', { t: 'done' }).ok, false);
});

test('Prüfzeit: bei 0 wartet das Spiel auf alle, sonst läuft die Zeit ab', () => {
  const timed = reviewPhase({ voteTime: 15 });
  assert.equal(timed.e.view('p1').timer.total, 15000);
  timed.adv(14999);
  assert.equal(timed.e.phase, 'review');
  timed.adv(1);
  assert.equal(timed.e.phase, 'scores');
  const open = reviewPhase({ voteTime: 0 });
  assert.equal(open.e.view('p1').timer, null);
  open.adv(3_600_000);
  assert.equal(open.e.phase, 'review');
  assert.deepEqual(open.e.awaiting(), ids(3));
  assert.ok(open.e.act('p1', { t: 'done' }).ok);
  assert.deepEqual(open.e.awaiting(), ['p2', 'p3']);
});

// ------------------------------------------------------------ Ablauf und Zeiten

test('Ablauf: Buchstabe, Schreiben, Stopp, Nachspielzeit, Punkte, nächste Runde, Ende', () => {
  const g = make({ rounds: 2 });
  const { e } = g;
  assert.equal(e.phase, 'letter');
  assert.equal(e.view('p1').letter, 'A');
  assert.deepEqual(e.awaiting(), []);
  assert.equal(g.adv(2999), false);
  assert.equal(g.adv(1), true);
  assert.equal(e.phase, 'write');
  assert.equal(g.adv(1000), false, 'ohne Änderung meldet tick false');
  assert.ok(e.act('p1', { t: 'stop', answers: WORDS_A }).ok);
  assert.equal(e.phase, 'collect');
  assert.equal(e.view('p2').stoppedBy, 0);
  assert.equal(e.view('p2').timer.total, 5000);
  for (const id of ids(3)) assert.ok(e.act(id, { t: 'submit', answers: WORDS_A }).ok);
  assert.equal(e.phase, 'collect', 'Endstände vor Ablauf der Nachspielzeit beenden sie nicht');
  g.adv(5000);
  assert.deepEqual(e.awaiting(), ids(3), 'jetzt fehlen die Endstände nach Ablauf der Nachspielzeit');
  for (const id of ids(3)) assert.ok(e.act(id, { t: 'submit', answers: WORDS_A }).ok);
  assert.equal(e.phase, 'scores');
  assert.deepEqual(e.awaiting(), ids(3));
  for (const id of ids(3)) e.act(id, { t: 'next' });
  assert.equal(e.phase, 'letter');
  assert.equal(e.round, 2);
  assert.equal(e.view('p1').letter, 'B');
  assert.equal(e.result(), null);
  g.adv(3000);
  g.adv(g.cfg.roundTime * 1000);
  assert.equal(e.phase, 'collect');
  assert.equal(e.view('p1').stoppedBy, -1);
  g.adv(10000);
  assert.equal(e.phase, 'scores', 'Menschen ohne Endstand: es zählt der letzte Entwurf nach 3 s Nachfrist');
  g.adv(15000);
  assert.equal(e.phase, 'over');
  assert.ok(e.result());
  assert.equal(e.act('p1', { t: 'next' }).ok, false, 'nach dem Ende nimmt die Engine nichts mehr an');
});

test('Stopp-Regel „full“ verlangt alle Felder, „any“ erlaubt Stopp jederzeit', () => {
  const full = make({ stopRule: 'full' });
  toWrite(full);
  assert.match(full.e.act('p1', { t: 'stop' }).error, /alle Felder/);
  full.e.act('p1', { t: 'draft', answers: WORDS_A });
  assert.match(full.e.act('p1', { t: 'stop', answers: ['Augsburg', '', '', '', '', ''] }).error, /alle Felder/);
  assert.equal(full.e.phase, 'write');
  assert.deepEqual(full.e.view('p1').answers, WORDS_A, 'eine abgelehnte Aktion überschreibt den Entwurf nicht');
  assert.ok(full.e.act('p1', { t: 'draft', answers: WORDS_A }).ok);
  assert.ok(full.e.act('p1', { t: 'stop' }).ok, 'der Entwurf genügt');
  const any = make({ stopRule: 'any' });
  toWrite(any);
  assert.ok(any.e.act('p2', { t: 'stop' }).ok);
  assert.equal(any.e.view('p1').stoppedBy, 1);
});

test('Nachspielzeit 0: sofort einsammeln, sobald alle ihren Endstand geschickt haben', () => {
  const g = make({ grace: 0 });
  toWrite(g);
  g.e.act('p2', { t: 'draft', answers: ['Anna', '', '', '', '', ''] });
  assert.ok(g.e.act('p1', { t: 'stop', answers: WORDS_A }).ok);
  assert.equal(g.e.view('p1').timer, null);
  assert.equal(g.e.phase, 'collect');
  g.e.act('p1', { t: 'submit', answers: WORDS_A });
  g.e.act('p3', { t: 'submit', answers: ['', '', '', '', '', ''] });
  assert.equal(g.e.phase, 'collect');
  g.e.act('p2', { t: 'submit', answers: ['Anna', 'Argentinien', '', '', '', ''] });
  assert.equal(g.e.phase, 'scores');
  assert.equal(g.e.view('p1').review[1].cells[1].text, 'Argentinien', 'der Endstand ersetzt den Entwurf');
});

test('Ausgefallener Client: sein letzter Entwurf zählt nach der Nachfrist', () => {
  const g = make({ grace: 5 });
  toWrite(g);
  g.e.act('p2', { t: 'draft', answers: ['', '', 'Aare', 'Anna', '', ''] });
  g.e.act('p1', { t: 'stop', answers: WORDS_A });
  g.adv(5000);
  g.e.act('p1', { t: 'submit', answers: WORDS_A });
  g.e.act('p3', { t: 'submit', answers: ['', '', '', '', '', ''] });
  g.adv(2999);
  assert.equal(g.e.phase, 'collect');
  g.adv(1);
  assert.equal(g.e.phase, 'scores');
  const v = g.e.view('p1');
  assert.equal(v.review[3].cells[1].text, 'Anna');
  assert.equal(v.review[2].cells[1].text, 'Aare');
  assert.equal(v.review[2].cells[1].status, 'dup');
});

test('Fällt der Stopper direkt nach „Stopp!“ aus, zählen die mit dem Stopp geschickten Antworten', () => {
  const g = make({ grace: 2 });
  toWrite(g);
  g.e.act('p1', { t: 'stop', answers: WORDS_A }); // kein Entwurf vorher, kein Endstand danach
  g.adv(2000);
  g.e.act('p2', { t: 'submit', answers: ['', '', '', '', '', ''] });
  g.e.act('p3', { t: 'submit', answers: ['', '', '', '', '', ''] });
  g.adv(3000);
  assert.equal(g.e.phase, 'scores');
  assert.equal(g.e.view('p2').review[0].cells[0].text, 'Augsburg');
  assert.equal(g.e.view('p2').roundScores[0], 120);
});

test('Schreibzeit 0: kein Zeitlimit, nur Stopp beendet die Runde', () => {
  const g = make({ roundTime: 0 });
  toWrite(g);
  assert.equal(g.e.view('p1').timer, null);
  g.adv(3_600_000);
  assert.equal(g.e.phase, 'write');
  g.e.act('p1', { t: 'stop', answers: WORDS_A });
  assert.equal(g.e.phase, 'collect');
  const timed = make({ roundTime: 60 });
  toWrite(timed);
  assert.deepEqual(timed.e.view('p1').timer, { left: 60000, total: 60000 });
  timed.adv(45000);
  assert.deepEqual(timed.e.view('p2').timer, { left: 15000, total: 60000 });
});

test('Weiter nach den Punkten: automatisch nach 15 s', () => {
  const g = make({ rounds: 2 });
  playRound(g, ROUND3);
  assert.equal(g.e.view('p1').timer.total, 15000);
  g.adv(14999);
  assert.equal(g.e.phase, 'scores');
  g.adv(1);
  assert.equal(g.e.phase, 'letter');
});

test('awaiting nennt nur, worauf das Spiel wirklich wartet', () => {
  const g = make({ roundTime: 0 }, 3, [1]);
  assert.deepEqual(g.e.awaiting(), []);
  toWrite(g);
  assert.deepEqual(g.e.awaiting(), [], 'Menschen müssen in write nicht handeln, der Bot „schreibt“ noch');
  g.adv(20000);
  assert.deepEqual(g.e.awaiting(), []);
  assert.equal(g.adv(100000), true, 'tick meldet, dass der Bot jetzt fertig ist');
  assert.deepEqual(g.e.awaiting(), ['p2']);
  const a = botAct(g.e, 'p2', 'mittel', { rng: seeded(1) });
  assert.ok(g.e.act('p2', a).ok);
  assert.deepEqual(g.e.awaiting(), []);
});

// ------------------------------------------------------------ Sicht

test('Sicht: nur die eigenen Antworten vor der Prüfung, danach alle', () => {
  const g = make({ validation: 'vote' });
  toWrite(g);
  const secret = ['Aqwertzgeheim', 'Aqwertzland', 'Aqwertzfluss', 'Aqwertzname', 'Aqwertztier', 'Aqwertzberuf'];
  g.e.act('p1', { t: 'draft', answers: secret });
  const spy = (phase) => {
    for (const id of ['p2', 'p3', 'zuschauer']) {
      const raw = JSON.stringify(g.e.view(id));
      assert.ok(!raw.includes('Aqwertz'), `${phase}: Antworten von p1 für ${id} sichtbar`);
    }
  };
  spy('write');
  assert.deepEqual(g.e.view('p1').answers, secret, 'der Besitzer sieht seinen Entwurf (für die Wiederherstellung)');
  assert.deepEqual(g.e.view('p2').answers, ['', '', '', '', '', '']);
  assert.deepEqual(g.e.view('zuschauer').answers, []);
  assert.equal(g.e.view('zuschauer').you, -1);
  g.e.act('p2', { t: 'stop', answers: WORDS_A });
  spy('collect (vor dem Endstand)');
  g.adv(5000);
  for (const id of ids(3)) g.e.act(id, { t: 'submit', answers: id === 'p1' ? secret : WORDS_A });
  assert.equal(g.e.phase, 'review');
  assert.ok(JSON.stringify(g.e.view('p2')).includes('Aqwertzgeheim'), 'in der Prüfphase sehen es alle');
  assert.ok(JSON.stringify(g.e.view('zuschauer')).includes('Aqwertzgeheim'));
  assert.equal(g.e.view('p2').review[0].cells[0].pts, null, 'Punkte erst nach der Prüfung');
});

test('Sicht: bleibt klein (10 Spieler, 12 Kategorien, lange Antworten)', () => {
  const cats = Array.from({ length: 12 }, (_, i) => 'K' + i).join(',');
  const g = make({ validation: 'vote', catSet: 'custom', categories: cats, rounds: 1 }, 10);
  toWrite(g);
  const long = Array.from({ length: 12 }, (_, i) => 'A' + 'x'.repeat(29 - String(i).length) + i);
  for (const id of ids(10)) g.e.act(id, { t: 'draft', answers: long });
  assert.ok(g.e.act('p1', { t: 'stop' }).ok);
  g.adv(5000);
  for (const id of ids(10)) g.e.act(id, { t: 'submit', answers: long });
  assert.equal(g.e.phase, 'review');
  const size = JSON.stringify(g.e.view('p3')).length;
  assert.ok(size < 30000, 'Sicht hat ' + size + ' Bytes');
});

test('Sicht: Sitze, Namen und Rundeninfos', () => {
  const g = make({ rounds: 3 });
  const v = g.e.view('p2');
  assert.equal(v.game, 'slf');
  assert.equal(v.you, 1);
  assert.deepEqual(v.seats.map((s) => s.id), ids(3));
  assert.ok(v.seats.every((s) => s.out === false));
  assert.equal(v.round, 1);
  assert.equal(v.rounds, 3);
  assert.equal(typeof v.roundId, 'string');
  assert.deepEqual(v.categories, rules.CAT_SETS.classic);
  assert.equal(v.outcome, null);
  assert.deepEqual(v.totals, [0, 0, 0]);
});

// ------------------------------------------------------------ Wiederverbinden

test('Wiederverbinden: die Sicht lässt sich in jeder Phase neu holen, ist reines JSON und stimmt mit der vorherigen überein', () => {
  const seats = [{ id: 'p1', name: 'A', bot: false }, { id: 'b1', name: 'B', bot: true, diff: 'schwer' }, { id: 'b2', name: 'C', bot: true, diff: 'mittel' }];
  const clock = { t: T0 };
  const e = slf.createEngine(slf.sanitize({ players: 3, rounds: 2, roundTime: 30, grace: 3, voteTime: 10, validation: 'vote' }), seats, seeded(5), () => clock.t);
  const phases = new Set();
  let steps = 0;
  while (!e.result() && steps++ < 20000) {
    clock.t += 200;
    e.tick(clock.t);
    for (const id of ['p1', 'b1', 'zuschauer']) {
      const v = e.view(id);
      const json = JSON.stringify(v);
      assert.deepEqual(JSON.parse(json), v, 'reines JSON ohne undefined, Map oder Set (' + e.phase + ')');
      assert.equal(JSON.stringify(e.view(id)), json, 'zweimal nachgefragt, gleiche Sicht');
      assert.ok(json.length < 30000);
    }
    phases.add(e.phase);
    const v = e.view('p1');
    if (v.phase === 'write' && v.answers.every((a) => a === '')) e.act('p1', { t: 'draft', answers: WORDS_A });
    if (v.phase === 'collect' && v.timer.left === 0) e.act('p1', { t: 'submit', answers: v.answers });
    if (v.phase === 'review') e.act('p1', { t: 'done' });
    const bot = e.awaiting().find((id) => id.startsWith('b'));
    if (bot) assert.ok(e.act(bot, botAct(e, bot, e.seats.find((x) => x.id === bot).diff, {})).ok);
  }
  assert.ok(e.result());
  assert.deepEqual([...phases].sort(), ['collect', 'letter', 'over', 'review', 'scores', 'write'].sort(), 'alle Phasen kamen vor');
});

// ------------------------------------------------------------ Ergebnis

test('Ergebnis: Sieger, mehrere Sieger bei Gleichstand an der Spitze, Unentschieden bei allen gleich', () => {
  const win = make({ rounds: 1 });
  playRound(win, { p1: WORDS_A, p2: ['', '', '', '', '', ''], p3: ['', '', '', '', '', ''] });
  win.adv(15000);
  assert.deepEqual(win.e.result().winners, ['p1']);
  assert.equal(win.e.result().draw, false);
  const two = make({ rounds: 1 });
  playRound(two, ROUND3);
  two.adv(15000);
  assert.deepEqual(two.e.result().winners, ['p1', 'p2']);
  assert.equal(two.e.result().draw, false);
  const all = make({ rounds: 1 });
  playRound(all, { p1: WORDS_A, p2: WORDS_A, p3: WORDS_A });
  all.adv(15000);
  assert.deepEqual(all.e.result(), { winners: [], draw: true, reason: all.e.result().reason });
  assert.equal(all.e.view('p1').outcome.draw, true);
});

// ------------------------------------------------------------ Feindliche und falsche Aktionen

test('Abgelehnte Aktionen verändern den Zustand nicht und werfen nie', () => {
  const g = make({ validation: 'vote' });
  const { e } = g;
  const snap = () => JSON.stringify([e.view('p1'), e.view('p2'), e.awaiting()]);
  const huge = 'x'.repeat(100000);
  const circular = {}; circular.self = circular;
  const bad = [
    ['zz', { t: 'draft', answers: WORDS_A }],
    ['p1', null], ['p1', undefined], ['p1', 5], ['p1', 'draft'], ['p1', []], ['p1', {}],
    ['p1', { t: 7 }], ['p1', { t: '__proto__' }], ['p1', { t: 'constructor' }], ['p1', { t: 'toString' }], ['p1', { t: 'draft' }],
    ['p1', { t: 'draft', answers: WORDS_A }], // Buchstabenphase
    [null, { t: 'next' }], [{}, { t: 'next' }], [circular, { t: 'next' }],
  ];
  for (const [id, a] of bad) {
    const before = snap();
    const r = e.act(id, a);
    assert.equal(r.ok, false, JSON.stringify(a));
    assert.equal(typeof r.error, 'string');
    assert.equal(snap(), before);
  }
  toWrite(g);
  const bad2 = [
    { t: 'draft', answers: WORDS_A.slice(1) }, { t: 'draft', answers: [...WORDS_A, 'x'] }, { t: 'draft', answers: 'Augsburg' },
    { t: 'draft', answers: null }, { t: 'draft', answers: [1, 2, 3, 4, 5, 6] }, { t: 'draft', answers: [{}, [], null, undefined, true, 0] },
    { t: 'draft', answers: ['x'.repeat(31), '', '', '', '', ''] }, { t: 'draft', answers: [huge, '', '', '', '', ''] },
    { t: 'draft', answers: { length: 6, 0: 'a' } },
    { t: 'submit', answers: WORDS_A }, // Menschen geben erst in collect ab
    { t: 'stop', answers: ['', ''] }, { t: 'stop', answers: WORDS_A.map(() => 5) },
    { t: 'flag', cat: 0, who: 'p2', on: true }, { t: 'done' }, { t: 'next' },
  ];
  for (const a of bad2) {
    const before = snap();
    const r = e.act('p1', a);
    assert.equal(r.ok, false, JSON.stringify(a).slice(0, 80));
    assert.equal(snap(), before);
  }
  // Entwürfe können nicht zum Stopp „umgedeutet“ werden
  assert.equal(e.phase, 'write');
  e.act('p2', { t: 'stop', answers: WORDS_A });
  for (const a of [{ t: 'stop' }, { t: 'flag', cat: 0, who: 'p3', on: true }, { t: 'done' }, { t: 'next' }]) {
    const before = snap();
    assert.equal(e.act('p1', a).ok, false, JSON.stringify(a));
    assert.equal(snap(), before);
  }
  // Bots dürfen nicht „zum Spaß“ stoppen oder Entwürfe schreiben; Menschen können nicht mit stop abgeben
  assert.equal(e.act('p1', { t: 'submit', answers: WORDS_A, stop: true }).ok, false);
  assert.equal(e.act('p1', { t: 'submit', answers: WORDS_A, stop: 'ja' }).ok, false);
});

test('Bots: eigene Regeln für draft und submit', () => {
  const g = make({ stopRule: 'full' }, 3, [1]);
  toWrite(g);
  assert.equal(g.e.act('p2', { t: 'draft', answers: WORDS_A }).ok, false, 'Bots schreiben keine Entwürfe');
  assert.equal(g.e.act('p2', { t: 'submit', answers: WORDS_A, stop: true }).ok, true);
  assert.equal(g.e.phase, 'collect');
  assert.equal(g.e.view('p1').stoppedBy, 1);
  const r = make({ stopRule: 'full' }, 3, [1]);
  toWrite(r);
  assert.match(r.e.act('p2', { t: 'submit', answers: ['Augsburg', '', '', '', '', ''], stop: true }).error, /alle Felder/);
  assert.equal(r.e.phase, 'write');
});

test('Stopp, Entwurf und Endstand: Reihenfolge und späte Nachzügler', () => {
  const g = make({ grace: 5 });
  toWrite(g);
  g.e.act('p1', { t: 'stop', answers: WORDS_A });
  // Entwurf in collect ist erlaubt, nach dem Endstand überschreibt er nichts mehr
  assert.ok(g.e.act('p2', { t: 'draft', answers: ['Anna', '', '', '', '', ''] }).ok);
  g.adv(5000);
  g.e.act('p2', { t: 'submit', answers: ['Anja', '', '', '', '', ''] });
  assert.ok(g.e.act('p2', { t: 'draft', answers: ['Alt', '', '', '', '', ''] }).ok);
  g.e.act('p1', { t: 'submit', answers: WORDS_A });
  g.e.act('p3', { t: 'submit', answers: ['', '', '', '', '', ''] });
  assert.equal(g.e.phase, 'scores');
  assert.equal(g.e.view('p1').review[0].cells[1].text, 'Anja', 'der Endstand gilt, der spätere Entwurf nicht');
  assert.equal(g.e.act('p2', { t: 'submit', answers: WORDS_A }).ok, false, 'zu spät');
  assert.equal(g.e.act('p2', { t: 'draft', answers: WORDS_A }).ok, false);
});

// ------------------------------------------------------------ Bots

const sample = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

function writeBot(level, seed, o = {}) {
  const g = make({ roundTime: 0, ...o }, 2, [1]);
  g.e.seats[1].diff = level;
  toWrite(g);
  return { g, act: botAct(g.e, 'p2', level, { rng: seeded(seed) }) };
}

test('Bots füllen je nach Stärke etwa 40 %, 70 % und 95 % der Kategorien', () => {
  const g = make({ roundTime: 0 }, 2, [1]);
  toWrite(g);
  const fill = (level) => mean(sample(400, (i) => {
    const a = botAct(g.e, 'p2', level, { rng: seeded(i + 1) });
    return a.answers.filter((x) => x !== '').length / a.answers.length;
  }));
  const [l, m, s] = ['leicht', 'mittel', 'schwer'].map(fill);
  assert.ok(l > 0.32 && l < 0.48, 'leicht ' + l);
  assert.ok(m > 0.62 && m < 0.78, 'mittel ' + m);
  assert.ok(s > 0.9, 'schwer ' + s);
});

test('Bots antworten gültig: richtiger Buchstabe, häufige Wörter (leicht) und Wörterbuch', () => {
  const g = make({ roundTime: 0, validation: 'auto' }, 2, [1]);
  toWrite(g);
  let wrong = 0;
  let total = 0;
  for (let i = 0; i < 300; i++) {
    const a = botAct(g.e, 'p2', 'leicht', { rng: seeded(i + 11) });
    a.answers.forEach((w, c) => {
      if (!w) return;
      total++;
      const key = dictKeyOf(rules.CAT_SETS.classic[c]);
      const idx = wordsFor(key, 'A').indexOf(w);
      if (idx < 0) wrong++; else assert.ok(idx < 2, 'leichte Bots nehmen nur die häufigsten Wörter');
    });
  }
  assert.ok(wrong / total > 0.08 && wrong / total < 0.22, 'etwa 15 % falsche Antworten: ' + wrong / total);
  let perfect = 0;
  for (let i = 0; i < 200; i++) for (const w of botAct(g.e, 'p2', 'schwer', { rng: seeded(i) }).answers) if (w) { perfect++; assert.ok(normalize(w).startsWith('a')); }
  assert.ok(perfect > 0);
});

test('botAct: ohne Sitz oder außerhalb der Wartephasen gibt es keine Aktion', () => {
  const g = make({ roundTime: 0 }, 2, [1]);
  assert.equal(botAct(g.e, 'p2', 'mittel', {}), null, 'Buchstabenphase');
  toWrite(g);
  assert.equal(botAct(g.e, 'zuschauer', 'mittel', {}), null);
  assert.equal(botAct(g.e, 'p2', 'unbekannt', { rng: seeded(1) }).t, 'submit', 'unbekannte Stärke gilt als „mittel“');
});

test('Bots: eigene Kategorien ohne Wörterbuch bleiben leer, mit Wörterbuch werden sie gefüllt', () => {
  const g = make({ roundTime: 0, catSet: 'custom', categories: 'Automarke, Tier, Vorname' }, 2, [1]);
  toWrite(g);
  for (let i = 0; i < 50; i++) {
    const a = botAct(g.e, 'p2', 'schwer', { rng: seeded(i) });
    assert.equal(a.answers[0], '');
    assert.ok(isKnown('Tier', a.answers[1]) || a.answers[1] === '');
  }
  assert.ok(sample(50, (i) => botAct(g.e, 'p2', 'schwer', { rng: seeded(i) }).answers[2]).some((x) => isKnown('Name', x)));
});

test('Bots rufen Stopp nur, wenn er erlaubt ist (schwer immer, mittel manchmal, leicht nie)', () => {
  const count = (level, o) => {
    let stops = 0;
    for (let i = 0; i < 300; i++) {
      const { g, act } = writeBot(level, i + 1, o);
      if (act.stop) { stops++; assert.ok(g.e.act('p2', act).ok, 'Stopp des Bots wird akzeptiert'); } else assert.ok(g.e.act('p2', act).ok);
    }
    return stops;
  };
  assert.equal(count('leicht', {}), 0);
  const m = count('mittel', {});
  assert.ok(m > 0 && m < 300 * 0.5, 'mittel manchmal: ' + m);
  const s = count('schwer', {});
  assert.ok(s > m && s > 150, 'schwer oft: ' + s);
  assert.ok(count('schwer', { stopRule: 'any' }) > 250, 'bei „any“ stoppt er auch mit Lücken');
});

test('Bots zweifeln unbekannte Wörter je nach Stärke an – bekannte und eigene nie', () => {
  const g = make({ validation: 'vote', rounds: 1 }, 3, [2]);
  toWrite(g);
  g.e.act('p1', { t: 'draft', answers: ['Aaaa', 'Argentinien', 'Aare', 'Anna', 'Affe', 'Arzt'] });
  g.e.act('p2', { t: 'draft', answers: ['Aachen', 'Aaaaland', 'Aare', 'Anna', 'Affe', 'Arzt'] });
  g.e.act('p1', { t: 'stop' });
  g.adv(5000);
  g.e.act('p1', { t: 'submit', answers: g.e.answers[0] });
  g.e.act('p2', { t: 'submit', answers: g.e.answers[1] });
  g.e.act('p3', { t: 'submit', answers: ['Augsburg', '', '', '', '', ''] });
  assert.equal(g.e.phase, 'review');
  const rate = (level) => {
    let n = 0;
    let other = 0;
    for (let i = 0; i < 400; i++) {
      const a = botAct(g.e, 'p3', level, { rng: seeded(i + 3) });
      assert.equal(a.t, 'done');
      const hit = (cat, who) => a.flags.some((f) => f.cat === cat && f.who === who);
      if (hit(0, 'p1')) n++;
      if (hit(1, 'p2')) n++;
      other += a.flags.filter((f) => !((f.cat === 0 && f.who === 'p1') || (f.cat === 1 && f.who === 'p2'))).length;
      assert.ok(!a.flags.some((f) => f.who === 'p3'), 'nie die eigenen');
    }
    assert.equal(other, 0, 'bekannte Wörter werden nie angezweifelt');
    return n / 800;
  };
  const [l, m, s] = ['leicht', 'mittel', 'schwer'].map(rate);
  assert.ok(l > 0.17 && l < 0.33, 'leicht ' + l);
  assert.ok(m > 0.47 && m < 0.63, 'mittel ' + m);
  assert.ok(s > 0.77 && s < 0.93, 'schwer ' + s);
  const a = botAct(g.e, 'p3', 'schwer', { rng: () => 0 });
  assert.ok(g.e.act('p3', a).ok, 'der Bot-Zug mit Zweifeln wird angenommen');
  assert.equal(g.e.view('p1').review[0].cells[0].votes, 1);
});

test('Bot-Stärke: schwer schlägt mittel schlägt leicht (Punkte über viele Partien)', () => {
  const totals = [0, 0, 0];
  for (let s = 0; s < 40; s++) {
    const seats = ['leicht', 'mittel', 'schwer'].map((d, i) => ({ id: 'b' + (i + 1), name: d, bot: true, diff: d }));
    const clock = { t: T0 };
    const e = slf.createEngine(slf.sanitize({ players: 3, rounds: 3, validation: 'auto' }), seats, seeded(s + 100), () => clock.t);
    drive(e, clock, seats, seeded(s + 1));
    e.totals.forEach((x, i) => { totals[i] += x; });
  }
  assert.ok(totals[2] > totals[1] && totals[1] > totals[0], totals.join(' < '));
});

test('Bot übernimmt mitten im Spiel und macht mit dem Stand weiter', () => {
  // in write: das Geschriebene bleibt stehen
  const w = make({ roundTime: 0 }, 2);
  toWrite(w);
  w.e.act('p1', { t: 'draft', answers: ['Augsburg', '', 'Aare', '', '', ''] });
  w.e.seats[0].bot = true;
  w.e.seats[0].diff = 'schwer';
  w.adv(300000);
  assert.deepEqual(w.e.awaiting(), ['p1']);
  const a = botAct(w.e, 'p1', 'schwer', { rng: seeded(4) });
  assert.equal(a.answers[0], 'Augsburg');
  assert.equal(a.answers[2], 'Aare');
  assert.ok(w.e.act('p1', a).ok);
  // in collect, review und scores
  const c = make({ validation: 'vote' }, 2);
  toWrite(c);
  c.e.act('p2', { t: 'stop', answers: WORDS_A });
  c.e.seats[0].bot = true;
  assert.deepEqual(c.e.awaiting(), ['p1', 'p2'], 'der Bot und der Mensch (Endstand) werden erwartet');
  assert.ok(c.e.act('p1', botAct(c.e, 'p1', 'mittel', { rng: seeded(2) })).ok);
  c.adv(5000);
  c.e.act('p2', { t: 'submit', answers: WORDS_A });
  assert.equal(c.e.phase, 'review');
  c.e.seats[1].bot = true;
  assert.deepEqual(c.e.awaiting(), ['p1', 'p2']);
  for (const id of ['p1', 'p2']) assert.ok(c.e.act(id, botAct(c.e, id, 'leicht', { rng: seeded(5) })).ok);
  assert.equal(c.e.phase, 'scores');
  for (const id of ['p1', 'p2']) assert.ok(c.e.act(id, botAct(c.e, id, 'leicht', {})).ok);
  assert.equal(c.e.phase, 'letter', 'nächste Runde beginnt');
});

// ------------------------------------------------------------ Zufallsläufe

/**
 * Treibt eine Partie wie die HostSession: Uhr läuft, Bots antworten nacheinander (800 ms Bedenkzeit),
 * Menschen verhalten sich zufällig, aber regelkonform. Optional werfen „Störer“ zufällige Aktionen ein.
 */
function drive(e, clock, seats, rng, { chaos = false, offline = [], maxSteps = 40000 } = {}) {
  const botSeats = () => e.seats.filter((s) => s.bot).map((s) => s.id);
  const finals = new Set();
  let botAt = 0;
  const log = [];
  let steps = 0;
  while (!e.result() && steps++ < maxSteps) {
    clock.t += 200;
    e.tick(clock.t);
    if (chaos) for (let k = 0; k < 2; k++) chaosAct(e, rng);
    for (const s of e.seats) {
      if (s.bot || offline.includes(s.id)) continue;
      const v = e.view(s.id);
      const tag = s.id + ':' + v.round;
      if (v.phase === 'write') {
        if (rng() < 0.08) e.act(s.id, { t: 'draft', answers: v.categories.map((c) => (rng() < 0.7 ? humanWord(v, c, rng) : '')) });
        if (rng() < 0.03 && clock.t - e.writeStart > 12000) {
          const answers = v.categories.map((c) => humanWord(v, c, rng));
          const r = e.act(s.id, { t: 'stop', answers });
          if (!r.ok) log.push(r.error);
        }
      } else if (v.phase === 'collect' && !finals.has(tag) && (v.timer === null || v.timer.left <= 0)) {
        finals.add(tag);
        const r = e.act(s.id, { t: 'submit', answers: v.categories.map((c, i) => v.answers[i] || humanWord(v, c, rng)) });
        assert.ok(r.ok, r.error);
      } else if (v.phase === 'review' && !finals.has(tag + 'r') && rng() < 0.2) {
        finals.add(tag + 'r');
        v.review.forEach((row, c) => row.cells.forEach((cell, q) => {
          if (cell.flaggable && rng() < 0.4) assert.ok(e.act(s.id, { t: 'flag', cat: c, who: v.seats[q].id, on: true }).ok);
        }));
        assert.ok(e.act(s.id, { t: 'done' }).ok);
      } else if (v.phase === 'scores' && rng() < 0.05) {
        e.act(s.id, { t: 'next' });
      }
    }
    if (clock.t >= botAt) {
      const id = e.awaiting().find((x) => botSeats().includes(x));
      if (id) {
        const seat = e.seats.find((x) => x.id === id);
        const a = botAct(e, id, seat.diff, {});
        assert.ok(a, 'Bot ' + id + ' liefert eine Aktion in Phase ' + e.phase);
        const r = e.act(id, a);
        assert.ok(r.ok, `Bot-Aktion abgelehnt (${e.phase}): ${r.error} ${JSON.stringify(a)}`);
        botAt = clock.t + 800;
      }
    }
  }
  assert.ok(e.result(), 'Partie endet (Schritte: ' + steps + ', Phase ' + e.phase + ')');
  return log;
}

const humanWord = (v, cat, rng) => {
  const key = dictKeyOf(cat);
  const list = key ? wordsFor(key, v.letter) : [];
  return list.length && rng() < 0.85 ? list[Math.floor(rng() * list.length)] : v.letter + 'zz' + Math.floor(rng() * 5);
};

function chaosAct(e, rng) {
  const junk = [null, undefined, 3, 'x', [], {}, { t: 'draft' }, { t: 'stop' }, { t: 'done' }, { t: 'next' }, { t: 'submit', answers: [] },
    { t: 'flag', cat: 0, who: 'p1', on: true }, { t: 'flag', cat: -1, who: 'p2', on: false }, { t: 'draft', answers: ['a', 'b'] },
    { t: 'submit', answers: e.cats.map(() => 'Zz') }, { t: '__proto__' }, { t: 'done', flags: [{ cat: 99, who: 'p1' }] }];
  const id = rng() < 0.2 ? 'fremd' : e.seats[Math.floor(rng() * e.seats.length)].id;
  const a = junk[Math.floor(rng() * junk.length)];
  const r = e.act(id, a);
  assert.equal(typeof r.ok, 'boolean');
}

test('Zufallsläufe: viele Konfigurationen, Bots lösen nie eine Ablehnung aus, Punkte stimmen', () => {
  const rng = seeded(2024);
  const pick = (a) => a[Math.floor(rng() * a.length)];
  for (let s = 0; s < 40; s++) {
    const n = 2 + Math.floor(rng() * 9); // 2 bis 10 Spieler
    const humans = 1 + Math.floor(rng() * Math.min(2, n));
    const o = {
      players: n, rounds: 1 + Math.floor(rng() * 3), roundTime: pick([0, 15, 45, 120]), stopRule: pick(['full', 'any']), grace: pick([0, 3, 10]),
      validation: pick(['vote', 'auto']), voteTime: pick([5, 30]), dictionary: rng() < 0.7, scoring: pick(['classic', 'simple', 'flat']), stopBonus: pick([0, 5, 20]),
      catSet: pick(['classic', 'extended', 'short', 'custom']), categories: 'Tier, Automarke, Stadt', hardLetters: rng() < 0.3,
    };
    const seats = Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'S' + (i + 1), bot: i >= humans, diff: pick(['leicht', 'mittel', 'schwer']) }));
    const clock = { t: T0 };
    const e = slf.createEngine(slf.sanitize(o), seats, seeded(s + 5), () => clock.t);
    drive(e, clock, seats, seeded(s * 7 + 1), { chaos: s % 2 === 0, offline: s % 5 === 0 && humans > 1 ? ['p2'] : [] });
    const cfg = e.cfg;
    assert.ok(e.history.length >= 1 && e.history.length <= cfg.rounds);
    e.seats.forEach((_, p) => {
      assert.equal(e.history.reduce((a, h) => a + h.scores[p], 0), e.totals[p], 'Summe der Runden = Gesamtpunkte');
      assert.ok(Number.isInteger(e.totals[p]) && e.totals[p] >= 0);
    });
    assert.equal(new Set(e.used).size, e.used.length, 'Buchstaben wiederholen sich nicht');
    assert.ok(e.view('p1').outcome);
  }
});

test('Zufallsläufe: dieselbe Saat ergibt dieselbe Partie', () => {
  const run = () => {
    const seats = [{ id: 'p1', name: 'A', bot: false }, { id: 'p2', name: 'B', bot: true, diff: 'schwer' }, { id: 'p3', name: 'C', bot: true, diff: 'leicht' }];
    const clock = { t: T0 };
    const e = slf.createEngine(slf.sanitize({ players: 3, rounds: 2, roundTime: 30, grace: 3, voteTime: 10 }), seats, seeded(9), () => clock.t);
    drive(e, clock, seats, seeded(77));
    return JSON.stringify([e.totals, e.history]);
  };
  assert.equal(run(), run());
});

// ------------------------------------------------------------ Zusammenspiel mit der echten HostSession
// (Bot-Pumpe, Uhr, Ablösen von Spielern, Weiterleitung der Sichten; die Zeit ist simuliert)

const S0 = 5_000_000;

function fakeNet() {
  const n = new Emitter();
  n.sent = [];
  n.session = null;
  n.send = (m) => n.sent.push(m);
  n.setSession = (s) => { n.session = s; };
  n.clearSession = () => { n.session = null; };
  return n;
}

function lobby(t, { guests = [], config = {}, hub = {} } = {}) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: S0 });
  const net = fakeNet();
  const host = new HostSession(net, 'Host');
  const toasts = [];
  host.on('toast', (m) => toasts.push(m));
  net.emit('created', { code: 'ABCD', id: 'h1', token: 'tok', name: 'Host' });
  host.setGame('slf');
  for (const [k, v] of Object.entries({ players: 3, rounds: 2, roundTime: 15, grace: 3, voteTime: 5, ...config })) host.setConfig(k, v);
  host.setHub('botDelay', 100);
  host.setHub('shuffle', false);
  for (const [k, v] of Object.entries(hub)) host.setHub(k, v);
  for (const g of guests) net.emit('peer_join', { id: g, name: 'Gast ' + g });
  return { net, host, toasts };
}

/** Ein „Mensch“, der nach den Regeln der Ansicht spielt (Entwurf, Stopp, Endstand, Zweifel, Weiter). */
function human(host, id, st, o = {}) {
  const v = host.engine.view(id);
  const key = id + ':' + v.round;
  const answers = () => v.categories.map((c) => { const k = dictKeyOf(c); return k ? (wordsFor(k, v.letter)[0] ?? '') : ''; });
  const send = (a) => (id === host.me ? host.act(a) : host.handleAct(id, a));
  if (v.phase === 'write' && !st.has(key + 'w')) {
    st.add(key + 'w');
    send({ t: 'draft', answers: o.secret ? v.categories.map(() => o.secret) : answers() });
  } else if (v.phase === 'write' && o.stopAfter && host.engine.now() - host.engine.writeStart > o.stopAfter) {
    send({ t: 'stop', answers: answers() });
  } else if (v.phase === 'collect' && !st.has(key + 'c') && (!v.timer || v.timer.left <= 0)) {
    st.add(key + 'c');
    send({ t: 'submit', answers: v.categories.map((c, i) => v.answers[i] || answers()[i]) });
  } else if (v.phase === 'review' && !st.has(key + 'r')) {
    st.add(key + 'r');
    send({ t: 'done' });
  } else if (v.phase === 'scores' && !st.has(key + 's')) {
    st.add(key + 's');
    send({ t: 'next' });
  }
}

const run = (t, host, who, steps, o) => {
  const st = new Set();
  for (let i = 0; i < steps && !host.engine.result(); i++) {
    t.mock.timers.tick(100);
    for (const id of who()) human(host, id, st, o?.[id]);
  }
};

test('Session: Mensch gegen zwei Bots, ganze Partie ohne Fehlermeldung, Sieg wird gezählt', async (t) => {
  const { host, toasts } = lobby(t);
  host.start();
  assert.equal(host.phase, 'playing');
  assert.equal(host.seats.length, 3);
  assert.equal(host.seats.filter((s) => s.bot).length, 2, 'freie Plätze füllt der Host mit Bots');
  // Runde 2: der Mensch stoppt früh, die Bots schreiben dann in der Nachspielzeit zu Ende
  run(t, host, () => ['h1'], 6000, { h1: { stopAfter: 4000 } });
  const e = host.engine;
  assert.ok(e.result(), 'Partie ist zu Ende (Phase ' + e.phase + ')');
  assert.deepEqual(toasts, [], 'keine Fehlermeldungen: ' + toasts.join('; '));
  assert.equal(e.history.length, 2);
  const res = e.result();
  assert.equal(Object.values(host.scores).reduce((a, b) => a + b, 0), res.winners.length);
  assert.ok(e.totals.every((x) => x >= 0));
  assert.ok(e.totals.some((x) => x > 0), 'es wurde gepunktet');
  assert.ok(e.history.every((h) => h.scores.some((x) => x > 0)));
});

test('Session: Revanche startet eine neue Partie mit neuer Kennung', async (t) => {
  const { host } = lobby(t, { config: { rounds: 1, validation: 'auto' } });
  host.start();
  run(t, host, () => ['h1'], 6000);
  assert.ok(host.engine.result());
  const before = host.engine.roundId;
  host.rematch();
  assert.equal(host.engine.round, 1);
  assert.equal(host.engine.result(), null);
  assert.notEqual(host.view.roundId, before, 'die Ansicht erkennt die neue Partie an der Kennung');
});

test('Session: Mitspieler fällt aus, der Host löst ihn durch einen Bot ab, das Spiel geht weiter', async (t) => {
  const { net, host, toasts } = lobby(t, { guests: ['c1'], hub: { botLevel: 'schwer' } });
  host.start();
  assert.equal(host.seats.length, 3);
  const st = new Set();
  const who = () => ['h1', 'c1'].filter((id) => !host.seats.find((s) => s.id === id)?.bot);
  // erste Runde normal, dann geht c1 in der Prüfphase von Runde 2 offline
  let gone = false;
  for (let i = 0; i < 8000 && !host.engine.result(); i++) {
    t.mock.timers.tick(100);
    const e = host.engine;
    if (!gone && e.round === 2 && e.phase === 'review') {
      net.emit('peer_leave', { id: 'c1', temp: true });
      assert.deepEqual(host.offlineBlockers().map((m) => m.id), ['c1'], 'das Spiel wartet auf c1');
      host.replaceWithBot('c1');
      gone = true;
      assert.deepEqual(host.offlineBlockers(), []);
    }
    for (const id of who()) human(host, id, st);
  }
  assert.ok(gone, 'die Ablösung wurde ausgeführt');
  assert.ok(host.engine.result(), 'Partie endet trotz des Ausfalls');
  assert.deepEqual(toasts, [], toasts.join('; '));
  assert.equal(host.engine.seats.find((s) => s.id === 'c1').bot, true);
});

test('Session: Antworten von c1 erreichen andere erst in der Prüfphase (Weiterleitung geprüft)', async (t) => {
  const { net, host } = lobby(t, { guests: ['c1'], config: { rounds: 1 }, hub: { botLevel: 'leicht' } });
  host.start();
  const secret = 'Aqwertzgeheim';
  const st = new Set();
  const frames = [];
  host.on('state', (v) => frames.push({ to: 'h1', view: v })); // die eigene Sicht des Hosts kommt nicht über das Netz
  for (let i = 0; i < 6000 && !host.engine.result(); i++) {
    t.mock.timers.tick(100);
    human(host, 'h1', st);
    human(host, 'c1', st, { secret });
    for (const m of net.sent.splice(0)) if (m.t === 'relay' && m.data?.k === 'state') frames.push({ to: m.to, view: m.data.view });
  }
  assert.ok(frames.length > 10);
  let seenInReview = false;
  for (const f of frames) {
    const raw = JSON.stringify(f.view);
    if (f.view.phase === 'write' || f.view.phase === 'collect' || f.view.phase === 'letter') {
      if (f.to !== 'c1') assert.ok(!raw.includes('Aqwertz'), `Antworten von c1 an ${f.to} in Phase ${f.view.phase}`);
    } else if (f.to !== 'c1' && raw.includes('Aqwertz')) seenInReview = true;
    assert.ok(raw.length < 30000);
  }
  assert.ok(seenInReview, 'in der Prüfphase sehen auch die anderen die Antworten');
});

test('Session: Host ohne Eingaben – mit Zeitlimit läuft jede Runde trotzdem durch', async (t) => {
  const { host, toasts } = lobby(t, { config: { rounds: 2, validation: 'vote' } });
  host.start();
  for (let i = 0; i < 6000 && !host.engine.result(); i++) t.mock.timers.tick(100);
  assert.ok(host.engine.result());
  assert.deepEqual(toasts, []);
  assert.ok(host.engine.totals.every((x) => x >= 0));
});
