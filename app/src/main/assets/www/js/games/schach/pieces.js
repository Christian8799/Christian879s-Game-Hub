// Schach – selbst gezeichnete Figuren als SVG (kein Unicode, keine fremden Grafiken).
// Jede Figur liegt in einer Zeichenfläche von 100 × 100. Farben kommen aus style.css
// (Klassen sc-pw = weiß, sc-pb = schwarz), die Form unterscheidet sich nur nach Figurentyp.

import { svg } from '../../ui.js';

const BASE = 'M22 90 L22 82 Q22 75 30 75 L70 75 Q78 75 78 82 L78 90 Z';

// Jede Figur: Hauptform(en) und feine Linien (Details), alles Pfade bzw. Kreise.
const SHAPES = {
  P: {
    body: [
      ['circle', { cx: 50, cy: 31, r: 13 }],
      ['path', { d: 'M41 44 L59 44 C59 56 66 62 69 75 L31 75 C34 62 41 56 41 44 Z' }],
      ['path', { d: BASE }],
    ],
    lines: ['M37 45 L63 45'],
  },
  R: {
    body: [
      ['path', { d: 'M26 32 V19 H38 V27 H44 V19 H56 V27 H62 V19 H74 V32 L66 40 V64 L72 75 H28 L34 64 V40 Z' }],
      ['path', { d: BASE }],
    ],
    lines: ['M30 32 H70', 'M35 64 H65'],
  },
  N: {
    body: [
      ['path', { d: 'M28 75 C28 62 34 54 42 46 L30 46 C24 46 20 42 22 36 L34 24 L38 11 L46 20 C52 14 62 16 68 26 C78 40 78 60 74 75 Z' }],
      ['path', { d: BASE }],
    ],
    lines: ['M44 36 C50 34 56 38 58 44'],
    dots: [[40, 30, 2.6]],
  },
  B: {
    body: [
      ['path', { d: 'M50 17 C63 27 68 37 64 47 C62 53 58 55 58 60 L67 67 L70 75 L30 75 L33 67 L42 60 C42 55 38 53 36 47 C32 37 37 27 50 17 Z' }],
      ['circle', { cx: 50, cy: 13, r: 5.5 }],
      ['path', { d: BASE }],
    ],
    lines: ['M44 42 L55 29', 'M40 61 H60'],
  },
  Q: {
    body: [
      ['path', { d: 'M26 75 L17 33 L26 53 L34 24 L42 51 L50 18 L58 51 L66 24 L74 53 L83 33 L74 75 Z' }],
      ['circle', { cx: 17, cy: 30, r: 5 }],
      ['circle', { cx: 34, cy: 21, r: 5 }],
      ['circle', { cx: 50, cy: 15, r: 5 }],
      ['circle', { cx: 66, cy: 21, r: 5 }],
      ['circle', { cx: 83, cy: 30, r: 5 }],
      ['path', { d: BASE }],
    ],
    lines: ['M28 66 H72'],
  },
  K: {
    body: [
      ['path', { d: 'M46 5 H54 V13 H62 V21 H54 V30 H46 V21 H38 V13 H46 Z' }],
      ['path', { d: 'M30 75 L24 52 C22 40 34 33 50 33 C66 33 78 40 76 52 L70 75 Z' }],
      ['path', { d: BASE }],
    ],
    lines: ['M28 62 H72', 'M50 33 V45'],
  },
};

export const PIECE_NAMES = { P: 'Bauer', N: 'Springer', B: 'Läufer', R: 'Turm', Q: 'Dame', K: 'König' };

/** Figur der Sicht ('wK', 'bp' …) als <g> in einer 100×100-Zeichenfläche. */
export function pieceGroup(code) {
  const white = code[0] === 'w';
  const type = code[1].toUpperCase();
  const def = SHAPES[type];
  const g = svg('g', { class: 'sc-piece ' + (white ? 'sc-pw' : 'sc-pb') + ' sc-t' + type });
  const body = svg('g', { class: 'sc-body' });
  for (const [tag, attrs] of def.body) body.append(svg(tag, attrs));
  g.append(body);
  const detail = svg('g', { class: 'sc-detail' });
  for (const d of def.lines || []) detail.append(svg('path', { d }));
  for (const [cx, cy, r] of def.dots || []) detail.append(svg('circle', { cx, cy, r }));
  g.append(detail);
  return g;
}

/** Kleine, eigenständige Figur (für geschlagene Figuren, Umwandlungsauswahl, Spielerfarbe). */
export function pieceIcon(code, cls = 'sc-mini') {
  return svg('svg', { viewBox: '0 0 100 100', class: cls, 'aria-hidden': 'true', focusable: 'false' }, pieceGroup(code));
}
