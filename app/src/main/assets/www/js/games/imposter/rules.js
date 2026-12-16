import { CATEGORIES, CUSTOM_CATEGORY, LEVEL_SETS, categoryById } from './words.js';
import { shuffle, pick } from '../../util.js';

// Reine Regel-Funktionen ohne Zustand (laufen auch in Node für die Tests).

/** Feste Zeiten (in Sekunden) für Phasen, die keine Einstellung haben. */
export const RESULT_SECONDS = 12; // Ergebnis einer Abstimmung bleibt sichtbar
export const GUESS_SECONDS = 30; // Zeit für den Wort-Tipp
export const MAX_HINT_LENGTH = 24;
export const MAX_GUESS_LENGTH = 30;

// ------------------------------------------------------------ Text vergleichen

/**
 * Vergleichsform eines Textes: klein, Umlaute als ae/oe/ue/ss, Akzente weg, nur a-z und 0-9.
 * "Fußball", "FUSSBALL" und "fuss-ball" sind danach gleich.
 */
export function norm(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/** Bearbeitungsabstand zweier Zeichenketten (Einfügen, Löschen, Ersetzen). */
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Stimmt der Tipp mit dem Wort überein? Gleich nach norm(); ab 6 Zeichen ist ein Tippfehler erlaubt. */
export function guessMatches(guess, word) {
  const g = norm(guess);
  const w = norm(word);
  if (!g || !w) return false;
  if (g === w) return true;
  return w.length >= 6 && Math.abs(g.length - w.length) <= 1 && levenshtein(g, w) <= 1;
}

/**
 * Steckt das Wort im Hinweis? (beides schon durch norm() gegangen)
 * Lange Wörter zählen auch mitten im Hinweis ("Fußballplatz"), kurze nur am Anfang oder Ende
 * ("Hundehütte", "Schäferhund"), damit "Reise" nicht wegen "Eis" abgelehnt wird. Sehr kurze Wörter nur bei Gleichheit.
 */
export function containsWord(hintNorm, wordNorm) {
  if (!wordNorm || !hintNorm) return false;
  if (hintNorm === wordNorm) return true;
  if (wordNorm.length >= 5) return hintNorm.includes(wordNorm);
  if (wordNorm.length >= 3) return hintNorm.startsWith(wordNorm) || hintNorm.endsWith(wordNorm);
  return false;
}

/** Alle Formen des Geheimworts, die in einem Hinweis nicht vorkommen dürfen (bei mehreren Wörtern auch die einzelnen Teile). */
export function forbiddenForms(word) {
  const forms = new Set([norm(word)]);
  const parts = String(word ?? '').split(/[\s-]+/);
  if (parts.length > 1) {
    for (const p of parts) if (norm(p).length >= 4) forms.add(norm(p));
  }
  forms.delete('');
  return [...forms];
}

export const leaksWord = (hint, word) => {
  const h = norm(hint);
  return forbiddenForms(word).some((f) => containsWord(h, f));
};

// ------------------------------------------------------------ Hinweise und Tipps prüfen

/** Prüft nur die Form: genau ein Wort aus Buchstaben, Ziffern und Bindestrichen. */
export function cleanHint(raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'Gib ein Wort ein.' };
  if (raw.length > 100) return { ok: false, error: 'Das ist zu lang. Ein Wort genügt.' };
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return { ok: false, error: 'Gib ein Wort ein.' };
  if (text.includes(' ')) return { ok: false, error: 'Bitte nur ein einziges Wort.' };
  if (text.length > MAX_HINT_LENGTH) return { ok: false, error: 'Das Wort ist zu lang (höchstens ' + MAX_HINT_LENGTH + ' Zeichen).' };
  if (!/^[\p{L}\p{N}-]+$/u.test(text) || !/[\p{L}\p{N}]/u.test(text)) {
    return { ok: false, error: 'Erlaubt sind nur Buchstaben, Ziffern und Bindestriche.' };
  }
  return { ok: true, text };
}

/** Form und Geheimwort: Die Regel gilt für alle Spieler gleich, sonst würde die Ablehnung den Imposter verraten. */
export function checkHint(raw, secretWord) {
  const c = cleanHint(raw);
  if (!c.ok) return c;
  if (leaksWord(c.text, secretWord)) return { ok: false, error: 'Das Lösungswort darfst du nicht nennen.', leak: true };
  return c;
}

/** Ein Tipp darf mehrere Wörter haben (eigene Wörter wie "Schwarzes Loch"). */
export function cleanGuess(raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'Gib ein Wort ein.' };
  if (raw.length > 100) return { ok: false, error: 'Das ist zu lang.' };
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return { ok: false, error: 'Gib ein Wort ein.' };
  if (text.length > MAX_GUESS_LENGTH) return { ok: false, error: 'Das ist zu lang (höchstens ' + MAX_GUESS_LENGTH + ' Zeichen).' };
  if (!/^[\p{L}\p{N} -]+$/u.test(text) || !/[\p{L}\p{N}]/u.test(text)) {
    return { ok: false, error: 'Erlaubt sind nur Buchstaben, Ziffern, Leerzeichen und Bindestriche.' };
  }
  return { ok: true, text };
}

// ------------------------------------------------------------ Wörter

/** Eigene Wörter: durch Komma, Semikolon oder Zeilenumbruch getrennt; bereinigt, ohne Doppelte. */
export function parseCustomWords(text) {
  const seen = new Set();
  const out = [];
  for (const part of String(text ?? '').split(/[,;\n]/)) {
    const w = part.replace(/[^\p{L}\p{N} -]/gu, '').replace(/\s+/g, ' ').replace(/^[\s-]+|[\s-]+$/g, '');
    if (w.length < 2 || w.length > MAX_HINT_LENGTH) continue;
    const n = norm(w);
    if (n.length < 2 || seen.has(n)) continue;
    seen.add(n);
    out.push(w);
  }
  return out;
}

export const MIN_CUSTOM_WORDS = 3;

/** Wählt das Geheimwort passend zur Einstellung. Kann ohne gültige eigene Wörter nicht scheitern (Rückfall auf alle Kategorien). */
export function pickSecret(cfg, rng = Math.random) {
  if (cfg.category === 'custom') {
    const list = parseCustomWords(cfg.customWords);
    if (list.length >= MIN_CUSTOM_WORDS) return { word: pick(list, rng), category: CUSTOM_CATEGORY, custom: true };
  }
  const levels = LEVEL_SETS[cfg.wordLevel] || LEVEL_SETS.all;
  const only = categoryById(cfg.category);
  const pool = [];
  for (const cat of only ? [only] : CATEGORIES) {
    for (const entry of cat.words) if (levels.includes(entry.level)) pool.push({ cat, entry });
  }
  const { cat, entry } = pick(pool, rng);
  return { word: entry.w, category: { id: cat.id, name: cat.name }, custom: false };
}

// ------------------------------------------------------------ Rollen

/** So viele Imposter sind bei n Sitzen erlaubt: mindestens 1, höchstens die Hälfte der Übrigen. */
export const maxImposters = (n) => Math.max(1, Math.floor((n - 1) / 2));

export const clampImposters = (wanted, n) => Math.max(1, Math.min(Math.floor(Number(wanted)) || 1, maxImposters(n)));

/** Zufällige Rollen: Liste 'crew' / 'imposter' je Sitz. */
export function assignRoles(n, k, rng = Math.random) {
  const roles = new Array(n).fill('crew');
  for (const i of shuffle(Array.from({ length: n }, (_, i) => i), rng).slice(0, k)) roles[i] = 'imposter';
  return roles;
}

// ------------------------------------------------------------ Abstimmung

/**
 * Wertet Stimmen aus. votes: je Sitz null (nicht abgestimmt), 'skip' oder Sitznummer des Ziels.
 * Gibt die Stimmen je Ziel und die Spitzenreiter zurück. Enthaltungen zählen für niemanden.
 */
export function tallyVotes(votes, alive) {
  const counts = new Map();
  let abstained = 0;
  for (let i = 0; i < votes.length; i++) {
    if (!alive[i]) continue;
    const v = votes[i];
    if (typeof v === 'number') counts.set(v, (counts.get(v) || 0) + 1);
    else abstained++;
  }
  let top = 0;
  for (const n of counts.values()) top = Math.max(top, n);
  const leaders = top > 0 ? [...counts].filter(([, n]) => n === top).map(([t]) => t).sort((a, b) => a - b) : [];
  return { counts, top, leaders, abstained };
}
