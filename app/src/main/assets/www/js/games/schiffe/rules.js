import { FLEETS, CUSTOM_KEYS, FILL_MAX, SIZE_MAX } from './data.js';

// Regeln von „Schiffe versenken“ ohne Zufallsquelle und ohne DOM (läuft auch in Node).
// Ein Schiff ist { r, c, len, dir }: Startfeld (Zeile r, Spalte c), Länge, Richtung 'h' (nach rechts) oder 'v' (nach unten).

export const COLS = 'ABCDEFGHIJKLMN';
export const coordName = (r, c) => COLS[c] + (r + 1);

const sum = (a) => a.reduce((x, y) => x + y, 0);

/**
 * Längen der Flotte, absteigend. Eine Konfiguration kann statt der Flottenwahl direkt eine Längenliste
 * "lens" tragen (die Ansicht kennt nur diese Liste, nicht die Einstellungen).
 */
export function fleetOf(cfg) {
  if (Array.isArray(cfg.lens)) return cfg.lens.slice().sort((a, b) => b - a);
  if (cfg.fleet !== 'custom') return FLEETS[cfg.fleet].slice();
  const out = [];
  CUSTOM_KEYS.forEach((key, i) => {
    for (let k = 0; k < cfg[key]; k++) out.push(i + 1);
  });
  return out.sort((a, b) => b - a);
}

export function shipCells(ship) {
  const out = [];
  for (let i = 0; i < ship.len; i++) out.push(ship.dir === 'h' ? [ship.r, ship.c + i] : [ship.r + i, ship.c]);
  return out;
}

// ------------------------------------------------------------ Belegung und Prüfung

const emptyOcc = (n) => new Array(n * n).fill(-1);

function markOcc(occ, n, ship, k) {
  for (const [r, c] of shipCells(ship)) occ[r * n + c] = k;
}

/** Fehlertext, wenn das Schiff auf diese Belegung nicht passt, sonst null. */
function fitError(n, touch, occ, ship) {
  const cells = shipCells(ship);
  for (const [r, c] of cells) {
    if (r < 0 || c < 0 || r >= n || c >= n) return 'Ein Schiff liegt nicht ganz im Feld.';
    if (occ[r * n + c] !== -1) return 'Zwei Schiffe liegen übereinander.';
  }
  if (!touch) {
    for (const [r, c] of cells) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && cc >= 0 && rr < n && cc < n && occ[rr * n + cc] !== -1) return 'Schiffe dürfen sich nicht berühren.';
        }
      }
    }
  }
  return null;
}

/** Fehlertext, wenn "ship" neben den schon gesetzten Schiffen "placed" nicht liegen kann, sonst null. */
export function placeError(n, touch, placed, ship) {
  const occ = emptyOcc(n);
  placed.forEach((s, k) => markOcc(occ, n, s, k));
  return fitError(n, touch, occ, ship);
}

/**
 * Prüft eine vom Spieler gemeldete Flotte streng gegen die Konfiguration (Anzahl, Längen, Feldgrenzen,
 * Überlappung, Berührungsregel). Gibt { ok: true, ships } mit bereinigten Kopien zurück oder { ok: false, error }.
 */
export function checkFleet(cfg, ships) {
  const n = cfg.size;
  const fleet = fleetOf(cfg);
  if (!Array.isArray(ships) || ships.length !== fleet.length) return { ok: false, error: 'Die Flotte hat nicht die richtige Anzahl Schiffe.' };
  const norm = [];
  for (const s of ships) {
    const valid = s && typeof s === 'object' && Number.isInteger(s.r) && Number.isInteger(s.c) && Number.isInteger(s.len) && (s.dir === 'h' || s.dir === 'v');
    if (!valid) return { ok: false, error: 'Ungültiges Schiff.' };
    norm.push({ r: s.r, c: s.c, len: s.len, dir: s.dir });
  }
  const lens = norm.map((s) => s.len).sort((a, b) => b - a);
  if (lens.some((len, i) => len !== fleet[i])) return { ok: false, error: 'Die Schiffslängen passen nicht zur Flotte.' };
  const occ = emptyOcc(n);
  for (let k = 0; k < norm.length; k++) {
    const err = fitError(n, cfg.touch, occ, norm[k]);
    if (err) return { ok: false, error: err };
    markOcc(occ, n, norm[k], k);
  }
  return { ok: true, ships: norm };
}

// ------------------------------------------------------------ Automatisches Platzieren

const ATTEMPTS = 40;
const CHECK_BUDGET = 150000;

/** Ein zufälliger Versuch: jedes Schiff auf eine zufällige der noch möglichen Lagen. Gelingt nicht immer. */
function randomTry(n, touch, lens, rng) {
  const occ = emptyOcc(n);
  const ships = [];
  for (const len of lens) {
    const cands = [];
    for (const dir of ['h', 'v']) {
      const maxR = dir === 'v' ? n - len : n - 1;
      const maxC = dir === 'h' ? n - len : n - 1;
      for (let r = 0; r <= maxR; r++) {
        for (let c = 0; c <= maxC; c++) {
          const ship = { r, c, len, dir };
          if (!fitError(n, touch, occ, ship)) cands.push(ship);
        }
      }
    }
    if (!cands.length) return null;
    const ship = cands[Math.floor(rng() * cands.length)];
    markOcc(occ, n, ship, ships.length);
    ships.push(ship);
  }
  return ships;
}

/**
 * Feste, vollständige Suche (Backtracking in Zeilenreihenfolge, längste Schiffe zuerst).
 * Findet eine Lage, wenn es eine gibt und das Prüfbudget reicht; sonst null.
 */
function searchPlace(n, touch, lens, budget) {
  const occ = emptyOcc(n);
  const ships = [];
  let checks = 0;
  let aborted = false;
  const rec = (k, minPos) => {
    if (k === lens.length) return true;
    const len = lens[k];
    for (const dir of ['h', 'v']) {
      const maxR = dir === 'v' ? n - len : n - 1;
      const maxC = dir === 'h' ? n - len : n - 1;
      for (let r = 0; r <= maxR; r++) {
        for (let c = 0; c <= maxC; c++) {
          const pos = (dir === 'h' ? 0 : n * n) + r * n + c;
          // gleich lange Schiffe nur in aufsteigender Lage probieren (spart die Vertauschungen)
          if (k > 0 && len === lens[k - 1] && pos <= minPos) continue;
          if (++checks > budget) { aborted = true; return false; }
          const ship = { r, c, len, dir };
          if (fitError(n, touch, occ, ship)) continue;
          markOcc(occ, n, ship, k);
          ships.push(ship);
          if (rec(k + 1, pos)) return true;
          if (aborted) return false;
          ships.pop();
          markOcc(occ, n, ship, -1);
        }
      }
    }
    return false;
  };
  return rec(0, -1) ? ships : null;
}

/** Passt die Flotte (nach Größe, Flächenanteil und Berührungsregel) sicher aufs Feld? */
export function fleetFits(size, touch, lens) {
  if (sum(lens) > Math.floor(FILL_MAX * size * size)) return false;
  return searchPlace(size, touch, lens, CHECK_BUDGET) !== null;
}

/**
 * Platziert die ganze Flotte zufällig und gültig. Bei einer bereinigten Konfiguration gelingt das immer:
 * Erst zufällige Versuche, danach die feste Suche, die fleetFits() als möglich bestätigt hat.
 */
export function autoPlace(cfg, rng = Math.random) {
  const n = cfg.size;
  const lens = fleetOf(cfg);
  for (let a = 0; a < ATTEMPTS; a++) {
    const ships = randomTry(n, cfg.touch, lens, rng);
    if (ships) return ships;
  }
  const ships = searchPlace(n, cfg.touch, lens, CHECK_BUDGET);
  if (!ships) throw new Error('Die Flotte passt nicht aufs Feld.');
  return ships;
}

/**
 * Macht die Konfiguration spielbar: Hat die eigene Flotte kein Schiff, bekommt sie eins; passt die Flotte
 * nicht, wird erst das Feld größer, danach (nur bei der eigenen Flotte) werden die Schiffe weniger.
 */
export function fitConfig(input) {
  const cfg = { ...input };
  if (cfg.fleet === 'custom' && !CUSTOM_KEYS.some((k) => cfg[k] > 0)) cfg.n2 = 1;
  const fits = () => fleetFits(cfg.size, cfg.touch, fleetOf(cfg));
  while (cfg.size < SIZE_MAX && !fits()) cfg.size++;
  if (cfg.fleet === 'custom') {
    while (!fits()) {
      let worst = null;
      CUSTOM_KEYS.forEach((k, i) => {
        if (cfg[k] > 0 && (worst === null || cfg[k] * (i + 1) > cfg[worst] * (CUSTOM_KEYS.indexOf(worst) + 1))) worst = k;
      });
      cfg[worst]--;
    }
  }
  return cfg;
}

/** Die acht Nachbarfelder (und nur die) rund um ein Schiff, die im Feld liegen. */
export function ringCells(n, ship) {
  const own = new Set(shipCells(ship).map(([r, c]) => r * n + c));
  const ring = new Set();
  for (const [r, c] of shipCells(ship)) {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr;
        const cc = c + dc;
        const idx = rr * n + cc;
        if (rr >= 0 && cc >= 0 && rr < n && cc < n && !own.has(idx)) ring.add(idx);
      }
    }
  }
  return [...ring];
}
