// Ansicht des Halbmond-Duells: Spielerleiste, Brett als SVG mit Karten, Hände, Wildcard-Leiste,
// Wildcard-Draft und Brettende-Übersicht. Das DOM wird einmal aufgebaut und bei jeder neuen Sicht
// nur aktualisiert. Alle Texte (auch Namen) kommen als Textinhalt ins DOM, nie als HTML.

import { h, svg } from '../../ui.js';
import { useStyle } from '../style.js';
import { makeTopology, evaluatePlay } from './rules.js';
import { PHASE_NAMES } from './phases.js';
import { cardGroup, cardSvg, backSvg, lockIcon, moonShape, CARD_W, CARD_H } from './cards.js';

const PX = 60; // Abstand der Felder in Zeichen-Einheiten
const PY = 70;
const SC = 0.8; // Maßstab der Karten auf dem Brett
const PAD = 14;
const CW = CARD_W * SC;
const CH = CARD_H * SC;

const SHAPES = [
  () => svg('path', { d: 'M24 24L76 76M76 24L24 76' }),
  () => svg('circle', { cx: 50, cy: 50, r: 29 }),
];
const chipMark = (seat) => svg('svg', { viewBox: '0 0 100 100', class: 'mark', 'aria-hidden': 'true' }, SHAPES[seat % 2]());

const TOPO = new Map();
function topoOf(board) {
  let t = TOPO.get(board.id);
  if (!t) { t = makeTopology(board.slots.length, board.links); TOPO.set(board.id, t); }
  return t;
}

const plural = (n, one, many) => (n === 1 ? one : many);

/** Punkte, die das Legen einer Karte bringen würde (für die Vorschau; rechnet mit den echten Regeln). */
export function previewPlay(v, phase, slot) {
  const me = v.you;
  const prm = {
    pairPhase: v.scoring.pairPhase,
    pairFull: v.scoring.pairFull,
    cycleMin: v.scoring.cycleMin,
    pairBonus: v.fx[me].pairBonus,
    cycleBonus: v.fx[me].cycleBonus,
  };
  return evaluatePlay(topoOf(v.board), v.board.cards, slot, phase, me, prm);
}

function previewLines(v, ev) {
  const lines = [];
  if (ev.pairSlots.length) lines.push(ev.pairSlots.length + ' ' + plural(ev.pairSlots.length, 'Phasenpaar', 'Phasenpaare') + ': +' + ev.pairPts);
  if (ev.fullSlots.length) lines.push(ev.fullSlots.length + ' ' + plural(ev.fullSlots.length, 'Vollmondpaar', 'Vollmondpaare') + ': +' + ev.fullPts);
  if (ev.cycle) lines.push('Mondzyklus mit ' + ev.cycle.len + ' Karten: +' + ev.cyclePts + (ev.cyclePts > ev.cycle.len ? ' (inkl. Zyklus-Bonus +' + (ev.cyclePts - ev.cycle.len) + ')' : ''));
  if (ev.takeover.length) lines.push(ev.takeover.length + ' ' + plural(ev.takeover.length, 'Karte wechselt', 'Karten wechseln') + ' zu dir');
  if (!lines.length) lines.push('Keine Punkte');
  if (v.fx[1 - v.you].stealPoints && ev.total > 0) lines.push('Achtung: Diese Punkte gehen an deinen Gegner!');
  return lines;
}

function lastText(v) {
  const l = v.last;
  if (!l) return '';
  const name = v.seats[l.player].name;
  const parts = [];
  if (l.pairSlots.length) parts.push(l.pairSlots.length + ' ' + plural(l.pairSlots.length, 'Phasenpaar', 'Phasenpaare'));
  if (l.fullSlots.length) parts.push(l.fullSlots.length + ' ' + plural(l.fullSlots.length, 'Vollmondpaar', 'Vollmondpaare'));
  let s;
  if (l.cycle.length) {
    const n = l.cycle.length;
    if (l.stolen) s = name + ' verlängert den Zyklus auf ' + n + ' Karten und holt sich ' + l.stolen + ' ' + plural(l.stolen, 'Karte', 'Karten') + ' vom Gegner!';
    else if (l.claimed) s = name + ' schließt einen Mondzyklus mit ' + n + ' Karten und sichert ' + l.claimed + ' neutrale ' + plural(l.claimed, 'Karte', 'Karten') + '.';
    else s = name + ' legt einen Mondzyklus mit ' + n + ' Karten.';
    if (parts.length) s += ' Dazu ' + parts.join(' und ') + '.';
  } else if (parts.length) {
    s = name + ' legt ' + PHASE_NAMES[l.phase] + ': ' + parts.join(' und ') + '.';
  } else {
    s = name + ' legt ' + PHASE_NAMES[l.phase] + ' (keine Punkte).';
  }
  if (l.points.total > 0) s += ' +' + l.points.total + (l.points.to !== l.player ? ' für ' + v.seats[l.points.to].name : '');
  if (l.timeout) s += ' (Zeit abgelaufen)';
  return s;
}

function statusText(v) {
  if (v.phase === 'draft') {
    if (v.you < 0) return 'Die Spieler wählen ihre Wildcards.';
    return v.draft.mine ? 'Warte auf den Gegner …' : 'Wähle zwei Wildcards für das Match.';
  }
  if (v.phase === 'over') return 'Match beendet.';
  if (v.phase === 'boardOver') return 'Brett geschafft!';
  const cur = v.seats[v.turn];
  const info = v.turnInfo;
  if (v.you < 0) return cur.name + ' ist dran – du schaust zu.';
  if (v.turn === v.you) {
    if (info.pending) return 'Wähle eine Karte aus der Hand deines Gegners.';
    if (info.playsLeft > 1) return 'Doppelzug: Du legst zwei Karten nacheinander.';
    if (info.played > 0) return 'Zweite Karte: Du legst noch einmal.';
    return 'Du bist dran.';
  }
  return cur.bot ? cur.name + ' überlegt …' : cur.name + ' ist dran.';
}

function rulesText(v) {
  const s = v.scoring;
  const bits = [];
  if (s.pairPhase > 0) bits.push('gleiche Phasen nebeneinander +' + s.pairPhase);
  if (s.pairFull > 0) bits.push('gegenüberliegende Phasen +' + s.pairFull);
  bits.push('eine Kette aufeinanderfolgender Phasen ab ' + s.cycleMin + ' Karten (ein Mondzyklus) bringt 1 Punkt pro Karte und gehört danach dir');
  return 'Lege Karten auf freie Felder: ' + bits.join(', ') + '.' + (s.endBonus ? ' Am Brettende zählt jede deiner Karten einen Punkt.' : '');
}

/** Zeichnet das Spielfeld. update(view) wird bei jeder neuen Spielsicht aufgerufen. */
export function mountView(root, ctx) {
  useStyle(import.meta.url);

  // ---------------------------------------------------------------- DOM-Gerüst
  const players = h('div', { class: 'ttt-players' });
  const info = h('p', { class: 'hm-info' });
  const timerFill = h('div', { class: 'ttt-timer-fill' });
  const timer = h('div', { class: 'ttt-timer', hidden: true }, timerFill);
  const status = h('p', { class: 'ttt-status', 'aria-live': 'polite' });
  const lastLine = h('p', { class: 'hm-last', 'aria-live': 'polite' });
  const banner = h('div', { class: 'hm-banner', role: 'status', hidden: true });

  const draftBox = h('div', { class: 'hm-draft card', hidden: true });

  const oppRow = h('div', { class: 'hm-hands hm-opp' });
  const boardSvg = svg('svg', { class: 'hm-board', role: 'group', 'aria-label': 'Spielbrett' });
  const linkLayer = svg('g');
  const slotLayer = svg('g');
  const popLayer = svg('g', { 'pointer-events': 'none' });
  boardSvg.append(linkLayer, slotLayer, popLayer);
  const boardWrap = h('div', { class: 'hm-boardwrap' }, boardSvg);
  const effects = h('p', { class: 'hm-effects' });

  const preview = h('div', { class: 'hm-preview', 'aria-live': 'polite', hidden: true });
  const phasePick = h('div', { class: 'hm-phasepick', hidden: true });
  const hint = h('p', { class: 'hm-hint', 'aria-live': 'polite' });
  const playBtn = h('button', { class: 'btn primary', type: 'button', text: 'Legen', onclick: () => play() });
  const cancelBtn = h('button', { class: 'btn small ghost', type: 'button', text: 'Abwählen', onclick: () => { sel = { card: null, slot: null, phase: null }; paint(); } });
  const actions = h('div', { class: 'hm-actions', hidden: true }, playBtn, cancelBtn);

  const handRow = h('div', { class: 'hm-hands hm-mine' });
  const stealBox = h('div', { class: 'hm-steal card', hidden: true });
  const targetBox = h('div', { class: 'hm-targetbox card', hidden: true });
  const wildBar = h('div', { class: 'hm-wildbar' });
  const wildDlg = h('div', { class: 'hm-dlg card', role: 'dialog', 'aria-label': 'Wildcard einsetzen', hidden: true });
  const oppWild = h('p', { class: 'hm-oppwild' });

  const sumBox = h('div', { class: 'hm-sum' });
  const nextBtn = h('button', { class: 'btn primary', type: 'button', text: 'Weiter', onclick: () => ctx.act({ t: 'next' }) });
  const nextInfo = h('p', { class: 'hm-nextinfo' });
  const overBox = h('div', { class: 'hm-over card', hidden: true }, sumBox, nextBtn, nextInfo);
  const rules = h('p', { class: 'ttt-rules' });

  const wrap = h('div', { class: 'hm-root' },
    players, info, timer, status, lastLine, banner, draftBox, oppRow, boardWrap, effects, targetBox, stealBox, preview, phasePick, hint, actions,
    handRow, wildDlg, wildBar, oppWild, overBox, rules);
  root.append(wrap);

  // ---------------------------------------------------------------- lokaler Zustand
  let cur = null;
  let recvAt = 0;
  let roundId = null;
  let boardId = null;
  let sel = { card: null, slot: null, phase: null };
  let wild = null; // { id, mode: 'confirm' | 'target', slots, dir }
  let draftSel = [];
  let seenSeq = null;
  let seenWildSeq = null;
  let fresh = new Set();
  let slotEls = [];
  let linkEls = [];
  let centers = [];
  let handSig = '';
  const timers = new Set();

  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
  };

  const myTurn = () => !!cur && cur.phase === 'play' && cur.you >= 0 && cur.turn === cur.you;

  // ---------------------------------------------------------------- Aktionen
  function play() {
    if (!myTurn() || sel.card === null || sel.slot === null) return;
    const a = { t: 'play', card: sel.card, slot: sel.slot };
    if (cur.turnInfo.wildPhase && sel.phase !== null) a.phase = sel.phase;
    sel = { card: null, slot: null, phase: null };
    ctx.act(a);
    paint();
  }

  function eligible(pick) {
    const b = cur.board;
    const locked = new Set(b.locks.map((l) => l.slot));
    const out = [];
    b.cards.forEach((c, i) => {
      if (pick === 'free' && !c && !locked.has(i)) out.push(i);
      else if (pick === 'filled' && c) out.push(i);
      else if (pick === 'neutral' && c && c.neutral) out.push(i);
      else if (pick === 'own' && c && c.owner === cur.you && !c.shield) out.push(i);
    });
    return out;
  }

  function onSlot(i) {
    if (!cur || cur.outcome || cur.you < 0) return;
    if (wild && wild.mode === 'target') {
      const t = cur.wildcards.find((w) => w.id === wild.id).target;
      if (!eligible(t.pick).includes(i)) { hint.textContent = 'Dieses Feld kannst du hier nicht wählen.'; return; }
      const at = wild.slots.indexOf(i);
      if (at >= 0) wild.slots.splice(at, 1);
      else {
        const max = t.exact || t.max;
        if (wild.slots.length >= max) wild.slots.shift();
        wild.slots.push(i);
      }
      paint();
      return;
    }
    if (!myTurn() || cur.turnInfo.pending) return;
    if (sel.card === null) { hint.textContent = 'Wähle zuerst eine Karte aus deiner Hand.'; return; }
    if (!cur.playable.includes(i)) { hint.textContent = cur.board.cards[i] ? 'Dieses Feld ist schon belegt.' : 'Dieses Feld ist gesperrt.'; return; }
    hint.textContent = '';
    if (sel.slot === i) { play(); return; }
    sel.slot = i;
    paint();
  }

  function onHandCard(i) {
    if (!myTurn() || cur.turnInfo.pending || (wild && wild.mode === 'target')) return;
    sel = sel.card === i ? { card: null, slot: null, phase: null } : { card: i, slot: null, phase: null };
    hint.textContent = '';
    paint();
  }

  function confirmWild() {
    const wc = cur.wildcards.find((w) => w.id === wild.id);
    if (!wc || !wc.usable) { wild = null; paint(); return; }
    if (!wc.target || wc.target.kind === 'card') {
      wild = null;
      ctx.act({ t: 'wildcard', id: wc.id });
    } else {
      wild = { id: wc.id, mode: 'target', slots: [], dir: 1 };
    }
    paint();
  }

  function submitTargets() {
    const wc = cur.wildcards.find((w) => w.id === wild.id);
    const args = { slots: wild.slots.slice() };
    if (wc.target.dir) args.dir = wild.dir;
    wild = null;
    ctx.act({ t: 'wildcard', id: wc.id, args });
    paint();
  }

  // ---------------------------------------------------------------- Bauen
  function buildBoard(b) {
    boardId = b.id;
    const xs = b.slots.map((s) => s.x);
    const ys = b.slots.map((s) => s.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const w = (Math.max(...xs) - minX) * PX + CW + 2 * PAD;
    const hh = (Math.max(...ys) - minY) * PY + CH + 2 * PAD;
    boardSvg.setAttribute('viewBox', '0 0 ' + w + ' ' + hh);
    boardSvg.style.maxWidth = Math.round(w * 1.5) + 'px'; // kleine Bretter nicht riesig aufziehen
    linkLayer.replaceChildren();
    slotLayer.replaceChildren();
    popLayer.replaceChildren();
    centers = b.slots.map((s) => ({ x: PAD + (s.x - minX) * PX + CW / 2, y: PAD + (s.y - minY) * PY + CH / 2 }));
    linkEls = b.links.map(([a, c]) => {
      const l = svg('line', { class: 'hm-link', x1: centers[a].x, y1: centers[a].y, x2: centers[c].x, y2: centers[c].y });
      linkLayer.append(l);
      return l;
    });
    slotEls = b.slots.map((s, i) => {
      const holder = svg('g', { class: 'hm-holder', transform: 'scale(' + SC + ')' });
      const lock = svg('g', { class: 'hm-lockholder', transform: 'translate(' + CW / 2 + ' ' + CH / 2 + ')' });
      const g = svg('g', { class: 'hm-slot', role: 'button', tabindex: '-1', transform: 'translate(' + (centers[i].x - CW / 2) + ' ' + (centers[i].y - CH / 2) + ')' },
        svg('rect', { class: 'hm-hit', x: -(PX - CW) / 2, y: -(PY - CH) / 2, width: PX, height: PY }),
        svg('rect', { class: 'hm-empty', x: 0, y: 0, width: CW, height: CH, rx: 7 }),
        holder, svg('rect', { class: 'hm-ring', x: -3, y: -3, width: CW + 6, height: CH + 6, rx: 9 }), lock);
      g._holder = holder;
      g._lock = lock;
      g._sig = '';
      g.addEventListener('click', () => onSlot(i));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSlot(i); }
      });
      slotLayer.append(g);
      return g;
    });
  }

  function popup(slot, text, cls) {
    const c = centers[slot];
    if (!c) return;
    const t = svg('text', { class: 'hm-pop ' + cls, x: c.x, y: c.y, 'text-anchor': 'middle' });
    t.textContent = text;
    popLayer.append(t);
    later(() => t.remove(), 1700);
  }

  function showBanner(text) {
    banner.textContent = text;
    banner.hidden = false;
    later(() => { banner.hidden = true; }, 3400);
  }

  // ---------------------------------------------------------------- Malen
  function paintPlayers(v) {
    const total = (i) => v.scores.match[i];
    players.replaceChildren(...v.seats.map((s, i) => h('div', {
      class: 'chip s' + (i % 4) + (i === v.turn ? ' turn' : '') + (i === v.you ? ' me' : ''),
    },
    h('span', { class: 'chip-mark' }, chipMark(i)),
    h('span', { class: 'chip-name', text: s.name + (i === v.you ? ' (du)' : '') }),
    s.bot ? h('span', { class: 'chip-tag', text: 'Bot' }) : null,
    h('span', { class: 'chip-score', 'aria-label': 'Punkte auf diesem Brett', text: String(v.scores.board[i]) }),
    h('span', { class: 'chip-hand', text: 'Match ' + total(i) }))));
  }

  function paintInfo(v) {
    const m = v.month;
    const base = m.name + ' · ' + m.fullMoon + ' · Brett ' + (v.boardIndex + 1) + ' von ' + v.boardTotal;
    info.textContent = v.board ? base + ': ' + v.board.name : base;
  }

  function cardCaption(phase) { return h('span', { class: 'hm-cap', text: PHASE_NAMES[phase] }); }

  function paintHands(v) {
    const topIdx = v.you >= 0 ? 1 - v.you : 0;
    const row = (seat, label, faces) => {
      const n = v.handCounts[seat];
      const cards = faces
        ? faces.map((ph) => h('span', { class: 'hm-minicard', 'aria-label': PHASE_NAMES[ph] }, cardSvg(ph, seat)))
        : Array.from({ length: n }, () => h('span', { class: 'hm-minicard' }, backSvg()));
      return [h('span', { class: 'hm-handlabel', text: label + ': ' + n + ' ' + plural(n, 'Karte', 'Karten') + (faces ? ' (offen)' : '') }), ...cards];
    };
    const topName = v.seats[topIdx].name;
    oppRow.replaceChildren(...row(topIdx, topName, v.you >= 0 ? v.peek : null),
      h('span', { class: 'hm-deck', 'aria-label': 'Stapel: ' + v.deckCount + ' Karten' }, h('span', { class: 'hm-minicard' }, backSvg()), h('span', { text: 'Stapel ' + v.deckCount })));
    if (v.you < 0) {
      handRow.replaceChildren(...row(1, v.seats[1].name, null));
      return;
    }
    const sig = v.hand.join(',');
    if (sig !== handSig || !handRow.children.length) {
      handSig = sig;
      handRow.replaceChildren(h('span', { class: 'hm-handlabel', text: 'Deine Hand' }), ...v.hand.map((ph, i) => {
        const b = h('button', { class: 'hm-handcard', type: 'button', 'aria-label': PHASE_NAMES[ph], onclick: () => onHandCard(i) }, cardSvg(ph, v.you), cardCaption(ph));
        b._i = i;
        return b;
      }));
    }
    const can = myTurn() && !v.turnInfo.pending && !(wild && wild.mode === 'target');
    for (const b of handRow.querySelectorAll('.hm-handcard')) {
      b.classList.toggle('sel', b._i === sel.card);
      b.setAttribute('aria-pressed', b._i === sel.card ? 'true' : 'false');
      b.disabled = !can;
    }
  }

  function paintSlots(v, pv) {
    const b = v.board;
    const canSelect = myTurn() && !v.turnInfo.pending && sel.card !== null && !(wild && wild.mode === 'target');
    const playable = new Set(canSelect ? v.playable : []);
    let tgt = new Set();
    let tgtOn = new Set();
    if (wild && wild.mode === 'target') {
      const wc = v.wildcards.find((w) => w.id === wild.id);
      tgt = new Set(eligible(wc.target.pick));
      tgtOn = new Set(wild.slots);
    }
    const lastSlot = v.last ? v.last.slot : -1;
    const pairs = new Set(pv ? pv.pairSlots : []);
    const fulls = new Set(pv ? pv.fullSlots : []);
    const cyc = new Set(pv && pv.cycle ? pv.cycle.slots : []);
    const take = new Set(pv ? pv.takeover : []);
    const locked = new Set(b.locks.map((l) => l.slot));
    b.cards.forEach((c, i) => {
      const el = slotEls[i];
      const sig = c ? c.phase + '/' + c.owner + '/' + (c.shield ? 1 : 0) : 'leer';
      if (sig !== el._sig) {
        el._sig = sig;
        el._holder.replaceChildren(...(c ? [cardGroup(c.phase, c.owner, c.shield)] : []));
      }
      const free = !c;
      const lk = free && locked.has(i);
      el._lock.replaceChildren(...(lk ? [lockIcon(0, 0)] : []));
      const interactive = playable.has(i) || tgt.has(i);
      el.setAttribute('class', 'hm-slot' + (c ? ' full' : ' free') + (lk ? ' locked' : '')
        + (playable.has(i) ? ' open' : '')
        + (sel.slot === i ? ' sel' : '')
        + (i === lastSlot ? ' last' : '')
        + (fresh.has(i) ? ' fresh' : '')
        + (pairs.has(i) ? ' pv-pair' : '')
        + (fulls.has(i) ? ' pv-full' : '')
        + (cyc.has(i) ? ' pv-cyc' : '')
        + (take.has(i) ? ' pv-take' : '')
        + (tgt.has(i) ? ' tgt' : '')
        + (tgtOn.has(i) ? ' tgt-on' : ''));
      el.setAttribute('tabindex', interactive ? '0' : '-1');
      el.setAttribute('aria-disabled', interactive ? 'false' : 'true');
      let label = 'Feld ' + (i + 1) + ': ';
      if (!c) label += lk ? 'frei, gesperrt' : 'frei';
      else label += PHASE_NAMES[c.phase] + ', ' + (c.neutral ? 'neutral' : 'gehört ' + v.seats[c.owner].name) + (c.shield ? ', geschützt' : '');
      el.setAttribute('aria-label', label);
    });
    const hot = new Set([...pairs, ...fulls, ...cyc]);
    if (pv && sel.slot !== null) hot.add(sel.slot);
    v.board.links.forEach(([a, c], k) => {
      linkEls[k].setAttribute('class', 'hm-link' + (hot.has(a) && hot.has(c) ? ' on' : ''));
    });
  }

  function paintPlayUi(v) {
    const mine = myTurn() && !v.turnInfo.pending && !(wild && wild.mode === 'target');
    let pv = null;
    if (mine && sel.card !== null && sel.slot !== null) {
      const own = v.hand[sel.card];
      const ph = v.turnInfo.wildPhase && sel.phase !== null ? sel.phase : own;
      pv = previewPlay(v, ph, sel.slot);
    }
    actions.hidden = !(mine && sel.card !== null);
    playBtn.disabled = sel.slot === null;
    playBtn.textContent = sel.slot === null ? 'Feld wählen' : 'Legen';
    if (pv && v.preview) {
      preview.hidden = false;
      preview.replaceChildren(
        h('strong', { text: 'Vorschau: ' + (pv.total > 0 ? '+' + pv.total + ' Punkte' : 'keine Punkte') }),
        h('ul', null, ...previewLines(v, pv).map((t) => h('li', { text: t }))));
    } else {
      preview.hidden = true;
      preview.replaceChildren();
    }
    if (mine && sel.card !== null && v.turnInfo.wildPhase) {
      phasePick.hidden = false;
      phasePick.replaceChildren(h('span', { class: 'hm-handlabel', text: 'Phase wählen:' }), ...PHASE_NAMES.map((n, p) => {
        const on = (sel.phase === null ? v.hand[sel.card] : sel.phase) === p;
        const b = h('button', { class: 'hm-phasebtn' + (on ? ' on' : ''), type: 'button', 'aria-label': n, 'aria-pressed': on ? 'true' : 'false', onclick: () => { sel.phase = p; paint(); } },
          svg('svg', { viewBox: '0 0 60 72', class: 'hm-cardsvg' }, moonShape(p)));
        return b;
      }));
    } else {
      phasePick.hidden = true;
      phasePick.replaceChildren();
    }
    return pv;
  }

  function paintWildcards(v) {
    // Karte des Gegners wählen (stealCard)
    if (v.offer) {
      stealBox.hidden = false;
      stealBox.replaceChildren(
        h('p', { class: 'hm-boxtitle', text: 'Wähle eine Karte aus der Hand deines Gegners:' }),
        h('div', { class: 'hm-hands' }, ...v.offer.map((ph, i) => h('button', {
          class: 'hm-handcard', type: 'button', 'aria-label': PHASE_NAMES[ph], onclick: () => ctx.act({ t: 'wildcard', id: v.lastWild.id, args: { card: i } }),
        }, cardSvg(ph, 1 - v.you), cardCaption(ph)))));
    } else {
      stealBox.hidden = true;
      stealBox.replaceChildren();
    }

    // Zielwahl auf dem Brett
    if (wild && wild.mode === 'target') {
      const wc = v.wildcards.find((w) => w.id === wild.id);
      const t = wc.target;
      const need = t.exact || 1;
      targetBox.hidden = false;
      const kids = [
        h('p', { class: 'hm-boxtitle', text: wc.name + ': ' + (t.exact ? 'Wähle genau ' + t.exact + ' Felder auf dem Brett.' : 'Wähle bis zu ' + t.max + ' Felder auf dem Brett.') }),
        h('p', { class: 'field-help', text: 'Gewählt: ' + wild.slots.length }),
      ];
      if (t.dir) {
        kids.push(h('div', { class: 'hm-dirs' },
          h('button', { class: 'btn small' + (wild.dir === 1 ? ' primary' : ''), type: 'button', 'aria-pressed': wild.dir === 1 ? 'true' : 'false', text: 'Phase +1 (vor)', onclick: () => { wild.dir = 1; paint(); } }),
          h('button', { class: 'btn small' + (wild.dir === -1 ? ' primary' : ''), type: 'button', 'aria-pressed': wild.dir === -1 ? 'true' : 'false', text: 'Phase −1 (zurück)', onclick: () => { wild.dir = -1; paint(); } })));
      }
      kids.push(h('div', { class: 'hm-actions' },
        h('button', { class: 'btn primary', type: 'button', text: 'Bestätigen', disabled: wild.slots.length < need || undefined, onclick: submitTargets }),
        h('button', { class: 'btn small', type: 'button', text: 'Abbrechen', onclick: () => { wild = null; paint(); } })));
      targetBox.replaceChildren(...kids);
    } else {
      targetBox.hidden = true;
      targetBox.replaceChildren();
    }

    // Bestätigungsdialog
    if (wild && wild.mode === 'confirm') {
      const wc = v.wildcards.find((w) => w.id === wild.id);
      wildDlg.hidden = false;
      wildDlg.replaceChildren(
        h('p', { class: 'hm-boxtitle', text: wc.name + ' einsetzen?' }),
        h('p', { class: 'hm-wtext', text: wc.text }),
        h('p', { class: 'hm-weffect', text: wc.desc }),
        h('p', { class: 'field-help', text: 'Nur einmal pro Match. Danach legst du ganz normal eine Karte.' }),
        h('div', { class: 'hm-actions' },
          h('button', { class: 'btn primary', type: 'button', text: 'Einsetzen', onclick: confirmWild }),
          h('button', { class: 'btn small', type: 'button', text: 'Abbrechen', onclick: () => { wild = null; paint(); } })));
    } else {
      wildDlg.hidden = true;
      wildDlg.replaceChildren();
    }

    // Wildcard-Leiste
    if (v.you < 0 || !v.wildcards.length) {
      wildBar.hidden = true;
      wildBar.replaceChildren();
    } else {
      wildBar.hidden = false;
      wildBar.replaceChildren(...v.wildcards.map((w) => {
        const state = w.used ? 'benutzt' : w.usable ? '' : (w.blocked || '');
        const b = h('button', {
          class: 'hm-wild' + (w.used ? ' used' : '') + (wild && wild.id === w.id ? ' on' : ''),
          type: 'button',
          disabled: !w.usable || (wild && wild.mode === 'target') || undefined,
          'aria-label': w.name + ': ' + w.desc + (state ? ' (' + state + ')' : ''),
          onclick: () => { wild = { id: w.id, mode: 'confirm' }; sel = { card: null, slot: null, phase: null }; paint(); },
        },
        h('span', { class: 'hm-wname', text: w.name }),
        h('span', { class: 'hm-wsky', text: w.text }),
        h('span', { class: 'hm-wdesc', text: w.desc }),
        state ? h('span', { class: 'hm-wstate', text: state }) : null);
        return b;
      }));
    }
    oppWild.hidden = !v.oppWildcards.length;
    oppWild.textContent = v.oppWildcards.length
      ? 'Wildcards von ' + v.seats[1 - v.you].name + ': ' + v.oppWildcards.map((w) => w.name + (w.used ? ' (benutzt)' : '')).join(', ')
      : '';
  }

  function paintDraft(v) {
    draftBox.hidden = false;
    const d = v.draft;
    const can = v.you >= 0 && !d.mine;
    draftBox.replaceChildren(
      h('p', { class: 'hm-boxtitle', text: 'Wildcards des Monats ' + v.month.name + ': Wähle zwei.' }),
      h('div', { class: 'hm-draftlist' }, ...d.options.map((o) => {
        const on = draftSel.includes(o.id) || (d.mine && d.mine.includes(o.id));
        return h('button', {
          class: 'hm-wild' + (on ? ' on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', disabled: !can || undefined,
          onclick: () => {
            draftSel = draftSel.includes(o.id) ? draftSel.filter((x) => x !== o.id) : [...draftSel, o.id].slice(-2);
            paint();
          },
        }, h('span', { class: 'hm-wname', text: o.name }), h('span', { class: 'hm-wsky', text: o.text }), h('span', { class: 'hm-wdesc', text: o.desc }));
      })),
      can ? h('button', { class: 'btn primary', type: 'button', text: 'Wildcards wählen', disabled: draftSel.length !== 2 || undefined, onclick: () => ctx.act({ t: 'draft', ids: draftSel.slice() }) }) : null,
      h('p', { class: 'field-help', text: v.seats.map((s, i) => s.name + (d.picked[i] ? ': gewählt' : ': wählt noch')).join(' · ') }));
  }

  function paintOver(v) {
    const show = v.phase === 'boardOver' || v.phase === 'over';
    overBox.hidden = !show;
    if (!show) return;
    const rows = v.history.map((hh, k) => h('tr', { class: k === v.history.length - 1 ? 'last' : '' },
      h('th', { scope: 'row', text: (k + 1) + '. ' + hh.name }),
      ...[0, 1].map((i) => h('td', { class: hh.winner === i ? 'win' : '', text: hh.points[i] + (hh.bonus[i] ? ' (Endbonus ' + hh.bonus[i] + ')' : '') + (hh.winner === i ? ' ✓' : '') }))));
    const t = [0, 1].map((i) => v.scores.match[i]);
    sumBox.replaceChildren(
      h('p', { class: 'hm-boxtitle', text: v.phase === 'over' ? 'Match-Ergebnis' : 'Brett ' + v.history.length + ' beendet' }),
      h('table', { class: 'hm-table' },
        h('thead', null, h('tr', null, h('th', { text: 'Brett' }), ...v.seats.map((s) => h('th', { text: s.name })))),
        h('tbody', null, ...rows),
        h('tfoot', null, h('tr', null, h('th', { scope: 'row', text: 'Gesamt' }), ...t.map((x, i) => h('td', { text: x + ' Punkte · ' + v.scores.won[i] + ' ' + plural(v.scores.won[i], 'Brett', 'Bretter') }))))));
    const asking = v.phase === 'boardOver' && v.you >= 0 && !v.confirmed[v.you];
    nextBtn.hidden = !asking;
    nextInfo.textContent = v.phase === 'boardOver'
      ? (asking ? 'Weiter geht es, sobald alle bereit sind.' : 'Warte auf ' + v.seats.filter((s, i) => !v.confirmed[i]).map((s) => s.name).join(' und ') + ' …')
      : '';
  }

  function paintEffects(v) {
    if (!v.wildActive) { effects.textContent = ''; return; }
    const bits = [];
    v.wildActive.forEach((list, i) => { if (list.length) bits.push(v.seats[i].name + ': ' + list.map((e) => e.label).join(', ')); });
    effects.textContent = bits.length ? 'Wirkende Effekte – ' + bits.join(' · ') : '';
  }

  const opened = new Map();
  function reveal(el, open) {
    if (open && !opened.get(el) && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    opened.set(el, open);
  }

  function paint() {
    const v = cur;
    const inGame = v.phase !== 'draft';
    const interactive = v.you >= 0 && v.phase === 'play';
    oppRow.hidden = !inGame;
    boardWrap.hidden = !inGame;
    handRow.hidden = !inGame;
    if (v.phase === 'draft') paintDraft(v); else draftBox.hidden = true;
    if (!inGame) {
      actions.hidden = true; preview.hidden = true; phasePick.hidden = true; stealBox.hidden = true; targetBox.hidden = true;
      wildBar.hidden = true; wildDlg.hidden = true; oppWild.hidden = true; overBox.hidden = true; effects.textContent = '';
      return;
    }
    paintHands(v);
    const pv = paintPlayUi(v);
    paintSlots(v, pv);
    paintWildcards(v);
    reveal(wildDlg, !wildDlg.hidden);
    reveal(targetBox, !targetBox.hidden);
    reveal(stealBox, !stealBox.hidden);
    paintEffects(v);
    paintOver(v);
    if (!interactive && v.phase !== 'boardOver') hint.textContent = '';
  }

  // ---------------------------------------------------------------- Neue Sicht
  function update(v) {
    cur = v;
    recvAt = performance.now();
    if (v.roundId !== roundId) {
      roundId = v.roundId;
      boardId = null;
      sel = { card: null, slot: null, phase: null };
      wild = null;
      draftSel = [];
      seenSeq = null;
      seenWildSeq = null;
      fresh = new Set();
      handSig = '';
      banner.hidden = true;
      hint.textContent = '';
    }
    for (const [k, val] of Object.entries({ '--hm-sky': v.month.palette.sky, '--hm-sky2': v.month.palette.sky2, '--hm-accent': v.month.palette.accent, '--hm-glow': v.month.palette.glow })) {
      wrap.style.setProperty(k, val);
    }
    if (v.board && v.board.id !== boardId) {
      buildBoard(v.board);
      sel = { card: null, slot: null, phase: null };
      wild = null;
      seenSeq = null;
      seenWildSeq = null;
      fresh = new Set();
      handSig = '';
    }
    if (!myTurn() || v.turnInfo.played > 0) { sel = { card: null, slot: null, phase: null }; }
    if (sel.card !== null && sel.card >= v.hand.length) sel = { card: null, slot: null, phase: null };
    if (sel.slot !== null && !v.playable.includes(sel.slot)) sel.slot = null;
    if (wild && (!myTurn() || v.turnInfo.wildUsed || v.turnInfo.played > 0)) wild = null;

    // Neues Ereignis: Animation und Banner. Beim ersten Zeichnen (auch nach Verbinden oder neuem Brett)
    // wird nur der Stand gemerkt, damit nichts Altes noch einmal abgespielt wird.
    if (seenSeq === null) seenSeq = v.last ? v.last.seq : 0;
    else if (v.last && v.last.seq !== seenSeq) {
      seenSeq = v.last.seq;
      fresh = new Set(v.last.takeover);
      popup(v.last.slot, v.last.points.total > 0 ? '+' + v.last.points.total : '0', 's' + v.last.player);
      v.last.takeover.forEach((s, k) => later(() => popup(s, '↻', 's' + v.last.player), 120 * (k + 1)));
      later(() => { fresh = new Set(); if (cur === v) paint(); }, 1500);
    }
    if (seenWildSeq === null) seenWildSeq = v.lastWild ? v.lastWild.seq : 0;
    else if (v.lastWild && v.lastWild.seq !== seenWildSeq) {
      seenWildSeq = v.lastWild.seq;
      showBanner(v.seats[v.lastWild.player].name + ' setzt „' + v.lastWild.name + '“ ein: ' + v.lastWild.popup);
    }

    paintPlayers(v);
    paintInfo(v);
    status.textContent = statusText(v);
    lastLine.textContent = v.phase === 'draft' ? '' : lastText(v);
    rules.textContent = rulesText(v);
    paint();
    tickTimer();
  }

  function tickTimer() {
    if (!cur || !cur.timer) { timer.hidden = true; return; }
    timer.hidden = false;
    const left = Math.max(0, cur.timer.left - (performance.now() - recvAt));
    timerFill.style.width = (100 * left / cur.timer.total) + '%';
    timer.classList.toggle('low', left < 5000);
  }

  const iv = setInterval(tickTimer, 100);

  return {
    update,
    destroy() {
      clearInterval(iv);
      for (const id of timers) clearTimeout(id);
      timers.clear();
      root.replaceChildren();
    },
  };
}
