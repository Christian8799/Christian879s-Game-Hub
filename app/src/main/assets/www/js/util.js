// Kleine Helfer ohne DOM-Abhängigkeit (laufen auch in Node für die Tests).

export class Emitter {
  constructor() { this._h = new Map(); }
  /** Registriert einen Handler und gibt eine Funktion zum Abmelden zurück. */
  on(type, fn) {
    if (!this._h.has(type)) this._h.set(type, new Set());
    this._h.get(type).add(fn);
    return () => this._h.get(type)?.delete(fn);
  }
  emit(type, data) {
    const set = this._h.get(type);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(data); } catch (e) { console.error('Handler-Fehler (' + type + ')', e); }
    }
  }
}

export function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function pick(arr, rng = Math.random) {
  return arr[Math.floor(rng() * arr.length)];
}

export const BOT_NAMES = ['Rudi', 'Berta', 'Kalle', 'Frida', 'Hugo', 'Lotte', 'Piet', 'Mimi', 'Otto', 'Zora', 'Fritz', 'Lena'];

export function cleanName(raw, fallback = 'Spieler') {
  const n = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return n || fallback;
}
