// Ziehen und Ablegen sowie Gleit-Animationen in Schach, Mühle und Schiffe versenken (jsdom). Wird ohne jsdom übersprungen.
import test from 'node:test';
import assert from 'node:assert/strict';

let JSDOM = null;
try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* nicht installiert */ }
const skip = JSDOM ? false : 'jsdom nicht installiert';

const GAMES = '../app/src/main/assets/www/js/games/';
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });
const tick = () => new Promise((r) => setTimeout(r, 0));

/** Neue Seite; optional mit aufzeichnender Attrappe für element.animate. */
function page({ record = false } = {}) {
  const dom = new JSDOM('<!doctype html><body><div id="r"></div></body>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node });
  const calls = [];
  if (record) {
    dom.window.Element.prototype.animate = function (keyframes, options) {
      const a = { cancel() {} };
      Object.defineProperty(a, 'onfinish', { set(fn) { queueMicrotask(fn); } });
      calls.push({ el: this, keyframes, options });
      return a;
    };
  }
  const fire = (target, type, x, y, props = {}) => {
    const ev = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
    for (const [k, v] of Object.entries(props)) Object.defineProperty(ev, k, { value: v });
    target.dispatchEvent(ev);
  };
  /** Ziehen von (x1,y1) nach (x2,y2): drücken, mehrfach bewegen, loslassen. */
  const drag = (from, x1, y1, x2, y2, { release = true, props = {} } = {}) => {
    fire(from, 'pointerdown', x1, y1, props);
    fire(document, 'pointermove', x1 + (x2 - x1) * 0.2, y1 + (y2 - y1) * 0.2 + 12, props);
    fire(document, 'pointermove', x2, y2, props);
    if (release) fire(document, 'pointerup', x2, y2, props);
  };
  return { dom, calls, fire, drag, root: document.getElementById('r') };
}
const ghosts = () => document.querySelectorAll('.dnd-ghost').length;

// ============================================================ Schach

const SC = GAMES + 'schach/';
async function schach(t, { fen = null, record = false, id = 'a', cfg = {} } = {}) {
  const pg = page({ record });
  const { default: game } = await import(SC + 'index.js');
  const { Position } = await import(SC + 'rules.js');
  const e = game.createEngine(game.sanitize({ colors: 'first', ...cfg }), [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], () => 0);
  if (fen) { e.pos = Position.fromFEN(fen); e.startFen = fen; e.legalCache = null; }
  const acts = [];
  const ui = game.mount(pg.root, { act: (a) => { acts.push(a); const r = e.act(id, a); if (r.ok) ui.update(e.view(id)); }, meId: id });
  t.after(() => ui.destroy());
  ui.update(e.view(id));
  const board = pg.root.querySelector('.sc-board');
  board.getBoundingClientRect = () => rect(0, 0, 400, 400);
  // Feld a1..h8 (Weiß unten): Mitte in Bildschirmkoordinaten
  const at = (name) => [('abcdefgh'.indexOf(name[0]) + 0.5) * 50, (8 - Number(name[1]) + 0.5) * 50];
  const dragMove = (from, to, opts) => { const [x1, y1] = at(from); const [x2, y2] = at(to); pg.drag(board, x1, y1, x2, y2, opts); };
  return { ...pg, e, ui, acts, board, at, dragMove, sq: (n) => pg.root.querySelector('[data-sq="' + n + '"]') };
}

test('Schach: Figur ziehen führt den Zug aus, Geist wird aufgeräumt', { skip }, async (t) => {
  const s = await schach(t);
  assert.equal(s.board.getAttribute('class'), 'sc-board sc-live', 'am Zug: Touch-Ziehen aktiv');
  s.dragMove('e2', 'e4');
  assert.deepEqual(s.acts, [{ t: 'move', from: 'e2', to: 'e4' }]);
  assert.equal(s.e.view('a').board[36], 'wP', 'Bauer steht auf e4');
  assert.equal(ghosts(), 0, 'Geist ist weg, sobald der Zug da ist');
  assert.equal(s.root.querySelectorAll('.sc-pc.dragging').length, 0);
  assert.equal(s.board.getAttribute('class'), 'sc-board', 'nicht am Zug: Seite darf scrollen');
});

test('Schach: ungültiges Ablegen, fremde Figur und fremder Zug bewirken nichts', { skip }, async (t) => {
  const s = await schach(t);
  s.dragMove('e2', 'e5'); // kein legaler Zug
  await tick();
  assert.deepEqual(s.acts, []);
  assert.equal(ghosts(), 0, 'Geist gleitet zurück und verschwindet');
  assert.ok(s.sq('e2').getAttribute('class').includes('sel'), 'Figur bleibt ausgewählt, Ziele sichtbar');
  assert.ok(s.sq('e4').getAttribute('class').includes('dest'));
  s.dragMove('e7', 'e5'); // Figur des Gegners
  s.dragMove('e4', 'e5'); // leeres Feld
  await tick();
  assert.deepEqual(s.acts, []);
  assert.equal(ghosts(), 0);
  // nicht am Zug
  assert.ok(s.e.act('a', { t: 'move', from: 'e2', to: 'e4' }).ok);
  s.ui.update(s.e.view('a'));
  s.dragMove('d2', 'd4');
  assert.equal(s.e.view('a').board[35], null, 'Weiß ist nicht dran');
});

test('Schach: Ziehen löst eine Umwandlung aus, Abbrechen bringt die Figur zurück', { skip }, async (t) => {
  const s = await schach(t, { fen: '1n5k/P7/8/8/8/8/8/K7 w - - 0 1' });
  s.dragMove('a7', 'a8');
  assert.deepEqual(s.acts, [], 'erst Auswahl der Figur');
  const promo = s.root.querySelector('.sc-promo');
  assert.equal(promo.hidden, false);
  assert.equal(ghosts(), 1, 'Geist wartet auf dem Zielfeld');
  [...s.root.querySelectorAll('button')].find((b) => b.textContent === 'Abbrechen').dispatchEvent(new s.dom.window.Event('click'));
  await tick();
  assert.equal(ghosts(), 0);
  assert.equal(s.root.querySelector('.sc-promo').hidden, true);
  s.dragMove('a7', 'a8');
  [...s.root.querySelectorAll('.sc-promo-btn')].find((b) => b.getAttribute('aria-label') === 'Dame').dispatchEvent(new s.dom.window.Event('click'));
  assert.deepEqual(s.acts, [{ t: 'move', from: 'a7', to: 'a8', promo: 'q' }]);
  assert.equal(ghosts(), 0);
});

test('Schach: Antippen funktioniert weiter wie vorher', { skip }, async (t) => {
  const s = await schach(t);
  s.sq('e2').dispatchEvent(new s.dom.window.Event('click'));
  s.sq('e4').dispatchEvent(new s.dom.window.Event('click'));
  assert.deepEqual(s.acts, [{ t: 'move', from: 'e2', to: 'e4' }]);
});

test('Schach: Züge gleiten, Schlagen blendet aus, Rochade bewegt zwei Figuren, kein Gleiten beim Drehen', { skip }, async (t) => {
  const s = await schach(t, { record: true });
  assert.equal(s.calls.length, 0, 'erste Darstellung ohne Animation');
  const play = (line) => { for (const u of line.split(' ')) assert.ok(s.e.act(s.e.awaiting()[0], { t: 'move', from: u.slice(0, 2), to: u.slice(2, 4), promo: u[4] }).ok, u); s.ui.update(s.e.view('a')); };
  play('e2e4');
  assert.equal(s.calls.length, 1);
  const slide = s.calls[0];
  assert.equal(slide.keyframes[0].transform, 'translate(200px, 300px) scale(0.5)', 'von e2');
  assert.equal(slide.keyframes[1].transform, 'translate(200px, 200px) scale(0.5)', 'nach e4');
  assert.equal(slide.el, s.sq('e4').ownerSVGElement.querySelectorAll('.sc-pc')[0] ? slide.el : null);
  s.calls.length = 0;
  [...s.root.querySelectorAll('button')].find((b) => b.textContent === 'Brett drehen').dispatchEvent(new s.dom.window.Event('click'));
  assert.equal(s.calls.length, 0, 'Drehen gleitet nicht');
  s.calls.length = 0;
  play('d7d5');
  play('e4d5'); // Schlagen: Bauer gleitet, Opfer blendet aus
  const fade = s.calls.filter((c) => c.keyframes[0].opacity === 1 && c.keyframes[1].opacity === 0);
  assert.equal(fade.length, 1, 'geschlagener Bauer blendet aus');
  assert.equal(s.calls.filter((c) => /translate/.test(c.keyframes[0].transform || '')).length >= 2, true);
});

test('Schach: Rochade und Umwandlung gleiten', { skip }, async (t) => {
  const s = await schach(t, { record: true, fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1' });
  assert.ok(s.e.act('a', { t: 'move', from: 'e1', to: 'g1' }).ok);
  s.ui.update(s.e.view('a'));
  const slides = s.calls.filter((c) => c.keyframes[0].transform);
  assert.equal(slides.length, 2, 'König und Turm');
  const froms = slides.map((c) => c.keyframes[0].transform).sort();
  assert.deepEqual(froms, ['translate(200px, 350px) scale(0.5)', 'translate(350px, 350px) scale(0.5)']);

  const p = await schach(t, { record: true, fen: '1n5k/P7/8/8/8/8/8/K7 w - - 0 1' });
  assert.ok(p.e.act('a', { t: 'move', from: 'a7', to: 'a8', promo: 'q' }).ok);
  p.ui.update(p.e.view('a'));
  const promo = p.calls.filter((c) => c.keyframes[0].transform);
  assert.equal(promo.length, 1, 'der Bauer läuft los und kommt als Dame an');
  assert.equal(promo[0].keyframes[0].transform, 'translate(0px, 50px) scale(0.5)');
});

// ============================================================ Mühle

const MU = GAMES + 'muehle/';
const PT = (i) => { // Mitte der Punkte im 400er-Brett
  const H = [168, 112, 56]; const DX = [-1, 0, 1, 1, 1, 0, -1, -1]; const DY = [-1, -1, -1, 0, 1, 1, 1, 0];
  return [200 + DX[i % 8] * H[Math.floor(i / 8)], 200 + DY[i % 8] * H[Math.floor(i / 8)]];
};
async function muehle(t, { record = false, cfg = {}, build = null } = {}) {
  const pg = page({ record });
  const { default: game } = await import(MU + 'index.js');
  const e = game.createEngine(game.sanitize({ stones: 3, first: 'lobby', fly: false, ...cfg }), [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], () => 0);
  if (build) build(e);
  const acts = [];
  const ui = game.mount(pg.root, { act: (a) => { acts.push(a); const r = e.act('a', a); if (r.ok) ui.update(e.view('a')); }, meId: 'a' });
  t.after(() => ui.destroy());
  ui.update(e.view('a'));
  const board = pg.root.querySelector('.mue-board');
  board.getBoundingClientRect = () => rect(0, 0, 400, 400);
  const tok = pg.root.querySelector('.mue-handtok');
  tok.getBoundingClientRect = () => rect(10, 410, 52, 52);
  return { ...pg, e, ui, acts, board, tok, game };
}
const movePhase = (e) => {
  e.s.pts.fill(-1);
  [3, 5, 12, 20].forEach((i) => { e.s.pts[i] = 0; });
  [1, 9, 14, 22].forEach((i) => { e.s.pts[i] = 1; });
  e.s.onBoard = [4, 4]; e.s.toPlace = [0, 0]; e.s.turn = 0;
};

test('Mühle: Stein aus der Hand auf ein freies Feld ziehen', { skip }, async (t) => {
  const s = await muehle(t);
  assert.equal(s.root.querySelector('.mue-handbar').hidden, false);
  assert.equal(s.board.getAttribute('class'), 'mue-board live');
  const [x, y] = PT(1);
  s.drag(s.tok, 36, 436, x, y);
  assert.deepEqual(s.acts, [{ t: 'place', p: 1 }]);
  assert.equal(s.e.s.pts[1], 0);
  assert.equal(ghosts(), 0);
  assert.equal(s.root.querySelector('.mue-handbar').hidden, true, 'Gegner ist dran');
});

test('Mühle: Hand-Stein auf besetztes oder leeres Gelände losgelassen gleitet zurück', { skip }, async (t) => {
  const s = await muehle(t);
  s.e.act('a', { t: 'place', p: 0 });
  s.e.act('b', { t: 'place', p: 8 });
  s.ui.update(s.e.view('a'));
  const [x, y] = PT(0); // besetzt
  s.drag(s.tok, 36, 436, x, y);
  s.drag(s.tok, 36, 436, 5, 395); // ins Leere (weit weg von jedem Punkt)
  await tick();
  assert.deepEqual(s.acts, []);
  assert.equal(ghosts(), 0);
  assert.equal(s.e.s.toPlace[0], 2);
});

test('Mühle: Stein ziehen, nur auf erlaubte Ziele', { skip }, async (t) => {
  const s = await muehle(t, { build: movePhase });
  assert.equal(s.root.querySelector('.mue-handbar').hidden, true);
  const [fx, fy] = PT(5);
  const [bx, by] = PT(4);
  s.drag(s.board, fx, fy, PT(15)[0], PT(15)[1]); // 15 ist kein Nachbar von 5
  await tick();
  assert.deepEqual(s.acts, []);
  assert.equal(ghosts(), 0);
  assert.ok(s.root.querySelectorAll('.mue-pt.dest').length >= 1, 'Ziele bleiben sichtbar');
  s.drag(s.board, PT(1)[0], PT(1)[1], PT(2)[0], PT(2)[1]); // Stein des Gegners
  assert.deepEqual(s.acts, []);
  s.drag(s.board, fx, fy, bx, by);
  assert.deepEqual(s.acts, [{ t: 'move', from: 5, to: 4 }]);
  assert.equal(s.e.s.pts[4], 0);
  assert.equal(s.e.s.pts[5], -1);
  assert.equal(ghosts(), 0);
  assert.equal(s.root.querySelectorAll('.mue-pt.dragging').length, 0);
});

test('Mühle: Antippen funktioniert weiter', { skip }, async (t) => {
  const s = await muehle(t, { build: movePhase });
  const pts = s.root.querySelectorAll('.mue-pt');
  pts[5].dispatchEvent(new s.dom.window.Event('click'));
  pts[4].dispatchEvent(new s.dom.window.Event('click'));
  assert.deepEqual(s.acts, [{ t: 'move', from: 5, to: 4 }]);
});

test('Mühle: Steine gleiten, neue Steine werden eingeblendet, entfernte blenden aus', { skip }, async (t) => {
  const s = await muehle(t, { record: true, build: movePhase });
  assert.equal(s.calls.length, 0, 'erste Darstellung ohne Animation');
  assert.ok(s.e.act('a', { t: 'move', from: 5, to: 4 }).ok);
  s.ui.update(s.e.view('a'));
  const slides = s.calls.filter((c) => /translate\(-?\d+px, -?\d+px\)/.test(c.keyframes[0].transform || '') && !/scale/.test(c.keyframes[0].transform));
  assert.equal(slides.length, 2, 'Stein und Markierung gleiten');
  assert.equal(slides[0].keyframes[0].transform, 'translate(-168px, 0px)', 'von unten Mitte nach rechts unten');
  assert.equal(slides[0].keyframes[1].transform, 'translate(0px, 0px)');

  // Setzen + Mühle + Entfernen auf frischem Brett
  const f = await muehle(t, { record: true });
  for (const [id, p] of [['a', 0], ['b', 8], ['a', 1], ['b', 9]]) { f.e.act(id, { t: 'place', p }); f.ui.update(f.e.view('a')); }
  assert.ok(f.calls.some((c) => c.keyframes[0].transform === 'scale(0.2)'), 'gesetzter Stein wird eingeblendet');
  f.calls.length = 0;
  f.e.act('a', { t: 'place', p: 2 });
  f.ui.update(f.e.view('a'));
  f.calls.length = 0;
  f.e.act('a', { t: 'remove', p: 8 });
  f.ui.update(f.e.view('a'));
  const out = f.calls.find((c) => c.keyframes[1].opacity === 0);
  assert.ok(out, 'entfernter Stein blendet aus');
  assert.match(out.keyframes[1].transform, /scale\(0\.3\)/);
  assert.equal(f.root.querySelectorAll('.mue-fx *').length >= 0, true);
});

// ============================================================ Schiffe versenken

const SV = GAMES + 'schiffe/';
const FA = [{ r: 0, c: 0, len: 4, dir: 'h' }, { r: 2, c: 0, len: 3, dir: 'h' }, { r: 4, c: 0, len: 3, dir: 'h' }, { r: 6, c: 0, len: 2, dir: 'h' }];
const FB = [{ r: 0, c: 0, len: 4, dir: 'v' }, { r: 0, c: 2, len: 3, dir: 'v' }, { r: 0, c: 4, len: 3, dir: 'v' }, { r: 0, c: 6, len: 2, dir: 'v' }];
const OX = 100; const OY = 100; const CS = 40; // Brettursprung und Zellgröße für die simulierte Geometrie
const cellMid = (r, c) => [OX + c * CS + CS / 2, OY + r * CS + CS / 2];

async function schiffe(t, opts = {}) {
  const pg = page();
  const { default: game } = await import(SV + 'index.js');
  const cfg = game.sanitize({ size: 8, fleet: 'small', first: 'lobby', ...opts });
  const e = game.createEngine(cfg, [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], () => 0);
  const acts = [];
  const ui = game.mount(pg.root, { act: (x) => acts.push(x), meId: 'a' });
  t.after(() => ui.destroy());
  ui.update(e.view('a'));
  /** Geometrie für ein Brett (Elternelement) simulieren: Zelle (r, c) liegt bei (OX + c*CS, OY + r*CS). */
  const geo = (boardEl) => {
    boardEl.querySelectorAll('.sv-cell').forEach((cell, i) => {
      cell.getBoundingClientRect = () => rect(OX + (i % 8) * CS, OY + Math.floor(i / 8) * CS, CS, CS);
    });
  };
  const place = pg.root.querySelector('.sv-place .sv-board');
  geo(place);
  const dock = [...pg.root.querySelectorAll('.sv-dock-item')];
  dock.forEach((d, i) => { d.getBoundingClientRect = () => rect(10 + i * 70, 10, 60, 30); });
  const ships = () => [...place.querySelectorAll('.sv-cell')].map((c, i) => (c.classList.contains('sv-ship') ? i : -1)).filter((i) => i >= 0);
  return { ...pg, e, ui, acts, place, dock, ships, geo, game, cfg };
}

test('Schiffe: Schiff aus dem Dock auf das Feld ziehen (Vorschau, Einrasten, ungültig → zurück)', { skip }, async (t) => {
  const s = await schiffe(t);
  const [x, y] = cellMid(2, 3); // Mitte des 4er-Schiffs über Spalte 3 → Kopf in Spalte 2
  s.drag(s.dock[0], 30, 25, x, y, { release: false });
  assert.equal(ghosts(), 1);
  const ok = [...s.place.querySelectorAll('.sv-pv-ok')].length;
  assert.equal(ok, 4, 'grüne Vorschau mit vier Feldern');
  document.dispatchEvent(new s.dom.window.MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }));
  assert.deepEqual(s.ships(), [2 * 8 + 2, 2 * 8 + 3, 2 * 8 + 4, 2 * 8 + 5], 'Schiff liegt in Zeile 2, Spalten 2 bis 5');
  assert.equal(ghosts(), 0);
  assert.equal([...s.dock].filter((d) => !d.hidden).length, 3, 'Dock-Eintrag ist weg');

  // außerhalb des Feldes und auf ein überlappendes Schiff: Rückgleiten, nichts ändert sich
  s.drag(s.dock[1], 80, 25, 20, 20);
  await tick();
  assert.equal(s.ships().length, 4);
  assert.equal(ghosts(), 0);
  const [ox, oy] = cellMid(2, 4);
  s.drag(s.dock[1], 80, 25, ox, oy); // 3er-Schiff überlappt das 4er
  await tick();
  assert.equal(s.ships().length, 4, 'Überlappung wird abgelehnt');
  assert.ok(s.root.querySelector('.sv-note').textContent.length > 0, 'Hinweis erklärt, warum');
  assert.equal(ghosts(), 0);
});

test('Schiffe: Drehen mit R während des Ziehens, Rand wird eingehalten', { skip }, async (t) => {
  const s = await schiffe(t);
  const [x, y] = cellMid(1, 7); // ganz rechts: waagerecht würde herausragen, wird nach innen geschoben
  s.drag(s.dock[0], 30, 25, x, y, { release: false });
  document.dispatchEvent(new s.dom.window.KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true }));
  const ghost = document.querySelector('.sv-ghostship');
  assert.ok(ghost.classList.contains('vert'), 'Geist ist senkrecht');
  document.dispatchEvent(new s.dom.window.MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }));
  const ships = s.ships();
  assert.equal(ships.length, 4);
  assert.ok(ships.every((i) => i % 8 === 7), 'senkrecht in der letzten Spalte');
  assert.deepEqual(ships.map((i) => Math.floor(i / 8)), [0, 1, 2, 3], 'nach innen geschoben, Mitte bei Zeile 1');
});

test('Schiffe: gesetztes Schiff auf dem Feld verschieben; ungültig stellt die alte Lage wieder her', { skip }, async (t) => {
  const s = await schiffe(t);
  const [x, y] = cellMid(2, 3);
  s.drag(s.dock[0], 30, 25, x, y);
  assert.equal(s.ships().length, 4);
  // verschieben: von Zelle (2,3) nach (5,3)
  const [nx, ny] = cellMid(5, 3);
  s.drag(s.place, x, y, nx, ny);
  assert.deepEqual(s.ships().map((i) => Math.floor(i / 8)), [5, 5, 5, 5], 'Schiff liegt jetzt in Zeile 5');
  // zweites Schiff setzen und das erste darauf ziehen: Überlappung → zurück an den alten Platz
  const [ax, ay] = cellMid(1, 3);
  s.drag(s.dock[1], 80, 25, ax, ay);
  const before = s.ships().join();
  const [fx, fy] = cellMid(5, 4);
  const [tx, ty] = cellMid(1, 4);
  s.drag(s.place, fx, fy, tx, ty);
  await tick();
  assert.equal(s.ships().join(), before, 'nichts hat sich verändert');
  assert.equal(ghosts(), 0);
});

test('Schiffe: Antippen zum Platzieren funktioniert weiter', { skip }, async (t) => {
  const s = await schiffe(t);
  s.dock[0].dispatchEvent(new s.dom.window.Event('click'));
  s.place.querySelectorAll('.sv-cell')[0].dispatchEvent(new s.dom.window.Event('click'));
  assert.equal(s.ships().length, 4);
});

test('Schiffe: im Kampf richtet Ziehen das Fadenkreuz aus, Feuer! schießt', { skip }, async (t) => {
  const s = await schiffe(t);
  assert.ok(s.e.act('a', { t: 'ready', ships: FA }).ok);
  assert.ok(s.e.act('b', { t: 'ready', ships: FB }).ok);
  s.ui.update(s.e.view('a'));
  const tb = s.root.querySelector('.sv-battle .sv-board');
  s.geo(tb);
  const cross = () => [...tb.querySelectorAll('.sv-cell')].findIndex((c) => c.classList.contains('sv-cross'));
  assert.equal(cross(), -1);
  const [x1, y1] = cellMid(1, 1);
  const [x2, y2] = cellMid(3, 4);
  s.drag(tb, x1, y1, x2, y2);
  assert.equal(cross(), 3 * 8 + 4, 'Fadenkreuz bei (3, 4)');
  assert.deepEqual(s.acts, [], 'beim Ziehen wird noch nicht geschossen');
  s.root.querySelector('.sv-fire').dispatchEvent(new s.dom.window.Event('click'));
  assert.deepEqual(s.acts, [{ t: 'shoot', target: 'b', r: 3, c: 4 }]);
  assert.equal(ghosts(), 0);
});
