// Regeln für Stadt Land Fluss: Kategorien, Buchstabenziehung, Prüfung der Antworten und Punkte.
// Reiner Code ohne DOM und ohne Zufall/Uhr (Zufall kommt von außen), damit er sich gut testen lässt.
import { normalize, cleanAnswer } from './text.js';
import { dictKeyOf, isKnown } from './dict.js';

export const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
export const HARD_LETTERS = ['C', 'Q', 'X', 'Y'];
export const MAX_ANSWER = 30; // Zeichen pro Antwort (nach der Bereinigung)
export const MIN_ANSWER = 2; // normalisierte Zeichen, damit eine Antwort gültig ist
export const MAX_CATEGORIES = 12;
export const MAX_CATEGORY_NAME = 20;
export const MAX_CATEGORY_TEXT = 200;

export const CAT_SETS = {
  classic: ['Stadt', 'Land', 'Fluss', 'Name', 'Tier', 'Beruf'],
  extended: ['Stadt', 'Land', 'Fluss', 'Name', 'Tier', 'Beruf', 'Pflanze', 'Essen und Trinken', 'Gegenstand', 'Körperteil'],
  short: ['Stadt', 'Land', 'Fluss'],
};

export const POINTS = {
  classic: { solo: 20, ok: 10, dup: 5 },
  simple: { solo: 10, ok: 10, dup: 5 },
  flat: { solo: 1, ok: 1, dup: 1 },
};

/** Simulierte Schreibzeit der Bots pro Kategorie in ms (damit sie Menschen nicht sofort überholen). */
export const BOT_PACE = { leicht: 13000, mittel: 9500, schwer: 6500 };
export const BOT_MIN_MS = 8000;

// ------------------------------------------------------------ Kategorien

/** Bereinigt die Texteingabe für eigene Kategorien: höchstens 12, je ≤ 20 Zeichen, ohne Duplikate. */
export function cleanCategories(text) {
  const seen = new Set();
  const out = [];
  for (const part of String(text ?? '').split(',')) {
    const name = [...cleanAnswer(part)].slice(0, MAX_CATEGORY_NAME).join('').trim();
    const key = normalize(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= MAX_CATEGORIES) break;
  }
  while (out.join(', ').length > MAX_CATEGORY_TEXT) out.pop();
  return out;
}

/** Die Kategorienliste einer Konfiguration. Ist die eigene Liste leer, gelten die klassischen Kategorien. */
export function categoriesOf(cfg) {
  if (cfg.catSet === 'custom') {
    const list = cleanCategories(cfg.categories);
    return list.length ? list : CAT_SETS.classic.slice();
  }
  return (CAT_SETS[cfg.catSet] ?? CAT_SETS.classic).slice();
}

// ------------------------------------------------------------ Buchstaben

export const letterPool = (hard) => (hard ? LETTERS.slice() : LETTERS.filter((l) => !HARD_LETTERS.includes(l)));
export const maxRounds = (hard) => letterPool(hard).length;

/** Zieht einen noch nicht benutzten Buchstaben (null, wenn keiner mehr übrig ist). */
export function drawLetter(used, hard, rng) {
  const free = letterPool(hard).filter((l) => !used.includes(l));
  if (!free.length) return null;
  return free[Math.min(free.length - 1, Math.floor(rng() * free.length))];
}

// ------------------------------------------------------------ Antworten

/** Beginnt die Antwort (normalisiert) mit dem Buchstaben und ist sie lang genug? */
export function formallyValid(answer, letter) {
  const key = normalize(answer);
  return key.length >= MIN_ANSWER && key.startsWith(String(letter).toLowerCase());
}

/** Prüft eine Antwortliste aus einer Aktion (nicht vertrauenswürdig) und liefert bereinigte Antworten. */
export function checkAnswers(raw, count) {
  if (!Array.isArray(raw)) return { ok: false, error: 'Die Antworten fehlen.' };
  if (raw.length !== count) return { ok: false, error: 'Es müssen genau ' + count + ' Antworten sein.' };
  const answers = [];
  for (const a of raw) {
    if (typeof a !== 'string') return { ok: false, error: 'Antworten müssen Text sein.' };
    if (a.length > 4 * MAX_ANSWER) return { ok: false, error: 'Eine Antwort ist viel zu lang.' };
    const c = cleanAnswer(a);
    if ([...c].length > MAX_ANSWER) return { ok: false, error: 'Antworten dürfen höchstens ' + MAX_ANSWER + ' Zeichen lang sein.' };
    answers.push(c);
  }
  return { ok: true, answers };
}

/** Sind alle Felder ausgefüllt (für die Stopp-Regel „full“)? */
export const isFilled = (answers) => answers.length > 0 && answers.every((a) => cleanAnswer(a) !== '');

/** Strikte Mehrheit der anderen Spieler: bei 2 Spielern genügt 1 Zweifel, bei 3 braucht es 2, bei 4 ebenfalls 2. */
export const votesNeeded = (players) => Math.floor((players - 1) / 2) + 1;
export const isDoubted = (votes, players) => votes >= votesNeeded(players);

/**
 * Wertet eine Runde aus.
 *  answers[Sitz][Kategorie] bereinigte Texte, votes(kat, sitz) = Zahl der Zweifel (bei „auto“ immer 0),
 *  stoppedBy = Sitz, der Stopp gerufen hat (oder -1).
 * Ergebnis: rows[kat][sitz] = { text, status, known, flaggable, votes, pts }, bonus[sitz], totals[sitz].
 * Status: empty | invalid | dup | ok | solo
 */
export function evaluate({ answers, letter, categories, cfg, votes = () => 0, stoppedBy = -1 }) {
  const n = answers.length;
  const table = POINTS[cfg.scoring] ?? POINTS.classic;
  const rows = categories.map((name, c) => {
    const dictKey = dictKeyOf(name);
    const useDict = !!(cfg.dictionary && dictKey);
    const cells = answers.map((ans, p) => {
      const text = ans[c] ?? '';
      const key = normalize(text);
      const formal = key !== '' && formallyValid(text, letter);
      const known = formal && useDict && isKnown(dictKey, text);
      const v = cfg.validation === 'vote' ? votes(c, p) : 0;
      let valid = false;
      if (formal) valid = cfg.validation === 'auto' ? (!useDict || known) : (known || !isDoubted(v, n));
      return { text, key, status: key === '' ? 'empty' : valid ? 'valid' : 'invalid', known, flaggable: formal && !known, votes: v, pts: 0 };
    });
    const valid = cells.filter((x) => x.status === 'valid');
    for (const x of valid) {
      const same = valid.filter((y) => y.key === x.key).length;
      x.status = valid.length === 1 ? 'solo' : same === 1 ? 'ok' : 'dup';
      x.pts = table[x.status];
    }
    return cells;
  });
  const bonus = new Array(n).fill(0);
  if (stoppedBy >= 0 && cfg.stopBonus > 0 && rows.every((cells) => ['solo', 'ok', 'dup'].includes(cells[stoppedBy].status))) {
    bonus[stoppedBy] = cfg.stopBonus;
  }
  const totals = answers.map((_, p) => rows.reduce((sum, cells) => sum + cells[p].pts, 0) + bonus[p]);
  return { rows, bonus, totals };
}
