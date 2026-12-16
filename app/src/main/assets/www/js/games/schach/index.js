// Schach – Spiel-Definition für den Game Hub (Optionen, Engine, Bots, Ansicht).
import { SchachEngine } from './engine.js';
import { chooseAction } from './bot.js';
import { mountView } from './view.js';
import { defaultsOf, sanitizeBySchema } from '../schema.js';

const SCHEMA = [
  { key: 'colors', label: 'Farbverteilung', type: 'select', default: 'random', group: 'Partie', options: [{ value: 'random', label: 'Zufällig' }, { value: 'first', label: 'Der erste Platz spielt Weiß' }] },
  {
    key: 'handicap', label: 'Vorgabe', type: 'select', default: 'none', group: 'Partie',
    options: [
      { value: 'none', label: 'Keine' }, { value: 'queen', label: 'Dame' }, { value: 'rook', label: 'Turm (Damenflügel)' },
      { value: 'bishop', label: 'Läufer (Damenflügel)' }, { value: 'knight', label: 'Springer (Damenflügel)' }, { value: 'pawn', label: 'f-Bauer' },
    ],
    help: 'Dem Gegner der begünstigten Seite fehlt zu Beginn diese Figur',
  },
  { key: 'handicapFor', label: 'Wer bekommt die Vorgabe?', type: 'select', default: 'first', group: 'Partie', show: (c) => c.handicap !== 'none', options: [{ value: 'first', label: 'Der erste Platz' }, { value: 'second', label: 'Der zweite Platz' }] },
  { key: 'minutes', label: 'Bedenkzeit pro Spieler', type: 'number', min: 0, max: 60, step: 1, default: 0, unit: ' min', zeroLabel: 'ohne Uhr', group: 'Zeit', help: 'Wer die Zeit überschreitet, verliert – außer der Gegner kann gar nicht mehr matt setzen.' },
  { key: 'increment', label: 'Zeitgutschrift pro Zug', type: 'number', min: 0, max: 30, step: 1, default: 0, unit: ' s', zeroLabel: 'keine', group: 'Zeit', show: (c) => c.minutes > 0 },
  { key: 'autoDraw', label: 'Remis automatisch', type: 'bool', default: true, group: 'Regeln', help: 'Dreifache Stellungswiederholung und 50-Züge-Regel beenden die Partie sofort. Aus: nur fünffache Wiederholung und 75 Züge greifen von selbst.' },
  { key: 'drawOffers', label: 'Remisangebote erlaubt', type: 'bool', default: true, group: 'Regeln' },
  { key: 'hints', label: 'Zielfelder anzeigen', type: 'bool', default: true, group: 'Anzeige', help: 'Zeigt nach dem Antippen einer Figur, wohin sie ziehen darf' },
];

const sanitize = (input) => {
  const cfg = sanitizeBySchema(SCHEMA, input);
  if (cfg.minutes === 0) cfg.increment = 0;
  if (cfg.handicap === 'none') cfg.handicapFor = 'first';
  return cfg;
};

export default {
  id: 'schach',
  name: 'Schach',
  icon: '♞',
  tagline: 'Das Königsspiel – gegen Freunde oder den Bot',
  schema: SCHEMA,
  defaults: () => defaultsOf(SCHEMA),
  sanitize,
  players: () => ({ min: 2, max: 2 }),
  createEngine: (cfg, seats, rng, clock) => new SchachEngine(cfg, seats, rng, clock),
  botAct: (engine, id, diff, opts) => chooseAction(engine, id, diff, opts),
  mount: mountView,
};
