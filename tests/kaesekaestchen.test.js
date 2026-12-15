import test from 'node:test';
import assert from 'node:assert/strict';
import dab from '../app/src/main/assets/www/js/games/kaesekaestchen/index.js';
import { newState, applyMove, legalMoves, cloneState, finish, lineBoxes, FREE, PRE } from '../app/src/main/assets/www/js/games/kaesekaestchen/rules.js';
import { chooseMove, solve } from '../app/src/main/assets/www/js/games/kaesekaestchen/bot.js';

const seats = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'S' + (i + 1) }));
const cfgOf = (o = {}) => dab.sanitize({ first: 'lobby', ...o });
const engine = (o = {}, n = 2, clock) => dab.createEngine(cfgOf({ players: n, ...o }), seats(n), () => 0, clock);
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const line = (e, id, i) => e.act(id, { t: 'line', i });

// Linien eines Kästchens (b) in einem Feld mit `cols` Spalten
const boxLines = (rows, cols, b) => {
  const r = Math.floor(b / cols);
  const c = b % cols;
  const nH = (rows + 1) * cols;
  return [r * cols + c, (r + 1) * cols + c, nH + r * (cols + 1) + c, nH + r * (cols + 1) + c + 1];
};

test('Konfiguration wird bereinigt', () => {
  const c = dab.sanitize({ cols: 99, rows: 1, players: 9, prefill: 33, extraTurn: 'false', first: 'x', timer: -4 });
  assert.equal(c.cols, 10);
  assert.equal(c.rows, 2);
  assert.equal(c.players, 4);
  assert.equal(c.prefill % 10, 0);
  assert.equal(c.extraTurn, false);
  assert.equal(c.first, 'random');
  assert.equal(c.timer, 0);
});

test('Linien und Kästchen hängen richtig zusammen', () => {
  const s = newState(cfgOf({ cols: 3, rows: 2 }), 2);
  assert.equal(s.lines.length, 3 * 3 + 2 * 4);
  // jedes Kästchen wird von genau vier Linien berührt, jede Linie berührt 1 oder 2 Kästchen
  const count = new Array(6).fill(0);
  for (let i = 0; i < s.lines.length; i++) {
    const bs = lineBoxes(s, i);
    assert.ok(bs.length === 1 || bs.length === 2);
    bs.forEach((b) => count[b]++);
  }
  assert.deepEqual(count, [4, 4, 4, 4, 4, 4]);
});

test('Viertes Kästchen-Seite gibt das Kästchen und (mit Regel) noch einen Zug', () => {
  const e = engine({ cols: 2, rows: 2 });
  const ls = boxLines(2, 2, 0);
  const other = boxLines(2, 2, 3).filter((x) => !ls.includes(x));
  assert.ok(line(e, 'p1', ls[0]).ok);
  assert.ok(line(e, 'p2', ls[1]).ok);
  assert.ok(line(e, 'p1', ls[2]).ok);
  assert.ok(line(e, 'p2', ls[3]).ok);
  assert.equal(e.s.boxes[0], 1);
  assert.equal(e.s.scores[1], 1);
  assert.deepEqual(e.awaiting(), ['p2'], 'wer schließt, darf nochmal');
  assert.equal(e.view('p1').again, true);
  assert.ok(line(e, 'p2', other[0]).ok);
  assert.deepEqual(e.awaiting(), ['p1']);
  assert.equal(e.view('p1').again, false);
});

test('Ohne Extrazug wechselt der Zug auch nach einem Kästchen', () => {
  const e = engine({ cols: 2, rows: 2, extraTurn: false });
  const ls = boxLines(2, 2, 0);
  for (let k = 0; k < 4; k++) assert.ok(line(e, k % 2 ? 'p2' : 'p1', ls[k]).ok);
  assert.equal(e.s.scores[1], 1);
  assert.deepEqual(e.awaiting(), ['p1']);
});

test('Ungültige Züge werden abgelehnt', () => {
  const e = engine({ cols: 2, rows: 2 });
  assert.equal(line(e, 'p2', 0).ok, false, 'falscher Spieler');
  assert.ok(line(e, 'p1', 0).ok);
  assert.equal(line(e, 'p2', 0).ok, false, 'schon gezogen');
  assert.equal(line(e, 'p2', 999).ok, false, 'außerhalb');
  assert.equal(line(e, 'p2', -1).ok, false);
  assert.equal(line(e, 'p2', 1.5).ok, false);
  assert.equal(e.act('p2', { t: 'nope' }).ok, false);
  assert.equal(e.act('zz', { t: 'line', i: 1 }).ok, false, 'Zuschauer');
});

test('Komplette Partie: Punkte, Sieger, Spielende', () => {
  const rng = seeded(7);
  for (const n of [2, 3, 4]) {
    const e = dab.createEngine(cfgOf({ cols: 3, rows: 3, players: n }), seats(n), rng);
    let guard = 0;
    while (!e.result() && guard++ < 500) {
      const moves = legalMoves(e.s);
      const [id] = e.awaiting();
      assert.ok(line(e, id, moves[Math.floor(rng() * moves.length)]).ok);
    }
    const r = e.result();
    assert.ok(r, 'Partie endet');
    assert.equal(e.s.scores.reduce((a, b) => a + b, 0), 9, 'alle Kästchen verteilt');
    assert.equal(e.s.freeLeft, 0);
    assert.equal(e.act('p1', { t: 'line', i: 0 }).ok, false, 'nach Ende kein Zug');
    const best = Math.max(...e.s.scores);
    for (const id of r.winners) assert.equal(e.s.scores[e.seatIndex(id)], best);
  }
});

test('Gleichstand ist ein Unentschieden, mehrere Spitzenreiter gewinnen gemeinsam', () => {
  const s = newState(cfgOf({ cols: 2, rows: 2 }), 2);
  s.scores = [2, 2];
  finish(s);
  assert.equal(s.draw, true);
  const t = newState(cfgOf({ cols: 2, rows: 2, players: 3 }), 3);
  t.scores = [2, 2, 0];
  finish(t);
  assert.equal(t.draw, false);
  assert.deepEqual(t.winners, [0, 1]);
});

test('Vorgegebene Striche: nie ein Kästchen mit drei Seiten, Partie bleibt spielbar', () => {
  for (const seed of [1, 2, 3]) {
    const s = newState(cfgOf({ cols: 6, rows: 5, prefill: 50 }), 2, seeded(seed));
    const pre = s.lines.filter((v) => v === PRE).length;
    assert.ok(pre > 0 && pre <= Math.floor(s.lines.length / 2));
    assert.ok(s.sides.every((x) => x <= 2));
    assert.equal(s.freeLeft, s.lines.length - pre);
    assert.equal(legalMoves(s).length, s.freeLeft);
  }
});

test('Zeitlimit: zufälliger Strich, vorher passiert nichts', () => {
  let now = 1000;
  const e = engine({ cols: 3, rows: 3, timer: 10 }, 2, () => now);
  assert.equal(e.tick(now + 5000), false);
  assert.equal(e.tick(now + 10001), true);
  assert.equal(e.s.freeLeft, 24 - 1);
  assert.equal(e.view('p1').timer.total, 10000);
});

test('Sichtbare Daten: Zuschauer und Spieler', () => {
  const e = engine({ cols: 2, rows: 2 });
  assert.equal(e.view('p1').you, 0);
  assert.equal(e.view('p2').you, 1);
  assert.equal(e.view('zuschauer').you, -1);
  const v = e.view('p1');
  assert.equal(v.lines.length, 12);
  assert.equal(v.seats.length, 2);
  assert.equal(v.outcome, null);
});

// ---------------------------------------------------------------- Bots

test('Bots (alle Stufen) spielen alle Varianten regelkonform zu Ende (Fuzz)', () => {
  const rng = seeded(42);
  const diffs = ['leicht', 'mittel', 'schwer'];
  for (let k = 0; k < 40; k++) {
    const n = 2 + Math.floor(rng() * 3);
    const cfg = cfgOf({
      cols: 2 + Math.floor(rng() * 5), rows: 2 + Math.floor(rng() * 4), players: n,
      prefill: 10 * Math.floor(rng() * 5), extraTurn: rng() < 0.7, first: rng() < 0.5 ? 'random' : 'lobby',
    });
    const e = dab.createEngine(cfg, seats(n), rng);
    const lv = seats(n).map(() => diffs[Math.floor(rng() * 3)]);
    let guard = 0;
    while (!e.result()) {
      assert.ok(guard++ < 400, 'Endlosschleife');
      const [id] = e.awaiting();
      const a = dab.botAct(e, id, lv[e.seatIndex(id)], { budgetMs: 30 });
      const r = e.act(id, a);
      assert.ok(r.ok, JSON.stringify(cfg) + ' -> ' + r.error);
    }
    assert.equal(e.s.scores.reduce((x, y) => x + y, 0), cfg.rows * cfg.cols);
  }
});

function stateWithThreeSides() {
  // 2x2, Kästchen 0 hat drei Seiten; Kästchen 3 weit weg
  const s = newState(cfgOf({ cols: 2, rows: 2 }), 2);
  const ls = boxLines(2, 2, 0);
  applyMove(s, 0, ls[0]); applyMove(s, 1, ls[1]); applyMove(s, 0, ls[2]);
  s.turn = 1;
  return { s, missing: ls[3] };
}

test('Mittlerer und schwerer Bot schließen ein offenes Kästchen', () => {
  for (const diff of ['mittel', 'schwer']) {
    const { s, missing } = stateWithThreeSides();
    const e = { s, rng: () => 0.5, seatIndex: (id) => (id === 'p2' ? 1 : 0) };
    const a = chooseMove(e, 'p2', diff, { budgetMs: 100 });
    assert.equal(a.i, missing, diff);
  }
});

test('Mittlerer Bot macht keine Geschenke, solange es einen sicheren Strich gibt', () => {
  const rng = seeded(5);
  for (let k = 0; k < 60; k++) {
    const e = dab.createEngine(cfgOf({ cols: 4, rows: 4 }), seats(2), rng);
    // zufällig spielen, bis wenige Züge übrig sind
    while (!e.result() && e.s.freeLeft > 14) {
      const m = legalMoves(e.s);
      line(e, e.awaiting()[0], m[Math.floor(rng() * m.length)]);
    }
    if (e.result()) continue;
    const s = e.s;
    const moves = legalMoves(s);
    const has = (m) => lineBoxes(s, m).some((b) => s.sides[b] === 3);
    const gives = (m) => lineBoxes(s, m).some((b) => s.sides[b] === 2);
    const a = chooseMove(e, e.awaiting()[0], 'mittel', { rng });
    if (moves.some(has)) assert.ok(has(a.i), 'nimmt ein Kästchen');
    else if (moves.some((m) => !gives(m))) assert.ok(!gives(a.i), 'gibt nichts her');
  }
});

// Unabhängige Brute-Force-Lösung zum Vergleich (nutzt nur die Spielregeln)
function brute(s, memo = new Map()) {
  if (s.over) return 0;
  const key = s.lines.map((v) => (v === FREE ? 0 : 1)).join('') ;
  if (memo.has(key)) return memo.get(key);
  let best = -Infinity;
  for (const m of legalMoves(s)) {
    const t = cloneState(s);
    const p = t.turn;
    const gain = applyMove(t, p, m);
    const v = t.over ? gain : (t.turn === p ? gain + brute(t, memo) : gain - brute(t, memo));
    best = Math.max(best, v);
  }
  memo.set(key, best);
  return best;
}

test('Schwerer Bot spielt im Endspiel optimal (Vergleich mit Brute Force)', () => {
  const rng = seeded(99);
  for (const [cols, rows, extra] of [[2, 2, true], [2, 2, false], [2, 3, true], [3, 2, false]]) {
    for (let k = 0; k < 4; k++) {
      const s = newState(cfgOf({ cols, rows, extraTurn: extra }), 2);
      // zufällig vorspielen, sodass noch höchstens 12 Linien frei sind
      while (s.freeLeft > 12 - k && !s.over) {
        const m = legalMoves(s);
        applyMove(s, s.turn, m[Math.floor(rng() * m.length)]);
      }
      if (s.over) continue;
      const r = solve(s, 5000);
      assert.ok(r, 'Lösung gefunden');
      const memo = new Map();
      assert.equal(r.value, brute(s, memo), 'Wert stimmt');
      for (const m of legalMoves(s)) {
        const t = cloneState(s);
        const p = t.turn;
        const gain = applyMove(t, p, m);
        const v = t.over ? gain : (t.turn === p ? gain + brute(t, memo) : gain - brute(t, memo));
        assert.equal(r.moves.includes(m), v === r.value, 'beste Züge genau die optimalen');
      }
    }
  }
});

test('Schwerer Bot bleibt auf großem Feld im Zeitbudget', () => {
  const e = engine({ cols: 8, rows: 8 }, 2);
  const t0 = Date.now();
  const a = dab.botAct(e, e.awaiting()[0], 'schwer', { budgetMs: 100 });
  assert.ok(Date.now() - t0 < 1500);
  assert.ok(line(e, e.awaiting()[0], a.i).ok);
});

test('Schwerer Bot verliert im Duell nicht gegen den leichten (Endspiel exakt)', () => {
  let hardWins = 0;
  let easyWins = 0;
  const rng = seeded(11);
  for (let k = 0; k < 20; k++) {
    const e = dab.createEngine(cfgOf({ cols: 3, rows: 3, first: 'lobby' }), seats(2), rng);
    const level = { p1: k % 2 ? 'schwer' : 'leicht', p2: k % 2 ? 'leicht' : 'schwer' };
    while (!e.result()) {
      const [id] = e.awaiting();
      assert.ok(e.act(id, dab.botAct(e, id, level[id], { budgetMs: 200, rng })).ok);
    }
    const w = e.result().winners[0];
    if (w && level[w] === 'schwer') hardWins++;
    else if (w) easyWins++;
  }
  assert.ok(hardWins > easyWins, `schwer ${hardWins} : leicht ${easyWins}`);
});
