// Ansicht-Test: zeichnet das Brett in jsdom und bedient es per Klick. Wird ohne das npm-Paket jsdom übersprungen.
import test from 'node:test';
import assert from 'node:assert/strict';

let JSDOM = null;
try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* nicht installiert */ }
const skip = JSDOM ? false : 'jsdom nicht installiert';

test('Mühle-Ansicht: Setzen, Mühle, Entfernen und Ziehen per Klick', { skip }, async () => {
  const dom = new JSDOM('<!doctype html><body><div id="r"></div></body>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node });
  const { default: muehle } = await import('../app/src/main/assets/www/js/games/muehle/index.js');

  const click = (root, i) => root.querySelectorAll('.mue-pt')[i].dispatchEvent(new dom.window.Event('click'));
  const cfg = muehle.sanitize({ stones: 3, first: 'lobby', fly: false });
  const e = muehle.createEngine(cfg, [{ id: 'a', name: '<i>Anna</i>' }, { id: 'b', name: 'Ben' }], () => 0);
  const root = document.getElementById('r');
  const acts = [];
  const ui = muehle.mount(root, { act: (x) => { acts.push(x); e.act('a', x); } });
  try {
  ui.update(e.view('a'));
  assert.equal(root.querySelectorAll('.mue-pt').length, 24);
  assert.equal(root.querySelectorAll('.mue-lines rect').length, 3);
  assert.equal(root.querySelectorAll('.mue-lines line').length, 4, 'ohne Diagonalen vier Verbindungen');
  assert.equal(root.querySelectorAll('.mue-pt.open').length, 24, 'alle Felder zum Setzen markiert');
  assert.match(root.querySelector('.ttt-status').textContent, /Setze einen Stein \(noch 3/);
  assert.equal(root.querySelector('.chip-name').textContent, '<i>Anna</i> (du)');
  assert.equal(root.querySelector('.chip-name').children.length, 0, 'Name nur als Text');

  click(root, 0);
  assert.deepEqual(acts, [{ t: 'place', p: 0 }]);
  ui.update(e.view('a'));
  assert.equal(root.querySelectorAll('.mue-pt.open').length, 0, 'Gegner ist dran');
  click(root, 5); // Klick ohne Recht bewirkt nichts
  assert.equal(acts.length, 1);

  // restliche Setzphase: a 0,1,2 (Mühle), b 8,9
  e.act('b', { t: 'place', p: 8 });
  e.act('a', { t: 'place', p: 1 });
  e.act('b', { t: 'place', p: 9 });
  ui.update(e.view('a'));
  click(root, 2);
  ui.update(e.view('a'));
  assert.equal(root.querySelectorAll('.mue-mills line').length, 1, 'Mühle eingezeichnet');
  assert.equal(root.querySelectorAll('.mue-pt.rem').length, 2);
  assert.match(root.querySelector('.ttt-status').textContent, /Mühle!/);
  click(root, 3); // kein Gegnerstein
  assert.equal(acts.length, 2);
  click(root, 8);
  assert.deepEqual(acts.at(-1), { t: 'remove', p: 8 });
  ui.update(e.view('b'));
  assert.equal(root.querySelectorAll('.mue-pt.filled').length, 4);
  } finally { ui.destroy(); }
});

test('Mühle-Ansicht: Ziehen mit Auswahl, Diagonalen werden gezeichnet', { skip }, async () => {
  const dom = new JSDOM('<!doctype html><body><div id="r"></div></body>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node });
  const { default: muehle } = await import('../app/src/main/assets/www/js/games/muehle/index.js');
  const click = (root, i) => root.querySelectorAll('.mue-pt')[i].dispatchEvent(new dom.window.Event('click'));

  const cfg = muehle.sanitize({ stones: 4, diag: true, first: 'lobby', fly: false });
  const e = muehle.createEngine(cfg, [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], () => 0);
  // Setzphase ohne Mühle abkürzen: Stellung direkt aufbauen
  e.s.pts.fill(-1);
  [3, 5, 12, 20].forEach((i) => { e.s.pts[i] = 0; });
  [1, 9, 14, 22].forEach((i) => { e.s.pts[i] = 1; });
  e.s.onBoard = [4, 4];
  e.s.toPlace = [0, 0];
  e.s.turn = 0;

  const root = document.getElementById('r');
  const acts = [];
  const ui = muehle.mount(root, { act: (x) => acts.push(x) });
  try {
  ui.update(e.view('a'));
  assert.equal(root.querySelectorAll('.mue-lines line').length, 8, 'mit Diagonalen acht Verbindungen');
  assert.match(root.querySelector('.ttt-status').textContent, /Tippe einen Stein an/);
  assert.ok(root.querySelectorAll('.mue-pt.can').length > 0);
  assert.equal(root.querySelectorAll('.mue-pt.dest').length, 0);

  click(root, 5); // Stein auswählen
  assert.equal(root.querySelectorAll('.mue-pt.sel').length, 1);
  const dests = root.querySelectorAll('.mue-pt.dest').length;
  assert.ok(dests >= 1);
  click(root, 5); // nochmal: abwählen
  assert.equal(root.querySelectorAll('.mue-pt.sel').length, 0);
  click(root, 5);
  click(root, 4); // Ziel (Nachbar)
  assert.deepEqual(acts, [{ t: 'move', from: 5, to: 4 }]);
  } finally { ui.destroy(); }
});
