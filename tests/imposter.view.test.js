// Ansicht-Test: zeichnet Imposter in jsdom und bedient die Knöpfe. Wird ohne das npm-Paket jsdom übersprungen.
import test from 'node:test';
import assert from 'node:assert/strict';

let JSDOM = null;
try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* nicht installiert */ }
const skip = JSDOM ? false : 'jsdom nicht installiert';

const seeded = (seed) => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

async function harness(t, over = {}, n = 5, seed = 7, names = null) {
  const dom = new JSDOM('<!doctype html><body><div id="r"></div></body>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node });
  const { default: imposter } = await import('../app/src/main/assets/www/js/games/imposter/index.js');
  const cfg = imposter.sanitize({
    players: n, category: 'custom', customWords: 'Flamingotänzer, Kirschkernspucker, Nebelhornsolo',
    discussTime: 30, imposterGuess: true, ...over,
  });
  const clock = { now: 0 };
  const seats = Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: names ? names[i] : 'Spieler ' + (i + 1), bot: false }));
  const e = imposter.createEngine(cfg, seats, seeded(seed), () => clock.now);
  const root = document.getElementById('r');
  const acts = [];
  const ui = imposter.mount(root, { act: (a) => acts.push(a) });
  t.after(() => ui.destroy());
  const show = (id) => ui.update(e.view(id));
  const click = (el) => el.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
  const imp = e.seats.find((_, i) => e.roles[i] === 'imposter').id;
  const crew = e.seats.filter((_, i) => e.roles[i] === 'crew').map((s) => s.id);
  const ackAll = () => { for (const s of e.seats) e.act(s.id, { t: 'ack' }); };
  const hintAll = () => { const c = e.cycle; while (e.phase === 'hints' && e.cycle === c) e.act(e.awaiting()[0], e.cfg.hintMode === 'spoken' ? { t: 'hint' } : { t: 'hint', text: 'Alpha' }); };
  const text = (sel) => root.querySelector(sel)?.textContent ?? null;
  return { dom, imposter, e, clock, root, acts, ui, show, click, imp, crew, ackAll, hintAll, text, word: e.secret.word };
}

test('Imposter-Ansicht: Karte bleibt verdeckt, bis man sie aufdeckt', { skip }, async (t) => {
  const h = await harness(t);
  const c = h.crew[0];
  h.show(c);
  assert.ok(h.root.querySelector('.im-secret'));
  assert.equal(h.root.querySelector('.im-secret').hidden, false);
  assert.ok(!h.root.textContent.includes(h.word), 'das Wort steht noch nicht im Dokument');
  const toggle = h.root.querySelector('.im-card-toggle');
  assert.equal(toggle.textContent, 'Karte ansehen');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  h.click(toggle);
  assert.equal(h.text('.im-word'), h.word);
  assert.match(h.text('.im-role'), /Crew/);
  assert.match(h.text('.im-cat'), /Eigene Wörter/);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  h.click(toggle);
  assert.ok(!h.root.textContent.includes(h.word), 'wieder verdeckt');

  // Imposter: kein Wort, aber seine Rolle
  h.show(h.imp);
  h.click(h.root.querySelector('.im-card-toggle'));
  assert.ok(!h.root.textContent.includes(h.word));
  assert.match(h.text('.im-role'), /Imposter/);
  assert.match(h.text('.im-cat'), /Eigene Wörter/);

  // Zuschauer: keine Karte
  h.show('zuschauer');
  assert.equal(h.root.querySelector('.im-secret').hidden, true);
  assert.ok(!h.root.textContent.includes(h.word));
});

test('Imposter-Ansicht: Rolle bestätigen schickt ack, danach wartet man', { skip }, async (t) => {
  const h = await harness(t);
  h.show('p1');
  assert.match(h.text('.ttt-status'), /Karte an/);
  const ack = h.root.querySelector('.im-ack');
  assert.equal(ack.closest('.im-action').hidden, false);
  h.click(ack);
  assert.deepEqual(h.acts, [{ t: 'ack' }]);
  h.e.act('p1', { t: 'ack' });
  h.show('p1');
  assert.equal(h.root.querySelector('.im-ack').closest('.im-action').hidden, true);
  assert.match(h.text('.ttt-status'), /Warte auf die anderen \(noch 4\)/);
  assert.equal(h.root.querySelector('.im-board').hidden, true, 'noch keine Hinweise');
});

test('Imposter-Ansicht: Hinweis eintippen, nur wer dran ist, Namen und Hinweise als Text', { skip }, async (t) => {
  const names = ['<b>Anna</b>', 'Ben', 'Cleo', 'Dirk', 'Eva'];
  const h = await harness(t, {}, 5, 7, names);
  h.ackAll();
  const speaker = h.e.awaiting()[0];
  const other = h.e.seats.find((s) => s.id !== speaker).id;

  h.show(other);
  assert.equal(h.root.querySelector('.im-input').closest('.im-action').hidden, true);
  assert.match(h.text('.ttt-status'), /ist dran|überlegt/);
  assert.equal(h.root.querySelectorAll('.im-seat').length, 5);
  assert.equal(h.root.querySelectorAll('.im-hint.pending').length, 1);
  assert.equal(h.root.querySelector('.chip-name').textContent.includes('<b>'), true, 'Name als Text');
  assert.equal(h.root.querySelectorAll('b').length, 0, 'kein eingeschleustes HTML');

  h.show(speaker);
  const input = h.root.querySelector('.im-input');
  assert.equal(input.closest('.im-action').hidden, false);
  assert.match(h.text('.ttt-status'), /Du bist dran/);
  input.value = 'Wolke';
  h.click(h.root.querySelector('.im-send'));
  assert.deepEqual(h.acts.at(-1), { t: 'hint', text: 'Wolke' });
  input.value = 'Nebel';
  input.dispatchEvent(new h.dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.deepEqual(h.acts.at(-1), { t: 'hint', text: 'Nebel' });
  assert.equal(h.acts.length, 2);

  // Hinweise erscheinen als Text auf der Tafel
  h.e.act(speaker, { t: 'hint', text: '<img src=x onerror=alert(1)>' });
  assert.equal(h.e.act(speaker, { t: 'hint', text: 'Wolke' }).ok, true);
  h.show(other);
  const hints = [...h.root.querySelectorAll('.im-hint:not(.pending)')].map((x) => x.textContent);
  assert.deepEqual(hints, ['Wolke']);
  assert.equal(h.root.querySelectorAll('img').length, 0);
  h.show(h.e.awaiting()[0]);
  assert.equal(h.root.querySelector('.im-input').value, '', 'Eingabefeld ist leer, wenn man gerade nicht dran war');
});

test('Imposter-Ansicht: mündlicher Modus hat nur "Fertig"', { skip }, async (t) => {
  const h = await harness(t, { hintMode: 'spoken' }, 3);
  h.ackAll();
  const who = h.e.awaiting()[0];
  h.show(who);
  assert.equal(h.root.querySelector('.im-done').hidden, false);
  assert.equal(h.root.querySelector('.im-row').hidden, true, 'keine Eingabe');
  assert.match(h.text('.ttt-status'), /laut/);
  h.click(h.root.querySelector('.im-done'));
  assert.deepEqual(h.acts, [{ t: 'hint' }]);
  h.e.act(who, { t: 'hint' });
  h.show(who);
  assert.equal(h.root.querySelector('.im-hint:not(.pending)').textContent, '✓');
});

test('Imposter-Ansicht: Diskussion mit Weiter-Knopf', { skip }, async (t) => {
  const h = await harness(t, {}, 4);
  h.ackAll(); h.hintAll();
  assert.equal(h.e.phase, 'discuss');
  h.show('p1');
  assert.match(h.text('.ttt-status'), /Diskussion/);
  const ready = h.root.querySelector('.im-ready');
  assert.equal(ready.hidden, false);
  assert.equal(h.root.querySelector('.ttt-timer').hidden, false);
  h.click(ready);
  assert.deepEqual(h.acts, [{ t: 'ready' }]);
  h.e.act('p1', { t: 'ready' });
  h.show('p1');
  assert.equal(h.root.querySelector('.im-ready').hidden, true);
  assert.match(h.text('.im-action:not([hidden]) .im-info'), /1 von 4/);
  h.show('zuschauer');
  assert.equal(h.root.querySelector('.im-ready').hidden, true, 'Zuschauer können nicht weiter drücken');
});

test('Imposter-Ansicht: Abstimmen mit Auswahl, Enthaltung und einmal ändern', { skip }, async (t) => {
  const h = await harness(t, {}, 4);
  h.ackAll(); h.hintAll();
  for (const id of h.e.awaiting()) h.e.act(id, { t: 'ready' });
  assert.equal(h.e.phase, 'vote');
  h.show('p1');
  const cands = [...h.root.querySelectorAll('.im-cand')];
  assert.deepEqual(cands.map((b) => b.dataset.id), ['p2', 'p3', 'p4', 'skip'], 'man wählt nicht sich selbst');
  const confirm = h.root.querySelector('.im-vote-confirm');
  assert.equal(confirm.disabled, true, 'erst nach einer Auswahl');
  h.click(cands[1]);
  assert.equal(h.root.querySelector('.im-cand[data-id="p3"]').getAttribute('aria-pressed'), 'true');
  assert.equal(h.root.querySelector('.im-cand[data-id="p2"]').getAttribute('aria-pressed'), 'false');
  assert.equal(confirm.disabled, false);
  h.click(confirm);
  assert.deepEqual(h.acts.at(-1), { t: 'vote', target: 'p3' });

  h.e.act('p1', { t: 'vote', target: 'p3' });
  h.show('p1');
  assert.equal(h.root.querySelector('.im-cands').hidden, true);
  assert.match(h.text('.im-mine'), /Deine Stimme: Spieler 3/);
  assert.match(h.text('.ttt-status'), /abgegeben \(1 von 4\)/);
  const change = h.root.querySelector('.im-vote-change');
  assert.equal(change.hidden, false);
  h.click(change);
  assert.equal(h.root.querySelector('.im-cands').hidden, false);
  assert.equal(h.root.querySelector('.im-vote-confirm').textContent, 'Stimme ändern');
  assert.equal(h.root.querySelector('.im-vote-confirm').disabled, true, 'dieselbe Stimme ist keine Änderung');
  h.click(h.root.querySelector('.im-skip'));
  h.click(h.root.querySelector('.im-vote-confirm'));
  assert.deepEqual(h.acts.at(-1), { t: 'vote', target: 'skip' });
  h.e.act('p1', { t: 'vote', target: 'skip' });
  h.show('p1');
  assert.match(h.text('.im-mine'), /Enthaltung/);
  assert.equal(h.root.querySelector('.im-vote-change').hidden, true, 'nur einmal ändern');

  // Zuschauer stimmen nicht ab
  h.show('zuschauer');
  assert.equal(h.root.querySelector('.im-cands').hidden, true);
  assert.equal(h.root.querySelector('.im-vote-confirm').hidden, true);
  assert.match(h.text('.ttt-status'), /Die anderen stimmen ab/);
});

test('Imposter-Ansicht: Enthalten-Knopf nur, wenn es erlaubt ist; Stichwahl zeigt nur die Gleichstehenden', { skip }, async (t) => {
  const h = await harness(t, { allowSkip: false, tieRule: 'revote' }, 5);
  h.ackAll(); h.hintAll();
  for (const id of h.e.awaiting()) h.e.act(id, { t: 'ready' });
  h.show('p3');
  assert.equal(h.root.querySelector('.im-skip'), null);
  for (const [id, t2] of Object.entries({ p1: 'p2', p2: 'p1', p3: 'p1', p4: 'p2', p5: 'p3' })) h.e.act(id, { t: 'vote', target: t2 });
  assert.equal(h.e.phase, 'voteResult');
  assert.equal(h.e.lastResult.outcome, 'runoff');
  h.show('p3');
  assert.match(h.text('.ttt-status'), /Stichwahl/);
  h.clock.now += 20000; h.e.tick(h.clock.now);
  assert.equal(h.e.phase, 'vote');
  h.show('p3');
  assert.deepEqual([...h.root.querySelectorAll('.im-cand')].map((b) => b.dataset.id), ['p1', 'p2']);
  assert.match(h.text('.ttt-status'), /Stichwahl/);
});

test('Imposter-Ansicht: Ergebnis der Abstimmung und Weiter', { skip }, async (t) => {
  const h = await harness(t, { imposterGuess: false }, 4, 9);
  h.ackAll(); h.hintAll();
  for (const id of h.e.awaiting()) h.e.act(id, { t: 'ready' });
  const target = h.imp;
  for (const id of h.e.seats.map((s) => s.id)) h.e.act(id, { t: 'vote', target: id === target ? h.crew[0] : target });
  assert.equal(h.e.phase, 'voteResult');
  h.show(h.crew[0]);
  assert.equal(h.root.querySelector('.im-result').hidden, false);
  assert.match(h.text('.ttt-status'), /fliegt raus – ein Imposter!/);
  const rows = [...h.root.querySelectorAll('.im-row-item')];
  assert.match(rows[0].textContent, /3 Stimmen/);
  assert.equal(h.root.querySelectorAll('.chip.out').length, 1);
  assert.match(h.root.querySelector('.chip.out').textContent, /Imposter/, 'aufgedeckte Rolle am Chip');
  h.click(h.root.querySelector('.im-result-next'));
  assert.deepEqual(h.acts.at(-1), { t: 'ready' });
  h.show(h.imp); // der Rausgeflogene hat keinen Weiter-Knopf
  assert.equal(h.root.querySelector('.im-result-next').hidden, true);
  assert.match(h.text('.im-result .im-info'), /von 3 wollen weiter/);
});

test('Imposter-Ansicht: Ergebnis ohne aufgedeckte Rolle', { skip }, async (t) => {
  const h = await harness(t, { imposterGuess: false, revealRole: false }, 4, 9);
  h.ackAll(); h.hintAll();
  for (const id of h.e.awaiting()) h.e.act(id, { t: 'ready' });
  for (const id of h.e.seats.map((s) => s.id)) h.e.act(id, { t: 'vote', target: id === h.imp ? h.crew[0] : h.imp });
  h.show(h.crew[0]);
  assert.match(h.text('.ttt-status'), /fliegt raus$/);
  assert.equal(h.root.querySelector('.im-roletag'), null);
});

test('Imposter-Ansicht: Wort-Tipp nur für den entlarvten Imposter, danach die Auflösung', { skip }, async (t) => {
  const h = await harness(t, {}, 4, 9);
  h.ackAll(); h.hintAll();
  for (const id of h.e.awaiting()) h.e.act(id, { t: 'ready' });
  for (const id of h.e.seats.map((s) => s.id)) h.e.act(id, { t: 'vote', target: id === h.imp ? h.crew[0] : h.imp });
  h.clock.now += 13000; h.e.tick(h.clock.now);
  assert.equal(h.e.phase, 'guess');

  h.show(h.imp);
  const input = h.root.querySelector('.im-guess-input');
  assert.equal(input.closest('.im-action').hidden, false);
  assert.equal(input.parentElement.hidden, false);
  assert.match(h.text('.ttt-status'), /Du bist entlarvt/);
  assert.equal(h.root.querySelector('.im-card-toggle').hidden, false, 'Karte bleibt abrufbar');
  h.click(h.root.querySelector('.im-card-toggle'));
  assert.match(h.text('.im-role'), /Imposter/);
  assert.match(h.text('.im-cat'), /Eigene Wörter/, 'Kategorie hilft beim Raten');
  input.value = 'Banane';
  h.click(h.root.querySelector('.im-guess-send'));
  assert.deepEqual(h.acts.at(-1), { t: 'guess', text: 'Banane' });
  input.value = 'Nebel';
  input.dispatchEvent(new h.dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.deepEqual(h.acts.at(-1), { t: 'guess', text: 'Nebel' });

  h.show(h.crew[0]);
  assert.equal(h.root.querySelector('.im-guess-input').parentElement.hidden, true);
  assert.match(h.text('.ttt-status'), /versucht, das Wort zu erraten/);
  assert.ok(!h.root.textContent.includes(h.word) || h.root.querySelector('.im-word') !== null, 'Wort nur auf der eigenen Karte');

  h.e.act(h.imp, { t: 'guess', text: 'Falsch' });
  assert.equal(h.e.phase, 'over');
  h.show('zuschauer');
  assert.match(h.text('.ttt-status'), /Die Crew gewinnt/);
  assert.equal(h.root.querySelector('.im-over').hidden, false);
  assert.match(h.text('.im-over-word'), new RegExp('Das Wort war ' + h.word));
  const items = [...h.root.querySelectorAll('.im-role-item')];
  assert.equal(items.length, 4);
  assert.equal(items.filter((x) => x.classList.contains('imposter')).length, 1);
  assert.match(items.find((x) => x.classList.contains('imposter')).textContent, /Tipp: Falsch ✗/);
  assert.equal(h.root.querySelector('.im-secret').hidden, true, 'keine Karte mehr');
  assert.equal(h.root.querySelector('.ttt-timer').hidden, true);
});

test('Imposter-Ansicht: Imposter-Sieg wird benannt', { skip }, async (t) => {
  const h = await harness(t, { imposters: 2 }, 5, 4);
  h.ackAll();
  h.e.finish('imposters', 'Test');
  h.show('p1');
  assert.match(h.text('.ttt-status'), /Die Imposter gewinnen/);
  const one = await harness(t, {}, 5, 4);
  one.e.finish('imposters', 'Test');
  one.show('p1');
  assert.match(one.text('.ttt-status'), /Der Imposter gewinnt/);
});

test('Imposter-Ansicht: Karte wird beim Phasenwechsel wieder zugedeckt', { skip }, async (t) => {
  const h = await harness(t);
  h.show(h.crew[0]);
  h.click(h.root.querySelector('.im-card-toggle'));
  assert.equal(h.text('.im-word'), h.word);
  h.ackAll();
  h.show(h.crew[0]);
  assert.equal(h.root.querySelector('.im-word'), null, 'neue Phase, Karte wieder verdeckt');
  assert.ok(!h.root.textContent.includes(h.word));
});

test('Imposter-Ansicht: ausgeschiedene Crew sieht das Wort nicht mehr', { skip }, async (t) => {
  const h = await harness(t, { imposterGuess: false, cycles: 5 }, 5, 3);
  h.ackAll(); h.hintAll();
  for (const id of h.e.awaiting()) h.e.act(id, { t: 'ready' });
  const gone = h.crew[0];
  for (const id of h.e.seats.map((s) => s.id)) h.e.act(id, { t: 'vote', target: id === gone ? h.crew[1] : gone });
  h.show(gone);
  assert.equal(h.root.querySelector('.im-card-toggle').hidden, true);
  assert.match(h.text('.im-secret-cover'), /Du bist raus/);
  assert.ok(!h.root.textContent.includes(h.word));
  assert.equal(h.root.querySelector('.im-result-next').hidden, true);
});

test('Imposter-Ansicht: Mit-Imposter werden genannt', { skip }, async (t) => {
  const h = await harness(t, { imposters: 2, imposterKnowEachOther: true }, 7, 30);
  const imps = h.e.seats.filter((_, i) => h.e.roles[i] === 'imposter').map((s) => s.id);
  h.show(imps[0]);
  h.click(h.root.querySelector('.im-card-toggle'));
  assert.match(h.root.textContent, new RegExp('Dein Team: ' + h.e.seats.find((s) => s.id === imps[1]).name));
});

test('Imposter-Ansicht: ganze Partie durchspielen, jede Sicht jeder Phase wird fehlerfrei gezeichnet', { skip }, async (t) => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const h = await harness(t, { tieRule: seed % 2 ? 'revote' : 'all', hintRounds: 2, hintMode: seed % 3 ? 'typed' : 'spoken', imposters: 1 + (seed % 2) }, 6, seed * 13);
    const { chooseAction } = await import('../app/src/main/assets/www/js/games/imposter/bot.js');
    h.e.seats.forEach((s) => { s.bot = true; s.diff = 'mittel'; });
    let guard = 0;
    const draw = () => { for (const s of [...h.e.seats.map((x) => x.id), 'zuschauer']) { h.show(s); assert.ok(h.root.querySelector('.ttt-status').textContent.length > 0); } };
    draw();
    while (!h.e.result() && guard++ < 1500) {
      const aw = h.e.awaiting();
      if (!aw.length) { h.clock.now += 60000; h.e.tick(h.clock.now); draw(); continue; }
      for (const id of aw) {
        if (h.e.result() || !h.e.awaiting().includes(id)) continue;
        assert.ok(h.e.act(id, chooseAction(h.e, id, 'mittel', {})).ok);
        draw();
      }
    }
    assert.ok(h.e.result(), 'Partie ' + seed + ' endet');
    assert.equal(h.root.querySelector('.im-over').hidden, false);
    // das Wort steht erst am Ende im Dokument (ausgenommen die eigene aufgedeckte Karte)
    h.show('zuschauer');
    assert.ok(h.root.textContent.includes(h.word));
  }
});

test('Imposter-Ansicht: destroy räumt auf', { skip }, async (t) => {
  const h = await harness(t);
  h.show('p1');
  h.ui.destroy();
  assert.equal(h.root.children.length, 0);
  h.ui.destroy();
});

test('Einstellungsformular: wird aus dem Schema gebaut, Felder reagieren aufeinander', { skip }, async () => {
  const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node });
  const { default: imposter } = await import('../app/src/main/assets/www/js/games/imposter/index.js');
  const { buildForm, describeConfig } = await import('../app/src/main/assets/www/js/ui.js');

  let cfg = imposter.defaults();
  let form;
  form = buildForm(imposter.schema, {
    onChange: (key, value) => { cfg = imposter.sanitize({ ...cfg, [key]: value }); form.update(cfg); },
  });
  document.body.append(form.el);
  form.update(cfg);
  const row = (key) => [...form.el.querySelectorAll('.field')].find((r) => r.querySelector('[id^="f_' + key + '_"]'));
  const control = (key) => row(key).querySelector('[id^="f_' + key + '_"]');
  const change = (el) => el.dispatchEvent(new dom.window.Event('change', { bubbles: true }));

  assert.deepEqual([...form.el.querySelectorAll('.group-title')].map((x) => x.textContent), ['Spieler', 'Wörter', 'Rollen', 'Ablauf'], 'jede Gruppe nur einmal');
  assert.equal(form.el.querySelectorAll('.field').length, imposter.schema.length);
  assert.equal(row('imposterKnowEachOther').hidden, true, 'bei einem Imposter nicht sinnvoll');
  assert.equal(row('wordLevel').hidden, false);
  assert.equal(control('hintTime').parentElement.querySelector('output').textContent, '30 s');

  // Spielerzahl bestimmt, wie viele Imposter wählbar sind
  control('players').value = '7'; change(control('players'));
  assert.equal(cfg.players, 7);
  assert.equal(control('imposters').max, '3');
  control('players').value = '3'; change(control('players'));
  assert.equal(control('imposters').max, '1');
  assert.equal(cfg.imposters, 1);
  control('players').value = '7'; change(control('players'));
  control('imposters').value = '2'; change(control('imposters'));
  assert.equal(row('imposterKnowEachOther').hidden, false);

  // Eigene Wörter: erst Wörter eintragen, dann die Kategorie wählen
  control('category').value = 'custom'; change(control('category'));
  assert.equal(cfg.category, 'all', 'ohne Wörter bleibt die Auswahl nicht stehen');
  assert.equal(control('category').value, 'all');
  control('customWords').value = 'Pizza, Burg, Segel'; change(control('customWords'));
  control('category').value = 'custom'; change(control('category'));
  assert.equal(cfg.category, 'custom');
  assert.equal(row('wordLevel').hidden, true, 'Schwierigkeit gilt nur für die eingebauten Wörter');
  control('customWords').value = 'Pizza'; change(control('customWords'));
  assert.equal(cfg.category, 'all', 'zu wenige Wörter: zurück zu allen Kategorien');

  // Anzeige für Mitspieler
  const lines = describeConfig(imposter.schema, cfg);
  assert.ok(lines.some(([k, v]) => k === 'Kategorie' && v === 'Alle gemischt'));
  assert.ok(lines.some(([k, v]) => k === 'Diskussionszeit' && v === '60 s'));
  assert.ok(lines.some(([k]) => k === 'Schwierigkeit der Wörter'));

  // Nur-Lesen-Ansicht für Mitspieler: nichts ist bedienbar
  const ro = buildForm(imposter.schema, { readonly: true });
  ro.update(cfg);
  assert.ok([...ro.el.querySelectorAll('input, select')].every((c) => c.disabled));
});
