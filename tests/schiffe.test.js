import test from 'node:test';
import assert from 'node:assert/strict';
import schiffe from '../app/src/main/assets/www/js/games/schiffe/index.js';
import { GAMES, SOON, getGame } from '../app/src/main/assets/www/js/games/index.js';
import { SCHEMA, FLEETS } from '../app/src/main/assets/www/js/games/schiffe/data.js';
import { fleetOf, checkFleet, autoPlace, shipCells, fitConfig, fleetFits, placeError, ringCells } from '../app/src/main/assets/www/js/games/schiffe/rules.js';
import { chooseAction } from '../app/src/main/assets/www/js/games/schiffe/bot.js';
import { HostSession } from '../app/src/main/assets/www/js/session.js';
import { Emitter } from '../app/src/main/assets/www/js/util.js';

const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const seats = (n, bots = 0) => Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'S' + (i + 1), bot: i >= n - bots }));
const cfgOf = (o = {}) => schiffe.sanitize({ first: 'lobby', ...o });
const engine = (o = {}, n = 2, rng = () => 0, clock) => schiffe.createEngine(cfgOf(o), seats(n), rng, clock);

// Zwei feste Flotten für 10 x 10 (klassisch): alles waagerecht in Zeile 0, 2, 4, 6, 8 bzw. alles senkrecht in Spalte 0, 2, 4, 6, 8
const HF = [{ r: 0, c: 0, len: 5, dir: 'h' }, { r: 2, c: 0, len: 4, dir: 'h' }, { r: 4, c: 0, len: 3, dir: 'h' }, { r: 6, c: 0, len: 3, dir: 'h' }, { r: 8, c: 0, len: 2, dir: 'h' }];
const VF = [{ r: 0, c: 0, len: 5, dir: 'v' }, { r: 0, c: 2, len: 4, dir: 'v' }, { r: 0, c: 4, len: 3, dir: 'v' }, { r: 0, c: 6, len: 3, dir: 'v' }, { r: 0, c: 8, len: 2, dir: 'v' }];
const cellsOf = (fleet) => fleet.flatMap((s) => shipCells(s));

/** Engine, in der alle Flotten gesetzt sind (Sitz 1: HF, Sitz 2: VF, weitere abwechselnd) und der Kampf läuft. */
function started(o = {}, n = 2, rng = () => 0, clock) {
  const e = engine(o, n, rng, clock);
  for (let i = 0; i < n; i++) assert.ok(e.act('p' + (i + 1), { t: 'ready', ships: i % 2 ? VF : HF }).ok);
  assert.equal(e.phase, 'battle');
  return e;
}
const shoot = (e, id, target, r, c) => e.act(id, { t: 'shoot', target, r, c });

// ------------------------------------------------------------ Konfiguration

test('Konfiguration wird bereinigt', () => {
  const c = schiffe.sanitize({ size: 99, players: 9, shots: 'x', fleet: 'y', touch: 'true', sunkInfo: 'false', placeTime: 7, timer: -3, onTimeout: '?' });
  assert.equal(c.size, 14);
  assert.equal(c.players, 4);
  assert.equal(c.shots, 'one');
  assert.equal(c.fleet, 'classic');
  assert.equal(c.touch, true);
  assert.equal(c.sunkInfo, false);
  assert.equal(c.placeTime % 15, 0);
  assert.equal(c.timer, 0);
  assert.equal(c.onTimeout, 'random');
  assert.equal(schiffe.sanitize({ size: 1 }).size >= 6, true);
});

test('Jedes Schema-Feld hat Gruppe und Beschriftung, die Standardflotte ist die klassische', () => {
  for (const f of SCHEMA) assert.ok(f.key && f.label && f.group, f.key);
  assert.deepEqual(fleetOf(schiffe.defaults()), FLEETS.classic);
  assert.equal(fleetOf({ ...schiffe.defaults(), fleet: 'custom' }).join(), '5,4,3,3,2', 'die Reglerstände der eigenen Flotte entsprechen der klassischen');
});

test('Flotte wird zusammengesetzt und das Feld wächst bei Bedarf', () => {
  assert.deepEqual(fleetOf(cfgOf({ fleet: 'custom', n1: 2, n2: 0, n3: 0, n4: 0, n5: 0, n6: 1 })), [6, 1, 1]);
  assert.equal(cfgOf({ size: 6, fleet: 'classic' }).size, 7, 'klassisch (17 Felder) braucht mindestens 7 x 7');
  assert.equal(cfgOf({ size: 6, fleet: 'large' }).size, 10);
  assert.equal(cfgOf({ size: 6, fleet: 'small' }).size, 6);
  const z = cfgOf({ fleet: 'custom', n1: 0, n2: 0, n3: 0, n4: 0, n5: 0, n6: 0 });
  assert.equal(fleetOf(z).length >= 1, true, 'eine eigene Flotte hat mindestens ein Schiff');
  const big = cfgOf({ fleet: 'custom', n1: 4, n2: 4, n3: 4, n4: 4, n5: 4, n6: 4, size: 6 });
  assert.equal(big.size, 14);
  assert.ok(fleetOf(big).reduce((a, b) => a + b, 0) <= Math.floor(0.35 * 196));
});

test('Bereinigung ist stabil und jede bereinigte Konfiguration lässt sich sicher platzieren', () => {
  const rng = seeded(11);
  const rand = (a, b) => a + Math.floor(rng() * (b - a + 1));
  for (let k = 0; k < 150; k++) {
    const input = {
      size: rand(3, 16), fleet: ['classic', 'small', 'large', 'custom'][rand(0, 3)], touch: rng() < 0.5,
      n1: rand(0, 5), n2: rand(0, 5), n3: rand(0, 5), n4: rand(0, 5), n5: rand(0, 5), n6: rand(0, 5),
    };
    const c = schiffe.sanitize(input);
    assert.deepEqual(schiffe.sanitize(c), c, 'idempotent: ' + JSON.stringify(input));
    const lens = fleetOf(c);
    assert.ok(lens.length >= 1);
    assert.ok(fleetFits(c.size, c.touch, lens), 'passt: ' + JSON.stringify(c));
    for (let s = 0; s < 3; s++) {
      const ships = autoPlace(c, seeded(s + 1));
      assert.ok(checkFleet(c, ships).ok, 'autoPlace gültig: ' + JSON.stringify(c));
    }
  }
});

test('Spiel ist in der Registry fertig eingetragen', () => {
  assert.ok(GAMES.includes(schiffe));
  assert.equal(getGame('schiffe'), schiffe);
  assert.equal(SOON.some((g) => g.id === 'schiffe'), false);
  assert.equal(schiffe.soon, undefined);
  assert.deepEqual(schiffe.players(cfgOf({ players: 3 })), { min: 3, max: 3 });
});

// ------------------------------------------------------------ Regeln

test('Flottenprüfung: Anzahl, Längen, Feldgrenzen, Überlappung, Berührung', () => {
  const cfg = cfgOf();
  assert.ok(checkFleet(cfg, HF).ok);
  assert.ok(checkFleet(cfg, VF).ok);
  const bad = (ships, re) => { const r = checkFleet(cfg, ships); assert.equal(r.ok, false); assert.match(r.error, re); };
  bad(HF.slice(1), /Anzahl/);
  bad('x', /Anzahl/);
  bad(HF.map((s, i) => (i === 0 ? { ...s, len: 6 } : s)), /längen/);
  bad(HF.map((s, i) => (i === 0 ? { ...s, c: 6 } : s)), /nicht ganz im Feld/);
  bad(HF.map((s, i) => (i === 0 ? { ...s, r: -1 } : s)), /nicht ganz im Feld/);
  bad(HF.map((s, i) => (i === 1 ? { ...s, r: 0 } : s)), /übereinander/);
  bad(HF.map((s, i) => (i === 1 ? { ...s, r: 1 } : s)), /berühren/);
  bad(HF.map((s, i) => (i === 1 ? { ...s, r: 1, c: 5 } : s)), /berühren/, 'auch schräg');
  bad(HF.map((s, i) => (i === 0 ? { ...s, dir: 'x' } : s)), /Ungültig/);
  bad(HF.map((s, i) => (i === 0 ? { ...s, r: 0.5 } : s)), /Ungültig/);
  bad([null, ...HF.slice(1)], /Ungültig/);
  // mit erlaubter Berührung geht es
  const touchy = cfgOf({ touch: true });
  assert.ok(checkFleet(touchy, HF.map((s, i) => (i === 1 ? { ...s, r: 1 } : s))).ok);
  assert.equal(checkFleet(touchy, HF.map((s, i) => (i === 1 ? { ...s, r: 0 } : s))).ok, false, 'Überlappen bleibt verboten');
  // bereinigte Kopien: keine fremden Felder
  const r = checkFleet(cfg, HF.map((s) => ({ ...s, extra: 1, hits: 9 })));
  assert.deepEqual(r.ships, HF);
});

test('placeError und ringCells', () => {
  assert.equal(placeError(10, false, HF.slice(0, 1), { r: 2, c: 0, len: 4, dir: 'h' }), null);
  assert.match(placeError(10, false, HF.slice(0, 1), { r: 1, c: 0, len: 4, dir: 'h' }), /berühren/);
  assert.equal(placeError(10, true, HF.slice(0, 1), { r: 1, c: 0, len: 4, dir: 'h' }), null);
  assert.deepEqual(ringCells(10, { r: 0, c: 0, len: 2, dir: 'h' }).sort((a, b) => a - b), [2, 10, 11, 12], 'in der Ecke: vier Nachbarfelder');
  assert.equal(ringCells(10, { r: 4, c: 4, len: 3, dir: 'v' }).length, 3 * 5 - 3, 'frei stehend: 3 x 5 Felder ohne das Schiff');
});

test('Automatisches Platzieren ist gültig und hängt nur von der Zufallsquelle ab', () => {
  for (const o of [{}, { touch: true }, { fleet: 'large', size: 10 }, { fleet: 'small', size: 6 }, { fleet: 'large', size: 14 }]) {
    const cfg = cfgOf(o);
    for (let s = 1; s <= 60; s++) assert.ok(checkFleet(cfg, autoPlace(cfg, seeded(s))).ok, JSON.stringify(o) + ' Seed ' + s);
    assert.deepEqual(autoPlace(cfg, seeded(5)), autoPlace(cfg, seeded(5)));
  }
  // Auch mit einer ungünstigen Zufallsquelle (immer dieselbe Zahl) wird die feste Suche gültig fertig
  for (const fixed of [0, 0.999999]) {
    const cfg = cfgOf({ fleet: 'large', size: 10 });
    assert.ok(checkFleet(cfg, autoPlace(cfg, () => fixed)).ok);
  }
});

// ------------------------------------------------------------ Engine: Platzieren

test('Platzieren: Bereitmeldung wird geprüft, Zurücknehmen geht nur solange nicht alle bereit sind', () => {
  const e = engine({}, 3);
  assert.equal(e.phase, 'place');
  assert.deepEqual(e.awaiting(), ['p1', 'p2', 'p3']);
  assert.equal(e.act('p1', { t: 'ready', ships: HF.slice(1) }).ok, false);
  assert.equal(e.act('p1', { t: 'shoot', target: 'p2', r: 0, c: 0 }).ok, false, 'schießen geht erst im Kampf');
  assert.equal(e.act('p1', { t: 'unready' }).ok, false, 'nichts zurückzunehmen');
  assert.ok(e.act('p1', { t: 'ready', ships: HF }).ok);
  assert.equal(e.act('p1', { t: 'ready', ships: HF }).ok, false, 'doppelt bereit');
  assert.deepEqual(e.awaiting(), ['p2', 'p3']);
  assert.deepEqual(e.view('p2').ready, { p1: true, p2: false, p3: false });
  assert.ok(e.act('p1', { t: 'unready' }).ok);
  assert.deepEqual(e.awaiting(), ['p1', 'p2', 'p3']);
  assert.ok(e.act('p1', { t: 'ready', ships: VF }).ok, 'neue Lage nach dem Zurücknehmen');
  assert.ok(e.act('p2', { t: 'ready', ships: HF }).ok);
  assert.equal(e.phase, 'place');
  assert.ok(e.act('p3', { t: 'ready', ships: HF }).ok);
  assert.equal(e.phase, 'battle');
  assert.equal(e.act('p3', { t: 'unready' }).ok, false, 'im Kampf nicht mehr');
  assert.equal(e.act('zz', { t: 'ready', ships: HF }).ok, false, 'Zuschauer');
});

test('Zufällig platzieren und Bots: sofort bereit', () => {
  const e = engine({ placement: 'auto' }, 3);
  assert.equal(e.phase, 'battle');
  for (const id of ['p1', 'p2', 'p3']) assert.ok(checkFleet(e.cfg, e.view(id).mine.ships).ok);
  const e2 = schiffe.createEngine(cfgOf(), seats(3, 2), seeded(3));
  assert.deepEqual(e2.awaiting(), ['p1'], 'nur der Mensch muss platzieren');
  assert.ok(e2.view('p2').mine, 'Bots haben schon platziert');
  assert.ok(e2.act('p1', { t: 'ready', ships: HF }).ok);
  assert.equal(e2.phase, 'battle');
});

test('Eine Runde bekommt eine eigene Kennung', () => {
  assert.notEqual(engine().view('p1').roundId, engine().view('p1').roundId);
});

test('Wer nicht bereit ist und durch einen Bot ersetzt wird, platziert über den Bot', () => {
  const e = engine({}, 2);
  const a = chooseAction(e, 'p1', 'schwer', { rng: seeded(2) });
  assert.equal(a.t, 'ready');
  assert.ok(e.act('p1', a).ok);
});

// ------------------------------------------------------------ Engine: Kampf

test('Schuss: Wasser, Treffer, Versenkt – mit und ohne Versenkt-Meldung', () => {
  for (const sunkInfo of [true, false]) {
    const e = started({ sunkInfo });
    assert.deepEqual(e.awaiting(), ['p1']);
    assert.ok(shoot(e, 'p1', 'p2', 0, 8).ok); // Treffer auf das 2er-Schiff in Spalte 8
    let v = e.view('p2');
    assert.equal(v.last.res, 'hit');
    assert.equal(v.fields[1].grid[0][8], 'x');
    assert.deepEqual(e.awaiting(), ['p2'], 'ein Schuss pro Zug, auch nach Treffer');
    assert.ok(shoot(e, 'p2', 'p1', 9, 9).ok);
    assert.equal(e.view('p1').last.res, 'water');
    assert.equal(e.view('p1').fields[0].grid[9][9], 'o');
    assert.ok(shoot(e, 'p1', 'p2', 1, 8).ok);
    v = e.view('p1');
    if (sunkInfo) {
      assert.equal(v.last.res, 'sunk');
      assert.equal(v.last.len, 2);
      assert.equal(v.fields[1].grid[0][8], 's');
      assert.deepEqual(v.fields[1].sunk, [{ r: 0, c: 8, len: 2, dir: 'v' }]);
      assert.equal(v.fields[1].left, 4);
    } else {
      assert.equal(v.last.res, 'hit', 'versenkt wird nicht verraten');
      assert.equal(v.last.len, 0);
      assert.equal(v.fields[1].grid[0][8], 'x');
      assert.deepEqual(v.fields[1].sunk, []);
      assert.equal(v.fields[1].left, null);
    }
  }
});

test('Ungültige Schüsse werden abgelehnt', () => {
  const e = started();
  assert.equal(shoot(e, 'p2', 'p1', 0, 0).ok, false, 'nicht dran');
  assert.equal(shoot(e, 'p1', 'p1', 0, 0).ok, false, 'auf sich selbst');
  assert.equal(shoot(e, 'p1', 'zz', 0, 0).ok, false, 'unbekanntes Ziel');
  assert.equal(shoot(e, 'zz', 'p2', 0, 0).ok, false, 'Zuschauer');
  for (const [r, c] of [[-1, 0], [0, -1], [10, 0], [0, 10], [0.5, 1], ['1', 1], [NaN, 0], [1e9, 1e9]]) assert.equal(shoot(e, 'p1', 'p2', r, c).ok, false, String([r, c]));
  assert.ok(shoot(e, 'p1', 'p2', 5, 5).ok);
  assert.ok(shoot(e, 'p2', 'p1', 5, 5).ok);
  assert.equal(shoot(e, 'p1', 'p2', 5, 5).ok, false, 'schon beschossen');
  assert.equal(e.act('p1', { t: 'ready', ships: HF }).ok, false, 'Flotte steht schon');
});

test('Eingaben mit falschen Typen werfen nie', () => {
  const e = engine({}, 2);
  const junk = [null, undefined, 5, 'x', [], {}, { t: 5 }, { t: 'shoot' }, { t: 'shoot', target: {}, r: {}, c: [] }, { t: 'ready' }, { t: 'ready', ships: {} },
    { t: 'ready', ships: [[], [], [], [], []] }, { t: 'ready', ships: new Array(1e6) }, { t: 'ready', ships: HF.map(() => ({ r: Infinity, c: 1e308, len: '5', dir: 'h' })) },
    { t: 'ready', ships: HF.map((s) => ({ ...s, len: 1e9 })) }, { t: '__proto__' }, JSON.parse('{"t":"ready","ships":[{"__proto__":{"r":1}}]}')];
  for (const a of junk) assert.equal(e.act('p1', a).ok, false, JSON.stringify(a)?.slice(0, 40));
  for (const id of [null, undefined, 3, {}, '__proto__']) assert.equal(e.act(id, { t: 'unready' }).ok, false);
  const f = started();
  for (const a of junk) assert.equal(f.act('p1', a).ok, false);
  assert.ok(shoot(f, 'p1', 'p2', 0, 0).ok, 'danach läuft das Spiel normal weiter');
});

test('Nach einem Treffer nochmal: Treffer und Versenkt geben einen weiteren Schuss, Wasser nicht', () => {
  const e = started({ shots: 'again' });
  assert.ok(shoot(e, 'p1', 'p2', 0, 8).ok);
  assert.deepEqual(e.awaiting(), ['p1'], 'Treffer');
  assert.ok(shoot(e, 'p1', 'p2', 1, 8).ok);
  assert.deepEqual(e.awaiting(), ['p1'], 'Versenkt');
  assert.ok(shoot(e, 'p1', 'p2', 9, 9).ok);
  assert.deepEqual(e.awaiting(), ['p2'], 'Wasser');
  assert.equal(e.view('p2').shotsLeft, 1);
});

test('Salve: so viele Schüsse wie Schiffe, beim Beginn des Zuges gezählt', () => {
  const e = started({ shots: 'salvo' });
  assert.equal(e.view('p1').shotsLeft, 5);
  for (let k = 0; k < 5; k++) {
    assert.deepEqual(e.awaiting(), ['p1'], 'Schuss ' + (k + 1));
    assert.equal(e.view('p1').shotsLeft, 5 - k);
    assert.ok(shoot(e, 'p1', 'p2', 9, k).ok);
  }
  assert.deepEqual(e.awaiting(), ['p2']);
  assert.equal(e.view('p2').shotsLeft, 5);
  // p2 versenkt das 2er-Schiff von p1 mitten in der Salve; erst die nächste Salve von p1 wird kürzer
  for (const [r, c] of [[8, 0], [8, 1], [9, 0], [9, 1], [9, 2]]) assert.ok(shoot(e, 'p2', 'p1', r, c).ok);
  assert.deepEqual(e.awaiting(), ['p1']);
  assert.equal(e.view('p1').shotsLeft, 4);
});

test('Mehrere Spieler: Ausgeschiedene werden übersprungen, der letzte Überlebende gewinnt', () => {
  const o = { fleet: 'custom', n1: 0, n2: 1, n3: 0, n4: 0, n5: 0, n6: 0, size: 6, players: 3 };
  const e = engine(o, 3);
  const one = [{ r: 0, c: 0, len: 2, dir: 'h' }];
  for (const id of ['p1', 'p2', 'p3']) assert.ok(e.act(id, { t: 'ready', ships: one }).ok);
  assert.ok(shoot(e, 'p1', 'p2', 0, 0).ok);
  assert.ok(shoot(e, 'p2', 'p1', 5, 5).ok);
  assert.ok(shoot(e, 'p3', 'p1', 5, 4).ok);
  assert.ok(shoot(e, 'p1', 'p2', 0, 1).ok);
  let v = e.view('p3');
  assert.equal(v.seats[1].out, true);
  assert.equal(v.last.out, true);
  assert.deepEqual(e.awaiting(), ['p3'], 'p2 ist ausgeschieden und wird übersprungen');
  assert.equal(e.act('p2', { t: 'shoot', target: 'p1', r: 4, c: 4 }).ok, false, 'Ausgeschiedene schießen nicht');
  assert.ok(shoot(e, 'p3', 'p1', 0, 0).ok);
  assert.deepEqual(e.awaiting(), ['p1']);
  assert.equal(shoot(e, 'p1', 'p2', 3, 3).ok, false, 'auf eine versenkte Flotte darf man nicht schießen');
  assert.ok(shoot(e, 'p1', 'p3', 5, 5).ok);
  assert.deepEqual(e.awaiting(), ['p3'], 'wieder p3: p2 wird übersprungen');
  assert.equal(e.result(), null);
  assert.ok(shoot(e, 'p3', 'p1', 0, 1).ok);
  const res = e.result();
  assert.deepEqual(res.winners, ['p3']);
  assert.equal(res.draw, false);
  assert.deepEqual(e.awaiting(), []);
  assert.equal(shoot(e, 'p3', 'p1', 3, 3).ok, false, 'nach dem Ende');
  v = e.view('p1');
  assert.equal(v.phase, 'over');
  assert.deepEqual(v.outcome.winners, ['p3']);
});

test('Komplette Partie zu zweit', () => {
  const e = started();
  const targets = cellsOf(VF);
  const water = [...Array(10).keys()].map((c) => [9, c]).concat([...Array(10).keys()].map((c) => [1, c]));
  targets.forEach(([r, c], k) => {
    assert.equal(e.result(), null);
    assert.ok(shoot(e, 'p1', 'p2', r, c).ok);
    if (k < targets.length - 1) assert.ok(shoot(e, 'p2', 'p1', water[k][0], water[k][1]).ok);
  });
  assert.deepEqual(e.result().winners, ['p1']);
  assert.deepEqual(e.view('p2').outcome.winners, ['p1']);
});

// ------------------------------------------------------------ Zeit

test('Zeit zum Platzieren: wer nicht fertig ist, wird zufällig platziert', () => {
  let now = 1000;
  const e = engine({ placeTime: 30 }, 3, seeded(4), () => now);
  assert.ok(e.act('p1', { t: 'ready', ships: HF }).ok);
  assert.deepEqual(e.view('p1').timer, { left: 30000, total: 30000 });
  now += 29999;
  assert.equal(e.tick(now), false);
  assert.equal(e.phase, 'place');
  now += 1;
  assert.equal(e.tick(now), true);
  assert.equal(e.phase, 'battle');
  assert.deepEqual(e.view('p1').mine.ships.map(({ sunk, ...s }) => s), HF, 'wer fertig war, behält seine Flotte');
  for (const id of ['p2', 'p3']) assert.ok(checkFleet(e.cfg, e.view(id).mine.ships).ok);
  assert.equal(e.view('p1').timer, null, 'ohne Zugzeit kein Zähler');
});

test('Zugzeit: zufälliger Schuss oder verfallender Zug', () => {
  let now = 0;
  const e = started({ timer: 10, onTimeout: 'random' }, 2, seeded(9), () => now);
  assert.deepEqual(e.view('p1').timer, { left: 10000, total: 10000 });
  now = 9999;
  assert.equal(e.tick(now), false);
  now = 10000;
  assert.equal(e.tick(now), true);
  const v = e.view('p1');
  assert.equal(v.last.by, 0);
  assert.equal(v.last.auto, true);
  assert.deepEqual(e.awaiting(), ['p2']);
  assert.deepEqual(e.view('p2').timer, { left: 10000, total: 10000 }, 'neue Zugzeit für den Nächsten');

  now = 0;
  const f = started({ timer: 10, onTimeout: 'pass' }, 2, seeded(9), () => now);
  now = 10000;
  assert.equal(f.tick(now), true);
  assert.equal(f.view('p1').last, null, 'es fällt kein Schuss');
  assert.equal(f.view('p1').lapse, 0);
  assert.deepEqual(f.awaiting(), ['p2']);
  assert.ok(shoot(f, 'p2', 'p1', 9, 9).ok);
  assert.equal(f.view('p1').lapse, -1, 'der nächste Schuss löscht die Meldung');
});

test('Zugzeit in der Salve gilt je Schuss, der Zufallsschuss gilt der Reihe nach', () => {
  let now = 0;
  const e = started({ timer: 5, shots: 'salvo' }, 2, seeded(5), () => now);
  for (let k = 0; k < 5; k++) { now += 5000; assert.equal(e.tick(now), true); }
  assert.deepEqual(e.awaiting(), ['p2']);
  assert.equal(e.view('p2').shotsLeft, 5);
});

// ------------------------------------------------------------ Geheimnis

test('Die Lage der Schiffe bleibt geheim: fremde Sichten hängen nicht von ihr ab', () => {
  const build = (fleet2) => {
    const e = engine({ players: 3 }, 3);
    assert.ok(e.act('p1', { t: 'ready', ships: HF }).ok);
    assert.ok(e.act('p2', { t: 'ready', ships: fleet2 }).ok);
    return e;
  };
  // Die Rundenkennung ist je Engine verschieden und kein Geheimnis; alles andere muss gleich sein
  const same = (a, b, msg) => assert.deepEqual({ ...a, roundId: 0 }, { ...b, roundId: 0 }, msg);
  const alt = autoPlace(cfgOf(), seeded(99));
  const e1 = build(VF);
  const e2 = build(alt);
  for (const id of ['p1', 'p3', 'zuschauer']) same(e1.view(id), e2.view(id), 'Platzieren, Sicht von ' + id);
  assert.notDeepEqual({ ...e1.view('p2'), roundId: 0 }, { ...e2.view('p2'), roundId: 0 }, 'der Besitzer sieht seine Flotte');
  assert.ok(e1.act('p3', { t: 'ready', ships: HF }).ok);
  assert.ok(e2.act('p3', { t: 'ready', ships: HF }).ok);
  // p1 schießt auf ein Feld, das in beiden Flotten Wasser ist
  const occupied = new Set([...cellsOf(VF), ...cellsOf(alt)].map(([r, c]) => r * 10 + c));
  const free = [...Array(100).keys()].find((i) => !occupied.has(i));
  assert.ok(shoot(e1, 'p1', 'p2', Math.floor(free / 10), free % 10).ok);
  assert.ok(shoot(e2, 'p1', 'p2', Math.floor(free / 10), free % 10).ok);
  for (const id of ['p1', 'p3', 'zuschauer']) same(e1.view(id), e2.view(id), 'Kampf, Sicht von ' + id);
  const spec = e1.view('zuschauer');
  assert.equal(spec.you, -1);
  assert.equal(spec.mine, null);
  assert.equal(spec.fleets, null);
  assert.equal(e1.view('p1').fleets, null);
  assert.deepEqual(e1.view('p1').mine.ships.map(({ sunk, ...s }) => s), HF, 'nur die eigene Flotte');
});

test('Am Ende werden alle Flotten aufgedeckt', () => {
  const e = started();
  const targets = cellsOf(VF);
  targets.forEach(([r, c], k) => {
    shoot(e, 'p1', 'p2', r, c);
    if (k < targets.length - 1) shoot(e, 'p2', 'p1', k < 10 ? 9 : 1, k < 10 ? k : k - 10);
  });
  assert.equal(e.phase, 'over');
  for (const id of ['p1', 'p2', 'zuschauer']) assert.deepEqual(e.view(id).fleets, [HF, VF]);
});

// ------------------------------------------------------------ Bots

/** Engine, die nur view/cfg/rng herausgibt: ein Bot, der an die Flotten der Gegner wollte, würde hier scheitern. */
function blind(e) {
  const allowed = { view: e.view.bind(e), cfg: e.cfg, rng: e.rng };
  return new Proxy(e, { get(t, k) { if (k in allowed) return allowed[k]; throw new Error('Bot greift auf ' + String(k) + ' zu'); } });
}

function playAll(o, n, diffs, seed) {
  const rng = seeded(seed);
  const cfg = cfgOf({ placement: 'auto', ...o, players: n });
  const e = schiffe.createEngine(cfg, seats(n, n), rng);
  let steps = 0;
  while (!e.result()) {
    const id = e.awaiting()[0];
    const idx = Number(id.slice(1)) - 1;
    const a = schiffe.botAct(blind(e), id, diffs[idx % diffs.length], { rng });
    const r = e.act(id, a);
    assert.ok(r.ok, `${id} ${JSON.stringify(a)}: ${r.error}`);
    assert.ok(++steps <= n * cfg.size * cfg.size, 'Spiel endet');
  }
  return e;
}

test('Bots spielen jede Konfiguration zu Ende, ohne die Flotten der Gegner zu sehen', () => {
  let seed = 1;
  for (const shots of ['one', 'again', 'salvo']) {
    for (const sunkInfo of [true, false]) {
      for (const touch of [false, true]) {
        for (const n of [2, 3, 4]) {
          const e = playAll({ shots, sunkInfo, touch, size: n === 4 ? 12 : 10 }, n, ['leicht', 'mittel', 'schwer', 'schwer'], seed++);
          assert.equal(e.result().winners.length, 1);
        }
      }
    }
  }
  playAll({ fleet: 'large', size: 14, players: 4 }, 4, ['schwer'], 77);
  playAll({ fleet: 'small', size: 6, touch: true }, 2, ['schwer', 'mittel'], 78);
});

test('Bots platzieren gültig, auch wenn sie erst im Platzieren eingewechselt werden', () => {
  for (const diff of ['leicht', 'mittel', 'schwer']) {
    const e = engine({ touch: diff === 'schwer' }, 2);
    const a = schiffe.botAct(blind(e), 'p1', diff, {});
    assert.equal(a.t, 'ready');
    assert.ok(e.act('p1', a).ok);
  }
});

test('Ein Bot rechnet auch bei vielen Gegnern und großem Feld schnell genug', () => {
  const rng = seeded(21);
  const cfg = cfgOf({ placement: 'auto', size: 14, fleet: 'large', players: 4 });
  const e = schiffe.createEngine(cfg, seats(4, 4), rng);
  let worst = 0;
  for (let k = 0; k < 40 && !e.result(); k++) {
    const id = e.awaiting()[0];
    const t0 = performance.now();
    const a = schiffe.botAct(e, id, 'schwer', { rng });
    worst = Math.max(worst, performance.now() - t0);
    assert.ok(e.act(id, a).ok);
  }
  assert.ok(worst < 400, 'längster Zug ' + worst.toFixed(0) + ' ms');
});

/** Wie viele Schüsse braucht ein Schütze, bis die Flotte des anderen versenkt ist? (Der andere kommt nie zum Zug.) */
function solitaire(pickAction, o, seed) {
  const rng = seeded(seed);
  const e = schiffe.createEngine(cfgOf({ placement: 'auto', ...o }), seats(2, 2), rng);
  let shots = 0;
  while (!e.result()) {
    e.turn = 0; // Test-Eingriff: Sitz 1 schießt immer weiter
    e.shotsLeft = 1;
    assert.ok(e.act('p1', pickAction(e, rng)).ok);
    shots++;
  }
  return shots;
}
const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
const randomShot = (e, rng) => {
  const free = [];
  e.p[1].shot.forEach((v, i) => { if (v === 0) free.push(i); });
  const i = free[Math.floor(rng() * free.length)];
  return { t: 'shoot', target: 'p2', r: Math.floor(i / e.n), c: i % e.n };
};

test('Die Bot-Stärken sind spürbar gestaffelt', () => {
  const N = 60;
  for (const o of [{}, { sunkInfo: false }, { touch: true }]) {
    const avg = (pick) => mean(Array.from({ length: N }, (_, k) => solitaire(pick, o, 1000 + k * 37)));
    const rand = avg(randomShot);
    const [leicht, mittel, schwer] = ['leicht', 'mittel', 'schwer'].map((d) => avg((e, rng) => chooseAction(blind(e), 'p1', d, { rng })));
    const info = JSON.stringify(o) + ` zufällig ${rand.toFixed(1)}, leicht ${leicht.toFixed(1)}, mittel ${mittel.toFixed(1)}, schwer ${schwer.toFixed(1)}`;
    assert.ok(schwer < 0.6 * rand, 'schwer braucht deutlich weniger Schüsse als Zufall: ' + info);
    assert.ok(mittel < 0.75 * rand, 'mittel ist klar besser als Zufall: ' + info);
    assert.ok(schwer < mittel + 1, 'mittel ist nicht stärker als schwer: ' + info);
    assert.ok(Math.abs(leicht - rand) < 0.1 * rand, 'leicht schießt wie der Zufall: ' + info);
    if (!o.touch) assert.ok(schwer < mittel - 2, 'schwer ist besser als mittel: ' + info);
  }
});

/** Wie viele von N Partien gewinnt Stufe "stark" gegen Stufe "schwach"? (Wer beginnt, wechselt.) */
function duel(strong, weak, N, o = {}) {
  let wins = 0;
  for (let k = 0; k < N; k++) {
    const rng = seeded(500 + k);
    const e = schiffe.createEngine(cfgOf({ placement: 'auto', first: k % 2 ? 'lobby' : 'random', ...o }), seats(2, 2), rng);
    while (!e.result()) {
      const id = e.awaiting()[0];
      assert.ok(e.act(id, schiffe.botAct(blind(e), id, id === 'p1' ? strong : weak, { rng })).ok);
    }
    if (e.result().winners[0] === 'p1') wins++;
  }
  return wins;
}

test('Stärkere Bots gewinnen die Mehrzahl der Partien', () => {
  const N = 30;
  const a = duel('schwer', 'leicht', N);
  const b = duel('mittel', 'leicht', N);
  const c = duel('schwer', 'mittel', N);
  assert.ok(a >= 28, 'schwer gegen leicht: ' + a + ' von ' + N);
  assert.ok(b >= 27, 'mittel gegen leicht: ' + b + ' von ' + N);
  assert.ok(c >= 17, 'schwer gegen mittel: ' + c + ' von ' + N);
});

test('Ein Bot nutzt Treffer: Nach einem Treffer schießt er nebenan, nach zwei in einer Reihe in der Reihe weiter', () => {
  const e = started({ placement: 'manual' });
  assert.ok(shoot(e, 'p1', 'p2', 2, 0).ok); // Treffer
  assert.ok(shoot(e, 'p2', 'p1', 9, 9).ok);
  for (const diff of ['mittel', 'schwer']) {
    const a = chooseAction(blind(e), 'p1', diff, { rng: seeded(3) });
    assert.equal(Math.abs(a.r - 2) + Math.abs(a.c - 0), 1, diff + ' schießt direkt neben den Treffer: ' + JSON.stringify(a));
  }
  assert.ok(shoot(e, 'p1', 'p2', 3, 0).ok); // zweiter Treffer darunter
  assert.ok(shoot(e, 'p2', 'p1', 9, 8).ok);
  for (const diff of ['mittel', 'schwer']) {
    const a = chooseAction(blind(e), 'p1', diff, { rng: seeded(3) });
    assert.equal(a.c, 0, diff + ' bleibt in der Spalte');
    assert.ok(a.r === 1 || a.r === 4, diff + ' verlängert die Reihe');
  }
});

// ------------------------------------------------------------ Optionen, Wiederverbinden, Übernahme, Fuzz

test('sanitize verträgt jeden Unsinn, wirft nie und bleibt stabil', () => {
  const junk = [null, undefined, 5, 'x', true, [], [1, 2], {}, { size: {} }, { size: '9', fleet: ['classic'] }, { size: NaN, players: Infinity, timer: -Infinity },
    JSON.parse('{"__proto__":{"size":3},"size":"abc","n2":null,"touch":[]}'), { fleet: 'custom', n1: 'x', n2: -4, n6: 99 }, { fleet: 'constructor', shots: 'toString' }];
  for (const input of junk) {
    const c = schiffe.sanitize(input);
    assert.deepEqual(Object.keys(c).sort(), SCHEMA.map((f) => f.key).sort());
    assert.deepEqual(schiffe.sanitize(c), c, 'idempotent');
    assert.ok(checkFleet(c, autoPlace(c, seeded(1))).ok);
  }
});

test('Optionen wirken: Feldgröße, Flotte, eigene Flotte, Wer beginnt, Platzierung', () => {
  assert.equal(engine({ size: 7, fleet: 'small' }).view('p1').fields[0].grid.length, 7);
  assert.deepEqual(engine({ fleet: 'large' }).view('p1').fleet, FLEETS.large);
  assert.deepEqual(engine({ fleet: 'custom', n1: 1, n2: 0, n3: 0, n4: 0, n5: 0, n6: 2 }).view('p1').fleet, [6, 6, 1]);
  // wer beginnt: "random" folgt der Zufallsquelle, "lobby" nimmt den ersten Platz
  const turnOf = (first, rng) => started({ first, players: 3 }, 3, rng).view('p1').turn;
  assert.equal(turnOf('lobby', () => 0.99), 0);
  assert.equal(turnOf('random', () => 0.99), 2);
  assert.equal(turnOf('random', () => 0), 0);
  assert.equal(turnOf('random', () => 0.5), 1);
  assert.equal(engine({ placement: 'manual' }).phase, 'place');
  assert.equal(engine({ placement: 'auto' }).phase, 'battle');
  assert.equal(engine({ touch: true }).view('p1').touch, true);
});

test('Automatisches Platzieren gelingt für alle Feldgrößen, Flotten und Berührungsregeln, auch für vier Flotten', () => {
  for (let size = 6; size <= 14; size++) {
    for (const fleet of ['classic', 'small', 'large']) {
      for (const touch of [false, true]) {
        const cfg = cfgOf({ size, fleet, touch });
        const label = JSON.stringify({ size, fleet, touch, echteGröße: cfg.size });
        for (let k = 1; k <= 25; k++) assert.ok(checkFleet(cfg, autoPlace(cfg, seeded(k * 13 + size))).ok, label);
        const e = schiffe.createEngine({ ...cfg, placement: 'auto', players: 4 }, seats(4), seeded(size));
        for (const id of ['p1', 'p2', 'p3', 'p4']) assert.ok(checkFleet(e.cfg, e.view(id).mine.ships).ok, label + ' ' + id);
      }
    }
  }
});

test('Wiederverbinden: Sichten mitten im Spiel sind reines JSON, klein und jederzeit neu berechenbar', () => {
  const cfg = { size: 14, fleet: 'large', players: 4, placement: 'auto', shots: 'again' };
  const rng = seeded(8);
  const e = schiffe.createEngine(cfgOf(cfg), seats(4, 4), rng);
  for (let k = 0; k < 120 && !e.result(); k++) {
    const id = e.awaiting()[0];
    assert.ok(e.act(id, schiffe.botAct(blind(e), id, 'mittel', { rng })).ok);
  }
  for (const id of ['p1', 'p2', 'p3', 'p4', 'zuschauer']) {
    const v = e.view(id);
    assert.deepEqual(e.view(id), v, 'zweimal abgefragt, gleiche Sicht');
    assert.deepEqual(JSON.parse(JSON.stringify(v)), v, 'reines JSON ohne undefined, Map, Set');
    assert.ok(JSON.stringify(v).length < 12000, 'klein: ' + JSON.stringify(v).length + ' Zeichen');
    assert.equal(v.fields.length, 4);
    for (const f of v.fields) assert.ok(f.grid.length <= 14 && f.grid.every((row) => row.length <= 14));
  }
});

test('Kein Leck: In fremden Sichten steht vor dem Ende keine Schiffslage (JSON-Suche)', () => {
  for (const sunkInfo of [false, true]) {
    const e = started({ sunkInfo, players: 3 }, 3);
    assert.ok(shoot(e, 'p1', 'p2', 0, 0).ok); // Treffer
    assert.ok(shoot(e, 'p2', 'p3', 9, 9).ok);
    assert.ok(shoot(e, 'p3', 'p1', 9, 9).ok);
    const spy = JSON.stringify(e.view('zuschauer'));
    assert.doesNotMatch(spy, /"ships"|"dir"|"hits"|"fleets":\[/, 'Zuschauer, sunkInfo ' + sunkInfo);
    for (const id of ['p1', 'p2', 'p3']) {
      const { mine, ...rest } = e.view(id);
      assert.doesNotMatch(JSON.stringify(rest), /"ships"|"dir"|"hits"|"fleets":\[/, id + ', sunkInfo ' + sunkInfo);
    }
    // ein einzelner Treffer verrät nur dieses Feld
    assert.equal(e.view('p3').fields[1].grid.join('').split('x').length - 1, 1);
  }
  const f = started();
  assert.doesNotMatch(JSON.stringify(f.view('p1')).replace(JSON.stringify(f.view('p1').mine), ''), /"dir"/);
});

test('Bot-Übernahme mitten im Spiel: seat.bot = true genügt, der Bot spielt mit dem Spielstand weiter', () => {
  const list = seats(3);
  const e = schiffe.createEngine(cfgOf({ players: 3 }), list, seeded(1));
  assert.ok(e.act('p1', { t: 'ready', ships: HF }).ok);
  list[1].bot = true; // p2 wird beim Platzieren übernommen
  assert.equal(e.view('p1').seats[1].bot, true, 'die Sicht liest das Sitzobjekt frisch');
  assert.ok(e.awaiting().includes('p2'));
  assert.ok(e.act('p2', schiffe.botAct(blind(e), 'p2', 'mittel', {})).ok);
  assert.ok(e.act('p3', { t: 'ready', ships: VF }).ok);
  assert.equal(e.phase, 'battle');
  const first = e.turn;
  list[first].bot = true; // der Spieler am Zug wird mitten in der Schlacht übernommen
  for (const diff of ['leicht', 'mittel', 'schwer']) {
    const a = schiffe.botAct(blind(e), e.seats[first].id, diff, { rng: seeded(4) });
    assert.equal(a.t, 'shoot');
    assert.notEqual(a.target, e.seats[first].id);
  }
  let guard = 0;
  while (!e.result()) {
    assert.ok(++guard < 400);
    const id = e.awaiting()[0];
    list[Number(id.slice(1)) - 1].bot = true;
    assert.ok(e.act(id, schiffe.botAct(blind(e), id, 'schwer', { rng: seeded(guard) })).ok);
  }
  assert.equal(e.result().winners.length, 1);
});

test('Fuzz: viele Partien mit zufälligen Konfigurationen, 2 bis 4 Spielern und gemischten Bot-Stufen laufen sauber zu Ende', () => {
  const rng = seeded(2024);
  const rand = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const oneOf = (list) => list[rand(0, list.length - 1)];
  for (let g = 0; g < 40; g++) {
    const n = rand(2, 4);
    const cfg = cfgOf({
      size: rand(6, 14), fleet: oneOf(['classic', 'small', 'large', 'custom']), n1: rand(0, 4), n2: rand(0, 4), n3: rand(0, 4), n4: rand(0, 3), n5: rand(0, 2), n6: rand(0, 2),
      touch: rng() < 0.5, players: n, shots: oneOf(['one', 'again', 'salvo']), sunkInfo: rng() < 0.5, placement: oneOf(['manual', 'auto']),
      placeTime: oneOf([0, 15, 30]), first: oneOf(['random', 'lobby']), timer: oneOf([0, 0, 5, 10]), onTimeout: oneOf(['random', 'pass']),
    });
    const label = JSON.stringify(cfg);
    let now = 0;
    const list = Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'S' + (i + 1), bot: false }));
    const diffs = list.map(() => oneOf(['leicht', 'mittel', 'schwer']));
    const e = schiffe.createEngine(cfg, list, seeded(g + 1), () => now);
    let steps = 0;
    while (!e.result()) {
      assert.ok(++steps <= n * cfg.size * cfg.size + 200, 'Endlosschleife? ' + label);
      if (rng() < 0.15) { now += rand(1, 20000); e.tick(now); }
      if (e.result()) break;
      const id = e.awaiting()[0];
      assert.ok(id, 'solange gespielt wird, wartet jemand: ' + label);
      const i = Number(id.slice(1)) - 1;
      list[i].bot = true; // Menschen werden nach und nach von Bots übernommen, auch beim Platzieren
      list[i].diff = diffs[i];
      const a = schiffe.botAct(blind(e), id, diffs[i], { rng });
      const r = e.act(id, a);
      assert.ok(r.ok, `${label}: ${JSON.stringify(a)}: ${r.error}`);
    }
    const res = e.result();
    assert.equal(res.winners.length, 1);
    assert.equal(res.draw, false);
    for (const id of list.map((x) => x.id)) {
      const v = e.view(id);
      assert.equal(v.phase, 'over');
      assert.equal(v.fleets.length, n);
      assert.ok(JSON.stringify(v).length < 30000, 'Sicht unter 30 KB');
    }
  }
});

test('Der schwere Bot rechnet nur mit den Schiffen, die noch schwimmen', () => {
  // Gegnerfeld 10 x 10, überall Wasser außer: eine Reihe aus 5 offenen Feldern (Zeile 0) und ein offener Block 3 x 3 (Zeilen 5 bis 7).
  // Das 5er-Schiff ist schon versenkt, übrig ist nur das 2er-Schiff. Der Block bietet viel mehr Lagen für ein 2er-Schiff als die Reihe.
  const rows = Array.from({ length: 10 }, (_, r) => Array.from({ length: 10 }, (__, c) => {
    if (r === 0 && c < 5) return '.';
    if (r >= 5 && r <= 7 && c >= 5 && c <= 7) return '.';
    if (r === 9 && c < 5) return 's';
    return 'o';
  }).join(''));
  const view = {
    phase: 'battle', size: 10, fleet: [5, 2], touch: true, sunkInfo: true, you: 0, turn: 0,
    seats: [{ id: 'p1', out: false }, { id: 'p2', out: false }],
    fields: [{ grid: rows.map((r) => '.'.repeat(r.length)), sunk: [], left: 2 }, { grid: rows, sunk: [{ r: 9, c: 0, len: 5, dir: 'h' }], left: 1 }],
  };
  const stub = { rng: seeded(1), view: () => view };
  assert.deepEqual(chooseAction(stub, 'p1', 'schwer', {}), { t: 'shoot', target: 'p2', r: 6, c: 6 }, 'Mitte des Blocks, nicht die lange Reihe');
});

// ------------------------------------------------------------ Einbindung in die Sitzung

class FakeNet extends Emitter {
  constructor() { super(); this.sent = []; this.session = null; }
  send(m) { this.sent.push(m); }
  setSession(s) { this.session = s; }
  clearSession() { this.session = null; }
}

function hostSession() {
  const net = new FakeNet();
  const s = new HostSession(net, 'Host');
  s.open();
  net.emit('created', { code: 'ABCD', id: 'h1', token: 't', name: 'Host' });
  s.setGame('schiffe');
  s.setHub('botDelay', 0);
  s.setHub('botLevel', 'schwer');
  return s;
}

function untilOver(s, ms = 20000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timeout: Partie nicht beendet')), ms);
    s.on('state', (v) => {
      if (v.outcome) { clearTimeout(timer); resolve(v); }
    });
    s.on('toast', (m) => { clearTimeout(timer); reject(new Error('Toast: ' + m)); });
  });
}

test('Sitzung: Mensch gegen Bot, der Mensch spielt über die Aktionen der Ansicht bis zum Ende', async () => {
  // Die Sitzordnung wird gemischt: der Mensch sitzt mal auf Platz 1, mal auf Platz 2
  const s = hostSession();
  try {
    const over = untilOver(s);
    s.on('state', (v) => {
      if (v.outcome) return;
      if (v.phase === 'place' && !v.ready.h1) {
        s.act({ t: 'ready', ships: autoPlace({ size: v.size, touch: v.touch, lens: v.fleet }, Math.random) });
      } else if (v.phase === 'battle' && v.turn === v.you) {
        const foe = v.seats.findIndex((x, i) => i !== v.you);
        const g = v.fields[foe].grid;
        for (let r = 0; r < v.size; r++) {
          const c = g[r].indexOf('.');
          if (c >= 0) { s.act({ t: 'shoot', target: v.seats[foe].id, r, c }); return; }
        }
      }
    });
    s.start();
    const v = await over;
    assert.equal(v.phase, 'over');
    assert.equal(v.fleets.length, 2);
  } finally {
    s.dispose();
  }
});

test('Sitzung: Wird der Mensch beim Platzieren durch einen Bot ersetzt, spielen die Bots die Partie zu Ende', async () => {
  const s = hostSession();
  try {
    const over = untilOver(s);
    s.start();
    assert.equal(s.view.phase, 'place');
    s.replaceWithBot('h1');
    const v = await over;
    assert.equal(v.phase, 'over');
  } finally {
    s.dispose();
  }
});
