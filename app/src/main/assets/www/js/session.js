import { Emitter, cleanName, shuffle, BOT_NAMES } from './util.js';
import { GAMES, getGame } from './games/index.js';
import { defaultsOf, sanitizeBySchema } from './games/schema.js';

export const BOT_LEVELS = [
  { value: 'leicht', label: 'Leicht' },
  { value: 'mittel', label: 'Mittel' },
  { value: 'schwer', label: 'Schwer' },
];

/** Einstellungen, die für jede Lobby gelten (unabhängig vom Spiel). */
export const HUB_SCHEMA = [
  { key: 'lobbyName', label: 'Name der Lobby', type: 'text', default: '', maxLength: 24, placeholder: 'z. B. Spieleabend', group: 'Lobby' },
  { key: 'visible', label: 'In der Lobbyliste zeigen', type: 'bool', default: true, group: 'Lobby', help: 'Sonst kommen Mitspieler nur mit dem Code hinein' },
  { key: 'autoFill', label: 'Freie Plätze mit Bots füllen', type: 'bool', default: true, group: 'Bots' },
  { key: 'botLevel', label: 'Standard-Stärke der Bots', type: 'select', options: BOT_LEVELS, default: 'mittel', group: 'Bots' },
  { key: 'botDelay', label: 'Bedenkzeit der Bots', type: 'number', min: 0, max: 3000, step: 100, default: 800, unit: ' ms', zeroLabel: 'sofort', group: 'Bots' },
  { key: 'shuffle', label: 'Sitzreihenfolge mischen', type: 'bool', default: true, group: 'Ablauf' },
];

const CLIENT_KEY = 'gh_client';

/**
 * Die HostSession ist der "Spielleiter": Sie verwaltet die Lobby, hält die Spiel-Engine und die Bots
 * und schickt jedem Mitspieler seine persönliche Sicht aufs Spiel. Der Server auf dem Handy leitet nur weiter.
 *
 * Ereignisse: ready, lobby, state, toast, closed
 */
export class HostSession extends Emitter {
  constructor(net, name) {
    super();
    this.net = net;
    this.isHost = true;
    this.name = cleanName(name);
    this.code = null;
    this.me = null;
    this.members = [];
    this.game = GAMES[0];
    this.config = this.game.defaults();
    this.hub = defaultsOf(HUB_SCHEMA);
    this.phase = 'lobby';
    this.engine = null;
    this.seats = [];
    this.scores = {};
    this.counted = false;
    this.botSeq = 0;
    this.botTimer = null;
    this.tickTimer = null;
    this.lastMeta = '';
    this.lobby = null;
    this.view = null;
    this.offs = [
      net.on('created', (m) => this.onCreated(m)),
      net.on('joined', (m) => this.onRejoined(m)),
      net.on('peer_join', (m) => this.onPeerJoin(m)),
      net.on('peer_leave', (m) => this.onPeerLeave(m)),
      net.on('msg', (m) => this.onMsg(m)),
      net.on('closed', () => this.emit('closed', 'server')),
      net.on('error', (m) => this.emit('toast', m.msg || 'Fehler')),
      net.on('session_lost', () => this.emit('closed', 'lost')),
    ];
  }

  open() {
    this.net.send({ t: 'create', name: this.name, meta: this.metaObject() });
  }

  // ------------------------------------------------------------ Server-Ereignisse

  onCreated(m) {
    if (this.code) return;
    this.code = m.code;
    this.me = m.id;
    this.net.setSession({ code: m.code, id: m.id, token: m.token });
    this.members = [{ id: m.id, name: m.name, bot: false, online: true, spec: false }];
    this.emit('ready');
    this.broadcastLobby();
  }

  onRejoined(m) {
    if (!m.rejoin || !this.code) return;
    // Während der Unterbrechung verpasste Beitritte/Austritte abgleichen
    const ids = new Set(m.members.map((x) => x.id));
    for (const x of m.members) {
      let mem = this.members.find((y) => y.id === x.id);
      if (!mem) {
        mem = { id: x.id, name: this.uniqueName(x.name), bot: false, online: x.online, spec: this.phase === 'playing' };
        this.members.push(mem);
      }
      mem.online = x.online;
    }
    for (const mem of [...this.members]) if (!mem.bot && !ids.has(mem.id)) this.removeHuman(mem.id);
    this.broadcastLobby();
    this.broadcastState();
    this.pump();
  }

  onPeerJoin(m) {
    let mem = this.members.find((x) => x.id === m.id);
    if (mem) {
      mem.online = true;
    } else {
      mem = { id: m.id, name: this.uniqueName(m.name), bot: false, online: true, spec: this.phase === 'playing' };
      this.members.push(mem);
    }
    this.broadcastLobby();
    if (this.phase === 'playing') this.sendState(m.id);
    this.pump();
  }

  onPeerLeave(m) {
    const mem = this.members.find((x) => x.id === m.id);
    if (!mem) return;
    if (m.temp) mem.online = false;
    else this.removeHuman(m.id);
    this.broadcastLobby();
    this.pump();
  }

  onMsg({ from, data }) {
    if (!data) return;
    if (data.k === 'act') this.handleAct(from, data.a);
    else if (data.k === 'sync') {
      this.relay(from, { k: 'lobby', lobby: this.snapshot() });
      if (this.phase === 'playing') this.sendState(from);
    }
  }

  // ------------------------------------------------------------ Einstellungen (nur Host, nur in der Lobby)

  setGame(id) {
    const g = getGame(id);
    if (!g || this.phase !== 'lobby') return;
    this.game = g;
    this.config = g.defaults();
    this.broadcastLobby();
  }

  setConfig(key, value) {
    if (this.phase !== 'lobby') return;
    this.config = this.game.sanitize({ ...this.config, [key]: value });
    this.broadcastLobby();
  }

  setHub(key, value) {
    if (this.phase !== 'lobby') return;
    this.hub = sanitizeBySchema(HUB_SCHEMA, { ...this.hub, [key]: value });
    this.broadcastLobby();
  }

  seated() { return this.members.filter((m) => !m.spec); }

  addBot(diff) {
    if (this.phase !== 'lobby') return;
    const { max } = this.game.players(this.config);
    if (this.seated().length >= max) { this.emit('toast', 'Alle Plätze sind belegt.'); return; }
    this.pushBot(diff);
    this.broadcastLobby();
  }

  pushBot(diff) {
    const n = ++this.botSeq;
    this.members.push({
      id: 'b' + n,
      name: 'Bot ' + BOT_NAMES[(n - 1) % BOT_NAMES.length],
      bot: true,
      diff: diff || this.hub.botLevel,
      online: true,
      spec: false,
    });
  }

  setBotLevel(id, diff) {
    const m = this.members.find((x) => x.id === id && x.bot);
    if (!m || this.phase !== 'lobby') return;
    m.diff = diff;
    this.broadcastLobby();
  }

  setSpectator(id, on) {
    const m = this.members.find((x) => x.id === id && !x.bot);
    if (!m || this.phase !== 'lobby') return;
    m.spec = !!on;
    this.broadcastLobby();
  }

  removeMember(id) {
    const m = this.members.find((x) => x.id === id);
    if (!m || id === this.me) return;
    if (m.bot) {
      if (this.phase !== 'lobby') return;
      this.members = this.members.filter((x) => x.id !== id);
    } else {
      this.net.send({ t: 'kick', id });
      this.removeHuman(id);
    }
    this.broadcastLobby();
    this.pump();
  }

  /** Entfernt einen Menschen; sitzt er gerade am Tisch, übernimmt ein Bot seinen Platz. */
  removeHuman(id) {
    const seat = this.seats.find((s) => s.id === id);
    if (this.phase === 'playing' && seat && !seat.bot) {
      seat.bot = true;
      seat.diff = this.hub.botLevel;
    }
    this.members = this.members.filter((m) => m.id !== id);
  }

  /** Host-Funktion: Ein (offline gegangener) Spieler wird durch einen Bot ersetzt. */
  replaceWithBot(id) {
    const seat = this.seats.find((s) => s.id === id);
    if (this.phase !== 'playing' || !seat || seat.bot) return;
    seat.bot = true;
    seat.diff = this.hub.botLevel;
    const m = this.members.find((x) => x.id === id);
    if (m) m.spec = true;
    this.broadcastLobby();
    this.broadcastState();
    this.pump();
  }

  /** Menschen, auf die das Spiel gerade wartet, die aber offline sind. */
  offlineBlockers() {
    if (this.phase !== 'playing' || !this.engine || this.engine.result()) return [];
    return this.engine.awaiting()
      .filter((id) => {
        const seat = this.seats.find((s) => s.id === id);
        const m = this.members.find((x) => x.id === id);
        return seat && !seat.bot && m && !m.online;
      })
      .map((id) => this.members.find((x) => x.id === id));
  }

  // ------------------------------------------------------------ Spielablauf

  checkStart() {
    const seated = this.seated();
    const { min, max } = this.game.players(this.config);
    if (!seated.some((m) => !m.bot)) return { ok: false, reason: 'Mindestens ein Mensch muss mitspielen.' };
    if (seated.length > max) {
      return { ok: false, reason: 'Zu viele Spieler: ' + seated.length + ' von höchstens ' + max + '. Entferne jemanden oder setze ihn auf Zuschauer.' };
    }
    if (seated.length < min) {
      const missing = min - seated.length;
      if (!this.hub.autoFill) {
        return { ok: false, reason: 'Es fehlen ' + missing + ' Spieler. Füge Bots hinzu oder aktiviere „Freie Plätze mit Bots füllen“.' };
      }
      return { ok: true, fill: missing };
    }
    return { ok: true, fill: 0 };
  }

  start() {
    if (this.phase !== 'lobby') return;
    const chk = this.checkStart();
    if (!chk.ok) { this.emit('toast', chk.reason); return; }
    for (let i = 0; i < chk.fill; i++) this.pushBot();
    let seats = this.seated().map((m) => ({ id: m.id, name: m.name, bot: m.bot, diff: m.diff }));
    if (this.hub.shuffle) seats = shuffle(seats);
    this.seats = seats;
    this.beginRound();
  }

  beginRound() {
    this.engine = this.game.createEngine(this.config, this.seats, Math.random, Date.now);
    this.phase = 'playing';
    this.counted = false;
    clearTimeout(this.botTimer);
    clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => {
      if (this.phase === 'playing' && this.engine?.tick && this.engine.tick(Date.now())) this.afterChange();
    }, 250);
    this.broadcastLobby();
    this.broadcastState();
    this.pump();
  }

  rematch() {
    if (this.phase !== 'playing' || !this.engine?.result()) return;
    this.beginRound();
  }

  toLobby() {
    if (this.phase !== 'playing') return;
    clearTimeout(this.botTimer);
    clearInterval(this.tickTimer);
    this.engine = null;
    this.phase = 'lobby';
    this.view = null;
    for (const m of this.members) m.spec = false;
    this.seats = [];
    this.broadcastLobby();
  }

  handleAct(from, action) {
    if (this.phase !== 'playing' || !this.engine) return;
    const seat = this.seats.find((s) => s.id === from);
    if (!seat || seat.bot) return; // Ersetzte Spieler dürfen nicht mehr ziehen
    const r = this.engine.act(from, action);
    if (!r.ok) {
      if (from === this.me) this.emit('toast', r.error);
      else this.relay(from, { k: 'err', msg: r.error });
      return;
    }
    this.afterChange();
  }

  /** Aktion des Hosts selbst. */
  act(action) { this.handleAct(this.me, action); }

  afterChange() {
    this.broadcastState();
    this.pump();
  }

  pump() {
    if (this.phase !== 'playing' || !this.engine) return;
    const res = this.engine.result();
    if (res) {
      if (!this.counted) {
        this.counted = true;
        for (const id of res.winners) this.scores[id] = (this.scores[id] || 0) + 1;
        this.broadcastLobby();
      }
      return;
    }
    clearTimeout(this.botTimer);
    const botId = this.engine.awaiting().find((id) => this.seats.find((s) => s.id === id)?.bot);
    if (!botId) return;
    const eng = this.engine;
    const delay = this.hub.botDelay * (0.6 + Math.random() * 0.8);
    this.botTimer = setTimeout(() => {
      if (this.engine !== eng || this.phase !== 'playing') return;
      if (!eng.awaiting().includes(botId)) { this.pump(); return; }
      const seat = this.seats.find((s) => s.id === botId);
      let action = null;
      try {
        action = this.game.botAct(eng, botId, seat.diff || this.hub.botLevel, {});
      } catch (e) {
        console.error('Bot-Fehler', e);
      }
      const r = action ? eng.act(botId, action) : { ok: false, error: 'kein Zug' };
      if (!r.ok) { console.error('Bot-Zug abgelehnt:', r.error); this.emit('toast', 'Ein Bot hat sich verrechnet – bitte neu starten.'); return; }
      this.afterChange();
    }, delay);
  }

  // ------------------------------------------------------------ Senden

  relay(to, data) { this.net.send({ t: 'relay', to, data }); }

  sendState(id) {
    if (!this.engine) return;
    const v = this.engine.view(id);
    if (id === this.me) this.deliverState(v);
    else this.relay(id, { k: 'state', view: v });
  }

  deliverState(v) {
    this.view = v;
    this.emit('state', v);
  }

  broadcastState() {
    if (!this.engine) return;
    for (const m of this.members) {
      if (m.bot) continue;
      if (m.id === this.me) this.deliverState(this.engine.view(m.id));
      else if (m.online) this.relay(m.id, { k: 'state', view: this.engine.view(m.id) });
    }
  }

  snapshot() {
    return {
      code: this.code,
      hostId: this.me,
      phase: this.phase,
      game: this.game.id,
      config: this.config,
      hub: this.hub,
      members: this.members.map((m) => ({ id: m.id, name: m.name, bot: m.bot, diff: m.diff, online: m.online, spec: !!m.spec })),
      scores: this.scores,
      range: this.game.players(this.config),
      check: this.checkStart(),
    };
  }

  broadcastLobby() {
    const snap = this.snapshot();
    this.lobby = snap;
    this.relay('all', { k: 'lobby', lobby: snap });
    this.emit('lobby', snap);
    const meta = JSON.stringify(this.metaObject());
    if (meta !== this.lastMeta) {
      this.lastMeta = meta;
      this.net.send({ t: 'meta', meta: JSON.parse(meta) });
    }
  }

  metaObject() {
    const { max } = this.game.players(this.config);
    return {
      name: this.hub.lobbyName || 'Lobby von ' + this.name,
      game: this.game.name,
      icon: this.game.icon,
      humans: this.members.filter((m) => !m.bot).length,
      seats: max,
      open: !!this.hub.visible && this.phase === 'lobby',
    };
  }

  uniqueName(raw) {
    const base = cleanName(raw);
    let name = base;
    let i = 2;
    while (this.members.some((m) => m.name === name)) name = base + ' ' + i++;
    return name;
  }

  // ------------------------------------------------------------ Ende

  dispose() {
    this.offs.forEach((off) => off());
    clearTimeout(this.botTimer);
    clearInterval(this.tickTimer);
    this.net.clearSession();
  }

  leave() {
    this.net.send({ t: 'leave' });
    this.dispose();
  }
}

/** Mitspieler (kein Host): empfängt Lobby und Spielstand vom Host und schickt Aktionen. */
export class ClientSession extends Emitter {
  constructor(net, name, saved = null) {
    super();
    this.net = net;
    this.isHost = false;
    this.name = cleanName(name);
    this.code = null;
    this.me = null;
    this.hostId = null;
    this.lobby = null;
    this.view = null;
    this.hostOnline = true;
    this.offs = [
      net.on('joined', (m) => this.onJoined(m)),
      net.on('msg', (m) => this.onMsg(m)),
      net.on('closed', (m) => { this.forget(); this.emit('closed', m.reason); }),
      net.on('kicked', () => { this.forget(); this.emit('kicked'); }),
      net.on('host_offline', () => { this.hostOnline = false; this.emit('conn'); }),
      net.on('host_online', () => { this.hostOnline = true; this.emit('conn'); }),
      net.on('error', (m) => this.emit('join_error', m.msg || 'Fehler')),
      net.on('session_lost', () => { this.forget(); this.emit('closed', 'lost'); }),
    ];
    if (saved) {
      this.code = saved.code;
      this.me = saved.id;
      this.hostId = saved.hostId;
      net.setSession({ code: saved.code, id: saved.id, token: saved.token });
    }
  }

  static loadSaved() {
    try {
      const raw = sessionStorage.getItem(CLIENT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  join(code) {
    this.net.send({ t: 'join', code: String(code).toUpperCase(), name: this.name });
  }

  onJoined(m) {
    this.code = m.code;
    this.me = m.id;
    this.hostId = m.hostId;
    this.name = m.name;
    if (!m.rejoin) this.net.setSession({ code: m.code, id: m.id, token: m.token });
    const token = this.net.session?.token ?? m.token;
    try {
      sessionStorage.setItem(CLIENT_KEY, JSON.stringify({ code: m.code, id: m.id, token, name: m.name, hostId: m.hostId }));
    } catch (e) { /* kein Speicher - egal */ }
    this.hostOnline = true;
    this.emit('ready');
    if (m.rejoin) this.send({ k: 'sync' });
  }

  onMsg({ from, data }) {
    if (from !== this.hostId || !data) return;
    if (data.k === 'lobby') {
      this.lobby = data.lobby;
      if (data.lobby.phase !== 'playing') this.view = null;
      this.emit('lobby', data.lobby);
    } else if (data.k === 'state') {
      this.view = data.view;
      this.emit('state', data.view);
    } else if (data.k === 'err') {
      this.emit('toast', data.msg);
    }
  }

  send(data) { this.net.send({ t: 'relay', to: 'host', data }); }

  act(action) { this.send({ k: 'act', a: action }); }

  forget() {
    try { sessionStorage.removeItem(CLIENT_KEY); } catch (e) { /* egal */ }
    this.net.clearSession();
  }

  dispose() {
    this.offs.forEach((off) => off());
  }

  leave() {
    this.net.send({ t: 'leave' });
    this.forget();
    this.dispose();
  }
}
