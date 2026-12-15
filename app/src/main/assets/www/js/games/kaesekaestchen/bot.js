import { legalMoves, cloneState, applyMove, lineBoxes } from './rules.js';

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
const TIMEOUT = Symbol('timeout');

/** Schließt dieser Strich ein Kästchen (das schon drei Seiten hat)? */
const completes = (s, m) => lineBoxes(s, m).some((b) => s.sides[b] === 3);
/** Gibt dieser Strich dem Gegner ein Kästchen mit drei Seiten? */
const givesBox = (s, m) => lineBoxes(s, m).some((b) => s.sides[b] === 2);

/** Wie viele Kästchen der Nächste nach diesem Zug gierig einsammeln könnte. */
function giveaway(s, p, m) {
  const t = cloneState(s);
  applyMove(t, p, m);
  const q = (p + 1) % t.n;
  let n = 0;
  while (!t.over) {
    const c = legalMoves(t).find((x) => completes(t, x));
    if (c === undefined) break;
    n += applyMove(t, q, c);
  }
  return n;
}

function easy(s, moves, rng) {
  if (rng() < 0.35) {
    const caps = moves.filter((m) => completes(s, m));
    if (caps.length) return pick(caps, rng);
  }
  return pick(moves, rng);
}

/** Mittel: Kästchen nehmen, sonst keinen dritten Strich setzen, sonst das kleinste Opfer bringen. */
function medium(s, p, moves, rng) {
  const caps = moves.filter((m) => completes(s, m));
  if (caps.length) return pick(caps, rng);
  const safe = moves.filter((m) => !givesBox(s, m));
  if (safe.length) return pick(safe, rng);
  let best = Infinity;
  let cand = [];
  for (const m of moves) {
    const g = giveaway(s, p, m);
    if (g < best) { best = g; cand = [m]; } else if (g === best) cand.push(m);
  }
  return pick(cand, rng);
}

export const SOLVE_MAX = 18;

/**
 * Löst das Endspiel exakt (Minimax mit Zwischenspeicher über die Menge der gezogenen Linien).
 * Gibt { value, moves } mit allen besten Zügen zurück, oder null (zu viele Linien / Zeit abgelaufen).
 * value = Kästchen-Vorsprung des Spielers am Zug bei bestem Spiel beider Seiten (2 Spieler).
 */
export function solve(s, budgetMs = 300) {
  const F = legalMoves(s);
  const k = F.length;
  if (k === 0 || k > SOLVE_MAX) return null;
  const adj = F.map((i) => lineBoxes(s, i));
  const rem = s.sides.map((x) => 4 - x);
  const extra = s.extra;
  const full = (1 << k) - 1;
  const NONE = -32768;
  const memo = new Int16Array(1 << k).fill(NONE);
  const deadline = Date.now() + budgetMs;
  let nodes = 0;

  function f(mask) {
    if (mask === full) return 0;
    const m = memo[mask];
    if (m !== NONE) return m;
    if ((++nodes & 1023) === 0 && Date.now() > deadline) throw TIMEOUT;
    let best = -32767;
    for (let j = 0; j < k; j++) {
      if (mask & (1 << j)) continue;
      const v = step(mask, j);
      if (v > best) best = v;
    }
    memo[mask] = best;
    return best;
  }

  function step(mask, j) {
    let gain = 0;
    const bs = adj[j];
    for (let x = 0; x < bs.length; x++) if (--rem[bs[x]] === 0) gain++;
    const nxt = f(mask | (1 << j));
    for (let x = 0; x < bs.length; x++) rem[bs[x]]++;
    return extra && gain > 0 ? gain + nxt : gain - nxt;
  }

  try {
    let best = -32767;
    let moves = [];
    for (let j = 0; j < k; j++) {
      const v = step(0, j);
      if (v > best) { best = v; moves = [F[j]]; } else if (v === best) moves.push(F[j]);
    }
    return { value: best, moves };
  } catch (e) {
    if (e === TIMEOUT) return null;
    throw e;
  }
}

function hard(s, p, moves, rng, budgetMs) {
  if (s.n === 2) {
    const r = solve(s, budgetMs);
    if (r) return pick(r.moves, rng);
  }
  return medium(s, p, moves, rng);
}

/**
 * Wählt einen Strich für den Bot. Stufen: leicht (meist zufällig), mittel (Kästchen nehmen, keine
 * Geschenke machen), schwer (wie mittel, im Duell mit exakt gelöstem Endspiel).
 */
export function chooseMove(engine, id, diff = 'mittel', opts = {}) {
  const rng = opts.rng || engine.rng || Math.random;
  const s = engine.s;
  const p = engine.seatIndex(id);
  const moves = legalMoves(s);
  let i;
  if (diff === 'leicht') i = easy(s, moves, rng);
  else if (diff === 'schwer') i = hard(s, p, moves, rng, opts.budgetMs ?? 300);
  else i = medium(s, p, moves, rng);
  return { t: 'line', i };
}
