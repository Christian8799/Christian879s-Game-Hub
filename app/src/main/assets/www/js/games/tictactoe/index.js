import { TttEngine } from './engine.js';
import { chooseMove } from './bot.js';
import { mountView } from './view.js';
import { defaultsOf, sanitizeBySchema } from '../schema.js';

const SCHEMA = [
  { key: 'size', label: 'Spielfeld', type: 'number', min: 3, max: 12, default: 3, unit: ' × Felder', group: 'Spielfeld', help: 'Kantenlänge des quadratischen Feldes' },
  { key: 'win', label: 'Reihe zum Gewinnen', type: 'number', min: 3, max: (c) => Math.min(c.size, 8), default: 3, group: 'Regeln', unit: ' in Folge' },
  { key: 'players', label: 'Spieleranzahl', type: 'number', min: 2, max: 4, default: 2, group: 'Regeln', help: 'Freie Plätze füllt der Host mit Bots' },
  { key: 'gravity', label: 'Schwerkraft', type: 'bool', default: false, group: 'Regeln', help: 'Steine fallen nach unten, wie bei Vier gewinnt' },
  { key: 'misere', label: 'Misère: Wer eine Reihe legt, verliert', type: 'bool', default: false, group: 'Regeln' },
  { key: 'maxMarks', label: 'Steine pro Spieler', type: 'number', min: 0, max: 20, default: 0, zeroLabel: 'unbegrenzt', group: 'Regeln', help: 'Bei Überschreitung verschwindet der älteste Stein', show: (c) => !c.gravity },
  { key: 'first', label: 'Wer beginnt?', type: 'select', default: 'random', group: 'Ablauf', options: [{ value: 'random', label: 'Zufällig' }, { value: 'lobby', label: 'Der erste Platz' }] },
  { key: 'timer', label: 'Zugzeit', type: 'number', min: 0, max: 120, step: 5, default: 0, unit: ' s', zeroLabel: 'aus', group: 'Ablauf' },
  { key: 'onTimeout', label: 'Wenn die Zeit abläuft', type: 'select', default: 'random', group: 'Ablauf', show: (c) => c.timer > 0, options: [{ value: 'random', label: 'Zufälliger Zug' }, { value: 'forfeit', label: 'Spieler scheidet aus' }] },
  { key: 'symbols', label: 'Symbole', type: 'select', default: 'classic', group: 'Aussehen', options: [{ value: 'classic', label: 'Klassisch (✕ ○ △ □)' }, { value: 'emoji', label: 'Emoji' }] },
];

export default {
  id: 'tictactoe',
  name: 'Tic Tac Toe',
  icon: '✕○',
  tagline: 'Reihen legen – klassisch oder mit wilden Regeln',
  schema: SCHEMA,
  defaults: () => defaultsOf(SCHEMA),
  sanitize(input) {
    const cfg = sanitizeBySchema(SCHEMA, input);
    if (cfg.gravity) cfg.maxMarks = 0;
    else if (cfg.maxMarks > 0 && cfg.maxMarks < cfg.win) cfg.maxMarks = cfg.win;
    return cfg;
  },
  players: (cfg) => ({ min: cfg.players, max: cfg.players }),
  createEngine: (cfg, seats, rng, clock) => new TttEngine(cfg, seats, rng, clock),
  botAct: (engine, id, diff, opts) => chooseMove(engine, id, diff, opts),
  mount: mountView,
};
