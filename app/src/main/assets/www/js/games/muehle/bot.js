import { baseActions, legalActions, cloneState, applyAction, removable, topology, total } from './rules.js';

const WIN = 100000;
const CAPTURE_SLACK = 60;
const TIMEOUT = Symbol('timeout');
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

/** Stellungsbewertung aus Sicht von Spieler p: Steine, Mühlen, Zweierketten, Beweglichkeit. */
export function evaluate(s, p) {
  const q = 1 - p;
  const t = topology(s.diag);
  let score = 100 * (total(s, p) - total(s, q));
  let myMills = 0; let hisMills = 0; let myTwo = 0; let hisTwo = 0;
  for (const m of t.mills) {
    let a = 0; let b = 0; let e = 0;
    for (const x of m) {
      const v = s.pts[x];
      if (v === p) a++; else if (v === q) b++; else e++;
    }
    if (a === 3) myMills++;
    else if (b === 3) hisMills++;
    else if (a === 2 && e === 1) myTwo++;
    else if (b === 2 && e === 1) hisTwo++;
  }
  score += 18 * (myMills - hisMills) + 14 * (myTwo - hisTwo);
  let mine = 0; let his = 0;
  for (let i = 0; i < s.pts.length; i++) {
    const v = s.pts[i];
    if (v < 0) continue;
    for (const j of t.adj[i]) if (s.pts[j] < 0) { if (v === p) mine++; else his++; }
  }
  return score + 4 * (mine - his);
}

/** Alle ganzen Züge (Setzen/Ziehen samt Entfernen nach einer Mühle) als { a: erste Aktion, t: neue Stellung }. */
function expand(s) {
  const out = [];
  for (const a of baseActions(s)) {
    const t = cloneState(s);
    applyAction(t, a);
    if (t.pending && !t.over) {
      for (const r of removable(t, 1 - t.turn)) {
        const u = cloneState(t);
        applyAction(u, { t: 'remove', p: r });
        out.push({ a, t: u, cap: true });
      }
    } else {
      out.push({ a, t, cap: false });
    }
  }
  return out;
}

function negamax(s, depth, alpha, beta, ctx) {
  if (s.over) return s.draw ? 0 : -(WIN + depth); // der Verlierer ist am Zug
  if (depth === 0) return evaluate(s, s.turn);
  if (ctx.deadline && (++ctx.nodes & 127) === 0 && Date.now() > ctx.deadline) throw TIMEOUT;
  const kids = expand(s);
  kids.sort((x, y) => Number(y.cap) - Number(x.cap));
  let best = -Infinity;
  for (const k of kids) {
    const v = -negamax(k.t, depth - 1, -beta, -alpha, ctx);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/** Wählt per Suche (iterativ vertieft) die beste erste Aktion. */
function searchBest(s, maxDepth, budgetMs, rng) {
  let cands;
  if (s.pending) {
    cands = removable(s, 1 - s.turn).map((r) => {
      const t = cloneState(s);
      const a = { t: 'remove', p: r };
      applyAction(t, a);
      return { a, t };
    });
  } else {
    cands = expand(s);
  }
  const ctx = { nodes: 0, deadline: 0 };
  const deadline = budgetMs ? Date.now() + budgetMs : 0;
  let best = cands;
  for (let d = 1; d <= maxDepth; d++) {
    ctx.deadline = d === 1 ? 0 : deadline;
    const scores = [];
    try {
      for (const c of cands) scores.push(-negamax(c.t, d - 1, -Infinity, Infinity, ctx));
    } catch (e) {
      if (e !== TIMEOUT) throw e;
      break;
    }
    const top = Math.max(...scores);
    best = cands.filter((_, i) => scores[i] === top);
    if (top >= WIN - 100) break; // erzwungener Sieg gefunden
    // Ein Stein jetzt ist besser als vielleicht später: Mühlen bevorzugen, wenn sie nicht deutlich schlechter sind.
    const caps = cands.filter((c, i) => c.cap && scores[i] >= top - CAPTURE_SLACK);
    if (caps.length) best = caps;
  }
  return pick(best, rng).a;
}

function easy(s, rng) {
  const acts = legalActions(s);
  if (!s.pending && rng() < 0.35) {
    const mills = acts.filter((a) => { const t = cloneState(s); applyAction(t, a); return t.pending; });
    if (mills.length) return pick(mills, rng);
  }
  return pick(acts, rng);
}

/**
 * Wählt eine Aktion für den Bot. Stufen: leicht (meist zufällig, nimmt gern eine Mühle),
 * mittel (rechnet den Gegenzug mit), schwer (sucht mehrere Züge tief, zeitbegrenzt).
 */
export function chooseMove(engine, id, diff = 'mittel', opts = {}) {
  const rng = opts.rng || engine.rng || Math.random;
  const s = engine.s;
  if (diff === 'leicht') return easy(s, rng);
  if (diff === 'schwer') return searchBest(s, 8, opts.budgetMs ?? 350, rng);
  return searchBest(s, 2, 0, rng);
}
