import test from 'node:test';
import assert from 'node:assert/strict';
import imposter from '../app/src/main/assets/www/js/games/imposter/index.js';
import { CATEGORIES, VAGUE_HINTS, LEVEL_SETS } from '../app/src/main/assets/www/js/games/imposter/words.js';
import * as R from '../app/src/main/assets/www/js/games/imposter/rules.js';
import { chooseAction } from '../app/src/main/assets/www/js/games/imposter/bot.js';
import { getGame } from '../app/src/main/assets/www/js/games/index.js';
import { HostSession } from '../app/src/main/assets/www/js/session.js';
import { Emitter } from '../app/src/main/assets/www/js/util.js';

// ------------------------------------------------------------ Helfer

// Mulberry32: auch bei aufeinanderfolgenden Seeds gut gestreut
const seeded = (seed) => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const seatsOf = (n, bot = false) => Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'S' + (i + 1), bot }));
const RESULT_MS = R.RESULT_SECONDS * 1000;
const GUESS_MS = R.GUESS_SECONDS * 1000;

/** Eigene Wörter mit seltenen Namen: Sie kommen sonst nirgends in einer Sicht vor, so lässt sich jedes Leck finden. */
const MARK = { category: 'custom', customWords: 'Flamingotänzer, Kirschkernspucker, Nebelhornsolo' };

/** Neue Engine mit Uhr. Standard: eigene Wörter, keine Diskussion, Imposter-Tipp aus. */
function setup(o = {}, n = 5, seed = 7, bot = false) {
  const clock = { now: 1000 };
  const cfg = imposter.sanitize({ players: n, ...MARK, discussTime: 0, imposterGuess: false, ...o });
  const e = imposter.createEngine(cfg, seatsOf(n, bot), seeded(seed), () => clock.now);
  return { e, clock, cfg };
}

const ids = (e) => e.seats.map((s) => s.id);
const impsOf = (e) => e.seats.filter((_, i) => e.roles[i] === 'imposter').map((s) => s.id);
const crewOf = (e) => e.seats.filter((_, i) => e.roles[i] === 'crew').map((s) => s.id);
const ack = (e) => { for (const id of ids(e)) assert.ok(e.act(id, { t: 'ack' }).ok); };
const FILLER = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Hotel', 'Indigo', 'Juliet', 'Kilo', 'Lima', 'Mike', 'Oscar', 'Papa'];
const hintOf = (e, k = e.hints.length) => (e.cfg.hintMode === 'spoken' ? { t: 'hint' } : { t: 'hint', text: FILLER[k % FILLER.length] });

function hintAll(e) {
  const cycle = e.cycle;
  while (e.phase === 'hints' && e.cycle === cycle) {
    const r = e.act(e.awaiting()[0], hintOf(e));
    assert.ok(r.ok, r.error);
  }
}
function discussAll(e) {
  if (e.phase !== 'discuss') return;
  for (const id of e.awaiting()) assert.ok(e.act(id, { t: 'ready' }).ok);
}
/** votes: Funktion (voterId) -> Ziel-Id | 'skip' | undefined (nicht abstimmen) */
function voteAll(e, f) {
  assert.equal(e.phase, 'vote');
  for (const id of [...e.awaiting()]) {
    const t = f(id);
    if (t === undefined) continue;
    const r = e.act(id, { t: 'vote', target: t });
    assert.ok(r.ok, id + ' -> ' + t + ': ' + r.error);
  }
}
const skipAll = (e) => voteAll(e, () => 'skip');
function endResult(e, clock) {
  assert.equal(e.phase, 'voteResult');
  clock.now += RESULT_MS + 1;
  assert.equal(e.tick(clock.now), true);
}
/** Bis zur Abstimmung spielen (Rollen, Hinweise, Diskussion). */
function toVote(e) {
  if (e.phase === 'reveal') ack(e);
  hintAll(e);
  discussAll(e);
  assert.equal(e.phase, 'vote');
}

// ------------------------------------------------------------ Wortlisten

test('Wortlisten: genug Kategorien und Wörter, alle Regeln der Daten', () => {
  assert.ok(CATEGORIES.length >= 10);
  const seen = new Map();
  for (const c of CATEGORIES) {
    assert.ok(c.id && c.name);
    assert.ok(c.words.length >= 25, c.id + ' hat zu wenige Wörter');
    assert.ok(c.generic.length >= 8, c.id + ': zu wenige allgemeine Hinweise');
    for (const lv of [1, 2, 3]) assert.ok(c.words.some((w) => w.level === lv), c.id + ' ohne Stufe ' + lv);
    for (const g of c.generic) assert.ok(R.cleanHint(g).ok, 'allgemeiner Hinweis ungültig: ' + g);
    for (const w of c.words) {
      const n = R.norm(w.w);
      assert.ok(n.length >= 2, w.w);
      assert.ok(!seen.has(n), `Wort doppelt: ${w.w} (${c.id} und ${seen.get(n)})`);
      seen.set(n, c.id);
      assert.ok([1, 2, 3].includes(w.level), w.w);
      assert.ok(w.hints.length >= 5 && w.hints.length <= 8, w.w + ': Anzahl der Hinweise');
      const own = new Set();
      for (const h of w.hints) {
        const r = R.cleanHint(h);
        assert.ok(r.ok && r.text === h, `${w.w}: Hinweis "${h}" ist ungültig`);
        assert.ok(!R.leaksWord(h, w.w), `${w.w}: Hinweis "${h}" enthält das Wort`);
        assert.ok(!own.has(R.norm(h)), `${w.w}: Hinweis "${h}" doppelt`);
        own.add(R.norm(h));
      }
    }
  }
  assert.equal(new Set(VAGUE_HINTS.map(R.norm)).size, VAGUE_HINTS.length);
  for (const v of VAGUE_HINTS) assert.ok(R.cleanHint(v).ok, v);
  assert.deepEqual(Object.keys(LEVEL_SETS), ['all', 'easy', 'hard']);
});

// ------------------------------------------------------------ Textregeln

test('norm: Umlaute, Großschreibung, Akzente, Sonderzeichen', () => {
  assert.equal(R.norm('Fußball'), 'fussball');
  assert.equal(R.norm('FUSS-BALL'), 'fussball');
  assert.equal(R.norm('Käse'), 'kaese');
  assert.equal(R.norm('Café'), 'cafe');
  assert.equal(R.norm('  Über  Mut '), 'uebermut');
  assert.equal(R.norm(null), '');
  assert.equal(R.norm('!!!'), '');
});

test('Tipp: gleiche Schreibweise zählt, Tippfehler erst ab sechs Buchstaben', () => {
  assert.ok(R.guessMatches('fussball', 'Fußball'));
  assert.ok(R.guessMatches(' KÄSE ', 'Käse'));
  assert.ok(R.guessMatches('Fußbal', 'Fußball'), 'ein Buchstabe fehlt');
  assert.equal(R.guessMatches('Elefnat', 'Elefant'), false, 'vertauscht = zwei Fehler');
  assert.equal(R.guessMatches('Hunt', 'Hund'), false, 'kurze Wörter exakt');
  assert.equal(R.guessMatches('Katzen', 'Katze'), false);
  assert.equal(R.guessMatches('', 'Hund'), false);
  assert.equal(R.guessMatches('Giraffe', 'Giraffe'), true);
  assert.equal(R.levenshtein('kitten', 'sitting'), 3);
});

test('Geheimwort im Hinweis: Gleichheit, Anfang/Ende, aber keine Zufallstreffer', () => {
  const leaks = (h, w) => R.leaksWord(h, w);
  assert.ok(leaks('Hund', 'Hund'));
  assert.ok(leaks('hund', 'Hund'));
  assert.ok(leaks('Hundehütte', 'Hund'), 'Wort am Anfang');
  assert.ok(leaks('Schäferhund', 'Hund'), 'Wort am Ende');
  assert.ok(leaks('Fußballplatz', 'Fußball'), 'lange Wörter auch mittendrin');
  assert.ok(leaks('Fuss-ball', 'Fußball'), 'normalisiert');
  assert.ok(leaks('KAESE', 'Käse'), 'Umlaut-Umschreibung');
  assert.equal(leaks('Reise', 'Eis'), false, 'Eis steckt nur zufällig in Reise');
  assert.equal(leaks('Zeit', 'Ei'), false, 'zwei Buchstaben nur bei Gleichheit');
  assert.ok(leaks('ei', 'Ei'));
  assert.equal(leaks('Haus', 'Haustür'), false, 'Teil des Worts ist erlaubt');
  // Eigene Wörter aus mehreren Wörtern: auch die einzelnen Teile sind tabu
  assert.ok(leaks('Schwarzes', 'Schwarzes Loch'));
  assert.ok(leaks('Loch', 'Schwarzes Loch'));
  assert.ok(leaks('Coca', 'Coca-Cola'));
  assert.equal(leaks('Hose', 'Schwarzes Loch'), false);
});

test('Hinweis-Form: genau ein Wort, erlaubte Zeichen, Länge', () => {
  assert.deepEqual(R.cleanHint('  Wolke '), { ok: true, text: 'Wolke' });
  assert.ok(R.cleanHint('Check-in').ok);
  assert.ok(R.cleanHint('Ärger').ok);
  assert.ok(R.cleanHint('007').ok);
  assert.equal(R.cleanHint('zwei Wörter').ok, false);
  assert.equal(R.cleanHint('').ok, false);
  assert.equal(R.cleanHint('   ').ok, false);
  assert.equal(R.cleanHint('-').ok, false, 'nur Bindestrich');
  assert.equal(R.cleanHint('Wo?').ok, false);
  assert.equal(R.cleanHint('<b>x</b>').ok, false);
  assert.equal(R.cleanHint('a'.repeat(25)).ok, false);
  assert.ok(R.cleanHint('a'.repeat(24)).ok);
  assert.equal(R.cleanHint('a'.repeat(5000)).ok, false);
  for (const bad of [null, undefined, 5, {}, [], ['x'], true]) assert.equal(R.cleanHint(bad).ok, false);
  assert.ok(R.cleanGuess('Schwarzes Loch').ok, 'Tipp darf mehrere Wörter haben');
  assert.equal(R.cleanGuess('x'.repeat(31)).ok, false);
  assert.equal(R.cleanGuess('Wo!').ok, false);
});

test('Eigene Wörter: trennen, bereinigen, keine Doppelten', () => {
  assert.deepEqual(R.parseCustomWords('Hund, Katze; Maus\nVogel'), ['Hund', 'Katze', 'Maus', 'Vogel']);
  assert.deepEqual(R.parseCustomWords('Käse, kaese, KÄSE, Brot'), ['Käse', 'Brot'], 'Doppelte (auch anders geschrieben) fliegen raus');
  assert.deepEqual(R.parseCustomWords(' a, ,  ,Hund!! , -Eis- ,'), ['Hund', 'Eis'], 'zu kurz, leer, Sonderzeichen');
  assert.deepEqual(R.parseCustomWords('x'.repeat(30) + ', Ok1'), ['Ok1'], 'zu lang');
  assert.deepEqual(R.parseCustomWords(null), []);
  assert.deepEqual(R.parseCustomWords('Привет, Hund'), ['Hund'], 'ohne lateinische Buchstaben ist nichts vergleichbar');
});

// ------------------------------------------------------------ Einstellungen

test('Konfiguration: Standard bleibt, Grenzen und Auswahl werden bereinigt', () => {
  const d = imposter.defaults();
  assert.deepEqual(imposter.sanitize(d), d);
  assert.equal(d.players, 5);
  assert.equal(d.imposters, 1);
  const c = imposter.sanitize({
    players: 99, imposters: 99, hintRounds: 9, hintTime: 999, discussTime: -5, voteTime: 7, cycles: 0,
    category: 'gibtsnicht', wordLevel: 'x', hintMode: 'x', tieRule: 'x', allowSkip: 'false', revealRole: 'true',
  });
  assert.equal(c.players, 10);
  assert.equal(c.imposters, 3);
  assert.equal(c.hintRounds, 3);
  assert.equal(c.hintTime, 120);
  assert.equal(c.discussTime, 0);
  assert.equal(c.voteTime % 5, 0);
  assert.equal(c.cycles, 1);
  assert.equal(c.category, 'all');
  assert.equal(c.wordLevel, 'all');
  assert.equal(c.hintMode, 'typed');
  assert.equal(c.tieRule, 'none');
  assert.equal(c.allowSkip, false);
  assert.equal(c.revealRole, true);
  assert.deepEqual(imposter.sanitize(c), c, 'sanitize ist idempotent');
  assert.deepEqual(imposter.sanitize(undefined), d);
  assert.deepEqual(imposter.sanitize({ players: 'abc' }), d);
});

test('Konfiguration: Zahl der Imposter hängt von der Spielerzahl ab', () => {
  const max = (players) => imposter.sanitize({ players, imposters: 3 }).imposters;
  assert.deepEqual([3, 4, 5, 6, 7, 8, 10].map(max), [1, 1, 2, 2, 3, 3, 3]);
  assert.equal(imposter.sanitize({ players: 4, imposters: 3 }).imposters, 1);
  assert.equal(imposter.sanitize({ players: 5, imposters: 2 }).imposters, 2);
  assert.deepEqual([3, 4, 5, 6, 7, 8].map((n) => R.maxImposters(n)), [1, 1, 2, 2, 3, 3]);
});

test('Konfiguration: eigene Wörter, Rückfall bei weniger als drei', () => {
  assert.equal(imposter.sanitize({ category: 'custom', customWords: 'A1, B2' }).category, 'all');
  assert.equal(imposter.sanitize({ category: 'custom', customWords: '' }).category, 'all');
  assert.equal(imposter.sanitize({ category: 'custom', customWords: 'Hund, Hund, Hund' }).category, 'all', 'Doppelte zählen einmal');
  assert.equal(imposter.sanitize({ category: 'custom', customWords: 'Hund, Katze, Maus' }).category, 'custom');
  assert.equal(imposter.sanitize({ category: 'tiere', customWords: '' }).category, 'tiere');
  assert.equal(imposter.sanitize({ customWords: 'x'.repeat(500) }).customWords.length, 200);
});

test('Konfiguration: Feld-Sichtbarkeit und Spielerzahl', () => {
  const f = (k) => imposter.schema.find((x) => x.key === k);
  assert.equal(f('imposterKnowEachOther').show({ imposters: 1 }), false);
  assert.equal(f('imposterKnowEachOther').show({ imposters: 2 }), true);
  assert.equal(f('wordLevel').show({ category: 'custom' }), false);
  assert.equal(f('wordLevel').show({ category: 'tiere' }), true);
  assert.deepEqual(imposter.players({ players: 7 }), { min: 7, max: 7 });
  assert.equal(getGame('imposter'), imposter);
  assert.equal(imposter.schema.length, 17);
  for (const g of ['Spieler', 'Wörter', 'Rollen', 'Ablauf']) assert.ok(imposter.schema.some((x) => x.group === g));
});

// ------------------------------------------------------------ Wortwahl und Rollen

test('Wortwahl: Kategorie und Schwierigkeit wirken, Zufall kommt aus rng', () => {
  const inCat = (word, cat) => cat.words.find((w) => w.w === word);
  for (let s = 1; s <= 60; s++) {
    const t = R.pickSecret(imposter.sanitize({ category: 'sport', wordLevel: 'easy' }), seeded(s));
    const cat = CATEGORIES.find((c) => c.id === 'sport');
    assert.ok(inCat(t.word, cat), t.word);
    assert.ok([1, 2].includes(inCat(t.word, cat).level));
    assert.deepEqual(t.category, { id: 'sport', name: 'Sport' });
    const h = R.pickSecret(imposter.sanitize({ category: 'natur', wordLevel: 'hard' }), seeded(s));
    assert.ok([2, 3].includes(inCat(h.word, CATEGORIES.find((c) => c.id === 'natur')).level));
  }
  const cats = new Set();
  for (let s = 1; s <= 200; s++) cats.add(R.pickSecret(imposter.sanitize({}), seeded(s)).category.id);
  assert.equal(cats.size, CATEGORIES.length, 'bei "Alle gemischt" kommen alle Kategorien vor');
  const a = R.pickSecret(imposter.sanitize({}), seeded(5));
  assert.deepEqual(R.pickSecret(imposter.sanitize({}), seeded(5)), a, 'gleicher rng, gleiches Wort');
  const c = R.pickSecret(imposter.sanitize({ category: 'custom', customWords: 'Eins1, Zwei2, Drei3' }), seeded(3));
  assert.ok(['Eins1', 'Zwei2', 'Drei3'].includes(c.word));
  assert.equal(c.custom, true);
  assert.equal(c.category.name, 'Eigene Wörter');
  // zu wenige eigene Wörter umgangen (nicht über sanitize): fällt auf alle Kategorien zurück
  const f = R.pickSecret({ category: 'custom', customWords: 'Nur', wordLevel: 'all' }, seeded(1));
  assert.equal(f.custom, false);
});

test('Rollen: genau so viele Imposter wie erlaubt, nie zu viele', () => {
  for (let n = 3; n <= 10; n++) {
    for (const want of [1, 2, 3]) {
      const { e } = setup({ imposters: want }, n, n * 10 + want);
      const k = e.roles.filter((r) => r === 'imposter').length;
      assert.equal(k, Math.min(want, Math.floor((n - 1) / 2)), n + ' Spieler, gewünscht ' + want);
      assert.ok(k >= 1 && k < n - k, 'Crew bleibt in der Überzahl');
    }
  }
  // direkt an der Engine vorbei: auch eine zu große Einstellung wird auf das Erlaubte gekürzt
  const e = imposter.createEngine({ ...imposter.sanitize({ ...MARK }), imposters: 9 }, seatsOf(5), seeded(2));
  assert.equal(e.roles.filter((r) => r === 'imposter').length, 2);
  assert.equal(R.clampImposters(0, 5), 1);
  assert.equal(R.clampImposters('x', 5), 1);
  assert.equal(R.clampImposters(3, 3), 1);
});

test('Rollen verteilen sich zufällig auf alle Sitze', () => {
  const count = new Array(5).fill(0);
  for (let s = 1; s <= 400; s++) {
    const { e } = setup({}, 5, s);
    e.roles.forEach((r, i) => { if (r === 'imposter') count[i]++; });
  }
  for (const c of count) assert.ok(c > 40 && c < 120, 'ungleich verteilt: ' + count);
});

test('Gleicher rng = gleiche Partie, jede Engine hat eine neue Kennung', () => {
  const a = setup({}, 6, 11).e;
  const b = setup({}, 6, 11).e;
  assert.deepEqual(a.roles, b.roles);
  assert.equal(a.secret.word, b.secret.word);
  assert.equal(a.start, b.start);
  assert.notEqual(a.roundId, b.roundId);
  const z = imposter.createEngine(imposter.sanitize({ players: 5 }), seatsOf(5), () => 0);
  const z2 = imposter.createEngine(imposter.sanitize({ players: 5 }), seatsOf(5), () => 0);
  assert.notEqual(z.view('p1').roundId, z2.view('p1').roundId);
});

// ------------------------------------------------------------ Ablauf

test('Ablauf: Rollen bestätigen, Hinweise reihum, Diskussion, Abstimmung', () => {
  const { e } = setup({ discussTime: 60 }, 4, 3);
  assert.equal(e.phase, 'reveal');
  assert.deepEqual(e.awaiting(), ids(e));
  assert.equal(e.act('p1', { t: 'ack' }).ok, true);
  assert.equal(e.act('p1', { t: 'ack' }).ok, false, 'doppelt bestätigen');
  assert.equal(e.act('zz', { t: 'ack' }).ok, false, 'Zuschauer');
  assert.equal(e.act('p2', { t: 'hint', text: 'Wolke' }).ok, false, 'noch keine Hinweise');
  assert.equal(e.act('p2', { t: 'vote', target: 'p1' }).ok, false);
  assert.deepEqual(e.awaiting(), ['p2', 'p3', 'p4']);
  for (const id of ['p2', 'p3', 'p4']) e.act(id, { t: 'ack' });
  assert.equal(e.phase, 'hints');
  assert.equal(e.cycle, 1);

  // reihum
  const order = [];
  while (e.phase === 'hints') {
    const [who] = e.awaiting();
    order.push(who);
    assert.equal(e.view(who).turn, e.seatIndex(who));
    const other = ids(e).find((x) => x !== who);
    assert.equal(e.act(other, hintOf(e)).ok, false, 'nur der Sprecher darf');
    assert.ok(e.act(who, hintOf(e)).ok);
  }
  assert.equal(order.length, 4);
  assert.equal(new Set(order).size, 4, 'jeder genau einmal');
  const idx = order.map((id) => e.seatIndex(id));
  for (let k = 1; k < 4; k++) assert.equal(idx[k], (idx[k - 1] + 1) % 4, 'Sitzreihenfolge');
  assert.equal(e.phase, 'discuss');
  assert.deepEqual(e.awaiting(), ids(e), 'alle sind für die Diskussion gefragt');
  for (const id of ids(e)) {
    assert.ok(e.act(id, { t: 'ready' }).ok);
    if (id !== 'p4') assert.equal(e.phase, 'discuss');
  }
  assert.equal(e.phase, 'vote');
  assert.deepEqual(e.awaiting(), ids(e));
  assert.equal(e.result(), null);
});

test('Hinweise: Prüfung für alle gleich, Doppelte erlaubt, Text wird bereinigt', () => {
  const { e } = setup({}, 4, 5);
  ack(e);
  const word = e.secret.word;
  const speak = () => e.awaiting()[0];
  const res = (text) => e.act(speak(), { t: 'hint', text });
  for (const bad of [undefined, null, '', '   ', 'zwei Wörter', 'Wo?', 'x'.repeat(30), 12, {}, ['a']]) {
    assert.equal(res(bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(e.phase, 'hints');
  assert.equal(e.awaiting()[0], speak(), 'ein abgelehnter Hinweis verbraucht den Zug nicht');
  assert.equal(res(word).ok, false, 'das Geheimwort selbst');
  assert.equal(res(word.toUpperCase()).ok, false, 'Großschreibung');
  assert.equal(res(word + 'chen').ok, false, 'Anhängsel');
  assert.equal(res('Super' + word).ok, false, 'als Teilwort');
  assert.equal(res(word.replace('ä', 'ae').toLowerCase()).ok, false, 'Umlaut umschrieben');
  assert.deepEqual(e.view('p1').hints, []);
  assert.ok(res('  Wolke ').ok);
  assert.equal(e.hints[0].text, 'Wolke', 'getrimmt');
  assert.ok(res('Wolke').ok, 'derselbe Hinweis nochmal ist erlaubt');
  // dieselbe Ablehnung für Imposter und Crew, mit demselben Text
  const msgs = new Set();
  for (let s = 1; s <= 8; s++) {
    const g = setup({}, 5, s).e;
    ack(g);
    const who = g.awaiting()[0];
    const r = g.act(who, { t: 'hint', text: g.secret.word });
    assert.equal(r.ok, false);
    msgs.add(r.error);
  }
  assert.equal(msgs.size, 1, 'immer dieselbe Meldung');
});

test('Hinweis-Modus "laut sagen": Fertig statt Text', () => {
  const { e } = setup({ hintMode: 'spoken' }, 3, 2);
  ack(e);
  const who = e.awaiting()[0];
  assert.equal(e.act(who, { t: 'hint', text: 'Wolke' }).ok, false, 'Text ist hier nicht vorgesehen');
  assert.equal(e.act(who, { t: 'hint', text: e.secret.word }).ok, false);
  assert.ok(e.act(who, { t: 'hint' }).ok);
  assert.equal(e.hints[0].text, null);
  assert.equal(e.hints[0].skipped, false);
  assert.deepEqual(e.view('p1').hints.map((h) => h.text), [null]);
  hintAll(e);
  assert.equal(e.phase, 'vote');
});

test('Mehrere Hinweis-Runden: jeder spricht mehrmals, Zählung im View', () => {
  const { e } = setup({ hintRounds: 3 }, 4, 9);
  ack(e);
  const seen = [];
  while (e.phase === 'hints') {
    const v = e.view('p1');
    seen.push([v.round, e.awaiting()[0]]);
    assert.ok(e.act(e.awaiting()[0], hintOf(e)).ok);
  }
  assert.equal(seen.length, 12);
  assert.deepEqual(seen.map((s) => s[0]), [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]);
  assert.deepEqual(seen.slice(0, 4).map((s) => s[1]), seen.slice(4, 8).map((s) => s[1]), 'jede Runde gleiche Reihenfolge');
  assert.equal(e.hints.length, 12);
  assert.deepEqual(e.hints.slice(4, 8).map((h) => h.round), [2, 2, 2, 2]);
});

test('Zeit pro Hinweis: bei Ablauf wird übersprungen, 0 heißt unbegrenzt', () => {
  const { e, clock } = setup({ hintTime: 30 }, 3, 4);
  ack(e);
  const v0 = e.view('p1');
  assert.deepEqual(v0.timer, { left: 30000, total: 30000 });
  clock.now += 29999;
  assert.equal(e.tick(clock.now), false);
  assert.equal(e.view('p1').timer.left, 1);
  const first = e.awaiting()[0];
  clock.now += 1;
  assert.equal(e.tick(clock.now), true);
  assert.deepEqual(e.hints[0], { cycle: 1, round: 1, seat: e.seatIndex(first), text: null, skipped: true });
  assert.notEqual(e.awaiting()[0], first, 'der Nächste ist dran');
  assert.deepEqual(e.view('p1').timer, { left: 30000, total: 30000 }, 'Zeit startet neu');
  clock.now += 30000; e.tick(clock.now);
  clock.now += 30000; e.tick(clock.now);
  assert.equal(e.phase, 'vote', 'alle übersprungen, weiter zur Abstimmung');
  assert.equal(e.hints.every((h) => h.skipped), true);

  const u = setup({ hintTime: 0 }, 3, 4);
  ack(u.e);
  assert.equal(u.e.view('p1').timer, null);
  u.clock.now += 1e9;
  assert.equal(u.e.tick(u.clock.now), false);
  assert.equal(u.e.phase, 'hints');
});

test('Diskussion: endet früher, wenn alle bereit sind, sonst nach Ablauf; 0 = keine', () => {
  const a = setup({ discussTime: 45 }, 3, 6);
  ack(a.e); hintAll(a.e);
  assert.equal(a.e.phase, 'discuss');
  assert.deepEqual(a.e.view('p1').timer, { left: 45000, total: 45000 });
  assert.equal(a.e.act('p1', { t: 'ready' }).ok, true);
  assert.equal(a.e.act('p1', { t: 'ready' }).ok, false, 'doppelt');
  assert.equal(a.e.act('p2', { t: 'vote', target: 'p1' }).ok, false, 'noch nicht abstimmen');
  assert.deepEqual(a.e.awaiting(), ['p2', 'p3']);
  a.clock.now += 45000;
  assert.equal(a.e.tick(a.clock.now), true);
  assert.equal(a.e.phase, 'vote');
  assert.equal(a.e.act('p2', { t: 'ready' }).ok, false, 'in der Abstimmung gibt es kein "Weiter" mehr');

  const b = setup({ discussTime: 0 }, 3, 6);
  ack(b.e); hintAll(b.e);
  assert.equal(b.e.phase, 'vote', 'ohne Diskussionszeit direkt abstimmen');
  assert.equal(b.e.view('p1').opts.discuss, false);
  assert.equal(b.e.view('p1').timer.total, 45000);
});

// ------------------------------------------------------------ Abstimmung

test('Abstimmung: Regeln für gültige Stimmen', () => {
  const { e } = setup({}, 4, 8);
  toVote(e);
  const bad = (id, t) => e.act(id, { t: 'vote', target: t });
  assert.equal(bad('p1', 'p1').ok, false, 'nicht für sich selbst');
  assert.equal(bad('p1', 'p9').ok, false, 'unbekannter Spieler');
  assert.equal(bad('p1', undefined).ok, false);
  assert.equal(bad('p1', null).ok, false);
  assert.equal(bad('p1', 3).ok, false, 'Zahl statt Id');
  assert.equal(bad('p1', {}).ok, false);
  assert.equal(bad('p1', ['p2']).ok, false);
  assert.equal(bad('zz', 'p1').ok, false, 'Zuschauer');
  assert.equal(e.votes.every((v) => v === null), true);

  assert.ok(bad('p1', 'p2').ok);
  assert.ok(bad('p1', 'p2').ok, 'dieselbe Stimme nochmal ist nur ein Leerlauf');
  assert.equal(e.changes[0], 0);
  assert.ok(bad('p1', 'p3').ok, 'einmal ändern');
  assert.equal(bad('p1', 'p4').ok, false, 'nicht zweimal');
  assert.equal(e.votes[0], 2, 'bleibt bei der geänderten Stimme');
  assert.ok(bad('p1', 'p3').ok, 'gleiche Stimme geht trotzdem');
  assert.deepEqual(e.awaiting(), ['p2', 'p3', 'p4']);

  const s = setup({ allowSkip: false }, 4, 8);
  toVote(s.e);
  assert.equal(s.e.act('p1', { t: 'vote', target: 'skip' }).ok, false, 'Enthaltung ausgeschaltet');
  assert.ok(s.e.act('p1', { t: 'vote', target: 'p2' }).ok);
  const a = setup({ allowSkip: true }, 4, 8);
  toVote(a.e);
  assert.ok(a.e.act('p1', { t: 'vote', target: 'skip' }).ok);
  assert.ok(a.e.act('p1', { t: 'vote', target: 'p2' }).ok, 'von Enthaltung auf Stimme ändern');
});

test('Abstimmung: Stimmen bleiben bis zur Auswertung geheim', () => {
  const { e } = setup({}, 5, 12);
  toVote(e);
  const before = JSON.stringify(e.view('p3').vote);
  // Was die Stimmen anderer an meiner Sicht ändern dürfen: nur Zähler, Warteliste und Restzeit
  const stripped = (id) => {
    const v = JSON.parse(JSON.stringify(e.view(id)));
    delete v.pending; delete v.timer; delete v.vote.voted;
    return v;
  };
  const watchers = ['p3', 'p4', 'p5', 'zuschauer'];
  const snap = Object.fromEntries(watchers.map((id) => [id, stripped(id)]));
  e.act('p1', { t: 'vote', target: 'p2' });
  e.act('p2', { t: 'vote', target: 'skip' });
  for (const id of watchers) assert.deepEqual(stripped(id), snap[id], 'Stimmen anderer verändern die Sicht von ' + id);
  const v3 = e.view('p3');
  assert.equal(v3.vote.mine, null);
  assert.equal(v3.vote.voted, 2);
  assert.equal(v3.result, null, 'noch kein Ergebnis');
  assert.notEqual(JSON.stringify(v3.vote), before);
  assert.equal(e.view('p1').vote.mine, 'p2', 'die eigene Stimme sieht man');
  assert.equal(e.view('p2').vote.mine, 'skip');
  const spec = e.view('zuschauer');
  assert.equal(spec.vote.mine, null);
  for (const v of ids(e).map((id) => e.view(id)).concat(spec)) {
    const j = JSON.stringify(v);
    assert.ok(!j.includes('"rows"'), 'keine Stimmenliste');
    assert.ok(!j.includes('"counts"'));
  }
  // nach der Auswertung ist alles offen
  voteRest(e);
  const r = e.view('p3').result;
  assert.ok(r.rows.length === 5 && r.rows.find((x) => x.voter === 'p1').target === 'p2');
});

function voteRest(e) {
  for (const id of [...e.awaiting()]) e.act(id, { t: 'vote', target: id === 'p1' ? 'p2' : 'p1' });
}

test('Abstimmung: wer nicht abstimmt, enthält sich (Zeitablauf)', () => {
  const { e, clock } = setup({ voteTime: 20 }, 4, 3);
  toVote(e);
  const imp = impsOf(e)[0];
  voteAll(e, (id) => (id === 'p1' ? (imp === 'p1' ? 'p2' : imp) : undefined));
  assert.equal(e.phase, 'vote');
  clock.now += 19999;
  assert.equal(e.tick(clock.now), false);
  clock.now += 1;
  assert.equal(e.tick(clock.now), true);
  assert.equal(e.phase, 'voteResult');
  assert.equal(e.lastResult.abstained, 3);
  assert.deepEqual(e.lastResult.rows.filter((r) => r.target === null).length, 3);
  assert.equal(e.lastResult.outcome, 'out', 'eine einzige Stimme reicht für die meisten');
  const none = setup({ voteTime: 20 }, 4, 3);
  toVote(none.e);
  none.clock.now += 20000;
  none.e.tick(none.clock.now);
  assert.equal(none.e.lastResult.outcome, 'nobody');
  assert.equal(none.e.out.some(Boolean), false);
});

test('Stimmengleichstand: nichts, alle oder Stichwahl', () => {
  const tie = (e) => voteAll(e, (id) => ({ p1: 'p2', p2: 'skip', p3: 'p1', p4: 'p1', p5: 'p2' }[id]));
  // p1 und p2 haben je zwei Stimmen
  const none = setup({ tieRule: 'none' }, 5, 3);
  toVote(none.e); tie(none.e);
  assert.equal(none.e.lastResult.outcome, 'tie');
  assert.deepEqual(none.e.lastResult.tied, ['p1', 'p2']);
  assert.equal(none.e.out.some(Boolean), false);
  endResult(none.e, none.clock);
  assert.equal(none.e.phase, 'hints', 'weiter mit der nächsten Runde');
  assert.equal(none.e.cycle, 2);

  const all = setup({ tieRule: 'all', imposterGuess: false }, 5, 3);
  toVote(all.e); tie(all.e);
  assert.equal(all.e.lastResult.outcome, 'out');
  assert.deepEqual(all.e.out, [true, true, false, false, false]);
  assert.deepEqual(all.e.lastResult.out.map((o) => o.id), ['p1', 'p2']);

  const re = setup({ tieRule: 'revote' }, 5, 3);
  toVote(re.e); tie(re.e);
  assert.equal(re.e.lastResult.outcome, 'runoff');
  assert.equal(re.e.out.some(Boolean), false, 'noch niemand raus');
  assert.equal(re.e.awaiting().length, 0);
  endResult(re.e, re.clock);
  assert.equal(re.e.phase, 'vote');
  assert.equal(re.e.cycle, 1, 'Stichwahl ist keine neue Runde');
  const v = re.e.view('p3');
  assert.equal(v.vote.runoff, true);
  assert.deepEqual(v.vote.candidates, ['p1', 'p2']);
  assert.equal(re.e.act('p3', { t: 'vote', target: 'p4' }).ok, false, 'nur Gleichstehende');
  assert.equal(re.e.act('p1', { t: 'vote', target: 'p1' }).ok, false);
  assert.deepEqual(re.e.view('p1').vote.candidates, ['p1', 'p2']);
  voteAll(re.e, (id) => ({ p1: 'p2', p2: 'p1', p3: 'p1', p4: 'p1', p5: 'p2' }[id]));
  assert.equal(re.e.lastResult.runoff, true);
  assert.equal(re.e.lastResult.outcome, 'out');
  assert.deepEqual(re.e.out, [true, false, false, false, false], 'p1 hat die Stichwahl verloren');

  // Gleichstand auch in der Stichwahl: niemand
  const re2 = setup({ tieRule: 'revote' }, 5, 3);
  toVote(re2.e); tie(re2.e); endResult(re2.e, re2.clock);
  voteAll(re2.e, (id) => ({ p1: 'p2', p2: 'p1', p3: 'p1', p4: 'p2', p5: 'skip' }[id]));
  assert.equal(re2.e.lastResult.outcome, 'tie');
  assert.equal(re2.e.out.some(Boolean), false);
  endResult(re2.e, re2.clock);
  assert.equal(re2.e.phase, 'hints');
  assert.equal(re2.e.cycle, 2);
});

test('Stichwahl mit drei Gleichstehenden', () => {
  const { e, clock } = setup({ tieRule: 'revote' }, 7, 4);
  toVote(e);
  voteAll(e, (id) => ({ p1: 'p2', p2: 'p3', p3: 'p1', p4: 'p1', p5: 'p2', p6: 'p3', p7: 'skip' }[id]));
  assert.equal(e.lastResult.outcome, 'runoff');
  assert.deepEqual(e.lastResult.tied, ['p1', 'p2', 'p3']);
  endResult(e, clock);
  assert.deepEqual(e.view('p4').vote.candidates, ['p1', 'p2', 'p3']);
  assert.equal(e.act('p1', { t: 'vote', target: 'p4' }).ok, false);
  assert.ok(e.act('p1', { t: 'vote', target: 'p2' }).ok);
});

test('Alle enthalten sich: niemand fliegt raus', () => {
  const { e } = setup({}, 5, 3);
  toVote(e); skipAll(e);
  assert.equal(e.lastResult.outcome, 'nobody');
  assert.equal(e.lastResult.abstained, 5);
  assert.equal(e.out.some(Boolean), false);
});

// ------------------------------------------------------------ Gewinnbedingungen

test('Crew gewinnt, wenn der einzige Imposter rausgewählt wird', () => {
  const { e, clock } = setup({ imposterGuess: false }, 5, 21);
  toVote(e);
  const imp = impsOf(e)[0];
  voteAll(e, (id) => (id === imp ? crewOf(e)[0] : imp));
  assert.equal(e.phase, 'voteResult');
  assert.equal(e.result(), null, 'erst nach dem Ergebnis ist Schluss');
  assert.deepEqual(e.lastResult.out, [{ id: imp, role: 'imposter' }]);
  endResult(e, clock);
  assert.equal(e.phase, 'over');
  const r = e.result();
  assert.deepEqual(r.winners.sort(), crewOf(e).sort());
  assert.equal(r.draw, false);
  assert.equal(r.team, 'crew');
  assert.equal(r.reason, 'Die Crew hat alle Imposter entlarvt.');
  assert.deepEqual(e.awaiting(), []);
  assert.equal(e.act('p1', { t: 'ack' }).ok, false, 'nach dem Ende geht nichts mehr');
  assert.equal(e.tick(clock.now + 1e9), false);
  assert.equal(e.view('p1').timer, null);
});

test('Imposter gewinnen, wenn sie nicht mehr in der Unterzahl sind', () => {
  const { e, clock } = setup({}, 3, 5);
  toVote(e);
  const imp = impsOf(e)[0];
  const [c1, c2] = crewOf(e);
  voteAll(e, (id) => (id === c1 ? c2 : c1)); // c1 fliegt raus (Stimmen von imp und c2)
  endResult(e, clock);
  assert.equal(e.phase, 'over');
  assert.equal(e.winner, 'imposters');
  assert.deepEqual(e.result().winners, [imp]);
  assert.match(e.result().reason, /Unterzahl/);
});

test('Imposter gewinnen, wenn die Runden verbraucht sind', () => {
  for (const cycles of [1, 2, 3]) {
    const { e, clock } = setup({ cycles }, 5, 8);
    ack(e);
    for (let c = 1; c <= cycles; c++) {
      assert.equal(e.phase, 'hints', 'Runde ' + c);
      assert.equal(e.cycle, c);
      hintAll(e);
      skipAll(e);
      endResult(e, clock);
    }
    assert.equal(e.phase, 'over', cycles + ' Runden');
    assert.equal(e.winner, 'imposters');
    assert.equal(e.result().reason, 'Die Imposter sind unentdeckt geblieben.');
    assert.deepEqual(e.result().winners.sort(), impsOf(e).sort());
  }
});

test('Entlarvter Imposter darf raten: richtig = Imposter gewinnen, falsch = Crew', () => {
  const play = (guess, o = {}) => {
    const g = setup({ imposterGuess: true, ...o }, 5, 21);
    toVote(g.e);
    const imp = impsOf(g.e)[0];
    voteAll(g.e, (id) => (id === imp ? crewOf(g.e)[0] : imp));
    endResult(g.e, g.clock);
    assert.equal(g.e.phase, 'guess');
    assert.deepEqual(g.e.awaiting(), [imp]);
    assert.equal(g.e.result(), null);
    return { ...g, imp, r: g.e.act(imp, { t: 'guess', text: guess(g.e) }) };
  };
  const right = play((e) => e.secret.word);
  assert.ok(right.r.ok);
  assert.equal(right.e.phase, 'over');
  assert.equal(right.e.winner, 'imposters');
  assert.equal(right.e.result().reason, 'Der Imposter hat das Wort erraten.');
  assert.deepEqual(right.e.result().winners, [right.imp]);

  const fuzzy = play((e) => e.secret.word.toLowerCase().replace('ä', 'ae'));
  assert.equal(fuzzy.e.winner, 'imposters', 'Schreibweise egal');

  const wrong = play(() => 'Banane');
  assert.ok(wrong.r.ok);
  assert.equal(wrong.e.winner, 'crew');
  assert.match(wrong.e.result().reason, /Tipp war falsch/);
  assert.equal(wrong.e.result().winners.length, 4);

  const none = play(() => 'x', {});
  assert.equal(none.e.winner, 'crew');
});

test('Tipp: Regeln und Zeit', () => {
  const g = setup({ imposterGuess: true }, 5, 21);
  toVote(g.e);
  const imp = impsOf(g.e)[0];
  const crew = crewOf(g.e);
  voteAll(g.e, (id) => (id === imp ? crew[0] : imp));
  assert.equal(g.e.act(imp, { t: 'guess', text: 'x' }).ok, false, 'noch Ergebnisanzeige');
  endResult(g.e, g.clock);
  assert.equal(g.e.act(crew[1], { t: 'guess', text: g.e.secret.word }).ok, false, 'nur entlarvte Imposter');
  assert.equal(g.e.act(imp, { t: 'guess', text: '' }).ok, false);
  assert.equal(g.e.act(imp, { t: 'guess', text: 'Wo?' }).ok, false);
  assert.equal(g.e.act(imp, { t: 'guess', text: 'x'.repeat(40) }).ok, false);
  assert.equal(g.e.act(imp, { t: 'guess' }).ok, false);
  assert.equal(g.e.phase, 'guess');
  assert.deepEqual(g.e.view(imp).timer, { left: GUESS_MS, total: GUESS_MS });
  g.clock.now += GUESS_MS - 1;
  assert.equal(g.e.tick(g.clock.now), false);
  g.clock.now += 1;
  assert.equal(g.e.tick(g.clock.now), true, 'ohne Tipp läuft die Zeit ab');
  assert.equal(g.e.winner, 'crew');
  assert.match(g.e.result().reason, /nicht rechtzeitig/);
  assert.deepEqual(g.e.view('p1').reveal.guesses, [{ id: imp, text: null, ok: false }]);

  const once = setup({ imposterGuess: true }, 5, 21);
  toVote(once.e);
  const i2 = impsOf(once.e)[0];
  voteAll(once.e, (id) => (id === i2 ? crewOf(once.e)[0] : i2));
  endResult(once.e, once.clock);
  assert.ok(once.e.act(i2, { t: 'guess', text: 'Falsch' }).ok);
  assert.equal(once.e.act(i2, { t: 'guess', text: once.e.secret.word }).ok, false, 'nur ein Versuch (Spiel ist vorbei)');
  assert.equal(once.e.winner, 'crew');
});

test('Mehrere Imposter: Runde geht weiter, bis alle entlarvt sind; jeder rät', () => {
  const { e, clock } = setup({ imposters: 2, imposterGuess: true, cycles: 5, revealRole: true }, 7, 30);
  assert.equal(impsOf(e).length, 2);
  const [i1, i2] = impsOf(e);
  toVote(e);
  voteAll(e, (id) => (id === i1 ? crewOf(e)[0] : i1));
  assert.equal(e.lastResult.out[0].role, 'imposter');
  endResult(e, clock);
  assert.equal(e.phase, 'hints', 'ein Imposter ist noch drin, kein Tipp mitten im Spiel');
  assert.equal(e.cycle, 2);
  assert.equal(e.out[e.seatIndex(i1)], true);
  assert.equal(e.order.includes(e.seatIndex(i1)), false, 'ausgeschiedene sprechen nicht mehr');
  hintAll(e); discussAll(e);
  assert.equal(e.act(i1, { t: 'vote', target: i2 }).ok, false, 'Ausgeschiedene stimmen nicht ab');
  voteAll(e, (id) => (id === i2 ? crewOf(e)[0] : i2));
  endResult(e, clock);
  assert.equal(e.phase, 'guess');
  assert.deepEqual(e.view('p1').guess.by.sort(), [i1, i2].sort());
  assert.deepEqual(e.awaiting().sort(), [i1, i2].sort());
  assert.ok(e.act(i1, { t: 'guess', text: 'Falsch' }).ok);
  assert.equal(e.phase, 'guess', 'der zweite Imposter hat noch seinen Versuch');
  assert.deepEqual(e.awaiting(), [i2]);
  assert.ok(e.act(i2, { t: 'guess', text: e.secret.word }).ok);
  assert.equal(e.winner, 'imposters', 'der erste richtige Tipp entscheidet');
  assert.equal(e.result().reason, 'Ein Imposter hat das Wort erraten.');
});

test('Zwei Imposter: Unterzahl-Regel nach dem Rausfliegen von Crew-Mitgliedern', () => {
  const { e, clock } = setup({ imposters: 2, cycles: 5, tieRule: 'none' }, 5, 17);
  const imps = impsOf(e);
  const crew = crewOf(e);
  toVote(e);
  voteAll(e, (id) => (id === crew[0] ? crew[1] : crew[0])); // Crew[0] fliegt raus -> 2 Imposter gegen 2 Crew
  endResult(e, clock);
  assert.equal(e.phase, 'over');
  assert.equal(e.winner, 'imposters');
  assert.deepEqual(e.result().winners.sort(), imps.sort());
});

test('Mit "Tipp aus" gewinnt die Crew sofort beim letzten Imposter', () => {
  const { e, clock } = setup({ imposters: 2, imposterGuess: false, cycles: 5 }, 7, 30);
  const [i1, i2] = impsOf(e);
  toVote(e);
  voteAll(e, (id) => (id === i1 ? crewOf(e)[0] : i1)); endResult(e, clock);
  hintAll(e); voteAll(e, (id) => (id === i2 ? crewOf(e)[0] : i2)); endResult(e, clock);
  assert.equal(e.phase, 'over');
  assert.equal(e.winner, 'crew');
});

// ------------------------------------------------------------ Ergebnisanzeige

test('Auswertung: Zeit, früheres Weiter und Bots', () => {
  const { e, clock } = setup({}, 4, 3);
  toVote(e); skipAll(e);
  assert.equal(e.phase, 'voteResult');
  assert.deepEqual(e.awaiting(), [], 'nur eine Zeitphase');
  assert.deepEqual(e.view('p1').timer, { left: RESULT_MS, total: RESULT_MS });
  assert.deepEqual(e.view('p1').resultWait, { done: 0, need: 4 });
  assert.equal(e.act('p1', { t: 'ready' }).ok, true);
  assert.equal(e.act('p1', { t: 'ready' }).ok, false);
  assert.equal(e.act('p1', { t: 'vote', target: 'p2' }).ok, false);
  assert.equal(e.view('p1').me.done, true);
  assert.equal(e.view('p2').me.done, false);
  for (const id of ['p2', 'p3']) e.act(id, { t: 'ready' });
  assert.equal(e.phase, 'voteResult');
  e.act('p4', { t: 'ready' });
  assert.equal(e.phase, 'hints', 'alle Menschen wollten weiter');

  // Bots müssen nicht drücken
  const b = setup({}, 4, 3);
  b.e.seats[2].bot = true; b.e.seats[3].bot = true;
  toVote(b.e); skipAll(b.e);
  b.e.act('p1', { t: 'ready' });
  assert.equal(b.e.phase, 'voteResult');
  b.e.act('p2', { t: 'ready' });
  assert.equal(b.e.phase, 'hints');
});

test('Ausgeschiedene: keine Rechte, nicht in awaiting, nicht in der Reihenfolge', () => {
  const { e, clock } = setup({ imposterGuess: false, cycles: 5, imposters: 2 }, 7, 40);
  const crew = crewOf(e);
  toVote(e);
  const gone = crew[0];
  voteAll(e, (id) => (id === gone ? crew[1] : gone));
  assert.equal(e.view('p1').seats[e.seatIndex(gone)].out, true);
  endResult(e, clock);
  assert.equal(e.phase, 'hints');
  assert.equal(e.order.length, 6);
  assert.equal(e.order.includes(e.seatIndex(gone)), false);
  while (e.phase === 'hints') {
    assert.notEqual(e.awaiting()[0], gone);
    assert.equal(e.act(gone, hintOf(e)).ok, false);
    e.act(e.awaiting()[0], hintOf(e));
  }
  assert.equal(e.awaiting().includes(gone), false);
  assert.equal(e.act(gone, { t: 'vote', target: crew[1] }).ok, false);
  assert.equal(e.act(gone, { t: 'ready' }).ok, false);
  assert.equal(e.awaiting().length, 6);
  assert.equal(e.view(gone).vote.changesLeft, 0);
  assert.equal(e.view(gone).me.word, null, 'Ausgeschiedene sehen das Wort nicht mehr');
  skipAll(e);
  assert.equal(e.lastResult.rows.length, 6, 'nur Lebende haben eine Stimme');
  // Wer an der Reihe ist, wechselt reihum von Runde zu Runde
  const firstCycle1 = e.hints.find((h) => h.cycle === 1).seat;
  const firstCycle2 = e.hints.find((h) => h.cycle === 2).seat;
  assert.notEqual(firstCycle1, firstCycle2);
});

// ------------------------------------------------------------ Geheimhaltung

function leakCheck(e, label, { revealed = false } = {}) {
  const word = e.secret.word;
  const normWord = R.norm(word);
  const viewers = [...ids(e), 'zuschauer'];
  for (const id of viewers) {
    const v = e.view(id);
    const j = JSON.stringify(v);
    const i = e.seatIndex(id);
    const alive = i >= 0 && !e.out[i];
    const mayKnowWord = e.phase === 'over' || (alive && e.roles[i] === 'crew');
    assert.equal(j.includes(word), mayKnowWord, `${label}: Wort in der Sicht von ${id} (${e.phase})`);
    assert.equal(R.norm(j).includes(normWord), mayKnowWord, `${label}: Wort (normalisiert) bei ${id}`);
    if (e.phase !== 'over') {
      const myRole = i >= 0 ? e.roles[i] : null;
      if (!revealed) {
        for (const role of ['imposter', 'crew']) {
          const inView = j.includes('"role":"' + role + '"');
          assert.equal(inView, myRole === role, `${label}: Rolle ${role} in der Sicht von ${id} (${e.phase})`);
        }
      }
      assert.ok(!j.includes('"roles"'));
      assert.equal(v.reveal, null);
      if (i < 0) assert.equal(v.me, null);
    }
  }
}

test('Geheimhaltung: in keiner Phase steht Wort oder Rolle in fremden Sichten', () => {
  const { e, clock } = setup({ imposterGuess: true, revealRole: false, cycles: 3, discussTime: 30, hintRounds: 2, tieRule: 'revote' }, 6, 14);
  const imp = impsOf(e)[0];
  const crew = crewOf(e);
  leakCheck(e, 'reveal');
  for (const id of ids(e)) { e.act(id, { t: 'ack' }); leakCheck(e, 'ack'); }
  while (e.phase === 'hints') { e.act(e.awaiting()[0], hintOf(e)); leakCheck(e, 'hints'); }
  for (const id of [...e.awaiting()]) { e.act(id, { t: 'ready' }); leakCheck(e, 'discuss'); }
  assert.equal(e.phase, 'vote');
  for (const id of [...e.awaiting()]) { e.act(id, { t: 'vote', target: id === imp ? crew[0] : imp }); leakCheck(e, 'vote'); }
  assert.equal(e.phase, 'voteResult');
  leakCheck(e, 'voteResult');
  endResult(e, clock);
  assert.equal(e.phase, 'guess');
  leakCheck(e, 'guess');
  // Der entlarvte Imposter sieht in der Tipp-Phase weiter kein Wort
  assert.equal(e.view(imp).me.word, null);
  e.act(imp, { t: 'guess', text: 'Banane' });
  assert.equal(e.phase, 'over');
  const over = e.view('zuschauer');
  assert.equal(over.reveal.word, e.secret.word, 'am Ende sieht jeder das Wort');
  assert.deepEqual(over.seats.map((s) => s.role), e.roles, 'und alle Rollen');
});

test('Geheimhaltung: Crew sieht Wort und Kategorie, Imposter nur nach Einstellung', () => {
  for (const knows of [true, false]) {
    const { e } = setup({ imposterKnowsCategory: knows }, 5, 3);
    const imp = impsOf(e)[0];
    const crew = crewOf(e)[0];
    const vi = e.view(imp);
    const vc = e.view(crew);
    assert.equal(vi.me.word, null);
    assert.equal(vi.me.category, knows ? 'Eigene Wörter' : null);
    assert.equal(vc.me.word, e.secret.word);
    assert.equal(vc.me.category, 'Eigene Wörter');
    assert.equal(vi.me.role, 'imposter');
    assert.equal(vc.me.role, 'crew');
    assert.equal(e.view('zuschauer').me, null);
  }
  // normale Kategorie: der Name ist für Außenstehende kein Thema
  const g = imposter.createEngine(imposter.sanitize({ players: 5, category: 'tiere' }), seatsOf(5), seeded(9));
  assert.ok(!JSON.stringify(g.view('zuschauer')).includes('Tiere'));
  assert.ok(JSON.stringify(g.view(crewOf(g)[0])).includes('Tiere'));
});

test('Geheimhaltung: Mit-Imposter sehen einander nur nach Einstellung', () => {
  const a = setup({ imposters: 2, imposterKnowEachOther: true }, 7, 30).e;
  const [i1, i2] = impsOf(a);
  assert.deepEqual(a.view(i1).me.mates, [i2]);
  assert.deepEqual(a.view(i2).me.mates, [i1]);
  for (const c of crewOf(a)) assert.deepEqual(a.view(c).me.mates, []);
  assert.deepEqual(a.view('zuschauer').me, null);
  const b = setup({ imposters: 2, imposterKnowEachOther: false }, 7, 30).e;
  for (const id of impsOf(b)) assert.deepEqual(b.view(id).me.mates, []);
  const c = setup({ imposters: 1, imposterKnowEachOther: true }, 5, 30).e;
  assert.deepEqual(c.view(impsOf(c)[0]).me.mates, []);
});

test('Rolle aufdecken: nur mit Einstellung, nur für Rausgewählte', () => {
  for (const reveal of [true, false]) {
    const { e, clock } = setup({ revealRole: reveal, imposters: 2, cycles: 5, imposterGuess: false }, 7, 30);
    const crew = crewOf(e);
    toVote(e);
    voteAll(e, (id) => (id === crew[0] ? crew[1] : crew[0]));
    const seen = e.view('p1');
    assert.equal(seen.seats[e.seatIndex(crew[0])].role, reveal ? 'crew' : null);
    assert.equal(seen.result.out[0].role, reveal ? 'crew' : undefined);
    const others = seen.seats.filter((s) => s.id !== crew[0]);
    assert.equal(others.every((s) => s.role === null), true, 'die anderen bleiben verdeckt');
    if (!reveal) assert.ok(!JSON.stringify(e.view('zuschauer')).includes('"role":"crew"'));
    endResult(e, clock);
  }
});

test('Sichten sind zustandslos: nach einem Neuladen gibt es dieselbe Sicht, und sie bleibt klein', () => {
  const { e, clock } = setup({ hintRounds: 3, cycles: 5, discussTime: 60 }, 10, 3);
  ack(e);
  let biggest = 0;
  for (let c = 0; c < 5; c++) {
    while (e.phase === 'hints') {
      e.act(e.awaiting()[0], { t: 'hint', text: 'Zwoelfzwoelfzwoelfzwoelf'.slice(0, 24 - (e.hints.length % 3)) });
      for (const id of ids(e)) {
        const a = JSON.stringify(e.view(id));
        assert.equal(JSON.stringify(e.view(id)), a, 'view() verändert nichts');
        biggest = Math.max(biggest, a.length);
      }
    }
    discussAll(e);
    skipAll(e);
    biggest = Math.max(biggest, JSON.stringify(e.view('p1')).length);
    if (c < 4) endResult(e, clock);
  }
  endResult(e, clock);
  assert.equal(e.phase, 'over');
  biggest = Math.max(biggest, JSON.stringify(e.view('p1')).length);
  assert.ok(biggest < 30000, 'größte Sicht: ' + biggest + ' Zeichen');
  assert.equal(e.hints.length, 150);
});

// ------------------------------------------------------------ Eingaben

test('Feindliche Eingaben: nichts passiert, der Zustand bleibt heil', () => {
  const { e } = setup({}, 4, 3);
  const snap = () => JSON.stringify([e.phase, e.acked, e.hints, e.votes, e.out]);
  const before = snap();
  const junk = [null, undefined, 5, 'ack', [], {}, { t: 5 }, { t: null }, { t: 'x' }, { t: '__proto__' }, { t: 'constructor' }, { t: 'toString' },
    { t: 'vote', target: { toString: () => 'p1' } }, { t: 'hint', text: { length: 1 } }, { t: 'guess', text: 'x' }, { t: 'ready' }];
  for (const id of ['p1', 'zz', undefined, null, 5, '__proto__', 'constructor']) {
    for (const a of junk) {
      let r;
      assert.doesNotThrow(() => { r = e.act(id, a); }, JSON.stringify([id, a]));
      assert.equal(r.ok, false, JSON.stringify([id, a]));
      assert.equal(typeof r.error, 'string');
    }
  }
  assert.equal(snap(), before);
  ack(e);
  for (const a of junk) assert.doesNotThrow(() => e.act('p1', a));
  assert.doesNotThrow(() => e.act('p1', { t: 'hint', text: 'a'.repeat(1e6) }));
  assert.equal(e.hints.length, 0);
  assert.ok(e.act(e.awaiting()[0], { t: 'hint', text: 'Xyz', extra: 1 }).ok, 'Zusatzfelder stören nicht');
});

test('Hinweis-Text wird nie als HTML behandelt (Engine reicht Text unverändert durch)', () => {
  const { e } = setup({}, 3, 3);
  ack(e);
  assert.equal(e.act(e.awaiting()[0], { t: 'hint', text: '<b>x</b>' }).ok, false);
  assert.equal(e.act(e.awaiting()[0], { t: 'hint', text: 'a&amp;b' }).ok, false);
});

// ------------------------------------------------------------ Bots

test('Bots entscheiden nur aus ihrer Sicht: das Wort ändern ändert nichts', () => {
  let compared = 0;
  for (let s = 1; s <= 60; s++) {
    const mk = () => {
      const { e } = setup({ category: 'tiere', imposterKnowsCategory: s % 2 === 0, hintTime: 0 }, 5, s);
      return e;
    };
    const a = mk();
    const b = mk();
    assert.deepEqual(a.roles, b.roles);
    // b bekommt ein ganz anderes Geheimwort. Die Hinweise sind für beide gleich.
    const other = CATEGORIES[3].words.find((w) => w.w !== a.secret.word).w;
    b.secret = { ...b.secret, word: other };
    ack(a); ack(b);
    const imp = impsOf(a)[0];
    for (let k = 0; k < 20 && a.phase === 'hints'; k++) {
      const who = a.awaiting()[0];
      if (who === imp) {
        const x = chooseAction(a, imp, 'schwer', { rng: seeded(s) });
        const y = chooseAction(b, imp, 'schwer', { rng: seeded(s) });
        assert.deepEqual(x, y, 'Imposter-Bot darf das Wort nicht kennen');
        compared++;
      }
      // Alle anderen geben einen festen Hinweis aus den Assoziationen
      const text = who === imp ? 'Fell' : ['Fell', 'Pfote', 'Futter', 'Zoo'][k % 4];
      const r1 = a.act(who, { t: 'hint', text });
      const r2 = b.act(who, { t: 'hint', text });
      assert.equal(r1.ok, r2.ok);
    }
    if (a.phase === 'vote' && b.phase === 'vote') {
      const x = chooseAction(a, imp, 'schwer', { rng: seeded(s) });
      const y = chooseAction(b, imp, 'schwer', { rng: seeded(s) });
      assert.deepEqual(x, y, 'auch beim Abstimmen');
    }
  }
  assert.ok(compared >= 20, 'es wurden Imposter-Entscheidungen verglichen');
});

test('Bot-Hinweise: nie das Wort, nie Wiederholungen aus den Assoziationen, immer gültig', () => {
  for (let s = 1; s <= 120; s++) {
    const { e } = setup({ category: s % 3 ? 'all' : 'tiere', hintRounds: 2, hintTime: 0 }, 6, s, true);
    ack(e);
    const seen = new Set();
    while (e.phase === 'hints') {
      const who = e.awaiting()[0];
      const seat = e.seats.find((x) => x.id === who);
      seat.diff = ['leicht', 'mittel', 'schwer'][s % 3];
      const a = chooseAction(e, who, seat.diff, {});
      assert.equal(a.t, 'hint');
      assert.ok(R.cleanHint(a.text).ok, a.text);
      const r = e.act(who, a);
      assert.ok(r.ok, r.error);
      const said = e.hints.at(-1).text;
      if (e.roles[e.seatIndex(who)] === 'crew') {
        assert.ok(!R.leaksWord(said, e.secret.word), 'Crew-Bot nennt das Wort: ' + said);
      }
      seen.add(R.norm(said));
    }
  }
});

test('Bot als Imposter: ein Hinweis, der zufällig das Wort trifft, wird unauffällig ersetzt', () => {
  const { e } = setup({ hintTime: 0 }, 4, 3);
  e.seats.forEach((s) => { s.bot = true; });
  ack(e);
  const who = e.awaiting()[0];
  const r = e.act(who, { t: 'hint', text: e.secret.word });
  assert.ok(r.ok, 'der Bot bleibt nicht hängen');
  const said = e.hints[0].text;
  assert.notEqual(said, e.secret.word);
  assert.ok(VAGUE_HINTS.includes(said));
  // ein Mensch bekommt dieselbe Eingabe abgelehnt
  const h = setup({ hintTime: 0 }, 4, 3).e;
  ack(h);
  assert.equal(h.act(h.awaiting()[0], { t: 'hint', text: h.secret.word }).ok, false);
});

test('Bots: eine Aktion in jeder Phase, nur wenn sie gefragt sind', () => {
  const { e, clock } = setup({ discussTime: 30, imposterGuess: true, hintTime: 30 }, 4, 6);
  e.seats.forEach((s) => { s.bot = true; s.diff = 'mittel'; });
  assert.equal(chooseAction(e, 'p1', 'mittel', {}).t, 'ack');
  assert.equal(chooseAction(e, 'zz', 'mittel', {}), null);
  ack(e);
  const other = ids(e).find((x) => x !== e.awaiting()[0]);
  assert.equal(chooseAction(e, other, 'mittel', {}), null, 'wer nicht dran ist, bekommt keine Aktion');
  hintAll(e);
  assert.equal(e.phase, 'discuss');
  assert.equal(chooseAction(e, 'p1', 'mittel', {}).t, 'ready');
  discussAll(e);
  const a = chooseAction(e, 'p1', 'mittel', {});
  assert.equal(a.t, 'vote');
  assert.notEqual(a.target, 'p1');
  const sp = setup({ hintMode: 'spoken' }, 3, 2, true).e;
  ack(sp);
  assert.deepEqual(chooseAction(sp, sp.awaiting()[0], 'schwer', {}), { t: 'hint' });
});

test('Bots als Imposter raten das Wort aus den Hinweisen (Tipp-Phase)', () => {
  let hits = 0;
  const N = 60;
  for (let s = 1; s <= N; s++) {
    const g = imposter.createEngine(imposter.sanitize({ players: 5, category: 'tiere', imposterGuess: true, hintTime: 0, discussTime: 0 }), seatsOf(5, true), seeded(s), () => 0);
    const imp = impsOf(g)[0];
    g.seats.forEach((x, i) => { x.diff = 'schwer'; });
    ack(g);
    // Crew sagt echte Assoziationen, der Imposter etwas Allgemeines
    const entry = CATEGORIES[0].words.find((w) => w.w === g.secret.word);
    let k = 0;
    while (g.phase === 'hints') {
      const who = g.awaiting()[0];
      if (who === imp) g.act(who, { t: 'hint', text: 'Zoo' });
      else g.act(who, { t: 'hint', text: entry.hints[1 + (k++ % 4)] });
    }
    g.act(imp, { t: 'vote', target: crewOf(g)[0] });
    for (const id of crewOf(g)) g.act(id, { t: 'vote', target: imp });
    g.tick(1e9);
    assert.equal(g.phase, 'guess');
    const a = chooseAction(g, imp, 'schwer', {});
    assert.equal(a.t, 'guess');
    if (R.guessMatches(a.text, g.secret.word)) hits++;
    assert.ok(g.act(imp, a).ok);
  }
  assert.ok(hits / N > 0.5, 'schwerer Imposter-Bot rät oft richtig: ' + hits + '/' + N);
});

test('Bot-Stärke: schwere Crew-Bots erwischen den Imposter deutlich öfter als leichte', () => {
  const caught = (crewDiff, impDiff, N = 500) => {
    let c = 0;
    for (let s = 1; s <= N; s++) {
      const clock = { now: 0 };
      const cfg = imposter.sanitize({ players: 5, tieRule: 'none', category: 'all' });
      const e = imposter.createEngine(cfg, seatsOf(5, true), seeded(s * 7 + 1), () => clock.now);
      e.seats.forEach((x, i) => { x.diff = e.roles[i] === 'imposter' ? impDiff : crewDiff; });
      let guard = 0;
      while (e.phase !== 'voteResult' && guard++ < 200) {
        for (const id of e.awaiting()) {
          const seat = e.seats.find((x) => x.id === id);
          const r = e.act(id, chooseAction(e, id, seat.diff, {}));
          assert.ok(r.ok, r.error);
        }
      }
      const o = e.lastResult.out[0];
      if (o && e.roles[e.seatIndex(o.id)] === 'imposter') c++;
    }
    return c / N;
  };
  const hard = caught('schwer', 'mittel');
  const mid = caught('mittel', 'mittel');
  const easy = caught('leicht', 'mittel');
  assert.ok(hard > 0.55, 'schwer erwischt ' + hard);
  assert.ok(easy < 0.5, 'leicht erwischt ' + easy);
  assert.ok(hard - easy > 0.15, `Abstand zu klein: schwer ${hard}, leicht ${easy}`);
  assert.ok(mid > easy, `mittel (${mid}) liegt über leicht (${easy})`);
});

// ------------------------------------------------------------ Zufallsläufe

function randomCfg(rng) {
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const players = 3 + Math.floor(rng() * 8);
  return imposter.sanitize({
    players,
    imposters: 1 + Math.floor(rng() * 3),
    category: pick(['all', 'tiere', 'sport', 'natur', 'custom', 'all']),
    customWords: 'Eins1, Zwei Zwei, Drei-3, Vier',
    wordLevel: pick(['all', 'easy', 'hard']),
    imposterKnowsCategory: rng() < 0.5,
    imposterKnowEachOther: rng() < 0.5,
    imposterGuess: rng() < 0.7,
    revealRole: rng() < 0.5,
    hintMode: pick(['typed', 'typed', 'spoken']),
    hintRounds: 1 + Math.floor(rng() * 3),
    hintTime: pick([0, 10, 30]),
    discussTime: pick([0, 15, 60]),
    voteTime: pick([0, 10, 45]),
    allowSkip: rng() < 0.6,
    tieRule: pick(['none', 'revote', 'all']),
    cycles: 1 + Math.floor(rng() * 5),
  });
}

test('Zufallsläufe: Partien mit lauter Bots enden immer, ohne abgelehnte Züge', () => {
  const stats = { crew: 0, imposters: 0, guess: 0, runoff: 0 };
  for (let s = 1; s <= 300; s++) {
    const rng = seeded(s * 31 + 5);
    const cfg = randomCfg(rng);
    const clock = { now: 0 };
    const e = imposter.createEngine(cfg, seatsOf(cfg.players, true), rng, () => clock.now);
    e.seats.forEach((x) => { x.diff = ['leicht', 'mittel', 'schwer'][Math.floor(rng() * 3)]; });
    let steps = 0;
    while (!e.result()) {
      assert.ok(++steps < 4000, `Seed ${s}: Spiel endet nicht (Phase ${e.phase})`);
      const aw = e.awaiting();
      if (!aw.length) {
        assert.ok(['voteResult'].includes(e.phase), `Seed ${s}: niemand gefragt in Phase ${e.phase}`);
        clock.now += 60000;
        assert.equal(e.tick(clock.now), true);
        continue;
      }
      for (const id of aw) {
        if (e.result() || !e.awaiting().includes(id)) continue;
        const seat = e.seats.find((x) => x.id === id);
        const a = chooseAction(e, id, seat.diff, {});
        assert.ok(a, `Seed ${s}: keine Aktion in ${e.phase}`);
        const r = e.act(id, a);
        assert.ok(r.ok, `Seed ${s}: Bot-Zug abgelehnt (${e.phase}): ${r.error} ${JSON.stringify(a)}`);
      }
      if (e.phase === 'guess') stats.guess++;
      if (e.runoff) stats.runoff++;
      // Zeitphasen laufen auch ohne Eingabe weiter
      if (steps % 7 === 0) { clock.now += 5000; e.tick(clock.now); }
      for (const sid of [...ids(e), 'zuschauer']) assert.ok(JSON.stringify(e.view(sid)).length < 30000);
    }
    const r = e.result();
    assert.ok(r.winners.length >= 1);
    assert.equal(r.draw, false);
    assert.ok(['crew', 'imposters'].includes(r.team));
    assert.ok(e.view('p1').reveal.word);
    for (const w of r.winners) assert.equal(e.roles[e.seatIndex(w)] === 'imposter', r.team === 'imposters');
    stats[r.team]++;
  }
  assert.ok(stats.crew > 20 && stats.imposters > 20, 'beide Seiten gewinnen manchmal: ' + JSON.stringify(stats));
});

test('Zufallsläufe: ein Mensch fällt aus, ein Bot übernimmt mitten im Spiel', () => {
  for (let s = 1; s <= 60; s++) {
    const rng = seeded(s * 17 + 3);
    const cfg = randomCfg(rng);
    const clock = { now: 0 };
    const e = imposter.createEngine(cfg, seatsOf(cfg.players, false), rng, () => clock.now);
    // Sitz 0 spielt zunächst selbst (Zufallstexte), nach 12 Schritten springt ein Bot ein.
    let steps = 0;
    while (!e.result()) {
      assert.ok(++steps < 4000, 'Seed ' + s);
      const aw = e.awaiting();
      if (!aw.length) { clock.now += 60000; e.tick(clock.now); continue; }
      for (const id of aw) {
        if (e.result() || !e.awaiting().includes(id)) continue;
        if (steps === 12) e.seats[0].bot = true;
        const seat = e.seats.find((x) => x.id === id);
        const a = chooseAction(e, id, seat.diff || 'mittel', {});
        const r = e.act(id, a);
        assert.ok(r.ok, `Seed ${s}: ${r.error} ${JSON.stringify(a)} in ${e.phase}`);
      }
    }
  }
});

// ------------------------------------------------------------ Jede Einstellung wirkt

test('Jede Einstellung hat eine Wirkung im Spiel', () => {
  const eff = {};
  // players
  assert.equal(imposter.players({ players: 8 }).max, 8);
  eff.players = true;
  // imposters, imposterKnowEachOther, imposterKnowsCategory, imposterGuess, revealRole: oben ausführlich
  const base = setup({ imposters: 2, imposterKnowEachOther: true }, 7, 30).e;
  assert.equal(impsOf(base).length, 2);
  // hintMode: spoken -> Text wird abgelehnt
  const sp = setup({ hintMode: 'spoken' }, 3, 2).e; ack(sp);
  assert.equal(sp.act(sp.awaiting()[0], { t: 'hint', text: 'Wolke' }).ok, false);
  const ty = setup({ hintMode: 'typed' }, 3, 2).e; ack(ty);
  assert.equal(ty.act(ty.awaiting()[0], { t: 'hint' }).ok, false);
  // hintRounds
  const hr = setup({ hintRounds: 2 }, 3, 2).e; ack(hr); hintAll(hr);
  assert.equal(hr.hints.length, 6);
  // hintTime, discussTime, voteTime
  const t = setup({ hintTime: 15, discussTime: 15, voteTime: 15 }, 3, 2);
  ack(t.e);
  assert.equal(t.e.view('p1').timer.total, 15000);
  hintAll(t.e);
  assert.equal(t.e.view('p1').timer.total, 15000);
  discussAll(t.e);
  assert.equal(t.e.view('p1').timer.total, 15000);
  // allowSkip, tieRule, cycles: oben
  // category / wordLevel / customWords
  assert.equal(setup({ category: 'custom', customWords: 'Aaa, Bbb, Ccc' }).e.secret.category.name, 'Eigene Wörter');
  assert.equal(imposter.createEngine(imposter.sanitize({ category: 'musik' }), seatsOf(5), seeded(1)).secret.category.id, 'musik');
});

test('Der Host kann alles ändern, solange die Lobby offen ist (Schema passt zur Session)', () => {
  const cfg = imposter.defaults();
  for (const f of imposter.schema) {
    assert.ok(f.key in cfg, f.key);
    assert.ok(f.label && f.type && f.group, f.key);
    if (f.type === 'select') assert.ok(f.options.some((o) => o.value === f.default), f.key + ': Standard fehlt in der Auswahl');
  }
  // jede Auswahl-Option ist gültig
  for (const f of imposter.schema.filter((x) => x.type === 'select')) {
    for (const o of f.options) {
      const c = imposter.sanitize({ ...cfg, [f.key]: o.value, customWords: 'Aaa, Bbb, Ccc' });
      assert.equal(c[f.key], o.value, f.key + '=' + o.value);
    }
  }
});

// ------------------------------------------------------------ Bot-Übernahme in jeder Phase

/** Alle Sitze werden zu Bots und spielen die Partie zu Ende; jeder Bot-Zug muss angenommen werden. */
function finishWithBots(e, clock, label) {
  e.seats.forEach((x) => { x.bot = true; x.diff = 'mittel'; });
  let steps = 0;
  while (!e.result()) {
    assert.ok(++steps < 3000, label + ': endet nicht (Phase ' + e.phase + ')');
    const aw = e.awaiting();
    if (!aw.length) { clock.now += 60000; assert.equal(e.tick(clock.now), true, label); continue; }
    for (const id of aw) {
      if (e.result() || !e.awaiting().includes(id)) continue;
      const a = chooseAction(e, id, 'mittel', {});
      assert.ok(a, label + ': keine Bot-Aktion in ' + e.phase);
      const r = e.act(id, a);
      assert.ok(r.ok, `${label}: ${r.error} ${JSON.stringify(a)} (${e.phase})`);
    }
  }
}

test('Bot-Übernahme mitten in jeder Phase: der Bot spielt mit dem bestehenden Stand weiter', () => {
  const TIE = { p1: 'p2', p2: 'skip', p3: 'p1', p4: 'p1', p5: 'p2' };
  const cases = [
    { name: 'Rollen bestätigen', cfg: {}, stop: (e) => e.phase === 'reveal' && e.acked.filter(Boolean).length === 2 },
    { name: 'Hinweise', cfg: { hintRounds: 2 }, stop: (e) => e.phase === 'hints' && e.hints.length === 3 },
    { name: 'Diskussion', cfg: { discussTime: 30 }, stop: (e) => e.phase === 'discuss' && e.ready.filter(Boolean).length === 2 },
    { name: 'Abstimmung', cfg: {}, stop: (e) => e.phase === 'vote' && e.votes.filter((v) => v !== null).length === 2 },
    { name: 'Auswertung', cfg: {}, stop: (e) => e.phase === 'voteResult' },
    { name: 'Stichwahl', cfg: { tieRule: 'revote' }, vote: 'tie', stop: (e) => e.phase === 'vote' && !!e.runoff && e.votes.filter((v) => v !== null).length === 1 },
    { name: 'Wort-Tipp', cfg: { imposterGuess: true }, vote: 'imposter', stop: (e) => e.phase === 'guess' },
  ];
  for (const c of cases) {
    const { e, clock } = setup(c.cfg, 5, 3);
    const imp = impsOf(e)[0];
    let stopped = false;
    let steps = 0;
    const human = (id) => {
      switch (e.phase) {
        case 'reveal': return { t: 'ack' };
        case 'hints': return hintOf(e);
        case 'discuss': return { t: 'ready' };
        case 'vote': {
          if (c.vote === 'imposter') return { t: 'vote', target: id === imp ? crewOf(e)[0] : imp };
          if (c.vote === 'tie' && !e.runoff) return { t: 'vote', target: TIE[id] };
          return { t: 'vote', target: e.runoff ? e.runoff.map((i) => e.idOf(i)).find((x) => x !== id) : 'skip' };
        }
        case 'guess': return { t: 'guess', text: 'Falsch' };
        default: return null;
      }
    };
    while (!stopped) {
      assert.ok(++steps < 500, c.name + ': Ziel nicht erreicht');
      if (c.stop(e)) { stopped = true; break; }
      const aw = e.awaiting();
      if (!aw.length) { clock.now += 20000; e.tick(clock.now); continue; }
      const id = aw[0];
      const r = e.act(id, human(id));
      assert.ok(r.ok, c.name + ': ' + r.error);
    }
    assert.equal(e.result(), null, c.name + ': Ziel liegt vor dem Ende');
    finishWithBots(e, clock, c.name);
    assert.ok(e.result().winners.length > 0);
  }
});

// ------------------------------------------------------------ Echte HostSession (Spielleiter, Bots, Netz-Weitergabe)

class FakeNet extends Emitter {
  constructor() { super(); this.sent = []; this.session = null; }
  send(m) { this.sent.push(m); }
  setSession(x) { this.session = x; }
  clearSession() { this.session = null; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function humanMove(e, id) {
  const wants = e.awaiting().includes(id);
  switch (e.phase) {
    case 'reveal': return wants ? { t: 'ack' } : null;
    case 'hints': return wants ? hintOf(e) : null;
    case 'discuss': return wants ? { t: 'ready' } : null;
    case 'vote': {
      if (!wants) return null;
      const pool = e.runoff ? e.runoff.map((i) => e.idOf(i)) : e.seats.filter((x, i) => !e.out[i]).map((x) => x.id);
      return { t: 'vote', target: pool.find((x) => x !== id) };
    }
    case 'voteResult': return !e.out[e.seatIndex(id)] && !e.resultReady[e.seatIndex(id)] ? { t: 'ready' } : null;
    case 'guess': return wants ? { t: 'guess', text: 'Falsch' } : null;
    default: return null;
  }
}

async function hostGame(t, { humans = 2, mid = null } = {}) {
  const net = new FakeNet();
  const host = new HostSession(net, 'Anna');
  t.after(() => host.dispose());
  const toasts = [];
  host.on('toast', (m) => toasts.push(m));
  net.emit('created', { code: 'ABCD', id: 'h1', token: 'x', name: 'Anna' });
  host.setGame('imposter');
  for (const [k, v] of Object.entries({ players: 5, customWords: MARK.customWords, category: 'custom', discussTime: 30, imposterGuess: true, tieRule: 'revote' })) host.setConfig(k, v);
  host.setHub('botDelay', 0);
  const ids = ['h1'];
  for (let i = 2; i <= humans; i++) { net.emit('peer_join', { id: 'h' + i, name: 'Mensch' + i }); ids.push('h' + i); }
  while (host.seated().length < 5) host.addBot('mittel');
  host.start();
  assert.equal(host.phase, 'playing');
  net.emit('peer_join', { id: 'spec', name: 'Zuschauer' });
  const t0 = Date.now();
  let did = false;
  while (!host.engine.result()) {
    assert.ok(Date.now() - t0 < 15000, 'Partie hängt in Phase ' + host.engine.phase);
    const e = host.engine;
    if (mid && !did && mid(e, host)) did = true;
    for (const id of ids) {
      const seat = e.seats.find((x) => x.id === id);
      if (!seat || seat.bot) continue;
      const a = humanMove(e, id);
      if (!a) continue;
      if (id === host.me) host.act(a); else host.onMsg({ from: id, data: { k: 'act', a } });
    }
    await sleep(2);
  }
  await sleep(10);
  return { host, net, toasts, ids };
}

test('Echte HostSession: Menschen und Bots spielen Partien zu Ende, ohne Fehler und ohne Leck im Netz', async (t) => {
  for (let g = 0; g < 6; g++) {
    const { host, net, toasts } = await hostGame(t, { humans: 2 });
    const e = host.engine;
    assert.deepEqual(toasts, [], 'kein "Bot hat sich verrechnet", keine abgelehnten Züge');
    const res = e.result();
    for (const w of res.winners) assert.equal(host.scores[w], 1, 'Sieg wird gezählt');
    assert.equal(host.view.outcome.team, res.team);
    assert.equal(net.sent.filter((m) => m.t === 'relay' && m.data?.k === 'err').length, 0);
    // Was über das Netz zum Zuschauer ging: bis zum Ende weder Wort noch Rollen
    const word = e.secret.word;
    const states = net.sent.filter((m) => m.t === 'relay' && m.to === 'spec' && m.data?.k === 'state').map((m) => m.data.view);
    assert.ok(states.length > 5);
    for (const v of states) {
      const j = JSON.stringify(v);
      assert.equal(v.you, -1);
      if (v.phase !== 'over') {
        assert.ok(!j.includes(word), 'Wort an den Zuschauer in Phase ' + v.phase);
        assert.ok(!j.includes('"role":"imposter"') || e.cfg.revealRole);
        assert.ok(!j.includes('"role":"crew"') || e.cfg.revealRole);
      }
    }
    assert.equal(states.at(-1).phase, 'over');
    // der zweite Mensch bekommt, wenn er Imposter ist, nie das Wort vor dem Ende
    const h2 = e.seatIndex('h2');
    if (e.roles[h2] === 'imposter') {
      for (const m of net.sent.filter((x) => x.t === 'relay' && x.to === 'h2' && x.data?.k === 'state')) {
        if (m.data.view.phase !== 'over') assert.ok(!JSON.stringify(m.data.view).includes(word));
      }
    }
  }
});

test('Echte HostSession: Mensch wird mitten im Spiel durch einen Bot ersetzt', async (t) => {
  let replaced = false;
  const { host, toasts, net } = await hostGame(t, {
    humans: 2,
    mid: (e, h) => {
      if (replaced || e.phase !== 'hints' || e.hints.length < 2) return false;
      replaced = true;
      h.replaceWithBot('h2');
      return true;
    },
  });
  assert.equal(replaced, true);
  assert.deepEqual(toasts, []);
  const seat = host.seats.find((s) => s.id === 'h2');
  assert.equal(seat.bot, true);
  assert.ok(host.engine.result());
  // ersetzte Spieler dürfen nicht mehr ziehen
  const before = JSON.stringify(host.engine.view('h1'));
  host.onMsg({ from: 'h2', data: { k: 'act', a: { t: 'ack' } } });
  assert.equal(JSON.stringify(host.engine.view('h1')), before);
  assert.equal(net.sent.filter((m) => m.t === 'relay' && m.data?.k === 'err').length, 0);
});

test('Echte HostSession: Nochmal startet eine neue Partie mit neuer Kennung', async (t) => {
  const { host } = await hostGame(t, { humans: 1 });
  const first = host.engine.roundId;
  host.rematch();
  assert.notEqual(host.engine.roundId, first);
  assert.equal(host.engine.phase, 'reveal');
  assert.equal(host.view.roundId, host.engine.roundId);
  assert.equal(host.view.phase, 'reveal');
});
