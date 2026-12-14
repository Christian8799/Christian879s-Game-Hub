import test from 'node:test';
import assert from 'node:assert/strict';
import ttt from '../app/src/main/assets/www/js/games/tictactoe/index.js';
import { chooseMove } from '../app/src/main/assets/www/js/games/tictactoe/bot.js';

const seats = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'S' + (i + 1) }));
const cfgOf = (o = {}) => ttt.sanitize({ first: 'lobby', ...o });
const engine = (o = {}, n = 2, clock) => ttt.createEngine(cfgOf(o), seats(n), () => 0, clock);
const place = (e, id, r, c) => e.act(id, { t: 'place', r, c });
// Seeded RNG, damit Tests reproduzierbar sind
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

test('Reihe, Spalte, Diagonale und Gegendiagonale gewinnen', () => {
  const lines = [
    [[0, 0], [0, 1], [0, 2]], [[0, 1], [1, 1], [2, 1]], [[0, 0], [1, 1], [2, 2]], [[0, 2], [1, 1], [2, 0]],
  ];
  for (const line of lines) {
    const e = engine();
    const others = [[2, 2], [2, 1], [0, 2], [2, 2]].filter((o) => !line.some(([r, c]) => r === o[0] && c === o[1]));
    let oi = 0;
    for (let i = 0; i < 3; i++) {
      assert.ok(place(e, 'p1', ...line[i]).ok);
      if (i < 2) {
        let r;
        do { r = place(e, 'p2', ...others[oi++ % others.length]); } while (!r.ok);
      }
    }
    assert.deepEqual(e.result(), { winners: ['p1'], draw: false });
  }
});

test('Unentschieden, ungültige Züge und Zugreihenfolge', () => {
  const e = engine();
  assert.equal(place(e, 'p2', 0, 0).ok, false, 'falscher Spieler');
  assert.ok(place(e, 'p1', 0, 0).ok);
  assert.equal(place(e, 'p2', 0, 0).ok, false, 'belegt');
  assert.equal(place(e, 'p2', 9, 9).ok, false, 'außerhalb');
  assert.equal(e.act('p2', { t: 'nope' }).ok, false);
  assert.equal(e.act('zz', { t: 'place', r: 0, c: 1 }).ok, false, 'Zuschauer');
  // X O X / X O O / O X X
  const order = [[0, 1, 'p2'], [0, 2, 'p1'], [1, 1, 'p2'], [1, 0, 'p1'], [1, 2, 'p2'], [2, 1, 'p1'], [2, 0, 'p2'], [2, 2, 'p1']];
  for (const [r, c, id] of order) assert.ok(place(e, id, r, c).ok, `${r},${c}`);
  assert.deepEqual(e.result(), { winners: [], draw: true });
  assert.equal(place(e, 'p1', 0, 0).ok, false, 'nach Spielende');
});

test('Schwerkraft: Steine fallen, volle Spalte, vertikaler Sieg', () => {
  const e = engine({ size: 5, win: 4, gravity: true });
  assert.ok(place(e, 'p1', 0, 2).ok);
  assert.equal(e.s.cells[4 * 5 + 2], 0, 'landet unten');
  assert.ok(place(e, 'p2', 0, 3).ok);
  assert.ok(place(e, 'p1', 0, 2).ok);
  assert.ok(place(e, 'p2', 0, 3).ok);
  assert.ok(place(e, 'p1', 0, 2).ok);
  assert.ok(place(e, 'p2', 0, 3).ok);
  assert.ok(place(e, 'p1', 0, 2).ok);
  assert.deepEqual(e.result(), { winners: ['p1'], draw: false });
  const f = engine({ size: 3, win: 3, gravity: true });
  for (let i = 0; i < 3; i++) place(f, i % 2 ? 'p2' : 'p1', 0, 0);
  assert.equal(place(f, 'p2', 0, 0).ok, false, 'Spalte voll');
});

test('Misère: Wer die Reihe legt, verliert', () => {
  const e = engine({ misere: true });
  place(e, 'p1', 0, 0); place(e, 'p2', 1, 0); place(e, 'p1', 0, 1); place(e, 'p2', 1, 1); place(e, 'p1', 0, 2);
  assert.deepEqual(e.result(), { winners: ['p2'], draw: false, loser: 'p1' });
});

test('Begrenzte Steine: der älteste verschwindet', () => {
  const e = engine({ size: 4, win: 3, maxMarks: 3 });
  place(e, 'p1', 0, 0); place(e, 'p2', 3, 0); place(e, 'p1', 0, 1); place(e, 'p2', 3, 1); place(e, 'p1', 1, 0); place(e, 'p2', 3, 3);
  assert.equal(e.view('p1').nextRemove, 0, 'ältester Stein wird markiert');
  place(e, 'p1', 2, 2);
  assert.equal(e.s.cells[0], -1, 'ältester weg');
  assert.equal(e.s.removed, 0);
  assert.equal(e.s.over, false);
  const san = ttt.sanitize({ win: 5, size: 6, maxMarks: 3 });
  assert.equal(san.maxMarks, 5, 'maxMarks wird auf Reihenlänge angehoben');
  assert.equal(ttt.sanitize({ gravity: true, maxMarks: 6 }).maxMarks, 0);
});

test('Drei Spieler: Reihenfolge und Sieg', () => {
  const e = engine({ size: 4, win: 3, players: 3 }, 3);
  place(e, 'p1', 0, 0); place(e, 'p2', 3, 0); place(e, 'p3', 3, 3);
  place(e, 'p1', 0, 1); place(e, 'p2', 3, 1); place(e, 'p3', 2, 3);
  place(e, 'p1', 0, 2);
  assert.deepEqual(e.result(), { winners: ['p1'], draw: false });
});

test('Zeitlimit: zufälliger Zug bzw. Ausscheiden', () => {
  let t = 1000;
  const e = engine({ timer: 10 }, 2, () => t);
  assert.equal(e.view('p1').timer.total, 10000);
  assert.equal(e.tick(t + 9000), false);
  t += 11000;
  assert.equal(e.tick(t), true);
  assert.equal(e.s.moves, 1);
  assert.equal(e.s.turn, 1, 'danach ist der Gegner dran');
  const f = engine({ timer: 10, onTimeout: 'forfeit' }, 2, () => t);
  t += 20000;
  assert.equal(f.tick(t), true);
  assert.deepEqual(f.result(), { winners: ['p2'], draw: false });
});

test('Konfiguration wird bereinigt', () => {
  const c = ttt.sanitize({ size: 99, win: 1, players: 'x', gravity: 'true', first: 'quatsch', timer: 33 });
  assert.equal(c.size, 12); assert.equal(c.win, 3); assert.equal(c.players, 2);
  assert.equal(c.gravity, true); assert.equal(c.first, 'random'); assert.equal(c.timer, 35);
  assert.deepEqual(ttt.players(c), { min: 2, max: 2 });
});

function playGame(e, botDiffs, rng) {
  let guard = 0;
  while (!e.result() && guard++ < 500) {
    const [id] = e.awaiting();
    const diff = botDiffs[id];
    let a;
    if (diff === 'zufall') {
      const s = e.s;
      const free = [];
      for (let i = 0; i < s.cells.length; i++) if (s.cells[i] < 0) free.push(i);
      const i = free[Math.floor(rng() * free.length)];
      a = { t: 'place', r: Math.floor(i / s.size), c: i % s.size };
    } else {
      a = chooseMove(e, id, diff, { rng, budgetMs: 150 });
    }
    const r = e.act(id, a);
    assert.ok(r.ok, `Zug abgelehnt (${diff}): ${r.error}`);
  }
  assert.ok(e.result(), 'Spiel endet');
  return e.result();
}

test('Schwerer Bot verliert 3x3 nie (gegen Zufall und gegen sich selbst)', () => {
  const rng = seeded(7);
  for (let g = 0; g < 60; g++) {
    const first = g % 2 === 0;
    const e = ttt.createEngine(cfgOf({}), seats(2), rng);
    const r = playGame(e, { p1: first ? 'schwer' : 'zufall', p2: first ? 'zufall' : 'schwer' }, rng);
    const hardId = first ? 'p1' : 'p2';
    assert.ok(r.draw || r.winners[0] === hardId, 'schwerer Bot darf nicht verlieren');
  }
  for (let g = 0; g < 8; g++) {
    const e = ttt.createEngine(cfgOf({}), seats(2), rng);
    const r = playGame(e, { p1: 'schwer', p2: 'schwer' }, rng);
    assert.equal(r.draw, true, 'perfektes Spiel endet remis');
  }
});

test('Mittlerer Bot nimmt Sieg und blockt', () => {
  const e = engine();
  // p1: (0,0),(0,1) -> Sieg bei (0,2); p2 sitzt dazwischen
  place(e, 'p1', 0, 0); place(e, 'p2', 2, 2); place(e, 'p1', 0, 1);
  // p2 muss blocken
  const a = chooseMove(e, 'p2', 'mittel', { rng: () => 0.5 });
  assert.deepEqual(a, { t: 'place', r: 0, c: 2 });
  place(e, 'p2', 0, 2);
  place(e, 'p1', 2, 0);
  // jetzt hat p2 (2,2),(0,2) -> Sieg über (1,2)
  const b = chooseMove(e, 'p2', 'mittel', { rng: () => 0.5 });
  assert.deepEqual(b, { t: 'place', r: 1, c: 2 });
});

test('Bots spielen alle Varianten regelkonform zu Ende (Fuzz)', () => {
  const rng = seeded(42);
  const diffs = ['leicht', 'mittel', 'schwer'];
  for (let g = 0; g < 60; g++) {
    const size = 3 + Math.floor(rng() * 6);
    const n = 2 + Math.floor(rng() * 3);
    const o = {
      size, win: 3 + Math.floor(rng() * 3), players: n,
      gravity: rng() < 0.3, misere: rng() < 0.3, maxMarks: rng() < 0.3 ? 3 + Math.floor(rng() * 4) : 0,
      first: 'random',
    };
    const e = ttt.createEngine(ttt.sanitize(o), seats(n), rng);
    const bots = {};
    for (const s of seats(n)) bots[s.id] = diffs[Math.floor(rng() * 3)];
    playGame(e, bots, rng);
  }
});

test('Sichtbare Daten: Zuschauer und Spieler', () => {
  const e = engine();
  place(e, 'p1', 1, 1);
  const v = e.view('p2');
  assert.equal(v.you, 1); assert.equal(v.turn, 1); assert.equal(v.cells[4], 0);
  assert.equal(e.view('zuschauer').you, -1);
  assert.doesNotThrow(() => JSON.stringify(v));
});
