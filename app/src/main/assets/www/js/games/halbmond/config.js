// Einstellungen des Halbmond-Duells (Schema für Lobby, Standardwerte und Prüfung).

import { defaultsOf, sanitizeBySchema } from '../schema.js';

const MONTH_OPTIONS = [
  { value: 'random', label: 'Zufälliger Monat' },
  { value: 'mixed', label: 'Gemischt (jedes Brett ein anderer Monat)' },
  ...['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
    .map((label, i) => ({ value: i + 1, label })),
];

export const SCHEMA = [
  { key: 'month', label: 'Monat', type: 'select', options: MONTH_OPTIONS, default: 'random', group: 'Bretter', help: 'Jeder Monat hat eigene Bretter, Mondfakten und Wildcards' },
  { key: 'boards', label: 'Bretter pro Match', type: 'number', min: 1, max: 9, default: 3, group: 'Bretter' },
  {
    key: 'boardOrder', label: 'Reihenfolge der Bretter', type: 'select', default: 'ascending', group: 'Bretter',
    options: [{ value: 'ascending', label: 'Vom leichten zum schweren' }, { value: 'descending', label: 'Vom schweren zum leichten' }, { value: 'random', label: 'Zufällig' }],
  },
  {
    key: 'neutral', label: 'Neutrale Karten', type: 'select', default: 'map', group: 'Bretter',
    options: [{ value: 'map', label: 'Wie auf dem Brett' }, { value: 'none', label: 'Keine' }, { value: 'extra', label: 'Zusätzlich zufällige' }],
    help: 'Neutrale Karten liegen schon zu Beginn und gehören niemandem',
  },
  { key: 'hand', label: 'Handkarten', type: 'number', min: 2, max: 5, default: 3, group: 'Karten' },
  { key: 'pairPhase', label: 'Punkte für ein Phasenpaar', type: 'number', min: 0, max: 3, default: 1, group: 'Karten', help: 'Zwei gleiche Phasen liegen nebeneinander' },
  { key: 'pairFull', label: 'Punkte für ein Vollmondpaar', type: 'number', min: 0, max: 4, default: 2, group: 'Karten', help: 'Zwei gegenüberliegende Phasen (z. B. Neumond und Vollmond) liegen nebeneinander' },
  { key: 'cycleMin', label: 'Kürzester Mondzyklus', type: 'number', min: 3, max: 5, default: 3, group: 'Karten', help: 'Aufeinanderfolgende Phasen in einer Kette, z. B. Sichel, Viertel, Mond' },
  { key: 'endBonus', label: 'Endbonus für eigene Karten', type: 'bool', default: true, group: 'Karten', help: 'Am Brettende zählt jede deiner Karten einen Punkt' },
  {
    key: 'wildcards', label: 'Wildcards', type: 'select', default: 'month', group: 'Wildcards',
    options: [{ value: 'off', label: 'Aus' }, { value: 'month', label: 'Die vier des Monats' }, { value: 'draft', label: 'Zwei aus vier wählen' }],
    help: 'Jede Wildcard setzt du pro Match einmal ein',
  },
  {
    key: 'matchWin', label: 'Wer gewinnt das Match?', type: 'select', default: 'points', group: 'Ablauf',
    options: [{ value: 'points', label: 'Die meisten Punkte insgesamt' }, { value: 'boards', label: 'Die meisten gewonnenen Bretter' }],
    help: 'Bei Gleichstand entscheidet die jeweils andere Wertung',
  },
  {
    key: 'first', label: 'Wer beginnt?', type: 'select', default: 'random', group: 'Ablauf',
    options: [{ value: 'random', label: 'Zufällig' }, { value: 'lobby', label: 'Der erste Platz' }],
    help: 'Auf dem nächsten Brett beginnt jeweils der andere',
  },
  { key: 'timer', label: 'Zugzeit', type: 'number', min: 0, max: 120, step: 5, default: 0, unit: ' s', zeroLabel: 'aus', group: 'Ablauf', help: 'Läuft die Zeit ab, wird eine zufällige Karte auf ein zufälliges Feld gelegt' },
  { key: 'preview', label: 'Punkte-Vorschau', type: 'bool', default: true, group: 'Anzeige', help: 'Zeigt beim Auswählen von Karte und Feld die zu erwartenden Punkte' },
];

export const defaults = () => defaultsOf(SCHEMA);
// Der gemeinsame Helfer erwartet ein Objekt; alles andere (null, Zahl, Text, Liste) zählt als leere Eingabe.
export const sanitize = (input) => sanitizeBySchema(SCHEMA, input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {});
