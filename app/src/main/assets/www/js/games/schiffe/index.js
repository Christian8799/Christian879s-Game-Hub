// Spiel-Definition „Schiffe versenken“: bindet Daten, Regeln, Engine, Bots und Ansicht für den Hub zusammen.

import { SchiffeEngine } from './engine.js';
import { chooseAction } from './bot.js';
import { mountView } from './view.js';
import { fitConfig } from './rules.js';
import { SCHEMA } from './data.js';
import { defaultsOf, sanitizeBySchema } from '../schema.js';

export default {
  id: 'schiffe',
  name: 'Schiffe versenken',
  icon: '⚓',
  tagline: 'Versteck deine Flotte und versenke die der anderen',
  schema: SCHEMA,
  defaults: () => defaultsOf(SCHEMA),
  // Die gemeinsame Bereinigung erwartet ein Objekt; jede andere Eingabe zählt als leer
  sanitize: (input) => fitConfig(sanitizeBySchema(SCHEMA, input !== null && typeof input === 'object' ? input : {})),
  players: (cfg) => ({ min: cfg.players, max: cfg.players }),
  createEngine: (cfg, seats, rng, clock) => new SchiffeEngine(cfg, seats, rng, clock),
  botAct: (engine, id, diff, opts) => chooseAction(engine, id, diff, opts),
  mount: mountView,
};
