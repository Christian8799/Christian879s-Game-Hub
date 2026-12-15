import { DabEngine } from './engine.js';
import { chooseMove } from './bot.js';
import { mountView } from './view.js';
import { defaultsOf, sanitizeBySchema } from '../schema.js';

const SCHEMA = [
  { key: 'cols', label: 'Kästchen nebeneinander', type: 'number', min: 2, max: 10, default: 5, group: 'Spielfeld' },
  { key: 'rows', label: 'Kästchen untereinander', type: 'number', min: 2, max: 10, default: 5, group: 'Spielfeld' },
  { key: 'prefill', label: 'Vorgegebene Striche', type: 'number', min: 0, max: 50, step: 10, default: 0, unit: ' %', zeroLabel: 'keine', group: 'Spielfeld', help: 'Zufällige Striche zu Beginn, die niemandem gehören' },
  { key: 'players', label: 'Spieleranzahl', type: 'number', min: 2, max: 4, default: 2, group: 'Regeln', help: 'Freie Plätze füllt der Host mit Bots' },
  { key: 'extraTurn', label: 'Wer ein Kästchen schließt, darf nochmal', type: 'bool', default: true, group: 'Regeln' },
  { key: 'first', label: 'Wer beginnt?', type: 'select', default: 'random', group: 'Ablauf', options: [{ value: 'random', label: 'Zufällig' }, { value: 'lobby', label: 'Der erste Platz' }] },
  { key: 'timer', label: 'Zugzeit', type: 'number', min: 0, max: 120, step: 5, default: 0, unit: ' s', zeroLabel: 'aus', group: 'Ablauf', help: 'Läuft die Zeit ab, wird ein zufälliger Strich gezogen' },
];

export default {
  id: 'kaesekaestchen',
  name: 'Käsekästchen',
  icon: '▦',
  tagline: 'Striche ziehen, Kästchen schließen, die meisten gewinnen',
  schema: SCHEMA,
  defaults: () => defaultsOf(SCHEMA),
  sanitize: (input) => sanitizeBySchema(SCHEMA, input),
  players: (cfg) => ({ min: cfg.players, max: cfg.players }),
  createEngine: (cfg, seats, rng, clock) => new DabEngine(cfg, seats, rng, clock),
  botAct: (engine, id, diff, opts) => chooseMove(engine, id, diff, opts),
  mount: mountView,
};
