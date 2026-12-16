import { CATEGORIES, VAGUE_HINTS } from './words.js';
import { norm, checkHint, leaksWord } from './rules.js';

// Bots für Imposter. Sie sehen nur ihre eigene Sicht (engine.view(id)) - also genau das, was ein Mensch auf dem
// Platz auch sähe. Ein Imposter-Bot kennt das Wort nicht und rät es aus den Hinweisen der anderen.

const LEVELS = ['leicht', 'mittel', 'schwer'];

// ------------------------------------------------------------ Wissen (aus den Wortlisten)

let KB = null;
function kb() {
  if (KB) return KB;
  const byWord = new Map();
  const all = [];
  for (const cat of CATEGORIES) {
    for (const entry of cat.words) {
      const rec = { cat, word: entry.w, nWord: norm(entry.w), hints: entry.hints, assoc: entry.hints.map(norm) };
      byWord.set(rec.nWord, rec);
      all.push(rec);
    }
  }
  const catByName = new Map(CATEGORIES.map((c) => [c.name, c]));
  const generic = new Set();
  for (const c of CATEGORIES) for (const w of c.generic) generic.add(norm(w));
  for (const w of VAGUE_HINTS) generic.add(norm(w));
  KB = { byWord, all, catByName, generic };
  return KB;
}

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
/** Ungefähr normalverteilt mit Standardabweichung ~sigma. */
const noise = (rng, sigma) => (rng() + rng() + rng() - 1.5) * 2 * sigma;

const used = (v) => new Set(v.hints.filter((h) => h.text).map((h) => norm(h.text)));

/** Nahezu-Treffer zwischen einem Hinweis und einer Assoziation (nur bei längeren Wörtern). */
const related = (a, b) => a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a));

/** Ein unverfänglicher Hinweis ohne Wiederholung. */
function vagueHint(v, word, rng) {
  const u = used(v);
  const free = VAGUE_HINTS.filter((w) => !u.has(norm(w)) && !(word && leaksWord(w, word)));
  return pick(free.length ? free : VAGUE_HINTS, rng);
}

// ------------------------------------------------------------ Hinweise

function crewHint(v, lvl, rng) {
  const word = v.me.word;
  const rec = kb().byWord.get(norm(word));
  if (!rec) return vagueHint(v, word, rng); // eigenes Wort: keine Liste, also etwas Allgemeines
  const u = used(v);
  const L = rec.hints.length;
  const lo = lvl === 0 ? 0 : lvl === 1 ? 1 : Math.max(1, Math.floor(L / 3));
  const hi = lvl === 2 ? Math.min(L - 1, Math.ceil((2 * L) / 3)) : L - 1;
  const ok = (i) => !u.has(rec.assoc[i]) && checkHint(rec.hints[i], word).ok;
  let idx = [];
  for (let i = lo; i <= hi; i++) if (ok(i)) idx.push(i);
  if (!idx.length) for (let i = 0; i < L; i++) if (ok(i)) idx.push(i);
  if (!idx.length) return vagueHint(v, word, rng);
  return rec.hints[pick(idx, rng)];
}

/**
 * Welche Wörter kommen nach den Hinweisen der anderen in Frage? Gibt die Kandidaten mit Punktzahl zurück (beste zuerst).
 * Hinweise von Mit-Impostern und eigene Hinweise zählen nicht (sie kommen nicht vom echten Wort).
 */
function estimate(v, rng, withOwn = false) {
  const { all, catByName } = kb();
  let pool = all;
  if (v.me.category) {
    const cat = catByName.get(v.me.category);
    pool = cat ? all.filter((r) => r.cat === cat) : []; // "Eigene Wörter": nichts bekannt
  }
  const me = v.seats[v.you].id;
  const skipIds = new Set(withOwn ? v.me.mates : [me, ...v.me.mates]);
  const norms = v.hints
    .filter((h) => h.text && !skipIds.has(v.seats[h.seat].id))
    .map((h) => norm(h.text));
  const scored = pool.map((r) => {
    let s = 0;
    for (const hn of norms) {
      const i = r.assoc.indexOf(hn);
      if (i >= 0) s += 2 + (r.assoc.length - i) / r.assoc.length;
      else if (r.assoc.some((a) => related(a, hn))) s += 0.8;
    }
    return { rec: r, score: s, key: s + rng() * 0.01 };
  });
  scored.sort((a, b) => b.key - a.key);
  return scored;
}

function imposterHint(v, lvl, rng) {
  const { catByName } = kb();
  const cat = v.me.category ? catByName.get(v.me.category) : null;
  const u = used(v);
  const generic = () => {
    if (cat) {
      const free = cat.generic.filter((w) => !u.has(norm(w)));
      if (free.length) return pick(free, rng);
    }
    return vagueHint(v, null, rng);
  };

  const ranked = estimate(v, rng);
  const best = ranked[0];
  // Noch nichts zu erkennen (z. B. als Erster dran): etwas Allgemeines sagen.
  if (!best || best.score === 0) return generic();
  if (lvl === 0 && rng() < 0.5) return generic();

  // Welches Wort vermutet der Bot? Leicht rät oft daneben, Schwer nimmt die beste Vermutung.
  let target = best.rec;
  if (lvl === 0) target = pick(ranked.slice(0, 6), rng).rec;
  else if (lvl === 1) target = pick(ranked.slice(0, 3), rng).rec;

  // Eine Assoziation des vermuteten Worts, nicht die offensichtlichste und noch nicht gesagt.
  const opts = target.hints.map((h, i) => ({ h, i, n: target.assoc[i] })).filter((o) => o.i >= 1 && !u.has(o.n));
  if (!opts.length) return generic();
  if (lvl === 2) {
    // Möglichst eine, die auch zu anderen Kandidaten passt: verrät weniger.
    const others = ranked.slice(0, 5).map((r) => r.rec).filter((r) => r !== target);
    const shared = (o) => others.filter((r) => r.assoc.includes(o.n)).length;
    const top = Math.max(...opts.map(shared));
    return pick(opts.filter((o) => shared(o) === top), rng).h;
  }
  return pick(opts, rng).h;
}

function hintAction(v, lvl, rng) {
  if (v.hintMode === 'spoken') return { t: 'hint' };
  return { t: 'hint', text: v.me.role === 'imposter' ? imposterHint(v, lvl, rng) : crewHint(v, lvl, rng) };
}

// ------------------------------------------------------------ Abstimmen

/** Wie verdächtig wirken die Hinweise eines Spielers im Vergleich zu einem Referenzwort? Größer = verdächtiger. */
function suspicion(v, seat, ref) {
  const { generic } = kb();
  let s = 0;
  const said = new Set(); // was vorher schon jemand gesagt hat
  for (const h of v.hints) {
    if (!h.text) {
      if (h.seat === seat && h.skipped) s += 0.8; // keinen Hinweis gegeben
      continue;
    }
    const hn = norm(h.text);
    if (h.seat === seat) {
      if (ref) {
        const i = ref.assoc.indexOf(hn);
        if (i >= 0) s -= 1.5 - 0.5 * (i / ref.assoc.length); // passt zum Wort
        else if (generic.has(hn)) s += 1.4; // zu vage
        else if (ref.assoc.some((a) => related(a, hn))) s += 0.2;
        else s += 1.0; // passt nicht
      } else if (generic.has(hn)) {
        s += 1.0;
      }
      if (said.has(hn)) s += 1.0; // nachgeplappert oder wiederholt
    }
    said.add(hn);
  }
  return s;
}

function voteAction(v, lvl, rng) {
  const meId = v.seats[v.you].id;
  const byId = new Map(v.seats.map((s, i) => [s.id, i]));
  let cands = (v.vote.candidates || v.seats.filter((s) => !s.out).map((s) => s.id))
    .filter((id) => id !== meId && !v.seats[byId.get(id)].out);
  if (v.me.role === 'imposter') {
    const crewOnly = cands.filter((id) => !v.me.mates.includes(id));
    if (crewOnly.length) cands = crewOnly;
  }
  if (!cands.length) return v.opts.allowSkip ? { t: 'vote', target: 'skip' } : null;

  // Referenzwort: Crew kennt es, Imposter vermutet es.
  let ref = null;
  if (v.me.role === 'crew') ref = kb().byWord.get(norm(v.me.word)) || null;
  else {
    const best = estimate(v, rng, true)[0];
    ref = best && best.score > 0 ? best.rec : null;
  }

  const sigma = [2.2, 0.9, 0.15][lvl];
  const scored = cands.map((id) => ({ id, s: suspicion(v, byId.get(id), ref) + noise(rng, sigma) }));
  scored.sort((a, b) => b.s - a.s);
  const top = scored[0];

  if (v.opts.allowSkip) {
    // Wirkt niemand verdächtig, enthält sich ein kluger Bot lieber (nur wenn er ein Referenzwort hat).
    const limit = lvl === 2 ? 0.3 : lvl === 1 ? 0 : -Infinity;
    if (ref && top.s < limit && v.me.role === 'crew') return { t: 'vote', target: 'skip' };
  }
  return { t: 'vote', target: top.id };
}

// ------------------------------------------------------------ Wort-Tipp

function guessAction(v, lvl, rng) {
  const ranked = estimate(v, rng, true);
  if (!ranked.length) {
    // Eigene Wörter: nichts im Wissen. Ein Hinweis eines anderen ist ein vernünftiger Tipp.
    const words = v.hints.filter((h) => h.text).map((h) => h.text);
    return { t: 'guess', text: words.length ? pick(words, rng) : 'Wort' };
  }
  let target = ranked[0].rec;
  if (lvl === 0 && rng() < 0.75) target = pick(ranked, rng).rec;
  else if (lvl === 1) target = pick(ranked.slice(0, 3), rng).rec;
  return { t: 'guess', text: target.word };
}

// ------------------------------------------------------------ Einstieg

/** Wählt die Aktion eines Bots. Gibt immer eine gültige Aktion zurück, solange der Bot an der Reihe ist. */
export function chooseAction(engine, id, diff, opts = {}) {
  if (!engine.awaiting().includes(id)) return null;
  const v = engine.view(id);
  const rng = opts.rng || engine.rng;
  const level = LEVELS.includes(diff) ? LEVELS.indexOf(diff) : 1;
  switch (v.phase) {
    case 'reveal': return { t: 'ack' };
    case 'hints': return hintAction(v, level, rng);
    case 'discuss': return { t: 'ready' };
    case 'vote': return voteAction(v, level, rng);
    case 'guess': return guessAction(v, level, rng);
    default: return null;
  }
}
