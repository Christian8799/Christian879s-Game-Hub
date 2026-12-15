// Ansicht-Test: zeichnet das Spielfeld in jsdom und klickt Striche an. Wird ohne das npm-Paket jsdom übersprungen.
import test from 'node:test';
import assert from 'node:assert/strict';

let JSDOM = null;
try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* nicht installiert */ }
const skip = JSDOM ? false : 'jsdom nicht installiert';

test('Käsekästchen-Ansicht: Feld wird gezeichnet, nur der Spieler am Zug kann klicken', { skip }, async (t) => {
  const dom = new JSDOM('<!doctype html><body><div id="r"></div></body>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node });
  const { default: dab } = await import('../app/src/main/assets/www/js/games/kaesekaestchen/index.js');

  const cfg = dab.sanitize({ cols: 3, rows: 2, first: 'lobby' });
  const e = dab.createEngine(cfg, [{ id: 'a', name: '<b>Anna</b>' }, { id: 'b', name: 'Ben' }], () => 0);
  const root = document.getElementById('r');
  const acts = [];
  const ui = dab.mount(root, { act: (a) => acts.push(a) });
  t.after(() => ui.destroy()); // Timer der Ansicht auch bei einem Fehlschlag aufräumen
  ui.update(e.view('a'));

  const board = root.querySelector('.dab-board');
  assert.equal(board.getAttribute('viewBox'), '0 0 368 268');
  assert.equal(root.querySelectorAll('.dab-edge').length, 3 * 3 + 2 * 4);
  assert.equal(root.querySelectorAll('.dab-box').length, 6);
  assert.equal(root.querySelectorAll('.dab-dot').length, 4 * 3);
  assert.equal(root.querySelectorAll('.dab-edge.open').length, 17, 'alle Striche anklickbar');
  assert.match(root.querySelector('.ttt-status').textContent, /Du bist dran/);
  assert.equal(root.querySelector('.chip-name').textContent, '<b>Anna</b> (du)', 'Name nur als Text');
  assert.equal(root.querySelector('.chip-name').children.length, 0);

  root.querySelectorAll('.dab-edge')[4].dispatchEvent(new dom.window.Event('click'));
  assert.deepEqual(acts, [{ t: 'line', i: 4 }]);

  // Sicht des Mitspielers: nichts anklickbar, Klick sendet nichts
  ui.update(e.view('b'));
  assert.equal(root.querySelectorAll('.dab-edge.open').length, 0);
  root.querySelectorAll('.dab-edge')[5].dispatchEvent(new dom.window.Event('click'));
  assert.equal(acts.length, 1);

  // Zug + geschlossenes Kästchen werden gezeichnet
  const nH = 9;
  const ls = [0, 3, nH + 0, nH + 1]; // Kästchen 0: oben, unten, links, rechts
  for (const [k, i] of ls.entries()) assert.ok(e.act(k % 2 ? 'b' : 'a', { t: 'line', i }).ok);
  ui.update(e.view('a'));
  assert.equal(root.querySelectorAll('.dab-box.owned').length, 1);
  assert.equal(root.querySelectorAll('.dab-edge.drawn').length, 4);
  assert.match(root.querySelector('.ttt-status').textContent, /darf nochmal/);
  assert.equal(root.querySelectorAll('.chip-score')[1].textContent, '1');

  // Spielende
  while (!e.result()) {
    const m = e.s.lines.findIndex((v) => v === -1);
    e.act(e.awaiting()[0], { t: 'line', i: m });
  }
  ui.update(e.view('a'));
  assert.equal(root.querySelectorAll('.dab-edge.open').length, 0);
  assert.match(root.querySelector('.ttt-status').textContent, /beendet/);
  ui.destroy();
});
