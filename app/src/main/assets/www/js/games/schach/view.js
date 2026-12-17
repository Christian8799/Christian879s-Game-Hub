// Schach – Ansicht. Das Gerüst (Brett, Leisten, Knöpfe) wird einmal gebaut; update(view) setzt nur Klassen
// und Texte. Alle Texte werden über textContent geschrieben (Spielernamen können kein HTML einschleusen).
//
// Bedienung: Figur antippen → Zielfelder (wenn die Option "Zielfelder anzeigen" an ist) → Ziel antippen.
// Eine andere eigene Figur antippen wechselt die Auswahl. Bei Umwandlung erscheint ein Auswahldialog.
// Tastatur: Pfeiltasten bewegen den Fokus über das Brett, Eingabe/Leertaste wählt aus bzw. zieht.
// Die Zugliste lässt sich durchblättern (die Stellung wird aus Startstellung und Zügen nachgespielt).
// Ziehen und Ablegen: Eine eigene Figur lässt sich mit Maus oder Finger auf ein Zielfeld ziehen (Antippen geht weiter).
// Gezogene Züge gleiten animiert über das Brett (auch Rochade, Umwandlung); Geschlagenes blendet aus.

import { h, svg } from '../../ui.js';
import { useStyle } from '../style.js';
import { attachDrag, animate } from '../dnd.js';
import { pieceGroup, pieceIcon, PIECE_NAMES } from './pieces.js';
import { Position, boardArray, parseSq, sqName, CHAR_PROMO } from './rules.js';

const FILES = 'abcdefgh';
const VALUE = { Q: 9, R: 5, B: 3, N: 3, P: 1 };
const PROMO_ORDER = ['q', 'r', 'b', 'n'];
const PROMO_LABEL = { q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer' };

// Felder der Ansicht: Index 0 = a8 … 63 = h1 (wie board in der Sicht)
const nameOfSq = (i) => FILES[i % 8] + (8 - Math.floor(i / 8));

function pieceLabel(code) {
  const white = code[0] === 'w';
  const type = code[1].toUpperCase();
  return (white ? 'weiß' : 'schwarz') + (type === 'Q' ? 'e ' : 'er ') + PIECE_NAMES[type];
}

/**
 * Vergleicht zwei Stellungen und liefert, welche Figuren gleiten (from → to) und welche ausblenden (geschlagen).
 * null, wenn sich zu viel geändert hat (Springen beim Durchblättern) oder nichts hinzugekommen ist.
 */
export function diffBoards(a, b) {
  const added = [];
  const gone = [];
  for (let i = 0; i < 64; i++) {
    if (a[i] === b[i]) continue;
    if (b[i]) added.push(i);
    if (a[i]) gone.push(i);
  }
  if (!added.length || added.length + gone.length > 6) return null;
  const dist = (x, y) => Math.max(Math.abs((x % 8) - (y % 8)), Math.abs(Math.floor(x / 8) - Math.floor(y / 8)));
  const used = new Set();
  const slides = [];
  const unmatched = [];
  const nearest = (i, ok) => {
    let best = -1;
    for (const j of gone) if (!used.has(j) && ok(j) && (best < 0 || dist(i, j) < dist(i, best))) best = j;
    return best;
  };
  for (const i of added) {
    const j = nearest(i, (k) => a[k] === b[i]);
    if (j < 0) unmatched.push(i);
    else { used.add(j); slides.push({ from: j, to: i }); }
  }
  for (const i of unmatched) { // Umwandlung: der Bauer gleicher Farbe läuft los
    const j = nearest(i, (k) => a[k][1].toLowerCase() === 'p' && a[k][0] === b[i][0]);
    if (j >= 0) { used.add(j); slides.push({ from: j, to: i }); }
  }
  const fades = gone.filter((j) => !used.has(j)).map((j) => ({ at: j, code: a[j] }));
  return { slides, fades };
}

function fmtClock(ms) {
  if (ms <= 0) return '0:00';
  if (ms < 10000) {
    const tenths = Math.floor(ms / 100);
    return '0:0' + Math.floor(tenths / 10) + '.' + (tenths % 10);
  }
  const t = Math.ceil(ms / 1000);
  const hh = Math.floor(t / 3600);
  const mm = Math.floor((t % 3600) / 60);
  const p2 = (n) => String(n).padStart(2, '0');
  return hh ? hh + ':' + p2(mm) + ':' + p2(t % 60) : mm + ':' + p2(t % 60);
}

/** Baut eine Spielerleiste (Name, geschlagene Figuren, Uhr). */
function makeBar() {
  const mark = h('span', { class: 'chip-mark' });
  const name = h('span', { class: 'chip-name' });
  const tag = h('span', { class: 'chip-tag', text: 'Bot', hidden: true });
  const chip = h('div', { class: 'chip' }, mark, name, tag);
  const caps = h('span', { class: 'sc-caps' });
  const adv = h('span', { class: 'sc-adv', hidden: true });
  const clock = h('span', { class: 'sc-clock', hidden: true, role: 'timer' });
  const el = h('div', { class: 'sc-bar' }, chip, h('span', { class: 'sc-capwrap' }, caps, adv), clock);
  return { el, chip, mark, name, tag, caps, adv, clock, markCode: '' };
}

/** Zeichnet das Brett. update(view) wird bei jeder neuen Spielsicht aufgerufen. */
export function mountView(root, ctx) {
  useStyle(import.meta.url);

  // ---------------------------------------------------------- Gerüst
  const status = h('p', { class: 'ttt-status', 'aria-live': 'polite' });
  const top = makeBar();
  const bottom = makeBar();

  const board = svg('svg', { class: 'sc-board', viewBox: '0 0 400 400', role: 'group', 'aria-label': 'Schachbrett' });
  const sqLayer = svg('g', { class: 'sc-squares' });
  const pieceLayer = svg('g', { class: 'sc-pieces' });
  const hintLayer = svg('g', { class: 'sc-hints' });
  const sq = [];
  const hints = [];
  const pieceEls = new Array(64).fill(null);
  const pieceCodes = new Array(64).fill(null);
  for (let i = 0; i < 64; i++) {
    const file = i % 8;
    const rank = 8 - Math.floor(i / 8);
    const rect = svg('rect', { class: 'sc-rect', width: 50, height: 50 });
    const hl = svg('rect', { class: 'sc-hl', width: 50, height: 50 });
    const focus = svg('rect', { class: 'sc-focus', x: 2, y: 2, width: 46, height: 46 });
    const g = svg('g', { class: 'sc-sq', role: 'button', tabindex: '-1', 'data-sq': nameOfSq(i), 'data-shade': (file + rank) % 2 ? 'dark' : 'light' }, rect, hl, focus);
    g.addEventListener('click', () => onSquare(i));
    g.addEventListener('keydown', (e) => onKey(e, i));
    sqLayer.append(g);
    sq.push(g);
    const num = svg('text', { class: 'sc-coord', x: 3, y: 12 });
    const fil = svg('text', { class: 'sc-coord', x: 47, y: 47, 'text-anchor': 'end' });
    const hg = svg('g', { class: 'sc-hint' },
      svg('circle', { class: 'sc-dot', cx: 25, cy: 25, r: 8 }),
      svg('circle', { class: 'sc-capring', cx: 25, cy: 25, r: 21 }), num, fil);
    hintLayer.append(hg);
    hints.push({ g: hg, num, fil });
  }
  board.append(sqLayer, pieceLayer, hintLayer);

  const promoBox = h('div', { class: 'sc-promo', role: 'dialog', 'aria-label': 'Umwandlung', hidden: true });
  const boardWrap = h('div', { class: 'sc-boardwrap' }, board, promoBox);

  const offerText = h('p', { class: 'sc-offer', 'aria-live': 'polite', hidden: true });
  const btnFlip = h('button', { class: 'btn small', type: 'button', onclick: () => { flipManual = !flipManual; render(); } }, 'Brett drehen');
  const btnDraw = h('button', { class: 'btn small', type: 'button', onclick: () => ctx.act({ t: 'offerDraw' }) }, 'Remis anbieten');
  const btnAccept = h('button', { class: 'btn small primary', type: 'button', onclick: () => ctx.act({ t: 'acceptDraw' }) }, 'Annehmen');
  const btnDecline = h('button', { class: 'btn small', type: 'button', onclick: () => ctx.act({ t: 'declineDraw' }) }, 'Ablehnen');
  const btnResign = h('button', { class: 'btn small danger', type: 'button', onclick: () => { confirmResign = true; render(); } }, 'Aufgeben');
  const btnYes = h('button', { class: 'btn small danger', type: 'button', onclick: () => { confirmResign = false; ctx.act({ t: 'resign' }); } }, 'Ja, aufgeben');
  const btnNo = h('button', { class: 'btn small', type: 'button', onclick: () => { confirmResign = false; render(); } }, 'Weiterspielen');
  const confirmBox = h('span', { class: 'sc-confirm', hidden: true }, h('span', { class: 'sc-confirm-text', text: 'Wirklich aufgeben?' }), btnYes, btnNo);
  const actions = h('div', { class: 'sc-actions' }, btnFlip, btnDraw, btnAccept, btnDecline, btnResign, confirmBox);

  const navBtn = (label, aria, fn) => h('button', { class: 'btn small sc-navbtn', type: 'button', 'aria-label': aria, onclick: fn }, label);
  const bFirst = navBtn('«', 'Zum Anfang der Partie', () => goto(0));
  const bPrev = navBtn('‹', 'Einen Zug zurück', () => goto(shownPly() - 1));
  const bNext = navBtn('›', 'Einen Zug vor', () => goto(shownPly() + 1));
  const bLive = navBtn('»', 'Zur aktuellen Stellung', () => goto(Infinity));
  const browseInfo = h('span', { class: 'sc-browse-info', 'aria-live': 'polite' });
  const nav = h('div', { class: 'sc-nav' }, bFirst, bPrev, browseInfo, bNext, bLive);

  const movesEl = h('div', { class: 'sc-moves card', role: 'group', 'aria-label': 'Zugliste' });
  const rules = h('p', { class: 'ttt-rules' });
  root.append(h('div', { class: 'sc-wrap' }, status, top.el, boardWrap, bottom.el, offerText, actions, nav, movesEl, rules));

  // ---------------------------------------------------------- Zustand
  let cur = null;
  let recvAt = 0;
  let round = null;
  let sel = -1;
  let promo = null; // { from, to, options }
  let browse = null; // null = aktuelle Stellung, sonst Anzahl Halbzüge
  let flipManual = false;
  let flipped = false;
  let confirmResign = false;
  let cursor = 36;
  let movesKey = '';
  let replay = null; // { key, pos, n }
  let shown = null; // zuletzt gezeichnete Stellung { round, flipped, board } für die Gleit-Animation
  let dragFrom = -1; // Feld der Figur, die gerade gezogen wird
  let dragOver = -1; // Feld unter der gezogenen Figur
  let parked = null; // abgelegte Geisterfigur, die auf das Zug-Ergebnis wartet { ghost, from, to, sig, round, timer }

  const live = () => cur.moves.length;
  const shownPly = () => (browse === null ? live() : browse);
  const mineColor = () => (cur.you >= 0 ? (cur.you === cur.white ? 'w' : 'b') : null);
  const isMine = (code) => !!code && code[0] === mineColor();
  const canPlay = () => !!cur && !cur.outcome && cur.you >= 0 && cur.toMove === cur.you && browse === null && !promo;

  function goto(n) {
    if (!cur) return;
    const len = live();
    const t = Math.max(0, Math.min(len, n));
    browse = t >= len ? null : t;
    sel = -1;
    promo = null;
    render();
  }

  /** Stellung nach n Halbzügen aus der Zugliste nachspielen (nur zum Durchblättern). */
  function replayAt(n) {
    const key = cur.roundId + '|' + cur.startFen;
    if (!replay || replay.key !== key) replay = { key, pos: Position.fromFEN(cur.startFen), n: 0 };
    const r = replay;
    while (r.n > n) { r.pos.unmake(); r.n--; }
    while (r.n < n) {
      const u = cur.uci[r.n];
      const m = r.pos.findLegal(parseSq(u.slice(0, 2)), parseSq(u.slice(2, 4)), u[4] ? CHAR_PROMO[u[4]] : 0);
      if (m === null) break;
      r.pos.make(m);
      r.n++;
    }
    return r.pos;
  }

  // ---------------------------------------------------------- Ziehen und Ablegen
  /** Feld (0 = a8 … 63 = h1) unter einem Bildschirmpunkt oder -1. */
  function squareAt(cx, cy) {
    const r = board.getBoundingClientRect();
    if (!r.width || !r.height) return -1;
    const col = Math.floor(((cx - r.left) / r.width) * 8);
    const row = Math.floor(((cy - r.top) / r.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return -1;
    return (flipped ? 7 - row : row) * 8 + (flipped ? 7 - col : col);
  }

  /** Mitte eines Feldes in Bildschirmkoordinaten. */
  function squareCenter(i) {
    const r = board.getBoundingClientRect();
    const [x, y] = layoutPos(i);
    return [r.left + ((x + 25) / 400) * r.width, r.top + ((y + 25) / 400) * r.height];
  }

  function releaseParked(back) {
    if (!parked) return;
    const p = parked;
    parked = null;
    clearTimeout(p.timer);
    if (back) {
      const [x, y] = squareCenter(p.from);
      p.ghost.slideTo(x, y, () => { p.ghost.remove(); if (cur) render(); });
    } else {
      p.ghost.remove();
    }
  }

  const drag = attachDrag(board, {
    canStart(e) {
      if (!cur || !canPlay()) return null;
      const i = squareAt(e.clientX, e.clientY);
      if (i < 0 || !isMine(cur.board[i])) return null;
      return { from: i, code: cur.board[i] };
    },
    onStart(p) {
      releaseParked(false);
      dragFrom = p.from;
      sel = p.from;
      render();
    },
    makeGhost(p) {
      const size = board.getBoundingClientRect().width / 8;
      return { node: pieceIcon(p.code, 'sc-dragpiece'), w: size * 1.2 };
    },
    onMove(p, c) {
      const t = squareAt(c.x, c.y);
      if (t !== dragOver) { dragOver = t; render(); }
    },
    onDrop(p, c, ghost) {
      const to = squareAt(c.x, c.y);
      dragOver = -1;
      if (to < 0 || to === p.from || !canPlay()) { render(); return false; }
      const cands = cur.legal ? cur.legal.filter((m) => m.from === nameOfSq(p.from) && m.to === nameOfSq(to)) : null;
      if (cands && !cands.length) { render(); return false; }
      const [cx, cy] = squareCenter(to);
      ghost.slideTo(cx, cy, null, 90);
      parked = {
        ghost, from: p.from, to, sig: cur.moves.length, round: cur.roundId,
        timer: setTimeout(() => { releaseParked(true); }, 1500),
      };
      if (cands ? cands[0].promo : isPromotionMove(p.from, to)) openPromo(p.from, to, cands ? cands.map((m) => m.promo) : PROMO_ORDER);
      else sendMove(p.from, to);
      return true;
    },
    home(p) {
      const [x, y] = squareCenter(p.from);
      return { x, y };
    },
    onEnd() {
      dragFrom = -1;
      dragOver = -1;
      if (cur) render();
    },
  });

  // ---------------------------------------------------------- Bedienung
  function sendMove(from, to, promoChar) {
    const a = { t: 'move', from: nameOfSq(from), to: nameOfSq(to) };
    if (promoChar) a.promo = promoChar;
    sel = -1;
    promo = null;
    ctx.act(a);
    render();
  }

  function isPromotionMove(from, to) {
    const p = cur.board[from];
    if (!p || p[1].toLowerCase() !== 'p') return false;
    return Number(nameOfSq(to)[1]) === (p[0] === 'w' ? 8 : 1);
  }

  function onSquare(i) {
    cursor = i;
    if (!cur || !canPlay()) return;
    const piece = cur.board[i];
    if (sel >= 0 && sel !== i) {
      const cands = cur.legal ? cur.legal.filter((m) => m.from === nameOfSq(sel) && m.to === nameOfSq(i)) : null;
      if (cands) {
        if (cands.length) {
          if (cands[0].promo) openPromo(sel, i, cands.map((m) => m.promo));
          else sendMove(sel, i);
          return;
        }
      } else if (!isMine(piece)) {
        // ohne Zielfeld-Hilfe kennt die Ansicht die legalen Züge nicht: die Engine prüft
        if (isPromotionMove(sel, i)) openPromo(sel, i, PROMO_ORDER);
        else sendMove(sel, i);
        return;
      }
    }
    sel = isMine(piece) && sel !== i ? i : -1;
    render();
  }

  function openPromo(from, to, options) {
    promo = { from, to, options: PROMO_ORDER.filter((c) => options.includes(c)) };
    render();
  }

  function onKey(e, i) {
    const k = e.key;
    if (k === 'Enter' || k === ' ') { e.preventDefault(); onSquare(i); return; }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
    if (!d) return;
    e.preventDefault();
    const f = i % 8;
    const r = Math.floor(i / 8);
    const col = Math.max(0, Math.min(7, (flipped ? 7 - f : f) + d[0]));
    const row = Math.max(0, Math.min(7, (flipped ? 7 - r : r) + d[1]));
    cursor = (flipped ? 7 - row : row) * 8 + (flipped ? 7 - col : col);
    render();
    if (typeof sq[cursor].focus === 'function') sq[cursor].focus();
  }

  // ---------------------------------------------------------- Zeichnen
  function layoutPos(i) {
    const f = i % 8;
    const r = Math.floor(i / 8);
    return [(flipped ? 7 - f : f) * 50, (flipped ? 7 - r : r) * 50];
  }

  function setPiece(i, code) {
    if (pieceCodes[i] === code) return;
    pieceEls[i]?.remove();
    pieceEls[i] = null;
    pieceCodes[i] = code;
    if (code) {
      const [x, y] = layoutPos(i);
      const el = svg('g', { class: 'sc-pc', transform: 'translate(' + x + ' ' + y + ') scale(0.5)' }, pieceGroup(code));
      pieceLayer.append(el);
      pieceEls[i] = el;
    }
  }

  function layoutAll() {
    for (let i = 0; i < 64; i++) {
      const [x, y] = layoutPos(i);
      sq[i].setAttribute('transform', 'translate(' + x + ' ' + y + ')');
      hints[i].g.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
      if (pieceEls[i]) pieceEls[i].setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(0.5)');
      hints[i].num.textContent = x === 0 ? String(8 - Math.floor(i / 8)) : '';
      hints[i].fil.textContent = y === 350 ? FILES[i % 8] : '';
    }
  }

  function paintBar(bar, color, v) {
    const seat = color === 'w' ? v.white : 1 - v.white;
    const s = v.seats[seat];
    const turn = !v.outcome && v.toMove === seat;
    bar.chip.setAttribute('class', 'chip s' + (seat % 4) + (turn ? ' turn' : '') + (seat === v.you ? ' me' : ''));
    bar.name.textContent = s.name + (seat === v.you ? ' (du)' : '');
    bar.tag.hidden = !s.bot;
    const markCode = color === 'w' ? 'wK' : 'bk';
    if (bar.markCode !== markCode) { bar.markCode = markCode; bar.mark.replaceChildren(pieceIcon(markCode, 'sc-chipking')); }
    bar.mark.setAttribute('title', color === 'w' ? 'Weiß' : 'Schwarz');
    const taken = (color === 'w' ? v.captured.b : v.captured.w).slice().sort((a, b) => VALUE[b[1].toUpperCase()] - VALUE[a[1].toUpperCase()]);
    bar.caps.replaceChildren(...taken.map((c) => pieceIcon(c, 'sc-mini')));
    bar.caps.setAttribute('aria-label', taken.length ? 'Geschlagen: ' + taken.map(pieceLabel).join(', ') : '');
    const lead = color === 'w' ? v.material : -v.material;
    bar.adv.hidden = lead <= 0;
    bar.adv.textContent = lead > 0 ? '+' + lead : '';
    bar.adv.setAttribute('aria-label', lead > 0 ? 'Materialvorsprung ' + lead : '');
    bar.clock.hidden = !v.clocks;
  }

  function statusText(v) {
    if (v.outcome) return v.outcome.reason || 'Die Partie ist beendet.';
    const colorName = v.toMove === v.white ? 'Weiß' : 'Schwarz';
    const who = v.seats[v.toMove];
    const chk = v.check ? 'Schach! ' : '';
    if (v.you < 0) return chk + who.name + ' (' + colorName + ') ist am Zug – du schaust zu.';
    if (v.toMove === v.you) return chk + 'Du bist am Zug (' + colorName + ').';
    return chk + (who.bot ? who.name + ' überlegt …' : who.name + ' ist am Zug.');
  }

  function rulesText(v) {
    const o = v.opts;
    const parts = ['Es gelten die FIDE-Regeln.'];
    parts.push(o.minutes > 0 ? 'Bedenkzeit: ' + o.minutes + ' min' + (o.increment > 0 ? ' + ' + o.increment + ' s pro Zug' : '') + '.' : 'Ohne Uhr.');
    if (o.handicap !== 'none' && o.handicapVictim >= 0) {
      const lack = { queen: 'ohne Dame', rook: 'ohne Damenflügel-Turm', bishop: 'ohne Damenflügel-Läufer', knight: 'ohne Damenflügel-Springer', pawn: 'ohne f-Bauern' }[o.handicap];
      parts.push('Vorgabe: ' + v.seats[o.handicapVictim].name + ' startet ' + lack + '.');
    }
    parts.push(o.autoDraw
      ? 'Dreifache Wiederholung und 50 Züge ohne Schlag oder Bauernzug beenden die Partie als Remis.'
      : 'Remis nur durch Einigung (außer bei fünffacher Wiederholung und 75 Zügen).');
    if (!o.drawOffers) parts.push('Remisangebote sind ausgeschaltet.');
    return parts.join(' ');
  }

  function renderMoves(v) {
    const key = v.roundId + '|' + v.moves.length + '|' + shownPly();
    if (key === movesKey) return;
    movesKey = key;
    const ply = shownPly();
    const kids = [];
    for (let i = 0; i < v.moves.length; i += 2) {
      const btn = (k) => (v.moves[k] === undefined ? null : h('button', {
        class: 'sc-mv' + (k + 1 === ply ? ' cur' : ''),
        type: 'button',
        text: v.moves[k],
        'aria-label': 'Zug ' + (Math.floor(k / 2) + 1) + (k % 2 ? ', Schwarz: ' : ', Weiß: ') + v.moves[k],
        'aria-current': k + 1 === ply ? 'true' : null,
        onclick: () => goto(k + 1),
      }));
      kids.push(h('span', { class: 'sc-pair' }, h('span', { class: 'sc-mn', text: (i / 2 + 1) + '.' }), btn(i), btn(i + 1)));
    }
    if (!kids.length) kids.push(h('span', { class: 'sc-empty', text: 'Noch kein Zug gespielt.' }));
    movesEl.replaceChildren(...kids);
    if (browse === null) movesEl.scrollTop = movesEl.scrollHeight;
    else movesEl.querySelector('.sc-mv.cur')?.scrollIntoView?.({ block: 'nearest' });
  }

  function renderPromo() {
    if (!promo) { promoBox.hidden = true; promoBox.replaceChildren(); return; }
    if (!promoBox.hidden) return;
    const color = mineColor();
    const btns = promo.options.map((c) => h('button', {
      class: 'sc-promo-btn', type: 'button', 'aria-label': PROMO_LABEL[c],
      onclick: () => sendMove(promo.from, promo.to, c),
    }, pieceIcon(color === 'w' ? 'w' + c.toUpperCase() : 'b' + c, 'sc-promo-icon'), h('span', { text: PROMO_LABEL[c] })));
    const cancel = h('button', { class: 'btn small', type: 'button', onclick: () => { promo = null; sel = -1; releaseParked(true); render(); } }, 'Abbrechen');
    promoBox.replaceChildren(h('div', { class: 'card sc-promo-card' },
      h('h3', { class: 'sc-promo-title', text: 'In welche Figur umwandeln?' }),
      h('div', { class: 'sc-promo-row' }, btns), cancel));
    promoBox.hidden = false;
    btns[0]?.focus?.();
  }

  /** Lässt gezogene Figuren gleiten und geschlagene ausblenden. */
  function playSlides(plan, skipTo) {
    for (const f of plan.fades) {
      const [x, y] = layoutPos(f.at);
      const g = svg('g', { class: 'sc-pc sc-fade', transform: 'translate(' + x + ' ' + y + ') scale(0.5)' }, pieceGroup(f.code));
      pieceLayer.insertBefore(g, pieceLayer.firstChild);
      const a = animate(g, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-in' });
      if (a) a.onfinish = () => g.remove(); else g.remove();
    }
    for (const sl of plan.slides) {
      if (sl.to === skipTo) continue;
      const el = pieceEls[sl.to];
      if (!el) continue;
      pieceLayer.append(el); // die gleitende Figur liegt oben
      const [fx, fy] = layoutPos(sl.from);
      const [tx, ty] = layoutPos(sl.to);
      animate(el, [
        { transform: 'translate(' + fx + 'px, ' + fy + 'px) scale(0.5)' },
        { transform: 'translate(' + tx + 'px, ' + ty + 'px) scale(0.5)' },
      ], { duration: 230 });
    }
  }

  function render() {
    const v = cur;
    flipped = (v.you < 0 || v.you === v.white) === flipManual;
    layoutAll();

    // gezeigte Stellung: live oder nachgespielt
    let boardNow = v.board;
    let last = v.last;
    let check = v.check;
    if (browse !== null) {
      const rp = replayAt(browse);
      boardNow = boardArray(rp);
      const u = browse > 0 ? v.uci[browse - 1] : null;
      last = u ? { from: u.slice(0, 2), to: u.slice(2, 4) } : null;
      check = rp.inCheck() ? sqName(rp.king[rp.turn]) : null;
    }
    // Geisterfigur ablegen, sobald das Ergebnis des Zuges da ist (die echte Figur steht dann schon auf dem Zielfeld)
    const skipTo = parked ? parked.to : -1;
    if (parked && (v.moves.length !== parked.sig || v.roundId !== parked.round || v.outcome)) releaseParked(false);
    const plan = shown && shown.round === round && shown.flipped === flipped ? diffBoards(shown.board, boardNow) : null;
    for (let i = 0; i < 64; i++) setPiece(i, boardNow[i]);
    shown = { round, flipped, board: boardNow.slice() };
    if (plan) playSlides(plan, skipTo);
    for (let i = 0; i < 64; i++) {
      if (pieceEls[i]) pieceEls[i].setAttribute('class', 'sc-pc' + (i === dragFrom || (parked && i === parked.from) ? ' dragging' : ''));
    }

    const play = canPlay();
    if (sel >= 0 && (!play || !isMine(v.board[sel]))) sel = -1;
    const dests = new Set();
    if (play && sel >= 0 && v.legal) for (const m of v.legal) if (m.from === nameOfSq(sel)) dests.add(m.to);
    const lastSet = new Set(last ? [last.from, last.to] : []);

    for (let i = 0; i < 64; i++) {
      const n = nameOfSq(i);
      const piece = boardNow[i];
      const isDest = dests.has(n);
      sq[i].setAttribute('class', 'sc-sq ' + sq[i].getAttribute('data-shade')
        + (i === sel ? ' sel' : '') + (lastSet.has(n) ? ' last' : '') + (n === check ? ' check' : '')
        + (isDest ? ' dest' : '') + (play && isMine(piece) ? ' own' : '') + (isDest && i === dragOver ? ' dragover' : ''));
      hints[i].g.setAttribute('class', 'sc-hint' + (isDest ? (piece ? ' cap' : ' dot') : ''));
      let label = n + ', ' + (piece ? pieceLabel(piece) : 'leer');
      if (i === sel) label += ', ausgewählt';
      if (isDest) label += ', mögliches Ziel';
      if (n === check) label += ', König im Schach';
      sq[i].setAttribute('aria-label', label);
      sq[i].setAttribute('aria-pressed', i === sel ? 'true' : 'false');
      sq[i].setAttribute('aria-disabled', play ? 'false' : 'true');
      sq[i].setAttribute('tabindex', i === cursor ? '0' : '-1');
    }

    board.setAttribute('class', 'sc-board' + (play ? ' sc-live' : ''));
    const bottomColor = flipped ? 'b' : 'w';
    paintBar(bottom, bottomColor, v);
    paintBar(top, bottomColor === 'w' ? 'b' : 'w', v);
    status.textContent = statusText(v);
    rules.textContent = rulesText(v);

    // Remis und Aufgabe
    const playing = v.you >= 0 && !v.outcome;
    const offerFromOther = v.drawOffer !== null && v.drawOffer !== v.you;
    const offerFromMe = v.drawOffer !== null && v.drawOffer === v.you;
    if (!playing) confirmResign = false;
    btnDraw.hidden = !playing || !v.opts.drawOffers || offerFromOther;
    btnDraw.disabled = offerFromMe;
    btnAccept.hidden = btnDecline.hidden = !(playing && v.opts.drawOffers && offerFromOther);
    btnResign.hidden = !playing || confirmResign;
    confirmBox.hidden = !(playing && confirmResign);
    offerText.hidden = v.drawOffer === null || !!v.outcome;
    if (!offerText.hidden) {
      const from = v.seats[v.drawOffer].name;
      offerText.textContent = offerFromMe ? 'Du hast Remis angeboten – warte auf die Antwort.'
        : (v.you >= 0 ? from + ' bietet Remis an.' : from + ' hat Remis angeboten.');
    }

    // Durchblättern
    const len = live();
    nav.hidden = len === 0;
    const sp = shownPly();
    bFirst.disabled = bPrev.disabled = sp <= 0;
    bNext.disabled = bLive.disabled = sp >= len;
    browseInfo.textContent = browse === null ? 'Zug ' + len : 'Stellung nach Zug ' + browse + ' von ' + len;
    renderMoves(v);
    renderPromo();
    tickClocks();
  }

  function tickClocks() {
    const v = cur;
    if (!v || !v.clocks) return;
    const spent = performance.now() - recvAt;
    for (const [bar, color] of [[bottom, flipped ? 'b' : 'w'], [top, flipped ? 'w' : 'b']]) {
      const running = v.clocks.running === color;
      const ms = Math.max(0, v.clocks[color] - (running ? spent : 0));
      bar.clock.textContent = fmtClock(ms);
      bar.clock.setAttribute('aria-label', (color === 'w' ? 'Uhr Weiß ' : 'Uhr Schwarz ') + fmtClock(ms));
      bar.clock.setAttribute('class', 'sc-clock' + (running ? ' run' : '') + (ms < 20000 ? ' low' : ''));
    }
  }

  function update(v) {
    cur = v;
    recvAt = performance.now();
    if (v.roundId !== round) {
      round = v.roundId;
      sel = -1; promo = null; browse = null; flipManual = false; confirmResign = false; movesKey = ''; replay = null;
      shown = null; dragFrom = -1; dragOver = -1; releaseParked(false);
      const own = v.you >= 0 ? v.board.indexOf(v.you === v.white ? 'wK' : 'bk') : -1;
      cursor = own >= 0 ? own : 36;
    } else if (browse !== null && browse >= v.moves.length) {
      browse = null;
    }
    render();
  }

  const iv = setInterval(tickClocks, 100);

  return {
    update,
    destroy() { clearInterval(iv); drag.detach(); releaseParked(false); root.replaceChildren(); },
  };
}
