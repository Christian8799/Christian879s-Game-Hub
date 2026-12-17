// Tests für games/dnd.js (Ziehen und Ablegen) in jsdom. Wird ohne das npm-Paket jsdom übersprungen.
import test from 'node:test';
import assert from 'node:assert/strict';

let JSDOM = null;
try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* nicht installiert */ }
const skip = JSDOM ? false : 'jsdom nicht installiert';

function page() {
  const dom = new JSDOM('<!doctype html><body><div id="b"></div></body>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node });
  const fire = (target, type, x, y, props = {}) => {
    const ev = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
    for (const [k, v] of Object.entries(props)) Object.defineProperty(ev, k, { value: v });
    target.dispatchEvent(ev);
  };
  return { dom, el: document.getElementById('b'), fire };
}
const ghosts = () => document.querySelectorAll('.dnd-ghost').length;
const tick = () => new Promise((r) => setTimeout(r, 0));

test('dnd: Antippen ist kein Ziehen, der Klick bleibt erhalten', { skip }, async (t) => {
  const { attachDrag } = await import('../app/src/main/assets/www/js/games/dnd.js');
  const { dom, el, fire } = page();
  const log = [];
  const d = attachDrag(el, { canStart: () => ({ a: 1 }), onStart: () => log.push('start'), onDrop: () => { log.push('drop'); return true; } });
  t.after(() => d.detach());
  let clicks = 0;
  el.addEventListener('click', () => clicks++);
  fire(el, 'pointerdown', 10, 10);
  fire(document, 'pointermove', 12, 11); // unter der Schwelle
  fire(document, 'pointerup', 12, 11);
  el.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
  assert.deepEqual(log, []);
  assert.equal(clicks, 1);
  assert.equal(ghosts(), 0);
});

test('dnd: Ziehen mit Geist, Mitte, Annahme und unterdrücktem Klick', { skip }, async (t) => {
  const { attachDrag } = await import('../app/src/main/assets/www/js/games/dnd.js');
  const { dom, el, fire } = page();
  const log = [];
  let ghostRef = null;
  const d = attachDrag(el, {
    canStart: () => ({ id: 7 }),
    onStart: (p) => log.push('start' + p.id),
    makeGhost: () => ({ node: document.createElement('span'), w: 40, h: 20 }),
    onMove: (p, c, g) => { log.push('move' + c.x + ',' + c.y); ghostRef = g; },
    onDrop: (p, c, g) => { log.push('drop' + c.x + ',' + c.y); return true; },
    onEnd: (p, ok) => log.push('end' + ok),
  });
  t.after(() => d.detach());
  fire(el, 'pointerdown', 10, 10);
  fire(document, 'pointermove', 30, 10);
  assert.equal(ghosts(), 1, 'Geist erscheint');
  assert.equal(d.isDragging(), true);
  fire(document, 'pointermove', 100, 60);
  assert.match(ghostRef.el.style.transform, /translate\(80px, 50px\)/, 'Geist ist um seine halbe Größe versetzt');
  fire(document, 'pointerup', 100, 60);
  assert.deepEqual(log, ['start7', 'move30,10', 'move100,60', 'drop100,60', 'endtrue']);
  assert.equal(ghosts(), 1, 'bei Annahme gehört der Geist dem Aufrufer');
  ghostRef.remove();
  let clicked = 0;
  el.addEventListener('click', () => clicked++);
  el.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
  assert.equal(clicked, 0, 'der Klick direkt nach dem Ziehen wird unterdrückt');
  await new Promise((r) => setTimeout(r, 80));
  el.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
  assert.equal(clicked, 1, 'danach klappt Klicken wieder');
});

test('dnd: abgelehntes Ablegen und Esc gleiten zurück, Touch hebt den Geist über den Finger', { skip }, async (t) => {
  const { attachDrag } = await import('../app/src/main/assets/www/js/games/dnd.js');
  const { dom, el, fire } = page();
  const log = [];
  let centers = [];
  const d = attachDrag(el, {
    canStart: () => ({}),
    makeGhost: () => ({ node: document.createElement('i'), w: 50 }),
    onMove: (p, c) => centers.push(c),
    onDrop: () => false,
    home: () => ({ x: 5, y: 5 }),
    onCancel: () => log.push('cancel'),
    onEnd: (p, ok) => log.push('end' + ok),
  });
  t.after(() => d.detach());
  fire(el, 'pointerdown', 10, 10);
  fire(document, 'pointermove', 60, 60);
  fire(document, 'pointerup', 60, 60);
  await tick();
  assert.deepEqual(log, ['endfalse']);
  assert.equal(ghosts(), 0, 'abgelehnt: Geist ist weg');

  log.length = 0;
  fire(el, 'pointerdown', 10, 10);
  fire(document, 'pointermove', 60, 60);
  assert.equal(ghosts(), 1);
  document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await tick();
  assert.deepEqual(log, ['cancel', 'endfalse']);
  assert.equal(ghosts(), 0);

  centers = [];
  fire(el, 'pointerdown', 100, 100, { pointerType: 'touch' });
  fire(document, 'pointermove', 140, 120, { pointerType: 'touch' });
  assert.deepEqual(centers[0], { x: 140, y: 120 - 40 }, 'Touch: Mitte 0,8 Geisthöhen über dem Finger');
  fire(document, 'pointerup', 140, 120, { pointerType: 'touch' });
  await tick();
  assert.equal(ghosts(), 0);
});

test('dnd: nur die richtige Zeiger-ID, nicht ziehbar wenn canStart null liefert, detach löst alles', { skip }, async (t) => {
  const { attachDrag } = await import('../app/src/main/assets/www/js/games/dnd.js');
  const { el, fire } = page();
  let allowed = false;
  const log = [];
  const d = attachDrag(el, { canStart: () => (allowed ? {} : null), onStart: () => log.push('start'), makeGhost: () => ({ node: document.createElement('b'), w: 10 }), onDrop: () => true });
  t.after(() => d.detach());
  fire(el, 'pointerdown', 0, 0);
  fire(document, 'pointermove', 50, 50);
  assert.deepEqual(log, [], 'nicht ziehbar');
  allowed = true;
  fire(el, 'pointerdown', 0, 0, { pointerId: 1 });
  fire(document, 'pointermove', 50, 50, { pointerId: 2 }); // anderer Finger
  assert.deepEqual(log, []);
  fire(document, 'pointermove', 50, 50, { pointerId: 1 });
  assert.deepEqual(log, ['start']);
  d.detach();
  assert.equal(ghosts(), 0, 'detach bricht das Ziehen ab');
  fire(el, 'pointerdown', 0, 0, { pointerId: 3 });
  fire(document, 'pointermove', 50, 50, { pointerId: 3 });
  assert.deepEqual(log, ['start'], 'nach detach passiert nichts mehr');
});
