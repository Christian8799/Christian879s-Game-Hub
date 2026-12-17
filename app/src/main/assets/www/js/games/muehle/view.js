import { h, svg } from '../../ui.js';
import { attachDrag, animate } from '../dnd.js';

const C = 200; // Mittelpunkt der Zeichenfläche
const HALF = [168, 112, 56]; // halbe Kantenlänge der drei Ringe
const DX = [-1, 0, 1, 1, 1, 0, -1, -1];
const DY = [-1, -1, -1, 0, 1, 1, 1, 0];

const pos = (i) => {
  const r = Math.floor(i / 8);
  const k = i % 8;
  return [C + DX[k] * HALF[r], C + DY[k] * HALF[r]];
};

const chipStone = (seat) => svg('svg', { viewBox: '0 0 24 24', class: 'mue-chipstone s' + (seat % 4), 'aria-hidden': 'true' },
  svg('circle', { cx: 12, cy: 12, r: 9, class: 'mue-stone' }),
  seat % 2 ? svg('circle', { cx: 12, cy: 12, r: 3, class: 'mue-mark' }) : null);

function statusText(v) {
  if (v.outcome) return 'Spiel beendet.';
  const cur = v.seats[v.turn];
  if (v.you < 0) return cur.name + (v.pending ? ' darf einen Stein entfernen' : ' ist dran') + ' – du schaust zu.';
  if (v.turn === v.you) {
    if (v.phase === 'remove') return 'Mühle! Tippe einen gegnerischen Stein an, um ihn zu entfernen.';
    if (v.phase === 'place') return 'Setze einen Stein (noch ' + v.toPlace[v.you] + ' zu setzen).';
    if (v.phase === 'fly') return 'Du darfst springen: erst deinen Stein, dann ein beliebiges freies Feld antippen.';
    return 'Tippe einen Stein an, dann ein freies Nachbarfeld.';
  }
  if (v.pending) return cur.name + ' hat eine Mühle und entfernt einen Stein …';
  return cur.bot ? cur.name + ' überlegt …' : cur.name + ' ist dran.';
}

function rulesText(v) {
  return 'Setzt abwechselnd je ' + v.stones + ' Steine, danach zieht ihr auf angrenzende freie Felder. Drei Steine in einer Linie sind eine Mühle – dann entfernst du einen gegnerischen Stein'
    + (v.protect ? ' (nach Möglichkeit keinen aus einer Mühle).' : '.')
    + (v.fly ? ' Mit nur noch drei Steinen darfst du springen.' : '')
    + ' Wer nur noch zwei Steine hat oder nicht mehr ziehen kann, verliert.';
}

/** Eine Spielfigur (Stein) als kleines SVG, z. B. für die Geisterfigur beim Ziehen. */
function stoneSvg(seat, cls) {
  return svg('svg', { viewBox: '-30 -30 60 60', class: cls + ' s' + (seat % 4), 'aria-hidden': 'true' },
    svg('circle', { r: 21, class: 'mue-stone' }),
    seat % 2 ? svg('circle', { r: 6, class: 'mue-mark' }) : null);
}

/**
 * Vergleicht zwei Stellungen: welche Steine gleiten (from → to), welche neu gesetzt (places) und welche
 * entfernt wurden (fades). null, wenn sich zu viel geändert hat (neue Partie, Wiederverbinden).
 */
export function diffStones(a, b) {
  const filled = [];
  const emptied = [];
  for (let i = 0; i < 24; i++) {
    if (a[i] === b[i]) continue;
    if (b[i] >= 0) filled.push(i);
    if (a[i] >= 0) emptied.push(i);
  }
  if (filled.length + emptied.length === 0 || filled.length + emptied.length > 4) return null;
  const used = new Set();
  const slides = [];
  const places = [];
  for (const i of filled) {
    const j = emptied.find((k) => !used.has(k) && a[k] === b[i]);
    if (j === undefined) places.push(i);
    else { used.add(j); slides.push({ from: j, to: i }); }
  }
  const fades = emptied.filter((k) => !used.has(k)).map((k) => ({ at: k, owner: a[k] }));
  return { slides, places, fades };
}

/** Zeichnet das Brett. update(view) wird bei jeder neuen Spielsicht aufgerufen. */
export function mountView(root, ctx) {
  const players = h('div', { class: 'ttt-players' });
  const timerFill = h('div', { class: 'ttt-timer-fill' });
  const timer = h('div', { class: 'ttt-timer', hidden: true }, timerFill);
  const status = h('p', { class: 'ttt-status', 'aria-live': 'polite' });
  const handTok = h('div', { class: 'mue-handtok', role: 'img', 'aria-label': 'Stein aus der Hand' });
  const handText = h('span', { class: 'mue-handtext', text: 'Ziehe den Stein auf ein freies Feld – oder tippe das Feld an.' });
  const handBar = h('div', { class: 'mue-handbar', hidden: true }, handTok, handText);
  const board = svg('svg', { class: 'mue-board', viewBox: '0 0 400 400', role: 'group', 'aria-label': 'Spielbrett' });
  const rules = h('p', { class: 'ttt-rules' });
  root.append(players, timer, status, handBar, board, rules);

  let cur = null;
  let recvAt = 0;
  let diagBuilt = null;
  let sel = -1;
  let pts = [];
  let millLayer = null;
  let fxLayer = null;
  let stones = []; // je Punkt: { stone, mark } für die Animationen
  let prevPts = null; // zuletzt gezeichnete Stellung (für Gleit-Animationen)
  let dragFrom = -1; // Punkt, von dem gerade ein Stein gezogen wird
  let dragOver = -1; // Zielpunkt unter der gezogenen Figur
  let handDrag = false; // der Stein aus der Hand wird gezogen
  let parked = null; // abgelegte Geisterfigur, die auf das Zug-Ergebnis wartet { ghost, from, to, sig, timer }

  function build(diag) {
    diagBuilt = diag;
    board.replaceChildren();
    pts = [];
    stones = [];
    prevPts = null;
    const lines = svg('g', { class: 'mue-lines' });
    for (let r = 0; r < 3; r++) {
      lines.append(svg('rect', { x: C - HALF[r], y: C - HALF[r], width: 2 * HALF[r], height: 2 * HALF[r] }));
    }
    const links = diag ? [0, 1, 2, 3, 4, 5, 6, 7] : [1, 3, 5, 7];
    for (const k of links) {
      const [x1, y1] = pos(k);
      const [x2, y2] = pos(16 + k);
      lines.append(svg('line', { x1, y1, x2, y2 }));
    }
    millLayer = svg('g', { class: 'mue-mills' });
    const pointLayer = svg('g');
    for (let i = 0; i < 24; i++) {
      const [x, y] = pos(i);
      const g = svg('g', { class: 'mue-pt', role: 'button', tabindex: '-1', transform: 'translate(' + x + ' ' + y + ')' },
        svg('circle', { r: 31, class: 'mue-ring' }),
        svg('circle', { r: 7, class: 'mue-hole' }),
        svg('circle', { r: 21, class: 'mue-stone' }),
        svg('circle', { r: 6, class: 'mue-mark' }),
        svg('circle', { r: 30, class: 'mue-hit' }));
      stones.push({ stone: g.querySelector('.mue-stone'), mark: g.querySelector('.mue-mark') });
      g.addEventListener('click', () => clicked(i));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clicked(i); }
      });
      pts.push(g);
      pointLayer.append(g);
    }
    fxLayer = svg('g', { class: 'mue-fx' });
    board.append(lines, millLayer, pointLayer, fxLayer);
  }

  // ------------------------------------------------------------ Ziehen und Ablegen

  /** Punkt (0–23), der einem Bildschirmpunkt am nächsten liegt (höchstens ~36 Einheiten entfernt), sonst -1. */
  function pointAt(cx, cy) {
    const r = board.getBoundingClientRect();
    if (!r.width || !r.height) return -1;
    const vx = ((cx - r.left) / r.width) * 400;
    const vy = ((cy - r.top) / r.height) * 400;
    let best = -1;
    let bd = 36;
    for (let i = 0; i < 24; i++) {
      const [x, y] = pos(i);
      const d = Math.hypot(vx - x, vy - y);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  function pointCenter(i) {
    const r = board.getBoundingClientRect();
    const [x, y] = pos(i);
    return [r.left + (x / 400) * r.width, r.top + (y / 400) * r.height];
  }

  const myTurn = () => !!cur && !cur.outcome && cur.you >= 0 && cur.turn === cur.you;
  const stoneSize = () => (board.getBoundingClientRect().width / 400) * 62;

  function releaseParked(back) {
    if (!parked) return;
    const p = parked;
    parked = null;
    clearTimeout(p.timer);
    if (back && p.home) {
      const [x, y] = p.home();
      p.ghost.slideTo(x, y, () => { p.ghost.remove(); if (cur) paint(); });
    } else {
      p.ghost.remove();
    }
  }

  function park(ghost, to, home, sig) {
    const [cx, cy] = pointCenter(to);
    ghost.slideTo(cx, cy, null, 90);
    parked = { ghost, to, home, sig, timer: setTimeout(() => releaseParked(true), 1500) };
  }

  const sigOf = (v) => v.pts.join('') + '|' + v.turn + '|' + v.phase;

  // Stein auf dem Brett ziehen (Ziehen- und Springphase)
  const dragStone = attachDrag(board, {
    canStart(e) {
      if (!myTurn() || (cur.phase !== 'move' && cur.phase !== 'fly')) return null;
      const i = pointAt(e.clientX, e.clientY);
      if (i < 0 || !cur.dests[i]) return null;
      return { from: i, seat: cur.pts[i] };
    },
    onStart(p) {
      releaseParked(false);
      sel = p.from;
      dragFrom = p.from;
      paint();
    },
    makeGhost(p) {
      const size = stoneSize();
      return { node: stoneSvg(p.seat, 'mue-dragstone'), w: size * 1.1 };
    },
    onMove(p, c) {
      const t = pointAt(c.x, c.y);
      const ok = t >= 0 && (cur.dests[p.from] || []).includes(t) ? t : -1;
      if (ok !== dragOver) { dragOver = ok; paint(); }
    },
    onDrop(p, c, ghost) {
      const t = pointAt(c.x, c.y);
      dragOver = -1;
      if (!myTurn() || t < 0 || !(cur.dests[p.from] || []).includes(t)) { paint(); return false; }
      park(ghost, t, () => pointCenter(p.from), sigOf(cur));
      parked.from = p.from;
      sel = -1;
      ctx.act({ t: 'move', from: p.from, to: t });
      return true;
    },
    home(p) {
      const [x, y] = pointCenter(p.from);
      return { x, y };
    },
    onEnd() {
      dragFrom = -1;
      dragOver = -1;
      if (cur) paint();
    },
  });

  // Stein aus der Hand auf ein freies Feld ziehen (Setzphase)
  const dragHand = attachDrag(handTok, {
    canStart() {
      return myTurn() && cur.phase === 'place' ? { seat: cur.you } : null;
    },
    onStart() { releaseParked(false); handDrag = true; paint(); },
    makeGhost(p) {
      const size = stoneSize();
      return { node: stoneSvg(p.seat, 'mue-dragstone'), w: size * 1.1 };
    },
    onMove(p, c) {
      const t = pointAt(c.x, c.y);
      const ok = t >= 0 && cur.places.includes(t) ? t : -1;
      if (ok !== dragOver) { dragOver = ok; paint(); }
    },
    onDrop(p, c, ghost) {
      const t = pointAt(c.x, c.y);
      dragOver = -1;
      if (!myTurn() || t < 0 || !cur.places.includes(t)) { paint(); return false; }
      park(ghost, t, () => { const r = handTok.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sigOf(cur));
      ctx.act({ t: 'place', p: t });
      return true;
    },
    home() {
      const r = handTok.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    onEnd() {
      handDrag = false;
      dragOver = -1;
      if (cur) paint();
    },
  });

  // ------------------------------------------------------------ Animationen

  /** Steine gleiten lassen, neue Steine einblenden, entfernte ausblenden. */
  function playDiff(plan, skipTo) {
    for (const f of plan.fades) {
      const [x, y] = pos(f.at);
      const g = svg('g', { transform: 'translate(' + x + ' ' + y + ')', class: 'mue-ghoststone s' + (f.owner % 4) },
        svg('circle', { r: 21, class: 'mue-stone' }),
        f.owner % 2 ? svg('circle', { r: 6, class: 'mue-mark' }) : null);
      fxLayer.append(g);
      const a = animate(g, [{ transform: 'translate(' + x + 'px, ' + y + 'px) scale(1)', opacity: 1 }, { transform: 'translate(' + x + 'px, ' + y + 'px) scale(0.3)', opacity: 0 }], { duration: 320, easing: 'ease-in' });
      if (a) a.onfinish = () => g.remove(); else g.remove();
    }
    for (const sl of plan.slides) {
      if (sl.to === skipTo) continue;
      const [fx, fy] = pos(sl.from);
      const [tx, ty] = pos(sl.to);
      for (const el of [stones[sl.to].stone, stones[sl.to].mark]) {
        animate(el, [{ transform: 'translate(' + (fx - tx) + 'px, ' + (fy - ty) + 'px)' }, { transform: 'translate(0px, 0px)' }], { duration: 260 });
      }
    }
    for (const i of plan.places) {
      if (i === skipTo) continue;
      for (const el of [stones[i].stone, stones[i].mark]) {
        animate(el, [{ transform: 'scale(0.2)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 260 });
      }
    }
  }

  function clicked(i) {
    if (!cur || cur.outcome || cur.you < 0 || cur.turn !== cur.you) return;
    if (cur.phase === 'remove') {
      if (cur.removable.includes(i)) ctx.act({ t: 'remove', p: i });
      return;
    }
    if (cur.phase === 'place') {
      if (cur.places.includes(i)) ctx.act({ t: 'place', p: i });
      return;
    }
    if (sel >= 0 && (cur.dests[sel] || []).includes(i)) {
      const from = sel;
      sel = -1;
      ctx.act({ t: 'move', from, to: i });
      return;
    }
    if (cur.dests[i]) sel = sel === i ? -1 : i;
    else sel = -1;
    paint();
  }

  function paint() {
    const v = cur;
    const mine = !v.outcome && v.you >= 0 && v.turn === v.you;
    const destSet = new Set(mine && sel >= 0 ? v.dests[sel] || [] : []);
    const placeSet = new Set(mine ? v.places : []);
    const remSet = new Set(mine ? v.removable : []);
    v.pts.forEach((val, i) => {
      const g = pts[i];
      const movable = mine && v.dests[i] !== undefined;
      const act = placeSet.has(i) || remSet.has(i) || destSet.has(i) || movable;
      g.setAttribute('class', 'mue-pt'
        + (val >= 0 ? ' filled s' + (val % 4) : ' empty')
        + (val === 1 || val === 3 ? ' alt' : '')
        + (placeSet.has(i) ? ' open' : '')
        + (destSet.has(i) ? ' dest' : '')
        + (remSet.has(i) ? ' rem' : '')
        + (movable ? ' can' : '')
        + (i === sel ? ' sel' : '')
        + (i === dragFrom || (parked && i === parked.from) ? ' dragging' : '')
        + (i === dragOver ? ' over' : '')
        + (i === v.last.to ? ' last' : '')
        + (act ? ' act' : ''));
      g.setAttribute('tabindex', act ? '0' : '-1');
      g.setAttribute('aria-disabled', act ? 'false' : 'true');
      const ring = Math.floor(i / 8) + 1;
      g.setAttribute('aria-label', 'Ring ' + ring + ', Punkt ' + ((i % 8) + 1) + ', ' + (val < 0 ? 'frei' : 'Stein von ' + v.seats[val].name));
    });
    board.setAttribute('class', 'mue-board' + (mine ? ' live' : ''));
    const showHand = mine && v.phase === 'place';
    handBar.hidden = !showHand;
    if (showHand) {
      const seat = v.you % 4;
      if (handTok._seat !== seat) { handTok._seat = seat; handTok.replaceChildren(stoneSvg(seat, 'mue-handstone')); }
      handTok.classList.toggle('drag', handDrag);
      handText.textContent = 'Noch ' + v.toPlace[v.you] + ' zu setzen: ziehe den Stein auf ein freies Feld – oder tippe das Feld an.';
    }
    millLayer.replaceChildren(...v.mills.map((m) => {
      const [x1, y1] = pos(m.cells[0]);
      const [x2, y2] = pos(m.cells[2]);
      return svg('line', { x1, y1, x2, y2, class: 's' + (m.p % 4) });
    }));
  }

  function update(v) {
    cur = v;
    recvAt = performance.now();
    if (diagBuilt !== v.diag) build(v.diag);
    if (v.turn !== v.you || (v.phase !== 'move' && v.phase !== 'fly') || !v.dests[sel]) sel = -1;
    // Geisterfigur ablegen, sobald das Ergebnis des Zuges da ist (der echte Stein steht dann schon auf dem Zielfeld)
    const skipTo = parked ? parked.to : -1;
    if (parked && sigOf(v) !== parked.sig) releaseParked(false);
    const plan = prevPts ? diffStones(prevPts, v.pts) : null;
    paint();
    if (plan) playDiff(plan, skipTo);
    prevPts = v.pts.slice();
    players.replaceChildren(...v.seats.map((s, i) => h('div', {
      class: 'chip s' + (i % 4) + (i === v.turn ? ' turn' : '') + (i === v.you ? ' me' : ''),
    },
    h('span', { class: 'chip-mark' }, chipStone(i)),
    h('span', { class: 'chip-name', text: s.name + (i === v.you ? ' (du)' : '') }),
    s.bot ? h('span', { class: 'chip-tag', text: 'Bot' }) : null,
    h('span', { class: 'chip-score', title: 'Steine insgesamt', text: String(v.total[i]) }),
    v.toPlace[i] > 0 ? h('span', { class: 'chip-hand', text: '+' + v.toPlace[i] + ' in der Hand' }) : null)));
    status.textContent = statusText(v);
    rules.textContent = rulesText(v);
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
    destroy() { clearInterval(iv); dragStone.detach(); dragHand.detach(); releaseParked(false); root.replaceChildren(); },
  };
}
