// Schach – Regelkern nach FIDE: 0x88-Brett, Zuggenerator, Make/Unmake mit Zobrist-Hash,
// FEN, deutsche SAN-Notation, Matt/Patt und alle Remisarten. Ohne DOM, läuft auch in Node.
//
// Felder: 0x88-Index = reihe * 16 + linie (a1 = 0, h1 = 7, a8 = 112, h8 = 119).
// Figuren: typ | farbe << 3 (Typ 1 Bauer … 6 König, Farbe 0 Weiß, 1 Schwarz), 0 = leer.
// Züge sind Zahlen: von | nach << 7 | umwandlung << 14 (Umwandlung = Typ 2…5 oder 0).
// Eine en-passant-Möglichkeit wird nur gespeichert, wenn der Schlag wirklich legal ist
// (so zählt sie bei der Stellungswiederholung nach FIDE-Regeln richtig mit).

import { PST_MG, PST_EG, PHASE_WEIGHT, VALUE } from './tables.js';

export const WHITE = 0;
export const BLACK = 1;
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const KNIGHT_D = [33, 31, 18, 14, -33, -31, -18, -14];
const KING_D = [1, -1, 16, -16, 15, 17, -15, -17];
const BISHOP_D = [15, 17, -15, -17];
const ROOK_D = [1, -1, 16, -16];
const PROMOS = [QUEEN, ROOK, BISHOP, KNIGHT];

const GERMAN_LETTER = ['', '', 'S', 'L', 'T', 'D', 'K'];
const FEN_LETTERS = 'PNBRQKpnbrqk';

/** Darstellung einer Figur in der Sicht: Farbe + FEN-Buchstabe ('wK', 'bp' …). */
export const PIECE_STR = ['', 'wP', 'wN', 'wB', 'wR', 'wQ', 'wK', '', '', 'bp', 'bn', 'bb', 'br', 'bq', 'bk'];

// ------------------------------------------------------------ Felder und Züge

export const mkMove = (from, to, promo = 0) => from | (to << 7) | (promo << 14);
export const moveFrom = (m) => m & 127;
export const moveTo = (m) => (m >> 7) & 127;
export const movePromo = (m) => m >> 14;

export const sqName = (s) => 'abcdefgh'[s & 7] + ((s >> 4) + 1);

/** 'e4' → Feldindex, sonst -1. */
export function parseSq(str) {
  if (typeof str !== 'string' || !/^[a-h][1-8]$/.test(str)) return -1;
  return (str.charCodeAt(1) - 49) * 16 + (str.charCodeAt(0) - 97);
}

/** Feldindex 0x88 → Index 0…63 in der Sicht (0 = a8, 63 = h1, wie in der FEN-Reihenfolge). */
export const viewIndex = (s) => (7 - (s >> 4)) * 8 + (s & 7);

export const PROMO_CHARS = { [QUEEN]: 'q', [ROOK]: 'r', [BISHOP]: 'b', [KNIGHT]: 'n' };
export const CHAR_PROMO = { q: QUEEN, r: ROOK, b: BISHOP, n: KNIGHT };

/** Brett der Stellung als Liste mit 64 Einträgen ('wK', 'bp' oder null), Reihenfolge a8 … h1. */
export function boardArray(pos) {
  const out = new Array(64);
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    out[viewIndex(s)] = PIECE_STR[pos.b[s]] || null;
  }
  return out;
}

/** Zug als Text 'e2e4' / 'e7e8q'. */
export function moveStr(m) {
  const p = movePromo(m);
  return sqName(moveFrom(m)) + sqName(moveTo(m)) + (p ? PROMO_CHARS[p] : '');
}

// ------------------------------------------------------------ Zobrist und Rochade-Maske

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) | 0;
  };
}

const rnd = makeRng(0x5ca1ab1e);
const Z_PIECE_LO = new Int32Array(16 * 128);
const Z_PIECE_HI = new Int32Array(16 * 128);
const Z_CASTLE_LO = new Int32Array(16);
const Z_CASTLE_HI = new Int32Array(16);
const Z_EP_LO = new Int32Array(8);
const Z_EP_HI = new Int32Array(8);
for (let i = 0; i < Z_PIECE_LO.length; i++) { Z_PIECE_LO[i] = rnd(); Z_PIECE_HI[i] = rnd(); }
for (let i = 0; i < 16; i++) { Z_CASTLE_LO[i] = rnd(); Z_CASTLE_HI[i] = rnd(); }
for (let i = 0; i < 8; i++) { Z_EP_LO[i] = rnd(); Z_EP_HI[i] = rnd(); }
const Z_SIDE_LO = rnd();
const Z_SIDE_HI = rnd();

// Rochaderechte: 1 = Weiß kurz, 2 = Weiß lang, 4 = Schwarz kurz, 8 = Schwarz lang
const CASTLE_MASK = new Int8Array(128).fill(15);
CASTLE_MASK[4] = 12; CASTLE_MASK[0] = 13; CASTLE_MASK[7] = 14;
CASTLE_MASK[116] = 3; CASTLE_MASK[112] = 7; CASTLE_MASK[119] = 11;

// ------------------------------------------------------------ Stellung

export class Position {
  constructor() {
    this.b = new Int8Array(128);
    this.turn = WHITE;
    this.castle = 0;
    this.ep = -1;
    this.half = 0;
    this.full = 1;
    this.king = [-1, -1];
    this.lo = 0;
    this.hi = 0;
    this.mg = [0, 0];
    this.eg = [0, 0];
    this.phase = 0;
    this.cnt = new Int8Array(16);
    this.npm = [0, 0]; // Material ohne Bauern und König (für Nullzug-Schutz)
    // Rückgängig-Stapel
    this.sp = 0;
    this.cap = 256;
    this.uMove = new Int32Array(this.cap);
    this.uCaptured = new Int8Array(this.cap);
    this.uCastle = new Int8Array(this.cap);
    this.uEp = new Int16Array(this.cap);
    this.uHalf = new Int16Array(this.cap);
    this.uLo = new Int32Array(this.cap);
    this.uHi = new Int32Array(this.cap);
    // Schlüssel aller Stellungen seit dem Start (für Wiederholungen): Index = Halbzug ab Start
    this.hLo = new Int32Array(this.cap + 1);
    this.hHi = new Int32Array(this.cap + 1);
  }

  // ---------------------------------------------------------- Figuren setzen / nehmen

  put(s, p) {
    this.b[s] = p;
    const i = p * 128 + s;
    this.lo ^= Z_PIECE_LO[i];
    this.hi ^= Z_PIECE_HI[i];
    const c = p >> 3;
    const t = p & 7;
    this.mg[c] += PST_MG[i];
    this.eg[c] += PST_EG[i];
    this.phase += PHASE_WEIGHT[t];
    this.cnt[p]++;
    if (t === KING) this.king[c] = s;
    else if (t !== PAWN) this.npm[c] += VALUE[t];
  }

  take(s) {
    const p = this.b[s];
    this.b[s] = 0;
    const i = p * 128 + s;
    this.lo ^= Z_PIECE_LO[i];
    this.hi ^= Z_PIECE_HI[i];
    const c = p >> 3;
    const t = p & 7;
    this.mg[c] -= PST_MG[i];
    this.eg[c] -= PST_EG[i];
    this.phase -= PHASE_WEIGHT[t];
    this.cnt[p]--;
    if (t !== KING && t !== PAWN) this.npm[c] -= VALUE[t];
    return p;
  }

  grow() {
    const n = this.cap * 2;
    const g = (A, len) => { const B = new A.constructor(len); B.set(A); return B; };
    this.uMove = g(this.uMove, n); this.uCaptured = g(this.uCaptured, n); this.uCastle = g(this.uCastle, n);
    this.uEp = g(this.uEp, n); this.uHalf = g(this.uHalf, n); this.uLo = g(this.uLo, n); this.uHi = g(this.uHi, n);
    this.hLo = g(this.hLo, n + 1); this.hHi = g(this.hHi, n + 1);
    this.cap = n;
  }

  /** Setzt die Schlüssel für Zugrecht, Rochaderechte und en passant neu zusammen (nur beim Laden). */
  initKey() {
    if (this.turn === BLACK) { this.lo ^= Z_SIDE_LO; this.hi ^= Z_SIDE_HI; }
    this.lo ^= Z_CASTLE_LO[this.castle]; this.hi ^= Z_CASTLE_HI[this.castle];
    if (this.ep >= 0) { this.lo ^= Z_EP_LO[this.ep & 7]; this.hi ^= Z_EP_HI[this.ep & 7]; }
    this.sp = 0;
    this.hLo[0] = this.lo;
    this.hHi[0] = this.hi;
  }

  /** Halbzüge seit dem Start der Stellung (Länge des Verlaufs). */
  get ply() { return this.sp; }

  clone() {
    const p = new Position();
    p.b.set(this.b);
    p.turn = this.turn; p.castle = this.castle; p.ep = this.ep; p.half = this.half; p.full = this.full;
    p.king = this.king.slice(); p.lo = this.lo; p.hi = this.hi;
    p.mg = this.mg.slice(); p.eg = this.eg.slice(); p.phase = this.phase;
    p.cnt.set(this.cnt); p.npm = this.npm.slice();
    while (p.cap < this.cap) p.grow();
    p.sp = this.sp;
    for (const k of ['uMove', 'uCaptured', 'uCastle', 'uEp', 'uHalf', 'uLo', 'uHi']) p[k].set(this[k].subarray(0, this.sp));
    p.hLo.set(this.hLo.subarray(0, this.sp + 1));
    p.hHi.set(this.hHi.subarray(0, this.sp + 1));
    return p;
  }

  // ---------------------------------------------------------- FEN

  static fromFEN(fen) {
    const parts = String(fen).trim().split(/\s+/);
    if (parts.length < 4) throw new Error('FEN unvollständig');
    const pos = new Position();
    const rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error('FEN: acht Reihen erwartet');
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') { f += Number(ch); continue; }
        const idx = FEN_LETTERS.indexOf(ch);
        if (idx < 0 || f > 7) throw new Error('FEN: ungültiges Zeichen');
        pos.put((7 - r) * 16 + f, (idx % 6) + 1 + (idx >= 6 ? 8 : 0));
        f++;
      }
      if (f !== 8) throw new Error('FEN: Reihe hat nicht acht Felder');
    }
    if (pos.cnt[KING] !== 1 || pos.cnt[KING | 8] !== 1) throw new Error('FEN: jede Farbe braucht genau einen König');
    if (parts[1] !== 'w' && parts[1] !== 'b') throw new Error('FEN: Zugrecht');
    pos.turn = parts[1] === 'w' ? WHITE : BLACK;
    for (const ch of parts[2]) {
      const bit = { K: 1, Q: 2, k: 4, q: 8 }[ch];
      if (bit) pos.castle |= bit;
    }
    // Rechte nur behalten, wenn König und Turm wirklich auf ihren Feldern stehen
    const bd = pos.b;
    if (bd[4] !== (KING)) pos.castle &= ~3;
    if (bd[116] !== (KING | 8)) pos.castle &= ~12;
    if (bd[7] !== ROOK) pos.castle &= ~1;
    if (bd[0] !== ROOK) pos.castle &= ~2;
    if (bd[119] !== (ROOK | 8)) pos.castle &= ~4;
    if (bd[112] !== (ROOK | 8)) pos.castle &= ~8;
    for (let s = 0; s < 8; s++) {
      if ((bd[s] & 7) === PAWN || (bd[112 + s] & 7) === PAWN) throw new Error('FEN: Bauer auf der Grundreihe');
    }
    if (pos.isAttacked(pos.king[pos.turn ^ 1], pos.turn)) throw new Error('FEN: Der Gegner des Zugrechts steht im Schach');
    pos.half = Math.max(0, parseInt(parts[4] ?? '0', 10) || 0);
    pos.full = Math.max(1, parseInt(parts[5] ?? '1', 10) || 1);
    const e = parseSq(parts[3]);
    if (e >= 0) {
      const pushed = e + (pos.turn === WHITE ? -16 : 16);
      const rankOk = (e >> 4) === (pos.turn === WHITE ? 5 : 2);
      if (rankOk && bd[pushed] === (PAWN | ((pos.turn ^ 1) << 3)) && bd[e] === 0 && pos.hasLegalEp(e, pushed)) pos.ep = e;
    }
    pos.initKey();
    return pos;
  }

  toFEN() {
    const rows = [];
    for (let r = 7; r >= 0; r--) {
      let row = '';
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 16 + f];
        if (!p) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        row += FEN_LETTERS[(p & 7) - 1 + ((p >> 3) ? 6 : 0)];
      }
      if (empty) row += empty;
      rows.push(row);
    }
    const c = (this.castle & 1 ? 'K' : '') + (this.castle & 2 ? 'Q' : '') + (this.castle & 4 ? 'k' : '') + (this.castle & 8 ? 'q' : '');
    return rows.join('/') + ' ' + (this.turn === WHITE ? 'w' : 'b') + ' ' + (c || '-') + ' '
      + (this.ep >= 0 ? sqName(this.ep) : '-') + ' ' + this.half + ' ' + this.full;
  }

  // ---------------------------------------------------------- Angriffe

  /** Wird Feld s von einer Figur der Farbe `by` angegriffen? */
  isAttacked(s, by) {
    const b = this.b;
    const hi = by << 3;
    // Bauern: ein weißer Bauer auf x greift x+15 und x+17 an
    const pd = by === WHITE ? -16 : 16;
    let t = s + pd - 1;
    if (!(t & 0x88) && b[t] === (PAWN | hi)) return true;
    t = s + pd + 1;
    if (!(t & 0x88) && b[t] === (PAWN | hi)) return true;
    for (let i = 0; i < 8; i++) {
      t = s + KNIGHT_D[i];
      if (!(t & 0x88) && b[t] === (KNIGHT | hi)) return true;
      t = s + KING_D[i];
      if (!(t & 0x88) && b[t] === (KING | hi)) return true;
    }
    for (let i = 0; i < 4; i++) {
      let d = BISHOP_D[i];
      t = s + d;
      while (!(t & 0x88)) {
        const p = b[t];
        if (p) { if (p === (BISHOP | hi) || p === (QUEEN | hi)) return true; break; }
        t += d;
      }
      d = ROOK_D[i];
      t = s + d;
      while (!(t & 0x88)) {
        const p = b[t];
        if (p) { if (p === (ROOK | hi) || p === (QUEEN | hi)) return true; break; }
        t += d;
      }
    }
    return false;
  }

  inCheck() { return this.isAttacked(this.king[this.turn], this.turn ^ 1); }

  /** Gibt es für die Seite am Zug einen legalen en-passant-Schlag auf `epSq`? (Bauer des Gegners steht auf `pushed`.) */
  hasLegalEp(epSq, pushed) {
    const us = this.turn;
    const b = this.b;
    const mine = PAWN | (us << 3);
    const theirs = PAWN | ((us ^ 1) << 3);
    for (const d of [-1, 1]) {
      const s = pushed + d;
      if (s & 0x88 || b[s] !== mine) continue;
      b[s] = 0; b[pushed] = 0; b[epSq] = mine;
      const ok = !this.isAttacked(this.king[us], us ^ 1);
      b[epSq] = 0; b[pushed] = theirs; b[s] = mine;
      if (ok) return true;
    }
    return false;
  }

  // ---------------------------------------------------------- Zugerzeugung

  /**
   * Pseudolegale Züge (König kann im Schach bleiben). noisy = true: nur Schlagzüge und Umwandlungen
   * in eine Dame (für die Ruhesuche).
   */
  pseudo(noisy = false) {
    const out = [];
    const b = this.b;
    const us = this.turn;
    const them = us ^ 1;
    const dir = us === WHITE ? 16 : -16;
    const startRank = us === WHITE ? 1 : 6;
    const promoRank = us === WHITE ? 6 : 1;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s];
      if (!p || (p >> 3) !== us) continue;
      const t = p & 7;
      if (t === PAWN) {
        const rank = s >> 4;
        let to = s + dir;
        if (b[to] === 0) {
          if (rank === promoRank) {
            if (noisy) out.push(mkMove(s, to, QUEEN));
            else for (const pr of PROMOS) out.push(mkMove(s, to, pr));
          } else if (!noisy) {
            out.push(mkMove(s, to));
            if (rank === startRank && b[to + dir] === 0) out.push(mkMove(s, to + dir));
          }
        }
        for (const dd of [-1, 1]) {
          to = s + dir + dd;
          if (to & 0x88) continue;
          const q = b[to];
          if (q && (q >> 3) === them) {
            if (rank === promoRank) {
              if (noisy) out.push(mkMove(s, to, QUEEN));
              else for (const pr of PROMOS) out.push(mkMove(s, to, pr));
            } else out.push(mkMove(s, to));
          } else if (to === this.ep && q === 0) {
            out.push(mkMove(s, to));
          }
        }
      } else if (t === KNIGHT || t === KING) {
        const D = t === KNIGHT ? KNIGHT_D : KING_D;
        for (let i = 0; i < 8; i++) {
          const to = s + D[i];
          if (to & 0x88) continue;
          const q = b[to];
          if (q === 0) { if (!noisy) out.push(mkMove(s, to)); } else if ((q >> 3) === them) out.push(mkMove(s, to));
        }
        if (t === KING && !noisy) this.genCastles(s, out);
      } else {
        const start = t === ROOK ? 4 : 0;
        const end = t === BISHOP ? 4 : 8;
        for (let i = start; i < end; i++) {
          const d = i < 4 ? BISHOP_D[i] : ROOK_D[i - 4];
          let to = s + d;
          while (!(to & 0x88)) {
            const q = b[to];
            if (q === 0) { if (!noisy) out.push(mkMove(s, to)); } else {
              if ((q >> 3) === them) out.push(mkMove(s, to));
              break;
            }
            to += d;
          }
        }
      }
    }
    return out;
  }

  genCastles(s, out) {
    const b = this.b;
    const us = this.turn;
    const base = us === WHITE ? 0 : 112;
    if (s !== base + 4) return;
    const them = us ^ 1;
    const rook = ROOK | (us << 3);
    const kingSide = us === WHITE ? 1 : 4;
    const queenSide = us === WHITE ? 2 : 8;
    if (!(this.castle & (kingSide | queenSide))) return;
    if (this.isAttacked(s, them)) return;
    if ((this.castle & kingSide) && b[base + 7] === rook && b[base + 5] === 0 && b[base + 6] === 0
      && !this.isAttacked(base + 5, them)) out.push(mkMove(s, base + 6));
    if ((this.castle & queenSide) && b[base] === rook && b[base + 1] === 0 && b[base + 2] === 0 && b[base + 3] === 0
      && !this.isAttacked(base + 3, them)) out.push(mkMove(s, base + 2));
  }

  /** Alle legalen Züge der Seite am Zug. */
  legalMoves() {
    const ps = this.pseudo(false);
    const out = [];
    const us = this.turn;
    for (const m of ps) {
      this.make(m);
      if (!this.isAttacked(this.king[us], us ^ 1)) out.push(m);
      this.unmake();
    }
    return out;
  }

  hasLegalMove() {
    const us = this.turn;
    for (const m of this.pseudo(false)) {
      this.make(m);
      const ok = !this.isAttacked(this.king[us], us ^ 1);
      this.unmake();
      if (ok) return true;
    }
    return false;
  }

  // ---------------------------------------------------------- Ziehen und Zurücknehmen

  make(m) {
    if (this.sp >= this.cap) this.grow();
    const from = m & 127;
    const to = (m >> 7) & 127;
    const promo = m >> 14;
    const us = this.turn;
    const piece = this.b[from];
    const type = piece & 7;
    const sp = this.sp;
    let captured = this.b[to];
    let capSq = to;
    if (type === PAWN && to === this.ep && captured === 0) {
      capSq = to + (us === WHITE ? -16 : 16);
      captured = this.b[capSq];
    }
    this.uMove[sp] = m;
    this.uCaptured[sp] = captured;
    this.uCastle[sp] = this.castle;
    this.uEp[sp] = this.ep;
    this.uHalf[sp] = this.half;
    this.uLo[sp] = this.lo;
    this.uHi[sp] = this.hi;

    if (this.ep >= 0) { this.lo ^= Z_EP_LO[this.ep & 7]; this.hi ^= Z_EP_HI[this.ep & 7]; }
    if (captured) this.take(capSq);
    this.take(from);
    this.put(to, promo ? (promo | (us << 3)) : piece);
    if (type === KING && (to - from === 2 || from - to === 2)) {
      const rook = ROOK | (us << 3);
      if (to > from) { this.take(to + 1); this.put(to - 1, rook); } else { this.take(to - 2); this.put(to + 1, rook); }
    }
    const nc = this.castle & CASTLE_MASK[from] & CASTLE_MASK[to];
    if (nc !== this.castle) {
      this.lo ^= Z_CASTLE_LO[this.castle] ^ Z_CASTLE_LO[nc];
      this.hi ^= Z_CASTLE_HI[this.castle] ^ Z_CASTLE_HI[nc];
      this.castle = nc;
    }
    this.ep = -1;
    this.half = (type === PAWN || captured) ? 0 : this.half + 1;
    if (us === BLACK) this.full++;
    this.turn = us ^ 1;
    this.lo ^= Z_SIDE_LO; this.hi ^= Z_SIDE_HI;
    if (type === PAWN && (to - from === 32 || from - to === 32)) {
      const e = (from + to) >> 1;
      if (this.hasLegalEp(e, to)) {
        this.ep = e;
        this.lo ^= Z_EP_LO[e & 7]; this.hi ^= Z_EP_HI[e & 7];
      }
    }
    this.sp = sp + 1;
    this.hLo[this.sp] = this.lo;
    this.hHi[this.sp] = this.hi;
  }

  unmake() {
    const sp = --this.sp;
    const m = this.uMove[sp];
    const from = m & 127;
    const to = (m >> 7) & 127;
    const promo = m >> 14;
    const us = this.turn ^ 1;
    const captured = this.uCaptured[sp];
    const moved = this.b[to];
    const type = promo ? PAWN : (moved & 7);
    this.take(to);
    this.put(from, promo ? (PAWN | (us << 3)) : moved);
    if (captured) {
      let capSq = to;
      if (type === PAWN && to === this.uEp[sp]) capSq = to + (us === WHITE ? -16 : 16);
      this.put(capSq, captured);
    }
    if (type === KING && (to - from === 2 || from - to === 2)) {
      const rook = ROOK | (us << 3);
      if (to > from) { this.take(to - 1); this.put(to + 1, rook); } else { this.take(to + 1); this.put(to - 2, rook); }
    }
    this.castle = this.uCastle[sp];
    this.ep = this.uEp[sp];
    this.half = this.uHalf[sp];
    this.lo = this.uLo[sp];
    this.hi = this.uHi[sp];
    this.turn = us;
    if (us === BLACK) this.full--;
  }

  /** Nullzug für die Suche (Seite wechseln, en passant verfällt). */
  makeNull() {
    if (this.sp >= this.cap) this.grow();
    const sp = this.sp;
    this.uMove[sp] = 0;
    this.uCaptured[sp] = 0;
    this.uCastle[sp] = this.castle;
    this.uEp[sp] = this.ep;
    this.uHalf[sp] = this.half;
    this.uLo[sp] = this.lo;
    this.uHi[sp] = this.hi;
    if (this.ep >= 0) { this.lo ^= Z_EP_LO[this.ep & 7]; this.hi ^= Z_EP_HI[this.ep & 7]; }
    this.ep = -1;
    this.half++;
    this.turn ^= 1;
    this.lo ^= Z_SIDE_LO; this.hi ^= Z_SIDE_HI;
    this.sp = sp + 1;
    this.hLo[this.sp] = this.lo;
    this.hHi[this.sp] = this.hi;
  }

  unmakeNull() {
    const sp = --this.sp;
    this.ep = this.uEp[sp];
    this.half = this.uHalf[sp];
    this.lo = this.uLo[sp];
    this.hi = this.uHi[sp];
    this.turn ^= 1;
  }

  /** Spielt den legalen Zug von → nach (mit Umwandlungstyp) und gibt ihn zurück; null, wenn nicht legal. */
  findLegal(from, to, promo = 0) {
    for (const m of this.legalMoves()) {
      if (moveFrom(m) === from && moveTo(m) === to && movePromo(m) === promo) return m;
    }
    return null;
  }

  perft(depth) {
    if (depth === 0) return 1;
    const ms = this.legalMoves();
    if (depth === 1) return ms.length;
    let n = 0;
    for (const m of ms) {
      this.make(m);
      n += this.perft(depth - 1);
      this.unmake();
    }
    return n;
  }

  // ---------------------------------------------------------- Notation

  /** Deutsche SAN (K, D, T, L, S, x, +, #, O-O, =D) für den legalen Zug m in dieser Stellung. */
  san(m, legal = this.legalMoves()) {
    const from = moveFrom(m);
    const to = moveTo(m);
    const promo = movePromo(m);
    const piece = this.b[from];
    const t = piece & 7;
    let s;
    if (t === KING && (to - from === 2 || from - to === 2)) {
      s = to > from ? 'O-O' : 'O-O-O';
    } else {
      const capture = this.b[to] !== 0 || (t === PAWN && to === this.ep);
      if (t === PAWN) {
        s = (capture ? 'abcdefgh'[from & 7] + 'x' : '') + sqName(to) + (promo ? '=' + GERMAN_LETTER[promo] : '');
      } else {
        s = GERMAN_LETTER[t];
        const others = legal.filter((x) => moveTo(x) === to && moveFrom(x) !== from && this.b[moveFrom(x)] === piece);
        if (others.length) {
          const sameFile = others.some((x) => (moveFrom(x) & 7) === (from & 7));
          const sameRank = others.some((x) => (moveFrom(x) >> 4) === (from >> 4));
          if (!sameFile) s += 'abcdefgh'[from & 7];
          else if (!sameRank) s += (from >> 4) + 1;
          else s += sqName(from);
        }
        s += (capture ? 'x' : '') + sqName(to);
      }
    }
    this.make(m);
    if (this.inCheck()) s += this.hasLegalMove() ? '+' : '#';
    this.unmake();
    return s;
  }

  // ---------------------------------------------------------- Spielende und Remis

  /** Wie oft kam die aktuelle Stellung (inkl. jetzt) seit dem letzten Bauern-/Schlagzug vor? */
  repetitions() {
    let n = 1;
    const lo = this.lo;
    const hi = this.hi;
    const stop = Math.max(0, this.sp - this.half);
    for (let i = this.sp - 2; i >= stop; i -= 2) {
      if (this.hLo[i] === lo && this.hHi[i] === hi) n++;
    }
    return n;
  }

  /** Kein Matt mehr möglich (tote Stellung): K–K, K+Leichtfigur–K, nur gleichfarbige Läufer. */
  insufficientMaterial() {
    const c = this.cnt;
    if (c[PAWN] || c[PAWN | 8] || c[ROOK] || c[ROOK | 8] || c[QUEEN] || c[QUEEN | 8]) return false;
    const knights = c[KNIGHT] + c[KNIGHT | 8];
    const bishops = c[BISHOP] + c[BISHOP | 8];
    if (knights + bishops <= 1) return true;
    if (knights > 0) return false;
    return this.bishopsOnOneColor();
  }

  bishopsOnOneColor() {
    let seen = -1;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      if ((this.b[s] & 7) === BISHOP) {
        const col = ((s >> 4) + (s & 7)) & 1;
        if (seen < 0) seen = col; else if (seen !== col) return false;
      }
    }
    return true;
  }

  /**
   * Kann die Farbe `color` überhaupt noch matt setzen? Wird beim Ablauf der Zeit des Gegners gebraucht.
   * "Nein" heißt: nur König; oder König + eine Leichtfigur / nur gleichfarbige Läufer, und der
   * Gegner hat außer dem König nichts mehr, das er (zum Blockieren) mithelfen lassen könnte.
   */
  canMate(color) {
    const c = this.cnt;
    const o = color << 3;
    if (c[PAWN | o] || c[ROOK | o] || c[QUEEN | o]) return true;
    const knights = c[KNIGHT | o];
    const bishops = c[BISHOP | o];
    if (knights + bishops === 0) return false;
    const x = (color ^ 1) << 3;
    const bare = !(c[PAWN | x] || c[KNIGHT | x] || c[BISHOP | x] || c[ROOK | x] || c[QUEEN | x]);
    if (!bare) return true;
    if (knights + bishops === 1) return false;
    if (knights > 0) return true;
    // mehrere Läufer: nur wenn alle auf einer Feldfarbe stehen, reicht es nicht
    let seen = -1;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      if (this.b[s] === (BISHOP | o)) {
        const col = ((s >> 4) + (s & 7)) & 1;
        if (seen < 0) seen = col; else if (seen !== col) return true;
      }
    }
    return false;
  }

  /**
   * Prüft, ob die Partie in dieser Stellung zu Ende ist.
   * claim = true: dreifache Wiederholung und 50-Züge-Regel zählen automatisch.
   * Rückgabe: null oder { kind } mit 'mate' | 'stalemate' | 'insufficient' | 'repetition5' | 'moves75'
   * | 'repetition3' | 'moves50'.
   */
  gameEnd(claim) {
    if (!this.hasLegalMove()) return { kind: this.inCheck() ? 'mate' : 'stalemate' };
    if (this.insufficientMaterial()) return { kind: 'insufficient' };
    const reps = this.repetitions();
    if (reps >= 5) return { kind: 'repetition5' };
    if (this.half >= 150) return { kind: 'moves75' };
    if (claim) {
      if (reps >= 3) return { kind: 'repetition3' };
      if (this.half >= 100) return { kind: 'moves50' };
    }
    return null;
  }

  /** Material in Bauerneinheiten (Weiß minus Schwarz), ohne König. */
  materialDiff() {
    const v = [0, 1, 3, 3, 5, 9];
    let d = 0;
    for (let t = 1; t <= 5; t++) d += v[t] * (this.cnt[t] - this.cnt[t | 8]);
    return d;
  }
}

// ------------------------------------------------------------ Grundstellung mit Vorgabe

/**
 * FEN der Anfangsstellung. Mit `handicap` fehlt der Farbe `victim` zu Beginn eine Figur:
 * 'queen' (Dame), 'rook' / 'bishop' / 'knight' (die auf dem Damenflügel), 'pawn' (der f-Bauer).
 * Rochaderechte werden angepasst (fehlt der Damenflügel-Turm, entfällt die lange Rochade).
 */
export function startFen(handicap = 'none', victim = BLACK) {
  const rows = ['rnbqkbnr', 'pppppppp', '8', '8', '8', '8', 'PPPPPPPP', 'RNBQKBNR'].map((r) => (r === '8' ? '        ' : r).split(''));
  const back = victim === BLACK ? 0 : 7;
  const pawns = victim === BLACK ? 1 : 6;
  let castle = 'KQkq';
  const spot = { queen: [back, 3], rook: [back, 0], bishop: [back, 2], knight: [back, 1], pawn: [pawns, 5] }[handicap];
  if (spot) {
    rows[spot[0]][spot[1]] = ' ';
    if (handicap === 'rook') castle = castle.replace(victim === BLACK ? 'q' : 'Q', '');
  }
  const fenRows = rows.map((r) => r.join('').replace(/ +/g, (m) => String(m.length)));
  return fenRows.join('/') + ' w ' + (castle || '-') + ' - 0 1';
}
