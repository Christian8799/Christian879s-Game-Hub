import { h, svg } from '../../ui.js';

const SHAPES = [
  () => svg('path', { d: 'M24 24L76 76M76 24L24 76' }),
  () => svg('circle', { cx: 50, cy: 50, r: 29 }),
  () => svg('path', { d: 'M50 18L84 79H16Z' }),
  () => svg('rect', { x: 23, y: 23, width: 54, height: 54, rx: 7 }),
];

const U = 100; // Kantenlänge eines Kästchens in Zeichen-Einheiten
const PAD = 34; // Rand um das Feld

const chipMark = (seat) => svg('svg', { viewBox: '0 0 100 100', class: 'mark', 'aria-hidden': 'true' }, SHAPES[seat % 4]());

function statusText(v) {
  if (v.outcome) return 'Spiel beendet.';
  const cur = v.seats[v.turn];
  if (v.you < 0) return cur.name + ' ist dran – du schaust zu.';
  if (v.turn === v.you) return v.again ? 'Kästchen! Du darfst nochmal.' : 'Du bist dran.';
  if (v.again) return cur.name + (cur.bot ? ' darf nochmal …' : ' darf nochmal.');
  return cur.bot ? cur.name + ' überlegt …' : cur.name + ' ist dran.';
}

function rulesText(v) {
  return 'Zieh einen Strich zwischen zwei Punkten. Wer den vierten Strich eines Kästchens zieht, bekommt es'
    + (v.extra ? ' und darf nochmal.' : '.')
    + ' Wer am Ende die meisten Kästchen hat, gewinnt.';
}

/** Zeichnet das Spielfeld. update(view) wird bei jeder neuen Spielsicht aufgerufen. */
export function mountView(root, ctx) {
  const players = h('div', { class: 'ttt-players' });
  const timerFill = h('div', { class: 'ttt-timer-fill' });
  const timer = h('div', { class: 'ttt-timer', hidden: true }, timerFill);
  const status = h('p', { class: 'ttt-status', 'aria-live': 'polite' });
  const board = svg('svg', { class: 'dab-board', role: 'group', 'aria-label': 'Spielfeld' });
  const rules = h('p', { class: 'ttt-rules' });
  root.append(players, timer, status, board, rules);

  let cur = null;
  let recvAt = 0;
  let dims = '';
  let boxEls = [];
  let edgeEls = [];

  function clicked(i) {
    if (!cur || cur.outcome || cur.you < 0 || cur.turn !== cur.you || cur.lines[i] !== -1) return;
    ctx.act({ t: 'line', i });
  }

  function build(v) {
    const { rows, cols, nH } = v;
    dims = rows + 'x' + cols;
    board.setAttribute('viewBox', '0 0 ' + (cols * U + 2 * PAD) + ' ' + (rows * U + 2 * PAD));
    board.replaceChildren();
    boxEls = [];
    edgeEls = [];
    const boxLayer = svg('g');
    const edgeLayer = svg('g');
    const dotLayer = svg('g');
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = PAD + c * U;
        const y = PAD + r * U;
        const rect = svg('rect', { x, y, width: U, height: U });
        const shape = svg('g', { class: 'dab-mark', transform: 'translate(' + (x + U / 4) + ' ' + (y + U / 4) + ') scale(0.5)' });
        const g = svg('g', { class: 'dab-box' }, rect, shape);
        g._owner = -1;
        g._shape = shape;
        boxEls.push(g);
        boxLayer.append(g);
      }
    }
    for (let i = 0; i < v.lines.length; i++) {
      let x1, y1, x2, y2, name;
      if (i < nH) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        x1 = PAD + c * U; y1 = PAD + r * U; x2 = x1 + U; y2 = y1;
        name = 'Waagerechter Strich, Zeile ' + (r + 1) + ', Spalte ' + (c + 1);
      } else {
        const j = i - nH;
        const r = Math.floor(j / (cols + 1));
        const c = j % (cols + 1);
        x1 = PAD + c * U; y1 = PAD + r * U; x2 = x1; y2 = y1 + U;
        name = 'Senkrechter Strich, Zeile ' + (r + 1) + ', Spalte ' + (c + 1);
      }
      const g = svg('g', { class: 'dab-edge', role: 'button', 'aria-label': name, tabindex: '-1' },
        svg('line', { x1, y1, x2, y2, class: 'dab-line' }),
        svg('line', { x1, y1, x2, y2, class: 'dab-hit' }));
      g.addEventListener('click', () => clicked(i));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clicked(i); }
      });
      edgeEls.push(g);
      edgeLayer.append(g);
    }
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        dotLayer.append(svg('circle', { cx: PAD + c * U, cy: PAD + r * U, r: 8, class: 'dab-dot' }));
      }
    }
    board.append(boxLayer, edgeLayer, dotLayer);
  }

  function update(v) {
    cur = v;
    recvAt = performance.now();
    if (v.rows + 'x' + v.cols !== dims) build(v);
    const canPlay = !v.outcome && v.you >= 0 && v.turn === v.you;
    const fresh = new Set(v.lastBoxes);

    v.boxes.forEach((owner, b) => {
      const g = boxEls[b];
      if (g._owner !== owner) {
        g._shape.replaceChildren();
        if (owner >= 0) g._shape.append(SHAPES[owner % 4]());
        g._owner = owner;
      }
      g.setAttribute('class', 'dab-box' + (owner >= 0 ? ' owned s' + (owner % 4) : '') + (fresh.has(b) ? ' fresh' : ''));
    });

    v.lines.forEach((val, i) => {
      const g = edgeEls[i];
      const open = canPlay && val === -1;
      g.setAttribute('class', 'dab-edge'
        + (val >= 0 ? ' drawn s' + (val % 4) : val === -2 ? ' pre' : '')
        + (open ? ' open' : '')
        + (i === v.last ? ' last' : ''));
      g.setAttribute('tabindex', open ? '0' : '-1');
      g.setAttribute('aria-disabled', open ? 'false' : 'true');
    });

    players.replaceChildren(...v.seats.map((s, i) => h('div', {
      class: 'chip s' + (i % 4) + (i === v.turn ? ' turn' : '') + (i === v.you ? ' me' : ''),
    },
    h('span', { class: 'chip-mark' }, chipMark(i)),
    h('span', { class: 'chip-name', text: s.name + (i === v.you ? ' (du)' : '') }),
    s.bot ? h('span', { class: 'chip-tag', text: 'Bot' }) : null,
    h('span', { class: 'chip-score', text: String(v.scores[i]) }))));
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
