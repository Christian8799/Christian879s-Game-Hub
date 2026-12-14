import { windowsFor, legalMoves, cloneState, applyMove } from './rules.js';

const wgt = (k) => Math.pow(8, k);
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

function sim(s, p, idx) {
  const t = cloneState(s);
  t.turn = p;
  applyMove(t, p, idx);
  return t;
}

function foes(s, p) {
  const res = [];
  for (let i = 0; i < s.n; i++) if (i !== p && !s.out[i]) res.push(i);
  return res;
}

function cellScore(s, p, idx, wins, cellWins) {
  let own = 0;
  let block = 0;
  for (const wi of cellWins[idx]) {
    let mine = 0;
    let theirs = 0;
    for (const c of wins[wi]) {
      const v = s.cells[c];
      if (v === p) mine++; else if (v >= 0) theirs++;
    }
    if (theirs === 0) own += wgt(mine + 1);
    else if (mine === 0) block += wgt(theirs) * 0.9;
  }
  return s.misere ? -own : own + block;
}

function easy(s, p, moves, rng) {
  if (!s.misere && rng() < 0.3) {
    for (const m of moves) if (sim(s, p, m).winner === p) return m;
  }
  return pick(moves, rng);
}

function medium(s, p, moves, rng, lookahead) {
  const others = foes(s, p);
  if (!s.misere) {
    for (const m of moves) if (sim(s, p, m).winner === p) return m;
    const blocks = moves.filter((m) => others.some((q) => sim(s, q, m).winner === q));
    if (blocks.length) return pick(blocks, rng);
  }
  let pool = moves;
  if (s.misere) {
    const safe = moves.filter((m) => sim(s, p, m).loser !== p);
    if (safe.length) pool = safe;
  } else if (lookahead && (s.gravity || moves.length <= 36)) {
    // keinen Zug machen, der dem Gegner sofort den Sieg schenkt
    const safe = pool.filter((m) => {
      const t = sim(s, p, m);
      if (t.over) return true;
      return !legalMoves(t).some((n) => others.some((q) => sim(t, q, n).winner === q));
    });
    if (safe.length) pool = safe;
  }
  const { wins, cellWins } = windowsFor(s.size, s.win);
  const mid = (s.size - 1) / 2;
  let best = -Infinity;
  let bests = [];
  for (const m of pool) {
    const dr = Math.abs(Math.floor(m / s.size) - mid);
    const dc = Math.abs((m % s.size) - mid);
    const sc = cellScore(s, p, m, wins, cellWins) - (dr + dc) * 0.01;
    if (sc > best + 1e-9) { best = sc; bests = [m]; } else if (Math.abs(sc - best) <= 1e-9) bests.push(m);
  }
  return pick(bests, rng);
}

/** Minimax mit Alpha-Beta und Zeitlimit für Duelle (2 Spieler). */
function hard(s, p, rng, budgetMs) {
  const q = foes(s, p)[0];
  const { wins, cellWins } = windowsFor(s.size, s.win);
  const deadline = Date.now() + budgetMs;
  const WIN = 1e9;
  const TIMEOUT = { timeout: true };
  let nodes = 0;

  const evalState = (t) => {
    let sc = 0;
    for (const w of wins) {
      let mine = 0;
      let theirs = 0;
      for (const c of w) { const v = t.cells[c]; if (v === p) mine++; else if (v === q) theirs++; }
      if (theirs === 0 && mine > 0) sc += wgt(mine);
      else if (mine === 0 && theirs > 0) sc -= wgt(theirs);
    }
    return t.misere ? -sc : sc;
  };

  const terminal = (t, ply) => {
    if (t.draw) return 0;
    if (t.misere && t.loser >= 0) return t.loser === p ? -(WIN - ply) : WIN - ply;
    return t.winner === p ? WIN - ply : -(WIN - ply);
  };

  const candidates = (t, who) => {
    let cand;
    if (t.gravity || t.size <= 3) {
      cand = legalMoves(t);
    } else {
      const near = new Set();
      let any = false;
      for (let i = 0; i < t.cells.length; i++) {
        if (t.cells[i] < 0) continue;
        any = true;
        const r = Math.floor(i / t.size);
        const c = i % t.size;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const rr = r + dr; const cc = c + dc;
            if (rr < 0 || rr >= t.size || cc < 0 || cc >= t.size) continue;
            if (t.cells[rr * t.size + cc] < 0) near.add(rr * t.size + cc);
          }
        }
      }
      if (!any) return [Math.floor(t.size / 2) * t.size + Math.floor(t.size / 2)];
      // Alles in der Nähe belegt? Dann auf alle freien Felder ausweichen.
      cand = near.size ? [...near] : legalMoves(t);
      const scored = cand.map((m) => [cellScore(t, who, m, wins, cellWins), m]);
      scored.sort((a, b) => b[0] - a[0]);
      cand = scored.slice(0, 12).map((x) => x[1]);
    }
    return cand;
  };

  const minimax = (t, depth, alpha, beta, ply) => {
    if ((++nodes & 255) === 0 && Date.now() > deadline) throw TIMEOUT;
    if (t.over) return terminal(t, ply);
    if (depth === 0) return evalState(t);
    const who = t.turn;
    const maximizing = who === p;
    let best = maximizing ? -Infinity : Infinity;
    for (const m of candidates(t, who)) {
      const n = cloneState(t);
      applyMove(n, who, m);
      const v = minimax(n, depth - 1, alpha, beta, ply + 1);
      if (maximizing) { if (v > best) best = v; if (best > alpha) alpha = best; } else { if (v < best) best = v; if (best < beta) beta = best; }
      if (alpha >= beta) break;
    }
    return best;
  };

  const root = candidates(s, p);
  let bestMoves = [root[0]];
  const empties = s.cells.reduce((a, v) => a + (v < 0 ? 1 : 0), 0);
  try {
    for (let depth = 1; depth <= 64; depth++) {
      if (s.maxMarks === 0 && depth > empties) break;
      let bestScore = -Infinity;
      let cur = [];
      for (const m of root) {
        const n = cloneState(s);
        applyMove(n, p, m);
        const v = n.over ? terminal(n, 1) : depth === 1 ? evalState(n) : minimax(n, depth - 1, -Infinity, Infinity, 1);
        if (v > bestScore) { bestScore = v; cur = [m]; } else if (v === bestScore) cur.push(m);
      }
      bestMoves = cur;
      if (bestScore >= WIN - 100) break;
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
  }
  return pick(bestMoves, rng);
}

/**
 * Wählt einen Zug für den Bot. Stufen: leicht (meist zufällig), mittel (Sieg/Block/Muster),
 * schwer (Minimax im Duell, mit mehr Vorausschau in Mehrspieler-Partien).
 */
export function chooseMove(engine, id, diff = 'mittel', opts = {}) {
  const rng = opts.rng || engine.rng || Math.random;
  const s = engine.s;
  const p = engine.seatIndex(id);
  const moves = legalMoves(s);
  let idx;
  const alive = s.out.filter((x) => !x).length;
  if (diff === 'leicht') idx = easy(s, p, moves, rng);
  else if (diff === 'schwer' && alive === 2) idx = hard(s, p, rng, opts.budgetMs ?? 350);
  else idx = medium(s, p, moves, rng, diff === 'schwer');
  return { t: 'place', r: Math.floor(idx / s.size), c: idx % s.size };
}
