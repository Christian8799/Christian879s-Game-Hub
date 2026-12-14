import { Emitter } from './util.js';

/**
 * Verbindung zum Server auf dem Handy (WebSocket) mit automatischem Wiederverbinden.
 * Nach einem Verbindungsabbruch wird die Lobby-Mitgliedschaft per "rejoin" wiederhergestellt.
 *
 * Ereignisse: status, open, close, session_lost sowie jede Server-Nachricht unter ihrem Typ
 * (created, joined, rooms, peer_join, peer_leave, msg, kicked, closed, host_offline, host_online, error, pong).
 */
export class Net extends Emitter {
  constructor(urlFn) {
    super();
    this.urlFn = urlFn || (() => (location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host + '/ws');
    this.ws = null;
    this.session = null;       // { code, id, token } nach create/join
    this.status = 'connecting';
    this.retry = 0;
    this.lastRx = 0;
    this.rejoining = false;
    this.queue = [];
    this.stopped = false;
    this.connect();
    this.pingTimer = setInterval(() => this.heartbeat(), 15000);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && !this.isOpen()) this.connect();
      });
    }
  }

  isOpen() { return !!this.ws && this.ws.readyState === 1; }

  setSession(s) { this.session = s; }
  clearSession() { this.session = null; this.rejoining = false; }

  connect() {
    if (this.stopped) return;
    clearTimeout(this.retryTimer);
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    let ws;
    try { ws = new WebSocket(this.urlFn()); } catch (e) { this.scheduleRetry(); return; }
    this.ws = ws;
    this.setStatus('connecting');
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.retry = 0;
      this.lastRx = Date.now();
      this.setStatus('open');
      if (this.session) {
        this.rejoining = true;
        this.sendRaw({ t: 'rejoin', ...this.session });
      }
      const q = this.queue; this.queue = [];
      for (const m of q) this.sendRaw(m);
      this.emit('open');
    };
    ws.onmessage = (ev) => {
      this.lastRx = Date.now();
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'joined') this.rejoining = false;
      if (m.t === 'error' && this.rejoining && (m.code === 'no_room' || m.code === 'no_member')) {
        this.rejoining = false;
        this.clearSession();
        this.emit('session_lost', m);
        return;
      }
      this.emit(m.t, m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.setStatus('closed');
      this.emit('close');
      this.scheduleRetry();
    };
    ws.onerror = () => { /* onclose folgt */ };
  }

  scheduleRetry() {
    if (this.stopped) return;
    clearTimeout(this.retryTimer);
    const delay = Math.min(3000, 300 * 2 ** this.retry++);
    this.retryTimer = setTimeout(() => this.connect(), delay);
  }

  setStatus(s) {
    if (this.status === s) return;
    this.status = s;
    this.emit('status', s);
  }

  heartbeat() {
    if (!this.isOpen()) return;
    if (Date.now() - this.lastRx > 45000) { try { this.ws.close(); } catch (e) { /* egal */ } return; }
    this.sendRaw({ t: 'ping' });
  }

  sendRaw(obj) {
    try { this.ws.send(JSON.stringify(obj)); } catch (e) { /* Verbindung weg */ }
  }

  send(obj) {
    if (this.isOpen()) { this.sendRaw(obj); return; }
    if (obj.t === 'create' || obj.t === 'join' || obj.t === 'list') this.queue.push(obj);
  }

  close() {
    this.stopped = true;
    clearInterval(this.pingTimer);
    clearTimeout(this.retryTimer);
    try { this.ws?.close(); } catch (e) { /* egal */ }
  }
}
