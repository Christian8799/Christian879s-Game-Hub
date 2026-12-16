import { ImposterEngine } from './engine.js';
import { chooseAction } from './bot.js';
import { mountView } from './view.js';
import { CATEGORIES } from './words.js';
import { MIN_CUSTOM_WORDS, maxImposters, parseCustomWords } from './rules.js';
import { defaultsOf, sanitizeBySchema } from '../schema.js';

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'Alle gemischt' },
  ...CATEGORIES.map((c) => ({ value: c.id, label: c.name })),
  { value: 'custom', label: 'Eigene Wörter' },
];

const SCHEMA = [
  { key: 'players', label: 'Spieleranzahl', type: 'number', min: 3, max: 10, default: 5, group: 'Spieler', help: 'Freie Plätze füllt der Host mit Bots' },

  { key: 'category', label: 'Kategorie', type: 'select', options: CATEGORY_OPTIONS, default: 'all', group: 'Wörter' },
  {
    key: 'wordLevel', label: 'Schwierigkeit der Wörter', type: 'select', default: 'all', group: 'Wörter',
    options: [{ value: 'all', label: 'Alle' }, { value: 'easy', label: 'Leicht' }, { value: 'hard', label: 'Schwer' }],
    show: (cfg) => cfg.category !== 'custom',
  },
  {
    key: 'customWords', label: 'Eigene Wörter', type: 'text', default: '', maxLength: 200, placeholder: 'Wort, Wort, Wort',
    group: 'Wörter', help: 'Durch Komma getrennt, mindestens ' + MIN_CUSTOM_WORDS + ' Wörter. Wähle danach die Kategorie „Eigene Wörter“.',
  },

  { key: 'imposters', label: 'Anzahl der Imposter', type: 'number', min: 1, max: (cfg) => Math.min(3, maxImposters(cfg.players)), default: 1, group: 'Rollen', help: 'Höchstens so viele, dass die Crew in der Überzahl bleibt' },
  { key: 'imposterKnowsCategory', label: 'Imposter kennen die Kategorie', type: 'bool', default: true, group: 'Rollen' },
  { key: 'imposterKnowEachOther', label: 'Imposter kennen einander', type: 'bool', default: true, group: 'Rollen', show: (cfg) => cfg.imposters > 1 },
  { key: 'imposterGuess', label: 'Entlarvter Imposter darf das Wort raten', type: 'bool', default: true, group: 'Rollen', help: 'Rät er richtig, gewinnen die Imposter doch noch' },
  { key: 'revealRole', label: 'Rolle des Rausgewählten aufdecken', type: 'bool', default: true, group: 'Rollen', help: 'Aus: Es heißt nur „raus“. Mit einem einzelnen Imposter verrät schon das Weiterspielen die Rolle.' },

  {
    key: 'hintMode', label: 'Hinweise', type: 'select', default: 'typed', group: 'Ablauf',
    options: [{ value: 'typed', label: 'Eintippen' }, { value: 'spoken', label: 'Laut sagen' }],
  },
  { key: 'hintRounds', label: 'Hinweise pro Spieler und Runde', type: 'number', min: 1, max: 3, default: 1, group: 'Ablauf' },
  { key: 'hintTime', label: 'Zeit pro Hinweis', type: 'number', min: 0, max: 120, step: 5, default: 30, unit: ' s', zeroLabel: 'unbegrenzt', group: 'Ablauf', help: 'Läuft die Zeit ab, wird der Hinweis übersprungen' },
  { key: 'discussTime', label: 'Diskussionszeit', type: 'number', min: 0, max: 300, step: 15, default: 60, unit: ' s', zeroLabel: 'keine Diskussion', group: 'Ablauf' },
  { key: 'voteTime', label: 'Zeit zum Abstimmen', type: 'number', min: 0, max: 120, step: 5, default: 45, unit: ' s', zeroLabel: 'unbegrenzt', group: 'Ablauf', help: 'Wer nicht abstimmt, enthält sich' },
  { key: 'allowSkip', label: 'Enthaltung erlauben', type: 'bool', default: true, group: 'Ablauf' },
  {
    key: 'tieRule', label: 'Bei Stimmengleichstand', type: 'select', default: 'none', group: 'Ablauf',
    options: [{ value: 'none', label: 'Niemand fliegt' }, { value: 'revote', label: 'Stichwahl' }, { value: 'all', label: 'Alle Gleichstehenden fliegen' }],
  },
  { key: 'cycles', label: 'Runden bis die Imposter gewinnen', type: 'number', min: 1, max: 5, default: 2, group: 'Ablauf', help: 'Eine Runde besteht aus Hinweisen und einer Abstimmung' },
];

/** Bereinigt die Einstellungen; zu wenige eigene Wörter fallen auf "Alle gemischt" zurück. */
function sanitize(input) {
  const cfg = sanitizeBySchema(SCHEMA, input);
  if (cfg.category === 'custom' && parseCustomWords(cfg.customWords).length < MIN_CUSTOM_WORDS) cfg.category = 'all';
  return cfg;
}

export default {
  id: 'imposter',
  name: 'Imposter',
  icon: '?',
  tagline: 'Finde den, der das geheime Wort nicht kennt',
  schema: SCHEMA,
  defaults: () => defaultsOf(SCHEMA),
  sanitize,
  players: (cfg) => ({ min: cfg.players, max: cfg.players }),
  createEngine: (cfg, seats, rng, clock) => new ImposterEngine(cfg, seats, rng, clock),
  botAct: (engine, id, diff, opts) => chooseAction(engine, id, diff, opts),
  mount: mountView,
};
