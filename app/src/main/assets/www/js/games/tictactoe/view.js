import { h, svg } from '../../ui.js';

const SHAPES = [
  () => svg('path', { d: 'M24 24L76 76M76 24L24 76' }),
  () => svg('circle', { cx: 50, cy: 50, r: 29 }),
  () => svg('path', { d: 'M50 18L84 79H16Z' }),
  () => svg('rect', { x: 23, y: 23, width: 54, height: 54, rx: 7 }),
];
const EMOJI = ['❌', '⭕', '🔺', '🟦'];

function makeMark(set, seat) {
  if (set === 'emoji') return h('span', { class: 'mark mark-emoji', text: EMOJI[seat % 4] });
  return svg('svg', { viewBox: '0 0 100 100', class: 'mark', 'aria-hidden': 'true' }, SHAPES[seat % 4]());
}

function statusText(v) {
  if (v.outcome) return 'Spiel beendet.';
  const cur = v.seats[v.turn];
  if (v.you < 0) return cur.name + ' ist dran – du schaust zu.';
  if (v.turn === v.you) return 'Du bist dran.';
  return cur.bot ? cur.name + ' überlegt …' : cur.name + ' ist dran.';
}

function rulesText(v) {
  const parts = [];
  parts.push(v.misere
    ? 'Wer eine Reihe aus ' + v.win + ' legt, verliert.'
    : 'Wer zuerst ' + v.win + ' in einer Reihe hat, gewinnt.');
  if (v.gravity) parts.push('Die Steine fallen nach unten.');
  if (v.maxMarks > 0) parts.push('Jeder hat höchstens ' + v.maxMarks + ' Steine – der älteste verschwindet.');
  return parts.join(' ');
}

/** Zeichnet das Spielfeld. update(view) wird bei jeder neuen Spielsicht aufgerufen. */
export function mountView(root, ctx) {
  const players = h('div', { class: 'ttt-players' });
  const timerFill = h('div', { class: 'ttt-timer-fill' });
  const timer = h('div', { class: 'ttt-timer', hidden: true }, timerFill);
  const status = h('p', { class: 'ttt-status', 'aria-live': 'polite' });
  const board = h('div', { class: 'ttt-board' });
  const rules = h('p', { class: 'ttt-rules' });
  root.append(players, timer, status, board, rules);

  let cur = null;
  let recvAt = 0;
  let size = 0;
  let cells = [];

  function build(n) {
    size = n;
    board.style.setProperty('--n', n);
    board.classList.toggle('big', n > 7);
    board.replaceChildren();
    cells = [];
    for (let i = 0; i < n * n; i++) {
      const b = h('button', { class: 'ttt-cell', type: 'button', onclick: () => clicked(i) });
      b._mark = -2;
      cells.push(b);
      board.append(b);
    }
  }

  function clicked(i) {
    if (!cur || cur.outcome || cur.you < 0 || cur.turn !== cur.you) return;
    ctx.act({ t: 'place', r: Math.floor(i / cur.size), c: i % cur.size });
  }

  function update(v) {
    cur = v;
    recvAt = performance.now();
    if (v.size !== size) build(v.size);
    const canPlay = !v.outcome && v.you >= 0 && v.turn === v.you;
    const winSet = new Set(v.line || []);
    const drops = new Set();
    const colFree = new Array(v.size).fill(false);
    for (let c = 0; c < v.size; c++) {
      for (let r = v.size - 1; r >= 0; r--) {
        if (v.cells[r * v.size + c] < 0) { drops.add(r * v.size + c); colFree[c] = true; break; }
      }
    }
    v.cells.forEach((val, i) => {
      const b = cells[i];
      if (b._mark !== val || b._set !== v.symbols) {
        b.replaceChildren();
        if (val >= 0) b.append(makeMark(v.symbols, val));
        b._mark = val;
        b._set = v.symbols;
      }
      const open = canPlay && val < 0 && (!v.gravity || colFree[i % v.size]);
      b.className = 'ttt-cell'
        + (val >= 0 ? ' filled s' + (val % 4) : '')
        + (winSet.has(i) ? ' win' : '')
        + (i === v.last && val >= 0 ? ' last' : '')
        + (i === v.nextRemove ? ' fading' : '')
        + (v.gravity && drops.has(i) && canPlay ? ' drop' : '')
        + (open ? ' open' : '');
      b.disabled = !open;
      const r = Math.floor(i / v.size) + 1;
      const c = (i % v.size) + 1;
      b.setAttribute('aria-label', 'Zeile ' + r + ', Spalte ' + c + ', ' + (val < 0 ? 'frei' : 'von ' + v.seats[val].name));
    });

    players.replaceChildren(...v.seats.map((s, i) => h('div', {
      class: 'chip s' + (i % 4) + (i === v.turn ? ' turn' : '') + (s.out ? ' out' : '') + (i === v.you ? ' me' : ''),
    },
    h('span', { class: 'chip-mark' }, makeMark(v.symbols, i)),
    h('span', { class: 'chip-name', text: s.name + (i === v.you ? ' (du)' : '') }),
    s.bot ? h('span', { class: 'chip-tag', text: 'Bot' }) : null)));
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
