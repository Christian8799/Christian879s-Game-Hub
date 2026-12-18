// Regelkern des Halbmond-Duells: Brettgraph, Punkte beim Legen (Phasenpaar, Vollmondpaar, Mondzyklus),
// Besitzwechsel durch Zyklen und die Prüfung einer Startstellung. Alles hier ist reine Logik ohne
// Zufall und ohne DOM; Engine, Bots und Ansicht (vorschau) benutzen dieselben Funktionen.
//
// Eine Karte auf dem Brett ist { phase: 0–7, owner: -1 | Sitz-Index, shield: boolean }.
// owner -1 heißt "neutral" (gehört niemandem).

import { opposite, successor, predecessor } from './phases.js';
import { shuffle } from '../../util.js';

export const MAX_SLOTS = 31; // Felder werden in Bitmasken (32 Bit) verwaltet

/** Baut aus Feldzahl und Verbindungen die Nachbarschaftsliste. */
export function makeTopology(n, links) {
  if (n > MAX_SLOTS) throw new Error('Zu viele Felder');
  const adj = Array.from({ length: n }, () => []);
  for (const [a, b] of links) { adj[a].push(b); adj[b].push(a); }
  for (const l of adj) l.sort((x, y) => x - y);
  return { n, adj };
}

/** Alle einfachen Pfade ab `slot` (ohne `slot` selbst), deren Phasen jeweils um `step` weiterlaufen. */
function walk(topo, ph, slot, firstPhase, step) {
  const out = [];
  const path = [];
  const rec = (cur, want, mask) => {
    for (const nb of topo.adj[cur]) {
      if (ph[nb] !== want || ((mask >>> nb) & 1)) continue;
      const m = mask | (1 << nb);
      path.push(nb);
      out.push({ path: path.slice(), mask: m });
      rec(nb, (want + step) & 7, m);
      path.pop();
    }
  };
  rec(slot, firstPhase, 1 << slot);
  return out;
}

function lexLess(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return a.length < b.length;
}

/**
 * Der längste Mondzyklus, zu dem eine neue Karte (Phase `phase` auf `slot`) gehört, oder null.
 * Ein Zyklus ist ein einfacher Pfad über benachbarte Felder, dessen Karten in Pfadrichtung jeweils
 * genau die nächste Phase zeigen (Phase 7 → 0, beliebig lang). Bei gleicher Länge gewinnt die
 * lexikographisch kleinste Feldliste (in aufsteigender Phasenrichtung gelesen).
 * @returns {{ len: number, slots: number[] } | null}
 */
export function bestCycle(topo, cards, slot, phase, cycleMin) {
  const ph = new Int8Array(topo.n).fill(-1);
  for (let i = 0; i < topo.n; i++) if (cards[i]) ph[i] = cards[i].phase;
  ph[slot] = phase;
  const bit = 1 << slot;
  const fwd = [{ path: [], mask: bit }, ...walk(topo, ph, slot, successor(phase), 1)];
  const bwd = [{ path: [], mask: bit }, ...walk(topo, ph, slot, predecessor(phase), -1)];
  let best = null;
  for (const f of fwd) {
    for (const b of bwd) {
      if (f.mask & b.mask & ~bit) continue;
      const len = f.path.length + b.path.length + 1;
      if (len < cycleMin || (best && len < best.len)) continue;
      const slots = b.path.slice().reverse().concat([slot], f.path);
      if (!best || len > best.len || lexLess(slots, best.slots)) best = { len, slots };
    }
  }
  return best;
}

/**
 * Bewertet das Legen einer Karte, ohne etwas zu verändern.
 * prm: { pairPhase, pairFull, cycleMin, pairBonus?, cycleBonus? }
 * Rückgabe: Paare, Vollmondpaare, Zyklus, Punkte und die Felder, die den Besitzer wechseln würden.
 */
export function evaluatePlay(topo, cards, slot, phase, player, prm) {
  const pairSlots = [];
  const fullSlots = [];
  for (const nb of topo.adj[slot]) {
    const c = cards[nb];
    if (!c) continue;
    if (c.phase === phase) pairSlots.push(nb);
    else if (c.phase === opposite(phase)) fullSlots.push(nb);
  }
  const bonus = prm.pairBonus || 0;
  const pairPts = pairSlots.length * (prm.pairPhase + bonus);
  const fullPts = fullSlots.length * (prm.pairFull + bonus);
  const cycle = bestCycle(topo, cards, slot, phase, prm.cycleMin);
  let cyclePts = 0;
  let takeover = [];
  if (cycle) {
    cyclePts = cycle.len + (prm.cycleBonus || 0);
    takeover = cycle.slots.filter((s) => s !== slot && cards[s].owner !== player && !cards[s].shield);
  }
  return { slot, phase, pairSlots, fullSlots, pairPts, fullPts, cycle, cyclePts, total: pairPts + fullPts + cyclePts, takeover };
}

/** Führt eine bewertete Karte aus: Karte legen, Zyklus-Karten übernehmen. */
export function applyPlay(cards, ev, player) {
  cards[ev.slot] = { phase: ev.phase, owner: player, shield: false };
  for (const s of ev.takeover) cards[s].owner = player;
}

export const cloneCards = (cards) => cards.map((c) => (c ? { phase: c.phase, owner: c.owner, shield: c.shield } : null));

export function freeSlots(cards) {
  const out = [];
  for (let i = 0; i < cards.length; i++) if (!cards[i]) out.push(i);
  return out;
}

/**
 * Felder, auf die `player` legen darf: freie Felder ohne Sperre des Gegners. Sind alle freien Felder
 * gesperrt, gelten die Sperren nicht (es muss immer ein Zug möglich sein).
 */
export function playableSlots(cards, locks, player) {
  const free = freeSlots(cards);
  const blocked = new Set();
  for (const l of locks) if (l.by !== player && l.left > 0) blocked.add(l.slot);
  const ok = free.filter((s) => !blocked.has(s));
  return ok.length ? ok : free;
}

export function countOwned(cards, player) {
  let n = 0;
  for (const c of cards) if (c && c.owner === player) n++;
  return n;
}

/** Punkte am Brettende: je eigener Karte ein Punkt (neutrale Karten zählen für niemanden). */
export function endBonus(cards, player) {
  return countOwned(cards, player);
}

const STRICT = { pairPhase: 1, pairFull: 1, cycleMin: 3 };

/** Bringt eine einzelne neutrale Karte auf `slot` ein Paar, Vollmondpaar oder einen Zyklus? */
function createsStartPoints(topo, cards, slot, phase) {
  return evaluatePlay(topo, cards, slot, phase, -1, STRICT).total > 0;
}

/** Ist die Startstellung punktefrei (keine Paare, Vollmondpaare oder Zyklen ab 3 unter den Karten)? */
export function isStartClean(topo, cards) {
  for (let s = 0; s < topo.n; s++) {
    if (cards[s] && createsStartPoints(topo, cards, s, cards[s].phase)) return false;
  }
  return true;
}

/**
 * Legt zufällige zusätzliche neutrale Karten auf freie Felder, bis `target` neutrale Karten liegen
 * (oder nichts mehr passt). Die Startstellung bleibt punktefrei. Zufall nur über `rng`.
 */
export function addNeutrals(topo, cards, target, rng) {
  let have = cards.filter((c) => c).length;
  const slots = shuffle(freeSlots(cards), rng);
  for (const s of slots) {
    if (have >= target) break;
    for (const phase of shuffle([0, 1, 2, 3, 4, 5, 6, 7], rng)) {
      if (createsStartPoints(topo, cards, s, phase)) continue;
      cards[s] = { phase, owner: -1, shield: false };
      have++;
      break;
    }
  }
  return cards;
}
