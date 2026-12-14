import { Net } from './net.js';
import { HostSession, ClientSession } from './session.js';
import { cleanName } from './util.js';
import { h, toast } from './ui.js';
import { homeScreen } from './screens/home.js';
import { lobbyScreen } from './screens/lobby.js';
import { gameScreen } from './screens/game.js';

const root = document.getElementById('app');
const net = new Net();
let session = null;
let current = null;
let kind = null;
let gameId = null;

const connBar = h('div', { class: 'connbar', role: 'status', text: 'Verbindung zum Spielserver wird hergestellt …' });
document.body.prepend(connBar);
connBar.hidden = net.status === 'open';
net.on('status', (s) => { connBar.hidden = s === 'open'; });

const getName = () => { try { return localStorage.getItem('gh_name') || ''; } catch (e) { return ''; } };
const setName = (n) => { try { localStorage.setItem('gh_name', n); } catch (e) { /* egal */ } };

function mount(screen, k) {
  current?.destroy?.();
  current = screen;
  kind = k;
  root.replaceChildren(screen.el);
  window.scrollTo(0, 0);
}

function showConnecting(text) {
  mount({ el: h('main', { class: 'screen center' }, h('div', { class: 'spinner' }), h('p', { text })) }, 'connecting');
}

function showHome() {
  session = null;
  gameId = null;
  mount(homeScreen({ net, getName, setName, onCreate: startHost, onJoin: startJoin }), 'home');
}

function route() {
  const l = session?.lobby;
  if (!l) return;
  if (l.phase === 'playing') {
    if (kind !== 'game' || gameId !== l.game) {
      mount(gameScreen(session, { onMenu: leaveSession }), 'game');
      gameId = l.game;
      if (session.view) current.update(session.view);
    }
    current.onLobby(l);
  } else {
    if (kind !== 'lobby') mount(lobbyScreen(session, { onLeave: leaveSession }), 'lobby');
    gameId = null;
    current.update(l);
  }
}

function wire(s) {
  s.on('ready', route);
  s.on('lobby', route);
  s.on('state', (v) => { if (kind === 'game') current.update(v); else route(); });
  s.on('conn', () => toast(s.hostOnline ? 'Der Host ist wieder da.' : 'Der Host hat die Verbindung verloren …'));
  s.on('toast', (m) => toast(m));
  s.on('closed', (reason) => {
    toast(reason === 'host_left' ? 'Der Host hat die Lobby beendet.' : 'Die Lobby wurde beendet.');
    s.dispose();
    showHome();
  });
  s.on('kicked', () => { toast('Du wurdest aus der Lobby entfernt.'); s.dispose(); showHome(); });
}

function startHost(name) {
  const n = cleanName(name);
  setName(n);
  const s = new HostSession(net, n);
  session = s;
  wire(s);
  showConnecting('Lobby wird erstellt …');
  s.open();
}

function startJoin(name, code) {
  const n = cleanName(name);
  setName(n);
  const s = new ClientSession(net, n);
  session = s;
  wire(s);
  s.on('join_error', (msg) => {
    toast(msg);
    if (!s.lobby) { s.dispose(); showHome(); }
  });
  showConnecting('Trete der Lobby bei …');
  s.join(code);
}

function leaveSession() {
  const ok = confirm(session.isHost ? 'Als Host beendest du die Lobby für alle. Wirklich beenden?' : 'Lobby wirklich verlassen?');
  if (!ok) return;
  session.leave();
  showHome();
}

window.addEventListener('pagehide', () => { if (session?.isHost) session.leave(); });

const saved = ClientSession.loadSaved();
if (saved) {
  session = new ClientSession(net, saved.name, saved);
  wire(session);
  showConnecting('Verbinde wieder mit der Lobby …');
} else {
  showHome();
}
