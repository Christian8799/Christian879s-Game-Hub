// Schach – Bots in drei Stufen. Schach ist offene Information, die Bots dürfen den ganzen Zustand nutzen.
//   leicht:  Tiefe 1 mit Zufallsrauschen, schlägt freie Figuren, setzt Matt in 1, patzt gelegentlich
//   mittel:  Alpha-Beta, Tiefe 3, kurze Ruhesuche, Material + Figur-Feld-Tabellen
//   schwer:  iterative Vertiefung, Transpositionstabelle, Zugsortierung (MVV-LVA, Killer, Historie),
//            Nullzug, Schachverlängerung, Ruhesuche, erweiterte Bewertung, Zeitbudget (mindestens Tiefe 3)
// Die Suche arbeitet auf einer Kopie der Stellung und verändert die Engine nie.

import {
  WHITE, PAWN, BISHOP, ROOK, moveFrom, moveTo, movePromo, sqName, PROMO_CHARS,
} from './rules.js';
import { VALUE, PHASE_TOTAL } from './tables.js';

const INF = 32000;
const MATE = 30000;
const MAX_PLY = 64;
const EXACT = 1;
const LOWER = 2;
const UPPER = 3;

// ------------------------------------------------------------ Transpositionstabelle (gemeinsam genutzt)

const TT_SIZE = 1 << 17;
const TT_MASK = TT_SIZE - 1;
const ttLo = new Int32Array(TT_SIZE);
const ttHi = new Int32Array(TT_SIZE);
const ttMove = new Int32Array(TT_SIZE);
const ttScore = new Int16Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Uint8Array(TT_SIZE);

// ------------------------------------------------------------ Bewertung

const PASSED_BONUS = [0, 5, 10, 20, 35, 60, 100, 0];

/** Erweiterte Bewertung aus Sicht von Weiß: Läuferpaar, Bauernstruktur, Türme, Königssicherheit. */
function extras(pos, phase) {
  const b = pos.b;
  const wp = new Int32Array(10); // Bitmaske der Reihen mit weißen Bauern je Linie (Index = linie + 1)
  const bp = new Int32Array(10);
  const rooks = [];
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s];
    if (!p) continue;
    const t = p & 7;
    if (t === PAWN) {
      if (p >> 3) bp[(s & 7) + 1] |= 1 << (s >> 4); else wp[(s & 7) + 1] |= 1 << (s >> 4);
    } else if (t === ROOK) rooks.push(s);
  }
  let score = 0;
  if (pos.cnt[BISHOP] >= 2) score += 30;
  if (pos.cnt[BISHOP | 8] >= 2) score -= 30;
  const endgame = PHASE_TOTAL - phase;
  for (let f = 1; f <= 8; f++) {
    for (let r = 1; r <= 6; r++) {
      if (wp[f] & (1 << r)) {
        if (!wp[f - 1] && !wp[f + 1]) score -= 12;
        if (wp[f] & ((1 << r) - 1)) score -= 10; // zweiter Bauer auf der Linie (Doppelbauer)
        if (!(bp[f - 1] >> (r + 1)) && !(bp[f] >> (r + 1)) && !(bp[f + 1] >> (r + 1))) {
          score += PASSED_BONUS[r] + Math.round((PASSED_BONUS[r] * endgame) / 48);
        }
      }
      if (bp[f] & (1 << r)) {
        if (!bp[f - 1] && !bp[f + 1]) score += 12;
        if (bp[f] & ((1 << r) - 1)) score += 10;
        const low = (1 << r) - 1;
        if (!(wp[f - 1] & low) && !(wp[f] & low) && !(wp[f + 1] & low)) {
          const adv = 7 - r;
          score -= PASSED_BONUS[adv] + Math.round((PASSED_BONUS[adv] * endgame) / 48);
        }
      }
    }
  }
  for (const s of rooks) {
    const f = (s & 7) + 1;
    const white = !(b[s] >> 3);
    const own = white ? wp[f] : bp[f];
    const other = white ? bp[f] : wp[f];
    const bonus = !own ? (!other ? 15 : 8) : 0;
    score += white ? bonus : -bonus;
  }
  // Königssicherheit (nur im Mittelspiel von Gewicht): Bauernschild und offene Linien vor dem König
  let safety = 0;
  for (let c = 0; c < 2; c++) {
    const k = pos.king[c];
    const kf = (k & 7) + 1;
    const kr = k >> 4;
    const own = c ? bp : wp;
    let v = 0;
    for (let f = kf - 1; f <= kf + 1; f++) {
      if (f < 1 || f > 8) continue;
      const step = c ? -1 : 1;
      const r1 = kr + step;
      const r2 = kr + 2 * step;
      if (r1 >= 0 && r1 < 8 && (own[f] & (1 << r1))) v += 10;
      else if (r2 >= 0 && r2 < 8 && (own[f] & (1 << r2))) v += 5;
      if (!own[f]) v -= 15;
    }
    safety += c ? -v : v;
  }
  score += Math.round((safety * phase) / PHASE_TOTAL);
  return score;
}

/** Bewertung aus Sicht der Seite am Zug (Hundertstel-Bauern). */
export function evaluate(pos, extended) {
  const ph = Math.min(pos.phase, PHASE_TOTAL);
  const mg = pos.mg[0] - pos.mg[1];
  const eg = pos.eg[0] - pos.eg[1];
  let score = Math.round((mg * ph + eg * (PHASE_TOTAL - ph)) / PHASE_TOTAL);
  if (extended) score += extras(pos, ph);
  return (pos.turn === WHITE ? score : -score) + 8;
}

// ------------------------------------------------------------ Suche

const isCapture = (pos, m) => pos.b[moveTo(m)] !== 0 || ((pos.b[moveFrom(m)] & 7) === PAWN && moveTo(m) === pos.ep);

/**
 * Sucht den besten Zug. Optionen: maxDepth, minDepth (wird auch bei abgelaufener Zeit zu Ende gesucht),
 * budgetMs, extended (erweiterte Bewertung), full (TT, Nullzug, Verlängerung, LMR), qLimit (Tiefe der
 * Ruhesuche), now (Uhr, Standard Date.now), rng, spread (Zufallsauswahl unter gleich guten Zügen).
 * Rückgabe: { move, score, depth, nodes, moves } oder null, wenn es keinen legalen Zug gibt.
 */
export function search(root, o = {}) {
  const pos = root.clone();
  const now = o.now ?? Date.now;
  const minDepth = o.minDepth ?? 1;
  const maxDepth = Math.min(o.maxDepth ?? 64, MAX_PLY - 8);
  const budget = o.budgetMs ?? 300;
  const extended = !!o.extended;
  const full = !!o.full;
  const qLimit = o.qLimit ?? 6;
  const rng = o.rng ?? Math.random;
  const start = now();
  const deadline = start + budget;

  const killers = new Int32Array(MAX_PLY * 2);
  const history = new Int32Array(2 * 128 * 128);
  let nodes = 0;
  let stop = false;
  let completed = 0;
  let timeOff = false;

  const timeUp = () => !timeOff && completed >= minDepth && now() >= deadline;

  function orderScores(moves, ply, ttm) {
    const sc = new Int32Array(moves.length);
    const us = pos.turn;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      let s = 0;
      if (m === ttm) s = 1000000;
      else {
        const to = moveTo(m);
        const victim = pos.b[to] ? (pos.b[to] & 7) : ((pos.b[moveFrom(m)] & 7) === PAWN && to === pos.ep ? PAWN : 0);
        if (victim) s = 100000 + VALUE[victim] * 10 - (pos.b[moveFrom(m)] & 7);
        else if (movePromo(m)) s = 90000 + movePromo(m);
        else if (m === killers[ply * 2]) s = 80000;
        else if (m === killers[ply * 2 + 1]) s = 79000;
        else s = history[us * 16384 + moveFrom(m) * 128 + to];
        if (victim && movePromo(m)) s += 5000;
      }
      sc[i] = s;
    }
    return sc;
  }

  function pickBest(moves, sc, from) {
    let bi = from;
    for (let i = from + 1; i < moves.length; i++) if (sc[i] > sc[bi]) bi = i;
    if (bi !== from) {
      const m = moves[from]; moves[from] = moves[bi]; moves[bi] = m;
      const s = sc[from]; sc[from] = sc[bi]; sc[bi] = s;
    }
    return moves[from];
  }

  function quiesce(alpha, beta, ply, qd) {
    if ((++nodes & 1023) === 0 && timeUp()) stop = true;
    if (stop) return 0;
    const inChk = pos.inCheck();
    let best;
    if (inChk) {
      best = -MATE + ply;
      if (qd >= qLimit + 2 || ply >= MAX_PLY - 1) return evaluate(pos, extended);
    } else {
      best = evaluate(pos, extended);
      if (best >= beta || qd >= qLimit || ply >= MAX_PLY - 1) return best;
      if (best > alpha) alpha = best;
    }
    const moves = pos.pseudo(!inChk);
    const sc = orderScores(moves, ply, 0);
    const us = pos.turn;
    let legal = 0;
    for (let i = 0; i < moves.length; i++) {
      const m = pickBest(moves, sc, i);
      pos.make(m);
      if (pos.isAttacked(pos.king[us], us ^ 1)) { pos.unmake(); continue; }
      legal++;
      const score = -quiesce(-beta, -alpha, ply + 1, qd + 1);
      pos.unmake();
      if (stop) return 0;
      if (score > best) {
        best = score;
        if (score > alpha) { alpha = score; if (score >= beta) break; }
      }
    }
    if (inChk && legal === 0) return -MATE + ply;
    return best;
  }

  function negamax(depth, alpha, beta, ply, allowNull) {
    if ((++nodes & 1023) === 0 && timeUp()) stop = true;
    if (stop) return 0;
    const inChk = pos.inCheck();
    if (ply > 0) {
      if (pos.half >= 100 || pos.repetitions() >= 2 || pos.insufficientMaterial()) return 0;
      if (alpha < -MATE + ply) alpha = -MATE + ply;
      if (beta > MATE - ply - 1) beta = MATE - ply - 1;
      if (alpha >= beta) return alpha;
    }
    if (ply >= MAX_PLY - 1) return evaluate(pos, extended);
    if (inChk && full) depth++;
    if (depth <= 0) return quiesce(alpha, beta, ply, 0);
    const isPV = beta - alpha > 1;

    let ttm = 0;
    let idx = 0;
    if (full) {
      idx = pos.lo & TT_MASK;
      if (ttFlag[idx] && ttLo[idx] === pos.lo && ttHi[idx] === pos.hi) {
        ttm = ttMove[idx];
        if (ply > 0 && ttDepth[idx] >= depth) {
          let s = ttScore[idx];
          if (s > MATE - 100) s -= ply; else if (s < -MATE + 100) s += ply;
          const f = ttFlag[idx];
          if (f === EXACT || (f === LOWER && s >= beta) || (f === UPPER && s <= alpha)) return s;
        }
      }
    }

    const us = pos.turn;
    if (full && allowNull && !isPV && !inChk && depth >= 3 && pos.npm[us] > 0 && evaluate(pos, extended) >= beta) {
      pos.makeNull();
      const s = -negamax(depth - 3, -beta, -beta + 1, ply + 1, false);
      pos.unmakeNull();
      if (stop) return 0;
      if (s >= beta) return s >= MATE - 100 ? beta : s;
    }

    const moves = pos.pseudo(false);
    const sc = orderScores(moves, ply, ttm);
    const alpha0 = alpha;
    let best = -INF;
    let bestMove = 0;
    let legal = 0;
    for (let i = 0; i < moves.length; i++) {
      const m = pickBest(moves, sc, i);
      const capture = isCapture(pos, m);
      const from = moveFrom(m);
      const to = moveTo(m);
      pos.make(m);
      if (pos.isAttacked(pos.king[us], us ^ 1)) { pos.unmake(); continue; }
      legal++;
      const quiet = !capture && !movePromo(m);
      let score;
      if (legal === 1) {
        score = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
      } else {
        let r = 0;
        if (full && depth >= 3 && legal > 3 && quiet && !inChk && !pos.inCheck()) r = 1;
        score = -negamax(depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
        if (score > alpha && !stop && (r > 0 || score < beta)) score = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
      }
      pos.unmake();
      if (stop) return 0;
      if (score > best) {
        best = score;
        bestMove = m;
        if (score > alpha) {
          alpha = score;
          if (score >= beta) {
            if (quiet) {
              if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; }
              history[us * 16384 + from * 128 + to] += depth * depth;
            }
            break;
          }
        }
      }
    }
    if (legal === 0) return inChk ? -MATE + ply : 0;
    if (full) {
      let s = best;
      if (s > MATE - 100) s += ply; else if (s < -MATE + 100) s -= ply;
      ttLo[idx] = pos.lo; ttHi[idx] = pos.hi; ttMove[idx] = bestMove; ttScore[idx] = s;
      ttDepth[idx] = Math.min(depth, 100);
      ttFlag[idx] = best >= beta ? LOWER : (best > alpha0 ? EXACT : UPPER);
    }
    return best;
  }

  // ---------------- Wurzel
  let rootMoves = pos.legalMoves();
  if (!rootMoves.length) return null;
  if (rootMoves.length === 1) return { move: rootMoves[0], score: 0, depth: 0, nodes: 0, moves: rootMoves };

  let bestMove = rootMoves[0];
  let bestScore = 0;
  const us = pos.turn;

  function searchRoot(depth, window) {
    let alpha = window ? window[0] : -INF;
    const beta = window ? window[1] : INF;
    const scores = [];
    let iterBest = 0;
    let iterScore = -INF;
    for (let i = 0; i < rootMoves.length; i++) {
      const m = rootMoves[i];
      pos.make(m);
      let score;
      if (i === 0) score = -negamax(depth - 1, -beta, -alpha, 1, true);
      else {
        score = -negamax(depth - 1, -alpha - 1, -alpha, 1, true);
        if (score > alpha && !stop) score = -negamax(depth - 1, -beta, -alpha, 1, true);
      }
      pos.unmake();
      if (stop) return null;
      scores.push(score);
      if (score > iterScore) {
        iterScore = score;
        iterBest = m;
        if (score > alpha) alpha = score;
      }
    }
    return { move: iterBest, score: iterScore, scores };
  }

  for (let depth = 1; depth <= maxDepth; depth++) {
    const r = searchRoot(depth, null);
    if (!r) break;
    completed = depth;
    bestMove = r.move;
    bestScore = r.score;
    // beste Züge nach vorn (der beste zuerst), Rest in bisheriger Reihenfolge
    rootMoves = [bestMove, ...rootMoves.filter((m) => m !== bestMove)];
    if (Math.abs(bestScore) > MATE - 100 && depth >= MATE - Math.abs(bestScore)) break;
    if (completed >= minDepth && now() - start > budget * 0.45) break;
  }
  if (!completed) {
    // Zeit war schon bei Tiefe 1 vorbei: wenigstens einen guten Zug liefern
    completed = 1;
    stop = false;
    const r = searchRoot(1, null);
    if (r) { bestMove = r.move; bestScore = r.score; }
  }

  let chosen = bestMove;
  if (o.spread && completed >= 2) {
    // Auswahl unter (nahezu) gleich guten Zügen: alle Züge mit voller Fenstersuche bewerten
    stop = false;
    timeOff = true;
    const d = Math.max(2, Math.min(3, completed - 1));
    const scored = [];
    let top = -INF;
    for (const m of rootMoves) {
      pos.make(m);
      const s = -negamax(d - 1, -INF, INF, 1, true);
      pos.unmake();
      scored.push([m, s]);
      if (s > top) top = s;
    }
    const cands = scored.filter((x) => x[1] >= top - o.spread);
    if (cands.some((x) => x[0] === bestMove)) chosen = cands[Math.floor(rng() * cands.length)][0];
  }
  return { move: chosen, score: bestScore, depth: completed, nodes, moves: rootMoves, color: us };
}

// ------------------------------------------------------------ Stufen

const allowsMateIn1 = (pos, m) => {
  pos.make(m);
  let mate = false;
  for (const r of pos.legalMoves()) {
    pos.make(r);
    if (pos.inCheck() && !pos.hasLegalMove()) mate = true;
    pos.unmake();
    if (mate) break;
  }
  pos.unmake();
  return mate;
};

const givesMate = (pos, m) => {
  pos.make(m);
  const mate = pos.inCheck() && !pos.hasLegalMove();
  pos.unmake();
  return mate;
};

/** Stufe "leicht": Tiefe 1, schlägt freie Figuren, setzt Matt in 1, patzt gelegentlich. */
function chooseEasy(root, rng) {
  const pos = root.clone();
  const legal = pos.legalMoves();
  if (legal.length <= 1) return legal[0] ?? null;
  for (const m of legal) if (givesMate(pos, m)) return m;
  const us = pos.turn;
  const scored = legal.map((m) => {
    const from = moveFrom(m);
    const to = moveTo(m);
    const type = pos.b[from] & 7;
    const victim = pos.b[to] ? (pos.b[to] & 7) : (type === PAWN && to === pos.ep ? PAWN : 0);
    const promo = movePromo(m);
    pos.make(m);
    let s = (victim ? VALUE[victim] : 0) + (promo ? VALUE[promo] - 100 : 0);
    if (pos.isAttacked(to, us ^ 1)) s -= VALUE[promo || type] || 50;
    if (pos.inCheck()) s += 30;
    pos.unmake();
    return [m, s + (rng() - 0.5) * 160];
  });
  scored.sort((a, b) => b[1] - a[1]);
  const blunder = rng() < 0.12;
  const order = blunder ? scored.map((x) => x[0]).sort(() => rng() - 0.5) : scored.map((x) => x[0]);
  for (const m of order) if (!allowsMateIn1(pos, m)) return m;
  return order[0];
}

function toAction(m) {
  const a = { t: 'move', from: sqName(moveFrom(m)), to: sqName(moveTo(m)) };
  if (movePromo(m)) a.promo = PROMO_CHARS[movePromo(m)];
  return a;
}

/** Bewertung der Stellung aus Sicht der Farbe `color` (für Remisangebote). */
function scoreFor(pos, color, diff, opts) {
  const r = diff === 'schwer'
    ? search(pos, { minDepth: 2, maxDepth: 6, budgetMs: Math.min(opts.budgetMs ?? 700, 250), extended: true, full: true, now: opts.now, rng: opts.rng })
    : search(pos, { minDepth: 2, maxDepth: 2, extended: false, full: false, qLimit: 4, now: opts.now, rng: opts.rng });
  const s = r ? r.score : 0;
  return pos.turn === color ? s : -s;
}

/**
 * Wählt die Aktion eines Bots. Gibt immer eine gültige Aktion zurück, solange `id` in engine.awaiting() steht
 * (sonst null). Antwortet zuerst auf ein offenes Remisangebot; bietet selbst nie Remis an und gibt nie auf.
 */
export function chooseAction(engine, id, diff = 'mittel', opts = {}) {
  if (!engine.awaiting().includes(id)) return null;
  const seat = engine.seatIndex(id);
  const rng = opts.rng ?? engine.rng;
  const o = { ...opts, rng };
  const pos = engine.pos.clone();

  if (engine.offer && engine.offer.from !== seat) {
    const limit = diff === 'schwer' ? -100 : diff === 'mittel' ? -200 : -Infinity;
    if (limit === -Infinity) return { t: 'declineDraw' };
    const color = engine.colorOf(seat);
    return { t: scoreFor(pos, color, diff, o) <= limit ? 'acceptDraw' : 'declineDraw' };
  }

  let m = null;
  if (diff === 'leicht') {
    m = chooseEasy(pos, rng);
  } else if (diff === 'schwer') {
    const opening = pos.full <= 8;
    const r = search(pos, {
      minDepth: 3, maxDepth: 40, budgetMs: opts.budgetMs ?? 700, extended: true, full: true, qLimit: 8,
      now: opts.now, rng, spread: opening ? 15 : 0,
    });
    m = r ? r.move : null;
  } else {
    const r = search(pos, { minDepth: 3, maxDepth: 3, budgetMs: 400, extended: false, full: false, qLimit: 4, now: opts.now, rng, spread: pos.full <= 6 ? 6 : 0 });
    m = r ? r.move : null;
  }
  if (m === null) m = engine.legal()[0];
  return toAction(m);
}
