// Die 15 Wildcard-Effekte des Halbmond-Duells. Jede Wildcard aus months.js verweist auf einen Effekt
// (effect) mit Parametern (params). Dieses Modul kennt für jeden Effekt
//   - describe(params): Beschreibungstext für die Ansicht,
//   - target(params):   welche Zielwahl der Spieler treffen muss (oder null),
//   - check(eng, p, wc, args): prüft die Aktion und gibt eine deutsche Fehlermeldung oder null zurück,
//   - apply(eng, p, wc, args): wendet den Effekt an (nur nach erfolgreicher Prüfung).
// `eng` ist die Engine (Zugriff auf eng.b = Brett, eng.turn, eng.cycleBonus); p ist der Sitz des Spielers.
// Alle Eingaben (args) stammen von Mitspielern und werden hart geprüft.

const plural = (n, one, many) => (n === 1 ? one : many);

/** Prüft eine Liste von Feldnummern: ganze Zahlen, ohne Doppelte, Anzahl max (oder genau exact), jedes Feld ok(i). */
function slotList(list, { min = 1, max, exact, n, ok, label }) {
  if (!Array.isArray(list)) return 'Wähle ' + label + '.';
  const want = exact ?? null;
  if (want !== null ? list.length !== want : list.length < min || list.length > max) {
    return want !== null ? 'Wähle genau ' + want + ' Felder.' : 'Wähle ' + min + ' bis ' + max + ' Felder.';
  }
  const seen = new Set();
  for (const s of list) {
    if (!Number.isInteger(s) || s < 0 || s >= n) return 'Ungültiges Feld.';
    if (seen.has(s)) return 'Jedes Feld nur einmal wählen.';
    seen.add(s);
    if (!ok(s)) return 'Dieses Feld ist nicht erlaubt.';
  }
  return null;
}

const countNeutral = (b) => b.cards.reduce((n, c) => n + (c && c.owner < 0 ? 1 : 0), 0);
const freeCount = (b) => b.cards.reduce((n, c) => n + (c ? 0 : 1), 0);

export const EFFECTS = {
  pairBonus: {
    describe: ({ n }) => `Bis Brettende sind deine Phasen- und Vollmondpaare je +${n} ${plural(n, 'Punkt', 'Punkte')} wert.`,
    target: () => null,
    check: () => null,
    apply: (eng, p, wc) => { eng.b.fx[p].pairBonus += wc.params.n; },
  },

  stealPoints: {
    describe: () => 'Bis Brettende gehen alle Punkte, die dein Gegner durch Legen erzielt, an dich. Er behält nur den Endbonus seiner Karten.',
    target: () => null,
    ready: (eng, p) => (eng.b.fx[p].stealPoints ? 'Dieser Effekt wirkt schon.' : null),
    check: () => null,
    apply: (eng, p) => { eng.b.fx[p].stealPoints = true; },
  },

  stealCard: {
    describe: () => 'Du siehst die Hand deines Gegners kurz und nimmst dir eine Karte daraus. Bis Brettende hast du eine Handkarte mehr, er eine weniger.',
    target: () => ({ kind: 'card' }),
    ready: (eng, p) => {
      const o = 1 - p;
      const b = eng.b;
      return b.hands[o].length < 2 || b.target[o] < 2 ? 'Dein Gegner hat zu wenige Handkarten.' : null;
    },
    check: (eng, p, wc, args) => {
      const o = 1 - p;
      const b = eng.b;
      if (args.card !== undefined && (!Number.isInteger(args.card) || args.card < 0 || args.card >= b.hands[o].length)) return 'Ungültige Karte.';
      return null;
    },
    apply: (eng, p, wc, args) => {
      const o = 1 - p;
      const b = eng.b;
      const [card] = b.hands[o].splice(args.card, 1);
      b.hands[p].push(card);
      b.target[p] += 1;
      b.target[o] -= 1;
    },
  },

  clearNeutral: {
    describe: () => 'Alle neutralen Karten verlassen das Brett; ihre Felder werden wieder frei.',
    target: () => null,
    ready: (eng) => (countNeutral(eng.b) === 0 ? 'Es liegen keine neutralen Karten auf dem Brett.' : null),
    check: () => null,
    apply: (eng) => {
      const { cards } = eng.b;
      for (let i = 0; i < cards.length; i++) if (cards[i] && cards[i].owner < 0) cards[i] = null;
    },
  },

  doubleTurn: {
    describe: () => 'Du legst in diesem Zug zwei Karten nacheinander.',
    target: () => null,
    ready: (eng) => (freeCount(eng.b) < 2 ? 'Es ist nur noch ein Feld frei.' : null),
    check: () => null,
    apply: (eng) => { eng.turn.playsLeft = 2; },
  },

  wildPhase: {
    describe: () => 'Deine nächste Karte darf eine beliebige Mondphase zeigen, die du beim Legen wählst.',
    target: () => null,
    check: () => null,
    apply: (eng) => { eng.turn.wildPhase = true; },
  },

  shield: {
    describe: ({ k }) => `Wähle bis zu ${k} deiner Karten: Zyklen deines Gegners können sie bis Brettende nicht übernehmen.`,
    target: ({ k }) => ({ kind: 'slots', pick: 'own', max: k }),
    ready: (eng, p) => (eng.b.cards.some((c) => c && c.owner === p && !c.shield) ? null : 'Du hast keine Karte ohne Schutz.'),
    check: (eng, p, wc, args) => {
      const b = eng.b;
      return slotList(args.slots, { max: wc.params.k, n: b.cards.length, label: 'deine Karten', ok: (s) => b.cards[s] && b.cards[s].owner === p && !b.cards[s].shield });
    },
    apply: (eng, p, wc, args) => { for (const s of args.slots) eng.b.cards[s].shield = true; },
  },

  lockSlots: {
    describe: ({ k, t }) => `Sperre bis zu ${k} freie ${plural(k, 'Feld', 'Felder')} für die nächsten ${t} ${plural(t, 'Zug', 'Züge')} deines Gegners.`,
    target: ({ k }) => ({ kind: 'slots', pick: 'free', max: k }),
    ready: (eng) => {
      const b = eng.b;
      const locked = new Set(b.locks.map((l) => l.slot));
      return b.cards.some((c, i) => !c && !locked.has(i)) ? null : 'Alle freien Felder sind schon gesperrt.';
    },
    check: (eng, p, wc, args) => {
      const b = eng.b;
      const locked = new Set(b.locks.map((l) => l.slot));
      return slotList(args.slots, { max: wc.params.k, n: b.cards.length, label: 'freie Felder', ok: (s) => !b.cards[s] && !locked.has(s) });
    },
    apply: (eng, p, wc, args) => { for (const s of args.slots) eng.b.locks.push({ slot: s, by: p, left: wc.params.t }); },
  },

  swapHands: {
    describe: () => 'Tausche deine Hand mit der Hand deines Gegners.',
    target: () => null,
    check: () => null,
    apply: (eng, p) => {
      const b = eng.b;
      const o = 1 - p;
      [b.hands[p], b.hands[o]] = [b.hands[o], b.hands[p]];
    },
  },

  peek: {
    describe: () => 'Du siehst die Hand deines Gegners bis Brettende.',
    target: () => null,
    ready: (eng, p) => (eng.b.fx[p].peek ? 'Du siehst die Hand schon.' : null),
    check: () => null,
    apply: (eng, p) => { eng.b.fx[p].peek = true; },
  },

  redraw: {
    describe: () => 'Wirf deine Hand ab und ziehe neu – in diesem Zug mit einer Karte mehr.',
    target: () => null,
    check: () => null,
    apply: (eng, p) => {
      const b = eng.b;
      b.discard.push(...b.hands[p].splice(0));
      for (let i = 0; i < b.target[p] + 1; i++) b.hands[p].push(eng.drawCard());
    },
  },

  shiftPhase: {
    describe: ({ k }) => `Verschiebe die Phase von bis zu ${k} ${plural(k, 'Karte', 'Karten')} auf dem Brett um eine Stufe vor oder zurück (ohne Punkte).`,
    target: ({ k }) => ({ kind: 'slots', pick: 'filled', max: k, dir: true }),
    ready: (eng) => (eng.b.cards.some((c) => c) ? null : 'Es liegt noch keine Karte auf dem Brett.'),
    check: (eng, p, wc, args) => {
      const b = eng.b;
      if (args.dir !== 1 && args.dir !== -1) return 'Wähle vor (+1) oder zurück (−1).';
      return slotList(args.slots, { max: wc.params.k, n: b.cards.length, label: 'Karten auf dem Brett', ok: (s) => !!b.cards[s] });
    },
    apply: (eng, p, wc, args) => {
      for (const s of args.slots) eng.b.cards[s].phase = (eng.b.cards[s].phase + args.dir + 8) & 7;
    },
  },

  claimNeutral: {
    describe: ({ k }) => `Mache bis zu ${k} neutrale ${plural(k, 'Karte', 'Karten')} zu deinen.`,
    target: ({ k }) => ({ kind: 'slots', pick: 'neutral', max: k }),
    ready: (eng) => (countNeutral(eng.b) === 0 ? 'Es liegen keine neutralen Karten auf dem Brett.' : null),
    check: (eng, p, wc, args) => {
      const b = eng.b;
      return slotList(args.slots, { max: wc.params.k, n: b.cards.length, label: 'neutrale Karten', ok: (s) => b.cards[s] && b.cards[s].owner < 0 });
    },
    apply: (eng, p, wc, args) => { for (const s of args.slots) eng.b.cards[s].owner = p; },
  },

  swapCards: {
    describe: () => 'Vertausche zwei Karten auf dem Brett (ohne Punkte).',
    target: () => ({ kind: 'slots', pick: 'filled', exact: 2 }),
    ready: (eng) => (eng.b.cards.filter((c) => c).length < 2 ? 'Es liegen noch keine zwei Karten auf dem Brett.' : null),
    check: (eng, p, wc, args) => {
      const b = eng.b;
      return slotList(args.slots, { exact: 2, n: b.cards.length, label: 'zwei Karten', ok: (s) => !!b.cards[s] });
    },
    apply: (eng, p, wc, args) => {
      const c = eng.b.cards;
      const [x, y] = args.slots;
      [c[x], c[y]] = [c[y], c[x]];
    },
  },

  cycleBonus: {
    describe: ({ n }) => `Der nächste Mondzyklus, den du legst oder verlängerst, bringt +${n} Punkte (gilt über das Brett hinaus, bis er gelingt).`,
    target: () => null,
    check: () => null,
    apply: (eng, p, wc) => { eng.cycleBonus[p] += wc.params.n; },
  },
};

export const EFFECT_IDS = Object.keys(EFFECTS);

export const describeEffect = (effect, params) => EFFECTS[effect].describe(params || {});

/** Zielwahl, die die Ansicht (und der Bot) für diese Wildcard abfragen muss, oder null. */
export const targetOf = (wc) => EFFECTS[wc.effect].target(wc.params || {});

/** Ist der Effekt jetzt überhaupt sinnvoll einsetzbar (unabhängig von der Zielwahl)? Fehlermeldung oder null. */
export function readyEffect(eng, p, wc) {
  const fx = EFFECTS[wc.effect];
  return fx.ready ? fx.ready(eng, p, wc) : null;
}

/** Prüft eine Wildcard-Aktion vollständig (Voraussetzungen und Zielwahl). Fehlermeldung oder null. */
export function checkEffect(eng, p, wc, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) args = {};
  return readyEffect(eng, p, wc) || EFFECTS[wc.effect].check(eng, p, wc, args);
}

export function applyEffect(eng, p, wc, args) {
  EFFECTS[wc.effect].apply(eng, p, wc, args && typeof args === 'object' ? args : {});
}
