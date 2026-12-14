// Reine Regeln für Tic Tac Toe in allen Varianten (Feldgröße, Reihenlänge, mehrere Spieler,
// Schwerkraft, Misère, begrenzte Steine). Kein DOM, kein Netzwerk - deshalb gut testbar.

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
const winCache = new Map();

/** Alle möglichen Reihen (Fenster) der Länge `win` auf einem size×size-Feld. */
export function windowsFor(size, win) {
  const key = size + 'x' + win;
  let hit = winCache.get(key);
  if (hit) return hit;
  const wins = [];
  const cellWins = Array.from({ length: size * size }, () => []);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      for (const [dr, dc] of DIRS) {
        const er = r + dr * (win - 1);
        const ec = c + dc * (win - 1);
        if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
        const w = [];
        for (let k = 0; k < win; k++) w.push((r + dr * k) * size + (c + dc * k));
        const wi = wins.length;
        wins.push(w);
        for (const i of w) cellWins[i].push(wi);
      }
    }
  }
  hit = { wins, cellWins };
  winCache.set(key, hit);
  return hit;
}

export function newState(cfg, n) {
  return {
    size: cfg.size,
    win: cfg.win,
    n,
    gravity: !!cfg.gravity,
    misere: !!cfg.misere,
    maxMarks: cfg.gravity ? 0 : (cfg.maxMarks | 0),
    cells: new Array(cfg.size * cfg.size).fill(-1),
    queues: Array.from({ length: n }, () => []),
    out: new Array(n).fill(false),
    turn: 0,
    moves: 0,
    over: false,
    winner: -1,
    loser: -1,
    draw: false,
    forfeit: false,
    line: null,
    last: -1,
    removed: -1,
  };
}

export function cloneState(s) {
  return {
    ...s,
    cells: s.cells.slice(),
    queues: s.maxMarks > 0 ? s.queues.map((q) => q.slice()) : s.queues,
    out: s.out.slice(),
  };
}

/** Felder, auf die gerade gezogen werden darf (bei Schwerkraft: das unterste freie Feld jeder Spalte). */
export function legalMoves(s) {
  const res = [];
  const { size, cells } = s;
  if (s.gravity) {
    for (let c = 0; c < size; c++) {
      for (let r = size - 1; r >= 0; r--) {
        if (cells[r * size + c] < 0) { res.push(r * size + c); break; }
      }
    }
  } else {
    for (let i = 0; i < cells.length; i++) if (cells[i] < 0) res.push(i);
  }
  return res;
}

export function landingRow(s, c) {
  for (let r = s.size - 1; r >= 0; r--) if (s.cells[r * s.size + c] < 0) return r;
  return -1;
}

/** Liefert die Felder einer Reihe (>= win) durch Feld idx, oder null. */
export function lineThrough(s, p, idx) {
  const { size, cells, win } = s;
  const r0 = Math.floor(idx / size);
  const c0 = idx % size;
  for (const [dr, dc] of DIRS) {
    const line = [idx];
    for (let k = 1; ; k++) {
      const r = r0 + dr * k; const c = c0 + dc * k;
      if (r < 0 || r >= size || c < 0 || c >= size || cells[r * size + c] !== p) break;
      line.push(r * size + c);
    }
    for (let k = 1; ; k++) {
      const r = r0 - dr * k; const c = c0 - dc * k;
      if (r < 0 || r >= size || c < 0 || c >= size || cells[r * size + c] !== p) break;
      line.push(r * size + c);
    }
    if (line.length >= win) return line;
  }
  return null;
}

function advance(s) {
  do { s.turn = (s.turn + 1) % s.n; } while (s.out[s.turn]);
}

export function drawLimit(s) {
  return Math.max(80, s.size * s.size * 3);
}

/** Setzt ein Zeichen von Spieler p auf Feld idx und wertet das Ergebnis aus (verändert s). */
export function applyMove(s, p, idx) {
  s.cells[idx] = p;
  s.moves++;
  s.last = idx;
  s.removed = -1;
  if (s.maxMarks > 0) {
    const q = s.queues[p];
    q.push(idx);
    if (q.length > s.maxMarks) {
      const old = q.shift();
      s.cells[old] = -1;
      s.removed = old;
    }
  }
  const line = lineThrough(s, p, idx);
  if (line) {
    s.over = true;
    s.line = line;
    if (s.misere) s.loser = p; else s.winner = p;
    return s;
  }
  const full = s.cells.indexOf(-1) < 0; // Feld voll: niemand kann mehr setzen
  if (full || s.moves >= drawLimit(s)) {
    s.over = true;
    s.draw = true;
    return s;
  }
  advance(s);
  return s;
}

/** Spieler p scheidet aus (z. B. Zeitüberschreitung). Bleibt nur einer übrig, gewinnt er. */
export function eliminate(s, p) {
  s.out[p] = true;
  const alive = [];
  for (let i = 0; i < s.n; i++) if (!s.out[i]) alive.push(i);
  if (alive.length <= 1) {
    s.over = true;
    s.forfeit = true;
    if (alive.length === 1) s.winner = alive[0]; else s.draw = true;
    return s;
  }
  if (s.turn === p) advance(s);
  return s;
}
