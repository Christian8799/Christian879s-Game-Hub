import { MuehleEngine } from './engine.js';
import { chooseMove } from './bot.js';
import { mountView } from './view.js';
import { defaultsOf, sanitizeBySchema } from '../schema.js';

const SCHEMA = [
  { key: 'diag', label: 'Diagonale Linien', type: 'bool', default: false, group: 'Spielfeld', help: 'Vier zusätzliche Linien über die Ecken, auch sie bilden Mühlen' },
  { key: 'stones', label: 'Steine pro Spieler', type: 'number', min: 3, max: 11, default: 9, group: 'Regeln', help: 'Klassisch sind 9 (mit Diagonalen 12, hier höchstens 11)' },
  { key: 'fly', label: 'Springen mit drei Steinen', type: 'bool', default: true, group: 'Regeln', help: 'Wer nur noch drei Steine hat, darf auf jedes freie Feld springen' },
  { key: 'protect', label: 'Steine in Mühlen sind geschützt', type: 'bool', default: true, group: 'Regeln', help: 'Gilt nicht, wenn alle Steine des Gegners in Mühlen stehen' },
  { key: 'drawAfter', label: 'Unentschieden nach Zügen ohne Mühle', type: 'number', min: 0, max: 100, step: 10, default: 0, unit: ' Züge', zeroLabel: 'aus', group: 'Regeln', help: 'Zählt erst nach dem Setzen. Dreimal dieselbe Stellung ist immer unentschieden.' },
  { key: 'first', label: 'Wer beginnt?', type: 'select', default: 'random', group: 'Ablauf', options: [{ value: 'random', label: 'Zufällig' }, { value: 'lobby', label: 'Der erste Platz' }] },
  { key: 'timer', label: 'Zugzeit', type: 'number', min: 0, max: 120, step: 5, default: 0, unit: ' s', zeroLabel: 'aus', group: 'Ablauf' },
  { key: 'onTimeout', label: 'Wenn die Zeit abläuft', type: 'select', default: 'random', group: 'Ablauf', show: (c) => c.timer > 0, options: [{ value: 'random', label: 'Zufälliger Zug' }, { value: 'forfeit', label: 'Spieler verliert' }] },
];

export default {
  id: 'muehle',
  name: 'Mühle',
  icon: '◎',
  tagline: 'Drei in einer Reihe – und der Gegner verliert Steine',
  schema: SCHEMA,
  defaults: () => defaultsOf(SCHEMA),
  sanitize: (input) => sanitizeBySchema(SCHEMA, input),
  players: () => ({ min: 2, max: 2 }),
  createEngine: (cfg, seats, rng, clock) => new MuehleEngine(cfg, seats, rng, clock),
  botAct: (engine, id, diff, opts) => chooseMove(engine, id, diff, opts),
  mount: mountView,
};
