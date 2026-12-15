import test from 'node:test';
import assert from 'node:assert/strict';
import muehle from '../app/src/main/assets/www/js/games/muehle/index.js';
import { topology, newState, applyAction, validate, legalActions, baseActions, removable, cloneState, phaseOf, total } from '../app/src/main/assets/www/js/games/muehle/rules.js';
import { chooseMove, evaluate } from '../app/src/main/assets/www/js/games/muehle/bot.js';

const seats = () => [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }];
const cfgOf = (o = {}) => muehle.sanitize({ first: 'lobby', ...o });
const engine = (o = {}, clock) => muehle.createEngine(cfgOf(o), seats(), () => 0, clock);
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const place = (e, id, p) => e.act(id, { t: 'place', p });
const mv = (e, id, from, to) => e.act(id, { t: 'move', from, to });
const rm = (e, id, p) => e.act(id, { t: 'remove', p });

/** Baut eine Stellung direkt auf: pts = { index: spieler }. */
function setup(cfg, pts, { toPlace = [0, 0], turn = 0 } = {}) {
  const s = newState(cfgOf(cfg));
  for (const [i, p] of Object.entries(pts)) s.pts[i] = p;
  s.onBoard = [0, 1].map((p) => s.pts.filter((v) => v === p).length);
  s.toPlace = toPlace;
  s.turn = turn;
  return s;
}

test('Brett: 24 Punkte, 16 Mühlen und 32 Verbindungen (mit Diagonalen 20 und 40)', () => {
  const t = topology(false);
  assert.equal(t.mills.length, 16);
  assert.equal(t.adj.reduce((a, l) => a + l.length, 0) / 2, 32);
  assert.ok(t.adj.every((l) => l.length === 2 || l.length === 3 || l.length === 4));
  assert.deepEqual([...t.adj[1]].sort((x, y) => x - y), [0, 2, 9]);
  const d = topology(true);
  assert.equal(d.mills.length, 20);
  assert.equal(d.adj.reduce((a, l) => a + l.length, 0) / 2, 40);
  assert.ok(d.adj[0].includes(8), 'Ecke außen verbindet zur Ecke im mittleren Ring');
  assert.ok(!t.adj[0].includes(8));
  for (const m of d.mills) assert.equal(new Set(m).size, 3);
});

test('Konfiguration wird bereinigt', () => {
  const c = muehle.sanitize({ stones: 40, diag: 'true', fly: 'false', drawAfter: 33, timer: 500, first: 'x', onTimeout: 'y' });
  assert.equal(c.stones, 11);
  assert.equal(c.diag, true);
  assert.equal(c.fly, false);
  assert.equal(c.drawAfter % 10, 0);
  assert.equal(c.timer, 120);
  assert.equal(c.first, 'random');
  assert.equal(c.onTimeout, 'random');
  assert.deepEqual(muehle.players(c), { min: 2, max: 2 });
});

test('Setzen: abwechselnd, nur auf freie Felder, nur der Spieler am Zug', () => {
  const e = engine();
  assert.equal(place(e, 'b', 0).ok, false, 'falscher Spieler');
  assert.ok(place(e, 'a', 0).ok);
  assert.equal(place(e, 'b', 0).ok, false, 'belegt');
  assert.equal(place(e, 'b', 24).ok, false);
  assert.equal(place(e, 'b', 1.5).ok, false);
  assert.equal(mv(e, 'b', 0, 1).ok, false, 'in der Setzphase wird nicht gezogen');
  assert.ok(place(e, 'b', 1).ok);
  assert.equal(e.act('x', { t: 'place', p: 5 }).ok, false, 'Zuschauer');
  assert.equal(e.act('a', null).ok, false);
});

test('Mühle beim Setzen: erst entfernen, dann ist der Gegner dran', () => {
  const e = engine();
  for (const [id, p] of [['a', 0], ['b', 8], ['a', 1], ['b', 9]]) assert.ok(place(e, id, p).ok);
  assert.ok(place(e, 'a', 2).ok, 'Mühle 0-1-2');
  assert.equal(e.s.pending, true);
  assert.deepEqual(e.awaiting(), ['a']);
  assert.equal(place(e, 'a', 5).ok, false, 'muss zuerst entfernen');
  assert.equal(rm(e, 'a', 0).ok, false, 'eigener Stein');
  assert.equal(rm(e, 'a', 20).ok, false, 'leeres Feld');
  const v = e.view('a');
  assert.equal(v.phase, 'remove');
  assert.deepEqual(v.removable.sort((x, y) => x - y), [8, 9]);
  assert.deepEqual(e.view('b').removable, [], 'nur der Betroffene bekommt die Auswahl');
  assert.ok(rm(e, 'a', 9).ok);
  assert.equal(e.s.pts[9], -1);
  assert.deepEqual(e.awaiting(), ['b']);
  assert.equal(total(e.s, 1), 8, 'Gegner hat einen Stein weniger');
});

test('Geschützte Steine: nur wenn kein anderer Stein übrig ist', () => {
  // Spieler 1 hat eine Mühle (8,9,10) und einen losen Stein (21)
  let s = setup({ protect: true }, { 0: 0, 1: 0, 8: 1, 9: 1, 10: 1, 21: 1 });
  assert.deepEqual(removable(s, 1), [21]);
  // nur Mühlen-Steine -> alle dürfen entfernt werden
  s = setup({ protect: true }, { 0: 0, 8: 1, 9: 1, 10: 1 });
  assert.deepEqual(removable(s, 1), [8, 9, 10]);
  // Schutz aus
  s = setup({ protect: false }, { 8: 1, 9: 1, 10: 1, 21: 1 });
  assert.deepEqual(removable(s, 1), [8, 9, 10, 21]);
});

test('Ziehen: nur auf angrenzende freie Felder, nur eigene Steine', () => {
  const s = setup({ fly: false }, { 0: 0, 1: 1, 4: 0, 12: 1, 3: 1, 18: 0 }, { turn: 0 });
  assert.equal(phaseOf(s, 0), 'move');
  assert.equal(validate(s, { t: 'move', from: 0, to: 7 }), null);
  assert.ok(validate(s, { t: 'move', from: 0, to: 1 }), 'belegt');
  assert.ok(validate(s, { t: 'move', from: 0, to: 2 }), 'nicht benachbart');
  assert.ok(validate(s, { t: 'move', from: 1, to: 2 }), 'fremder Stein');
  assert.ok(validate(s, { t: 'place', p: 5 }), 'Ziehphase');
  assert.ok(validate(s, { t: 'move', from: 0, to: 99 }));
  const acts = baseActions(s, 0);
  assert.ok(acts.every((a) => s.pts[a.from] === 0 && s.pts[a.to] === -1));
});

test('Springen: nur mit genau drei Steinen und eingeschalteter Regel', () => {
  const pts = { 0: 0, 3: 0, 20: 0, 1: 1, 5: 1, 9: 1, 13: 1 };
  const fly = setup({ fly: true }, pts);
  assert.equal(phaseOf(fly, 0), 'fly');
  assert.equal(validate(fly, { t: 'move', from: 0, to: 22 }), null);
  const noFly = setup({ fly: false }, pts);
  assert.equal(phaseOf(noFly, 0), 'move');
  assert.ok(validate(noFly, { t: 'move', from: 0, to: 22 }));
  assert.equal(phaseOf(fly, 1), 'move', 'vier Steine springen nicht');
});

test('Sieg: Gegner hat nur noch zwei Steine', () => {
  const s = setup({}, { 0: 0, 1: 0, 4: 0, 8: 1, 9: 1, 20: 1 }, { turn: 0 });
  applyAction(s, { t: 'move', from: 4, to: 2 }); // Mühle 0-1-2
  assert.equal(s.pending, true);
  applyAction(s, { t: 'remove', p: 20 });
  assert.equal(s.over, true);
  assert.equal(s.winner, 0);
  assert.equal(s.reason, 'few');
});

test('Sieg: Gegner kann nicht mehr ziehen', () => {
  // Spieler 1 steht auf den vier äußeren Ecken (0, 2, 4, 6). Spieler 0 hält 1, 3, 5 und zieht 15 -> 7: alles dicht.
  const s = setup({ fly: false }, { 0: 1, 2: 1, 4: 1, 6: 1, 1: 0, 3: 0, 5: 0, 15: 0 }, { turn: 0 });
  assert.equal(validate(s, { t: 'move', from: 15, to: 7 }), null);
  applyAction(s, { t: 'move', from: 15, to: 7 });
  assert.equal(s.pending, false);
  assert.equal(s.over, true);
  assert.equal(s.winner, 0);
  assert.equal(s.reason, 'blocked');
  assert.equal(baseActions(s, 1).length, 0);
});

test('Gesperrt, aber mit drei Steinen und Springregel: das Spiel geht weiter', () => {
  const s = setup({ fly: true }, { 0: 1, 2: 1, 4: 1, 1: 0, 3: 0, 5: 0, 7: 0, 15: 0, 17: 0 }, { turn: 0 });
  s.pts[7] = -1;
  applyAction(s, { t: 'move', from: 15, to: 7 });
  assert.equal(s.over, false);
  assert.ok(baseActions(s, 1).length > 0, 'Springer finden freie Felder');
});

test('Dreimal dieselbe Stellung ist unentschieden', () => {
  const e = engine({ stones: 3, fly: false });
  const s = e.s;
  s.pts.fill(-1);
  s.pts[0] = 0; s.pts[5] = 0; s.pts[19] = 0; s.pts[9] = 1; s.pts[14] = 1; s.pts[22] = 1;
  s.onBoard = [3, 3]; s.toPlace = [0, 0]; s.turn = 0;
  const seq = [['a', 0, 1], ['b', 9, 10], ['a', 1, 0], ['b', 10, 9]];
  let guard = 0;
  while (!e.result() && guard < 40) {
    const [id, from, to] = seq[guard % 4];
    const r = mv(e, id, from, to);
    assert.ok(r.ok, r.error);
    guard++;
  }
  const r = e.result();
  assert.ok(r && r.draw, 'Unentschieden');
  assert.equal(e.s.reason, 'repeat');
  assert.match(r.reason, /dreimal/);
});

test('Unentschieden nach Zügen ohne Mühle (wenn eingestellt)', () => {
  const e = engine({ stones: 3, fly: false, drawAfter: 10 });
  const s = e.s;
  s.pts.fill(-1);
  s.pts[0] = 0; s.pts[5] = 0; s.pts[19] = 0; s.pts[9] = 1; s.pts[14] = 1; s.pts[22] = 1;
  s.onBoard = [3, 3]; s.toPlace = [0, 0]; s.turn = 0;
  // 10 Halbzüge ohne Mühle und ohne dreifache Wiederholung
  const moves = [[0, 7], [9, 10], [7, 6], [10, 11], [6, 7], [11, 12], [7, 15], [12, 11], [15, 7], [11, 10]];
  moves.forEach(([f, t], k) => {
    if (e.result()) return;
    const r = mv(e, k % 2 ? 'b' : 'a', f, t);
    assert.ok(r.ok, `${k}: ${f}->${t}: ${r.error}`);
  });
  assert.ok(e.result()?.draw);
  assert.equal(e.s.reason, 'quiet');
});

test('Zeitlimit: zufälliger Zug (auch die Entfernung) oder Aufgabe', () => {
  let now = 1000;
  const e = engine({ timer: 10 }, () => now);
  assert.equal(e.tick(now + 5000), false);
  assert.equal(e.tick(now + 10001), true);
  assert.equal(e.s.onBoard[0], 1);
  assert.deepEqual(e.awaiting(), ['b']);
  now = 20000;
  const f = engine({ timer: 10, onTimeout: 'forfeit' }, () => now);
  assert.equal(f.tick(now + 10001), true);
  const r = f.result();
  assert.deepEqual(r.winners, ['b']);
  assert.match(r.reason, /Anna hat zu lange gebraucht/);
  assert.equal(f.view('a').outcome.winners[0], 'b');
});

test('Ansicht: Zugziele nur für den Spieler am Zug, Mühlen werden gemeldet', () => {
  const e = engine({ stones: 5 });
  for (const [id, p] of [['a', 0], ['b', 8], ['a', 1], ['b', 9], ['a', 2]]) assert.ok(place(e, id, p).ok);
  const v = e.view('a');
  assert.equal(v.mills.length, 1);
  assert.deepEqual(v.mills[0], { p: 0, cells: [0, 1, 2] });
  assert.equal(e.view('zuschauer').you, -1);
  assert.deepEqual(e.view('zuschauer').removable, []);
  rm(e, 'a', 8);
  const b = e.view('b');
  assert.equal(b.phase, 'place');
  assert.equal(b.places.length, 24 - e.s.pts.filter((x) => x >= 0).length);
  assert.deepEqual(e.view('a').places, []);
});

test('Bewertung: mehr Steine und eine geschlossene Mühle sind besser', () => {
  const base = setup({}, { 0: 0, 4: 0, 20: 0, 9: 1, 13: 1, 21: 1 });
  const more = setup({}, { 0: 0, 4: 0, 20: 0, 10: 0, 9: 1, 13: 1, 21: 1 });
  assert.ok(evaluate(more, 0) > evaluate(base, 0));
  const mill = setup({}, { 0: 0, 1: 0, 2: 0, 9: 1, 13: 1, 21: 1 });
  assert.ok(evaluate(mill, 0) > evaluate(base, 0));
  assert.equal(evaluate(base, 0), -evaluate(base, 1));
});

// ---------------------------------------------------------------- Bots

test('Bots (alle Stufen) spielen alle Varianten regelkonform zu Ende (Fuzz)', () => {
  const rng = seeded(2024);
  const diffs = ['leicht', 'mittel', 'schwer'];
  for (let k = 0; k < 30; k++) {
    const cfg = cfgOf({
      stones: 3 + Math.floor(rng() * 7), diag: rng() < 0.4, fly: rng() < 0.7, protect: rng() < 0.7,
      drawAfter: rng() < 0.3 ? 20 : 0, first: rng() < 0.5 ? 'random' : 'lobby',
    });
    const e = muehle.createEngine(cfg, seats(), rng);
    const lv = [diffs[Math.floor(rng() * 3)], diffs[Math.floor(rng() * 3)]];
    let guard = 0;
    while (!e.result()) {
      assert.ok(guard++ < 1500, 'Endlosschleife: ' + JSON.stringify(cfg));
      const [id] = e.awaiting();
      const a = muehle.botAct(e, id, lv[e.seatIndex(id)], { budgetMs: 20 });
      const r = e.act(id, a);
      assert.ok(r.ok, JSON.stringify(cfg) + ' ' + JSON.stringify(a) + ' -> ' + r.error);
    }
    const res = e.result();
    assert.ok(res.draw || res.winners.length === 1);
    if (!res.draw && e.s.reason === 'few') assert.equal(total(e.s, 1 - e.s.winner), 2);
  }
});

test('Mittlerer und schwerer Bot schließen eine mögliche Mühle', () => {
  for (const diff of ['mittel', 'schwer']) {
    // Spieler 0 hat 0 und 1, Feld 2 ist frei und er hat noch Steine in der Hand
    const s = setup({}, { 0: 0, 1: 0, 8: 1, 12: 1 }, { toPlace: [5, 5], turn: 0 });
    const e = { s, rng: () => 0.5, seatIndex: () => 0 };
    const a = chooseMove(e, 'a', diff, { budgetMs: 80 });
    assert.deepEqual(a, { t: 'place', p: 2 }, diff);
  }
});

test('Mittlerer und schwerer Bot blocken eine drohende Mühle des Gegners', () => {
  for (const diff of ['mittel', 'schwer']) {
    // Spieler 1 droht mit 8,9 -> 10. Spieler 0 kann nicht selbst gewinnen und muss 10 besetzen.
    const s = setup({}, { 0: 0, 20: 0, 8: 1, 9: 1 }, { toPlace: [6, 6], turn: 0 });
    const e = { s, rng: () => 0.5, seatIndex: () => 0 };
    const a = chooseMove(e, 'a', diff, { budgetMs: 80 });
    assert.deepEqual(a, { t: 'place', p: 10 }, diff);
  }
});

test('Entfernen: Bot nimmt einen Stein aus der drohenden Zweierreihe', () => {
  for (const diff of ['mittel', 'schwer']) {
    const s = setup({ protect: true }, { 0: 0, 1: 0, 2: 0, 8: 1, 9: 1, 20: 1, 23: 1 }, { toPlace: [3, 3], turn: 0 });
    s.pending = true;
    const e = { s, rng: () => 0.5, seatIndex: () => 0 };
    const a = chooseMove(e, 'a', diff, { budgetMs: 80 });
    assert.equal(a.t, 'remove');
    assert.ok([8, 9].includes(a.p), diff + ' entfernt ' + a.p);
  }
});

test('Schwerer Bot bleibt im Zeitbudget (Eröffnung, großes Feld)', () => {
  const e = engine({ stones: 11, diag: true });
  const t0 = Date.now();
  const a = muehle.botAct(e, 'a', 'schwer', { budgetMs: 120 });
  assert.ok(Date.now() - t0 < 1500, 'dauerte ' + (Date.now() - t0) + ' ms');
  assert.ok(e.act('a', a).ok);
});

test('Schwerer Bot schlägt den leichten klar', () => {
  let hard = 0; let easy = 0; let draw = 0;
  const rng = seeded(77);
  for (let k = 0; k < 8; k++) {
    const e = muehle.createEngine(cfgOf({ drawAfter: 60 }), seats(), rng);
    const level = k % 2 ? { a: 'schwer', b: 'leicht' } : { a: 'leicht', b: 'schwer' };
    let guard = 0;
    while (!e.result() && guard++ < 1000) {
      const [id] = e.awaiting();
      assert.ok(e.act(id, muehle.botAct(e, id, level[id], { budgetMs: 40, rng })).ok);
    }
    const r = e.result();
    if (r.draw) draw++;
    else if (level[r.winners[0]] === 'schwer') hard++;
    else easy++;
  }
  assert.ok(hard >= 6 && easy === 0, `schwer ${hard} : leicht ${easy} : remis ${draw}`);
});
