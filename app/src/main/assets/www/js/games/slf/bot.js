// Bots für Stadt Land Fluss. Sie kennen nur Kategorie, Buchstabe, das eingebaute Wörterbuch und – wie ein Mensch –
// die eigene Sicht (engine.view): Antworten anderer sehen sie erst in der Prüfphase. Eigene Kategorien ohne
// Wörterbuch können sie nicht beantworten (die Felder bleiben leer).
import { dictKeyOf, isKnown, wordsFor } from './dict.js';
import { LETTERS } from './rules.js';

const LEVELS = ['leicht', 'mittel', 'schwer'];
const FILL = { leicht: 0.4, mittel: 0.7, schwer: 0.95 }; // Anteil der Kategorien, zu denen der Bot etwas schreibt
const WRONG = { leicht: 0.15, mittel: 0.05, schwer: 0 }; // Anteil geschriebener Antworten mit Tippfehler/falschem Anfang
const POOL = { leicht: 2, mittel: 4, schwer: Infinity }; // aus den ersten n (häufigsten) Einträgen wird gewählt
const STOP = { leicht: 0, mittel: 0.5, schwer: 1 }; // Wahrscheinlichkeit, nach dem Ausfüllen „Stopp!“ zu rufen
const DOUBT = { leicht: 0.25, mittel: 0.55, schwer: 0.85 }; // Wahrscheinlichkeit, ein unbekanntes Wort anzuzweifeln

const pick = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

/** Macht aus einem Wort eine falsche Antwort: anderer Anfangsbuchstabe oder ein Buchstabe zu wenig. */
function spoil(word, letter, rng) {
  if (rng() < 0.5 || word.length < 4) {
    const other = pick(LETTERS.filter((l) => l !== letter), rng);
    return other + word.slice(1);
  }
  const i = 1 + Math.floor(rng() * (word.length - 2));
  return word.slice(0, i) + word.slice(i + 1);
}

/** Wählt zu einer Kategorie ein Wort (oder ''). */
function answerFor(category, letter, diff, rng) {
  const key = dictKeyOf(category);
  const list = key ? wordsFor(key, letter) : [];
  if (!list.length || rng() >= FILL[diff]) return '';
  const word = list[Math.floor(rng() * Math.min(list.length, POOL[diff]))];
  return WRONG[diff] > 0 && rng() < WRONG[diff] ? spoil(word, letter, rng) : word;
}

/** Füllt die Felder: schon Geschriebenes (z. B. vom Menschen, den der Bot ablöst) bleibt stehen. */
function plan(view, diff, rng) {
  return view.categories.map((cat, c) => view.answers[c] || answerFor(cat, view.letter, diff, rng));
}

/** Zweifel in der Prüfphase: nur Antworten, die der Bot nicht kennt – und nur bei Kategorien mit Wörterbuch. */
function doubts(view, id, diff, rng) {
  const flags = [];
  view.review.forEach((row, c) => {
    const key = dictKeyOf(row.cat);
    if (!key) return;
    row.cells.forEach((cell, q) => {
      if (view.seats[q].id === id || !cell.flaggable || isKnown(key, cell.text)) return;
      if (rng() < DOUBT[diff]) flags.push({ cat: c, who: view.seats[q].id });
    });
  });
  return flags;
}

/**
 * Liefert die nächste Aktion für den Sitz „id“ – immer eine gültige, solange er in engine.awaiting() steht.
 * diff: 'leicht' | 'mittel' | 'schwer'; opts: { rng, budgetMs } (die Bots rechnen nicht, ein Zug dauert Mikrosekunden).
 */
export function botAct(engine, id, diff, opts = {}) {
  const rng = opts.rng ?? engine.rng;
  const level = LEVELS.includes(diff) ? diff : 'mittel';
  const v = engine.view(id);
  if (v.you < 0) return null;
  switch (v.phase) {
    case 'write': {
      const answers = plan(v, level, rng);
      const act = { t: 'submit', answers };
      const canStop = v.rules.stopRule === 'any' || answers.every((a) => a !== '');
      if (canStop && STOP[level] > 0 && rng() < STOP[level]) act.stop = true;
      return act;
    }
    case 'collect':
      return { t: 'submit', answers: plan(v, level, rng) };
    case 'review':
      return { t: 'done', flags: doubts(v, id, level, rng) };
    case 'scores':
      return { t: 'next' };
    default:
      return null;
  }
}
