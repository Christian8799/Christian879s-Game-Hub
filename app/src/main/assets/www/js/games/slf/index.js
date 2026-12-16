// Stadt Land Fluss: Spiel-Definition für den Game Hub (ersetzt den Platzhalter).
import { SlfEngine } from './engine.js';
import { botAct } from './bot.js';
import { mountView } from './view.js';
import { SCHEMA, defaults, sanitize } from './options.js';

export default {
  id: 'slf',
  name: 'Stadt Land Fluss',
  icon: 'A',
  tagline: 'Zu jedem Buchstaben fällt dir etwas ein – schneller als die anderen',
  schema: SCHEMA,
  defaults,
  sanitize,
  players: (cfg) => ({ min: cfg.players, max: cfg.players }),
  createEngine: (cfg, seats, rng, clock) => new SlfEngine(cfg, seats, rng, clock),
  botAct: (engine, id, diff, opts) => botAct(engine, id, diff, opts),
  mount: mountView,
};
