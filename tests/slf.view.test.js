// Ansicht-Test: zeichnet Stadt Land Fluss in jsdom, tippt, stoppt, prüft. Wird ohne das npm-Paket jsdom übersprungen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

let JSDOM = null;
try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* nicht installiert */ }
const skip = JSDOM ? false : 'jsdom nicht installiert';

const T0 = 1_000_000;
const WORDS_A = ['Augsburg', 'Argentinien', 'Aare', 'Anna', 'Affe', 'Arzt'];
const BLANK = ['', '', '', '', '', ''];

async function setup(t, o = {}, names = ['<b>Anna</b>', 'Ben', 'Cleo']) {
  const dom = new JSDOM('<!doctype html><body><div id="r"></div></body>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node });
  const { default: slf } = await import('../app/src/main/assets/www/js/games/slf/index.js');
  const clock = { t: T0 };
  const cfg = slf.sanitize({ players: names.length, rounds: 2, validation: 'vote', voteTime: 30, ...o });
  const seats = names.map((name, i) => ({ id: 'p' + (i + 1), name, bot: false }));
  const e = slf.createEngine(cfg, seats, () => 0, () => clock.t);
  const root = document.getElementById('r');
  const acts = [];
  const s = { onAct: null };
  const ui = slf.mount(root, { act: (a) => { acts.push(a); if (s.onAct) s.onAct(a); } });
  t.after(() => ui.destroy());
  const adv = (ms) => { clock.t += ms; e.tick(clock.t); };
  const ev = (type, init) => new dom.window.Event(type, init);
  const type = (input, text) => { input.value = text; input.dispatchEvent(ev('input')); };
  return Object.assign(s, { dom, slf, e, root, acts, ui, adv, clock, cfg, ev, type, inputs: () => [...root.querySelectorAll('.sl-input')] });
}

/** Bis zur Prüfphase spielen (vote), p1 ruft Stopp. */
function toReview(s, answers = { p1: WORDS_A, p2: ['Aachen', 'Aaaa', 'Alster', 'Anna', 'Ameise', 'Arzt'], p3: BLANK }) {
  s.adv(3000);
  for (const [id, a] of Object.entries(answers)) s.e.act(id, { t: 'draft', answers: a });
  assert.ok(s.e.act('p1', { t: 'stop' }).ok);
  s.adv(5000);
  for (const [id, a] of Object.entries(answers)) s.e.act(id, { t: 'submit', answers: a });
  assert.equal(s.e.phase, 'review');
}

test('Ansicht: Felder, Namen nur als Text, Stopp erst bei vollen Feldern', { skip }, async (t) => {
  const s = await setup(t);
  s.ui.update(s.e.view('p1'));
  const { root } = s;
  assert.equal(root.querySelector('.sl-letter').textContent, 'A');
  assert.equal(root.querySelector('.sl-letter').getAttribute('aria-label'), 'Buchstabe A');
  assert.equal(s.inputs().length, 6);
  assert.deepEqual([...root.querySelectorAll('.sl-label')].map((l) => l.textContent), ['Stadt', 'Land', 'Fluss', 'Name', 'Tier', 'Beruf']);
  for (const l of root.querySelectorAll('.sl-label')) assert.equal(document.getElementById(l.getAttribute('for')).tagName, 'INPUT', 'Label gehört zum Feld');
  assert.equal(root.querySelector('.chip-name').textContent, '<b>Anna</b> (du)');
  assert.equal(root.querySelector('.chip-name').getAttribute('title'), '<b>Anna</b>');
  assert.equal(root.querySelector('b'), null, 'Name nur als Text, nie als Markup');
  assert.equal(root.querySelector('.sl-cn').children.length, 0);
  assert.match(root.querySelector('.ttt-status').textContent, /Gleich geht/);
  assert.ok(s.inputs().every((i) => i.disabled), 'in der Buchstabenphase noch gesperrt');

  s.adv(3000);
  s.ui.update(s.e.view('p1'));
  assert.ok(s.inputs().every((i) => !i.disabled));
  const stop = root.querySelector('.sl-stop');
  assert.equal(stop.disabled, true);
  assert.match(root.querySelector('.sl-hint').textContent, /alle Felder/);
  s.inputs().forEach((i, k) => { if (k < 5) s.type(i, WORDS_A[k]); });
  assert.equal(stop.disabled, true, 'ein Feld fehlt noch');
  s.type(s.inputs()[5], '   ');
  assert.equal(stop.disabled, true, 'Leerzeichen zählen nicht');
  s.type(s.inputs()[5], 'Arzt');
  assert.equal(stop.disabled, false);
  stop.dispatchEvent(s.ev('click'));
  assert.deepEqual(s.acts, [{ t: 'stop', answers: WORDS_A }]);
});

test('Ansicht: Stopp „jederzeit“ ist sofort möglich', { skip }, async (t) => {
  const s = await setup(t, { stopRule: 'any' });
  s.adv(3000);
  s.ui.update(s.e.view('p1'));
  const stop = s.root.querySelector('.sl-stop');
  assert.equal(stop.disabled, false);
  stop.dispatchEvent(s.ev('click'));
  assert.deepEqual(s.acts, [{ t: 'stop', answers: BLANK }]);
});

test('Ansicht: Enter springt zum nächsten Feld, Eingaben und Fokus bleiben bei neuen Sichten erhalten', { skip }, async (t) => {
  const s = await setup(t);
  s.ui.update(s.e.view('p1'));
  s.adv(3000);
  s.ui.update(s.e.view('p1'));
  const [a, b] = s.inputs();
  assert.equal(document.activeElement, a, 'erstes Feld bekommt den Fokus, wenn es losgeht');
  s.type(a, 'Augs');
  const enter = new s.dom.window.KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true });
  a.dispatchEvent(enter);
  assert.equal(enter.defaultPrevented, true);
  assert.equal(document.activeElement, b);
  s.type(b, 'Arg');
  for (let i = 0; i < 4; i++) s.ui.update(s.e.view('p1')); // z. B. Entwürfe der anderen, Bots …
  assert.equal(s.inputs()[0], a, 'dasselbe Element');
  assert.equal(a.value, 'Augs');
  assert.equal(b.value, 'Arg');
  assert.equal(document.activeElement, b, 'Fokus bleibt');
});

test('Ansicht: Entwurf wird alle 2 Sekunden und nur bei Änderung gesichert, nach destroy nicht mehr', { skip }, async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const s = await setup(t);
  s.adv(3000);
  s.ui.update(s.e.view('p1'));
  t.mock.timers.tick(2000);
  assert.equal(s.acts.length, 0, 'nichts geändert, nichts gesendet');
  s.type(s.inputs()[0], 'Augsburg');
  t.mock.timers.tick(2000);
  assert.deepEqual(s.acts, [{ t: 'draft', answers: ['Augsburg', '', '', '', '', ''] }]);
  t.mock.timers.tick(4000);
  assert.equal(s.acts.length, 1, 'unverändert wird nicht erneut gesendet');
  s.type(s.inputs()[1], 'Argentinien');
  s.ui.destroy();
  t.mock.timers.tick(6000);
  assert.equal(s.acts.length, 1, 'nach destroy läuft nichts mehr');
});

test('Ansicht: nach Stopp sperrt die Ansicht die Felder und schickt den Endstand genau einmal', { skip }, async (t) => {
  const s = await setup(t, { grace: 5 });
  s.adv(3000);
  s.ui.update(s.e.view('p1'));
  s.inputs().forEach((i, k) => s.type(i, WORDS_A[k]));
  s.e.act('p2', { t: 'stop', answers: WORDS_A });
  s.ui.update(s.e.view('p1'));
  assert.equal(s.root.querySelector('.sl-banner').hidden, false);
  assert.equal(s.root.querySelector('.sl-banner > span').textContent, 'Stopp von Ben!');
  assert.match(s.root.querySelector('.sl-bannersecs').textContent, /Noch [1-5] s/, 'Restzeit im Banner');
  assert.equal(s.root.querySelector('.sl-bannersecs').getAttribute('aria-hidden'), 'true');
  assert.ok(s.inputs().every((i) => !i.disabled), 'während der Nachspielzeit darf man weiterschreiben');
  assert.equal(s.root.querySelector('.sl-stop').disabled, true);
  assert.equal(s.acts.length, 0, 'solange die Nachspielzeit läuft, wird nichts abgegeben');
  // Nachspielzeit abgelaufen (aus Sicht der Ansicht)
  const v = s.e.view('p1');
  s.ui.update({ ...v, timer: { left: 0, total: 5000 } });
  assert.deepEqual(s.acts, [{ t: 'submit', answers: WORDS_A }]);
  assert.ok(s.inputs().every((i) => i.disabled));
  s.ui.update({ ...v, timer: { left: 0, total: 5000 } });
  assert.equal(s.acts.length, 1, 'nur einmal');
});

test('Ansicht: ctx.act darf die Ansicht sofort neu zeichnen lassen (Host-Sicht), ohne dass etwas durcheinandergerät', { skip }, async (t) => {
  const s = await setup(t, { grace: 0, validation: 'vote' });
  s.onAct = (a) => { s.e.act('p1', a); s.ui.update(s.e.view('p1')); }; // wie die HostSession: Antwort kommt sofort zurück
  s.adv(3000);
  s.ui.update(s.e.view('p1'));
  s.inputs().forEach((i, k) => s.type(i, WORDS_A[k]));
  s.e.act('p2', { t: 'stop', answers: WORDS_A });
  s.e.act('p2', { t: 'submit', answers: WORDS_A });
  s.e.act('p3', { t: 'submit', answers: BLANK });
  s.ui.update(s.e.view('p1')); // Stopp gesehen → Endstand gesendet → Engine wechselt zur Prüfphase → zweite Sicht im selben Aufruf
  assert.equal(s.e.phase, 'review');
  assert.equal(s.root.querySelector('.sl-review').hidden, false);
  assert.equal(s.root.querySelector('.sl-write').hidden, true);
  assert.equal(s.root.querySelectorAll('.sl-cat').length, 6);
  assert.deepEqual(s.acts.map((a) => a.t), ['submit']);
});

test('Ansicht: ohne Nachspielzeit wird der Endstand sofort geschickt', { skip }, async (t) => {
  const s = await setup(t, { grace: 0 });
  s.adv(3000);
  s.ui.update(s.e.view('p1'));
  s.type(s.inputs()[0], 'Augsburg');
  s.e.act('p2', { t: 'stop', answers: WORDS_A });
  s.ui.update(s.e.view('p1'));
  assert.deepEqual(s.acts, [{ t: 'submit', answers: ['Augsburg', '', '', '', '', ''] }]);
  assert.equal(s.root.querySelector('.ttt-timer').hidden, true);
});

test('Ansicht: Prüfphase zeigt alle Antworten, Zweifel lassen sich setzen und zurücknehmen', { skip }, async (t) => {
  const s = await setup(t);
  toReview(s);
  s.ui.update(s.e.view('p1'));
  const { root } = s;
  assert.equal(root.querySelector('.sl-write').hidden, true);
  assert.equal(root.querySelector('.sl-review').hidden, false);
  assert.equal(root.querySelectorAll('.sl-cat').length, 6);
  assert.equal(root.querySelectorAll('.sl-row').length, 18);
  assert.match(root.querySelector('.ttt-status').textContent, /Prüfen/);
  const rows = [...root.querySelectorAll('.sl-cat')[0].querySelectorAll('.sl-row')];
  assert.equal(rows[0].querySelector('.sl-word').textContent, 'Augsburg');
  assert.match(rows[0].querySelector('.sl-status').textContent, /gültig \(Wörterbuch\)/);
  assert.equal(rows[0].querySelector('.sl-doubt').hidden, true, 'eigene Antwort');
  assert.equal(rows[1].querySelector('.sl-doubt').hidden, true, 'Aachen steht im Wörterbuch');
  assert.equal(rows[2].querySelector('.sl-word').textContent, '–');
  // „Aaaa“ (Ben, Land) steht nicht im Wörterbuch und lässt sich anzweifeln
  const ben = [...root.querySelectorAll('.sl-cat')[1].querySelectorAll('.sl-row')];
  assert.equal(ben[1].querySelector('.sl-word').textContent, 'Aaaa');
  assert.equal(ben[1].querySelector('.sl-doubt').hidden, false);
  assert.equal(ben[1].querySelector('.sl-votes').textContent, 'Zweifel 0/2');
});

test('Ansicht: Zweifel anklicken, Zurücknehmen, Fertig', { skip }, async (t) => {
  const s = await setup(t);
  toReview(s, { p1: WORDS_A, p2: ['Aachen', 'Aaaa', 'Alster', 'Anna', 'Ameise', 'Arzt'], p3: BLANK });
  s.ui.update(s.e.view('p1'));
  const doubts = [...s.root.querySelectorAll('.sl-doubt')].filter((b) => !b.hidden);
  assert.equal(doubts.length, 1, 'nur „Aaaa“ im Feld Land ist anzweifelbar');
  const btn = doubts[0];
  assert.equal(btn.textContent, 'Anzweifeln');
  assert.equal(btn.getAttribute('aria-pressed'), 'false');
  assert.match(btn.getAttribute('aria-label'), /Aaaa/);
  btn.dispatchEvent(s.ev('click'));
  assert.deepEqual(s.acts, [{ t: 'flag', cat: 1, who: 'p2', on: true }]);
  // der Host antwortet mit der neuen Sicht
  s.e.act('p1', s.acts[0]);
  s.ui.update(s.e.view('p1'));
  assert.equal(btn.textContent, 'Zweifel zurücknehmen', 'dasselbe Element wird aktualisiert');
  assert.equal(btn.getAttribute('aria-pressed'), 'true');
  assert.equal(btn.closest('.sl-row').querySelector('.sl-votes').textContent, 'Zweifel 1/2');
  btn.dispatchEvent(s.ev('click'));
  assert.deepEqual(s.acts[1], { t: 'flag', cat: 1, who: 'p2', on: false });
  // Fertig
  const done = s.root.querySelector('.sl-review > .btn');
  assert.equal(done.textContent, 'Fertig');
  assert.equal(done.hidden, false);
  done.dispatchEvent(s.ev('click'));
  assert.deepEqual(s.acts[2], { t: 'done' });
  s.e.act('p1', { t: 'done' });
  s.ui.update(s.e.view('p1'));
  assert.equal(done.disabled, true);
  assert.match(s.root.querySelector('.sl-info').textContent, /Noch offen: Ben, Cleo/);
});

test('Ansicht: Zuschauer sehen alles, haben aber weder Felder noch Knöpfe', { skip }, async (t) => {
  const s = await setup(t);
  s.ui.update(s.e.view('zuschauer'));
  assert.equal(s.root.querySelector('.sl-write').hidden, true);
  s.adv(3000);
  s.ui.update(s.e.view('zuschauer'));
  assert.match(s.root.querySelector('.ttt-status').textContent, /schaust zu/);
  toReview(s);
  s.ui.update(s.e.view('zuschauer'));
  assert.equal(s.root.querySelector('.sl-review').hidden, false);
  assert.ok([...s.root.querySelectorAll('.sl-doubt')].every((b) => b.hidden));
  assert.equal(s.root.querySelector('.sl-review > .btn').hidden, true);
  assert.match(s.root.querySelector('.ttt-status').textContent, /geprüft/);
  assert.equal(s.acts.length, 0);
});

test('Ansicht: Punktetabelle, Weiter-Knopf und Endstand', { skip }, async (t) => {
  const s = await setup(t, { rounds: 1, stopBonus: 10 });
  toReview(s, { p1: WORDS_A, p2: ['Aachen', 'Argentinien', 'Alster', 'Anja', 'Ameise', 'Anwalt'], p3: BLANK });
  for (const id of ['p1', 'p2', 'p3']) s.e.act(id, { t: 'done' });
  assert.equal(s.e.phase, 'scores');
  s.ui.update(s.e.view('p1'));
  const { root } = s;
  const wrap = root.querySelector('.sl-scores .sl-tablewrap');
  assert.equal(wrap.getAttribute('tabindex'), '0', 'per Tastatur scrollbar');
  assert.equal(wrap.getAttribute('role'), 'region');
  const heads = [...wrap.querySelectorAll('thead th')].map((x) => x.textContent);
  assert.deepEqual(heads, ['Spieler', 'Stadt', 'Land', 'Fluss', 'Name', 'Tier', 'Beruf', 'Bonus', 'Runde', 'Gesamt']);
  const rows = [...wrap.querySelectorAll('tbody tr')];
  assert.equal(rows.length, 3);
  assert.equal(rows[0].querySelector('th').textContent, '<b>Anna</b> (du)');
  assert.equal(rows[0].querySelector('th').children.length, 0);
  const cells = (r) => [...r.querySelectorAll('td')].map((x) => x.textContent);
  assert.deepEqual(cells(rows[0]), ['10', '5', '10', '10', '10', '10', '10', '65', '65'], 'Land doppelt (5); Bonus 10 für Stopp mit lauter gültigen Antworten');
  assert.deepEqual(cells(rows[2]), ['0', '0', '0', '0', '0', '0', '0', '0', '0']);
  const next = root.querySelector('.sl-scores > .btn');
  assert.equal(next.textContent, 'Endstand zeigen', 'letzte Runde');
  next.dispatchEvent(s.ev('click'));
  assert.deepEqual(s.acts.at(-1), { t: 'next' });
  assert.equal(root.querySelectorAll('.sl-cat .sl-pts')[0].textContent, '+10');

  for (const id of ['p1', 'p2', 'p3']) s.e.act(id, { t: 'next' });
  assert.equal(s.e.phase, 'over');
  s.ui.update(s.e.view('p1'));
  assert.equal(root.querySelector('.sl-scores').hidden, true);
  assert.equal(root.querySelector('.sl-over').hidden, false);
  const rank = [...root.querySelectorAll('.sl-rankrow')];
  assert.equal(rank.length, 3);
  assert.match(rank[0].textContent, /Anna.*\(du\) ★/);
  assert.ok(rank[0].classList.contains('win'));
  assert.ok(!rank[1].classList.contains('win'));
  assert.equal(root.querySelectorAll('.sl-over tbody tr').length, 2, 'eine Runde plus Gesamtzeile');
});

test('Ansicht: neue Runde leert die Felder, Wiederverbinden stellt den Entwurf wieder her', { skip }, async (t) => {
  const s = await setup(t, { rounds: 2 });
  s.adv(3000);
  s.e.act('p1', { t: 'draft', answers: ['Augsburg', '', 'Aare', '', '', ''] });
  s.ui.update(s.e.view('p1'));
  assert.equal(s.inputs()[0].value, 'Augsburg', 'wiederhergestellt aus der Sicht des Hosts');
  assert.equal(s.inputs()[2].value, 'Aare');
  s.type(s.inputs()[1], 'Argentinien');
  s.ui.update(s.e.view('p1'));
  assert.equal(s.inputs()[1].value, 'Argentinien', 'eigene Eingaben werden nicht überschrieben');
  // Runde vorbei → nächste Runde
  s.adv(s.cfg.roundTime * 1000);
  s.adv(5000 + 3000);
  assert.equal(s.e.phase, 'review');
  s.adv(30000);
  s.adv(15000);
  assert.equal(s.e.phase, 'letter');
  s.ui.update(s.e.view('p1'));
  assert.ok(s.inputs().every((i) => i.value === ''), 'neue Runde, leere Felder');
  assert.equal(s.root.querySelector('.sl-letter').textContent, 'B');
  assert.equal(s.root.querySelector('.sl-round').textContent, 'Runde 2 von 2');
});

test('Ansicht: lange Namen und Antworten, 10 Spieler und 12 Kategorien bleiben bedienbar', { skip }, async (t) => {
  const names = Array.from({ length: 10 }, (_, i) => 'Spieler ' + i + ' ' + 'W'.repeat(14));
  const cats = Array.from({ length: 12 }, (_, i) => 'Kategorie Nr ' + i).join(', ');
  const s = await setup(t, { rounds: 1, catSet: 'custom', categories: cats, validation: 'vote' }, names);
  s.ui.update(s.e.view('p3'));
  assert.equal(s.inputs().length, 12);
  s.adv(3000);
  const long = Array.from({ length: 12 }, (_, i) => 'A' + 'x'.repeat(29 - String(i).length) + i);
  for (let i = 1; i <= 10; i++) s.e.act('p' + i, { t: 'draft', answers: long });
  s.e.act('p1', { t: 'stop' });
  s.adv(5000);
  for (let i = 1; i <= 10; i++) s.e.act('p' + i, { t: 'submit', answers: long });
  s.ui.update(s.e.view('p3'));
  assert.equal(s.root.querySelectorAll('.sl-row').length, 120);
  for (const id of Array.from({ length: 10 }, (_, i) => 'p' + (i + 1))) s.e.act(id, { t: 'done' });
  s.ui.update(s.e.view('p3'));
  const wrap = s.root.querySelector('.sl-scores .sl-tablewrap');
  assert.equal(wrap.querySelectorAll('tbody tr').length, 10);
  assert.equal(wrap.querySelectorAll('thead th').length, 1 + 12 + 2);
});

test('Stylesheet: Tabellen scrollen im eigenen Rahmen, keine festen Breiten über 360 px', { skip: false }, () => {
  const css = readFileSync(new URL('../app/src/main/assets/www/js/games/slf/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.sl-tablewrap\s*\{[^}]*overflow-x:\s*auto/);
  assert.match(css, /\.sl-tname[^{]*\{[^}]*position:\s*sticky/);
  for (const m of css.matchAll(/(?<![-\w])(?:width|min-width)\s*:\s*(\d+)px/g)) assert.ok(Number(m[1]) <= 360, m[0]);
  assert.ok(!/max-width\s*:\s*\d{4,}px/.test(css));
});
