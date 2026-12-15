import { h, svg } from '../../ui.js';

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

/** Zeichnet das Brett. update(view) wird bei jeder neuen Spielsicht aufgerufen. */
export function mountView(root, ctx) {
  const players = h('div', { class: 'ttt-players' });
  const timerFill = h('div', { class: 'ttt-timer-fill' });
  const timer = h('div', { class: 'ttt-timer', hidden: true }, timerFill);
  const status = h('p', { class: 'ttt-status', 'aria-live': 'polite' });
  const board = svg('svg', { class: 'mue-board', viewBox: '0 0 400 400', role: 'group', 'aria-label': 'Spielbrett' });
  const rules = h('p', { class: 'ttt-rules' });
  root.append(players, timer, status, board, rules);

  let cur = null;
  let recvAt = 0;
  let diagBuilt = null;
  let sel = -1;
  let pts = [];
  let millLayer = null;

  function build(diag) {
    diagBuilt = diag;
    board.replaceChildren();
    pts = [];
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
      g.addEventListener('click', () => clicked(i));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clicked(i); }
      });
      pts.push(g);
      pointLayer.append(g);
    }
    board.append(lines, millLayer, pointLayer);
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
        + (i === v.last.to ? ' last' : '')
        + (act ? ' act' : ''));
      g.setAttribute('tabindex', act ? '0' : '-1');
      g.setAttribute('aria-disabled', act ? 'false' : 'true');
      const ring = Math.floor(i / 8) + 1;
      g.setAttribute('aria-label', 'Ring ' + ring + ', Punkt ' + ((i % 8) + 1) + ', ' + (val < 0 ? 'frei' : 'Stein von ' + v.seats[val].name));
    });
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
    paint();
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
    destroy() { clearInterval(iv); root.replaceChildren(); },
  };
}
