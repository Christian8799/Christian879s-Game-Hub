// Mühle: reine Spielregeln ohne Oberfläche.
// Brett: 3 Ringe (0 = außen) mit je 8 Punkten. Punkt-Nummer = Ring * 8 + k, k läuft im Uhrzeigersinn:
// 0 links oben, 1 oben Mitte, 2 rechts oben, 3 rechts Mitte, 4 rechts unten, 5 unten Mitte, 6 links unten, 7 links Mitte.
// Spieler sind 0 und 1, ein leerer Punkt ist -1.

export const N = 24;
const topoCache = new Map();

/** Nachbarn und alle Mühlen-Linien (mit oder ohne Diagonalen). */
export function topology(diag) {
  const key = diag ? 'd' : 'n';
  let t = topoCache.get(key);
  if (t) return t;
  const adj = Array.from({ length: N }, () => []);
  const link = (a, b) => { adj[a].push(b); adj[b].push(a); };
  for (let r = 0; r < 3; r++) for (let k = 0; k < 8; k++) link(r * 8 + k, r * 8 + ((k + 1) % 8));
  const cross = diag ? [0, 1, 2, 3, 4, 5, 6, 7] : [1, 3, 5, 7];
  for (const k of cross) { link(k, 8 + k); link(8 + k, 16 + k); }
  const mills = [];
  for (let r = 0; r < 3; r++) for (const k of [0, 2, 4, 6]) mills.push([r * 8 + k, r * 8 + k + 1, r * 8 + ((k + 2) % 8)]);
  for (const k of cross) mills.push([k, 8 + k, 16 + k]);
  const millsOf = Array.from({ length: N }, (_, i) => mills.filter((m) => m.includes(i)));
  t = { adj, mills, millsOf };
  topoCache.set(key, t);
  return t;
}

export function newState(cfg) {
  const st = cfg.stones;
  return {
    stones: st,
    fly: !!cfg.fly,
    protect: !!cfg.protect,
    diag: !!cfg.diag,
    drawAfter: cfg.drawAfter | 0,
    pts: new Array(N).fill(-1),
    toPlace: [st, st],
    onBoard: [0, 0],
    turn: 0,
    pending: false, // true: der Spieler am Zug hat eine Mühle und muss einen Stein entfernen
    over: false,
    winner: -1,
    draw: false,
    reason: '',
    last: { from: -1, to: -1, removed: -1, by: -1 },
    hist: new Map(),
    quiet: 0,
  };
}

export function cloneState(s) {
  return { ...s, pts: s.pts.slice(), toPlace: s.toPlace.slice(), onBoard: s.onBoard.slice(), last: { ...s.last }, hist: null };
}

export const total = (s, p) => s.toPlace[p] + s.onBoard[p];

/** 'place' (Steine setzen), 'fly' (springen) oder 'move' (ziehen). */
export function phaseOf(s, p) {
  if (s.toPlace[p] > 0) return 'place';
  if (s.fly && s.onBoard[p] === 3) return 'fly';
  return 'move';
}

export function formsMill(s, i, p) {
  return topology(s.diag).millsOf[i].some((m) => m.every((x) => s.pts[x] === p));
}

export const inMill = (s, i) => s.pts[i] >= 0 && formsMill(s, i, s.pts[i]);

/** Steine von q, die entfernt werden dürfen (geschützte nur, wenn sonst nichts übrig ist). */
export function removable(s, q) {
  const all = [];
  for (let i = 0; i < N; i++) if (s.pts[i] === q) all.push(i);
  if (!s.protect) return all;
  const free = all.filter((i) => !inMill(s, i));
  return free.length ? free : all;
}

export function emptyPoints(s) {
  const out = [];
  for (let i = 0; i < N; i++) if (s.pts[i] === -1) out.push(i);
  return out;
}

/** Alle Setz- bzw. Zugmöglichkeiten von Spieler p (ohne das Entfernen nach einer Mühle). */
export function baseActions(s, p = s.turn) {
  const ph = phaseOf(s, p);
  const out = [];
  if (ph === 'place') {
    for (const i of emptyPoints(s)) out.push({ t: 'place', p: i });
    return out;
  }
  const { adj } = topology(s.diag);
  const empties = ph === 'fly' ? emptyPoints(s) : null;
  for (let from = 0; from < N; from++) {
    if (s.pts[from] !== p) continue;
    const targets = empties || adj[from].filter((j) => s.pts[j] === -1);
    for (const to of targets) out.push({ t: 'move', from, to });
  }
  return out;
}

export function legalActions(s) {
  if (s.pending) return removable(s, 1 - s.turn).map((p) => ({ t: 'remove', p }));
  return baseActions(s);
}

const isPoint = (x) => Number.isInteger(x) && x >= 0 && x < N;

/** null, wenn die Aktion jetzt erlaubt ist, sonst eine Fehlermeldung. */
export function validate(s, a) {
  if (!a || typeof a !== 'object') return 'Unbekannte Aktion.';
  const p = s.turn;
  if (s.pending) {
    if (a.t !== 'remove') return 'Du musst einen gegnerischen Stein entfernen.';
    if (!isPoint(a.p) || !removable(s, 1 - p).includes(a.p)) return 'Diesen Stein darfst du nicht entfernen.';
    return null;
  }
  const ph = phaseOf(s, p);
  if (ph === 'place') {
    if (a.t !== 'place') return 'Du musst einen Stein setzen.';
    if (!isPoint(a.p) || s.pts[a.p] !== -1) return 'Dieses Feld ist nicht frei.';
    return null;
  }
  if (a.t !== 'move') return 'Du musst einen Stein ziehen.';
  if (!isPoint(a.from) || !isPoint(a.to)) return 'Ungültiges Feld.';
  if (s.pts[a.from] !== p) return 'Das ist nicht dein Stein.';
  if (s.pts[a.to] !== -1) return 'Das Zielfeld ist nicht frei.';
  if (ph !== 'fly' && !topology(s.diag).adj[a.from].includes(a.to)) return 'Du darfst nur auf ein angrenzendes freies Feld ziehen.';
  return null;
}

function endWin(s, winner, reason) {
  s.over = true;
  s.winner = winner;
  s.reason = reason;
  s.turn = 1 - winner; // Konvention: nach einem Sieg ist der Verlierer "am Zug" (wichtig für die Bot-Suche)
}

function endDraw(s, reason) {
  s.over = true;
  s.draw = true;
  s.reason = reason;
}

/** Der Spieler am Zug gibt auf bzw. verliert durch Zeitablauf. */
export function forfeit(s, reason = 'timeout') {
  endWin(s, 1 - s.turn, reason);
}

function finishTurn(s, captured) {
  const p = s.turn;
  const q = 1 - p;
  if (total(s, q) < 3) { endWin(s, p, 'few'); return; }
  s.turn = q;
  if (captured) { s.quiet = 0; if (s.hist) s.hist.clear(); }
  if (phaseOf(s, q) === 'move' && baseActions(s, q).length === 0) { endWin(s, p, 'blocked'); return; }
  if (s.toPlace[0] === 0 && s.toPlace[1] === 0) {
    if (!captured) s.quiet++;
    if (s.hist) {
      const key = s.pts.join(',') + '|' + s.turn;
      const c = (s.hist.get(key) || 0) + 1;
      s.hist.set(key, c);
      if (c >= 3) { endDraw(s, 'repeat'); return; }
    }
    if (s.drawAfter > 0 && s.quiet >= s.drawAfter) endDraw(s, 'quiet');
  }
}

/** Führt eine (vorher geprüfte) Aktion aus. */
export function applyAction(s, a) {
  const p = s.turn;
  if (a.t === 'remove') {
    const q = 1 - p;
    s.pts[a.p] = -1;
    s.onBoard[q]--;
    s.last.removed = a.p;
    s.pending = false;
    finishTurn(s, true);
    return;
  }
  let to;
  if (a.t === 'place') {
    s.pts[a.p] = p;
    s.toPlace[p]--;
    s.onBoard[p]++;
    to = a.p;
    s.last = { from: -1, to, removed: -1, by: p };
  } else {
    s.pts[a.from] = -1;
    s.pts[a.to] = p;
    to = a.to;
    s.last = { from: a.from, to, removed: -1, by: p };
  }
  if (formsMill(s, to, p) && removable(s, 1 - p).length > 0) { s.pending = true; return; }
  finishTurn(s, false);
}
