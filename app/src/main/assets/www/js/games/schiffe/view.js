// Ansicht für „Schiffe versenken“: Flotte platzieren (Dock, Vorschau), Schlacht mit Fadenkreuz und „Feuer!“, aufgedeckte Flotten am Ende.

import { h, svg } from '../../ui.js';
import { useStyle } from '../style.js';
import { autoPlace, placeError, shipCells, coordName, COLS } from './rules.js';

const SHAPES = [
  () => svg('path', { d: 'M24 24L76 76M76 24L24 76' }),
  () => svg('circle', { cx: 50, cy: 50, r: 29 }),
  () => svg('path', { d: 'M50 18L84 79H16Z' }),
  () => svg('rect', { x: 23, y: 23, width: 54, height: 54, rx: 7 }),
];
const chipMark = (seat) => svg('svg', { viewBox: '0 0 100 100', class: 'mark', 'aria-hidden': 'true' }, SHAPES[seat % 4]());

const names = (list) => list.map((s) => s.name).join(', ');
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

// ------------------------------------------------------------ Texte

function rulesText(v) {
  const shots = { one: 'Ein Schuss pro Zug', again: 'Nach einem Treffer darf man nochmal schießen', salvo: 'Salve: so viele Schüsse wie man Schiffe hat' }[v.shots];
  return 'Flotte: ' + v.fleet.join(', ') + ' · ' + (v.touch ? 'Schiffe dürfen sich berühren' : 'Schiffe berühren sich nicht') + ' · ' + shots
    + (v.sunkInfo ? '' : ' · „Versenkt“ wird nicht gemeldet');
}

function lastText(v) {
  if (v.lapse >= 0) return 'Zeit abgelaufen: ' + (v.lapse === v.you ? 'Du verpasst' : v.seats[v.lapse].name + ' verpasst') + ' den Zug.';
  const l = v.last;
  if (!l) return '';
  const by = l.by === v.you ? 'Du hast' : v.seats[l.by].name + ' hat';
  const at = l.target === v.you ? 'bei dir' : 'bei ' + v.seats[l.target].name;
  let t;
  if (l.res === 'sunk') t = by + ' ' + at + ' ein Schiff der Länge ' + l.len + ' versenkt!';
  else if (l.res === 'hit') t = by + ' ' + at + ' ' + coordName(l.r, l.c) + ' getroffen.';
  else t = by + ' ' + at + ' ' + coordName(l.r, l.c) + ' verfehlt.';
  if (l.out) t += ' ' + (l.target === v.you ? 'Deine Flotte ist versenkt!' : 'Die Flotte von ' + v.seats[l.target].name + ' ist versenkt!');
  return (l.auto ? 'Zeit abgelaufen: ' : '') + t;
}

/** Wie viele Schiffe schwimmen noch? Je Flottenlänge ein Eintrag { len, gone }. */
function pipsOf(v, i) {
  const sunk = v.fields[i].sunk.map((s) => s.len);
  return v.fleet.map((len) => {
    const k = sunk.indexOf(len);
    if (k >= 0) sunk.splice(k, 1);
    return { len, gone: k >= 0 };
  });
}

// ------------------------------------------------------------ Spielfeld

/** Ein Spielfeld aus Knöpfen. Die Beschriftung der Felder macht drawBoard(). */
function makeBoard(n, label, handlers = {}) {
  const el = h('div', { class: 'sv-board', role: 'group', 'aria-label': label });
  el.style.setProperty('--n', String(n));
  const cells = [];
  el.append(h('span', { class: 'sv-corner', 'aria-hidden': 'true' }));
  for (let c = 0; c < n; c++) el.append(h('span', { class: 'sv-lab', 'aria-hidden': 'true', text: COLS[c] }));
  let rove = 0;
  const focusAt = (r, c) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    cells[rove].setAttribute('tabindex', '-1');
    rove = r * n + c;
    cells[rove].setAttribute('tabindex', '0');
    cells[rove].focus();
  };
  for (let r = 0; r < n; r++) {
    el.append(h('span', { class: 'sv-lab', 'aria-hidden': 'true', text: String(r + 1) }));
    for (let c = 0; c < n; c++) {
      const cell = h('button', { class: 'sv-cell', type: 'button', tabindex: r === 0 && c === 0 ? '0' : '-1' });
      cell.addEventListener('click', () => handlers.click?.(r, c));
      cell.addEventListener('pointerenter', () => handlers.hover?.(r, c));
      cell.addEventListener('focus', () => {
        cells[rove].setAttribute('tabindex', '-1');
        rove = r * n + c;
        cell.setAttribute('tabindex', '0');
        handlers.hover?.(r, c);
      });
      cell.addEventListener('pointerleave', () => handlers.leave?.());
      cell.addEventListener('blur', () => handlers.leave?.());
      cell.addEventListener('keydown', (e) => {
        const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
        if (d) { e.preventDefault(); focusAt(r + d[0], c + d[1]); }
      });
      cells.push(cell);
      el.append(cell);
    }
  }
  return { el, cells, n };
}

/**
 * Zeichnet ein Spielfeld.
 * st: grid (Zeilen aus '.', 'o', 'x', 's' oder null), ships ([{r,c,len,dir,sunk}]), shipWord, blank (Wort für unbekannte Felder),
 *     cross, last ({r,c} oder null), preview ({ cells: Set, ok }), active (Felder anklickbar), mode ('place' = alle Felder, sonst nur unbekannte)
 */
function drawBoard(b, st) {
  const n = b.n;
  const shipAt = new Map();
  for (const s of st.ships || []) {
    shipCells(s).forEach(([r, c], k) => {
      shipAt.set(r * n + c, { dir: s.dir, pos: s.len === 1 ? 'solo' : k === 0 ? 'start' : k === s.len - 1 ? 'end' : 'mid', sunk: !!s.sunk });
    });
  }
  const lastIdx = st.last ? st.last.r * n + st.last.c : -1;
  const crossIdx = st.cross ? st.cross.r * n + st.cross.c : -1;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const idx = r * n + c;
      const code = st.grid ? st.grid[r][c] : '.';
      const sh = shipAt.get(idx);
      const hit = code === 'x' || code === 's';
      const live = !!st.active && (st.mode === 'place' || code === '.');
      const cls = ['sv-cell'];
      if (sh) cls.push('sv-ship', 'sv-' + sh.dir, 'sv-' + sh.pos);
      if ((sh && sh.sunk) || code === 's') cls.push('sv-sunk');
      if (code === 'o') cls.push('sv-water');
      if (hit) cls.push('sv-hit');
      if (live) cls.push('sv-open');
      if (idx === crossIdx) cls.push('sv-cross');
      if (idx === lastIdx) cls.push('sv-lastshot');
      if (st.preview && st.preview.cells.has(idx)) cls.push(st.preview.ok ? 'sv-pv-ok' : 'sv-pv-bad');
      let what;
      if (code === 'o') what = 'Wasser';
      else if (hit) what = (sh ? st.shipWord + ', ' : '') + 'Treffer' + (code === 's' || (sh && sh.sunk) ? ', versenkt' : '');
      else what = sh ? st.shipWord : (st.blank || 'unbekannt');
      if (idx === crossIdx) what += ', Fadenkreuz';
      const key = cls.join(' ') + '|' + what + '|' + live;
      const cell = b.cells[idx];
      if (cell._key !== key) {
        cell._key = key;
        cell.className = cls.join(' ');
        cell.setAttribute('aria-label', coordName(r, c) + ': ' + what);
        cell.setAttribute('aria-disabled', live ? 'false' : 'true');
      }
    }
  }
}

// ------------------------------------------------------------ Ansicht

/** Zeichnet das Spiel. update(view) wird bei jeder neuen Spielsicht aufgerufen. */
export function mountView(root, ctx) {
  useStyle(import.meta.url);
  const players = h('div', { class: 'ttt-players' });
  const timerFill = h('div', { class: 'ttt-timer-fill' });
  const timer = h('div', { class: 'ttt-timer', hidden: true }, timerFill);
  const status = h('p', { class: 'ttt-status', 'aria-live': 'polite' });
  const lastEl = h('p', { class: 'sv-last', 'aria-live': 'polite' });
  const stage = h('div', { class: 'sv-stage' });
  const rules = h('p', { class: 'ttt-rules' });
  root.append(players, timer, status, lastEl, stage, rules);

  let cur = null;
  let recvAt = 0;
  let key = '';
  let ui = null;
  // Lokaler Zustand (pro Runde): gesetzte Schiffe je Flottenplatz, gewähltes Schiff, Richtung, Zielfeld, Fadenkreuz
  let slots = [];
  let selK = -1;
  let dir = 'h';
  let target = -1;
  let cross = null;
  let preview = null;
  let note = '';

  const me = () => (cur && cur.you >= 0 ? cur.seats[cur.you] : null);
  const isReady = () => !!(me() && cur.ready[me().id]);
  const placed = () => slots.filter(Boolean);
  const nextFree = () => slots.findIndex((s) => !s);
  const canFire = () => !!cur && cur.phase === 'battle' && cur.you >= 0 && cur.turn === cur.you;
  const firstTarget = (v) => {
    const alive = v.seats.map((s, i) => i).filter((i) => i !== v.you && !v.seats[i].out);
    return alive.length ? alive[0] : v.seats.findIndex((s, i) => i !== v.you);
  };

  function initLocal(v) {
    slots = v.fleet.map(() => null);
    for (const s of (v.mine && v.mine.ships) || []) {
      const k = v.fleet.findIndex((len, j) => len === s.len && !slots[j]);
      if (k >= 0) slots[k] = { r: s.r, c: s.c, len: s.len, dir: s.dir };
    }
    selK = nextFree();
    dir = 'h';
    target = firstTarget(v);
    cross = null;
    preview = null;
    note = '';
  }

  // ------------------------------------------------------------ Platzieren

  /** Lage des gewählten Schiffs bei Tipp auf (r, c): schiebt es nach innen, wenn es über den Rand ragen würde. */
  function shipAt(r, c) {
    const len = cur.fleet[selK];
    return { r: dir === 'v' ? Math.min(r, cur.size - len) : r, c: dir === 'h' ? Math.min(c, cur.size - len) : c, len, dir };
  }

  function placeClick(r, c) {
    if (!cur || cur.phase !== 'place' || cur.you < 0 || isReady()) return;
    const k = slots.findIndex((s) => s && shipCells(s).some(([rr, cc]) => rr === r && cc === c));
    if (k >= 0) { // ein gesetztes Schiff antippen nimmt es wieder auf
      dir = slots[k].dir;
      slots[k] = null;
      selK = k;
      note = '';
    } else if (selK < 0) {
      note = 'Alle Schiffe sind gesetzt. Tippe ein Schiff an, um es zu verschieben.';
    } else {
      const ship = shipAt(r, c);
      const err = placeError(cur.size, cur.touch, placed(), ship);
      if (err) note = err;
      else { slots[selK] = ship; selK = nextFree(); note = ''; }
    }
    preview = null;
    renderAll();
  }

  function placeHover(r, c) {
    if (!cur || cur.phase !== 'place' || isReady() || selK < 0) return;
    const ship = shipAt(r, c);
    preview = { cells: new Set(shipCells(ship).map(([rr, cc]) => rr * cur.size + cc)), ok: !placeError(cur.size, cur.touch, placed(), ship) };
    renderPlace();
  }

  function placeLeave() {
    if (!preview) return;
    preview = null;
    if (cur) renderPlace();
  }

  function takeShips(list) {
    slots = cur.fleet.map(() => null);
    for (const s of list) slots[cur.fleet.findIndex((len, j) => len === s.len && !slots[j])] = s;
    selK = nextFree();
  }

  function rotate() {
    if (isReady()) return;
    dir = dir === 'h' ? 'v' : 'h';
    renderAll();
  }

  // ------------------------------------------------------------ Kampf

  function battleClick(r, c) {
    if (!canFire() || target < 0 || cur.seats[target].out || cur.fields[target].grid[r][c] !== '.') return;
    cross = { target, r, c };
    renderAll();
  }

  function fire() {
    if (!canFire() || !cross) return;
    ctx.act({ t: 'shoot', target: cur.seats[cross.target].id, r: cross.r, c: cross.c });
    cross = null;
    renderAll();
  }

  // ------------------------------------------------------------ Aufbau

  function build(v) {
    stage.replaceChildren();
    const n = v.size;
    ui = {};

    // Platzieren (nur für Mitspieler); Zuschauer sehen eine Warteliste
    ui.wait = h('section', { class: 'card sv-wait', hidden: true });
    ui.place = h('section', { class: 'sv-place', hidden: true });
    if (v.you >= 0) {
      ui.pboard = makeBoard(n, 'Deine Flotte', { click: placeClick, hover: placeHover, leave: placeLeave });
      ui.dock = v.fleet.map((len, k) => h('button', { class: 'sv-dock-item', type: 'button', 'aria-label': 'Schiff der Länge ' + len, onclick: () => { selK = k; note = ''; renderAll(); } },
        Array.from({ length: len }, () => h('span', { class: 'sv-seg' }))));
      ui.dockBox = h('div', { class: 'sv-dock' }, ui.dock);
      ui.rotate = h('button', { class: 'btn small', type: 'button', onclick: rotate });
      ui.random = h('button', { class: 'btn small', type: 'button', onclick: () => { takeShips(autoPlace({ size: n, touch: v.touch, lens: v.fleet }, Math.random)); note = ''; renderAll(); } }, 'Zufällig');
      ui.clear = h('button', { class: 'btn small', type: 'button', onclick: () => { slots = slots.map(() => null); selK = nextFree(); note = ''; renderAll(); } }, 'Leeren');
      ui.go = h('button', { class: 'btn primary big', type: 'button', onclick: () => ctx.act({ t: 'ready', ships: placed().map((s) => ({ r: s.r, c: s.c, len: s.len, dir: s.dir })) }) }, 'Bereit');
      ui.undo = h('button', { class: 'btn big', type: 'button', onclick: () => ctx.act({ t: 'unready' }) }, 'Doch noch nicht');
      ui.note = h('p', { class: 'sv-note', 'aria-live': 'polite' });
      ui.place.append(ui.pboard.el, ui.dockBox, h('div', { class: 'sv-tools' }, ui.rotate, ui.random, ui.clear), ui.note, ui.go, ui.undo);
      ui.place.addEventListener('keydown', (e) => { if (e.key === 'r' || e.key === 'R') rotate(); });
    }

    // Kampf
    ui.battle = h('section', { class: 'sv-battle', hidden: true });
    ui.tabs = v.seats.map((s, i) => h('button', { class: 'sv-tab', type: 'button', onclick: () => { target = i; cross = null; renderAll(); } }));
    ui.tabBox = h('div', { class: 'sv-tabs' }, ui.tabs);
    ui.tcap = h('h3', { class: 'sv-cap' });
    ui.tboard = makeBoard(n, 'Feld des Gegners', { click: battleClick });
    ui.fire = h('button', { class: 'btn primary big sv-fire', type: 'button', onclick: fire });
    ui.battle.append(ui.tabBox, ui.tcap, ui.tboard.el, ui.fire);
    if (v.you >= 0) {
      ui.oboard = makeBoard(n, 'Deine Flotte');
      ui.oboard.el.classList.add('sv-mini');
      ui.battle.append(h('h3', { class: 'sv-cap', text: 'Deine Flotte' }), ui.oboard.el);
    }

    // Ende: alle Flotten aufgedeckt
    ui.over = h('section', { class: 'sv-over', hidden: true });
    ui.finals = v.seats.map((s) => {
      const board = makeBoard(n, 'Flotte von ' + s.name);
      const cap = h('h3', { class: 'sv-cap' });
      ui.over.append(h('div', { class: 'sv-final' }, cap, board.el));
      return { cap, board };
    });
    stage.append(ui.wait, ui.place, ui.battle, ui.over);
  }

  // ------------------------------------------------------------ Zeichnen

  function statusText(v) {
    if (v.phase === 'over') return 'Spiel beendet.';
    if (v.phase === 'place') {
      if (v.you < 0) return 'Die Spieler platzieren ihre Flotten …';
      const open = v.seats.filter((s) => !v.ready[s.id]);
      if (isReady()) return open.length ? 'Du bist bereit. Warte auf ' + names(open) + ' …' : 'Gleich geht es los.';
      return slots.every(Boolean) ? 'Alle Schiffe sind gesetzt. Tippe auf „Bereit“.' : 'Platziere deine Flotte: noch ' + plural(slots.filter((s) => !s).length, 'Schiff', 'Schiffe') + '.';
    }
    const who = v.seats[v.turn];
    if (v.you < 0) return who.name + ' ist dran – du schaust zu.';
    if (v.turn !== v.you) return who.bot ? who.name + ' überlegt …' : who.name + ' ist dran.';
    const more = v.shots === 'salvo' ? ' (noch ' + plural(v.shotsLeft, 'Schuss', 'Schüsse') + ')' : '';
    if (cross) return 'Fadenkreuz auf ' + coordName(cross.r, cross.c) + ' bei ' + v.seats[cross.target].name + ': Feuer!' + more;
    if (v.shots === 'again' && v.last && v.last.by === v.you && v.last.res !== 'water') return 'Treffer! Du darfst nochmal.';
    return 'Du bist dran: Tippe ein Feld bei ' + (target >= 0 ? v.seats[target].name : 'einem Gegner') + ' an.' + more;
  }

  function renderChips(v) {
    players.replaceChildren(...v.seats.map((s, i) => {
      const extra = [];
      if (v.phase === 'place') extra.push(h('span', { class: 'chip-tag', text: v.ready[s.id] ? 'bereit' : 'platziert …' }));
      else if (v.sunkInfo && !s.out) {
        extra.push(h('span', { class: 'sv-pips', role: 'img', 'aria-label': v.fields[i].left + ' von ' + v.fleet.length + ' Schiffen übrig' },
          pipsOf(v, i).map((p) => {
            const pip = h('span', { class: 'sv-pip' + (p.gone ? ' gone' : '') });
            pip.style.setProperty('--len', String(p.len));
            return pip;
          })));
      }
      if (s.out) extra.push(h('span', { class: 'chip-tag', text: 'versenkt' }));
      return h('div', { class: 'chip s' + (i % 4) + (i === v.turn ? ' turn' : '') + (i === v.you ? ' me' : '') + (s.out ? ' out' : '') },
        h('span', { class: 'chip-mark' }, chipMark(i)),
        h('span', { class: 'chip-name', text: s.name + (i === v.you ? ' (du)' : '') }),
        s.bot ? h('span', { class: 'chip-tag', text: 'Bot' }) : null,
        extra);
    }));
  }

  function renderPlace() {
    const ready = isReady();
    drawBoard(ui.pboard, { grid: null, ships: placed(), shipWord: 'Dein Schiff', blank: 'Wasser', active: !ready, mode: 'place', preview: ready ? null : preview });
    ui.dock.forEach((item, k) => {
      item.hidden = !!slots[k];
      item.classList.toggle('sel', k === selK);
      item.setAttribute('aria-pressed', String(k === selK));
      item.disabled = ready;
    });
    ui.dockBox.classList.toggle('vert', dir === 'v');
    ui.rotate.textContent = dir === 'h' ? 'Drehen (waagerecht ↔)' : 'Drehen (senkrecht ↕)';
    ui.rotate.disabled = ready;
    ui.random.disabled = ready;
    ui.clear.disabled = ready || !placed().length;
    ui.go.hidden = ready;
    ui.go.disabled = !slots.every(Boolean);
    ui.undo.hidden = !ready;
    ui.note.textContent = note;
  }

  function renderWait(v) {
    ui.wait.replaceChildren(h('h2', { text: 'Flotten werden platziert' }),
      ...v.seats.map((s) => h('p', { text: s.name + (v.ready[s.id] ? ': bereit' : ': platziert …') })));
  }

  function renderBattle(v) {
    const seated = v.you >= 0;
    if (target < 0 || target === v.you || target >= v.seats.length) target = firstTarget(v);
    if (cross && (!canFire() || cross.target !== target || v.fields[cross.target].grid[cross.r][cross.c] !== '.')) cross = null;
    ui.tabBox.hidden = v.seats.filter((s, i) => i !== v.you).length < 2;
    ui.tabs.forEach((tab, i) => {
      tab.hidden = i === v.you;
      tab.setAttribute('aria-pressed', String(i === target));
      tab.classList.toggle('sel', i === target);
      tab.classList.toggle('out', v.seats[i].out);
      tab.textContent = v.seats[i].name + (v.seats[i].out ? ' (versenkt)' : '');
    });
    const f = v.fields[target];
    const tseat = v.seats[target];
    ui.tcap.textContent = 'Feld von ' + tseat.name;
    drawBoard(ui.tboard, {
      grid: f.grid,
      ships: f.sunk.map((s) => ({ ...s, sunk: true })),
      shipWord: 'Schiff',
      cross: cross && cross.target === target ? cross : null,
      last: v.last && v.last.target === target ? v.last : null,
      active: canFire() && !tseat.out,
    });
    ui.tboard.el.setAttribute('aria-label', 'Feld von ' + tseat.name);
    ui.fire.hidden = !seated;
    ui.fire.disabled = !(canFire() && cross);
    ui.fire.textContent = v.shots === 'salvo' && canFire() ? 'Feuer! (noch ' + plural(v.shotsLeft, 'Schuss', 'Schüsse') + ')' : 'Feuer!';
    if (seated) {
      drawBoard(ui.oboard, {
        grid: v.fields[v.you].grid,
        ships: v.mine ? v.mine.ships : [],
        shipWord: 'Dein Schiff',
        last: v.last && v.last.target === v.you ? v.last : null,
      });
    }
  }

  function renderOver(v) {
    v.seats.forEach((s, i) => {
      const grid = v.fields[i].grid;
      const ships = v.fleets[i].map((sh) => ({ ...sh, sunk: shipCells(sh).every(([r, c]) => grid[r][c] !== '.') }));
      ui.finals[i].cap.textContent = (i === v.you ? 'Deine Flotte' : 'Flotte von ' + s.name) + (s.out ? ' (versenkt)' : ' (übrig)');
      drawBoard(ui.finals[i].board, { grid, ships, shipWord: i === v.you ? 'Dein Schiff' : 'Schiff', last: v.last && v.last.target === i ? v.last : null });
    });
  }

  function renderAll() {
    const v = cur;
    if (!v) return;
    renderChips(v);
    status.textContent = statusText(v);
    lastEl.textContent = lastText(v);
    rules.textContent = rulesText(v);
    ui.wait.hidden = !(v.phase === 'place' && v.you < 0);
    ui.place.hidden = !(v.phase === 'place' && v.you >= 0);
    ui.battle.hidden = v.phase !== 'battle';
    ui.over.hidden = v.phase !== 'over';
    if (v.phase === 'place') { if (v.you >= 0) renderPlace(); else renderWait(v); } else if (v.phase === 'battle') renderBattle(v);
    else renderOver(v);
    tickTimer();
  }

  function update(v) {
    cur = v;
    recvAt = performance.now();
    const k = [v.roundId, v.size, v.seats.length, v.you, v.fleet.join(',')].join('|');
    if (k !== key) { key = k; build(v); initLocal(v); }
    renderAll();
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
