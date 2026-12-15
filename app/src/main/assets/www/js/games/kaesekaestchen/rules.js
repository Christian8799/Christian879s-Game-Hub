// Käsekästchen: reine Spielregeln ohne Oberfläche.
// Linien: erst alle waagerechten ((rows+1) x cols), dann alle senkrechten (rows x (cols+1)).
// Wert einer Linie: -1 = frei, -2 = zu Beginn vorgegeben, sonst Index des Spielers, der sie gezogen hat.

export const FREE = -1;
export const PRE = -2;

const adjCache = new Map();

/** Für jede Linie die (ein oder zwei) angrenzenden Kästchen. Wird pro Feldgröße einmal berechnet. */
export function adjacency(rows, cols) {
  const key = rows + 'x' + cols;
  let adj = adjCache.get(key);
  if (adj) return adj;
  const nH = (rows + 1) * cols;
  adj = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c < cols; c++) {
      const out = [];
      if (r > 0) out.push((r - 1) * cols + c);
      if (r < rows) out.push(r * cols + c);
      adj.push(out);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const out = [];
      if (c > 0) out.push(r * cols + c - 1);
      if (c < cols) out.push(r * cols + c);
      adj.push(out);
    }
  }
  adj.nH = nH;
  adjCache.set(key, adj);
  return adj;
}

export const lineBoxes = (s, i) => adjacency(s.rows, s.cols)[i];

export function newState(cfg, n, rng = Math.random) {
  const { rows, cols } = cfg;
  const nH = (rows + 1) * cols;
  const nV = rows * (cols + 1);
  const s = {
    rows,
    cols,
    n,
    nH,
    extra: !!cfg.extraTurn,
    lines: new Array(nH + nV).fill(FREE),
    boxes: new Array(rows * cols).fill(-1),
    sides: new Array(rows * cols).fill(0),
    scores: new Array(n).fill(0),
    turn: 0,
    freeLeft: nH + nV,
    over: false,
    last: -1,
    lastBoxes: [],
    lastPlayer: -1,
    winners: [],
    draw: false,
  };
  prefill(s, cfg.prefill || 0, rng);
  return s;
}

/** Zufällige Striche vorgeben, ohne dass ein Kästchen mehr als zwei Seiten bekommt. */
function prefill(s, pct, rng) {
  const target = Math.floor((s.lines.length * pct) / 100);
  if (target <= 0) return;
  const order = s.lines.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let placed = 0;
  for (const i of order) {
    if (placed >= target) break;
    const bs = lineBoxes(s, i);
    if (bs.some((b) => s.sides[b] >= 2)) continue;
    s.lines[i] = PRE;
    s.freeLeft--;
    for (const b of bs) s.sides[b]++;
    placed++;
  }
}

export function legalMoves(s) {
  const out = [];
  for (let i = 0; i < s.lines.length; i++) if (s.lines[i] === FREE) out.push(i);
  return out;
}

export function cloneState(s) {
  return {
    ...s,
    lines: s.lines.slice(),
    boxes: s.boxes.slice(),
    sides: s.sides.slice(),
    scores: s.scores.slice(),
    lastBoxes: s.lastBoxes.slice(),
    winners: s.winners.slice(),
  };
}

export function finish(s) {
  s.over = true;
  const best = Math.max(...s.scores);
  s.winners = [];
  s.scores.forEach((v, i) => { if (v === best) s.winners.push(i); });
  s.draw = s.winners.length === s.n;
}

/** Spieler p zieht Linie i. Gibt die Zahl der dadurch geschlossenen Kästchen zurück. */
export function applyMove(s, p, i) {
  s.lines[i] = p;
  s.freeLeft--;
  const done = [];
  for (const b of lineBoxes(s, i)) {
    s.sides[b]++;
    if (s.sides[b] === 4) {
      s.boxes[b] = p;
      s.scores[p]++;
      done.push(b);
    }
  }
  s.last = i;
  s.lastBoxes = done;
  s.lastPlayer = p;
  if (s.freeLeft === 0) finish(s);
  else if (!(done.length > 0 && s.extra)) s.turn = (p + 1) % s.n;
  return done.length;
}
