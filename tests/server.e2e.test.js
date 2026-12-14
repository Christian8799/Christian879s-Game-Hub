// End-to-End-Test gegen den ECHTEN Kotlin-Server (läuft auf einer normalen JVM).
// Wird übersprungen, wenn GAMEHUB_JVM_CP nicht gesetzt ist (z. B. in der CI).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { Net } from '../app/src/main/assets/www/js/net.js';
import { HostSession, ClientSession } from '../app/src/main/assets/www/js/session.js';

const CP = process.env.GAMEHUB_JVM_CP;
const PORT = 18000 + Math.floor(Math.random() * 1000);
const skip = CP ? false : 'GAMEHUB_JVM_CP nicht gesetzt (Server-Test läuft nur lokal)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let proc;

before(async () => {
  if (skip) return;
  proc = spawn('java', ['-cp', CP, 'HarnessKt', String(PORT), 'app/src/main/assets'], { cwd: new URL('..', import.meta.url).pathname });
  await new Promise((res, rej) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('READY')) res(); });
    proc.stderr.on('data', (d) => process.stderr.write(d));
    proc.on('exit', (c) => rej(new Error('Server beendet: ' + c)));
    setTimeout(() => rej(new Error('Server-Start Timeout')), 20000);
  });
});
after(() => proc?.kill());

async function waitFor(fn, ms = 5000, what = 'Bedingung') {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = fn();
    if (v) return v;
    await sleep(10);
  }
  throw new Error('Timeout: ' + what);
}

function raw() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const queue = [];
  const waiters = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    const i = waiters.findIndex((w) => w.pred(m));
    if (i >= 0) waiters.splice(i, 1)[0].res(m); else queue.push(m);
  };
  return {
    ws,
    opened: new Promise((r) => { ws.onopen = r; }),
    send: (o) => ws.send(JSON.stringify(o)),
    next(pred = () => true, ms = 3000) {
      const i = queue.findIndex(pred);
      if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
      return new Promise((res, rej) => {
        const w = { pred, res };
        waiters.push(w);
        setTimeout(() => { const k = waiters.indexOf(w); if (k >= 0) { waiters.splice(k, 1); rej(new Error('Timeout auf Nachricht')); } }, ms);
      });
    },
    async none(pred, ms = 300) {
      await sleep(ms);
      assert.equal(queue.findIndex(pred), -1, 'unerwartete Nachricht');
    },
  };
}

test('HTTP: Web-App wird ausgeliefert, Pfad-Tricks werden abgewehrt', { skip }, async () => {
  const base = `http://127.0.0.1:${PORT}`;
  let r = await fetch(base + '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.match(await r.text(), /Game Hub/);
  r = await fetch(base + '/js/main.js');
  assert.match(r.headers.get('content-type'), /javascript/);
  r = await fetch(base + '/fonts/fredoka-latin-wght-normal.woff2');
  assert.equal(r.status, 200);
  assert.ok((await r.arrayBuffer()).byteLength > 10000);
  assert.equal((await fetch(base + '/gibts-nicht.js')).status, 404);
  assert.equal((await fetch(base + '/js/%2e%2e/%2e%2e/build.gradle.kts')).status, 404);
  assert.equal((await fetch(base + '/js')).status, 404);
});

test('Protokoll: Lobby, Beitritt, Relay-Regeln, Liste, Kick, Rejoin, Host-Ende', { skip }, async () => {
  const host = raw(); const guest = raw();
  await Promise.all([host.opened, guest.opened]);
  host.send({ t: 'create', name: '  Anna   Bolle  ', meta: { name: 'Testlobby', open: true } });
  const created = await host.next((m) => m.t === 'created');
  assert.match(created.code, /^[A-Z]{4}$/);
  assert.equal(created.name, 'Anna Bolle');
  assert.equal(created.id, 'p1');

  guest.send({ t: 'join', code: 'ZZZZ', name: 'X' });
  assert.equal((await guest.next((m) => m.t === 'error')).code, 'no_room');

  guest.send({ t: 'join', code: created.code.toLowerCase(), name: 'Gast' });
  const joined = await guest.next((m) => m.t === 'joined');
  assert.equal(joined.hostId, 'p1');
  const pj = await host.next((m) => m.t === 'peer_join');
  assert.deepEqual([pj.id, pj.name], [joined.id, 'Gast']);

  guest.send({ t: 'relay', to: 'host', data: { k: 'act', a: 1 } });
  const got = await host.next((m) => m.t === 'msg');
  assert.deepEqual(got, { t: 'msg', from: joined.id, data: { k: 'act', a: 1 } });
  guest.send({ t: 'relay', to: 'all', data: { k: 'boese' } });
  guest.send({ t: 'relay', to: 'p1', data: { k: 'direkt' } });
  guest.send({ t: 'meta', meta: { open: false } });
  guest.send({ t: 'kick', id: 'p1' });
  await host.next((m) => m.t === 'msg' && m.data.k === 'direkt');
  await host.none((m) => m.data?.k === 'boese');

  host.send({ t: 'relay', to: 'all', data: { k: 'lobby' } });
  assert.equal((await guest.next((m) => m.t === 'msg')).data.k, 'lobby');

  const lister = raw(); await lister.opened;
  lister.send({ t: 'list' });
  const rooms = await lister.next((m) => m.t === 'rooms');
  assert.equal(rooms.rooms.find((r) => r.code === created.code)?.meta.name, 'Testlobby', 'Gast darf Meta nicht ändern');
  host.send({ t: 'meta', meta: { name: 'Versteckt', open: false } });
  await sleep(100);
  lister.send({ t: 'list' });
  assert.equal((await lister.next((m) => m.t === 'rooms')).rooms.some((r) => r.code === created.code), false);

  // Rejoin nach Verbindungsabbruch
  guest.ws.close();
  const left = await host.next((m) => m.t === 'peer_leave');
  assert.deepEqual([left.id, left.temp], [joined.id, true]);
  const guest2 = raw(); await guest2.opened;
  guest2.send({ t: 'rejoin', code: created.code, id: joined.id, token: 'falsch' });
  assert.equal((await guest2.next((m) => m.t === 'error')).code, 'no_member');
  guest2.send({ t: 'rejoin', code: created.code, id: joined.id, token: joined.token });
  const re = await guest2.next((m) => m.t === 'joined');
  assert.equal(re.rejoin, true);
  const pj2 = await host.next((m) => m.t === 'peer_join');
  assert.equal(pj2.rejoin, true);

  // Kick
  host.send({ t: 'kick', id: joined.id });
  await guest2.next((m) => m.t === 'kicked');
  guest2.send({ t: 'relay', to: 'host', data: { k: 'nach-kick' } });
  await host.none((m) => m.data?.k === 'nach-kick');

  // Host beendet die Lobby
  const g3 = raw(); await g3.opened;
  g3.send({ t: 'join', code: created.code, name: 'Spät' });
  await g3.next((m) => m.t === 'joined');
  host.send({ t: 'leave' });
  assert.equal((await g3.next((m) => m.t === 'closed')).reason, 'host_left');
  g3.send({ t: 'join', code: created.code, name: 'Noch ein Versuch' });
  assert.equal((await g3.next((m) => m.t === 'error')).code, 'no_room');
  for (const c of [host, guest2, g3, lister]) c.ws.close();
});

test('Komplette Partie: Host, Mitspieler und Bot über den echten Server (inkl. Verbindungsabbruch)', { skip }, async () => {
  const url = () => `ws://127.0.0.1:${PORT}/ws`;
  const hostNet = new Net(url); const cliNet = new Net(url);
  const host = new HostSession(hostNet, 'Anna');
  host.open();
  await waitFor(() => host.code, 5000, 'Lobby erstellt');
  const cli = new ClientSession(cliNet, 'Ben');
  cli.join(host.code);
  await waitFor(() => cli.lobby && cli.lobby.members.length === 2, 5000, 'Beitritt');

  // Einstellungen: nur der Host darf ändern, Mitspieler sieht sie
  host.setHub('botDelay', 0);
  host.setConfig('players', 3);
  host.setConfig('size', 4);
  host.setConfig('win', 3);
  await waitFor(() => cli.lobby.config.size === 4 && cli.lobby.config.players === 3, 3000, 'Config beim Mitspieler');
  assert.equal(cli.lobby.check.ok, true);
  assert.equal(host.lobby.check.fill, 1, 'ein Bot füllt auf');

  host.start();
  await waitFor(() => cli.view && host.view, 5000, 'Spielstart');
  assert.equal(host.seats.length, 3);
  assert.equal(host.seats.filter((s) => s.bot).length, 1);

  async function playRound() {
    for (let guard = 0; guard < 60; guard++) {
      await waitFor(() => { const v = host.view; return v && (v.outcome || [host.me, cli.me].includes(v.seats[v.turn]?.id)); }, 8000, 'Zug');
      if (host.view.outcome) return;
      const s = host.view.seats[host.view.turn].id === host.me ? host : cli;
      // Mitspieler-Sicht muss auf dem gleichen Stand sein wie die des Hosts
      await waitFor(() => s.view && s.view.moves === host.view.moves && s.view.turn === s.view.you, 5000, 'eigene Sicht aktuell');
      const before = host.view.moves;
      const idx = s.view.cells.findIndex((v) => v < 0);
      s.act({ t: 'place', r: Math.floor(idx / s.view.size), c: idx % s.view.size });
      await waitFor(() => host.view.moves > before, 5000, 'Zug verarbeitet');
    }
    throw new Error('Partie endet nicht');
  }

  await playRound();
  await waitFor(() => cli.view?.outcome, 3000, 'Ergebnis beim Mitspieler');
  assert.deepEqual(cli.view.outcome, host.view.outcome);
  const winner = host.view.outcome.draw ? null : host.view.outcome.winners[0];
  if (winner) await waitFor(() => cli.lobby.scores[winner] === 1, 3000, 'Siegpunkt');

  // Verbindungsabbruch des Mitspielers mitten in der nächsten Runde
  host.rematch();
  await waitFor(() => cli.view && !cli.view.outcome && cli.view.moves === 0, 5000, 'Revanche');
  cliNet.ws.close();
  await waitFor(() => host.members.find((m) => m.id === cli.me)?.online === false, 3000, 'Offline erkannt');
  await waitFor(() => host.members.find((m) => m.id === cli.me)?.online === true, 8000, 'Automatisch wieder verbunden');
  await waitFor(() => cli.view && cli.lobby, 3000, 'Zustand nach Reconnect');
  await playRound();
  assert.ok(host.view.outcome);

  // Zurück in die Lobby
  host.toLobby();
  await waitFor(() => cli.lobby.phase === 'lobby' && cli.view === null, 3000, 'Zurück in Lobby');

  // Mitspieler verlässt -> Host sieht es
  cli.leave();
  await waitFor(() => host.members.length === 2, 3000, 'Mitspieler weg (Host + Bot)');
  host.leave();
  hostNet.close(); cliNet.close();
});
