// Ansicht-Test: zeichnet das Schachbrett in jsdom und bedient es per Klick. Wird ohne das npm-Paket jsdom übersprungen.
import test from 'node:test';
import assert from 'node:assert/strict';

let JSDOM = null;
try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* nicht installiert */ }
const skip = JSDOM ? false : 'jsdom nicht installiert';

const BASE = '../app/src/main/assets/www/js/games/schach/';

/** Baut eine Seite, eine Engine und die Ansicht; act geht (wie in der Session) direkt an die Engine. */
async function setup(t, { cfg = {}, id = 'a', fen = null, names = ['Anna', 'Ben'], wire = true } = {}) {
  const dom = new JSDOM('<!doctype html><body><div id="r"></div></body>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node });
  const { default: schach } = await import(BASE + 'index.js');
  const { Position } = await import(BASE + 'rules.js');
  const e = schach.createEngine(schach.sanitize({ colors: 'first', ...cfg }), [{ id: 'a', name: names[0] }, { id: 'b', name: names[1] }], () => 0, cfg.clock);
  if (fen) { e.pos = Position.fromFEN(fen); e.startFen = fen; e.legalCache = null; }
  const root = document.getElementById('r');
  const acts = [];
  const ui = schach.mount(root, {
    act: (a) => {
      acts.push(a);
      if (wire) { const r = e.act(id, a); if (r.ok) ui.update(e.view(id)); }
    },
    meId: id,
  });
  t.after(() => ui.destroy());
  ui.update(e.view(id));
  const isShown = (el) => { for (let n = el; n && n !== root; n = n.parentElement) if (n.hidden) return false; return true; };
  const api = {
    dom, e, root, ui, acts, schach,
    show: (who = id) => ui.update(e.view(who)),
    sq: (name) => root.querySelector('[data-sq="' + name + '"]'),
    click: (name) => api.sq(name).dispatchEvent(new dom.window.Event('click')),
    key: (name, key) => api.sq(name).dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
    buttons: () => [...root.querySelectorAll('button')].filter(isShown),
    labels: () => api.buttons().map((b) => b.getAttribute('aria-label') || b.textContent),
    btn: (text) => {
      const b = api.buttons().find((x) => x.textContent === text || x.getAttribute('aria-label') === text);
      assert.ok(b, 'Knopf "' + text + '" fehlt, sichtbar sind: ' + api.labels().join(' | '));
      return b;
    },
    press: (text) => api.btn(text).dispatchEvent(new dom.window.Event('click')),
    count: (sel) => root.querySelectorAll(sel).length,
    status: () => root.querySelector('.ttt-status').textContent,
    pos: (name) => api.sq(name).getAttribute('transform'),
    play: (line) => { for (const u of line.split(' ')) { const w = e.awaiting()[0]; assert.ok(e.act(w, { t: 'move', from: u.slice(0, 2), to: u.slice(2, 4), promo: u[4] }).ok, u); } },
  };
  return api;
}

test('Ansicht: Aufbau, Namen nur als Text, Standardbrett', { skip }, async (t) => {
  const v = await setup(t, { names: ['<i>Anna</i>', '<b>Ben</b>'] });
  assert.equal(v.count('.sc-sq'), 64);
  assert.equal(v.count('.sc-pc'), 32);
  assert.equal(v.count('.sc-board .sc-pw'), 16);
  assert.equal(v.count('.sc-board .sc-pb'), 16);
  assert.equal(v.count('.sc-clock:not([hidden])'), 0, 'ohne Uhr keine Uhren');
  assert.equal(v.status(), 'Du bist am Zug (Weiß).');
  const names = [...v.root.querySelectorAll('.chip-name')].map((n) => n.textContent);
  assert.deepEqual(names.sort(), ['<b>Ben</b>', '<i>Anna</i> (du)']);
  for (const n of v.root.querySelectorAll('.chip-name')) assert.equal(n.children.length, 0, 'Name nur als Text');
  assert.equal(v.root.querySelector('.ttt-rules').children.length, 0);
  assert.equal(v.root.outerHTML.includes('<i>Anna'), false, 'kein eingeschleustes HTML');
  assert.equal(v.count('.sc-sq.own'), 16, 'eigene Figuren sind anklickbar markiert');
  assert.equal(v.sq('e2').getAttribute('aria-label'), 'e2, weißer Bauer');
  assert.equal(v.sq('d1').getAttribute('aria-label'), 'd1, weiße Dame');
  assert.equal(v.sq('e5').getAttribute('aria-label'), 'e5, leer');
  assert.equal(v.pos('a8'), 'translate(0 0)', 'Weiß unten: a8 links oben');
  assert.equal(v.pos('e1'), 'translate(200 350)');
  const coords = [...v.root.querySelectorAll('.sc-coord')].map((c) => c.textContent).filter(Boolean);
  assert.equal(coords.join(''), '87654321abcdefgh', 'Koordinaten am Rand');
  const links = v.dom.window.document.head.querySelectorAll('link[data-game-style]');
  assert.equal(links.length, 1);
  assert.match(links[0].getAttribute('href'), /schach\/style\.css$/);
});

test('Ansicht: Zug per Klick, Zielfelder, Auswahl wechseln und abwählen', { skip }, async (t) => {
  const v = await setup(t);
  v.click('e2');
  assert.equal(v.count('.sc-sq.sel'), 1);
  assert.equal(v.count('.sc-hint.dot'), 2, 'e3 und e4');
  assert.equal(v.count('.sc-hint.cap'), 0);
  assert.equal(v.sq('e2').getAttribute('aria-pressed'), 'true');
  assert.equal(v.sq('e3').getAttribute('aria-label'), 'e3, leer, mögliches Ziel');
  v.click('g1'); // andere eigene Figur: Auswahl wechselt
  assert.equal(v.count('.sc-sq.sel'), 1);
  assert.ok(v.sq('g1').getAttribute('class').includes('sel'));
  assert.equal(v.count('.sc-hint.dot'), 2, 'f3 und h3');
  v.click('a5'); // kein Ziel: abwählen
  assert.equal(v.count('.sc-sq.sel'), 0);
  assert.equal(v.acts.length, 0);
  v.click('e2');
  v.click('e5'); // unzulässig
  assert.equal(v.acts.length, 0);
  assert.equal(v.count('.sc-sq.sel'), 0);
  v.click('e2');
  v.click('e2'); // nochmal: abwählen
  assert.equal(v.count('.sc-sq.sel'), 0);
  v.click('e2');
  v.click('e4');
  assert.deepEqual(v.acts, [{ t: 'move', from: 'e2', to: 'e4' }]);
  assert.equal(v.e.log.length, 1);
  assert.equal(v.status(), 'Ben ist am Zug.');
  assert.equal(v.count('.sc-sq.sel'), 0);
  assert.equal(v.count('.sc-sq.own'), 0, 'Gegner ist dran: nichts bedienbar');
  v.click('e7');
  v.click('e5');
  assert.equal(v.acts.length, 1, 'ohne Zugrecht passiert nichts');
  assert.equal(v.count('.sc-sq.last'), 2, 'letzter Zug markiert');
  assert.ok(v.sq('e4').getAttribute('class').includes('last'));
  assert.equal(v.sq('e4').getAttribute('aria-label'), 'e4, weißer Bauer');
  assert.equal(v.root.querySelector('.sc-moves').textContent.replace(/\s+/g, ' ').trim(), '1.e4');
});

test('Ansicht: Schlagzüge zeigen Ringe, geschlagene Figuren und Materialvorsprung', { skip }, async (t) => {
  const v = await setup(t, { fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2' });
  v.click('e4');
  assert.equal(v.count('.sc-hint.cap'), 1, 'd5 kann geschlagen werden');
  assert.equal(v.count('.sc-hint.dot'), 1, 'e5');
  v.click('d5');
  assert.deepEqual(v.acts, [{ t: 'move', from: 'e4', to: 'd5' }]);
  const bars = [...v.root.querySelectorAll('.sc-bar')];
  assert.equal(bars[1].querySelectorAll('.sc-mini').length, 1, 'unten (Anna): ein geschlagener Bauer');
  assert.equal(bars[1].querySelector('.sc-adv').hidden, false);
  assert.equal(bars[1].querySelector('.sc-adv').textContent, '+1');
  assert.equal(bars[0].querySelector('.sc-adv').hidden, true);
  assert.match(bars[1].querySelector('.sc-caps').getAttribute('aria-label'), /schwarzer Bauer/);
});

test('Ansicht: Umwandlungsdialog mit vier Figuren, Abbrechen und Wahl', { skip }, async (t) => {
  const v = await setup(t, { fen: '1n5k/P7/8/8/8/8/8/K7 w - - 0 1' });
  v.click('a7');
  v.click('a8');
  const box = v.root.querySelector('.sc-promo');
  assert.equal(box.hidden, false);
  assert.equal(v.acts.length, 0, 'noch kein Zug gesendet');
  assert.deepEqual(v.labels().filter((l) => ['Dame', 'Turm', 'Läufer', 'Springer'].includes(l)), ['Dame', 'Turm', 'Läufer', 'Springer']);
  assert.equal(box.querySelectorAll('.sc-pw').length, 4, 'Figuren in der eigenen Farbe');
  v.press('Abbrechen');
  assert.equal(box.hidden, true);
  assert.equal(v.acts.length, 0);
  assert.equal(v.count('.sc-sq.sel'), 0);
  v.click('a7');
  v.click('b8'); // Schlagen mit Umwandlung
  assert.equal(box.hidden, false);
  v.press('Springer');
  assert.deepEqual(v.acts, [{ t: 'move', from: 'a7', to: 'b8', promo: 'n' }]);
  assert.equal(box.hidden, true);
  assert.equal(v.e.log[0].san, 'axb8=S');
  assert.equal(v.sq('b8').getAttribute('aria-label'), 'b8, weißer Springer');
});

test('Ansicht: Schwarz spielt unten, Umwandlung in Schwarz, Brett drehen', { skip }, async (t) => {
  const v = await setup(t, { id: 'b', fen: '4k3/8/8/8/8/8/p7/4K3 b - - 0 1' });
  assert.equal(v.pos('a1'), 'translate(350 0)', 'Schwarz unten: a1 rechts oben');
  assert.equal(v.pos('h8'), 'translate(0 350)');
  assert.equal(v.status(), 'Du bist am Zug (Schwarz).');
  v.click('a2');
  v.click('a1');
  const box = v.root.querySelector('.sc-promo');
  assert.equal(box.hidden, false);
  assert.equal(box.querySelectorAll('.sc-pb').length, 4, 'schwarze Figuren zur Wahl');
  v.press('Dame');
  assert.deepEqual(v.acts, [{ t: 'move', from: 'a2', to: 'a1', promo: 'q' }]);
  v.press('Brett drehen');
  assert.equal(v.pos('a1'), 'translate(0 350)', 'gedreht: Weiß unten');
  v.press('Brett drehen');
  assert.equal(v.pos('a1'), 'translate(350 0)');
});

test('Ansicht: Zuschauer sehen eine öffentliche Sicht ohne Bedienung, können drehen', { skip }, async (t) => {
  const v = await setup(t, { id: 'zuschauer', wire: false });
  assert.equal(v.status(), 'Anna (Weiß) ist am Zug – du schaust zu.');
  assert.equal(v.count('.sc-sq.own'), 0);
  v.click('e2');
  v.click('e4');
  assert.equal(v.count('.sc-sq.sel'), 0);
  assert.equal(v.acts.length, 0);
  assert.deepEqual(v.labels(), ['Brett drehen'], 'nur Drehen ist möglich');
  assert.equal(v.pos('e1'), 'translate(200 350)', 'Weiß unten');
  v.press('Brett drehen');
  assert.equal(v.pos('e1'), 'translate(150 0)');
  assert.equal(v.count('.chip.me'), 0);
  const names = [...v.root.querySelectorAll('.chip-name')].map((n) => n.textContent);
  assert.deepEqual(names.sort(), ['Anna', 'Ben']);
});

test('Ansicht: ohne Zielfelder-Hilfe keine Punkte, Zug geht trotzdem; Umwandlung erkennt die Ansicht selbst', { skip }, async (t) => {
  const v = await setup(t, { cfg: { hints: false } });
  v.click('e2');
  assert.equal(v.count('.sc-sq.sel'), 1);
  assert.equal(v.count('.sc-hint.dot'), 0);
  assert.equal(v.count('.sc-hint.cap'), 0);
  v.click('e5'); // die Engine lehnt ab; die Ansicht kennt die legalen Züge nicht
  assert.deepEqual(v.acts, [{ t: 'move', from: 'e2', to: 'e5' }]);
  assert.equal(v.e.log.length, 0);
  v.click('e2');
  v.click('e4');
  assert.equal(v.e.log.length, 1);

  const p = await setup(t, { cfg: { hints: false }, fen: '1n5k/P7/8/8/8/8/8/K7 w - - 0 1' });
  p.click('a7');
  p.click('a8');
  assert.equal(p.root.querySelector('.sc-promo').hidden, false, 'Bauer auf die letzte Reihe: Dialog');
  p.press('Dame');
  assert.deepEqual(p.acts.at(-1), { t: 'move', from: 'a7', to: 'a8', promo: 'q' });
});

test('Ansicht: Remisangebot, Annehmen, Ablehnen und Aufgeben mit Rückfrage', { skip }, async (t) => {
  const v = await setup(t);
  assert.ok(v.labels().includes('Remis anbieten') && v.labels().includes('Aufgeben'));
  assert.ok(!v.labels().includes('Annehmen'));
  v.press('Remis anbieten');
  assert.deepEqual(v.acts, [{ t: 'offerDraw' }]);
  assert.equal(v.btn('Remis anbieten').disabled, true, 'eigenes Angebot offen');
  assert.match(v.root.querySelector('.sc-offer').textContent, /Du hast Remis angeboten/);

  // Gegner bietet an
  const w = await setup(t);
  w.e.act('b', { t: 'offerDraw' });
  w.show();
  assert.match(w.root.querySelector('.sc-offer').textContent, /Ben bietet Remis an/);
  assert.ok(w.labels().includes('Annehmen') && w.labels().includes('Ablehnen'));
  assert.ok(!w.labels().includes('Remis anbieten'));
  w.press('Ablehnen');
  assert.deepEqual(w.acts, [{ t: 'declineDraw' }]);
  assert.equal(w.root.querySelector('.sc-offer').hidden, true);
  w.e.lock[1] = 0;
  w.e.act('b', { t: 'offerDraw' });
  w.show();
  w.press('Annehmen');
  assert.deepEqual(w.acts.at(-1), { t: 'acceptDraw' });
  assert.equal(w.e.result().draw, true);
  assert.equal(w.status(), 'Remis durch Einigung.');
  assert.ok(!w.labels().includes('Aufgeben'), 'nach dem Spiel keine Bedienknöpfe');

  // Aufgeben nur mit Rückfrage
  const r = await setup(t);
  r.press('Aufgeben');
  assert.equal(r.acts.length, 0);
  assert.ok(r.labels().includes('Ja, aufgeben') && r.labels().includes('Weiterspielen'));
  r.press('Weiterspielen');
  assert.ok(r.labels().includes('Aufgeben') && !r.labels().includes('Ja, aufgeben'));
  assert.equal(r.acts.length, 0);
  r.press('Aufgeben');
  r.press('Ja, aufgeben');
  assert.deepEqual(r.acts, [{ t: 'resign' }]);
  assert.equal(r.status(), 'Anna hat aufgegeben.');
});

test('Ansicht: Option Remisangebote aus blendet die Knöpfe aus', { skip }, async (t) => {
  const v = await setup(t, { cfg: { drawOffers: false } });
  assert.ok(!v.labels().includes('Remis anbieten'));
  assert.ok(v.labels().includes('Aufgeben'));
  assert.match(v.root.querySelector('.ttt-rules').textContent, /Remisangebote sind ausgeschaltet/);
});

test('Ansicht: Uhren mit Bedenkzeit, rot unter 20 Sekunden, Regeltext', { skip }, async (t) => {
  let now = 0;
  const v = await setup(t, { cfg: { minutes: 5, increment: 3, clock: () => now } });
  const clocks = [...v.root.querySelectorAll('.sc-clock')];
  assert.equal(clocks.length, 2);
  assert.ok(clocks.every((c) => !c.hidden));
  assert.deepEqual(clocks.map((c) => c.textContent), ['5:00', '5:00']);
  assert.ok(clocks[1].getAttribute('class').includes('run'), 'Weiß läuft (unten)');
  assert.ok(!clocks[0].getAttribute('class').includes('run'));
  assert.ok(!clocks[1].getAttribute('class').includes('low'));
  assert.match(v.root.querySelector('.ttt-rules').textContent, /Bedenkzeit: 5 min \+ 3 s pro Zug/);
  // wenig Zeit: Restzeit 15 s (vom Engine-Stand aus) → rot
  const w = await setup(t, { cfg: { minutes: 1, clock: () => now } });
  now = 45000;
  w.show();
  const c = [...w.root.querySelectorAll('.sc-clock')];
  assert.equal(c[1].textContent.startsWith('0:1'), true, c[1].textContent);
  assert.ok(c[1].getAttribute('class').includes('low'));
  assert.ok(c[1].getAttribute('aria-label').startsWith('Uhr Weiß'));
  assert.equal(c[0].textContent, '1:00');
  assert.ok(!c[0].getAttribute('class').includes('low'));
});

test('Ansicht: Zugliste, Durchblättern ohne zu ziehen, zurück zur aktuellen Stellung', { skip }, async (t) => {
  const v = await setup(t);
  assert.equal(v.root.querySelector('.sc-nav').hidden, true, 'ohne Züge nichts zu blättern');
  assert.match(v.root.querySelector('.sc-moves').textContent, /Noch kein Zug/);
  v.play('e2e4 e7e5 g1f3 b8c6');
  v.show();
  const mvs = [...v.root.querySelectorAll('.sc-mv')].map((b) => b.textContent);
  assert.deepEqual(mvs, ['e4', 'e5', 'Sf3', 'Sc6']);
  assert.equal(v.root.querySelector('.sc-browse-info').textContent, 'Zug 4');
  assert.equal(v.btn('Zur aktuellen Stellung').disabled, true);
  // Zug 1 anklicken: Stellung nach 1.e4
  v.root.querySelectorAll('.sc-mv')[0].dispatchEvent(new v.dom.window.Event('click'));
  assert.equal(v.root.querySelector('.sc-browse-info').textContent, 'Stellung nach Zug 1 von 4');
  assert.equal(v.sq('e4').getAttribute('aria-label'), 'e4, weißer Bauer');
  assert.equal(v.sq('e5').getAttribute('aria-label'), 'e5, leer');
  assert.equal(v.sq('f3').getAttribute('aria-label'), 'f3, leer');
  assert.equal(v.sq('g1').getAttribute('aria-label'), 'g1, weißer Springer');
  assert.equal(v.count('.sc-sq.last'), 2);
  assert.ok(v.sq('e4').getAttribute('class').includes('last'));
  assert.equal(v.count('.sc-sq.own'), 0, 'beim Blättern nichts bedienbar');
  v.click('g1');
  assert.equal(v.count('.sc-sq.sel'), 0);
  // Schritt vor / zurück / Anfang
  v.press('Einen Zug vor');
  assert.equal(v.root.querySelector('.sc-browse-info').textContent, 'Stellung nach Zug 2 von 4');
  assert.equal(v.sq('e5').getAttribute('aria-label'), 'e5, schwarzer Bauer');
  v.press('Zum Anfang der Partie');
  assert.equal(v.sq('e2').getAttribute('aria-label'), 'e2, weißer Bauer');
  assert.equal(v.count('.sc-sq.last'), 0);
  assert.equal(v.btn('Einen Zug zurück').disabled, true);
  // neuer Zug während des Blätterns: wir bleiben in der alten Stellung
  v.press('Einen Zug vor');
  v.e.act('a', { t: 'move', from: 'f1', to: 'c4' });
  v.show();
  assert.equal(v.root.querySelector('.sc-browse-info').textContent, 'Stellung nach Zug 1 von 5');
  v.press('Zur aktuellen Stellung');
  assert.equal(v.root.querySelector('.sc-browse-info').textContent, 'Zug 5');
  assert.equal(v.sq('c4').getAttribute('aria-label'), 'c4, weißer Läufer');
  assert.equal(v.status(), 'Ben ist am Zug.');
  // der letzte Eintrag ist markiert
  assert.equal(v.root.querySelectorAll('.sc-mv.cur').length, 1);
  assert.equal(v.root.querySelector('.sc-mv.cur').textContent, 'Lc4');
});

test('Ansicht: Durchblättern kennt Rochade, en passant und Umwandlung', { skip }, async (t) => {
  const v = await setup(t, { fen: 'r3k2r/pppp1ppp/8/8/4Pp2/8/PPPP2PP/R3K2R w KQkq - 0 1' });
  v.play('g2g4 f4g3 e1g1 a7a6');
  v.show();
  assert.equal(v.root.querySelectorAll('.sc-mv')[1].textContent, 'fxg3', 'en passant in der Zugliste');
  v.root.querySelectorAll('.sc-mv')[2].dispatchEvent(new v.dom.window.Event('click'));
  assert.equal(v.sq('g1').getAttribute('aria-label'), 'g1, weißer König');
  assert.equal(v.sq('f1').getAttribute('aria-label'), 'f1, weißer Turm');
  assert.equal(v.sq('h1').getAttribute('aria-label'), 'h1, leer');
  v.press('Einen Zug zurück');
  assert.equal(v.sq('e1').getAttribute('aria-label'), 'e1, weißer König');
  assert.equal(v.sq('g3').getAttribute('aria-label'), 'g3, schwarzer Bauer');
  assert.equal(v.sq('g4').getAttribute('aria-label'), 'g4, leer', 'der en passant geschlagene Bauer ist weg');
  v.press('Einen Zug zurück');
  assert.equal(v.sq('g3').getAttribute('aria-label'), 'g3, leer');
  assert.equal(v.sq('g4').getAttribute('aria-label'), 'g4, weißer Bauer', 'beim Zurückblättern steht er wieder da');
  v.press('Einen Zug zurück');
  assert.equal(v.sq('g2').getAttribute('aria-label'), 'g2, weißer Bauer');

  const p = await setup(t, { fen: '1n5k/P7/8/8/8/8/8/K7 w - - 0 1' });
  p.play('a7b8q');
  p.show();
  assert.equal(p.sq('b8').getAttribute('aria-label'), 'b8, weiße Dame');
  p.press('Zum Anfang der Partie');
  assert.equal(p.sq('a7').getAttribute('aria-label'), 'a7, weißer Bauer');
  assert.equal(p.sq('b8').getAttribute('aria-label'), 'b8, schwarzer Springer');
  p.press('Zur aktuellen Stellung');
  assert.equal(p.sq('b8').getAttribute('aria-label'), 'b8, weiße Dame');
});

test('Ansicht: Matt, Ergebnisgrund im Status, Schach-Markierung, keine Bedienung mehr', { skip }, async (t) => {
  const v = await setup(t, { id: 'a' });
  v.play('f2f3 e7e5 g2g4');
  v.show();
  v.play('d8h4');
  v.show();
  assert.equal(v.status(), 'Schachmatt.');
  assert.equal(v.count('.sc-sq.check'), 1);
  assert.ok(v.sq('e1').getAttribute('class').includes('check'));
  assert.match(v.sq('e1').getAttribute('aria-label'), /König im Schach/);
  assert.equal(v.count('.sc-sq.own'), 0);
  v.click('e2');
  assert.equal(v.count('.sc-sq.sel'), 0);
  assert.deepEqual(v.labels().filter((l) => ['Remis anbieten', 'Aufgeben', 'Annehmen'].includes(l)), []);
  assert.ok(v.labels().includes('Brett drehen'));
  assert.equal(v.count('.chip.turn'), 0);
  // Schach während der Partie
  const x = await setup(t, { fen: '4k3/8/8/8/8/8/8/4RK2 b - - 0 1' });
  assert.match(x.status(), /^Schach! /);
});

test('Ansicht: neue Runde setzt Auswahl und Dialoge zurück (Nochmal)', { skip }, async (t) => {
  const v = await setup(t);
  v.click('e2');
  assert.equal(v.count('.sc-sq.sel'), 1);
  v.press('Brett drehen');
  const flipped = v.pos('e1');
  const e2 = v.schach.createEngine(v.schach.sanitize({ colors: 'first' }), [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], () => 0);
  v.ui.update(e2.view('a'));
  assert.equal(v.count('.sc-sq.sel'), 0, 'Auswahl zurückgesetzt');
  assert.notEqual(v.pos('e1'), flipped, 'Drehung zurückgesetzt');
  assert.equal(v.count('.sc-pc'), 32);
  // dieselbe Runde, neue Sicht: Auswahl bleibt
  v.click('d2');
  v.ui.update(e2.view('a'));
  assert.equal(v.count('.sc-sq.sel'), 1);
});

test('Ansicht: Tastatur – Pfeiltasten bewegen den Fokus, Eingabe wählt und zieht', { skip }, async (t) => {
  const v = await setup(t);
  assert.equal(v.sq('e1').getAttribute('tabindex'), '0', 'Start auf dem eigenen König');
  assert.equal(v.count('.sc-sq[tabindex="0"]'), 1);
  v.key('e1', 'ArrowRight');
  assert.equal(v.sq('f1').getAttribute('tabindex'), '0');
  assert.equal(v.sq('e1').getAttribute('tabindex'), '-1');
  v.key('f1', 'ArrowUp');
  assert.equal(v.sq('f2').getAttribute('tabindex'), '0');
  v.key('f2', 'ArrowDown');
  v.key('f1', 'ArrowDown');
  assert.equal(v.sq('f1').getAttribute('tabindex'), '0', 'am Rand bleibt der Fokus');
  v.key('f1', 'ArrowUp');
  v.key('f2', 'Enter');
  assert.equal(v.count('.sc-sq.sel'), 1);
  v.key('f2', 'ArrowUp');
  v.key('f3', 'Enter');
  assert.deepEqual(v.acts, [{ t: 'move', from: 'f2', to: 'f3' }]);
  // gedrehtes Brett: Pfeil nach oben geht auf dem Schirm nach oben
  const b = await setup(t, { id: 'b' });
  b.key('e8', 'ArrowUp');
  assert.equal(b.sq('e7').getAttribute('tabindex'), '0');
});

test('Ansicht: destroy räumt auf, Stylesheet wird nur einmal geladen', { skip }, async (t) => {
  const v = await setup(t);
  v.ui.destroy();
  assert.equal(v.root.children.length, 0);
  const again = v.schach.mount(v.root, { act: () => {} });
  t.after(() => again.destroy());
  assert.equal(v.dom.window.document.head.querySelectorAll('link[data-game-style]').length, 1);
});
