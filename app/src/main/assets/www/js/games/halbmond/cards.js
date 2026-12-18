// Gezeichnete Karten des Halbmond-Duells: die acht Mondphasen als SVG (alles selbst gezeichnet),
// Kartenrücken, Besitzzeichen, Schild und Schloss. Die Farben kommen aus CSS-Variablen der Monatspalette.

import { svg } from '../../ui.js';
import { PHASE_NAMES } from './phases.js';

export const CARD_W = 60;
export const CARD_H = 72;

const R = 21;
const CX = 30;
const CY = 36;

/** Form des beleuchteten Teils für die Phasen mit Licht rechts (1–3); Neumond (0) und Vollmond (4) sind Sonderfälle. */
function litPath(phase) {
  const top = CY - R;
  const bottom = CY + R;
  const outer = 'M' + CX + ' ' + top + 'A' + R + ' ' + R + ' 0 0 1 ' + CX + ' ' + bottom;
  if (phase === 2) return outer + 'Z';
  const rx = R * 0.5;
  // Sichel: Schattengrenze wölbt sich nach rechts (gegen den Uhrzeigersinn zurück), Dreiviertelmond: nach links
  return outer + 'A' + rx + ' ' + R + ' 0 0 ' + (phase === 1 ? 0 : 1) + ' ' + CX + ' ' + top + 'Z';
}

/** Der Mond einer Phase (Gruppe in 60 × 72 Einheiten). Phasen 5–7 sind die Spiegelbilder von 3–1. */
export function moonShape(phase) {
  const g = svg('g', { class: 'hm-moon' });
  g.append(svg('circle', { cx: CX, cy: CY, r: R, class: 'hm-dark' }));
  if (phase === 4) g.append(svg('circle', { cx: CX, cy: CY, r: R, class: 'hm-lit' }));
  else if (phase !== 0) {
    const lit = svg('path', { d: litPath(phase > 4 ? 8 - phase : phase), class: 'hm-lit' });
    if (phase > 4) lit.setAttribute('transform', 'translate(' + CX * 2 + ' 0) scale(-1 1)');
    g.append(lit);
  }
  g.append(svg('circle', { cx: CX, cy: CY, r: R, class: 'hm-rim' }));
  return g;
}

const MARKS = [
  () => svg('path', { d: 'M-5 -5L5 5M5 -5L-5 5' }),
  () => svg('circle', { cx: 0, cy: 0, r: 5.5 }),
];

/** Besitzzeichen: ✕ für Sitz 0, ○ für Sitz 1 (zusätzlich zur Farbe). */
export function ownerMark(owner) {
  return svg('g', { class: 'hm-mark s' + owner, transform: 'translate(11 11)' }, svg('circle', { r: 9, class: 'hm-markbg' }), MARKS[owner]());
}

export function shieldIcon() {
  return svg('path', { class: 'hm-shield', d: 'M46 52l6 2.5v6c0 4-3 6.5-6 8c-3-1.5-6-4-6-8v-6z' });
}

export function lockIcon(x, y) {
  return svg('g', { class: 'hm-lock', transform: 'translate(' + x + ' ' + y + ')' },
    svg('rect', { x: -7, y: -2, width: 14, height: 11, rx: 2 }),
    svg('path', { d: 'M-4 -2v-3a4 4 0 0 1 8 0v3', fill: 'none' }));
}

/** Eine Karte als Gruppe (Ursprung links oben). owner: Sitz-Index oder -1 (neutral). */
export function cardGroup(phase, owner, shield) {
  const cls = 'hm-card ' + (owner < 0 ? 'neutral' : 's' + owner);
  const g = svg('g', { class: cls });
  g.append(svg('rect', { x: 1.5, y: 1.5, width: CARD_W - 3, height: CARD_H - 3, rx: 8, class: 'hm-face' }), moonShape(phase));
  if (owner >= 0) g.append(ownerMark(owner));
  if (shield) g.append(shieldIcon());
  return g;
}

/** Eine Karte als eigenständiges SVG (Hand, Auswahl). */
export function cardSvg(phase, owner = -1, shield = false) {
  const el = svg('svg', { viewBox: '0 0 ' + CARD_W + ' ' + CARD_H, class: 'hm-cardsvg', role: 'img', 'aria-label': PHASE_NAMES[phase] }, cardGroup(phase, owner, shield));
  return el;
}

/** Kartenrücken (verdeckte Karte des Gegners oder Stapel). */
export function backSvg() {
  return svg('svg', { viewBox: '0 0 ' + CARD_W + ' ' + CARD_H, class: 'hm-cardsvg hm-backsvg', 'aria-hidden': 'true' },
    svg('rect', { x: 1.5, y: 1.5, width: CARD_W - 3, height: CARD_H - 3, rx: 8, class: 'hm-backface' }),
    svg('path', { class: 'hm-backmoon', d: 'M36 18a19 19 0 1 0 0 36a15 15 0 1 1 0-36z' }));
}
