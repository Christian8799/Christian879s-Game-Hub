import test from 'node:test';
import assert from 'node:assert/strict';
import halbmond from '../app/src/main/assets/www/js/games/halbmond/index.js';
import { HalbmondEngine } from '../app/src/main/assets/www/js/games/halbmond/engine.js';
import { chooseAction } from '../app/src/main/assets/www/js/games/halbmond/bot.js';
import { SCHEMA } from '../app/src/main/assets/www/js/games/halbmond/config.js';
import { PHASE_NAMES, opposite, successor } from '../app/src/main/assets/www/js/games/halbmond/phases.js';
import {
  makeTopology, evaluatePlay, applyPlay, bestCycle, isStartClean, addNeutrals, playableSlots, endBonus, cloneCards,
} from '../app/src/main/assets/www/js/games/halbmond/rules.js';
import { BOARDS, getBoard, boardsOfMonth, buildBoard } from '../app/src/main/assets/www/js/games/halbmond/maps.js';
import { MONTHS, WILDCARDS, getWildcard } from '../app/src/main/assets/www/js/games/halbmond/months.js';
import { EFFECT_IDS, describeEffect } from '../app/src/main/assets/www/js/games/halbmond/effects.js';

// ------------------------------------------------------------------ Hilfen

const seeded = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const humans = () => [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }];
const PRM = { pairPhase: 1, pairFull: 2, cycleMin: 3 };
const card = (phase, owner = 1, shield = false) => ({ phase, owner, shield });
const line = (n) => makeTopology(n, Array.from({ length: n - 1 }, (_, i) => [i, i + 1]));
const cardsOf = (n, spec) => {
  const c = Array(n).fill(null);
  for (const [s, [phase, owner, shield]] of Object.entries(spec)) c[Number(s)] = card(phase, owner, shield);
  return c;
};

/** Engine mit zwei Menschen; Spieler a beginnt (first: 'lobby'). */
function make(cfg = {}, opts = {}) {
  const clock = { now: 0 };
  const e = new HalbmondEngine({ boards: 1, month: 1, wildcards: 'off', first: 'lobby', neutral: 'none', ...cfg }, opts.seats || humans(), opts.rng || seeded(7), () => clock.now);
  e.clock$ = clock;
  return e;
}

/** Ersetzt das Brett durch eine gerade Kette mit n Feldern und setzt Karten und Hände (white-box). */
function setLine(e, n, spec = {}, hands = [[0, 0, 0], [0, 0, 0]]) {
  const b = e.b;
  b.topo = line(n);
  b.cards = cardsOf(n, spec);
  b.locks = [];
  b.hands = hands.map((h) => h.slice());
  b.pts = [0, 0];
  return e;
}
const play = (e, id, cardIdx, slot, extra = {}) => e.act(id, { t: 'play', card: cardIdx, slot, ...extra });
const WILD = {
  pairBonus: 'jan-quadrantiden', stealPoints: 'jan-wolfsmond', stealCard: 'jan-perihel', clearNeutral: 'jan-steinbock',
  doubleTurn: 'feb-sirius', wildPhase: 'feb-wassermann', shield: 'feb-orion', lockSlots: 'feb-schneemond',
  swapHands: 'mar-tagundnachtgleiche', peek: 'mar-fische', redraw: 'mar-wurmmond', shiftPhase: 'mar-ostermond',
  claimNeutral: 'apr-lyriden', swapCards: 'apr-widder', cycleBonus: 'apr-arktur',
};
const monthOf = (effect) => WILDCARDS[WILD[effect]].month;
const wild = (e, id, wcId, args) => e.act(id, { t: 'wildcard', id: wcId, ...(args ? { args } : {}) });

// ------------------------------------------------------------------ Regelkern

test('Phasen: acht Namen, Gegenphase und Nachfolger im Kreis', () => {
  assert.equal(PHASE_NAMES.length, 8);
  assert.equal(new Set(PHASE_NAMES).size, 8);
  for (let p = 0; p < 8; p++) {
    assert.equal(opposite(opposite(p)), p);
    assert.equal(opposite(p), (p + 4) % 8);
  }
  assert.equal(successor(7), 0);
  assert.equal(opposite(0), 4);
});

test('Phasenpaar: ein Punkt je benachbarter Karte gleicher Phase', () => {
  const topo = makeTopology(3, [[0, 1], [1, 2]]);
  const ev = evaluatePlay(topo, cardsOf(3, { 0: [2, 1], 2: [2, 0] }), 1, 2, 0, PRM);
  assert.deepEqual(ev.pairSlots, [0, 2]);
  assert.equal(ev.pairPts, 2);
  assert.equal(ev.total, 2);
  assert.equal(ev.cycle, null);
  assert.deepEqual(ev.takeover, [], 'Paare ändern keinen Besitz');
});

test('Vollmondpaar: zwei Punkte je benachbarter Gegenphase, nur Nachbarn zählen', () => {
  const topo = line(4);
  const cards = cardsOf(4, { 0: [4, 1], 2: [4, 1], 3: [4, 1] });
  const ev = evaluatePlay(topo, cards, 1, 0, 0, PRM);
  assert.deepEqual(ev.fullSlots, [0, 2]);
  assert.equal(ev.fullPts, 4);
  assert.equal(evaluatePlay(topo, cards, 1, 4, 0, PRM).total, 2, 'Phase 4 neben Phase 4 ist ein Phasenpaar (+1 je Nachbar)');
});

test('Zyklus der Länge 3 vorwärts, rückwärts und in der Mitte', () => {
  const topo = line(5);
  // Ende vorn: Karten 3,4 liegen, neue 5 → Zyklus 3,4,5
  let ev = evaluatePlay(topo, cardsOf(5, { 0: [3, 1], 1: [4, 1] }), 2, 5, 0, PRM);
  assert.deepEqual(ev.cycle.slots, [0, 1, 2]);
  assert.equal(ev.cyclePts, 3);
  // rückwärts gelesen: Karten 5,4 liegen, neue 3 am Ende
  ev = evaluatePlay(topo, cardsOf(5, { 0: [5, 1], 1: [4, 1] }), 2, 3, 0, PRM);
  assert.deepEqual(ev.cycle.slots, [2, 1, 0], 'aufsteigende Phasen lesen sich hier von Feld 2 nach Feld 0');
  // Lücke in der Mitte
  ev = evaluatePlay(topo, cardsOf(5, { 0: [3, 1], 2: [5, 1] }), 1, 4, 0, PRM);
  assert.deepEqual(ev.cycle.slots, [0, 1, 2]);
  // Zwei Karten allein sind noch kein Zyklus
  assert.equal(evaluatePlay(topo, cardsOf(5, { 0: [3, 1] }), 1, 4, 0, PRM).cycle, null);
});

test('Zyklus läuft im Kreis: Phase 7 geht in Phase 0 über', () => {
  const topo = line(5);
  const ev = evaluatePlay(topo, cardsOf(5, { 0: [6, 1], 1: [7, 1], 3: [1, 1] }), 2, 0, 0, PRM);
  assert.deepEqual(ev.cycle.slots, [0, 1, 2, 3], '6, 7, 0, 1');
  assert.equal(ev.cyclePts, 4);
});

test('Ein Zyklus darf länger als acht Karten sein, aber kein Feld doppelt benutzen', () => {
  const topo = line(11);
  const spec = {};
  for (let i = 0; i < 10; i++) spec[i] = [i % 8, 1];
  const ev = evaluatePlay(topo, cardsOf(11, spec), 10, 2, 0, PRM);
  assert.equal(ev.cycle.len, 11, 'Phasen 0..7,0,1 und die neue 2');
  assert.equal(new Set(ev.cycle.slots).size, 11);
  // Ring aus 8 Feldern: höchstens 8 Felder, obwohl die Phasen endlos weiterlaufen würden
  const ring = makeTopology(8, Array.from({ length: 8 }, (_, i) => [i, (i + 1) % 8]));
  const rc = Array(8).fill(null);
  for (let i = 1; i < 8; i++) rc[i] = card(i, 1);
  const r = evaluatePlay(ring, rc, 0, 0, 0, PRM);
  assert.equal(r.cycle.len, 8);
  assert.equal(new Set(r.cycle.slots).size, 8);
});

test('Diebstahl: ein Zyklus des Gegners wird verlängert und gehört danach dem Legenden', () => {
  const topo = line(5);
  const cards = cardsOf(5, { 1: [3, 1], 2: [4, 1], 3: [5, 1] });
  const ev = evaluatePlay(topo, cards, 4, 6, 0, PRM);
  assert.equal(ev.cycle.len, 4);
  assert.deepEqual(ev.takeover, [1, 2, 3]);
  assert.equal(ev.total, 4);
  applyPlay(cards, ev, 0);
  assert.deepEqual(cards.map((c) => c && c.owner), [undefined, 0, 0, 0, 0].map((x) => (x === undefined ? null : x)));
  assert.equal(endBonus(cards, 0), 4);
  assert.equal(endBonus(cards, 1), 0);
});

test('Zyklus nimmt auch neutrale Karten mit; eigene Karten bleiben unberührt', () => {
  const topo = line(4);
  const cards = cardsOf(4, { 0: [1, -1], 1: [2, 0] });
  const ev = evaluatePlay(topo, cards, 2, 3, 0, PRM);
  assert.deepEqual(ev.takeover, [0], 'nur die neutrale Karte wechselt; Feld 1 gehört schon dem Legenden');
  assert.equal(ev.cyclePts, 3);
});

test('Geschützte Karten wechseln nicht den Besitzer, der Zyklus zählt trotzdem voll', () => {
  const topo = line(4);
  const cards = cardsOf(4, { 0: [1, 1, true], 1: [2, 1] });
  const ev = evaluatePlay(topo, cards, 2, 3, 0, PRM);
  assert.equal(ev.cycle.len, 3);
  assert.equal(ev.cyclePts, 3);
  assert.deepEqual(ev.takeover, [1]);
});

test('Mehrere Zyklen: der längste zählt, bei Gleichstand die lexikographisch kleinste Feldliste', () => {
  // Stern: Mitte 0 (neue Karte, Phase 3) mit Armen 1-4 (Phase 4,5) und 2-5 (Phase 4,5) und 3-6-7 (4,5,6)
  const topo = makeTopology(8, [[0, 1], [1, 4], [0, 2], [2, 5], [0, 3], [3, 6], [6, 7]]);
  const tie = cardsOf(8, { 1: [4, 1], 4: [5, 1], 2: [4, 1], 5: [5, 1] });
  const a = bestCycle(topo, tie, 0, 3, 3);
  assert.deepEqual(a.slots, [0, 1, 4], 'zwei gleich lange Arme: kleinste Liste gewinnt');
  const longer = cardsOf(8, { 1: [4, 1], 4: [5, 1], 2: [4, 1], 5: [5, 1], 3: [4, 1], 6: [5, 1], 7: [6, 1] });
  const b = bestCycle(topo, longer, 0, 3, 3);
  assert.deepEqual(b.slots, [0, 3, 6, 7], 'der längere Arm gewinnt trotz größerer Feldnummern');
  // Zyklus durch beide Seiten der neuen Karte
  const both = cardsOf(8, { 1: [2, 1], 4: [1, 1], 2: [4, 1], 5: [5, 1] });
  assert.deepEqual(bestCycle(topo, both, 0, 3, 3).slots, [4, 1, 0, 2, 5]);
  // dieselbe Eingabe liefert immer dasselbe Ergebnis
  assert.deepEqual(bestCycle(topo, tie, 0, 3, 3), a);
});

test('Kürzester Zyklus ist einstellbar', () => {
  const topo = line(4);
  const cards = cardsOf(4, { 0: [1, 1], 1: [2, 1] });
  assert.equal(evaluatePlay(topo, cards, 2, 3, 0, { ...PRM, cycleMin: 3 }).cyclePts, 3);
  assert.equal(evaluatePlay(topo, cards, 2, 3, 0, { ...PRM, cycleMin: 4 }).cycle, null);
});

test('Kombinierte Punkte: Paar, Vollmondpaar und Zyklus addieren sich; Boni wirken', () => {
  // Feld 1 liegt neben Phase 5 (Zyklus mit 4,5), neben Phase 0 (Vollmondpaar) und neben Phase 4 (Phasenpaar)
  const topo = makeTopology(5, [[1, 0], [1, 2], [1, 3], [2, 4]]);
  const cards = cardsOf(5, { 0: [0, 1], 2: [5, 1], 3: [4, 1], 4: [6, 1] });
  const ev = evaluatePlay(topo, cards, 1, 4, 0, PRM);
  assert.equal(ev.pairPts, 1);
  assert.equal(ev.fullPts, 2);
  assert.equal(ev.cyclePts, 3, 'Zyklus 4,5,6; die Karte gleicher Phase auf Feld 3 gehört nicht zur Kette');
  assert.equal(ev.total, 6);
  const bonus = evaluatePlay(topo, cards, 1, 4, 0, { ...PRM, pairBonus: 1, cycleBonus: 3 });
  assert.equal(bonus.total, 6 + 2 + 3, 'je Paar +1 (ein Phasenpaar, ein Vollmondpaar) und Zyklus +3');
});

test('Sperren: gesperrte Felder fallen weg, sind alle gesperrt, gelten die Sperren nicht', () => {
  const cards = cardsOf(4, { 0: [0, 1] });
  const locks = [{ slot: 1, by: 1, left: 2 }, { slot: 2, by: 0, left: 2 }];
  assert.deepEqual(playableSlots(cards, locks, 0), [2, 3], 'Feld 1 sperrt der Gegner; meine eigene Sperre auf Feld 2 gilt nicht für mich');
  assert.deepEqual(playableSlots(cards, locks, 1), [1, 3]);
  const all = [1, 2, 3].map((slot) => ({ slot, by: 1, left: 1 }));
  assert.deepEqual(playableSlots(cards, all, 0), [1, 2, 3]);
});

test('Startstellung: Paare, Vollmondpaare und Dreierketten unter neutralen Karten werden erkannt', () => {
  const topo = line(5);
  assert.equal(isStartClean(topo, cardsOf(5, { 0: [2, -1], 2: [2, -1] })), true, 'gleiche Phase, aber nicht benachbart');
  assert.equal(isStartClean(topo, cardsOf(5, { 0: [2, -1], 1: [2, -1] })), false);
  assert.equal(isStartClean(topo, cardsOf(5, { 0: [2, -1], 1: [6, -1] })), false);
  assert.equal(isStartClean(topo, cardsOf(5, { 0: [2, -1], 1: [3, -1] })), true, 'eine Zweierkette ist noch kein Zyklus');
  assert.equal(isStartClean(topo, cardsOf(5, { 0: [2, -1], 1: [3, -1], 2: [4, -1] })), false);
});

test('Zufällige neutrale Karten: höchstens das Ziel, Startstellung bleibt punktefrei', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const b = getBoard(1 + (seed % 12), 9);
    const topo = makeTopology(b.slots.length, b.links);
    const cards = Array(b.slots.length).fill(null);
    addNeutrals(topo, cards, Math.floor(b.slots.length / 3), seeded(seed));
    const n = cards.filter(Boolean).length;
    assert.ok(n >= 1 && n <= Math.floor(b.slots.length / 3));
    assert.ok(isStartClean(topo, cards));
    assert.ok(cards.every((c) => !c || c.owner === -1));
  }
});

// ------------------------------------------------------------------ Daten

test('Daten: 12 Monate mit je 9 Brettern und 4 Wildcards', () => {
  assert.equal(MONTHS.length, 12);
  assert.equal(BOARDS.length, 108);
  for (const m of MONTHS) {
    assert.equal(m.wildcards.length, 4, m.name);
    assert.equal(boardsOfMonth(m.id).length, 9, m.name);
    assert.ok(m.fullMoon && m.name);
    assert.ok(m.facts.length >= 2 && m.facts.every((f) => f.length > 20));
    for (const k of ['sky', 'sky2', 'accent', 'glow']) assert.match(m.palette[k], /^#[0-9a-f]{6}$/i, m.name + ' ' + k);
  }
});

test('Daten: alle 108 Bretter sind gültig', () => {
  const ids = new Set();
  const names = new Set();
  for (const m of MONTHS) {
    const boards = boardsOfMonth(m.id);
    boards.forEach((b, i) => {
      const tag = b.id + ' ' + b.name;
      assert.equal(b.month, m.id);
      assert.equal(b.index, i + 1);
      assert.ok(!ids.has(b.id) && !names.has(b.name), 'eindeutig: ' + tag);
      ids.add(b.id);
      names.add(b.name);
      const n = b.slots.length;
      assert.ok(n >= 5 && n <= 30, tag + ': Feldzahl ' + n);
      // Verbindungen: gültig, ohne Selbstverbindung und Doppelte
      const seen = new Set();
      for (const [x, y] of b.links) {
        assert.ok(x >= 0 && y >= 0 && x < n && y < n && x !== y, tag + ': Verbindung');
        const key = Math.min(x, y) + '-' + Math.max(x, y);
        assert.ok(!seen.has(key), tag + ': doppelte Verbindung ' + key);
        seen.add(key);
      }
      // zusammenhängend
      const topo = makeTopology(n, b.links);
      const reach = new Set([0]);
      const stack = [0];
      while (stack.length) for (const nb of topo.adj[stack.pop()]) if (!reach.has(nb)) { reach.add(nb); stack.push(nb); }
      assert.equal(reach.size, n, tag + ': nicht zusammenhängend');
      // neutrale Karten: höchstens ein Drittel, Startstellung ohne Punkte
      assert.ok(b.neutral.length <= Math.floor(n / 3), tag + ': zu viele neutrale Karten');
      const cards = Array(n).fill(null);
      for (const nu of b.neutral) {
        assert.ok(nu.phase >= 0 && nu.phase <= 7 && !cards[nu.slot], tag);
        cards[nu.slot] = card(nu.phase, -1);
      }
      assert.ok(isStartClean(topo, cards), tag + ': Startstellung enthält Punkte');
      // Brettgröße und Schwierigkeit
      if (i > 0) assert.ok(n >= boards[i - 1].slots.length, tag + ': Größe nimmt ab');
      if (i === 0) assert.ok(n >= 6 && n <= 8 && b.neutral.length === 0, tag + ': Brett 1');
      if (i === 8) assert.ok(n >= 22 && n <= 26 && b.neutral.length >= 3, tag + ': Brett 9');
    });
  }
  assert.equal(ids.size, 108);
  assert.equal(getBoard(3, 4), BOARDS[2 * 9 + 3]);
});

test('Brettzeichnung: Verbindungsregeln orthogonal, diagonal und hex', () => {
  const orth = buildBoard({ n: 'T', r: 'orthogonal', a: ['##', '#3'] }, 1, 1);
  assert.equal(orth.slots.length, 4);
  assert.equal(orth.links.length, 4);
  assert.deepEqual(orth.neutral, [{ slot: 3, phase: 3 }]);
  const diag = buildBoard({ n: 'T', r: 'diagonal', a: ['##', '##'] }, 1, 1);
  assert.equal(diag.links.length, 6, 'vier Seiten und zwei Diagonalen');
  // Hex: Zeile 1 ist um ein halbes Feld nach rechts versetzt; jedes Feld hat bis zu sechs Nachbarn
  const hex = buildBoard({ n: 'T', r: 'hex', a: ['# # #', ' # # #', '# # #'] }, 1, 1);
  assert.equal(hex.slots.length, 9);
  const topo = makeTopology(9, hex.links);
  assert.equal(topo.adj[4].length, 6, 'mittleres Feld');
  assert.deepEqual(hex.slots[3], { x: 0.5, y: 0.866 });
  assert.throws(() => buildBoard({ n: 'T', r: 'hex', a: ['# #', '  #'] }, 1, 1), /ausgerichtet/);
  assert.throws(() => buildBoard({ n: 'T', r: 'orthogonal', a: ['#x'] }, 1, 1), /Ungültiges Zeichen/);
  assert.throws(() => buildBoard({ n: 'T', r: 'kreis', a: ['#'] }, 1, 1), /Verbindungsregel/);
});

test('Wildcards: 48 Stück mit gültigem Effekt, Parametern und Texten; alle 15 Effekte kommen vor', () => {
  const ids = Object.keys(WILDCARDS);
  assert.equal(ids.length, 48);
  assert.equal(EFFECT_IDS.length, 15);
  const used = new Set();
  for (const m of MONTHS) {
    const effects = new Set(m.wildcards.map((w) => w.effect));
    assert.equal(effects.size, 4, m.name + ': vier verschiedene Effekte');
    for (const w of m.wildcards) {
      assert.ok(EFFECT_IDS.includes(w.effect), w.id);
      assert.match(w.id, /^[a-z0-9-]+$/);
      assert.ok(w.name && w.popup && w.text.length > 20, w.id);
      assert.equal(getWildcard(w.id).month, m.id);
      const d = describeEffect(w.effect, w.params);
      assert.ok(typeof d === 'string' && d.length > 10 && !/undefined|NaN/.test(d), w.id + ': ' + d);
      for (const k of ['n', 'k', 't']) if (k in w.params) assert.ok(Number.isInteger(w.params[k]) && w.params[k] >= 1 && w.params[k] <= 4, w.id);
      used.add(w.effect);
    }
  }
  assert.deepEqual([...used].sort(), [...EFFECT_IDS].sort());
  assert.equal(getWildcard('gibt-es-nicht'), null);
  assert.equal(getWildcard('toString'), null, 'Prototyp-Namen sind keine Wildcards');
  assert.equal(Object.keys(WILD).length, 15);
  for (const [effect, id] of Object.entries(WILD)) assert.equal(WILDCARDS[id].effect, effect);
});

// ------------------------------------------------------------------ Konfiguration

test('Konfiguration: Standardwerte, Gruppen, Bereinigung von Unsinn (idempotent, wirft nie)', () => {
  const d = halbmond.defaults();
  assert.deepEqual(halbmond.sanitize(d), d);
  assert.equal(d.matchWin, 'points');
  assert.equal(d.preview, true);
  assert.deepEqual(halbmond.players(d), { min: 2, max: 2 });
  // Gruppen stehen direkt hintereinander
  const order = SCHEMA.map((f) => f.group);
  for (const g of new Set(order)) {
    const first = order.indexOf(g);
    const last = order.lastIndexOf(g);
    assert.ok(order.slice(first, last + 1).every((x) => x === g), 'Gruppe ' + g);
  }
  const junk = [
    null, undefined, 5, 'x', [], [1, 2], {},
    { month: 99, boards: 1e9, boardOrder: {}, neutral: 5, hand: -3, pairPhase: 'viel', pairFull: NaN, cycleMin: Infinity, endBonus: 'ja', matchWin: [], wildcards: null, first: 7, timer: '12', preview: 0 },
    { month: '5', boards: '3', hand: 2.6, timer: 1e9, unbekannt: 1 },
    { month: 13, boards: 0, hand: 99, pairPhase: -1, cycleMin: 2, timer: -5 },
  ];
  for (const j of junk) {
    const c = halbmond.sanitize(j);
    assert.deepEqual(halbmond.sanitize(c), c, 'idempotent');
    assert.ok(c.boards >= 1 && c.boards <= 9 && c.hand >= 2 && c.hand <= 5 && c.cycleMin >= 3 && c.cycleMin <= 5);
    assert.ok(c.pairPhase >= 0 && c.pairPhase <= 3 && c.pairFull >= 0 && c.pairFull <= 4 && c.timer >= 0 && c.timer <= 120);
    assert.ok(['random', 'mixed'].includes(c.month) || (c.month >= 1 && c.month <= 12));
    assert.equal(typeof c.endBonus, 'boolean');
    assert.equal(typeof c.preview, 'boolean');
    assert.ok(!('unbekannt' in c));
    assert.doesNotThrow(() => new HalbmondEngine(c, humans(), seeded(1), () => 0));
  }
});

// ------------------------------------------------------------------ Engine: Ablauf und Punkte

test('Spielzug: Reihenfolge, Hand wird aufgefüllt, Punkte und Brettende mit Endbonus', () => {
  const e = make({ hand: 3 });
  setLine(e, 3);
  e.b.deck = Array(40).fill(0);
  assert.deepEqual(e.awaiting(), ['a']);
  assert.equal(play(e, 'b', 0, 0).ok, false, 'falscher Spieler');
  assert.ok(play(e, 'a', 0, 0).ok);
  assert.deepEqual(e.awaiting(), ['b']);
  assert.equal(e.b.hands[0].length, 3, 'Hand wird aufgefüllt');
  assert.deepEqual(e.b.pts, [0, 0]);
  assert.ok(play(e, 'b', 0, 1).ok);
  assert.deepEqual(e.b.pts, [0, 1], 'Phasenpaar für Ben');
  assert.equal(e.view('a').last.points.total, 1);
  assert.equal(e.result(), null);
  assert.ok(play(e, 'a', 0, 2).ok);
  // Brett voll: Endbonus a 2 Karten, b 1 Karte
  assert.deepEqual(e.b.bonus, [2, 1]);
  assert.deepEqual(e.b.pts, [1 + 2, 1 + 1]);
  assert.equal(e.phase, 'over');
  const res = e.result();
  assert.deepEqual(res.winners, ['a']);
  assert.match(res.reason, /Anna gewinnt das Match mit 3 : 2 Punkten/);
  assert.deepEqual(e.awaiting(), []);
  assert.equal(play(e, 'b', 0, 0).ok, false, 'nach dem Spielende');
});

test('Neutrale Karten zählen beim Endbonus für niemanden; Gleichstand ist unentschieden', () => {
  const e = make();
  setLine(e, 3, { 0: [5, -1] }, [[0, 0, 0], [2, 2, 2]]);
  e.b.deck = Array(40).fill(0);
  play(e, 'a', 0, 1);
  play(e, 'b', 0, 2);
  assert.deepEqual(e.b.pts, [1, 1], 'je ein Punkt Endbonus, die neutrale Karte zählt nicht');
  assert.deepEqual(e.b.bonus, [1, 1]);
  assert.equal(e.result().draw, true);
  assert.deepEqual(e.result().winners, []);
  assert.match(e.result().reason, /Gleichstand/);
});

test('Feindliche und fehlerhafte Aktionen werden abgelehnt, ohne den Zustand zu ändern', () => {
  const e = make({ wildcards: 'off' });
  const before = JSON.stringify([e.view('a'), e.view('b')]);
  const free = e.b.cards.findIndex((c) => !c);
  const bad = [
    ['x', { t: 'play', card: 0, slot: free }, /nicht mit/],
    ['b', { t: 'play', card: 0, slot: free }, /nicht dran/],
    ['a', null, /Unbekannt/],
    ['a', 'play', /Unbekannt/],
    ['a', [], /Unbekannt/],
    ['a', {}, /Unbekannt/],
    ['a', { t: 'zug' }, /Unbekannt/],
    ['a', { t: 'play', card: -1, slot: free }, /Handkarte/],
    ['a', { t: 'play', card: 3, slot: free }, /Handkarte/],
    ['a', { t: 'play', card: 0.5, slot: free }, /Handkarte/],
    ['a', { t: 'play', card: '0', slot: free }, /Handkarte/],
    ['a', { t: 'play', card: null, slot: free }, /Handkarte/],
    ['a', { t: 'play', card: NaN, slot: free }, /Handkarte/],
    ['a', { t: 'play', card: 0, slot: -1 }, /Feld/],
    ['a', { t: 'play', card: 0, slot: 99 }, /Feld/],
    ['a', { t: 'play', card: 0, slot: String(free) }, /Feld/],
    ['a', { t: 'play', card: 0, slot: Infinity }, /Feld/],
    ['a', { t: 'play', card: 0 }, /Feld/],
    ['a', { t: 'play', card: 0, slot: free, phase: 3 }, /Phase nicht wählen/],
    ['a', { t: 'wildcard', id: 'jan-perihel' }, /nicht/],
    ['a', { t: 'wildcard', id: 5 }, /nicht/],
    ['a', { t: 'wildcard' }, /nicht/],
    ['a', { t: 'draft', ids: ['a', 'b'] }, /schon gewählt/],
    ['a', { t: 'next' }, /nichts zu bestätigen/],
  ];
  for (const [id, a, re] of bad) {
    const r = e.act(id, a);
    assert.equal(r.ok, false, JSON.stringify(a));
    assert.match(r.error, re, JSON.stringify(a));
  }
  assert.equal(JSON.stringify([e.view('a'), e.view('b')]), before, 'nichts hat sich verändert');
  // belegtes Feld
  assert.ok(play(e, 'a', 0, free).ok);
  const r = play(e, 'b', 0, free);
  assert.match(r.error, /belegt/);
});

test('Halbmond-Modul: createEngine und botAct hängen am Modul', () => {
  const e = halbmond.createEngine(halbmond.defaults(), humans(), seeded(3), () => 0);
  assert.ok(e instanceof HalbmondEngine);
  const s = [{ id: 'b1', name: 'Bot', bot: true, diff: 'leicht' }, { id: 'p', name: 'P' }];
  const e2 = halbmond.createEngine({ ...halbmond.defaults(), first: 'lobby' }, s, seeded(3), () => 0);
  const a = halbmond.botAct(e2, 'b1', 'leicht', { rng: seeded(4), budgetMs: 5 });
  assert.equal(a.t, 'play');
  assert.ok(e2.act('b1', a).ok);
});

// ------------------------------------------------------------------ Zeitlimits

test('Zugzeit: Ablauf legt eine zufällige Karte, die Uhr kommt von außen', () => {
  const e = make({ timer: 10 });
  assert.deepEqual(e.view('a').timer, { left: 10000, total: 10000 });
  e.clock$.now = 4000;
  assert.equal(e.view('a').timer.left, 6000);
  assert.equal(e.tick(9999), false);
  const free = e.b.cards.filter((c) => !c).length;
  assert.equal(e.tick(10000), true);
  assert.equal(e.b.cards.filter((c) => !c).length, free - 1);
  assert.equal(e.view('b').last.timeout, true);
  assert.deepEqual(e.awaiting(), ['b'], 'Zug wechselt');
  assert.equal(e.b.hands[0].length, 3);
  // ohne Zugzeit läuft nichts ab
  const n = make({ timer: 0 });
  assert.equal(n.view('a').timer, null);
  assert.equal(n.tick(1e12), false);
});

test('Zeitablauf mit offener Wildcard-Kartenwahl: Raub wird zufällig beendet, dann gelegt', () => {
  const e = make({ timer: 10, wildcards: 'month', month: monthOf('stealCard') });
  assert.ok(wild(e, 'a', WILD.stealCard).ok);
  assert.equal(e.turn.pending.id, WILD.stealCard);
  assert.equal(play(e, 'a', 0, 0).ok, false, 'erst die Karte wählen');
  assert.equal(e.tick(10000), true);
  assert.equal(e.turn.pending, null);
  assert.equal(e.b.hands[1].length, 2, 'Gegner hat eine Karte weniger');
  assert.equal(e.b.hands[0].length, 4, 'Spieler hat eine Karte mehr');
  assert.deepEqual(e.awaiting(), ['b']);
});

test('Doppelzug: die Zugzeit läuft nach der ersten Karte neu', () => {
  const e = make({ timer: 10, wildcards: 'month', month: monthOf('doubleTurn') });
  e.clock$.now = 3000;
  assert.ok(wild(e, 'a', WILD.doubleTurn).ok);
  assert.ok(play(e, 'a', 0, e.b.cards.findIndex((c) => !c)).ok);
  assert.deepEqual(e.awaiting(), ['a']);
  assert.equal(e.view('a').timer.left, 10000);
});

test('Brettende: Weiter von allen Menschen, Bots gelten sofort als bereit, sonst nach 15 Sekunden', () => {
  const finish = (e) => {
    while (e.phase === 'play') {
      const id = e.awaiting()[0];
      play(e, id, 0, e.view(id).playable[0]);
    }
  };
  const e = make({ boards: 2 });
  finish(e);
  assert.equal(e.phase, 'boardOver');
  assert.deepEqual(e.awaiting().sort(), ['a', 'b']);
  assert.equal(e.view('a').timer.total, 15000);
  assert.equal(play(e, 'a', 0, 0).ok, false);
  assert.ok(e.act('a', { t: 'next' }).ok);
  assert.deepEqual(e.awaiting(), ['b']);
  assert.equal(e.phase, 'boardOver');
  assert.ok(e.act('b', { t: 'next' }).ok);
  assert.equal(e.phase, 'play');
  assert.equal(e.boardNo, 1);

  const seats = [{ id: 'a', name: 'Anna' }, { id: 'b1', name: 'Bot', bot: true, diff: 'leicht' }];
  const g = make({ boards: 2 }, { seats });
  finish(g);
  assert.deepEqual(g.awaiting(), ['a'], 'der Bot muss nicht bestätigen');
  assert.ok(g.act('a', { t: 'next' }).ok);
  assert.equal(g.phase, 'play');

  const t = make({ boards: 2 });
  finish(t);
  t.clock$.now = 100;
  assert.equal(t.tick(14999), false);
  assert.equal(t.tick(15100), true);
  assert.equal(t.phase, 'play');

  // beide Seiten Bots: nichts zu bestätigen, tick geht weiter
  const bb = make({ boards: 2 }, { seats: [{ id: 'b1', name: 'B1', bot: true }, { id: 'b2', name: 'B2', bot: true }] });
  finish(bb);
  assert.deepEqual(bb.awaiting(), []);
  assert.equal(bb.tick(), true);
  assert.equal(bb.phase, 'play');
});

// ------------------------------------------------------------------ Match und Optionen

/** Spielt automatisch (Bots oder Menschen über die Bot-Logik), bis stop(e) wahr ist oder das Spiel endet. */
function autoplay(e, { stop = () => false, diff = 'leicht', rng = seeded(5), limit = 4000 } = {}) {
  for (let i = 0; i < limit; i++) {
    if (e.result() || stop(e)) return i;
    const ids = e.awaiting();
    if (!ids.length) { e.clock$.now += 20000; e.tick(); continue; }
    const a = chooseAction(e, ids[0], diff, { rng, budgetMs: 5 });
    const r = e.act(ids[0], a);
    assert.ok(r.ok, JSON.stringify(a) + ' → ' + r.error);
  }
  assert.fail('Endlosschleife');
  return limit;
}

test('Match: Bretterzahl, Reihenfolge, wechselnder Anfangsspieler, Monate', () => {
  const e = make({ boards: 3, month: 5, boardOrder: 'descending', first: 'lobby' });
  assert.deepEqual(e.plan.map((p) => p.index), [9, 8, 7]);
  assert.ok(e.plan.every((p) => p.month === 5));
  autoplay(e, { rng: seeded(2) });
  assert.equal(e.history.length, 3);
  // Anfangsspieler jedes Bretts: first lobby → Sitz 0, dann abwechselnd
  let board = -1;
  const f = make({ boards: 3, first: 'lobby' });
  const seen = [];
  for (let i = 0; i < 4000 && !f.result(); i++) {
    if (f.boardNo !== board && f.phase === 'play') { board = f.boardNo; seen.push(f.turn.p); }
    const ids = f.awaiting();
    if (!ids.length) { f.clock$.now += 20000; f.tick(); continue; }
    f.act(ids[0], chooseAction(f, ids[0], 'leicht', { rng: seeded(i + 1), budgetMs: 5 }));
  }
  assert.deepEqual(seen, [0, 1, 0]);
  assert.equal(f.history.length, 3);
  // Reihenfolgen
  assert.deepEqual(make({ boards: 4, boardOrder: 'ascending' }).plan.map((p) => p.index), [1, 2, 3, 4]);
  const r = make({ boards: 5, boardOrder: 'random' }, { rng: seeded(9) }).plan.map((p) => p.index);
  assert.equal(new Set(r).size, 5);
  assert.ok(r.every((x) => x >= 1 && x <= 9));
  // gemischte Monate: alle verschieden
  const mixed = make({ boards: 9, month: 'mixed' }, { rng: seeded(4) }).plan.map((p) => p.month);
  assert.equal(new Set(mixed).size, 9);
  // zufälliger Monat: ein Monat für alle Bretter, über Seeds verschieden
  const months = new Set();
  for (let s = 1; s <= 30; s++) {
    const p = make({ boards: 3, month: 'random' }, { rng: seeded(s) }).plan;
    assert.equal(new Set(p.map((x) => x.month)).size, 1);
    months.add(p[0].month);
  }
  assert.ok(months.size > 3);
});

test('Anfangsspieler: "random" beginnt je nach Zufall mit beiden Sitzen, "lobby" immer mit dem ersten', () => {
  const firsts = new Set();
  for (let s = 1; s <= 20; s++) firsts.add(make({ first: 'random' }, { rng: seeded(s) }).turn.p);
  assert.deepEqual([...firsts].sort(), [0, 1]);
  for (let s = 1; s <= 5; s++) assert.equal(make({ first: 'lobby' }, { rng: seeded(s) }).turn.p, 0);
});

test('Match-Wertung: Punkte oder Bretter, Gleichstand wird durch die andere Wertung entschieden', () => {
  const finish = (cfg, hist) => {
    const e = make(cfg);
    e.history = hist.map((points, i) => ({ id: 'x' + i, name: 'B' + i, month: 1, index: i + 1, points, bonus: [0, 0], winner: points[0] > points[1] ? 0 : points[1] > points[0] ? 1 : -1 }));
    e.finishMatch();
    return e.result();
  };
  // Anna 2 Bretter mit wenig Punkten, Ben 1 Brett mit vielen
  const hist = [[10, 9], [10, 9], [5, 40]];
  const byPoints = finish({ matchWin: 'points' }, hist);
  assert.deepEqual(byPoints.winners, ['b']);
  assert.match(byPoints.reason, /Ben gewinnt das Match mit 58 : 25 Punkten \(Bretter 1 : 2\)/);
  const byBoards = finish({ matchWin: 'boards' }, hist);
  assert.deepEqual(byBoards.winners, ['a']);
  assert.match(byBoards.reason, /Anna gewinnt das Match mit 2 : 1 Brettern \(Punkte 25 : 58\)/);
  // Gleichstand bei den Brettern → die Punkte entscheiden
  const tieBoards = finish({ matchWin: 'boards' }, [[10, 5], [3, 9]]);
  assert.deepEqual(tieBoards.winners, ['b']);
  assert.match(tieBoards.reason, /Ben gewinnt das Match mit 14 : 13 Punkten \(Bretter 1 : 1\)/);
  // Gleichstand bei den Punkten → die Bretter entscheiden
  const tiePoints = finish({ matchWin: 'points' }, [[10, 0], [0, 5], [5, 10]]);
  assert.deepEqual(tiePoints.winners, ['b']);
  assert.match(tiePoints.reason, /Ben gewinnt das Match mit 2 : 1 Brettern \(Punkte 15 : 15\)/);
  // beides gleich → unentschieden
  const draw = finish({ matchWin: 'boards' }, [[10, 5], [3, 8]]);
  assert.equal(draw.draw, true);
  assert.deepEqual(draw.winners, []);
});

test('Optionen wirken: Handgröße, neutrale Karten, Punktewerte, Endbonus, Wildcards, Vorschau', () => {
  for (const hand of [2, 3, 4, 5]) {
    const e = make({ hand });
    assert.deepEqual(e.b.hands.map((h) => h.length), [hand, hand]);
    assert.equal(e.view('a').hand.length, hand);
  }
  // neutrale Karten: Brett 9 des Januars hat sechs
  const count = (cfg) => make({ month: 1, boardOrder: 'descending', ...cfg }).b.cards.filter(Boolean).length;
  assert.equal(count({ neutral: 'none' }), 0);
  assert.equal(count({ neutral: 'map' }), getBoard(1, 9).neutral.length);
  const extra = make({ month: 1, boardOrder: 'ascending', neutral: 'extra' });
  assert.equal(getBoard(1, 1).neutral.length, 0);
  const placed = extra.b.cards.filter(Boolean).length;
  assert.equal(placed, Math.floor(getBoard(1, 1).slots.length / 3), 'bis zu einem Drittel zusätzlich');
  assert.ok(isStartClean(extra.b.topo, extra.b.cards));
  // Punktewerte
  const pair = (cfg, phase) => {
    const e = make(cfg);
    setLine(e, 3, { 0: [2, 1] }, [[phase, 0, 0], [0, 0, 0]]);
    play(e, 'a', 0, 1);
    return e.b.pts[0];
  };
  assert.equal(pair({ pairPhase: 1 }, 2), 1);
  assert.equal(pair({ pairPhase: 3 }, 2), 3);
  assert.equal(pair({ pairPhase: 0 }, 2), 0);
  assert.equal(pair({ pairFull: 2 }, 6), 2);
  assert.equal(pair({ pairFull: 4 }, 6), 4);
  const cyc = (cycleMin) => {
    const e = make({ cycleMin });
    setLine(e, 4, { 0: [1, 1], 1: [2, 1] }, [[3, 0, 0], [0, 0, 0]]);
    play(e, 'a', 0, 2);
    return e.b.pts[0];
  };
  assert.equal(cyc(3), 3);
  assert.equal(cyc(4), 0);
  // Endbonus
  const bonus = (endBonus) => {
    const e = make({ endBonus });
    setLine(e, 2, {}, [[0, 0, 0], [4, 4, 4]]);
    e.b.deck = Array(30).fill(0);
    play(e, 'a', 0, 0);
    play(e, 'b', 0, 1);
    return e.b.bonus.join(',');
  };
  assert.equal(bonus(true), '1,1');
  assert.equal(bonus(false), '0,0');
  // Wildcards und Vorschau in der Sicht
  assert.equal(make({ wildcards: 'off' }).view('a').wildcards.length, 0);
  assert.equal(make({ wildcards: 'month', month: 3 }).view('a').wildcards.length, 4);
  assert.equal(make({ preview: false }).view('a').preview, false);
  assert.equal(make({ preview: true }).view('a').preview, true);
  assert.equal(make({ month: 8 }).view('a').month.fullMoon, 'Stör-Mond');
  assert.equal(make({ boards: 5 }).view('a').boardTotal, 5);
});

// ------------------------------------------------------------------ Wildcards und Effekte

const mk = (effect, cfg = {}) => make({ wildcards: 'month', month: monthOf(effect), ...cfg });

test('Wildcard-Regeln: einmal pro Spieler und Match, eine pro Zug, nur vor dem Legen, nur des Monats', () => {
  const e = mk('pairBonus');
  assert.match(wild(e, 'b', WILD.pairBonus).error, /nicht dran/);
  assert.match(wild(e, 'a', 'feb-sirius').error, /nicht/, 'Wildcard eines anderen Monats');
  assert.match(wild(e, 'a', 'unbekannt').error, /nicht/);
  assert.ok(wild(e, 'a', WILD.pairBonus).ok);
  assert.match(wild(e, 'a', 'jan-wolfsmond').error, /eine Wildcard pro Zug/);
  assert.equal(e.view('a').wildcards.find((w) => w.id === WILD.pairBonus).used, true);
  assert.equal(e.view('a').wildcards.find((w) => w.id === 'jan-wolfsmond').usable, false, 'in diesem Zug nicht mehr');
  assert.ok(play(e, 'a', 0, e.b.cards.findIndex((c) => !c)).ok);
  assert.ok(wild(e, 'b', WILD.pairBonus).ok, 'jeder Spieler hat seine eigene Wildcard');
  play(e, 'b', 0, e.b.cards.findIndex((c) => !c));
  assert.match(wild(e, 'a', WILD.pairBonus).error, /schon eingesetzt/);
  assert.deepEqual(e.view('b').oppWildcards.filter((w) => w.used).map((w) => w.id), [WILD.pairBonus]);
  // nach dem Legen (zweite Karte beim Doppelzug) nicht mehr
  const d = mk('doubleTurn');
  assert.ok(wild(d, 'a', WILD.doubleTurn).ok);
  play(d, 'a', 0, d.b.cards.findIndex((c) => !c));
  assert.match(wild(d, 'a', 'feb-orion').error, /vor dem Legen/);
  // Einmaligkeit gilt über Bretter hinweg
  const m = mk('pairBonus', { boards: 2 });
  assert.ok(wild(m, 'a', WILD.pairBonus).ok);
  while (m.boardNo === 0) {
    const id = m.awaiting()[0];
    if (m.phase !== 'play') break;
    play(m, id, 0, m.view(id).playable[0]);
  }
  m.act('a', { t: 'next' });
  m.act('b', { t: 'next' });
  assert.equal(m.boardNo, 1);
  while (m.awaiting()[0] !== 'a') play(m, 'b', 0, m.view('b').playable[0]);
  assert.match(wild(m, 'a', WILD.pairBonus).error, /schon eingesetzt/);
  assert.equal(m.view('a').wildcards.length, 4);
});

test('Effekt pairBonus: Phasen- und Vollmondpaare sind bis Brettende mehr wert', () => {
  const e = mk('pairBonus');
  setLine(e, 4, { 0: [2, 1], 3: [6, 1] }, [[2, 6, 0], [0, 0, 0]]);
  assert.ok(wild(e, 'a', WILD.pairBonus).ok);
  assert.equal(e.b.fx[0].pairBonus, 1);
  play(e, 'a', 0, 1);
  assert.equal(e.b.pts[0], 1 + 1, 'Phasenpaar 1 + Bonus 1');
  assert.equal(play(e, 'b', 0, 1).ok, false, 'belegt');
  // Vollmondpaar bekommt den Bonus ebenfalls
  const f = mk('pairBonus');
  setLine(f, 3, { 0: [6, 1] }, [[2, 0, 0], [0, 0, 0]]);
  wild(f, 'a', WILD.pairBonus);
  play(f, 'a', 0, 1);
  assert.equal(f.b.pts[0], 2 + 1);
});

test('Effekt stealPoints: die Punkte des Gegners gehen an den Wirkenden', () => {
  const e = mk('stealPoints');
  setLine(e, 5, { 0: [2, 0] }, [[0, 0, 0], [2, 2, 2]]);
  e.b.deck = Array(30).fill(0);
  assert.ok(wild(e, 'a', WILD.stealPoints).ok);
  assert.match(e.view('a').wildActive[0][0].label, /Punkte des Gegners/);
  play(e, 'a', 0, 4);
  play(e, 'b', 0, 1);
  assert.deepEqual(e.b.pts, [1, 0], 'Bens Phasenpaar zählt für Anna');
  assert.equal(e.view('a').last.points.to, 0);
  assert.equal(e.view('a').last.player, 1);
});

test('Effekt stealCard: Karte des Gegners wählen, Handgrößen verschieben sich bis Brettende', () => {
  const e = mk('stealCard');
  setLine(e, 6, {}, [[0, 1, 2], [3, 4, 5]]);
  e.b.deck = Array(30).fill(7);
  assert.ok(wild(e, 'a', WILD.stealCard).ok);
  assert.equal(e.turn.pending.id, WILD.stealCard);
  assert.deepEqual(e.view('a').offer, [3, 4, 5]);
  assert.equal(e.view('b').offer, null);
  assert.equal(e.view('zuschauer').offer, null);
  assert.match(play(e, 'a', 0, 0).error, /Karte deines Gegners/);
  assert.match(wild(e, 'a', 'jan-wolfsmond').error, /offene Wildcard/);
  for (const bad of [{ card: 3 }, { card: -1 }, { card: '1' }, { card: 1.5 }, {}, { card: null }]) {
    assert.equal(wild(e, 'a', WILD.stealCard, bad).ok, false, JSON.stringify(bad));
  }
  assert.ok(wild(e, 'a', WILD.stealCard, { card: 1 }).ok);
  assert.equal(e.turn.pending, null);
  assert.deepEqual(e.b.hands[0], [0, 1, 2, 4]);
  assert.deepEqual(e.b.hands[1], [3, 5]);
  assert.deepEqual(e.b.target, [4, 2]);
  assert.deepEqual(e.view('b').hand, [3, 5]);
  play(e, 'a', 3, 0);
  assert.equal(e.b.hands[0].length, 4, 'wieder aufgefüllt auf vier');
  play(e, 'b', 0, 1);
  assert.equal(e.b.hands[1].length, 2);
  // zu wenige Karten beim Gegner
  const f = mk('stealCard');
  setLine(f, 4, {}, [[0, 1, 2], [3]]);
  assert.match(wild(f, 'a', WILD.stealCard).error, /zu wenige/);
  // ein Schritt mit Argument
  const g = mk('stealCard');
  setLine(g, 4, {}, [[0, 1, 2], [3, 4, 5]]);
  assert.ok(wild(g, 'a', WILD.stealCard, { card: 0 }).ok);
  assert.equal(g.turn.pending, null);
  assert.deepEqual(g.b.hands[0], [0, 1, 2, 3]);
});

test('Effekt clearNeutral: alle neutralen Karten verschwinden, Felder werden frei', () => {
  const e = mk('clearNeutral');
  setLine(e, 5, { 1: [3, -1], 2: [5, 1], 3: [0, -1] });
  assert.ok(wild(e, 'a', WILD.clearNeutral).ok);
  assert.deepEqual(e.b.cards.map((c) => (c ? c.phase : null)), [null, null, 5, null, null]);
  const n = mk('clearNeutral');
  setLine(n, 3, { 1: [3, 1] });
  assert.match(wild(n, 'a', WILD.clearNeutral).error, /keine neutralen/);
  assert.equal(n.used[0].size, 0, 'abgelehnt heißt nicht verbraucht');
});

test('Effekt doubleTurn: zwei Karten nacheinander, nur wenn mindestens zwei Felder frei sind', () => {
  const e = mk('doubleTurn');
  setLine(e, 4);
  assert.ok(wild(e, 'a', WILD.doubleTurn).ok);
  assert.ok(play(e, 'a', 0, 0).ok);
  assert.deepEqual(e.awaiting(), ['a']);
  assert.equal(e.b.hands[0].length, 3, 'Hand wird zwischen den Karten aufgefüllt');
  assert.ok(play(e, 'a', 0, 1).ok);
  assert.deepEqual(e.awaiting(), ['b']);
  const f = mk('doubleTurn');
  setLine(f, 4, { 0: [1, 1], 1: [2, 1], 2: [3, 1] });
  assert.match(wild(f, 'a', WILD.doubleTurn).error, /nur noch ein Feld/);
  // füllt die erste Karte das Brett, endet es sofort
  const g = mk('doubleTurn');
  setLine(g, 2);
  assert.ok(wild(g, 'a', WILD.doubleTurn).ok);
  play(g, 'a', 0, 0);
  assert.deepEqual(g.awaiting(), ['a']);
  play(g, 'a', 0, 1);
  assert.equal(g.phase, 'over');
});

test('Effekt wildPhase: die nächste Karte bekommt eine frei gewählte Phase', () => {
  const e = mk('wildPhase');
  setLine(e, 4, { 0: [6, 1] }, [[0, 0, 0], [0, 0, 0]]);
  assert.equal(play(e, 'a', 0, 1, { phase: 6 }).ok, false, 'ohne Wildcard keine Phasenwahl');
  assert.ok(wild(e, 'a', WILD.wildPhase).ok);
  assert.equal(e.view('a').turnInfo.wildPhase, true);
  for (const bad of [8, -1, 1.5, '6', null, NaN]) assert.match(play(e, 'a', 0, 1, { phase: bad }).error, /Phase/, String(bad));
  assert.ok(play(e, 'a', 0, 1, { phase: 6 }).ok);
  assert.equal(e.b.cards[1].phase, 6);
  assert.equal(e.b.pts[0], 1, 'Phasenpaar mit der gewählten Phase');
  assert.equal(e.view('b').last.wild, true);
  assert.match(play(e, 'b', 0, 2, { phase: 3 }).error, /nicht wählen/, 'wirkt nur für die eine Karte');
  // ohne Angabe bleibt die Phase der Handkarte
  const f = mk('wildPhase');
  setLine(f, 3, {}, [[5, 0, 0], [0, 0, 0]]);
  wild(f, 'a', WILD.wildPhase);
  play(f, 'a', 0, 0);
  assert.equal(f.b.cards[0].phase, 5);
});

test('Effekt shield: geschützte Karten können nicht übernommen werden', () => {
  const setup = () => {
    const e = mk('shield');
    setLine(e, 5, { 0: [1, 0], 1: [2, 0], 4: [0, 1] }, [[7, 7, 7], [3, 3, 3]]);
    return e;
  };
  const e = setup();
  for (const bad of [{}, { slots: [] }, { slots: [0, 1, 2] }, { slots: [4] }, { slots: [3] }, { slots: [0, 0] }, { slots: [9] }, { slots: ['0'] }, { slots: 0 }]) {
    assert.equal(wild(e, 'a', WILD.shield, bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(e.used[0].size, 0);
  assert.ok(wild(e, 'a', WILD.shield, { slots: [0, 1] }).ok);
  assert.equal(e.b.cards[0].shield, true);
  assert.equal(e.view('b').board.cards[0].shield, true, 'der Schutz ist öffentlich');
  play(e, 'a', 0, 3);
  play(e, 'b', 0, 2);
  assert.deepEqual([0, 1].map((i) => e.b.cards[i].owner), [0, 0], 'Zyklus 1,2,3 übernimmt die geschützten Karten nicht');
  assert.equal(e.b.cards[2].owner, 1);
  assert.equal(e.view('a').last.points.total, 5, 'die Punkte zählen trotzdem: Zyklus 3 plus Vollmondpaar 2');
  // ohne Schutz wechselt der Besitzer
  const f = setup();
  play(f, 'a', 0, 3);
  play(f, 'b', 0, 2);
  assert.deepEqual([0, 1].map((i) => f.b.cards[i].owner), [1, 1]);
  // bereits geschützte Karte und fehlende eigene Karten
  const g = setup();
  wild(g, 'a', WILD.shield, { slots: [0] });
  play(g, 'a', 0, 3);
  play(g, 'b', 0, 2);
  const h = mk('shield');
  setLine(h, 3, { 0: [1, 1] });
  assert.match(wild(h, 'a', WILD.shield, { slots: [0] }).error, /keine Karte ohne Schutz/);
});

test('Effekt lockSlots: Felder sind für den Gegner gesperrt und laufen nach seinen Zügen ab', () => {
  const e = mk('lockSlots');
  setLine(e, 6, { 0: [0, 1] });
  for (const bad of [{ slots: [0] }, { slots: [2, 2] }, { slots: [1, 2, 3] }, { slots: [] }, { slots: [7] }, {}]) {
    assert.equal(wild(e, 'a', WILD.lockSlots, bad).ok, false, JSON.stringify(bad));
  }
  assert.ok(wild(e, 'a', WILD.lockSlots, { slots: [2, 3] }).ok);
  assert.deepEqual(e.view('b').board.locks.map((l) => [l.slot, l.by, l.left]), [[2, 0, 2], [3, 0, 2]]);
  play(e, 'a', 0, 2); // eigene Sperre gilt nicht für mich
  assert.deepEqual(e.view('b').playable, [1, 4, 5], 'Feld 3 ist für Ben gesperrt, Feld 2 ist belegt');
  assert.deepEqual(e.b.locks.map((l) => l.slot), [3], 'die Sperre auf dem selbst belegten Feld ist weg');
  assert.match(play(e, 'b', 0, 3).error, /gesperrt/);
  assert.ok(play(e, 'b', 0, 1).ok);
  assert.equal(e.b.locks[0].left, 1, 'nach Bens erstem Zug noch eine Runde');
  play(e, 'a', 0, 4);
  assert.match(play(e, 'b', 0, 3).error, /gesperrt/);
  assert.ok(play(e, 'b', 0, 5).ok);
  assert.equal(e.b.locks.length, 0, 'abgelaufen');
  // wenn alle freien Felder gesperrt wären, gelten die Sperren nicht
  const f = mk('lockSlots');
  setLine(f, 4, { 0: [0, 1], 1: [0, 1] });
  assert.ok(wild(f, 'a', WILD.lockSlots, { slots: [2, 3] }).ok);
  assert.deepEqual(f.view('a').playable, [2, 3]);
  play(f, 'a', 0, 2);
  assert.deepEqual(f.view('b').playable, [3], 'ein Zug muss immer möglich sein');
  assert.ok(play(f, 'b', 0, 3).ok);
});

test('Effekt swapHands: die Hände werden getauscht', () => {
  const e = mk('swapHands');
  setLine(e, 4, {}, [[0, 1, 2], [5, 6, 7]]);
  assert.ok(wild(e, 'a', WILD.swapHands).ok);
  assert.deepEqual(e.view('a').hand, [5, 6, 7]);
  assert.deepEqual(e.view('b').hand, [0, 1, 2]);
  assert.deepEqual(e.view('a').handCounts, [3, 3]);
});

test('Effekt peek: nur der Wirkende sieht die Hand des Gegners, live bis Brettende', () => {
  const e = mk('peek');
  setLine(e, 5, {}, [[0, 1, 2], [5, 6, 7]]);
  e.b.deck = Array(30).fill(3);
  assert.equal(e.view('a').peek, null);
  assert.ok(wild(e, 'a', WILD.peek).ok);
  assert.deepEqual(e.view('a').peek, [5, 6, 7]);
  assert.equal(e.view('b').peek, null);
  assert.equal(e.view('zuschauer').peek, null);
  assert.match(e.view('b').wildActive[0][0].label, /Gegnerhand/, 'dass jemand schaut, ist öffentlich');
  play(e, 'a', 0, 0);
  play(e, 'b', 0, 1);
  assert.deepEqual(e.view('a').peek, e.b.hands[1], 'aktualisiert sich nach dem Nachziehen');
  assert.equal(JSON.stringify(e.view('b')).includes('"peek":[' ), false);
  assert.equal(wild(e, 'a', WILD.peek).ok, false);
});

test('Effekt redraw: Hand abwerfen und mit einer Karte mehr neu ziehen', () => {
  const e = mk('redraw');
  setLine(e, 5, {}, [[0, 1, 2], [5, 6, 7]]);
  e.b.deck = [4, 4, 4, 4, 4, 4];
  assert.ok(wild(e, 'a', WILD.redraw).ok);
  assert.deepEqual(e.b.hands[0], [4, 4, 4, 4]);
  assert.deepEqual(e.b.discard, [0, 1, 2]);
  assert.equal(e.view('a').deckCount, 2 + 3);
  play(e, 'a', 0, 0);
  assert.equal(e.b.hands[0].length, 3);
  // leerer Stapel mischt den Ablagestapel, notfalls ein frischer Satz
  const f = mk('redraw');
  setLine(f, 5, {}, [[0, 1, 2], [5, 6, 7]]);
  f.b.deck = [1];
  assert.ok(wild(f, 'a', WILD.redraw).ok);
  assert.equal(f.b.hands[0].length, 4);
  const g = mk('redraw');
  setLine(g, 5, {}, [[0, 1, 2], [5, 6, 7]]);
  g.b.deck = [];
  g.b.discard = [];
  assert.ok(wild(g, 'a', WILD.redraw).ok);
  assert.equal(g.b.hands[0].length, 4, 'frischer Satz Karten, wenn nichts mehr da ist');
});

test('Effekt shiftPhase: Phasen von Karten auf dem Brett vor oder zurück, ohne Punkte', () => {
  const e = mk('shiftPhase');
  setLine(e, 5, { 0: [7, 1], 1: [2, 0], 2: [4, -1] });
  const bad = [
    { slots: [0], dir: 0 }, { slots: [0], dir: 2 }, { slots: [0], dir: '1' }, { slots: [0] }, { slots: [3], dir: 1 },
    { slots: [0, 1, 2], dir: 1 }, { slots: [], dir: 1 }, { slots: [0, 0], dir: 1 }, { dir: 1 },
  ];
  for (const a of bad) assert.equal(wild(e, 'a', WILD.shiftPhase, a).ok, false, JSON.stringify(a));
  assert.ok(wild(e, 'a', WILD.shiftPhase, { slots: [0, 1], dir: 1 }).ok);
  assert.deepEqual(e.b.cards.map((c) => c && c.phase), [0, 3, 4, null, null]);
  assert.deepEqual(e.b.pts, [0, 0]);
  const f = mk('shiftPhase');
  setLine(f, 3, { 0: [0, 1] });
  wild(f, 'a', WILD.shiftPhase, { slots: [0], dir: -1 });
  assert.equal(f.b.cards[0].phase, 7, 'Phase 0 zurück ist Phase 7');
  const g = mk('shiftPhase');
  setLine(g, 3);
  assert.match(wild(g, 'a', WILD.shiftPhase, { slots: [0], dir: 1 }).error, /noch keine Karte/);
});

test('Effekt claimNeutral: neutrale Karten werden zu eigenen', () => {
  const e = mk('claimNeutral');
  setLine(e, 5, { 0: [1, -1], 1: [2, -1], 2: [3, -1], 3: [4, 1] });
  for (const bad of [{ slots: [3] }, { slots: [0, 1, 2] }, { slots: [4] }, { slots: [] }, {}]) {
    assert.equal(wild(e, 'a', WILD.claimNeutral, bad).ok, false, JSON.stringify(bad));
  }
  assert.ok(wild(e, 'a', WILD.claimNeutral, { slots: [0, 2] }).ok);
  assert.deepEqual(e.b.cards.map((c) => c && c.owner), [0, -1, 0, 1, null]);
  const f = mk('claimNeutral');
  setLine(f, 3, { 0: [1, 1] });
  assert.match(wild(f, 'a', WILD.claimNeutral, { slots: [0] }).error, /keine neutralen/);
});

test('Effekt swapCards: zwei Karten tauschen den Platz, ohne Punkte', () => {
  const e = mk('swapCards');
  setLine(e, 5, { 0: [1, 0], 2: [5, 1], 3: [2, -1] });
  for (const bad of [{ slots: [0, 0] }, { slots: [0, 1] }, { slots: [0] }, { slots: [0, 2, 3] }, { slots: [0, '2'] }, {}, { slots: 'ab' }]) {
    assert.equal(wild(e, 'a', WILD.swapCards, bad).ok, false, JSON.stringify(bad));
  }
  assert.ok(wild(e, 'a', WILD.swapCards, { slots: [0, 2] }).ok);
  assert.deepEqual(e.b.cards.map((c) => c && [c.phase, c.owner]), [[5, 1], null, [1, 0], [2, -1], null]);
  assert.deepEqual(e.b.pts, [0, 0]);
});

test('Effekt cycleBonus: der nächste Zyklus bringt Extrapunkte, auch über das Brett hinaus', () => {
  const e = mk('cycleBonus');
  setLine(e, 4, { 0: [1, 1], 1: [2, 1] }, [[3, 0, 0], [0, 0, 0]]);
  assert.ok(wild(e, 'a', WILD.cycleBonus).ok);
  assert.equal(e.cycleBonus[0], 3);
  assert.equal(e.view('b').fx[0].cycleBonus, 3);
  play(e, 'a', 0, 2);
  assert.equal(e.b.pts[0], 3 + 3);
  assert.equal(e.cycleBonus[0], 0, 'verbraucht');
  // gelingt kein Zyklus, bleibt der Bonus für das nächste Brett
  const f = mk('cycleBonus', { boards: 2 });
  wild(f, 'a', WILD.cycleBonus);
  f.endBoard();
  f.startBoard(1);
  assert.equal(f.cycleBonus[0], 3);
  assert.equal(f.view('a').fx[0].cycleBonus, 3);
});

// ------------------------------------------------------------------ Draft

test('Draft: beide wählen zwei von vier Wildcards, gleichzeitig und geheim, dann beginnt das Match', () => {
  const e = make({ wildcards: 'draft', month: 5 });
  assert.equal(e.phase, 'draft');
  assert.deepEqual(e.awaiting().sort(), ['a', 'b']);
  const v = e.view('a');
  assert.equal(v.phase, 'draft');
  assert.equal(v.draft.options.length, 4);
  assert.deepEqual(v.draft.picked, [false, false]);
  assert.equal(v.board, null);
  assert.match(play(e, 'a', 0, 0).error, /nicht gespielt/);
  const ids = v.draft.options.map((o) => o.id);
  const bad = [
    { ids: [ids[0]] }, { ids: ids.slice(0, 3) }, { ids: [ids[0], ids[0]] }, { ids: [ids[0], 'jan-perihel'] }, { ids: 'ab' }, { ids: [1, 2] }, {}, { ids: null },
  ];
  for (const a of bad) assert.equal(e.act('a', { t: 'draft', ...a }).ok, false, JSON.stringify(a));
  assert.ok(e.act('a', { t: 'draft', ids: [ids[0], ids[1]] }).ok);
  assert.match(e.act('a', { t: 'draft', ids: [ids[2], ids[3]] }).error, /schon gewählt/);
  assert.deepEqual(e.awaiting(), ['b']);
  assert.deepEqual(e.view('b').draft.picked, [true, false]);
  assert.equal(e.view('b').draft.mine, null, 'die Wahl des anderen bleibt geheim');
  assert.deepEqual(e.view('a').draft.mine, [ids[0], ids[1]]);
  assert.ok(e.act('b', { t: 'draft', ids: [ids[2], ids[1]] }).ok);
  assert.equal(e.phase, 'play');
  assert.deepEqual(e.view('a').wildcards.map((w) => w.id), [ids[0], ids[1]]);
  assert.deepEqual(e.view('b').wildcards.map((w) => w.id), [ids[2], ids[1]]);
  assert.deepEqual(e.view('a').oppWildcards.map((w) => w.id), [ids[2], ids[1]]);
  assert.match(wild(e, 'a', ids[2]).error, /nicht/, 'nicht gewählt');
  assert.ok(wild(e, 'a', ids[0]).ok, 'Eta-Aquariden (stealPoints) braucht kein Ziel');
  assert.match(e.act('a', { t: 'draft', ids: [ids[0], ids[1]] }).error, /schon gewählt/);
});

test('Draft: bei gemischten Monaten gilt der Monat des ersten Bretts; Zeitablauf wählt zufällig', () => {
  const e = make({ wildcards: 'draft', month: 'mixed', boards: 3, timer: 10 }, { rng: seeded(11) });
  const first = e.plan[0].month;
  assert.equal(e.view('a').month.id, first);
  assert.equal(e.view('a').timer.total, 20000, 'mindestens 20 Sekunden für die Wahl');
  assert.equal(e.tick(19999), false);
  assert.equal(e.tick(20000), true);
  assert.equal(e.phase, 'play');
  for (const w of e.view('a').wildcards) assert.equal(WILDCARDS[w.id].month, first);
  assert.equal(e.view('a').wildcards.length, 2);
  assert.equal(e.view('b').wildcards.length, 2);
});

test('Bots wählen im Draft gültig', () => {
  for (const diff of ['leicht', 'mittel', 'schwer']) {
    const s = [{ id: 'b1', name: 'B1', bot: true, diff }, { id: 'b2', name: 'B2', bot: true, diff }];
    const e = make({ wildcards: 'draft', month: 2 }, { seats: s });
    for (const id of ['b1', 'b2']) {
      const a = chooseAction(e, id, diff, { rng: seeded(3), budgetMs: 5 });
      assert.equal(a.t, 'draft');
      assert.ok(e.act(id, a).ok, diff);
    }
    assert.equal(e.phase, 'play');
  }
  // ein Wildcard-Feld des Gegners zeigt nur Öffentliches
  const e = make({ wildcards: 'month', month: 2 });
  for (const w of e.view('a').oppWildcards) assert.deepEqual(Object.keys(w).sort(), ['desc', 'effect', 'id', 'name', 'text', 'used']);
});

// ------------------------------------------------------------------ Sichten: Geheimnisse, Wiederverbinden

const viewsOf = (e) => ({ a: e.view('a'), b: e.view('b'), z: e.view('zuschauer') });

test('Kein Informationsleck: Hand und Stapel des Gegners stehen in keiner fremden Sicht', () => {
  const run = () => {
    const e = make({ wildcards: 'month', month: 1, neutral: 'map' }, { rng: seeded(21) });
    for (let i = 0; i < 3; i++) {
      const id = e.awaiting()[0];
      assert.ok(play(e, id, 0, e.view(id).playable[i]).ok);
    }
    return e;
  };
  const e1 = run();
  const e2 = run();
  assert.equal(JSON.stringify(viewsOf(e1)), JSON.stringify(viewsOf(e2)), 'gleiche Spielstände sehen gleich aus');
  // Anna (Sitz 0) hält andere Karten, der Stapel liegt anders: Bens Sicht und die des Zuschauers ändern sich nicht
  e2.b.hands[0] = e2.b.hands[0].map((p) => (p + 3) & 7);
  e2.b.deck = e2.b.deck.map((p) => (p + 5) & 7).reverse();
  e2.b.discard = e2.b.discard.map((p) => (p + 1) & 7);
  const v1 = viewsOf(e1);
  const v2 = viewsOf(e2);
  assert.equal(JSON.stringify(v1.b), JSON.stringify(v2.b));
  assert.equal(JSON.stringify(v1.z), JSON.stringify(v2.z));
  assert.notEqual(JSON.stringify(v1.a), JSON.stringify(v2.a), 'Annas eigene Hand sieht sie natürlich');
  // umgekehrt dasselbe für Bens Hand
  const e3 = run();
  e3.b.hands[1] = e3.b.hands[1].map((p) => (p + 3) & 7);
  assert.equal(JSON.stringify(viewsOf(e3).a), JSON.stringify(v1.a));
  assert.equal(JSON.stringify(viewsOf(e3).z), JSON.stringify(v1.z));
  // keine Felder mit fremden Händen, Zuschauer hat keine Hand
  for (const v of Object.values(v1)) {
    for (const key of ['deck', 'hands', 'discard', 'picks']) assert.ok(!(key in v), key);
  }
  assert.deepEqual(v1.z.hand, []);
  assert.equal(v1.z.you, -1);
  assert.deepEqual(v1.a.hand, e1.b.hands[0]);
  assert.deepEqual(v1.b.hand, e1.b.hands[1]);
  assert.equal(v1.a.deckCount, e1.b.deck.length + e1.b.discard.length);
});

test('Kein Informationsleck bei Wildcards: Kartenraub, Handtausch, Peek', () => {
  const e = mk('stealCard');
  setLine(e, 6, {}, [[0, 1, 2], [3, 4, 5]]);
  wild(e, 'a', WILD.stealCard);
  assert.deepEqual(Object.keys(e.view('b').lastWild).sort(), ['effect', 'id', 'name', 'player', 'popup', 'seq']);
  assert.equal(e.view('b').offer, null);
  assert.equal(e.view('b').turnInfo.pending, true, 'dass gewählt wird, ist öffentlich');
  wild(e, 'a', WILD.stealCard, { card: 2 });
  assert.equal(e.view('b').offer, null);
  assert.deepEqual(e.view('b').hand, [3, 4]);
  assert.deepEqual(e.view('a').hand, [0, 1, 2, 5]);
  const sw = mk('swapHands');
  setLine(sw, 4, {}, [[0, 1, 2], [5, 6, 7]]);
  wild(sw, 'a', WILD.swapHands);
  assert.deepEqual(sw.view('a').hand, [5, 6, 7]);
  assert.deepEqual(sw.view('b').hand, [0, 1, 2]);
  assert.deepEqual(sw.view('zuschauer').hand, []);
  const text = JSON.stringify(sw.view('zuschauer'));
  assert.ok(!text.includes('"hand":[5'), 'Zuschauer sehen keine Hand');
});

test('Wiederverbinden: die Sicht mitten im Spiel ist jederzeit vollständig und widerspruchsfrei', () => {
  const s = [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }];
  const e = new HalbmondEngine({ wildcards: 'month', month: 'mixed', boards: 2, boardOrder: 'descending', first: 'random', timer: 30 }, s, seeded(33), () => 0);
  let checked = 0;
  for (let i = 0; i < 600 && !e.result(); i++) {
    const ids = e.awaiting();
    if (!ids.length) { e.tick(1e12); continue; }
    for (const id of ['a', 'b', 'zuschauer']) {
      const v = e.view(id);
      const again = JSON.parse(JSON.stringify(v));
      assert.deepEqual(again, JSON.parse(JSON.stringify(e.view(id))), 'zweimal abgefragt gleich');
      assert.equal(v.game, 'halbmond');
      assert.equal(typeof v.roundId, 'string');
      assert.equal(v.roundId, e.view('a').roundId);
      if (v.phase === 'play') {
        assert.equal(v.turn, e.seats.findIndex((x) => x.id === e.awaiting()[0]));
        assert.equal(v.board.cards.length, v.board.slots.length);
        assert.equal(v.free, v.board.cards.filter((c) => !c).length);
        assert.deepEqual(v.scores.board, e.b.pts);
        assert.ok(v.timer.left <= v.timer.total);
        if (v.you >= 0) assert.deepEqual(v.hand, e.b.hands[v.you]);
        assert.deepEqual(v.handCounts, e.b.hands.map((h) => h.length));
        assert.ok(JSON.stringify(v).length < 20000, 'Sicht bleibt klein: ' + JSON.stringify(v).length);
      }
      checked++;
    }
    const a = chooseAction(e, ids[0], 'leicht', { rng: seeded(i + 1), budgetMs: 5 });
    assert.ok(e.act(ids[0], a).ok);
  }
  assert.ok(checked > 100);
  assert.deepEqual(e.view('a').outcome, e.result());
});

// ------------------------------------------------------------------ Bots

test('Bot-Übernahme: ein Mensch fällt aus, der Bot macht an jeder Stelle einen gültigen Zug', () => {
  for (const diff of ['leicht', 'mittel', 'schwer']) {
    const opts = { rng: seeded(8), budgetMs: 5 };
    // zu Beginn des Zugs
    let e = make({ wildcards: 'month', month: 1 });
    e.seats[0].bot = true;
    e.seats[0].diff = diff;
    assert.ok(e.act('a', chooseAction(e, 'a', diff, opts)).ok, diff + ' Zugbeginn');
    // offene Wildcard-Kartenwahl (Zielwahl)
    e = make({ wildcards: 'month', month: 1 });
    assert.ok(wild(e, 'a', WILD.stealCard).ok);
    assert.equal(e.turn.pending.id, WILD.stealCard);
    e.seats[0].bot = true;
    let a = chooseAction(e, 'a', diff, opts);
    assert.equal(a.t, 'wildcard');
    assert.equal(a.id, WILD.stealCard);
    assert.ok(Number.isInteger(a.args.card));
    assert.ok(e.act('a', a).ok, diff + ' Kartenraub');
    assert.equal(e.turn.pending, null);
    assert.equal(chooseAction(e, 'a', diff, opts).t, 'play');
    // zweite Karte eines Doppelzugs
    e = make({ wildcards: 'month', month: 2 });
    wild(e, 'a', WILD.doubleTurn);
    play(e, 'a', 0, e.view('a').playable[0]);
    e.seats[0].bot = true;
    a = chooseAction(e, 'a', diff, opts);
    assert.equal(a.t, 'play');
    assert.ok(e.act('a', a).ok, diff + ' Doppelzug');
    // freie Phasenwahl: der Bot gibt die Phase mit an
    e = make({ wildcards: 'month', month: 2 });
    wild(e, 'a', WILD.wildPhase);
    e.seats[0].bot = true;
    a = chooseAction(e, 'a', diff, opts);
    assert.ok(Number.isInteger(a.phase), 'Phase gewählt');
    assert.ok(e.act('a', a).ok, diff + ' freie Phase');
    // Draft
    e = make({ wildcards: 'draft', month: 7 });
    e.seats[1].bot = true;
    assert.ok(e.act('b', chooseAction(e, 'b', diff, opts)).ok);
    assert.deepEqual(e.awaiting(), ['a']);
  }
  // Brettende: wird der Wartende zum Bot, geht es weiter
  const e = make({ boards: 2 });
  while (e.phase === 'play') {
    const id = e.awaiting()[0];
    play(e, id, 0, e.view(id).playable[0]);
  }
  e.act('a', { t: 'next' });
  e.seats[1].bot = true;
  assert.equal(e.tick(), true);
  assert.equal(e.phase, 'play');
  // ein Spieler außerhalb des Spiels bekommt keine Bot-Aktion
  assert.equal(chooseAction(e, 'zuschauer', 'leicht', { rng: seeded(1) }), null);
  assert.equal(chooseAction(e, e.awaiting()[0] === 'a' ? 'b' : 'a', 'leicht', { rng: seeded(1) }), null, 'wer nicht dran ist, bekommt keinen Zug');
});

/** Zufällige Konfiguration aus dem Schema. */
function randomCfg(rng) {
  const cfg = {};
  for (const f of SCHEMA) {
    if (f.type === 'select') cfg[f.key] = f.options[Math.floor(rng() * f.options.length)].value;
    else if (f.type === 'bool') cfg[f.key] = rng() < 0.7;
    else {
      const step = f.step || 1;
      cfg[f.key] = f.min + Math.floor(rng() * ((f.max - f.min) / step + 1)) * step;
    }
  }
  return cfg;
}

function checkInvariants(e) {
  const b = e.b;
  if (!b) return;
  for (const c of b.cards) {
    if (!c) continue;
    assert.ok(Number.isInteger(c.phase) && c.phase >= 0 && c.phase <= 7);
    assert.ok(c.owner === -1 || c.owner === 0 || c.owner === 1);
  }
  for (const h of b.hands) assert.ok(h.length >= 1 && h.every((p) => Number.isInteger(p) && p >= 0 && p <= 7));
  assert.ok(b.deck.every((p) => Number.isInteger(p) && p >= 0 && p <= 7));
  assert.ok(b.pts.every((p) => Number.isInteger(p) && p >= 0));
  assert.ok(b.locks.every((l) => l.left >= 1 && !b.cards[l.slot]));
}

test('Fuzz: viele Partien mit zufälligen Konfigurationen und gemischten Bot-Stufen laufen bis result()', () => {
  const diffs = ['leicht', 'mittel', 'schwer'];
  let actions = 0;
  const finished = { draw: 0, win: 0 };
  for (let g = 0; g < 70; g++) {
    const rng = seeded(g * 7919 + 1);
    const cfg = randomCfg(rng);
    const seats = [0, 1].map((i) => ({ id: 'b' + (i + 1), name: 'Bot ' + (i + 1), bot: true, diff: diffs[Math.floor(rng() * 3)] }));
    const e = new HalbmondEngine(cfg, seats, rng, () => 0);
    let guard = 0;
    while (!e.result()) {
      assert.ok(guard++ < 4000, 'Endlosschleife in Partie ' + g + ' ' + JSON.stringify(cfg));
      const ids = e.awaiting();
      if (!ids.length) { assert.ok(e.tick(1e12), 'hängt in Phase ' + e.phase); continue; }
      const seat = seats.find((s) => s.id === ids[0]);
      const a = chooseAction(e, seat.id, seat.diff, { rng, budgetMs: 4 });
      const r = e.act(seat.id, a);
      assert.ok(r.ok, JSON.stringify(a) + ' → ' + r.error + ' / ' + JSON.stringify(cfg));
      checkInvariants(e);
      actions++;
    }
    assert.equal(e.history.length, e.plan.length);
    if (e.result().draw) finished.draw++; else finished.win++;
  }
  assert.ok(actions > 1500, 'Aktionen: ' + actions);
  assert.ok(finished.win > 40, 'die meisten Partien haben einen Sieger');
});

test('Bots setzen alle 15 Wildcard-Effekte gültig ein (leicht und mittel, deterministisch)', () => {
  const used = new Set();
  for (let g = 0; g < 60 && used.size < EFFECT_IDS.length; g++) {
    const rng = seeded(g + 100);
    const pair = [['leicht', 'leicht'], ['mittel', 'leicht'], ['mittel', 'mittel']][g % 3];
    const seats = pair.map((d, i) => ({ id: 'b' + (i + 1), name: 'B' + (i + 1), bot: true, diff: d }));
    const cfg = { month: 'mixed', boards: 3, boardOrder: 'random', wildcards: g % 5 === 4 ? 'draft' : 'month', neutral: g % 2 ? 'map' : 'extra', first: 'random' };
    const e = new HalbmondEngine(cfg, seats, rng, () => 0);
    let guard = 0;
    while (!e.result()) {
      assert.ok(guard++ < 3000);
      const ids = e.awaiting();
      if (!ids.length) { e.tick(1e12); continue; }
      const seat = seats.find((s) => s.id === ids[0]);
      const before = e.lastWild;
      const a = chooseAction(e, seat.id, seat.diff, { rng, budgetMs: 4 });
      assert.ok(e.act(seat.id, a).ok, JSON.stringify(a));
      if (e.lastWild !== before && e.lastWild) used.add(e.lastWild.effect);
    }
  }
  assert.deepEqual([...used].sort(), [...EFFECT_IDS].sort());
});

test('Der schwere Bot setzt Wildcards mit Zielwahl ein, und alle seine Aktionen sind gültig', () => {
  const targeted = new Set();
  for (let g = 0; g < 8; g++) {
    const rng = seeded(g + 500);
    const seats = [0, 1].map((i) => ({ id: 'b' + (i + 1), name: 'B' + (i + 1), bot: true, diff: 'schwer' }));
    const e = new HalbmondEngine({ month: 'mixed', boards: 2, wildcards: 'month', neutral: 'extra', first: 'lobby' }, seats, rng, () => 0);
    let guard = 0;
    while (!e.result()) {
      assert.ok(guard++ < 3000);
      const ids = e.awaiting();
      if (!ids.length) { e.tick(1e12); continue; }
      const a = chooseAction(e, ids[0], 'schwer', { rng, budgetMs: 3 });
      if (a.t === 'wildcard' && a.args && a.args.slots) targeted.add(WILDCARDS[a.id].effect);
      assert.ok(e.act(ids[0], a).ok, JSON.stringify(a));
    }
  }
  assert.ok(targeted.size >= 2, 'Zielwahl-Effekte: ' + [...targeted].join(', '));
});

function duel(A, B, n, cfgExtra = {}) {
  const score = { [A]: 0, [B]: 0, remis: 0, points: [0, 0] };
  for (let g = 0; g < n; g++) {
    const rng = seeded(1000 + g);
    const swap = g % 2 === 1;
    const seats = [{ id: 'x', name: 'X', bot: true, diff: swap ? B : A }, { id: 'y', name: 'Y', bot: true, diff: swap ? A : B }];
    const e = new HalbmondEngine({ month: 'mixed', boards: 3, boardOrder: 'random', wildcards: 'month', ...cfgExtra }, seats, rng, () => 0);
    let guard = 0;
    while (!e.result()) {
      assert.ok(guard++ < 4000);
      const ids = e.awaiting();
      if (!ids.length) { e.tick(1e12); continue; }
      const s = seats.find((q) => q.id === ids[0]);
      assert.ok(e.act(s.id, chooseAction(e, s.id, s.diff, { rng, budgetMs: 8 })).ok);
    }
    const ia = swap ? 1 : 0;
    const t = e.totals();
    score.points[0] += t.points[ia];
    score.points[1] += t.points[1 - ia];
    const res = e.result();
    if (res.draw) score.remis++;
    else if (res.winners[0] === seats[ia].id) score[A]++;
    else score[B]++;
  }
  return score;
}

test('Stärke: schwer schlägt leicht, mittel schlägt leicht, schwer schlägt mittel', () => {
  const n = 16;
  const hl = duel('schwer', 'leicht', n);
  assert.ok(hl.schwer >= 0.8 * n, 'schwer gegen leicht: ' + JSON.stringify(hl));
  assert.ok(hl.points[0] > hl.points[1]);
  const ml = duel('mittel', 'leicht', n);
  assert.ok(ml.mittel >= 0.8 * n, 'mittel gegen leicht: ' + JSON.stringify(ml));
  const hm = duel('schwer', 'mittel', n);
  assert.ok(hm.schwer > hm.mittel, 'schwer gegen mittel: ' + JSON.stringify(hm));
});
