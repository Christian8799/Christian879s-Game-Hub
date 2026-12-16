// Einstellungen für Stadt Land Fluss (Schema für das Formular des Hosts) und ihre Bereinigung.
import { defaultsOf, sanitizeBySchema } from '../schema.js';
import { cleanCategories, maxRounds, MAX_CATEGORY_TEXT } from './rules.js';

export const SCHEMA = [
  { key: 'players', label: 'Spieleranzahl', type: 'number', min: 2, max: 10, default: 3, group: 'Spieler', help: 'Freie Plätze füllt der Host mit Bots' },
  { key: 'catSet', label: 'Kategorien', type: 'select', default: 'classic', group: 'Kategorien', options: [
    { value: 'classic', label: 'Klassisch (Stadt, Land, Fluss, Name, Tier, Beruf)' },
    { value: 'extended', label: 'Erweitert (10 Kategorien)' },
    { value: 'short', label: 'Kurz (Stadt, Land, Fluss)' },
    { value: 'custom', label: 'Eigene Kategorien' },
  ] },
  { key: 'categories', label: 'Eigene Kategorien', type: 'text', maxLength: MAX_CATEGORY_TEXT, default: '', placeholder: 'z. B. Stadt, Tier, Automarke', group: 'Kategorien', show: (cfg) => cfg.catSet === 'custom', help: 'Mit Komma trennen, bis zu 12. Leer: klassische Kategorien. Bots füllen nur Kategorien mit eingebautem Wörterbuch aus.' },
  { key: 'rounds', label: 'Runden', type: 'number', min: 1, max: (cfg) => maxRounds(cfg.hardLetters), default: 5, group: 'Runden' },
  { key: 'hardLetters', label: 'Auch schwere Buchstaben (C, Q, X, Y)', type: 'bool', default: false, group: 'Runden', help: 'Jeder Buchstabe kommt pro Partie höchstens einmal dran' },
  { key: 'roundTime', label: 'Schreibzeit', type: 'number', min: 0, max: 300, step: 15, default: 120, unit: ' s', zeroLabel: 'bis jemand Stopp ruft', group: 'Ablauf' },
  { key: 'stopRule', label: 'Stopp rufen', type: 'select', default: 'full', group: 'Ablauf', options: [
    { value: 'full', label: 'Erst, wenn alle Felder ausgefüllt sind' },
    { value: 'any', label: 'Jederzeit' },
  ] },
  { key: 'grace', label: 'Nachspielzeit nach Stopp', type: 'number', min: 0, max: 30, default: 5, unit: ' s', zeroLabel: 'keine', group: 'Ablauf', help: 'Wer noch schreibt, darf in dieser Zeit fertig werden' },
  { key: 'validation', label: 'Antworten prüfen', type: 'select', default: 'vote', group: 'Prüfung', options: [
    { value: 'vote', label: 'Mitspieler prüfen' },
    { value: 'auto', label: 'Nur Wörterbuch und Anfangsbuchstabe' },
  ] },
  { key: 'voteTime', label: 'Zeit zum Prüfen', type: 'number', min: 0, max: 120, step: 5, default: 30, unit: ' s', zeroLabel: 'bis alle fertig', group: 'Prüfung', show: (cfg) => cfg.validation === 'vote' },
  { key: 'dictionary', label: 'Eingebautes Wörterbuch nutzen', type: 'bool', default: true, group: 'Prüfung', help: 'Bekannte Wörter zählen sofort als gültig. Bei „Nur Wörterbuch“ gelten sonst alle Wörter mit passendem Anfangsbuchstaben.' },
  { key: 'scoring', label: 'Punkte', type: 'select', default: 'classic', group: 'Punkte', options: [
    { value: 'classic', label: 'Klassisch (20 allein, 10 einzigartig, 5 doppelt)' },
    { value: 'simple', label: 'Einfach (10 einzigartig, 5 doppelt)' },
    { value: 'flat', label: '1 Punkt pro gültiger Antwort' },
  ] },
  { key: 'stopBonus', label: 'Bonus fürs Stoppen', type: 'number', min: 0, max: 20, step: 5, default: 0, unit: ' Punkte', zeroLabel: 'kein Bonus', group: 'Punkte', help: 'Für den, der Stopp ruft, wenn alle seine Antworten gültig sind' },
];

export const defaults = () => defaultsOf(SCHEMA);

/** Bringt jede Eingabe in einen gültigen Zustand (idempotent, wirft nie). */
export function sanitize(input) {
  try {
    const src = input && typeof input === 'object' ? input : {};
    const c = sanitizeBySchema(SCHEMA, src);
    // Die Rundenzahl hängt von „schwere Buchstaben“ ab, das im Schema erst danach steht: hier endgültig begrenzen.
    const r = Number(src.rounds);
    c.rounds = Math.min(maxRounds(c.hardLetters), Math.max(1, Math.round(Number.isFinite(r) ? r : 5)));
    c.categories = cleanCategories(c.categories).join(', ');
    return c;
  } catch (e) {
    return defaults();
  }
}
