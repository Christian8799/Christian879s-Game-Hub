// Textfunktionen für Stadt Land Fluss: Antworten bereinigen und für Vergleiche normalisieren (ohne DOM, läuft auch in Node).

const SPECIAL = { 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ı': 'i' };

/**
 * Normalisierung für Anfangsbuchstabe und Gleichheit: Kleinbuchstaben, Akzente und Umlaute entfernt
 * (ä→a, ö→o, ü→u, é→e …), ß→ss, nur Buchstaben und Ziffern bleiben (Leerzeichen und Bindestriche fallen weg).
 */
export function normalize(s) {
  const t = String(s ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  return t.replace(/[ßæœøłđðþı]/g, (c) => SPECIAL[c]).replace(/[^\p{L}\p{N}]/gu, '');
}

/** Bereinigt eine Eingabe: Steuerzeichen entfernen, Leerraum vereinheitlichen, Ränder kürzen. */
export function cleanAnswer(raw) {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}
