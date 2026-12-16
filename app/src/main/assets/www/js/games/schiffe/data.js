// Daten für „Schiffe versenken“: Feldgrenzen, Standardflotten und das Einstellungs-Schema für den Host.

export const SIZE_MIN = 6;
export const SIZE_MAX = 14;

/** Anteil der Feldfläche, den die Flotte höchstens belegen darf. */
export const FILL_MAX = 0.35;

/** Längen der Standardflotten (absteigend sortiert). */
export const FLEETS = {
  classic: [5, 4, 3, 3, 2],
  small: [4, 3, 3, 2],
  large: [6, 5, 4, 4, 3, 3, 2, 2],
};

/** Schlüssel der Anzahl-Regler für die eigene Flotte: n1 = Schiffe der Länge 1 … n6 = Länge 6. */
export const CUSTOM_KEYS = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'];

const isCustom = (cfg) => cfg.fleet === 'custom';
const manual = (cfg) => cfg.placement === 'manual';

const customFields = CUSTOM_KEYS.map((key, i) => ({
  key,
  label: 'Schiffe der Länge ' + (i + 1),
  type: 'number',
  min: 0,
  max: 4,
  default: [0, 1, 2, 1, 1, 0][i],
  group: 'Spielfeld',
  show: isCustom,
}));

export const SCHEMA = [
  { key: 'size', label: 'Feldgröße', type: 'number', min: SIZE_MIN, max: SIZE_MAX, default: 10, group: 'Spielfeld', help: 'Kantenlänge des Quadrats. Passt die Flotte nicht, wird das Feld automatisch größer.' },
  {
    key: 'fleet', label: 'Flotte', type: 'select', default: 'classic', group: 'Spielfeld',
    options: [
      { value: 'classic', label: 'Klassisch (5, 4, 3, 3, 2)' },
      { value: 'small', label: 'Klein (4, 3, 3, 2)' },
      { value: 'large', label: 'Groß (6, 5, 4, 4, 3, 3, 2, 2)' },
      { value: 'custom', label: 'Eigene Flotte' },
    ],
  },
  ...customFields,
  { key: 'touch', label: 'Schiffe dürfen sich berühren', type: 'bool', default: false, group: 'Spielfeld', help: 'Auch schräg. Aus: Zwischen zwei Schiffen bleibt immer ein Feld Wasser.' },
  { key: 'players', label: 'Spieleranzahl', type: 'number', min: 2, max: 4, default: 2, group: 'Regeln', help: 'Bei mehr als zwei Spielern wählt man bei jedem Schuss, auf wessen Feld man schießt. Freie Plätze füllt der Host mit Bots.' },
  {
    key: 'shots', label: 'Schüsse pro Zug', type: 'select', default: 'one', group: 'Regeln',
    options: [
      { value: 'one', label: 'Ein Schuss' },
      { value: 'again', label: 'Nach Treffer nochmal' },
      { value: 'salvo', label: 'Salve (so viele Schüsse wie eigene Schiffe)' },
    ],
  },
  { key: 'sunkInfo', label: 'Versenkt wird gemeldet', type: 'bool', default: true, group: 'Regeln', help: 'Aus: Es gibt nur „Treffer“. Bei „Salve“ verrät die Zahl der Schüsse trotzdem, wie viele Schiffe der Gegner noch hat.' },
  { key: 'placement', label: 'Flotte platzieren', type: 'select', default: 'manual', group: 'Ablauf', options: [{ value: 'manual', label: 'Jeder selbst' }, { value: 'auto', label: 'Zufällig für alle' }] },
  { key: 'placeTime', label: 'Zeit zum Platzieren', type: 'number', min: 0, max: 300, step: 15, default: 0, unit: ' s', zeroLabel: 'unbegrenzt', group: 'Ablauf', show: manual, help: 'Wer bis dahin nicht bereit ist, wird zufällig platziert' },
  { key: 'first', label: 'Wer beginnt?', type: 'select', default: 'random', group: 'Ablauf', options: [{ value: 'random', label: 'Zufällig' }, { value: 'lobby', label: 'Der erste Platz' }] },
  { key: 'timer', label: 'Zeit pro Schuss', type: 'number', min: 0, max: 120, step: 5, default: 0, unit: ' s', zeroLabel: 'aus', group: 'Ablauf' },
  { key: 'onTimeout', label: 'Wenn die Zeit abläuft', type: 'select', default: 'random', group: 'Ablauf', show: (cfg) => cfg.timer > 0, options: [{ value: 'random', label: 'Zufälliger Schuss' }, { value: 'pass', label: 'Zug verfällt' }] },
];
