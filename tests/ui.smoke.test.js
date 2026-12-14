// UI-Rauchtest: lädt die echte Web-App in jsdom, klickt sich durch Lobby und Spiel (gegen den echten Server).
// Läuft nur lokal (benötigt GAMEHUB_JVM_CP und das npm-Paket jsdom), sonst wird übersprungen.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const CP = process.env.GAMEHUB_JVM_CP;
let JSDOM = null;
try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* nicht installiert */ }
const skip = !CP ? 'GAMEHUB_JVM_CP nicht gesetzt' : !JSDOM ? 'jsdom nicht installiert' : false;
const root = new URL('..', import.meta.url).pathname;
const PORT = 19000 + Math.floor(Math.random() * 900);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, ms = 8000, what = 'Bedingung') {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(20); }
  throw new Error('Timeout: ' + what);
}

test('UI: Lobby erstellen, Mitspieler, Einstellungen, komplette Partie, Revanche', { skip, timeout: 90000 }, async () => {
  const proc = spawn('java', ['-cp', CP, 'HarnessKt', String(PORT), 'app/src/main/assets'], { cwd: root });
  await new Promise((res, rej) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('READY')) res(); });
    proc.on('exit', (c) => rej(new Error('Server beendet ' + c)));
    setTimeout(() => rej(new Error('Start-Timeout')), 20000);
  });

  const errors = [];
  const origError = console.error;
  console.error = (...a) => { errors.push(a.map(String).join(' ')); };

  const html = readFileSync(root + 'app/src/main/assets/www/index.html', 'utf8');
  const dom = new JSDOM(html, { url: `http://127.0.0.1:${PORT}/`, pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  Object.assign(globalThis, {
    window: w, document: w.document, location: w.location, Node: w.Node,
    sessionStorage: w.sessionStorage, localStorage: w.localStorage, confirm: () => true,
  });
  w.addEventListener('error', (e) => errors.push('window error: ' + e.message));

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const btn = (text) => $$('button').find((b) => b.textContent.trim() === text);
  const field = (label) => {
    const l = $$('label.field-label').find((x) => x.textContent === label);
    return l && document.getElementById(l.getAttribute('for'));
  };
  const setRange = (label, v) => { const el = field(label); el.value = v; el.dispatchEvent(new w.Event('input')); el.dispatchEvent(new w.Event('change')); };
  const setSelect = (label, v) => { const el = field(label); el.value = v; el.dispatchEvent(new w.Event('change')); };

  let failure = null;
  try {
    const { Net } = await import('../app/src/main/assets/www/js/net.js');
    const { ClientSession } = await import('../app/src/main/assets/www/js/session.js');
    await import('../app/src/main/assets/www/js/main.js');

    // Startseite
    await waitFor(() => $('.home') && $('.connbar').hidden, 8000, 'Startseite verbunden');
    assert.match($('h1').textContent, /Game Hub/);
    const name = $('input[type=text]');
    name.value = 'Anna'; name.dispatchEvent(new w.Event('input'));
    btn('Lobby erstellen').click();

    // Lobby
    await waitFor(() => $$('.code .tile').length === 4, 8000, 'Lobby angezeigt');
    const code = $$('.code .tile').map((t) => t.textContent).join('');
    assert.match(code, /^[A-Z]{4}$/);
    assert.equal($$('.member').length, 1);
    assert.ok($$('.gamecard').some((g) => g.textContent.includes('Tic Tac Toe') && g.classList.contains('selected')));
    assert.ok($$('.gamecard.soon').length >= 6, 'kommende Spiele sichtbar');
    assert.equal(btn('Spiel starten').disabled, false, 'Start mit 1 Mensch + Auto-Bot möglich');

    // Zweiter Spieler (ohne DOM) tritt bei und erscheint in der Liste
    const guestNet = new Net(() => `ws://127.0.0.1:${PORT}/ws`);
    const guest = new ClientSession(guestNet, 'Ben');
    let kicked = false;
    guest.on('kicked', () => { kicked = true; });
    guest.join(code);
    await waitFor(() => $$('.member').length === 2, 5000, 'Mitspieler in der Liste');
    assert.ok($$('.member strong').some((s) => s.textContent === 'Ben'));
    await waitFor(() => guest.lobby, 3000, 'Mitspieler sieht Lobby');
    assert.equal(guest.lobby.hostId, guest.hostId);

    // Zuschauer-Schalter, dann Entfernen
    btn('Zuschauer').click();
    await waitFor(() => $$('.tag').some((t) => t.textContent === 'Zuschauer'), 3000, 'Zuschauer-Tag');
    await waitFor(() => guest.lobby.members.find((m) => m.id === guest.me).spec, 3000, 'Zuschauer beim Gast');
    btn('Entfernen').click();
    await waitFor(() => $$('.member').length === 1 && kicked, 3000, 'Gast entfernt');
    guestNet.close();

    // Einstellungen ändern: 4x4, Emoji, Bot sofort
    setRange('Spielfeld', 4);
    setSelect('Symbole', 'emoji');
    setRange('Bedenkzeit der Bots', 0);
    await waitFor(() => field('Spielfeld').value === '4' && field('Reihe zum Gewinnen').max === '4', 3000, 'Config angewendet');

    // Spiel
    btn('Spiel starten').click();
    await waitFor(() => $$('.ttt-cell').length === 16, 5000, 'Spielfeld 4x4');
    assert.equal($$('.chip').length, 2);
    for (let guard = 0; guard < 80 && $('.result').hidden; guard++) {
      const open = $('.ttt-cell.open');
      if (open) open.click(); else await sleep(30);
      await sleep(15);
    }
    assert.equal($('.result').hidden, false, 'Ergebnis sichtbar');
    assert.ok($('.result h2').textContent.length > 3);
    assert.ok($$('.mark-emoji').length > 0, 'Emoji-Symbole');

    // Revanche, dann zurück in die Lobby
    btn('Nochmal').click();
    await waitFor(() => $('.result').hidden && $$('.ttt-cell.filled').length <= 1, 3000, 'neue Runde');
    for (let guard = 0; guard < 80 && $('.result').hidden; guard++) {
      const open = $('.ttt-cell.open');
      if (open) open.click(); else await sleep(30);
      await sleep(15);
    }
    btn('Zurück zur Lobby').click();
    await waitFor(() => $('.lobby') && $$('.code .tile').length === 4, 3000, 'zurück in Lobby');
    assert.equal(field('Spielfeld').value, '4', 'Einstellungen bleiben erhalten');

    // Lobby beenden -> Startseite
    btn('Lobby beenden').click();
    await waitFor(() => $('.home'), 3000, 'Startseite');
    assert.deepEqual(errors, [], 'keine Fehler in der Konsole');
  } catch (e) {
    failure = e;
  } finally {
    console.error = origError;
    proc.kill();
  }
  if (failure) throw failure;
});

test('UI: Mitspieler-Ansicht ist schreibgeschützt und schickt Züge an den Host', { skip: JSDOM ? false : 'jsdom nicht installiert' }, async () => {
  const dom = new JSDOM('<!doctype html><div id="app"></div>', { url: 'http://127.0.0.1:1/', pretendToBeVisual: true });
  const w = dom.window;
  Object.assign(globalThis, { window: w, document: w.document, location: w.location, Node: w.Node });
  const { Emitter } = await import('../app/src/main/assets/www/js/util.js');
  const { ClientSession, HUB_SCHEMA } = await import('../app/src/main/assets/www/js/session.js');
  const { defaultsOf } = await import('../app/src/main/assets/www/js/games/schema.js');
  const { lobbyScreen } = await import('../app/src/main/assets/www/js/screens/lobby.js');
  const { gameScreen } = await import('../app/src/main/assets/www/js/screens/game.js');
  const { default: ttt } = await import('../app/src/main/assets/www/js/games/tictactoe/index.js');

  const sent = [];
  const net = Object.assign(new Emitter(), { session: null, setSession() {}, clearSession() {}, send: (o) => sent.push(o) });
  const cs = new ClientSession(net, 'Ben');
  cs.me = 'p2'; cs.hostId = 'p1';
  cs.lobby = {
    code: 'ABCD', hostId: 'p1', phase: 'lobby', game: 'tictactoe', config: ttt.defaults(), hub: defaultsOf(HUB_SCHEMA),
    members: [{ id: 'p1', name: 'Anna <b>fett</b>', bot: false, online: true, spec: false }, { id: 'p2', name: 'Ben', bot: false, online: true, spec: false }],
    scores: { p1: 2 }, range: { min: 2, max: 2 }, check: { ok: true, fill: 0 },
  };
  const $$ = (s) => [...document.querySelectorAll(s)];

  const lob = lobbyScreen(cs, { onLeave() {} });
  document.body.append(lob.el);
  lob.update(cs.lobby);
  const buttons = $$('button').map((b) => b.textContent.trim());
  assert.ok(!buttons.includes('Spiel starten'), 'Mitspieler sieht keinen Start-Knopf');
  assert.ok(!buttons.includes('Entfernen') && !buttons.includes('Bot hinzufügen'));
  assert.ok($$('.form input, .form select').every((e) => e.disabled), 'Einstellungen schreibgeschützt');
  assert.match(document.body.textContent, /Warte, bis der Host/);
  assert.ok($$('.wins').some((x) => x.textContent === '★ 2'));
  assert.equal($$('.member strong')[0].textContent, 'Anna <b>fett</b>', 'Namen werden als Text und nicht als HTML angezeigt');
  assert.equal($$('.member b').length, 0);
  lob.destroy();
  document.body.replaceChildren();

  // Spielansicht
  const seats = [{ id: 'p1', name: 'Anna' }, { id: 'p2', name: 'Ben' }];
  const eng = ttt.createEngine(ttt.sanitize({ first: 'lobby' }), seats, () => 0);
  cs.lobby = { ...cs.lobby, phase: 'playing' };
  cs.view = eng.view('p2');
  const gs = gameScreen(cs, { onMenu() {} });
  document.body.append(gs.el);
  gs.onLobby(cs.lobby);
  gs.update(cs.view);
  assert.match(document.body.textContent, /Anna ist dran/);
  eng.act('p1', { t: 'place', r: 0, c: 0 });
  gs.update(eng.view('p2'));
  assert.match(document.body.textContent, /Du bist dran/);
  const open = $$('.ttt-cell.open');
  assert.equal(open.length, 8);
  open[3].click();
  assert.deepEqual(sent.at(-1), { t: 'relay', to: 'host', data: { k: 'act', a: { t: 'place', r: 1, c: 1 } } });
  // Ergebnis ohne Host-Knöpfe
  for (const [id, r, c] of [['p2', 1, 0], ['p1', 0, 1], ['p2', 1, 1], ['p1', 0, 2]]) eng.act(id, { t: 'place', r, c });
  gs.update(eng.view('p2'));
  assert.equal(document.querySelector('.result').hidden, false);
  assert.match(document.querySelector('.result h2').textContent, /Anna gewinnt/);
  assert.ok(!$$('.result button').length, 'keine Host-Knöpfe beim Mitspieler');
  assert.equal($$('.ttt-cell.open').length, 0, 'nach Spielende kein Feld mehr anklickbar');
  gs.destroy();
});

// Die App startet eigene Timer (Ping, Lobbyliste) - nach dem Test den Prozess beenden.
after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 300); });
