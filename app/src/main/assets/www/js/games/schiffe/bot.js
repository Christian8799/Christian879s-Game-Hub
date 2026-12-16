import { autoPlace, ringCells } from './rules.js';

// Bots für Schiffe versenken. Sie sehen nur, was ein Spieler auch sieht: die Sicht engine.view(id)
// (Schussergebnisse, bei sunkInfo auch versenkte Schiffe) – nie die Flotten der Gegner.

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

/** Zustand eines Feldes aus der öffentlichen Sicht: '.' unbekannt, 'o' Wasser, 'x' Treffer, 's' Treffer auf versenktem Schiff. */
const at = (grid, r, c) => grid[r][c];

/** Alle Felder, auf die noch nicht geschossen wurde, als { i: Sitz, r, c }. */
function unknownCells(v, enemies) {
  const out = [];
  for (const i of enemies) {
    for (let r = 0; r < v.size; r++) {
      for (let c = 0; c < v.size; c++) if (at(v.fields[i].grid, r, c) === '.') out.push({ i, r, c });
    }
  }
  return out;
}

/** Noch unbekannte Felder, die eine bekannte Trefferreihe verlängern (oder neben einem einzelnen Treffer liegen). */
function followUps(grid, n) {
  const found = [];
  const add = (r, c) => { if (r >= 0 && c >= 0 && r < n && c < n && at(grid, r, c) === '.') found.push({ r, c }); };
  const hit = (r, c) => r >= 0 && c >= 0 && r < n && c < n && at(grid, r, c) === 'x';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!hit(r, c)) continue;
      const left = hit(r, c - 1);
      const right = hit(r, c + 1);
      const up = hit(r - 1, c);
      const down = hit(r + 1, c);
      if (!left && right) { let e = c; while (hit(r, e + 1)) e++; add(r, c - 1); add(r, e + 1); }
      if (!up && down) { let e = r; while (hit(e + 1, c)) e++; add(r - 1, c); add(e + 1, c); }
      if (!left && !right && !up && !down) { add(r - 1, c); add(r + 1, c); add(r, c - 1); add(r, c + 1); }
    }
  }
  return found;
}

/** Leicht: ein zufälliger lebender Gegner, darauf ein zufälliges noch nicht beschossenes Feld. */
function easy(v, enemies, rng) {
  const i = pick(enemies, rng);
  return pick(unknownCells(v, [i]), rng);
}

/**
 * Treffer-Gruppen (über Kanten zusammenhängend), neben denen kein unbekanntes Feld mehr liegt, sind komplett versenkt:
 * Jedes Schiff, das so einen Treffer enthält, hätte sonst noch ein unbekanntes Feld daneben. Das kann auch ein Mensch
 * ablesen, wenn „Versenkt“ nicht gemeldet wird. Ohne Berühren-Erlaubnis ist so eine Gruppe genau ein gerades Schiff.
 */
function enclosedHits(v, i) {
  const n = v.size;
  const grid = v.fields[i].grid;
  const seen = new Set();
  const cells = new Set();
  const ships = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (at(grid, r, c) !== 'x' || seen.has(r * n + c)) continue;
      const comp = [[r, c]];
      seen.add(r * n + c);
      let open = false;
      for (let k = 0; k < comp.length; k++) {
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const rr = comp[k][0] + dr;
          const cc = comp[k][1] + dc;
          if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
          if (at(grid, rr, cc) === '.') open = true;
          else if (at(grid, rr, cc) === 'x' && !seen.has(rr * n + cc)) { seen.add(rr * n + cc); comp.push([rr, cc]); }
        }
      }
      if (open) continue;
      for (const [rr, cc] of comp) cells.add(rr * n + cc);
      const rs = comp.map((x) => x[0]);
      const cs = comp.map((x) => x[1]);
      const flat = Math.min(...rs) === Math.max(...rs) ? 'h' : Math.min(...cs) === Math.max(...cs) ? 'v' : null;
      if (!v.touch && flat) ships.push({ r: Math.min(...rs), c: Math.min(...cs), len: comp.length, dir: flat });
    }
  }
  return { cells, ships };
}

/** Versenkte Schiffe auf dem Feld von Sitz i: gemeldet (sunkInfo) oder aus den Treffern erschlossen. */
const sunkShips = (v, i) => (v.sunkInfo ? v.fields[i].sunk : enclosedHits(v, i).ships);

/** Felder, die sicher kein Schiff enthalten: neben versenkten Schiffen, wenn Berühren verboten ist. */
function ringBlocked(v, i) {
  const set = new Set();
  if (v.touch) return set;
  for (const s of sunkShips(v, i)) for (const idx of ringCells(v.size, s)) set.add(idx);
  return set;
}

/** Mittel: Treffer verfolgen, sonst im Schachbrettmuster suchen (Felder neben versenkten Schiffen auslassen). */
function medium(v, enemies, rng) {
  const targets = [];
  for (const i of enemies) for (const f of followUps(v.fields[i].grid, v.size)) targets.push({ i, ...f });
  if (targets.length) return pick(targets, rng);
  const all = unknownCells(v, enemies);
  const rings = new Map(enemies.map((i) => [i, ringBlocked(v, i)]));
  const free = all.filter((x) => !rings.get(x.i).has(x.r * v.size + x.c));
  const base = free.length ? free : all;
  const checker = Math.min(...v.fleet) >= 2 ? base.filter((x) => (x.r + x.c) % 2 === 0) : [];
  return pick(checker.length ? checker : base, rng);
}

/** Längen der Schiffe, die auf dem Feld von Sitz i noch schwimmen können (ohne die versenkten). */
function remainingLens(v, i) {
  const lens = v.fleet.slice();
  for (const s of sunkShips(v, i)) {
    const k = lens.indexOf(s.len);
    if (k >= 0) lens.splice(k, 1);
  }
  return lens;
}

/** Die Treffer-Felder (x, s) unter den acht Nachbarfeldern des Feldes idx. */
function touchingHits(grid, n, idx) {
  const out = [];
  const r = Math.floor(idx / n);
  const c = idx % n;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr;
      const cc = c + dc;
      if ((dr || dc) && rr >= 0 && cc >= 0 && rr < n && cc < n && (at(grid, rr, cc) === 'x' || at(grid, rr, cc) === 's')) out.push(rr * n + cc);
    }
  }
  return out;
}

/**
 * Wahrscheinlichkeit je Feld, dass dort ein Schiff liegt: alle Lagen aller noch möglichen Schiffe, die zu den
 * bekannten Ergebnissen passen. Gibt es Treffer, zählen nur Lagen, die einen Treffer überdecken (je mehr, desto mehr Gewicht).
 * Das Ergebnis ist je Feld der erwartete Anteil eines Schiffs und damit zwischen verschiedenen Gegnern vergleichbar.
 */
function heat(v, i) {
  const n = v.size;
  const grid = v.fields[i].grid;
  const blocked = ringBlocked(v, i);
  const resolved = v.sunkInfo ? new Set() : enclosedHits(v, i).cells;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (at(grid, r, c) === 'o' || at(grid, r, c) === 's' || resolved.has(r * n + c)) blocked.add(r * n + c);
    }
  }
  const lens = remainingLens(v, i);
  const perLen = new Map();
  for (const len of lens) perLen.set(len, (perLen.get(len) || 0) + 1);
  const places = [];
  let anyHit = false;
  for (const [len, times] of perLen) {
    for (const dir of ['h', 'v']) {
      for (let r = 0; r <= (dir === 'v' ? n - len : n - 1); r++) {
        for (let c = 0; c <= (dir === 'h' ? n - len : n - 1); c++) {
          const cells = [];
          let hits = 0;
          let free = 0;
          let ok = true;
          for (let k = 0; k < len && ok; k++) {
            const rr = dir === 'h' ? r : r + k;
            const cc = dir === 'h' ? c + k : c;
            if (blocked.has(rr * n + cc)) ok = false;
            else {
              cells.push(rr * n + cc);
              if (at(grid, rr, cc) === 'x') hits++;
              else free++;
            }
          }
          // Ohne Berühren darf ein fremder Treffer nicht neben dem Schiff liegen: Treffer in der Nachbarschaft gehören zu diesem Schiff
          if (ok && !v.touch) ok = cells.every((idx) => touchingHits(grid, n, idx).every((h) => cells.includes(h)));
          // Eine Lage nur aus Treffern ist ein schon versenktes Schiff und gibt kein Ziel mehr her
          if (ok && free > 0) { places.push({ len, times, cells, hits }); if (hits) anyHit = true; }
        }
      }
    }
  }
  const usable = anyHit ? places.filter((p) => p.hits > 0) : places;
  const total = new Map();
  for (const p of usable) total.set(p.len, (total.get(p.len) || 0) + (anyHit ? 4 ** p.hits : 1));
  const heatMap = new Array(n * n).fill(0);
  for (const p of usable) {
    const share = (p.times * (anyHit ? 4 ** p.hits : 1)) / total.get(p.len);
    for (const idx of p.cells) heatMap[idx] += share;
  }
  return heatMap;
}

/** Schwer: das Feld mit der höchsten Trefferwahrscheinlichkeit (bei mehreren Gegnern über alle Felder hinweg). */
function hard(v, enemies, rng) {
  let best = -1;
  let cands = [];
  for (const i of enemies) {
    const map = heat(v, i);
    for (let r = 0; r < v.size; r++) {
      for (let c = 0; c < v.size; c++) {
        if (at(v.fields[i].grid, r, c) !== '.') continue;
        const p = map[r * v.size + c];
        if (p > best + 1e-9) { best = p; cands = [{ i, r, c }]; } else if (p > best - 1e-9) cands.push({ i, r, c });
      }
    }
  }
  return best > 0 ? pick(cands, rng) : pick(unknownCells(v, enemies), rng);
}

/**
 * Wählt die nächste Aktion des Bots "id": beim Platzieren eine zufällige gültige Flotte, im Kampf einen Schuss.
 * diff: 'leicht' | 'mittel' | 'schwer'. opts.rng ersetzt die Zufallsquelle der Engine (für Tests). Die Rechenzeit ist
 * auch bei 14 x 14 und vier Spielern klein (kein Suchverfahren), daher gibt es kein Zeitbudget (opts.budgetMs).
 */
export function chooseAction(engine, id, diff, opts = {}) {
  const rng = opts.rng ?? engine.rng;
  const v = engine.view(id);
  if (v.phase === 'place') return { t: 'ready', ships: autoPlace({ size: v.size, touch: v.touch, lens: v.fleet }, rng) };
  const enemies = v.seats.map((s, i) => i).filter((i) => i !== v.you && !v.seats[i].out);
  const shot = diff === 'leicht' ? easy(v, enemies, rng) : diff === 'schwer' ? hard(v, enemies, rng) : medium(v, enemies, rng);
  return { t: 'shoot', target: v.seats[shot.i].id, r: shot.r, c: shot.c };
}
