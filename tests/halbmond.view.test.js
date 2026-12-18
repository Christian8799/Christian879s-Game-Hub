// Ansicht-Test: zeichnet das Halbmond-Duell in jsdom und bedient es. Wird ohne das npm-Paket jsdom übersprungen.
import test from 'node:test';
import assert from 'node:assert/strict';

let JSDOM = null;
try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* nicht installiert */ }
const skip = JSDOM ? false : 'jsdom nicht installiert';

const seeded = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

/** Baut Dokument, Engine und Ansicht. Gibt Hilfen zum Bedienen zurück. */
async function setup(t, cfg = {}, { names = ['Anna', 'Ben'], viewer = 'a', bots = false } = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node });
  const { default: hm } = await import('../app/src/main/assets/www/js/games/halbmond/index.js');
  const seats = [{ id: 'a', name: names[0] }, { id: 'b', name: names[1], bot: bots }];
  const e = hm.createEngine(hm.sanitize({ boards: 1, month: 1, first: 'lobby', neutral: 'none', wildcards: 'off', ...cfg }), seats, seeded(3), () => 0);
  const root = document.createElement('div');
  document.body.append(root);
  const acts = [];
  const ui = hm.mount(root, { act: (a) => acts.push(a) });
  t.after(() => ui.destroy());
  const show = (id = viewer) => ui.update(e.view(id));
  const fire = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  const q = (sel) => root.querySelector(sel);
  const qa = (sel) => [...root.querySelectorAll(sel)];
  show();
  return { dom, hm, e, root, ui, acts, show, fire, q, qa };
}

const WILD = { shield: 'feb-orion', stealCard: 'jan-perihel', wildPhase: 'feb-wassermann', stealPoints: 'jan-wolfsmond' };
test('Ansicht: Brett wird gezeichnet, Namen sind nur Text, Monatsfarben werden gesetzt', { skip }, async (t) => {
  const h = await setup(t, { month: 1 }, { names: ['<b>Anna</b>', '<img src=x onerror=alert(1)>'] });
  const { getBoard } = await import('../app/src/main/assets/www/js/games/halbmond/maps.js');
  const b = getBoard(1, 1);
  assert.equal(h.qa('.hm-slot').length, b.slots.length);
  assert.equal(h.qa('.hm-link').length, b.links.length);
  assert.match(h.q('.hm-info').textContent, /Januar · Wolfsmond · Brett 1 von 1: Heulender Winkel/);
  assert.equal(h.q('.chip-name').textContent, '<b>Anna</b> (du)');
  assert.equal(h.q('.chip-name').children.length, 0);
  assert.equal(h.qa('img, b').length, 0, 'keine eingeschleusten Elemente');
  assert.match(h.q('.ttt-status').textContent, /Du bist dran/);
  assert.equal(h.qa('.hm-handcard').length, 3);
  assert.equal(h.qa('.hm-minicard').length, 3 + 1, 'Rückseiten der Gegnerhand plus Stapel');
  assert.equal(h.q('.hm-root').style.getPropertyValue('--hm-sky'), '#1b2d4f');
  assert.equal(h.q('.hm-root').style.getPropertyValue('--hm-glow'), '#eaf6ff');
  // anderer Monat, andere Farben
  const { default: hm } = await import('../app/src/main/assets/www/js/games/halbmond/index.js');
  const e12 = hm.createEngine(hm.sanitize({ month: 12, boards: 1, first: 'lobby' }), [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], seeded(1), () => 0);
  h.ui.update(e12.view('a'));
  assert.equal(h.q('.hm-root').style.getPropertyValue('--hm-sky'), '#0f2a3d');
  assert.match(h.q('.hm-info').textContent, /Dezember · Kalter Mond/);
});

test('Ansicht: Karte wählen, Feld wählen, Vorschau, erst der zweite Tipp legt', { skip }, async (t) => {
  const h = await setup(t, { month: 1 });
  h.e.b.cards[0] = { phase: 3, owner: 1, shield: false }; // Feld 0 ist mit Feld 1 verbunden
  h.e.b.hands[0] = [3, 6, 0];
  h.show();
  assert.equal(h.qa('.hm-slot.open').length, 0, 'ohne gewählte Karte ist nichts anklickbar');
  assert.equal(h.q('.hm-actions').hidden, true);
  // Tippen auf ein Feld ohne Karte
  h.fire(h.qa('.hm-slot')[1]);
  assert.match(h.q('.hm-hint').textContent, /zuerst eine Karte/);
  assert.deepEqual(h.acts, []);
  // Karte antippen
  h.fire(h.qa('.hm-handcard')[0]);
  assert.equal(h.qa('.hm-slot.open').length, 6);
  assert.equal(h.q('.hm-handcard.sel').getAttribute('aria-pressed'), 'true');
  assert.equal(h.q('.hm-actions').hidden, false);
  assert.equal(h.q('.hm-actions .btn.primary').disabled, true, 'noch kein Feld');
  // Feld 1: gleiche Phase wie Feld 0 → Phasenpaar
  h.fire(h.qa('.hm-slot')[1]);
  assert.equal(h.qa('.hm-slot.sel').length, 1);
  assert.match(h.q('.hm-preview').textContent, /Vorschau: \+1 Punkt/);
  assert.match(h.q('.hm-preview').textContent, /1 Phasenpaar: \+1/);
  assert.equal(h.qa('.hm-slot.pv-pair').length, 1, 'das Paar wird markiert');
  assert.deepEqual(h.acts, [], 'noch nichts gesendet');
  // anderes Feld und anderes Feld
  h.fire(h.qa('.hm-slot')[3]);
  assert.match(h.q('.hm-preview').textContent, /Keine Punkte/);
  h.fire(h.qa('.hm-slot')[1]);
  // zweiter Tipp auf dasselbe Feld legt
  h.fire(h.qa('.hm-slot')[1]);
  assert.deepEqual(h.acts, [{ t: 'play', card: 0, slot: 1 }]);
  assert.equal(h.qa('.hm-slot.sel').length, 0, 'Auswahl ist zurückgesetzt');
  // Knopf "Legen"
  h.fire(h.qa('.hm-handcard')[1]);
  h.fire(h.qa('.hm-slot')[4]);
  h.fire(h.q('.hm-actions .btn.primary'));
  assert.deepEqual(h.acts[1], { t: 'play', card: 1, slot: 4 });
  // belegtes Feld
  h.fire(h.qa('.hm-handcard')[0]);
  h.fire(h.qa('.hm-slot')[0]);
  assert.match(h.q('.hm-hint').textContent, /belegt/);
  assert.equal(h.acts.length, 2);
  // Abwählen
  h.fire(h.q('.hm-actions .btn.ghost'));
  assert.equal(h.qa('.hm-handcard.sel').length, 0);
});

test('Ansicht: Punkte-Vorschau lässt sich abschalten, der Fehltipp-Schutz bleibt', { skip }, async (t) => {
  const h = await setup(t, { month: 1, preview: false });
  h.fire(h.qa('.hm-handcard')[0]);
  h.fire(h.qa('.hm-slot')[1]);
  assert.equal(h.q('.hm-preview').hidden, true);
  assert.deepEqual(h.acts, []);
  h.fire(h.qa('.hm-slot')[1]);
  assert.equal(h.acts.length, 1);
});

test('Ansicht: Vorschau nennt Zyklus und übernommene Karten; die Statuszeile beschreibt das Ereignis', { skip }, async (t) => {
  const h = await setup(t, { month: 1 });
  // Feld 0 – 1 – 2 (0-1, 1-2 sind Verbindungen): Ben besitzt Phasen 3 und 4, Anna legt Phase 5 auf Feld 2
  h.e.b.cards[0] = { phase: 3, owner: 1, shield: false };
  h.e.b.cards[1] = { phase: 4, owner: 1, shield: false };
  h.e.b.hands[0] = [5, 0, 0];
  h.show();
  h.fire(h.qa('.hm-handcard')[0]);
  h.fire(h.qa('.hm-slot')[2]);
  const text = h.q('.hm-preview').textContent;
  assert.match(text, /Mondzyklus mit 3 Karten: \+3/);
  assert.match(text, /2 Karten wechseln zu dir/);
  assert.equal(h.qa('.hm-slot.pv-cyc').length, 3);
  assert.equal(h.qa('.hm-slot.pv-take').length, 2);
  // der Zug wird ausgeführt; die Statuszeile beschreibt ihn für beide Seiten
  assert.ok(h.e.act('a', { t: 'play', card: 0, slot: 2 }).ok);
  h.show('b');
  assert.match(h.q('.hm-last').textContent, /Anna verlängert den Zyklus auf 3 Karten und holt sich 2 Karten vom Gegner! \+3/);
  assert.match(h.q('.ttt-status').textContent, /Du bist dran/);
  assert.equal(h.qa('.hm-slot.last').length, 1);
});

test('Ansicht: Wildcard mit Zielwahl – Dialog, Auswahl auf dem Brett, Bestätigen', { skip }, async (t) => {
  const h = await setup(t, { month: 2, wildcards: 'month' });
  h.e.b.cards[0] = { phase: 1, owner: 0, shield: false };
  h.e.b.cards[1] = { phase: 2, owner: 0, shield: false };
  h.e.b.cards[3] = { phase: 5, owner: 1, shield: false };
  h.show();
  assert.equal(h.qa('.hm-wild').length, 4);
  const orion = h.qa('.hm-wild').find((b) => b.querySelector('.hm-wname').textContent === 'Orion');
  assert.equal(orion.disabled, false);
  h.fire(orion);
  assert.equal(h.q('.hm-dlg').hidden, false);
  assert.match(h.q('.hm-dlg').textContent, /Orion einsetzen\?/);
  assert.match(h.q('.hm-dlg').textContent, /Nur einmal pro Match/);
  assert.match(h.q('.hm-dlg').textContent, /Gürtelsternen/, 'Himmelsfakt');
  assert.deepEqual(h.acts, []);
  // Abbrechen schließt den Dialog
  h.fire([...h.qa('.hm-dlg .btn')].find((b) => b.textContent === 'Abbrechen'));
  assert.equal(h.q('.hm-dlg').hidden, true);
  // Einsetzen → Zielwahl auf dem Brett
  h.fire(orion);
  h.fire([...h.qa('.hm-dlg .btn')].find((b) => b.textContent === 'Einsetzen'));
  assert.equal(h.q('.hm-targetbox').hidden, false);
  assert.deepEqual(h.acts, [], 'erst nach dem Bestätigen gesendet');
  assert.equal(h.qa('.hm-slot.tgt').length, 2, 'nur die eigenen Karten sind wählbar');
  const confirm = () => [...h.qa('.hm-targetbox .btn')].find((b) => b.textContent === 'Bestätigen');
  assert.equal(confirm().disabled, true);
  h.fire(h.qa('.hm-slot')[3]); // Karte des Gegners: nicht erlaubt
  assert.equal(h.qa('.hm-slot.tgt-on').length, 0);
  h.fire(h.qa('.hm-slot')[0]);
  h.fire(h.qa('.hm-slot')[1]);
  assert.equal(h.qa('.hm-slot.tgt-on').length, 2);
  h.fire(h.qa('.hm-slot')[1]); // abwählen
  assert.equal(h.qa('.hm-slot.tgt-on').length, 1);
  assert.equal(confirm().disabled, false);
  h.fire(confirm());
  assert.deepEqual(h.acts, [{ t: 'wildcard', id: WILD.shield, args: { slots: [0] } }]);
  assert.equal(h.q('.hm-targetbox').hidden, true);
});

test('Ansicht: Kartenraub in zwei Schritten (Wildcard, dann Karte des Gegners wählen)', { skip }, async (t) => {
  const h = await setup(t, { month: 1, wildcards: 'month' });
  h.e.b.hands[1] = [2, 5, 7];
  h.show();
  const perihel = h.qa('.hm-wild').find((b) => b.querySelector('.hm-wname').textContent === 'Perihel');
  h.fire(perihel);
  h.fire([...h.qa('.hm-dlg .btn')].find((b) => b.textContent === 'Einsetzen'));
  assert.deepEqual(h.acts, [{ t: 'wildcard', id: WILD.stealCard }]);
  assert.equal(h.q('.hm-targetbox').hidden, true, 'keine Feldwahl, sondern Kartenwahl');
  // die Engine setzt die Wildcard um, die Sicht zeigt die angebotenen Karten
  assert.ok(h.e.act('a', h.acts[0]).ok);
  h.show();
  assert.equal(h.q('.hm-steal').hidden, false);
  assert.equal(h.qa('.hm-steal .hm-handcard').length, 3);
  assert.match(h.q('.ttt-status').textContent, /Karte aus der Hand deines Gegners/);
  assert.equal(h.qa('.hm-handcard:not(:disabled)').length, 3, 'nur die angebotenen Karten sind wählbar');
  h.fire(h.qa('.hm-steal .hm-handcard')[1]);
  assert.deepEqual(h.acts[1], { t: 'wildcard', id: WILD.stealCard, args: { card: 1 } });
  // die Gegenseite sieht das Angebot nicht
  h.show('b');
  assert.equal(h.q('.hm-steal').hidden, true);
});

test('Ansicht: freie Phasenwahl nach der Wildcard', { skip }, async (t) => {
  const h = await setup(t, { month: 2, wildcards: 'month' });
  h.e.b.cards[0] = { phase: 6, owner: 1, shield: false };
  h.e.b.hands[0] = [0, 0, 0];
  h.show();
  const w = h.qa('.hm-wild').find((b) => b.querySelector('.hm-wname').textContent === 'Wassermann');
  h.fire(w);
  h.fire([...h.qa('.hm-dlg .btn')].find((b) => b.textContent === 'Einsetzen'));
  assert.deepEqual(h.acts, [{ t: 'wildcard', id: WILD.wildPhase }]);
  h.e.act('a', h.acts[0]);
  h.show();
  h.fire(h.qa('.hm-handcard')[0]);
  assert.equal(h.q('.hm-phasepick').hidden, false);
  assert.equal(h.qa('.hm-phasebtn').length, 8);
  h.fire(h.qa('.hm-phasebtn')[6]);
  h.fire(h.qa('.hm-slot')[1]);
  assert.match(h.q('.hm-preview').textContent, /1 Phasenpaar: \+1/, 'die Vorschau rechnet mit der gewählten Phase');
  h.fire(h.q('.hm-actions .btn.primary'));
  assert.deepEqual(h.acts[1], { t: 'play', card: 0, slot: 1, phase: 6 });
});

test('Ansicht: Wildcard-Leiste zeigt benutzt und nicht einsetzbar; Gegner-Wildcards und Effekte stehen da', { skip }, async (t) => {
  const h = await setup(t, { month: 1, wildcards: 'month' });
  const steinbock = h.qa('.hm-wild').find((b) => b.querySelector('.hm-wname').textContent === 'Steinbock');
  assert.equal(steinbock.disabled, true, 'keine neutralen Karten zum Entfernen');
  assert.match(steinbock.textContent, /keine neutralen Karten/);
  assert.ok(h.e.act('a', { t: 'wildcard', id: WILD.stealPoints }).ok);
  h.e.act('a', { t: 'play', card: 0, slot: h.e.view('a').playable[0] });
  h.show('b');
  assert.match(h.q('.hm-oppwild').textContent, /Wildcards von Anna: .*Wolfsmond \(benutzt\)/);
  assert.match(h.q('.hm-effects').textContent, /Anna: Punkte des Gegners/);
  assert.ok(h.q('.hm-wild:not(:disabled)'), 'Ben ist dran und kann seine Wildcards einsetzen');
  h.show('a');
  const used = h.qa('.hm-wild').find((b) => b.querySelector('.hm-wname').textContent === 'Wolfsmond');
  assert.ok(used.classList.contains('used'));
  assert.equal(used.disabled, true);
  assert.match(h.q('.hm-banner').textContent, /Anna setzt „Wolfsmond“ ein/, 'Banner nur beim Ereignis, nicht beim ersten Zeichnen');
});

test('Ansicht: wer nicht dran ist, und Zuschauer, können nichts bedienen', { skip }, async (t) => {
  const h = await setup(t, { month: 1, wildcards: 'month' }, { viewer: 'b' });
  assert.match(h.q('.ttt-status').textContent, /Anna ist dran/);
  assert.ok(h.qa('.hm-handcard').every((b) => b.disabled));
  assert.ok(h.qa('.hm-wild').every((b) => b.disabled));
  h.fire(h.qa('.hm-handcard')[0]);
  h.fire(h.qa('.hm-slot')[1]);
  assert.deepEqual(h.acts, []);
  // Zuschauer
  h.show('zuschauer');
  assert.match(h.q('.ttt-status').textContent, /du schaust zu/);
  assert.equal(h.qa('.hm-handcard').length, 0);
  assert.equal(h.q('.hm-wildbar').hidden, true);
  assert.equal(h.q('.hm-actions').hidden, true);
  assert.equal(h.qa('.hm-slot.open, .hm-slot.tgt').length, 0);
  h.fire(h.qa('.hm-slot')[1]);
  h.fire(h.q('.hm-actions .btn'));
  assert.deepEqual(h.acts, []);
  assert.equal(h.qa('.chip.me').length, 0);
  assert.equal(h.qa('.hm-minicard').length, 3 + 3 + 1, 'beide Hände verdeckt plus Stapel');
});

test('Ansicht: gesperrte Felder, geschützte Karten und das Brett mit 26 Feldern', { skip }, async (t) => {
  const h = await setup(t, { month: 3, boards: 3, boardOrder: 'descending', neutral: 'map' });
  assert.ok(h.qa('.hm-slot').length >= 22 && h.qa('.hm-slot').length <= 26);
  assert.ok(h.qa('.hm-card.neutral').length >= 3, 'neutrale Karten sind grau');
  const free = h.e.view('a').playable;
  h.e.b.locks.push({ slot: free[0], by: 1, left: 2 });
  h.e.b.cards[free[1]] = { phase: 2, owner: 0, shield: true };
  h.show();
  assert.equal(h.qa('.hm-slot.locked').length, 1);
  assert.equal(h.qa('.hm-lock').length, 1);
  assert.equal(h.qa('.hm-shield').length, 1);
  assert.match(h.qa('.hm-slot.locked')[0].getAttribute('aria-label'), /gesperrt/);
  h.fire(h.qa('.hm-handcard')[0]);
  assert.ok(!h.qa('.hm-slot')[free[0]].classList.contains('open'), 'gesperrte Felder sind nicht wählbar');
  h.fire(h.qa('.hm-slot')[free[0]]);
  assert.match(h.q('.hm-hint').textContent, /gesperrt/);
  assert.deepEqual(h.acts, []);
});

test('Ansicht: Brettende mit Punkteübersicht, Weiter und Match-Ende', { skip }, async (t) => {
  const h = await setup(t, { month: 1, boards: 2 });
  const finish = () => {
    while (h.e.phase === 'play') {
      const id = h.e.awaiting()[0];
      assert.ok(h.e.act(id, { t: 'play', card: 0, slot: h.e.view(id).playable[0] }).ok);
    }
  };
  finish();
  h.show('a');
  assert.equal(h.q('.hm-over').hidden, false);
  assert.match(h.q('.hm-over').textContent, /Brett 1 beendet/);
  assert.match(h.q('.hm-over').textContent, /Endbonus/);
  assert.equal(h.qa('.hm-over tbody tr').length, 1);
  assert.match(h.q('.hm-over tfoot').textContent, /Punkte/);
  assert.match(h.q('.ttt-status').textContent, /Brett geschafft/);
  const next = h.q('.hm-over .btn.primary');
  assert.equal(next.hidden, false);
  h.fire(next);
  assert.deepEqual(h.acts, [{ t: 'next' }]);
  // nach der Bestätigung wartet man auf den anderen
  h.e.act('a', { t: 'next' });
  h.show('a');
  assert.equal(h.q('.hm-over .btn.primary').hidden, true);
  assert.match(h.q('.hm-nextinfo').textContent, /Warte auf Ben/);
  h.e.act('b', { t: 'next' });
  h.show('a');
  assert.equal(h.q('.hm-over').hidden, true, 'das nächste Brett läuft');
  assert.match(h.q('.hm-info').textContent, /Brett 2 von 2/);
  finish();
  h.show('a');
  assert.match(h.q('.ttt-status').textContent, /Match beendet/);
  assert.equal(h.qa('.hm-over tbody tr').length, 2);
  assert.match(h.q('.hm-over').textContent, /Match-Ergebnis/);
  assert.equal(h.q('.hm-over .btn.primary').hidden, true);
  assert.equal(h.qa('.hm-handcard:not(:disabled)').length, 0);
  // Chip-Stände: Match-Summe
  const total = h.e.totals().points;
  assert.equal(h.qa('.chip-hand')[0].textContent, 'Match ' + total[0]);
  assert.equal(h.qa('.chip-hand')[1].textContent, 'Match ' + total[1]);
});

test('Ansicht: Draft – zwei von vier wählen, Bestätigen sendet die Wahl', { skip }, async (t) => {
  const h = await setup(t, { month: 5, wildcards: 'draft' });
  assert.equal(h.q('.hm-draft').hidden, false);
  assert.equal(h.qa('.hm-board .hm-slot').length, 0);
  assert.equal(h.qa('.hm-draftlist .hm-wild').length, 4);
  assert.match(h.q('.ttt-status').textContent, /Wähle zwei Wildcards/);
  const confirm = () => h.q('.hm-draft .btn.primary');
  assert.equal(confirm().disabled, true);
  h.fire(h.qa('.hm-draftlist .hm-wild')[0]);
  assert.equal(confirm().disabled, true);
  h.fire(h.qa('.hm-draftlist .hm-wild')[2]);
  assert.equal(h.qa('.hm-draftlist .hm-wild.on').length, 2);
  assert.equal(confirm().disabled, false);
  h.fire(h.qa('.hm-draftlist .hm-wild')[3]); // die dritte Wahl ersetzt die älteste
  assert.equal(h.qa('.hm-draftlist .hm-wild.on').length, 2);
  h.fire(confirm());
  assert.deepEqual(h.acts, [{ t: 'draft', ids: ['mai-plejaden', 'mai-blumenmond'] }], 'die älteste Wahl (Eta-Aquariden) wurde ersetzt');
  assert.ok(h.e.act('a', h.acts[0]).ok);
  h.show();
  assert.match(h.q('.ttt-status').textContent, /Warte auf den Gegner/);
  assert.equal(h.q('.hm-draft .btn.primary'), null);
});

test('Ansicht: Zugzeit-Balken, neues Spiel setzt die Auswahl zurück, destroy räumt auf', { skip }, async (t) => {
  const h = await setup(t, { month: 1, timer: 20 });
  assert.equal(h.q('.ttt-timer').hidden, false);
  assert.ok(parseFloat(h.q('.ttt-timer-fill').style.width) > 99, 'Balken ist (fast) voll');
  h.fire(h.qa('.hm-handcard')[0]);
  h.fire(h.qa('.hm-slot')[2]);
  assert.equal(h.qa('.hm-slot.sel').length, 1);
  // neue Runde (Revanche): andere roundId → Auswahl weg
  const { default: hm } = await import('../app/src/main/assets/www/js/games/halbmond/index.js');
  const e2 = hm.createEngine(hm.sanitize({ month: 4, boards: 1, first: 'lobby' }), [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], seeded(99), () => 0);
  assert.notEqual(e2.view('a').roundId, h.e.view('a').roundId);
  h.ui.update(e2.view('a'));
  assert.equal(h.qa('.hm-slot.sel').length, 0);
  assert.equal(h.qa('.hm-handcard.sel').length, 0);
  assert.match(h.q('.hm-info').textContent, /April · Rosa Mond/);
  h.ui.destroy();
  assert.equal(h.root.children.length, 0);
});
