// Ansicht-Test: zeichnet das Spiel in jsdom und bedient es per Klick. Wird ohne das npm-Paket jsdom übersprungen.
import test from 'node:test';
import assert from 'node:assert/strict';

let JSDOM = null;
try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* nicht installiert */ }
const skip = JSDOM ? false : 'jsdom nicht installiert';

// Kleine Flotte auf 8 x 8: 4, 3, 3, 2. Sitz a waagerecht in Zeile 0, 2, 4, 6; Sitz b senkrecht in Spalte 0, 2, 4, 6
const FA = [{ r: 0, c: 0, len: 4, dir: 'h' }, { r: 2, c: 0, len: 3, dir: 'h' }, { r: 4, c: 0, len: 3, dir: 'h' }, { r: 6, c: 0, len: 2, dir: 'h' }];
const FB = [{ r: 0, c: 0, len: 4, dir: 'v' }, { r: 0, c: 2, len: 3, dir: 'v' }, { r: 0, c: 4, len: 3, dir: 'v' }, { r: 0, c: 6, len: 2, dir: 'v' }];

/** Neue Seite mit eingehängter Ansicht. Gibt Helfer zum Klicken zurück. */
async function setup(opts = {}, seats = [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], act = null) {
  const dom = new JSDOM('<!doctype html><body><div id="r"></div></body>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node });
  const { default: schiffe } = await import('../app/src/main/assets/www/js/games/schiffe/index.js');
  const cfg = schiffe.sanitize({ size: 8, fleet: 'small', first: 'lobby', ...opts });
  const e = schiffe.createEngine(cfg, seats, () => 0);
  const root = document.getElementById('r');
  const acts = [];
  const ui = schiffe.mount(root, { act: (x) => { acts.push(x); if (act) act(x); } });
  const click = (el) => el.dispatchEvent(new dom.window.Event('click'));
  const cells = (board) => [...board.querySelectorAll('.sv-cell')];
  const at = (board, r, c) => cells(board)[r * cfg.size + c];
  const ev = (el, type) => el.dispatchEvent(new dom.window.Event(type));
  return { dom, schiffe, cfg, e, root, acts, ui, click, cells, at, ev };
}

const ready = (e, a = FA, b = FB) => { assert.ok(e.act('a', { t: 'ready', ships: a }).ok); assert.ok(e.act('b', { t: 'ready', ships: b }).ok); };
const text = (root, sel) => root.querySelector(sel).textContent;

test('Schiffe-Ansicht: Flotte per Antippen platzieren, mit Vorschau, Drehen, Aufnehmen und Bereit', { skip }, async () => {
  const s = await setup({}, [{ id: 'a', name: '<b>Anna</b>' }, { id: 'b', name: 'Ben' }]);
  const { root, ui, e, acts, click, at, ev } = s;
  try {
    ui.update(e.view('a'));
    const board = root.querySelector('.sv-place .sv-board');
    const ships = () => board.querySelectorAll('.sv-ship').length;
    const dock = () => [...root.querySelectorAll('.sv-dock-item')].filter((i) => !i.hidden);
    const go = root.querySelector('.sv-place .btn.primary');
    assert.equal(board.querySelectorAll('.sv-cell').length, 64);
    assert.equal(board.querySelectorAll('.sv-open').length, 64);
    assert.equal(dock().length, 4);
    assert.match(text(root, '.ttt-status'), /Platziere deine Flotte/);
    assert.equal(root.querySelector('.chip-name').textContent, '<b>Anna</b> (du)', 'Name nur als Text');
    assert.equal(root.querySelector('.chip-name').children.length, 0);
    assert.equal(go.disabled, true, 'Bereit erst, wenn alles steht');
    assert.equal(root.querySelector('.sv-battle').hidden, true);

    // Vorschau: Am Rand wird das Schiff nach innen geschoben; grün = passt, rot = passt nicht
    ev(at(board, 0, 6), 'pointerenter');
    assert.equal(board.querySelectorAll('.sv-pv-ok').length, 4);
    assert.ok(at(board, 0, 4).classList.contains('sv-pv-ok') && at(board, 0, 7).classList.contains('sv-pv-ok'));
    ev(at(board, 0, 6), 'pointerleave');
    assert.equal(board.querySelectorAll('.sv-pv-ok, .sv-pv-bad').length, 0);

    click(at(board, 0, 0));
    assert.equal(ships(), 4);
    assert.equal(dock().length, 3);
    assert.ok(at(board, 0, 0).classList.contains('sv-start') && at(board, 0, 3).classList.contains('sv-end'));
    ev(at(board, 1, 0), 'pointerenter');
    assert.equal(board.querySelectorAll('.sv-pv-bad').length, 3, 'ein Schiff direkt darunter würde berühren');
    click(at(board, 1, 1));
    assert.equal(ships(), 4, 'ungültige Lage wird nicht gesetzt');
    assert.match(text(root, '.sv-note'), /berühren/);
    click(at(board, 2, 0));
    click(at(board, 4, 0));
    assert.equal(ships(), 10);
    assert.equal(go.disabled, true);
    click(root.querySelector('.sv-tools .btn')); // Drehen
    assert.match(root.querySelector('.sv-tools .btn').textContent, /senkrecht/);
    click(at(board, 6, 7));
    assert.equal(ships(), 12);
    assert.ok(at(board, 6, 7).classList.contains('sv-v'));
    assert.equal(go.disabled, false);
    assert.match(text(root, '.ttt-status'), /Tippe auf „Bereit“/);

    // Aufnehmen und neu setzen
    click(at(board, 0, 2));
    assert.equal(ships(), 8, 'angetipptes Schiff ist wieder im Dock');
    assert.equal(dock().length, 1);
    assert.equal(go.disabled, true);
    click(at(board, 0, 0));
    assert.equal(ships(), 12);

    click(go);
    assert.equal(acts.length, 1);
    assert.equal(acts[0].t, 'ready');
    assert.equal(acts[0].ships.length, 4);
    assert.ok(e.act('a', acts[0]).ok, 'die Engine nimmt die Flotte an');
    ui.update(e.view('a'));
    assert.match(text(root, '.ttt-status'), /Du bist bereit. Warte auf Ben/);
    assert.equal(go.hidden, true);
    assert.equal(board.querySelectorAll('.sv-open').length, 0, 'gesperrt');
    click(at(board, 0, 0));
    assert.equal(ships(), 12, 'gesperrt: nichts wird aufgenommen');
    const undo = root.querySelector('.sv-place .btn.big:not(.primary)');
    assert.equal(undo.hidden, false);
    click(undo);
    assert.deepEqual(acts[1], { t: 'unready' });
    assert.ok(e.act('a', acts[1]).ok);
    ui.update(e.view('a'));
    assert.equal(go.hidden, false);
    assert.equal(ships(), 12, 'die Lage bleibt zum Weiterbearbeiten erhalten');
  } finally { ui.destroy(); }
});

test('Schiffe-Ansicht: Zufällig, Leeren und Tastaturbedienung', { skip }, async () => {
  const s = await setup();
  const { root, ui, e, acts, click, cells, dom } = s;
  const { checkFleet } = await import('../app/src/main/assets/www/js/games/schiffe/rules.js');
  try {
    ui.update(e.view('a'));
    const board = root.querySelector('.sv-place .sv-board');
    const [, random, clear] = root.querySelectorAll('.sv-tools .btn');
    click(random);
    assert.equal(board.querySelectorAll('.sv-ship').length, 12);
    click(root.querySelector('.sv-place .btn.primary'));
    assert.ok(checkFleet(e.cfg, acts[0].ships).ok, 'zufällige Flotte ist gültig');
    click(clear);
    assert.equal(board.querySelectorAll('.sv-ship').length, 0);
    assert.equal(root.querySelector('.sv-place .btn.primary').disabled, true);

    // Pfeiltasten bewegen den Fokus über das Feld (nur ein Feld ist per Tab erreichbar)
    const cs = cells(board);
    assert.equal(cs.filter((c) => c.getAttribute('tabindex') === '0').length, 1);
    cs[0].focus();
    cs[0].dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    assert.equal(document.activeElement, cs[1]);
    assert.equal(cs[1].getAttribute('tabindex'), '0');
    assert.equal(cs[0].getAttribute('tabindex'), '-1');
    cs[1].dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    assert.equal(document.activeElement, cs[9]);
    assert.match(cs[9].getAttribute('aria-label'), /^B2: /);
    // Enter/Leertaste lösen bei Knöpfen den Klick aus; hier genügt, dass die Felder echte Knöpfe sind
    assert.equal(cs[9].tagName, 'BUTTON');
  } finally { ui.destroy(); }
});

test('Schiffe-Ansicht: Kampf mit Fadenkreuz, Feuer, Treffer, Wasser und Versenkt', { skip }, async () => {
  const s = await setup();
  const { root, ui, e, acts, click, at } = s;
  try {
    ready(e);
    ui.update(e.view('a'));
    const [tboard, oboard] = root.querySelectorAll('.sv-battle .sv-board');
    const fire = root.querySelector('.sv-fire');
    assert.equal(root.querySelector('.sv-battle').hidden, false);
    assert.equal(root.querySelector('.sv-place').hidden, true);
    assert.equal(root.querySelector('.sv-tabs').hidden, true, 'bei zwei Spielern gibt es nur ein Ziel');
    assert.equal(tboard.querySelectorAll('.sv-open').length, 64);
    assert.equal(tboard.querySelectorAll('.sv-ship').length, 0, 'fremde Flotte bleibt unsichtbar');
    assert.equal(oboard.querySelectorAll('.sv-ship').length, 12, 'eigene Flotte ist zu sehen');
    assert.equal(oboard.querySelectorAll('.sv-open').length, 0, 'das eigene Feld ist nicht anklickbar');
    assert.match(text(root, '.ttt-status'), /Du bist dran/);
    assert.equal(fire.disabled, true);

    click(at(tboard, 0, 0));
    assert.equal(tboard.querySelectorAll('.sv-cross').length, 1);
    assert.equal(fire.disabled, false);
    assert.match(text(root, '.ttt-status'), /Fadenkreuz auf A1 bei Ben/);
    click(at(tboard, 3, 3));
    assert.equal(tboard.querySelectorAll('.sv-cross').length, 1, 'das Fadenkreuz wandert');
    assert.ok(at(tboard, 3, 3).classList.contains('sv-cross'));
    assert.equal(acts.length, 0, 'noch kein Schuss');
    click(fire);
    assert.deepEqual(acts, [{ t: 'shoot', target: 'b', r: 3, c: 3 }]);
    assert.equal(tboard.querySelectorAll('.sv-cross').length, 0);
    assert.ok(e.act('a', acts[0]).ok);
    ui.update(e.view('a'));
    assert.ok(at(tboard, 3, 3).classList.contains('sv-water'));
    assert.equal(at(tboard, 3, 3).getAttribute('aria-label'), 'D4: Wasser');
    assert.match(text(root, '.sv-last'), /Du hast bei Ben D4 verfehlt/);
    assert.match(text(root, '.ttt-status'), /Ben/);
    assert.equal(tboard.querySelectorAll('.sv-open').length, 0, 'Gegner ist dran');
    click(at(tboard, 5, 5));
    assert.equal(tboard.querySelectorAll('.sv-cross').length, 0, 'ohne Recht kein Fadenkreuz');

    // Ben trifft ein eigenes Schiff
    assert.ok(e.act('b', { t: 'shoot', target: 'a', r: 0, c: 0 }).ok);
    ui.update(e.view('a'));
    assert.ok(at(oboard, 0, 0).classList.contains('sv-hit'));
    assert.equal(at(oboard, 0, 0).getAttribute('aria-label'), 'A1: Dein Schiff, Treffer');
    assert.match(text(root, '.sv-last'), /Ben hat bei dir A1 getroffen/);

    // Versenken des 2er-Schiffs (Spalte 6, Zeilen 0 und 1)
    assert.ok(e.act('a', { t: 'shoot', target: 'b', r: 0, c: 6 }).ok);
    assert.ok(e.act('b', { t: 'shoot', target: 'a', r: 7, c: 7 }).ok);
    assert.ok(e.act('a', { t: 'shoot', target: 'b', r: 1, c: 6 }).ok);
    ui.update(e.view('a'));
    assert.match(text(root, '.sv-last'), /Du hast bei Ben ein Schiff der Länge 2 versenkt!/);
    assert.equal(tboard.querySelectorAll('.sv-sunk').length, 2);
    assert.equal(tboard.querySelectorAll('.sv-ship').length, 2, 'versenktes Schiff wird umrandet gezeigt');
    const pips = root.querySelectorAll('.chip')[1].querySelectorAll('.sv-pip');
    assert.equal(pips.length, 4);
    assert.equal(root.querySelectorAll('.chip')[1].querySelectorAll('.sv-pip.gone').length, 1);
  } finally { ui.destroy(); }
});

test('Schiffe-Ansicht: Ohne Versenkt-Meldung gibt es nur „Treffer“', { skip }, async () => {
  const s = await setup({ sunkInfo: false });
  const { root, ui, e } = s;
  try {
    ready(e);
    assert.ok(e.act('a', { t: 'shoot', target: 'b', r: 0, c: 6 }).ok);
    assert.ok(e.act('b', { t: 'shoot', target: 'a', r: 7, c: 7 }).ok);
    assert.ok(e.act('a', { t: 'shoot', target: 'b', r: 1, c: 6 }).ok);
    ui.update(e.view('a'));
    const tboard = root.querySelector('.sv-battle .sv-board');
    assert.match(text(root, '.sv-last'), /Du hast bei Ben G2 getroffen/);
    assert.equal(tboard.querySelectorAll('.sv-ship').length, 0);
    assert.equal(tboard.querySelectorAll('.sv-hit').length, 2);
    assert.equal(root.querySelectorAll('.sv-pips').length, 0, 'keine Schiffszähler');
    assert.match(text(root, '.ttt-rules'), /„Versenkt“ wird nicht gemeldet/);
  } finally { ui.destroy(); }
});

test('Schiffe-Ansicht: Mehrere Spieler mit Zielwahl, Zuschauer ohne Bedienung', { skip }, async () => {
  const three = [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Cora' }];
  const s = await setup({ players: 3, placement: 'auto' }, three);
  const { root, ui, e, acts, click, at } = s;
  try {
    ui.update(e.view('a'));
    const tboard = root.querySelector('.sv-battle .sv-board');
    const tabs = () => [...root.querySelectorAll('.sv-tab')].filter((t) => !t.hidden);
    assert.equal(tabs().length, 2);
    assert.equal(text(root, '.sv-battle .sv-cap'), 'Feld von Ben');
    click(tabs()[1]);
    assert.equal(text(root, '.sv-battle .sv-cap'), 'Feld von Cora');
    assert.equal(tabs()[1].getAttribute('aria-pressed'), 'true');
    click(at(tboard, 2, 5));
    assert.match(text(root, '.ttt-status'), /bei Cora/);
    click(root.querySelector('.sv-fire'));
    assert.deepEqual(acts, [{ t: 'shoot', target: 'c', r: 2, c: 5 }]);
  } finally { ui.destroy(); }

  // Zuschauer: alle Felder ansehbar, nichts anklickbar, kein Feuer-Knopf, kein eigenes Feld
  const w = await setup({ players: 3, placement: 'auto' }, three);
  try {
    w.ui.update(w.e.view('zuschauer'));
    assert.equal(w.root.querySelectorAll('.sv-tab:not([hidden])').length, 3);
    assert.equal(w.root.querySelector('.sv-fire').hidden, true);
    assert.equal(w.root.querySelectorAll('.sv-open').length, 0);
    assert.equal(w.root.querySelector('.sv-mini'), null);
    assert.match(text(w.root, '.ttt-status'), /du schaust zu/);
    w.click(w.at(w.root.querySelector('.sv-battle .sv-board'), 0, 0));
    assert.equal(w.acts.length, 0);
  } finally { w.ui.destroy(); }

  // Zuschauer beim Platzieren: nur eine Warteliste
  const p = await setup({}, three.slice(0, 2));
  try {
    p.ui.update(p.e.view('zuschauer'));
    assert.equal(p.root.querySelector('.sv-wait').hidden, false);
    assert.match(text(p.root, '.sv-wait'), /Anna: platziert/);
    assert.equal(p.root.querySelector('.sv-place').hidden, true);
  } finally { p.ui.destroy(); }
});

test('Schiffe-Ansicht: Am Ende liegen alle Flotten offen, Zeitbalken und Stylesheet', { skip }, async () => {
  const s = await setup({ timer: 20 });
  const { root, ui, e } = s;
  try {
    ready(e);
    ui.update(e.view('a'));
    assert.equal(root.querySelector('.ttt-timer').hidden, false, 'Zugzeit wird angezeigt');
    assert.equal(document.head.querySelectorAll('link[data-game-style]').length, 1);
    assert.match(document.head.querySelector('link[data-game-style]').getAttribute('href'), /games\/schiffe\/style\.css$/);

    // a versenkt alles, b verschwendet seine Schüsse im Wasser
    const cells = FB.flatMap((sh) => Array.from({ length: sh.len }, (x, k) => [sh.r + (sh.dir === 'v' ? k : 0), sh.c + (sh.dir === 'h' ? k : 0)]));
    const water = [[7, 7], [7, 6], [7, 5], [7, 4], [7, 3], [6, 7], [6, 6], [6, 5], [6, 4], [5, 7], [5, 6], [5, 5]];
    cells.forEach(([r, c], k) => {
      assert.ok(e.act('a', { t: 'shoot', target: 'b', r, c }).ok);
      if (k < cells.length - 1) assert.ok(e.act('b', { t: 'shoot', target: 'a', r: water[k][0], c: water[k][1] }).ok);
    });
    ui.update(e.view('a'));
    assert.equal(root.querySelector('.sv-over').hidden, false);
    assert.equal(root.querySelector('.sv-battle').hidden, true);
    assert.equal(root.querySelectorAll('.sv-final').length, 2);
    assert.equal(root.querySelectorAll('.sv-over .sv-ship').length, 24, 'beide Flotten sind sichtbar');
    assert.match(text(root, '.ttt-status'), /beendet/);
    assert.match(root.querySelectorAll('.sv-final .sv-cap')[1].textContent, /Ben.*versenkt/);
    assert.equal(root.querySelector('.ttt-timer').hidden, true);
  } finally { ui.destroy(); }
});

test('Schiffe-Ansicht: neue Sicht derselben Runde baut das Feld nicht neu auf, eine neue Runde schon', { skip }, async () => {
  const s = await setup({ placement: 'auto' });
  const { root, ui, e, schiffe, cfg } = s;
  try {
    ui.update(e.view('a'));
    const first = root.querySelector('.sv-cell');
    ui.update(e.view('a'));
    assert.equal(root.querySelector('.sv-cell'), first, 'dieselben Knöpfe');
    const e2 = schiffe.createEngine(cfg, [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], () => 0);
    ui.update(e2.view('a'));
    assert.notEqual(root.querySelector('.sv-cell'), first, 'neue Runde, neue Felder');
    assert.equal(root.querySelector('.sv-battle').hidden, false);
  } finally { ui.destroy(); }
  assert.equal(root.children.length, 0, 'destroy räumt auf');
});

test('Schiffe-Ansicht: Wiederverbinden mitten im Spiel zeigt denselben Stand wie die mitgelaufene Ansicht', { skip }, async () => {
  const s = await setup();
  const { root, ui, e, schiffe, click, at } = s;
  const fresh = [];
  try {
    // Beim Platzieren: nach "Bereit" neu verbunden, die gesetzte Flotte kommt aus der Sicht zurück
    assert.ok(e.act('a', { t: 'ready', ships: FA }).ok);
    const root2 = document.createElement('div');
    document.body.append(root2);
    const ui2 = schiffe.mount(root2, { act: () => {} });
    fresh.push(ui2);
    ui2.update(e.view('a'));
    assert.equal(root2.querySelectorAll('.sv-place .sv-ship').length, 12, 'die eigene Flotte ist wieder da');
    assert.match(text(root2, '.ttt-status'), /Du bist bereit. Warte auf Ben/);
    assert.equal(root2.querySelectorAll('.sv-place .sv-open').length, 0, 'gesperrt');

    // In der Schlacht: beide Ansichten müssen Zelle für Zelle übereinstimmen
    assert.ok(e.act('b', { t: 'ready', ships: FB }).ok);
    ui.update(e.view('a'));
    for (const [id, r, c, tgt] of [['a', 0, 0, 'b'], ['b', 7, 7, 'a'], ['a', 4, 4, 'b'], ['b', 0, 0, 'a'], ['a', 0, 6, 'b'], ['b', 6, 0, 'a']]) {
      assert.ok(e.act(id, { t: 'shoot', target: tgt, r, c }).ok);
      ui.update(e.view('a'));
    }
    const root3 = document.createElement('div');
    document.body.append(root3);
    const ui3 = schiffe.mount(root3, { act: () => {} });
    fresh.push(ui3);
    ui3.update(e.view('a'));
    const state = (r) => [...r.querySelectorAll('.sv-battle .sv-cell')].map((el) => el.className + '|' + el.getAttribute('aria-label')).join('\n');
    assert.equal(state(root3), state(root), 'Felder stimmen überein');
    assert.equal(text(root3, '.ttt-status'), text(root, '.ttt-status'));
    assert.equal(text(root3, '.sv-last'), text(root, '.sv-last'));
    assert.equal(root3.querySelector('.sv-fire').disabled, root.querySelector('.sv-fire').disabled);
    // eine Ansicht, die erst jetzt beitritt, kann ganz normal weiterspielen
    click(at(root3.querySelector('.sv-battle .sv-board'), 5, 5));
    assert.equal(root3.querySelectorAll('.sv-cross').length, 1);
  } finally {
    ui.destroy();
    for (const u of fresh) u.destroy();
  }
});
