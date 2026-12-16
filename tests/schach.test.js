import test from 'node:test';
import assert from 'node:assert/strict';
import schach from '../app/src/main/assets/www/js/games/schach/index.js';
import {
  Position, startFen, parseSq, sqName, moveStr, moveFrom, moveTo, CHAR_PROMO, WHITE, BLACK, START_FEN, boardArray,
} from '../app/src/main/assets/www/js/games/schach/rules.js';
import { OFFER_LOCK_MS } from '../app/src/main/assets/www/js/games/schach/engine.js';
import { search } from '../app/src/main/assets/www/js/games/schach/bot.js';

// ------------------------------------------------------------ Hilfen

const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const mkSeats = () => [{ id: 'a', name: 'Anna', bot: false }, { id: 'b', name: 'Ben', bot: false }];
const cfgOf = (o = {}) => schach.sanitize({ colors: 'first', ...o });
const newEngine = (o = {}, clock, rng = () => 0, seats = mkSeats()) => schach.createEngine(cfgOf(o), seats, rng, clock);

/** Engine mit einer beliebigen Stellung (Weiß = Sitz 0 = 'a'). */
function engineAt(fen, o = {}, clock) {
  const e = newEngine(o, clock);
  e.pos = Position.fromFEN(fen);
  e.startFen = fen;
  e.legalCache = null;
  return e;
}

const play = (pos, uci) => {
  const m = pos.findLegal(parseSq(uci.slice(0, 2)), parseSq(uci.slice(2, 4)), uci[4] ? CHAR_PROMO[uci[4]] : 0);
  assert.ok(m !== null, 'Zug nicht legal: ' + uci + ' in ' + pos.toFEN());
  pos.make(m);
  return m;
};
const playAll = (pos, line) => line.split(' ').forEach((u) => play(pos, u));
const legalSet = (fen) => new Set(Position.fromFEN(fen).legalMoves().map(moveStr));
const sanSet = (fen) => { const p = Position.fromFEN(fen); return new Set(p.legalMoves().map((m) => p.san(m))); };
const mv = (e, id, from, to, promo) => e.act(id, promo ? { t: 'move', from, to, promo } : { t: 'move', from, to });
const turnId = (e) => e.awaiting()[0];
const playLine = (e, line) => {
  for (const u of line.split(' ')) {
    const r = mv(e, turnId(e), u.slice(0, 2), u.slice(2, 4), u[4]);
    assert.ok(r.ok, u + ': ' + r.error);
  }
};

// ------------------------------------------------------------ Perft (Regelkern)

const PERFT = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];

for (const [fen, counts] of PERFT) {
  test('Perft ' + fen.split(' ')[0].slice(0, 24) + '…', () => {
    const p = Position.fromFEN(fen);
    const key = [p.lo, p.hi, p.mg.join(), p.eg.join(), p.phase, p.npm.join()];
    counts.forEach((n, i) => assert.equal(p.perft(i + 1), n, 'Tiefe ' + (i + 1)));
    // Nach dem Durchlauf ist die Stellung samt Hash und Bewertung unverändert
    assert.deepEqual([p.lo, p.hi, p.mg.join(), p.eg.join(), p.phase, p.npm.join()], key);
    assert.equal(p.toFEN(), fen);
  });
}

test('Hash und Bewertung bleiben bei zufälligen Zügen mit der FEN-Neuberechnung identisch', () => {
  const rng = seeded(7);
  for (let g = 0; g < 25; g++) {
    const p = Position.fromFEN(START_FEN);
    for (let i = 0; i < 120; i++) {
      const ms = p.legalMoves();
      if (!ms.length) break;
      p.make(ms[Math.floor(rng() * ms.length)]);
      const q = Position.fromFEN(p.toFEN());
      assert.equal(q.lo, p.lo, 'Hash (unten) nach ' + p.toFEN());
      assert.equal(q.hi, p.hi, 'Hash (oben)');
      assert.equal(q.mg[0] - q.mg[1], p.mg[0] - p.mg[1], 'Mittelspielbewertung');
      assert.equal(q.eg[0] - q.eg[1], p.eg[0] - p.eg[1], 'Endspielbewertung');
      assert.equal(q.phase, p.phase);
    }
    while (p.sp > 0) p.unmake();
    assert.equal(p.toFEN(), START_FEN);
  }
});

// ------------------------------------------------------------ FEN und Felder

test('FEN: Hin und zurück, ungültige Eingaben werfen', () => {
  for (const [fen] of PERFT) assert.equal(Position.fromFEN(fen).toFEN(), fen);
  assert.throws(() => Position.fromFEN('quatsch'));
  assert.throws(() => Position.fromFEN('8/8/8/8/8/8/8/8 w - - 0 1'), /König/);
  assert.throws(() => Position.fromFEN('4k3/8/8/8/8/8/8/P3K3 w - - 0 1'), /Bauer/);
  assert.throws(() => Position.fromFEN('4k3/8/8/8/8/8/8/4K3 x - - 0 1'));
  assert.throws(() => Position.fromFEN('4k2R/8/8/8/8/8/8/4K3 w - - 0 1'), /Schach/, 'Gegner des Zugrechts darf nicht im Schach stehen');
  // Rochaderechte ohne passenden Turm/König werden verworfen
  assert.equal(Position.fromFEN('4k3/8/8/8/8/8/8/4K2R w KQkq - 0 1').toFEN().split(' ')[2], 'K');
});

test('Felder: Namen und Umrechnung', () => {
  assert.equal(parseSq('a1'), 0);
  assert.equal(parseSq('h8'), 119);
  assert.equal(parseSq('i9'), -1);
  assert.equal(parseSq(5), -1);
  assert.equal(parseSq('e44'), -1);
  assert.equal(sqName(parseSq('e4')), 'e4');
  const b = boardArray(Position.fromFEN(START_FEN));
  assert.equal(b[0], 'br');
  assert.equal(b[4], 'bk');
  assert.equal(b[60], 'wK');
  assert.equal(b[63], 'wR');
  assert.equal(b.filter((x) => x === null).length, 32);
});

// ------------------------------------------------------------ Sonderregeln

test('Rochade: erlaubt nur mit Recht, freien Feldern und ohne Schach auf König, Durchgangs- und Zielfeld', () => {
  const ok = legalSet('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.ok(ok.has('e1g1') && ok.has('e1c1'));
  const black = legalSet('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1');
  assert.ok(black.has('e8g8') && black.has('e8c8'));
  // Durchgangsfeld f1 angegriffen: kurz verboten, lang erlaubt
  let s = legalSet('5r2/4k3/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.ok(!s.has('e1g1') && s.has('e1c1'));
  // Zielfeld g1 angegriffen
  s = legalSet('6r1/4k3/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.ok(!s.has('e1g1') && s.has('e1c1'));
  // Durchgangsfeld d1 angegriffen: lang verboten
  s = legalSet('3r4/4k3/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.ok(s.has('e1g1') && !s.has('e1c1'));
  // König im Schach: gar keine Rochade
  s = legalSet('4r3/3k4/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.ok(!s.has('e1g1') && !s.has('e1c1'));
  // b1 darf angegriffen sein (nur der Turm quert es)
  s = legalSet('1r2k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.ok(s.has('e1c1'));
  // Felder besetzt
  s = legalSet('r3k2r/8/8/8/8/8/8/RN2K2R w KQkq - 0 1');
  assert.ok(s.has('e1g1') && !s.has('e1c1'));
  s = legalSet('r3k2r/8/8/8/8/8/8/R3KN1R w KQkq - 0 1');
  assert.ok(!s.has('e1g1') && s.has('e1c1'));
  // ohne Recht
  s = legalSet('r3k2r/8/8/8/8/8/8/R3K2R w Qkq - 0 1');
  assert.ok(!s.has('e1g1') && s.has('e1c1'));
});

test('Rochade: Turm und König werden richtig versetzt, Rechte verfallen', () => {
  const p = Position.fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  play(p, 'e1g1');
  assert.equal(p.toFEN(), 'r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1');
  play(p, 'e8c8');
  assert.equal(p.toFEN(), '2kr3r/8/8/8/8/8/8/R4RK1 w - - 2 2');
  p.unmake(); p.unmake();
  assert.equal(p.toFEN(), 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  // Turmzug und Turmschlag nehmen das jeweilige Recht
  const q = Position.fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  play(q, 'a1a8');
  assert.equal(q.toFEN().split(' ')[2], 'Kk', 'weiß verliert Q (Turm zog), schwarz verliert q (Turm geschlagen)');
  play(q, 'e8d7');
  assert.equal(q.toFEN().split(' ')[2], 'K');
  play(q, 'e1e2');
  assert.equal(q.toFEN().split(' ')[2], '-');
  // der Turm auf der h-Linie nimmt das kurze Recht mit
  const r = Position.fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  play(r, 'h1h2');
  assert.equal(r.toFEN().split(' ')[2], 'Qkq');
  play(r, 'h8h7');
  assert.equal(r.toFEN().split(' ')[2], 'Qq');
});

test('en passant: Schlag, Verfall, Entdeckungsschach und Notation', () => {
  const p = Position.fromFEN('rnbqkbnr/pppp1ppp/8/8/4p3/8/PPPPPPPP/RNBQKBNR w KQkq - 0 3');
  play(p, 'd2d4');
  assert.equal(p.toFEN().split(' ')[3], 'd3');
  const ms = p.legalMoves();
  const ep = ms.find((m) => moveStr(m) === 'e4d3');
  assert.ok(ep, 'en passant ist legal');
  assert.equal(p.san(ep), 'exd3');
  p.make(ep);
  assert.equal(p.b[parseSq('d4')], 0, 'der geschlagene Bauer ist weg');
  assert.equal(p.cnt[1], 7);
  p.unmake();
  assert.equal(p.b[parseSq('d4')], 1, 'Bauer wieder da');
  assert.equal(p.toFEN().split(' ')[3], 'd3');
  // verfällt nach einem anderen Zug
  const q = Position.fromFEN('rnbqkbnr/pppp1ppp/8/8/4p3/8/PPPPPPPP/RNBQKBNR w KQkq - 0 3');
  playAll(q, 'd2d4 a7a6 a2a3');
  assert.ok(!legalSet(q.toFEN()).has('e4d3'));
  // Entdeckungsschach: Der Schlag b5xc6 würde die Dame... den König a5 dem Turm h5 aussetzen
  const pin = Position.fromFEN('8/8/8/KPp4r/8/8/8/7k w - c6 0 1');
  assert.ok(!legalSet('8/8/8/KPp4r/8/8/8/7k w - c6 0 1').has('b5c6'));
  assert.equal(pin.toFEN().split(' ')[3], '-', 'nicht legaler en passant wird nicht gespeichert');
  assert.ok(legalSet('8/8/8/1Pp5/8/8/8/K6k w - c6 0 1').has('b5c6'), 'ohne Fesselung ist er legal');
  // Notation und Zähler
  assert.ok(sanSet('rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 3').has('dxe3'));
});

test('Umwandlung: alle vier Figuren, mit und ohne Schlag, Notation', () => {
  const fen = '1n5k/P7/8/8/8/8/8/K7 w - - 0 1';
  const s = legalSet(fen);
  for (const m of ['a7a8q', 'a7a8r', 'a7a8b', 'a7a8n', 'a7b8q', 'a7b8r', 'a7b8b', 'a7b8n']) assert.ok(s.has(m), m);
  assert.equal([...s].filter((m) => m.startsWith('a7')).length, 8);
  const san = sanSet(fen);
  assert.ok(san.has('a8=D'), 'Dame auf a8 (der Springer auf b8 deckt den König): ' + [...san].join(' '));
  assert.ok(san.has('axb8=D+') && san.has('axb8=T+'), 'nach dem Schlag auf b8 ist die Reihe offen: Schach');
  assert.ok(san.has('a8=S') && san.has('axb8=L') && san.has('a8=T'));
  const p = Position.fromFEN(fen);
  play(p, 'a7a8n');
  assert.equal(p.b[parseSq('a8')], 2, 'Springer steht auf a8');
  assert.equal(p.cnt[1], 0, 'kein Bauer mehr');
  p.unmake();
  assert.equal(p.b[parseSq('a7')], 1, 'Zurücknehmen bringt den Bauern wieder');
  // schwarze Umwandlung
  assert.ok(legalSet('4k3/8/8/8/8/8/p7/4K3 b - - 0 1').has('a2a1n'));
});

test('Matt und Patt', () => {
  const p = Position.fromFEN(START_FEN);
  playAll(p, 'f2f3 e7e5 g2g4');
  assert.equal(p.gameEnd(true), null);
  const m = play(p, 'd8h4');
  assert.deepEqual(p.gameEnd(true), { kind: 'mate' });
  assert.ok(p.inCheck());
  p.unmake();
  assert.equal(p.san(m), 'Dh4#');
  const st = Position.fromFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.ok(!st.inCheck());
  assert.deepEqual(st.gameEnd(true), { kind: 'stalemate' });
  assert.equal(st.legalMoves().length, 0);
});

test('Remis: unzureichendes Material (alle Fälle)', () => {
  const ins = (fen) => Position.fromFEN(fen).insufficientMaterial();
  assert.equal(ins('8/8/8/4k3/8/8/8/4K3 w - - 0 1'), true, 'K gegen K');
  assert.equal(ins('8/8/8/4k3/8/8/8/3BK3 w - - 0 1'), true, 'K+L gegen K');
  assert.equal(ins('8/8/8/4k3/8/8/8/3NK3 w - - 0 1'), true, 'K+S gegen K');
  assert.equal(ins('4kn2/8/8/8/8/8/8/4K3 w - - 0 1'), true, 'K gegen K+S (Schwarz)');
  assert.equal(ins('5b2/8/8/4k3/8/8/8/2B1K3 w - - 0 1'), true, 'K+L gegen K+L, gleichfarbig');
  assert.equal(ins('2b5/8/8/4k3/8/8/8/2B1K3 w - - 0 1'), false, 'K+L gegen K+L, verschiedenfarbig');
  assert.equal(ins('8/8/8/4k3/8/8/8/2NNK3 w - - 0 1'), false, 'K+S+S gegen K');
  assert.equal(ins('4k3/8/8/8/8/8/8/2BBK3 w - - 0 1'), false, 'zwei Läufer auf verschiedenen Farben');
  assert.equal(ins('4k3/8/8/8/8/8/P7/4K3 w - - 0 1'), false, 'Bauer');
  assert.equal(ins('4k3/8/8/8/8/8/8/R3K3 w - - 0 1'), false, 'Turm');
  assert.equal(ins('4k3/8/8/8/8/8/8/Q3K3 w - - 0 1'), false, 'Dame');
  assert.equal(ins('4k3/8/8/8/8/8/8/1BN1K3 w - - 0 1'), false, 'Läufer und Springer');
  assert.deepEqual(Position.fromFEN('8/8/8/4k3/8/8/8/3BK3 w - - 0 1').gameEnd(false), { kind: 'insufficient' });
});

test('Remis: dreifache Wiederholung (Stellung = Figuren, Zugrecht, Rochaderechte, en passant)', () => {
  const p = Position.fromFEN(START_FEN);
  playAll(p, 'g1f3 g8f6 f3g1 f6g8');
  assert.equal(p.repetitions(), 2);
  assert.equal(p.gameEnd(true), null);
  playAll(p, 'g1f3 g8f6 f3g1 f6g8');
  assert.equal(p.repetitions(), 3);
  assert.deepEqual(p.gameEnd(true), { kind: 'repetition3' });
  assert.equal(p.gameEnd(false), null, 'ohne automatisches Remis zählt erst die fünffache');
  playAll(p, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
  assert.equal(p.repetitions(), 5);
  assert.deepEqual(p.gameEnd(false), { kind: 'repetition5' });

  // Gleiche Figuren, aber andere Rochaderechte: keine Wiederholung
  const q = Position.fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  playAll(q, 'e1f1 e8f8 f1e1 f8e8');
  assert.equal(q.repetitions(), 1, 'Rechte sind weg, die Stellung ist eine andere');
  playAll(q, 'e1f1 e8f8 f1e1 f8e8');
  assert.equal(q.repetitions(), 2, 'jetzt wiederholt sich die Stellung ohne Rechte');

  // Zugrecht zählt: gleiche Figuren, anderer Spieler am Zug
  const w = Position.fromFEN('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
  const b = Position.fromFEN('4k3/8/8/8/8/8/8/R3K3 b - - 0 1');
  assert.ok(w.lo !== b.lo || w.hi !== b.hi);
  // en passant zählt nur, wenn der Schlag wirklich möglich ist
  const e1 = Position.fromFEN('4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 1');
  const e2 = Position.fromFEN('4k3/8/8/8/3pP3/8/8/4K3 b - - 0 1');
  assert.ok(e1.lo !== e2.lo || e1.hi !== e2.hi, 'mit möglichem Schlag ist die Stellung eine andere');
  const e3 = Position.fromFEN('4k3/8/8/8/4P3/8/8/4K3 b - e3 0 1');
  const e4 = Position.fromFEN('4k3/8/8/8/4P3/8/8/4K3 b - - 0 1');
  assert.ok(e3.lo === e4.lo && e3.hi === e4.hi, 'ohne schlagenden Bauern wird die en-passant-Angabe ignoriert');
});

test('Remis: 50-Züge-Regel und 75-Züge-Regel, Matt hat Vorrang', () => {
  const p = Position.fromFEN('4k3/8/8/8/8/8/R7/4K3 w - - 99 80');
  play(p, 'a2a3');
  assert.equal(p.half, 100);
  assert.deepEqual(p.gameEnd(true), { kind: 'moves50' });
  assert.equal(p.gameEnd(false), null);
  const q = Position.fromFEN('4k3/8/8/8/8/8/R7/4K3 w - - 149 120');
  play(q, 'a2a3');
  assert.deepEqual(q.gameEnd(false), { kind: 'moves75' });
  assert.deepEqual(q.gameEnd(true), { kind: 'moves75' });
  const r = Position.fromFEN('7k/8/6K1/8/8/8/8/R7 w - - 149 100');
  play(r, 'a1a8');
  assert.equal(r.half, 150);
  assert.deepEqual(r.gameEnd(true), { kind: 'mate' }, 'Matt im 75. Zug gewinnt');
  // Bauernzug und Schlag setzen den Zähler zurück
  const s = Position.fromFEN('4k3/p7/8/8/8/8/R7/4K3 w - - 40 60');
  play(s, 'a2a7');
  assert.equal(s.half, 0);
});

test('Notation: Eindeutigkeit, Schach, Matt, Rochade, Schlagzüge', () => {
  const a = sanSet('1n2k3/8/5n2/8/8/8/8/4K3 b - - 0 1');
  assert.ok(a.has('Sbd7') && a.has('Sfd7'), [...a].join(' '));
  const b = sanSet('4k3/8/8/R7/8/8/8/R3K3 w - - 0 1');
  assert.ok(b.has('T1a3') && b.has('T5a3'), [...b].join(' '));
  const c = sanSet('4k3/8/8/8/8/Q1Q5/8/Q3K3 w - - 0 1');
  assert.ok(c.has('D1c1') && c.has('Da3c1') && c.has('Dcc1'), [...c].join(' '));
  const d = sanSet('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.ok(d.has('O-O') && d.has('O-O-O') && d.has('Txa8+') && d.has('Kd2'));
  assert.ok(sanSet('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1').has('exd5'));
  assert.ok(sanSet('4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1').has('Dxd5'));
  assert.ok(sanSet('4k3/8/8/8/8/8/8/R3K3 w - - 0 1').has('Ta8+'));
  assert.ok(sanSet('4k3/8/8/8/8/8/8/3QK3 w - - 0 1').has('Da4+'));
  // Die Notation nimmt die Stellung nicht mit
  const p = Position.fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const before = p.toFEN();
  p.legalMoves().forEach((m) => p.san(m));
  assert.equal(p.toFEN(), before);
});

test('Vorgabe: Startstellungen für beide Farben', () => {
  assert.equal(startFen('none'), START_FEN);
  assert.equal(startFen('queen', BLACK), 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(startFen('queen', WHITE), 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1');
  assert.equal(startFen('rook', BLACK), '1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQk - 0 1');
  assert.equal(startFen('rook', WHITE), 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1');
  assert.equal(startFen('bishop', BLACK), 'rn1qkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(startFen('knight', WHITE), 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1');
  assert.equal(startFen('pawn', BLACK), 'rnbqkbnr/ppppp1pp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(startFen('pawn', WHITE), 'rnbqkbnr/pppppppp/8/8/8/8/PPPPP1PP/RNBQKBNR w KQkq - 0 1');
  for (const h of ['queen', 'rook', 'bishop', 'knight', 'pawn']) {
    for (const c of [WHITE, BLACK]) {
      const p = Position.fromFEN(startFen(h, c));
      assert.ok(p.legalMoves().length >= 16, h);
      assert.equal(p.toFEN(), startFen(h, c), 'FEN-Rundreise ' + h);
    }
  }
  // ohne Turm gibt es keine lange Rochade
  const p = Position.fromFEN('1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQk - 0 1');
  assert.equal(p.toFEN().split(' ')[2], 'KQk');
});

// ------------------------------------------------------------ Optionen und Konfiguration

test('Konfiguration: Standardwerte stabil, Unsinn wird bereinigt, Querbedingungen', () => {
  const d = schach.defaults();
  assert.deepEqual(schach.sanitize(d), d);
  assert.deepEqual(schach.sanitize(schach.sanitize({ minutes: 999, handicap: 'x' })), schach.sanitize({ minutes: 999, handicap: 'x' }), 'idempotent');
  const c = schach.sanitize({ colors: 'x', handicap: 5, handicapFor: {}, minutes: 'abc', increment: -4, autoDraw: 'maybe', drawOffers: 'true' });
  assert.equal(c.colors, 'random');
  assert.equal(c.handicap, 'none');
  assert.equal(c.handicapFor, 'first');
  assert.equal(c.minutes, 0);
  assert.equal(c.increment, 0);
  assert.equal(c.autoDraw, false);
  assert.equal(c.drawOffers, true);
  assert.equal(c.hints, true, 'fehlende Angabe → Standardwert');
  const g = schach.sanitize({ minutes: 500, increment: 99, handicap: 'rook', handicapFor: 'second' });
  assert.equal(g.minutes, 60);
  assert.equal(g.increment, 30);
  assert.equal(g.handicapFor, 'second');
  assert.equal(schach.sanitize({ minutes: 0, increment: 12 }).increment, 0, 'Zeitgutschrift ohne Uhr entfällt');
  assert.equal(schach.sanitize({ handicap: 'none', handicapFor: 'second' }).handicapFor, 'first', 'ohne Vorgabe entfällt die Wahl');
  assert.equal(schach.sanitize(null).minutes, 0);
  assert.deepEqual(schach.players(c), { min: 2, max: 2 });
  assert.equal(schach.soon, undefined);
});

test('Option Farbverteilung: zufällig oder erster Platz spielt Weiß', () => {
  assert.equal(newEngine({ colors: 'first' }, undefined, () => 0.9).white, 0);
  assert.equal(newEngine({ colors: 'first' }, undefined, () => 0.1).white, 0);
  assert.equal(newEngine({ colors: 'random' }, undefined, () => 0.1).white, 0);
  assert.equal(newEngine({ colors: 'random' }, undefined, () => 0.9).white, 1);
  const e = newEngine({ colors: 'random' }, undefined, () => 0.9);
  assert.deepEqual(e.awaiting(), ['b'], 'Weiß (Sitz 2) beginnt');
  assert.equal(e.view('a').white, 1);
  assert.equal(mv(e, 'a', 'e2', 'e4').ok, false);
  assert.equal(mv(e, 'b', 'e2', 'e4').ok, true);
});

test('Option Vorgabe: dem Gegner der begünstigten Seite fehlt die Figur', () => {
  const missing = (e, color) => boardArray(e.pos).filter((x) => x && x[0] === color).length;
  for (const h of ['queen', 'rook', 'bishop', 'knight', 'pawn']) {
    // Sitz 1 ('a') begünstigt, Weiß = Sitz 1 → Schwarz (Ben) fehlt die Figur
    let e = newEngine({ handicap: h, handicapFor: 'first' });
    assert.equal(missing(e, 'w'), 16, h);
    assert.equal(missing(e, 'b'), 15, h + ': Ben fehlt eine Figur');
    assert.equal(e.view('a').opts.handicapVictim, 1);
    // Sitz 2 begünstigt → Anna fehlt die Figur
    e = newEngine({ handicap: h, handicapFor: 'second' });
    assert.equal(missing(e, 'w'), 15, h + ': Anna fehlt eine Figur');
    assert.equal(missing(e, 'b'), 16, h);
    assert.equal(e.view('b').opts.handicapVictim, 0);
  }
  // Die Vorgabe folgt dem Sitz, nicht der Farbe
  const e = newEngine({ handicap: 'queen', handicapFor: 'first', colors: 'random' }, undefined, () => 0.9);
  assert.equal(e.white, 1);
  assert.equal(e.pos.cnt[5], 0, 'Ben (Weiß, Gegner der begünstigten Anna) startet ohne Dame');
  assert.equal(e.pos.cnt[5 | 8], 1, 'Anna (Schwarz) behält ihre Dame');
});

test('Option Vorgabe: die richtige Figur fehlt, Rochaderechte passen', () => {
  const fenOf = (h, o = {}) => newEngine({ handicap: h, ...o }).startFen;
  assert.equal(fenOf('queen'), 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(fenOf('rook'), '1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQk - 0 1');
  assert.equal(fenOf('bishop'), 'rn1qkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(fenOf('knight'), 'r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(fenOf('pawn'), 'rnbqkbnr/ppppp1pp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(fenOf('rook', { handicapFor: 'second' }), 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1');
  // Material in der Sicht
  assert.equal(newEngine({ handicap: 'queen' }).view('a').material, 9);
  assert.equal(newEngine({ handicap: 'queen', handicapFor: 'second' }).view('a').material, -9);
  assert.equal(newEngine({ handicap: 'pawn' }).view('a').material, 1);
});

// ------------------------------------------------------------ Engine: Aktionen und Ablehnung

test('Engine: ein ganzes Spiel (Narrenmatt) mit Ergebnis und Sicht', () => {
  const e = newEngine();
  assert.deepEqual(e.awaiting(), ['a']);
  assert.equal(e.result(), null);
  playLine(e, 'f2f3 e7e5 g2g4');
  const mid = e.view('b');
  assert.equal(mid.status, 'running');
  assert.deepEqual(mid.moves, ['f3', 'e5', 'g4']);
  playLine(e, 'd8h4');
  assert.deepEqual(e.awaiting(), []);
  const r = e.result();
  assert.deepEqual(r, { winners: ['b'], draw: false, reason: 'Schachmatt.' });
  const v = e.view('a');
  assert.equal(v.status, 'over');
  assert.equal(v.reasonCode, 'mate');
  assert.equal(v.check, 'e1');
  assert.deepEqual(v.outcome, r);
  assert.equal(v.toMove, -1);
  assert.equal(v.legal, null);
  assert.equal(v.moves.at(-1), 'Dh4#');
  assert.equal(mv(e, 'a', 'e1', 'f2').ok, false, 'nach Spielende kein Zug mehr');
  assert.equal(e.act('a', { t: 'resign' }).ok, false);
});

test('Engine: ungültige und feindliche Aktionen werden abgelehnt, ohne zu werfen', () => {
  const e = newEngine();
  const bad = (id, a, re) => {
    const r = e.act(id, a);
    assert.equal(r.ok, false, JSON.stringify(a));
    if (re) assert.match(r.error, re);
    assert.equal(typeof r.error, 'string');
  };
  bad('a', { t: 'move', from: 'e2', to: 'e5' }, /nicht erlaubt/);
  bad('b', { t: 'move', from: 'e7', to: 'e5' }, /nicht dran/);
  bad('zuschauer', { t: 'move', from: 'e2', to: 'e4' }, /nicht mit/);
  bad('a', { t: 'move', from: 'e7', to: 'e5' }, /nicht erlaubt/);
  bad('a', { t: 'move', from: 'e2', to: 'e4', promo: 'q' }, /keine Umwandlung/);
  bad('a', { t: 'move', from: 'z9', to: 'e4' }, /Feld/);
  bad('a', { t: 'move', from: 'e2' }, /Feld/);
  bad('a', { t: 'move', from: 12, to: 28 });
  bad('a', { t: 'move', from: ['e2'], to: 'e4' });
  bad('a', { t: 'move', from: { toString: () => 'e2' }, to: 'e4' });
  bad('a', { t: 'move', from: 'e2', to: 'e4', promo: 'k' }, /Umwandlungsfigur/);
  bad('a', { t: 'move', from: 'e2', to: 'e4', promo: 'constructor' }, /Umwandlungsfigur/);
  bad('a', { t: 'move', from: 'e2', to: 'e4', promo: 5 }, /Umwandlungsfigur/);
  bad('a', { t: 'move', from: 'e2', to: 'e4', promo: 'qq' }, /Umwandlungsfigur/);
  bad('a', { t: 'move', from: 'a1', to: 'a1' });
  bad('a', { t: 'cheat' }, /Unbekannt/);
  bad('a', { t: 5 });
  bad('a', { t: '__proto__' });
  bad('a', {});
  bad('a', null);
  bad('a', undefined);
  bad('a', 'move');
  bad('a', 42);
  bad('a', []);
  bad(null, { t: 'resign' });
  bad(undefined, { t: 'resign' });
  bad('a', { t: 'acceptDraw' }, /kein Remisangebot/);
  bad('a', { t: 'declineDraw' }, /kein Remisangebot/);
  assert.equal(e.log.length, 0, 'nichts davon hat die Stellung verändert');
  assert.equal(e.pos.toFEN(), START_FEN);
  assert.equal(mv(e, 'a', 'e2', 'e4').ok, true);
  assert.equal(mv(e, 'a', 'd2', 'd4').ok, false, 'zweimal hintereinander');
});

test('Engine: Umwandlung braucht eine Figur, Rochade, en passant und Schlag laufen über act', () => {
  const e = engineAt('1n5k/P7/8/8/8/8/8/K7 w - - 0 1');
  let r = mv(e, 'a', 'a7', 'a8');
  assert.match(r.error, /Wähle eine Figur/);
  r = mv(e, 'a', 'a7', 'a8', 'k');
  assert.equal(r.ok, false);
  assert.equal(mv(e, 'a', 'a7', 'b8', 'n').ok, true);
  assert.equal(e.view('a').moves[0], 'axb8=S');
  assert.deepEqual(e.view('a').captured.b, ['bn']);

  const c = engineAt('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(mv(c, 'a', 'e1', 'g1').ok, true);
  assert.equal(c.view('a').moves[0], 'O-O');
  assert.equal(c.view('a').board[61], 'wR', 'Turm auf f1');
  assert.equal(mv(c, 'b', 'e8', 'c8').ok, true);

  const p = newEngine();
  playLine(p, 'e2e4 a7a6 e4e5 d7d5');
  assert.deepEqual(p.view('a').legal.filter((m) => m.from === 'e5').map((m) => m.to).sort(), ['d6', 'e6']);
  playLine(p, 'e5d6');
  assert.equal(p.view('a').moves.at(-1), 'exd6');
  assert.deepEqual(p.view('a').captured.b, ['bp']);
  assert.equal(p.view('a').board[19], 'wP', 'Bauer steht auf d6');
  assert.equal(p.view('a').board[27], null, 'der geschlagene Bauer auf d5 ist weg');
});

// ------------------------------------------------------------ Remisangebote, Aufgabe, Remisregeln in der Engine

test('Aufgabe: beide Sitze jederzeit, auch außerhalb des eigenen Zuges', () => {
  let e = newEngine();
  assert.equal(e.act('b', { t: 'resign' }).ok, true, 'Schwarz gibt auf, obwohl Weiß am Zug ist');
  assert.deepEqual(e.result(), { winners: ['a'], draw: false, reason: 'Ben hat aufgegeben.' });
  assert.equal(e.view('a').reasonCode, 'resign');
  e = newEngine();
  assert.equal(e.act('a', { t: 'resign' }).ok, true);
  assert.deepEqual(e.result().winners, ['b']);
  assert.equal(e.act('zz', { t: 'resign' }).ok, false);
});

test('Remisangebot: Angebot, Annahme, Ablehnung, Verfall, Sperre', () => {
  let now = 1000;
  let e = newEngine({}, () => now);
  assert.equal(e.act('b', { t: 'offerDraw' }).ok, true, 'auch der Sitz ohne Zugrecht darf anbieten');
  assert.equal(e.view('a').drawOffer, 1);
  assert.deepEqual(e.awaiting(), ['a'], 'Antwortender ist zugleich der Spieler am Zug');
  assert.equal(e.act('b', { t: 'acceptDraw' }).ok, false, 'eigenes Angebot nicht annehmen');
  assert.match(e.act('b', { t: 'declineDraw' }).error, /eigenes Angebot/);
  assert.match(e.act('b', { t: 'offerDraw' }).error, /bereits/);
  assert.equal(e.act('a', { t: 'acceptDraw' }).ok, true);
  assert.deepEqual(e.result(), { winners: [], draw: true, reason: 'Remis durch Einigung.' });
  assert.equal(e.view('a').reasonCode, 'agreement');

  // Ablehnen, danach Sperre gegen schnelles Wiederholen
  e = newEngine({}, () => now);
  e.act('a', { t: 'offerDraw' });
  assert.deepEqual(e.awaiting(), ['a', 'b'], 'Antwortender wird zusätzlich erwartet (Bot soll antworten)');
  assert.equal(e.act('b', { t: 'declineDraw' }).ok, true);
  assert.equal(e.view('a').drawOffer, null);
  assert.match(e.act('a', { t: 'offerDraw' }).error, /warte/);
  now += OFFER_LOCK_MS + 1;
  assert.equal(e.act('a', { t: 'offerDraw' }).ok, true, 'nach der Sperre wieder erlaubt');

  // Der Angebotene zieht: Angebot verfällt; der Anbietende zieht: bleibt
  e = newEngine({}, () => now);
  e.act('b', { t: 'offerDraw' });
  assert.equal(mv(e, 'a', 'e2', 'e4').ok, true);
  assert.equal(e.view('a').drawOffer, null, 'Weiß (angeboten) zog → verfallen');
  assert.match(e.act('b', { t: 'offerDraw' }).error, /warte/, 'Sperre gilt auch nach verfallenem Angebot');
  e = newEngine({}, () => now);
  e.act('a', { t: 'offerDraw' });
  assert.equal(mv(e, 'a', 'e2', 'e4').ok, true);
  assert.equal(e.view('b').drawOffer, 0, 'Anbieter zog selbst → Angebot gilt weiter');
  assert.equal(mv(e, 'b', 'e7', 'e5').ok, true);
  assert.equal(e.view('b').drawOffer, null, 'Angebotener zog → Angebot verfallen');

  // Beide bieten an: Einigung
  e = newEngine({}, () => now);
  e.act('a', { t: 'offerDraw' });
  assert.equal(e.act('b', { t: 'offerDraw' }).ok, true);
  assert.equal(e.result().draw, true);
});

test('Option Remisangebote erlaubt: aus → Angebote und Antworten abgelehnt', () => {
  const e = newEngine({ drawOffers: false });
  assert.match(e.act('a', { t: 'offerDraw' }).error, /ausgeschaltet/);
  assert.match(e.act('b', { t: 'acceptDraw' }).error, /ausgeschaltet/);
  assert.match(e.act('b', { t: 'declineDraw' }).error, /ausgeschaltet/);
  assert.equal(e.view('a').drawOffer, null);
  assert.equal(e.view('a').opts.drawOffers, false);
  assert.equal(e.result(), null);
  assert.equal(newEngine({ drawOffers: true }).act('a', { t: 'offerDraw' }).ok, true);
});

test('Remisregeln in der Engine: Patt, unzureichendes Material, Wiederholung, 50/75 Züge, Option Remis automatisch', () => {
  // Patt
  let e = engineAt('7k/5Q2/8/6K1/8/8/8/8 w - - 0 1');
  assert.equal(mv(e, 'a', 'g5', 'g6').ok, true);
  assert.deepEqual(e.result(), { winners: [], draw: true, reason: 'Patt.' });
  assert.equal(e.view('a').reasonCode, 'stalemate');
  // unzureichendes Material durch Schlag
  e = engineAt('4k3/8/8/8/8/8/4p3/4K3 w - - 0 1');
  assert.equal(mv(e, 'a', 'e1', 'e2').ok, true);
  assert.equal(e.result().draw, true);
  assert.equal(e.view('a').reasonCode, 'insufficient');
  // dreifache Wiederholung: Option an
  e = newEngine({ autoDraw: true });
  playLine(e, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1');
  assert.equal(e.result(), null);
  playLine(e, 'f6g8');
  assert.deepEqual(e.result(), { winners: [], draw: true, reason: 'Dreifache Stellungswiederholung.' });
  assert.equal(e.view('a').reasonCode, 'repetition3');
  // Option aus: läuft weiter, erst fünffache Wiederholung beendet
  e = newEngine({ autoDraw: false });
  const loop = 'g1f3 g8f6 f3g1 f6g8';
  playLine(e, loop + ' ' + loop + ' ' + loop);
  assert.equal(e.result(), null, 'dreifach und vierfach ohne automatisches Remis: weiter');
  playLine(e, loop);
  assert.equal(e.view('a').reasonCode, 'repetition5');
  assert.equal(e.result().reason, 'Fünffache Stellungswiederholung.');
  // 50 Züge: nur mit der Option
  e = engineAt('4k3/8/8/8/8/8/R7/4K3 w - - 98 80', { autoDraw: true });
  playLine(e, 'a2a3 e8d8');
  assert.deepEqual(e.result(), { winners: [], draw: true, reason: '50-Züge-Regel.' });
  e = engineAt('4k3/8/8/8/8/8/R7/4K3 w - - 98 80', { autoDraw: false });
  playLine(e, 'a2a3 e8d8');
  assert.equal(e.result(), null);
  assert.equal(e.pos.half, 100);
  // 75 Züge: immer
  e = engineAt('4k3/8/8/8/8/8/R7/4K3 w - - 148 120', { autoDraw: false });
  playLine(e, 'a2a3 e8d8');
  assert.deepEqual(e.result(), { winners: [], draw: true, reason: '75-Züge-Regel.' });
  assert.equal(e.view('a').reasonCode, 'moves75');
  assert.equal(e.view('a').opts.autoDraw, false);
});

// ------------------------------------------------------------ Uhr

test('Uhr: Zeit zählt, Zeitgutschrift pro Zug, Anzeige erst beim Ausliefern', () => {
  let now = 0;
  const e = newEngine({ minutes: 1, increment: 2 }, () => now);
  assert.deepEqual(e.view('a').clocks, { w: 60000, b: 60000, running: 'w' });
  now = 5000;
  assert.deepEqual(e.view('a').clocks, { w: 55000, b: 60000, running: 'w' }, 'Weiß läuft, ohne dass etwas geschah');
  assert.equal(mv(e, 'a', 'e2', 'e4').ok, true);
  assert.deepEqual(e.view('b').clocks, { w: 57000, b: 60000, running: 'b' }, '60 s − 5 s + 2 s');
  now = 8000;
  assert.deepEqual(e.view('b').clocks, { w: 57000, b: 57000, running: 'b' });
  assert.equal(mv(e, 'b', 'e7', 'e5').ok, true);
  assert.deepEqual(e.view('b').clocks, { w: 57000, b: 59000, running: 'w' });
  assert.equal(e.view('a').timer, null);
  // Ohne Uhr gibt es keine Anzeige
  const n = newEngine({ minutes: 0 }, () => now);
  assert.equal(n.view('a').clocks, null);
  assert.equal(n.tick(now + 1e9), false);
});

test('Option Bedenkzeit und Zeitgutschrift wirken', () => {
  let now = 0;
  const a = newEngine({ minutes: 3 }, () => now);
  assert.equal(a.view('a').clocks.w, 180000);
  const b = newEngine({ minutes: 10, increment: 0 }, () => now);
  mv(b, 'a', 'e2', 'e4');
  assert.equal(b.view('a').clocks.w, 600000, 'ohne Gutschrift keine Gutschrift');
  const c = newEngine({ minutes: 10, increment: 7 }, () => now);
  mv(c, 'a', 'e2', 'e4');
  assert.equal(c.view('a').clocks.w, 607000);
  assert.equal(c.view('a').opts.increment, 7);
});

test('Uhr: Zeitüberschreitung verliert (Tick), danach keine Aktionen mehr', () => {
  let now = 0;
  const e = newEngine({ minutes: 1 }, () => now);
  mv(e, 'a', 'e2', 'e4');
  now = 59000;
  assert.equal(e.tick(now), false);
  now = 61000; // Schwarz hat seit 0 s gedacht → 61 s > 60 s
  assert.equal(e.tick(now), true);
  assert.deepEqual(e.result(), { winners: ['a'], draw: false, reason: 'Zeit abgelaufen: Ben hat keine Zeit mehr.' });
  assert.equal(e.view('a').reasonCode, 'timeout');
  assert.equal(e.view('a').clocks.b, 0);
  assert.equal(e.view('a').clocks.running, null);
  assert.equal(e.tick(now + 1000), false, 'nur einmal melden');
  assert.equal(mv(e, 'b', 'e7', 'e5').ok, false);
});

test('Uhr: ein Zug nach Ablauf der Zeit zählt nicht, der Tick meldet das Ende danach trotzdem', () => {
  let now = 0;
  const e = newEngine({ minutes: 1 }, () => now);
  now = 61000;
  const r = mv(e, 'a', 'e2', 'e4');
  assert.equal(r.ok, false, 'Weiß hat überzogen');
  assert.equal(e.result().winners[0], 'b');
  assert.equal(e.tick(now), true, 'die Session erfährt von der Änderung');
  assert.equal(e.tick(now), false);
  assert.equal(e.pos.toFEN(), START_FEN, 'der Zug wurde nicht ausgeführt');
});

test('Uhr: Zeitüberschreitung ohne Mattmöglichkeit des Gegners ist Remis', () => {
  const flag = (fen, o = {}) => {
    let now = 0;
    const e = engineAt(fen, { minutes: 1, ...o }, () => now);
    now = 61000;
    assert.equal(e.tick(now), true);
    return e;
  };
  const verdict = (fen) => { const r = flag(fen).result(); return r.draw ? 'remis' : r.winners[0]; };
  // Schwarz überzieht, Weiß hat einen Turm → Weiß gewinnt
  assert.equal(verdict('4k3/8/8/8/8/8/8/R3K3 b - - 0 1'), 'a');
  // Weiß überzieht, Schwarz hat nur den König → Remis
  assert.equal(verdict('4k3/8/8/8/8/8/8/R3K3 w - - 0 1'), 'remis');
  assert.equal(flag('4k3/8/8/8/8/8/8/R3K3 w - - 0 1').view('a').reasonCode, 'timeoutDraw');
  assert.equal(verdict('4k3/8/8/8/8/8/8/3BK3 w - - 0 1'), 'remis');
  // Schwarz hat noch einen Bauern (kann umwandeln) → Zeitverlust
  assert.equal(verdict('4k3/p7/8/8/8/8/8/3QK3 w - - 0 1'), 'b');
  // Schwarz hat einen Läufer und Weiß noch Material: Matt ist mit Mithilfe denkbar → Zeitverlust
  assert.equal(verdict('3bk3/8/8/8/8/8/8/3QK3 w - - 0 1'), 'b');
  assert.equal(verdict('4kb2/8/8/8/8/8/8/4K1N1 w - - 0 1'), 'b');
  // Weiß hat nur K+S gegen den blanken König → Remis, mit zwei Springern nicht
  assert.equal(verdict('4k3/8/8/8/8/8/8/4K1N1 b - - 0 1'), 'remis');
  assert.equal(verdict('4k3/8/8/8/8/8/8/3NNK2 b - - 0 1'), 'a');
  // mehrere Läufer: gleichfarbig reicht nicht, verschiedenfarbig schon
  assert.equal(verdict('4k3/8/8/8/8/4B3/8/2B1K3 b - - 0 1'), 'remis');
  assert.equal(verdict('4k3/8/8/8/8/8/8/2B1KB2 b - - 0 1'), 'a');
  // Ohne Zeitüberschreitung bleibt das Spiel bei normaler Stellung offen
  let now = 0;
  const e = engineAt('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', { minutes: 1 }, () => now);
  now = 30000;
  assert.equal(e.tick(now), false);
  assert.equal(e.result(), null);
});

// ------------------------------------------------------------ Sichten

test('Sicht: Pflichtfelder, reines JSON, Zuschauer, Hinweise, Wiederverbinden', () => {
  const e = newEngine();
  playLine(e, 'e2e4 e7e5 g1f3');
  const v = e.view('b');
  assert.equal(v.game, 'schach');
  assert.deepEqual(v.seats.map((s) => [s.id, s.name, s.bot, s.out]), [['a', 'Anna', false, false], ['b', 'Ben', false, false]]);
  assert.equal(v.you, 1);
  assert.equal(v.outcome, null);
  assert.equal(v.timer, null);
  assert.equal(typeof v.roundId, 'string');
  assert.equal(v.board.length, 64);
  assert.equal(v.white, 0);
  assert.equal(v.toMove, 1);
  assert.equal(v.status, 'running');
  assert.deepEqual(v.last, { from: 'g1', to: 'f3' });
  assert.deepEqual(v.moves, ['e4', 'e5', 'Sf3']);
  assert.deepEqual(v.uci, ['e2e4', 'e7e5', 'g1f3']);
  assert.equal(v.startFen, START_FEN);
  assert.equal(v.material, 0);
  assert.equal(v.drawOffer, null);
  assert.equal(v.reasonCode, null);
  assert.equal(v.check, null);
  assert.equal(v.clocks, null);
  assert.equal(v.legal.length, 29, 'Schwarz hat nach 1.e4 e5 2.Sf3 genau 29 Züge');
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v, 'reines JSON');
  // nur der Spieler am Zug bekommt die legalen Züge
  assert.equal(e.view('a').legal, null);
  const spec = e.view('zuschauer');
  assert.equal(spec.you, -1);
  assert.equal(spec.legal, null);
  assert.equal(spec.board.length, 64);
  assert.deepEqual(spec.moves, v.moves);
  // Wiederverbinden: dieselbe Sicht, und aus Startstellung + Zügen lässt sich alles nachspielen
  assert.deepEqual(e.view('b'), v);
  const p = Position.fromFEN(v.startFen);
  for (const u of v.uci) play(p, u);
  assert.deepEqual(boardArray(p), v.board);
  assert.equal(p.toFEN(), e.pos.toFEN());
});

test('Sicht: Schach, letzter Zug, geschlagene Figuren, Materialdifferenz', () => {
  const e = newEngine();
  playLine(e, 'e2e4 d7d5 e4d5 d8d5 b1c3');
  let v = e.view('a');
  assert.deepEqual(v.captured, { w: ['wP'], b: ['bp'] });
  assert.equal(v.material, 0);
  playLine(e, 'd5d2');
  v = e.view('a');
  assert.equal(v.check, 'e1', 'der weiße König steht im Schach');
  assert.equal(v.status, 'check');
  assert.equal(v.captured.w.length, 2);
  assert.equal(v.material, -1);
  assert.deepEqual(v.legal.map((m) => m.from + m.to).sort(), ['c1d2', 'd1d2', 'e1d2'], 'nur Schlagen der Dame');
});

test('Option Zielfelder anzeigen: aus → die Sicht enthält keine legalen Züge', () => {
  const on = newEngine({ hints: true });
  assert.equal(on.view('a').legal.length, 20);
  assert.equal(on.view('a').opts.hints, true);
  const off = newEngine({ hints: false });
  assert.equal(off.view('a').legal, null);
  assert.equal(off.view('a').opts.hints, false);
  assert.equal(mv(off, 'a', 'e2', 'e4').ok, true, 'ziehen geht trotzdem');
  assert.equal(mv(off, 'b', 'e7', 'e4').ok, false, 'die Engine lehnt Illegales unabhängig von der Anzeige ab');
});

test('Sicht: bleibt auch in sehr langen Partien klein', () => {
  const rng = seeded(11);
  const e = newEngine({ autoDraw: false });
  let n = 0;
  while (!e.result() && n < 600) {
    const ms = e.pos.legalMoves();
    const m = ms[Math.floor(rng() * ms.length)];
    const u = moveStr(m);
    assert.ok(mv(e, turnId(e), u.slice(0, 2), u.slice(2, 4), u[4]).ok);
    n++;
  }
  const size = JSON.stringify(e.view('a')).length;
  assert.ok(size < 30000, 'Größe ' + size + ' nach ' + n + ' Halbzügen');
});

test('Zuschauer und fremde IDs: kein Zugriff, Sicht ohne Bedienung', () => {
  const e = newEngine();
  assert.equal(e.act('zuschauer', { t: 'resign' }).ok, false);
  assert.equal(e.act('zuschauer', { t: 'offerDraw' }).ok, false);
  assert.equal(e.view('zuschauer').drawOffer, null);
  assert.equal(e.result(), null);
});

// ------------------------------------------------------------ Bots

const botEngine = (fen, o = {}, diffs = ['mittel', 'mittel']) => {
  const e = fen ? engineAt(fen, o) : newEngine(o);
  e.seats[0].bot = true; e.seats[0].diff = diffs[0];
  e.seats[1].bot = true; e.seats[1].diff = diffs[1];
  return e;
};
const botMove = (e, diff, opts = {}) => {
  const id = e.awaiting()[0];
  const a = schach.botAct(e, id, diff, { rng: seeded(3), budgetMs: 60, ...opts });
  return { id, a };
};
const uciOf = (a) => a.from + a.to + (a.promo || '');

test('Bots: finden Matt in 1 (beide Farben, alle Stufen)', () => {
  for (const [fen, move] of [
    ['6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d8'],
    ['3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1', 'd8d1'],
    ['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'h5f7'],
    // Matt nur durch Umwandlung in einen Springer (Dame und Turm geben kein Matt)
    ['6br/5Ppk/6pp/8/8/8/8/K7 w - - 0 1', 'f7f8n'],
    ['k7/8/8/8/8/6PP/5pPK/6BR b - - 0 1', 'f2f1n'],
  ]) {
    for (const diff of ['leicht', 'mittel', 'schwer']) {
      const e = botEngine(fen, {}, [diff, diff]);
      const { id, a } = botMove(e, diff);
      assert.equal(uciOf(a), move, diff + ' in ' + fen);
      assert.equal(e.act(id, a).ok, true);
      assert.equal(e.view('a').reasonCode, 'mate', diff);
    }
  }
});

/** Kann der Angreifer (am Zug) in höchstens n eigenen Zügen erzwungen matt setzen? Erschöpfende Suche. */
function mateIn(pos, n) {
  return pos.legalMoves().some((m) => forcesMate(pos, m, n));
}

/** Erzwingt der Zug `first` ein Matt in höchstens n eigenen Zügen (einschließlich dieses Zuges)? */
function forcesMate(pos, first, n) {
  pos.make(first);
  let ok;
  if (!pos.hasLegalMove()) ok = pos.inCheck();
  else if (n === 1) ok = false;
  else {
    ok = true;
    for (const reply of pos.legalMoves()) {
      pos.make(reply);
      const win = mateIn(pos, n - 1);
      pos.unmake();
      if (!win) { ok = false; break; }
    }
  }
  pos.unmake();
  return ok;
}
const forcedMateIn2 = (pos, first) => forcesMate(pos, first, 2);

test('Bot schwer: findet Matt in 2 im Zeitbudget (bekannte Aufgaben, beide Farben)', () => {
  const puzzles = [
    'kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1', // 1.Ta6! bxa6 2.b7#
    'r7/8/8/8/8/1p6/PP6/KBk5 b - - 0 1', // dasselbe mit vertauschten Farben
    'r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1', // 1.Sf6+! gxf6 2.Lxf7#
  ];
  for (const fen of puzzles) {
    const probe = Position.fromFEN(fen);
    assert.ok(probe.legalMoves().some((m) => forcedMateIn2(probe, m)), 'Aufgabe ist wirklich Matt in 2: ' + fen);
    const e = botEngine(fen, {}, ['schwer', 'schwer']);
    const t0 = Date.now();
    const { id, a } = botMove(e, 'schwer', { budgetMs: 700 });
    assert.ok(Date.now() - t0 < 3000, 'im Zeitbudget (Obergrenze nur gegen Hänger)');
    const chosen = Position.fromFEN(fen);
    const m = chosen.findLegal(parseSq(a.from), parseSq(a.to), a.promo ? CHAR_PROMO[a.promo] : 0);
    assert.ok(m !== null && forcedMateIn2(chosen, m), 'Zug ' + uciOf(a) + ' erzwingt Matt in 2 in ' + fen);
    assert.equal(e.act(id, a).ok, true);
  }
});

test('Bots: nehmen eine ungedeckte Dame', () => {
  for (const [fen, move] of [
    ['4k3/8/8/8/3q4/8/8/3RK3 w - - 0 1', 'd1d4'],
    ['3rk3/8/8/3Q4/8/8/8/4K3 b - - 0 1', 'd8d5'],
  ]) {
    for (const diff of ['mittel', 'schwer']) {
      const { a } = botMove(botEngine(fen, {}, [diff, diff]), diff);
      assert.equal(uciOf(a), move, diff);
    }
    // leicht patzt gelegentlich, schlägt freie Figuren aber fast immer
    let hits = 0;
    for (let s = 1; s <= 30; s++) {
      const e = botEngine(fen, {}, ['leicht', 'leicht']);
      const a = schach.botAct(e, e.awaiting()[0], 'leicht', { rng: seeded(s * 7919) });
      if (uciOf(a) === move) hits++;
    }
    assert.ok(hits >= 22, 'leicht schlug ' + hits + ' von 30 Mal die freie Dame');
  }
});

test('Bot leicht: setzt sich nicht selbst im ersten Zug matt', () => {
  // Nach 1.f3 e5 verliert 2.g4? sofort durch Dh4#
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2';
  for (let s = 1; s <= 60; s++) {
    const e = botEngine(fen, {}, ['leicht', 'leicht']);
    const a = schach.botAct(e, 'a', 'leicht', { rng: seeded(s * 104729) });
    assert.notEqual(uciOf(a), 'g2g4', 'Seed ' + s);
    assert.equal(e.act('a', a).ok, true);
  }
});

test('Bots: Stufen unterscheiden sich im Spielstil (Zufall, Variation in der Eröffnung)', () => {
  const firsts = new Set();
  for (let s = 1; s <= 10; s++) {
    const e = botEngine(null, {}, ['schwer', 'schwer']);
    firsts.add(uciOf(schach.botAct(e, 'a', 'schwer', { rng: seeded(s * 31337), budgetMs: 30 })));
  }
  assert.ok(firsts.size >= 2, 'schwer variiert die Eröffnung: ' + [...firsts].join(' '));
  const seen = new Set();
  for (let s = 1; s <= 10; s++) {
    const e = botEngine(null, {}, ['leicht', 'leicht']);
    seen.add(uciOf(schach.botAct(e, 'a', 'leicht', { rng: seeded(s * 7) })));
  }
  assert.ok(seen.size >= 3, 'leicht ist unberechenbar: ' + [...seen].join(' '));
});

test('Bots: ändern die Engine nicht, antworten nur wenn gefragt, Rechenzeit im Rahmen', () => {
  const e = botEngine('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  const before = [e.pos.toFEN(), e.pos.lo, e.pos.hi, e.pos.sp];
  for (const diff of ['leicht', 'mittel', 'schwer']) {
    const t0 = Date.now();
    const a = schach.botAct(e, 'a', diff, { rng: seeded(5), budgetMs: 150 });
    const ms = Date.now() - t0;
    assert.ok(ms < 2000, diff + ' brauchte ' + ms + ' ms (Budget 150 ms, Obergrenze nur gegen Hänger)');
    assert.ok(e.legal().some((m) => moveStr(m) === uciOf(a)), 'legaler Zug');
  }
  assert.deepEqual([e.pos.toFEN(), e.pos.lo, e.pos.hi, e.pos.sp], before);
  assert.equal(schach.botAct(e, 'b', 'schwer', { rng: seeded(1), budgetMs: 20 }), null, 'Schwarz ist nicht am Zug');
  playLine(botEngine(), 'e2e4');
  const over = newEngine();
  over.act('a', { t: 'resign' });
  assert.equal(schach.botAct(over, 'a', 'mittel', {}), null, 'nach Spielende nichts zu tun');
});

test('Bots: Remisangebote – leicht lehnt ab, mittel ab −200, schwer ab −100, selbst nie anbieten', () => {
  const losing = '4k3/8/8/8/8/8/8/QR2K3 b - - 0 1'; // Schwarz hat nur den König
  for (const [diff, answer] of [['leicht', 'declineDraw'], ['mittel', 'acceptDraw'], ['schwer', 'acceptDraw']]) {
    const e = botEngine(losing, {}, [diff, diff]);
    assert.equal(e.act('a', { t: 'offerDraw' }).ok, true);
    assert.deepEqual(e.awaiting(), ['b'], 'Schwarz ist am Zug und zugleich der Antwortende');
    const a = schach.botAct(e, 'b', diff, { rng: seeded(2), budgetMs: 100 });
    assert.deepEqual(a, { t: answer }, diff);
    assert.equal(e.act('b', a).ok, true);
    assert.equal(e.result() !== null, answer === 'acceptDraw');
  }
  // gleiche Stellung: alle lehnen ab
  for (const diff of ['leicht', 'mittel', 'schwer']) {
    const e = botEngine(null, {}, [diff, diff]);
    mv(e, 'a', 'e2', 'e4');
    e.act('a', { t: 'offerDraw' });
    assert.deepEqual(schach.botAct(e, 'b', diff, { rng: seeded(2), budgetMs: 80 }), { t: 'declineDraw' }, diff);
  }
  // Der Bot bietet nie selbst an und gibt nie auf (Züge sind immer 'move')
  const e = botEngine(losing, {}, ['schwer', 'schwer']);
  assert.equal(schach.botAct(e, 'b', 'schwer', { rng: seeded(2), budgetMs: 50 }).t, 'move');
});

test('Bot-Übernahme mitten im Spiel: gültige Aktion für beide Farben, alle Stufen, mit Vorgabe', () => {
  for (const handicap of ['none', 'queen', 'rook', 'bishop', 'knight', 'pawn']) {
    for (const forSeat of ['first', 'second']) {
      for (const diff of ['leicht', 'mittel', 'schwer']) {
        const rng = seeded(handicap.length * 17 + diff.length);
        const e = newEngine({ handicap, handicapFor: forSeat }, undefined, rng);
        // drei Züge von Hand, dann übernimmt ein Bot den Platz am Zug (Sitzobjekt wird verändert)
        for (let i = 0; i < 4; i++) {
          const ms = e.legal();
          const u = moveStr(ms[Math.floor(rng() * ms.length)]);
          assert.ok(mv(e, turnId(e), u.slice(0, 2), u.slice(2, 4), u[4]).ok);
        }
        const id = turnId(e);
        const seat = e.seats.find((s) => s.id === id);
        seat.bot = true;
        seat.diff = diff;
        assert.equal(e.view('a').seats.find((s) => s.id === id).bot, true, 'die Sicht liest bot frisch');
        const a = schach.botAct(e, id, diff, { rng, budgetMs: 40 });
        const r = e.act(id, a);
        assert.equal(r.ok, true, handicap + '/' + forSeat + '/' + diff + ': ' + JSON.stringify(a) + ' ' + r.error);
      }
    }
  }
});

test('Fuzz: Bot-Partien mit zufälligen Konfigurationen laufen sauber bis zum Ende', () => {
  const diffs = ['leicht', 'mittel', 'schwer'];
  const handicaps = ['none', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
  const cfgRng = seeded(2024);
  let games = 0;
  let totalPlies = 0;
  const reasons = new Set();
  for (let g = 0; g < 30; g++) {
    const pick = (arr) => arr[Math.floor(cfgRng() * arr.length)];
    // schwere Bots nur in einem Teil der Partien (Rechenzeit)
    const dA = g % 3 === 0 ? pick(diffs) : pick(['leicht', 'mittel']);
    const dB = g % 3 === 0 ? pick(diffs) : pick(['leicht', 'mittel']);
    const cfg = cfgOf({
      colors: pick(['random', 'first']), handicap: pick(handicaps), handicapFor: pick(['first', 'second']),
      minutes: pick([0, 0, 5, 30]), increment: pick([0, 3]), autoDraw: pick([true, false]), drawOffers: pick([true, false]), hints: pick([true, false]),
    });
    let now = 0;
    const rng = seeded(g * 977 + 5);
    const seats = [{ id: 'b1', name: 'A', bot: true, diff: dA }, { id: 'b2', name: 'B', bot: true, diff: dB }];
    const e = schach.createEngine(cfg, seats, rng, () => now);
    let n = 0;
    while (!e.result()) {
      assert.ok(n < 1500, 'Schutzzähler: Partie ' + g + ' endet nicht (' + JSON.stringify(cfg) + ')');
      const id = e.awaiting().find((x) => seats.find((s) => s.id === x).bot);
      const seat = seats.find((s) => s.id === id);
      const a = schach.botAct(e, id, seat.diff, { rng, budgetMs: 10 });
      const r = e.act(id, a);
      assert.ok(r.ok, 'Bot-Aktion abgelehnt: ' + JSON.stringify(a) + ' → ' + r.error + ' in ' + e.pos.toFEN());
      now += 1500;
      e.tick(now);
      n++;
      if (n % 25 === 0) JSON.stringify(e.view(id));
    }
    const res = e.result();
    assert.ok(typeof res.reason === 'string' && res.reason.length > 0);
    assert.equal(res.draw, res.winners.length === 0);
    reasons.add(e.view('b1').reasonCode);
    games++;
    totalPlies += n;
  }
  assert.equal(games, 30);
  assert.ok(totalPlies > 300);
  assert.ok(reasons.has('mate'), 'Gründe: ' + [...reasons].join(', '));
});

function botGame(dWhite, dBlack, seed, budgetMs) {
  const rng = seeded(seed);
  const seats = [{ id: 'w', name: 'W', bot: true, diff: dWhite }, { id: 'k', name: 'K', bot: true, diff: dBlack }];
  const e = schach.createEngine(cfgOf(), seats, rng, () => 0);
  let n = 0;
  while (!e.result()) {
    assert.ok(n < 600, 'Partie endet nicht');
    const id = e.awaiting()[0];
    const r = e.act(id, schach.botAct(e, id, seats.find((s) => s.id === id).diff, { rng, budgetMs }));
    assert.ok(r.ok, r.error);
    n++;
  }
  const res = e.result();
  return res.draw ? 0.5 : (res.winners[0] === 'w' ? 1 : 0);
}

test('Stärke: schwer schlägt leicht und mittel schlägt leicht in der Mehrzahl der Partien', () => {
  let hardWins = 0;
  let midWins = 0;
  for (let i = 0; i < 6; i++) {
    const hardWhite = i % 2 === 0;
    const h = botGame(hardWhite ? 'schwer' : 'leicht', hardWhite ? 'leicht' : 'schwer', 400 + i, 30);
    hardWins += hardWhite ? h : 1 - h;
    const m = botGame(hardWhite ? 'mittel' : 'leicht', hardWhite ? 'leicht' : 'mittel', 500 + i, 30);
    midWins += hardWhite ? m : 1 - m;
  }
  assert.ok(hardWins >= 5, 'schwer gegen leicht: ' + hardWins + ' von 6');
  assert.ok(midWins >= 5, 'mittel gegen leicht: ' + midWins + ' von 6');
});

test('Stärke: schwer löst Aufgaben (Matt in 3), die mittel mit Tiefe 3 nicht sieht', () => {
  // Alle Aufgaben sind erschöpfend geprüft: Matt in genau 3 Zügen. Mittel (fester Tiefe 3 + Ruhesuche) findet
  // diese Lösungen nicht; das Ergebnis hängt nicht von der Rechengeschwindigkeit ab.
  const puzzles = [
    'K3k3/8/8/2N2Q2/8/8/8/8 w - - 0 60',
    '7K/8/8/6RR/8/8/1k6/8 w - - 0 60',
    '8/8/8/8/6N1/4Q3/6k1/1K6 w - - 0 60',
    '8/2K5/8/1k6/8/4R2R/8/8 w - - 0 60',
    '5R2/7K/8/k7/8/4R3/8/8 w - - 0 60',
    '8/2N5/8/4K3/8/8/1Q6/6k1 w - - 0 60',
    '8/8/8/8/6K1/8/Q7/3k4 w - - 0 60',
    '8/7k/8/8/8/8/RK3R2/8 w - - 0 60',
  ];
  let hard = 0;
  let mid = 0;
  for (const fen of puzzles) {
    const probe = Position.fromFEN(fen);
    assert.ok(mateIn(probe, 3) && !mateIn(probe, 2), 'Aufgabe ist Matt in genau 3: ' + fen);
    for (const diff of ['schwer', 'mittel']) {
      const e = botEngine(fen, {}, [diff, diff]);
      const a = schach.botAct(e, 'a', diff, { rng: seeded(1), budgetMs: 1500 });
      const m = probe.findLegal(parseSq(a.from), parseSq(a.to), a.promo ? CHAR_PROMO[a.promo] : 0);
      assert.ok(m !== null);
      if (forcesMate(probe, m, 3)) { if (diff === 'schwer') hard++; else mid++; }
    }
  }
  assert.equal(hard, puzzles.length, 'schwer löst alle');
  assert.ok(mid <= puzzles.length - 4, 'mittel löst höchstens ' + (puzzles.length - 4) + ', gelöst: ' + mid);
});

test('Suche: Tiefe 3 ist auch bei winzigem Zeitbudget garantiert, Einzelzug sofort', () => {
  const p = Position.fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  const r = search(p, { minDepth: 3, maxDepth: 40, budgetMs: 1, extended: true, full: true, qLimit: 8 });
  assert.ok(r.depth >= 3, 'Tiefe ' + r.depth);
  assert.ok(p.legalMoves().includes(r.move));
  const single = Position.fromFEN('k7/8/1K6/8/8/8/8/8 b - - 0 1');
  assert.equal(single.legalMoves().length, 1);
  const s = search(single, { minDepth: 3, budgetMs: 1 });
  assert.equal(s.move, single.legalMoves()[0]);
  assert.equal(s.depth, 0, 'ein einziger legaler Zug wird ohne Suche gespielt');
  assert.equal(search(Position.fromFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), {}), null, 'kein Zug im Patt');
});
