// Halbmond-Duell: Anmeldung des Spiels beim Hub (Schema, Engine, Bots, Ansicht).

import { HalbmondEngine } from './engine.js';
import { chooseAction } from './bot.js';
import { mountView } from './view.js';
import { SCHEMA, defaults, sanitize } from './config.js';

export default {
  id: 'halbmond',
  name: 'Halbmond-Duell',
  icon: '☾',
  tagline: 'Mondphasen-Kartenduell: Kombinationen legen, Zyklen klauen',
  schema: SCHEMA,
  defaults,
  sanitize,
  players: () => ({ min: 2, max: 2 }),
  createEngine: (cfg, seats, rng, clock) => new HalbmondEngine(cfg, seats, rng, clock),
  botAct: (engine, id, diff, opts) => chooseAction(engine, id, diff, opts),
  mount: mountView,
};
