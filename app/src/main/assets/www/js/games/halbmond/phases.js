// Die acht Mondphasen des Halbmond-Duells (0–7, im Kreis) und kleine Helfer dazu.

export const PHASE_COUNT = 8;

export const PHASE_NAMES = [
  'Neumond',
  'Zunehmende Sichel',
  'Erstes Viertel',
  'Zunehmender Mond',
  'Vollmond',
  'Abnehmender Mond',
  'Letztes Viertel',
  'Abnehmende Sichel',
];

/** Gegenüberliegende Phase: Zusammen ergeben beide Hälften einen vollen Mond. */
export const opposite = (p) => (p + 4) & 7;

/** Nächste Phase im Kreis (Phase 7 geht wieder in Phase 0 über). */
export const successor = (p) => (p + 1) & 7;

/** Vorherige Phase im Kreis. */
export const predecessor = (p) => (p + 7) & 7;

export const isPhase = (v) => Number.isInteger(v) && v >= 0 && v < PHASE_COUNT;
