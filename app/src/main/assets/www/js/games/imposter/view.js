import { h, svg } from '../../ui.js';
import { useStyle } from '../style.js';

const SHAPES = [
  () => svg('path', { d: 'M24 24L76 76M76 24L24 76' }),
  () => svg('circle', { cx: 50, cy: 50, r: 29 }),
  () => svg('path', { d: 'M50 18L84 79H16Z' }),
  () => svg('rect', { x: 23, y: 23, width: 54, height: 54, rx: 7 }),
];
const mark = (seat) => svg('svg', { viewBox: '0 0 100 100', class: 'mark', 'aria-hidden': 'true' }, SHAPES[seat % 4]());

const ROLE = { imposter: 'Imposter', crew: 'Crew' };
const nameById = (v, id) => v.seats.find((s) => s.id === id)?.name ?? '?';
const myId = (v) => (v.you >= 0 ? v.seats[v.you].id : null);
const amOut = (v) => v.you >= 0 && v.seats[v.you].out;

// ------------------------------------------------------------ Texte

function resultHeadline(v) {
  const r = v.result;
  if (!r) return '';
  const names = r.out.map((o) => nameById(v, o.id)).join(' und ');
  if (r.outcome === 'out') {
    let tail = '';
    if (r.out.every((o) => o.role)) {
      const imps = r.out.filter((o) => o.role === 'imposter').length;
      if (r.out.length === 1) tail = imps ? ' – ein Imposter!' : ' – kein Imposter.';
      else tail = ' – darunter ' + (imps === 0 ? 'kein Imposter.' : imps === 1 ? 'ein Imposter.' : imps + ' Imposter.');
    }
    return names + (r.out.length > 1 ? ' fliegen raus' : ' fliegt raus') + tail;
  }
  if (r.outcome === 'runoff') return 'Stimmengleichstand – es gibt gleich eine Stichwahl.';
  if (r.outcome === 'tie') return 'Stimmengleichstand – niemand fliegt raus.';
  return 'Niemand hat eine Stimme bekommen – keiner fliegt raus.';
}

function statusText(v) {
  const me = v.you;
  switch (v.phase) {
    case 'reveal':
      if (me < 0) return 'Die Rollen werden verteilt.';
      return v.me.done ? 'Warte auf die anderen (noch ' + v.pending.length + ') …' : 'Sieh dir deine Karte an – und zeig sie niemandem!';
    case 'hints': {
      const cur = v.seats[v.turn];
      const typed = v.hintMode === 'typed';
      const rnd = v.hintRounds > 1 ? ' (Hinweis ' + v.round + ' von ' + v.hintRounds + ')' : '';
      if (v.turn === me) return (typed ? 'Du bist dran: Gib einen Hinweis.' : 'Du bist dran: Sag deinen Hinweis laut.') + rnd;
      return cur.name + (cur.bot ? ' überlegt …' : typed ? ' ist dran.' : ' sagt einen Hinweis.') + rnd;
    }
    case 'discuss':
      return 'Diskussion: Wer kennt das Wort nicht?';
    case 'vote': {
      const kind = v.vote.runoff ? 'Stichwahl' : 'Abstimmung';
      const count = ' (' + v.vote.voted + ' von ' + v.vote.total + ')';
      if (me < 0 || amOut(v)) return kind + ': Die anderen stimmen ab' + count + '.';
      if (v.vote.mine) return 'Deine Stimme ist abgegeben' + count + '.';
      return kind + ': Wen hältst du für den Imposter?';
    }
    case 'voteResult':
      return resultHeadline(v);
    case 'guess': {
      if (v.guess.by.includes(myId(v))) {
        return v.guess.done.includes(myId(v)) ? 'Dein Tipp ist abgegeben.' : 'Du bist entlarvt! Rate das Wort, um doch noch zu gewinnen.';
      }
      return v.guess.by.map((id) => nameById(v, id)).join(' und ') + ' versuch' + (v.guess.by.length > 1 ? 'en' : 't') + ', das Wort zu erraten.';
    }
    default:
      if (!v.outcome) return '';
      if (v.outcome.team === 'crew') return 'Die Crew gewinnt!';
      return v.imposters === 1 ? 'Der Imposter gewinnt!' : 'Die Imposter gewinnen!';
  }
}

function rulesText(v) {
  return 'Die Crew kennt ein geheimes Wort, ' + (v.imposters === 1 ? 'der Imposter' : 'die Imposter')
    + ' nicht. Gebt reihum Hinweise, ohne das Wort zu nennen, und stimmt dann ab, wer es nicht kennt.';
}

// ------------------------------------------------------------ Ansicht

/** Zeichnet das Spiel. update(view) wird bei jeder neuen Spielsicht aufgerufen. */
export function mountView(root, ctx) {
  useStyle(import.meta.url);

  const players = h('div', { class: 'ttt-players' });
  const timerFill = h('div', { class: 'ttt-timer-fill' });
  const timer = h('div', { class: 'ttt-timer', hidden: true }, timerFill);
  const status = h('p', { class: 'ttt-status', 'aria-live': 'polite' });

  // Geheime Karte
  const cardBtn = h('button', { class: 'btn small im-card-toggle', type: 'button', 'aria-expanded': 'false' });
  const cardFace = h('div', { class: 'im-secret-face' });
  const card = h('section', { class: 'card im-secret', hidden: true }, cardFace, cardBtn);

  // Aktionsbereiche (je einer pro Phase)
  const ackBtn = h('button', { class: 'btn primary big im-ack', type: 'button', onclick: () => ctx.act({ t: 'ack' }) }, 'Verstanden');
  const ackBox = h('div', { class: 'im-action', hidden: true }, ackBtn);

  const hintInput = h('input', {
    type: 'text', class: 'im-input', maxlength: 24, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    placeholder: 'Ein Wort', 'aria-label': 'Dein Hinweis',
  });
  const hintSend = h('button', { class: 'btn primary im-send', type: 'button' }, 'Senden');
  const hintDone = h('button', { class: 'btn primary big im-done', type: 'button', onclick: () => ctx.act({ t: 'hint' }) }, 'Fertig');
  const hintTyped = h('div', { class: 'im-row' }, hintInput, hintSend);
  const hintBox = h('div', { class: 'im-action', hidden: true }, hintTyped, hintDone);
  const sendHint = () => ctx.act({ t: 'hint', text: hintInput.value });
  hintSend.addEventListener('click', sendHint);
  hintInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sendHint(); } });

  const readyBtn = h('button', { class: 'btn primary big im-ready', type: 'button', onclick: () => ctx.act({ t: 'ready' }) }, 'Weiter zur Abstimmung');
  const discussInfo = h('p', { class: 'im-info' });
  const discussBox = h('div', { class: 'im-action', hidden: true }, readyBtn, discussInfo);

  const candGrid = h('div', { class: 'im-cands', role: 'group', 'aria-label': 'Abstimmen' });
  const voteConfirm = h('button', { class: 'btn primary big im-vote-confirm', type: 'button' }, 'Abstimmen');
  const voteMine = h('p', { class: 'im-info im-mine' });
  const voteChange = h('button', { class: 'btn small im-vote-change', type: 'button' }, 'Stimme ändern');
  const voteInfo = h('p', { class: 'im-info' });
  const voteBox = h('div', { class: 'im-action', hidden: true }, candGrid, voteConfirm, voteMine, voteChange, voteInfo);

  const resultList = h('ul', { class: 'im-rows' });
  const resultNext = h('button', { class: 'btn primary big im-result-next', type: 'button', onclick: () => ctx.act({ t: 'ready' }) }, 'Weiter');
  const resultInfo = h('p', { class: 'im-info' });
  const resultBox = h('div', { class: 'card im-result', hidden: true }, resultList, resultNext, resultInfo);

  const guessInput = h('input', {
    type: 'text', class: 'im-input im-guess-input', maxlength: 30, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    placeholder: 'Das Wort', 'aria-label': 'Dein Tipp',
  });
  const guessSend = h('button', { class: 'btn primary im-guess-send', type: 'button' }, 'Raten');
  const guessInfo = h('p', { class: 'im-info' });
  const guessBox = h('div', { class: 'im-action', hidden: true }, h('div', { class: 'im-row' }, guessInput, guessSend), guessInfo);
  const sendGuess = () => ctx.act({ t: 'guess', text: guessInput.value });
  guessSend.addEventListener('click', sendGuess);
  guessInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sendGuess(); } });

  const overBox = h('section', { class: 'card im-over', hidden: true });
  const board = h('div', { class: 'im-board' });
  const rules = h('p', { class: 'ttt-rules' });

  root.append(players, timer, status, card, ackBox, hintBox, discussBox, voteBox, resultBox, guessBox, overBox, board, rules);

  let cur = null;
  let recvAt = 0;
  let roundId = null;
  let lastPhase = null;
  let shown = false; // Karte aufgedeckt?
  let sel = null; // gewähltes Abstimmungsziel
  let editing = false;
  let voteKey = '';
  let candEls = new Map();
  let wasMyTurn = false;

  // ------------------------------------------------------------ Teile

  function renderCard(v) {
    const visible = v.me && v.phase !== 'over';
    card.hidden = !visible;
    if (!visible) return;
    const m = v.me;
    const out = amOut(v);
    const showable = !out || m.role === 'imposter' || v.phase === 'guess';
    cardBtn.hidden = !showable;
    cardBtn.textContent = shown ? 'Karte verbergen' : 'Karte ansehen';
    cardBtn.setAttribute('aria-expanded', shown ? 'true' : 'false');
    card.className = 'card im-secret' + (shown ? ' open ' + m.role : '');
    if (!shown) {
      cardFace.replaceChildren(h('p', { class: 'im-secret-cover', text: out ? 'Du bist raus.' : 'Deine geheime Karte' }));
      return;
    }
    const lines = [];
    if (m.role === 'crew') {
      lines.push(h('p', { class: 'im-role', text: 'Du gehörst zur Crew' }));
      if (m.word) lines.push(h('p', { class: 'im-word', text: m.word }));
      else lines.push(h('p', { class: 'im-info', text: 'Du bist raus und siehst das Wort nicht mehr.' }));
      if (m.category) lines.push(h('p', { class: 'im-cat', text: 'Kategorie: ' + m.category }));
    } else {
      lines.push(h('p', { class: 'im-role imp', text: 'Du bist ' + (v.imposters === 1 ? 'der Imposter' : 'ein Imposter') }));
      lines.push(h('p', { class: 'im-info', text: 'Du kennst das Wort nicht. Finde es aus den Hinweisen heraus – und fall nicht auf.' }));
      if (m.category) lines.push(h('p', { class: 'im-cat', text: 'Kategorie: ' + m.category }));
      if (m.mates.length) lines.push(h('p', { class: 'im-cat', text: 'Dein Team: ' + m.mates.map((id) => nameById(v, id)).join(', ') }));
    }
    cardFace.replaceChildren(...lines);
  }

  function renderPlayers(v) {
    players.replaceChildren(...v.seats.map((s, i) => h('div', {
      class: 'chip s' + (i % 4) + (i === v.turn ? ' turn' : '') + (i === v.you ? ' me' : '') + (s.out ? ' out' : ''),
    },
    h('span', { class: 'chip-mark' }, mark(i)),
    h('span', { class: 'chip-name', text: s.name + (i === v.you ? ' (du)' : '') }),
    s.bot ? h('span', { class: 'chip-tag', text: 'Bot' }) : null,
    s.out ? h('span', { class: 'chip-tag', text: 'raus' }) : null,
    s.role ? h('span', { class: 'chip-tag im-roletag ' + s.role, text: ROLE[s.role] }) : null)));
  }

  function renderBoard(v) {
    board.hidden = v.phase === 'reveal';
    board.classList.toggle('big', v.phase === 'discuss'); // in der Diskussion steht die Hinweisliste im Mittelpunkt
    if (board.hidden) return;
    const typed = v.hintMode === 'typed';
    board.replaceChildren(...v.seats.map((s, i) => {
      const mine = v.hints.filter((x) => x.seat === i);
      const items = [];
      let lastCycle = 1;
      for (const x of mine) {
        if (x.cycle !== lastCycle) {
          items.push(h('span', { class: 'im-sep', text: 'Runde ' + x.cycle }));
          lastCycle = x.cycle;
        }
        if (x.skipped) items.push(h('span', { class: 'im-hint skipped', title: 'übersprungen', 'aria-label': 'übersprungen', text: '–' }));
        else items.push(h('span', { class: 'im-hint', text: typed ? x.text : '✓', 'aria-label': typed ? null : 'Hinweis gesagt' }));
      }
      if (v.phase === 'hints' && v.turn === i) items.push(h('span', { class: 'im-hint pending', 'aria-label': 'ist dran', text: '…' }));
      return h('div', { class: 'im-seat s' + (i % 4) + (s.out ? ' out' : '') + (i === v.turn ? ' turn' : '') + (i === v.you ? ' me' : '') },
        h('span', { class: 'chip-mark' }, mark(i)),
        h('span', { class: 'im-seat-name', text: s.name + (i === v.you ? ' (du)' : '') }),
        s.role ? h('span', { class: 'chip-tag im-roletag ' + s.role, text: ROLE[s.role] }) : h('span'),
        h('div', { class: 'im-hints' }, items));
    }));
  }

  function renderHints(v) {
    const myTurn = v.phase === 'hints' && v.turn === v.you && v.you >= 0;
    hintBox.hidden = !myTurn;
    const typed = v.hintMode === 'typed';
    hintTyped.hidden = !typed;
    hintDone.hidden = typed;
    if (myTurn && !wasMyTurn && typed) {
      hintInput.value = '';
      try { hintInput.focus(); } catch (e) { /* egal */ }
    }
    if (!myTurn) hintInput.value = '';
    wasMyTurn = myTurn;
  }

  function renderDiscuss(v) {
    const on = v.phase === 'discuss';
    discussBox.hidden = !on;
    if (!on) return;
    const canAct = v.you >= 0 && !amOut(v);
    readyBtn.hidden = !canAct || v.me.done;
    const alive = v.seats.filter((s) => !s.out).length;
    discussInfo.textContent = (alive - v.pending.length) + ' von ' + alive + ' sind bereit für die Abstimmung.';
  }

  function buildCands(v) {
    candEls = new Map();
    const meId = myId(v);
    const ids = (v.vote.candidates || v.seats.filter((s) => !s.out).map((s) => s.id)).filter((id) => id !== meId);
    const els = ids.map((id) => {
      const i = v.seats.findIndex((s) => s.id === id);
      const b = h('button', { class: 'im-cand s' + (i % 4), type: 'button', 'data-id': id, 'aria-pressed': 'false' },
        h('span', { class: 'chip-mark' }, mark(i)), h('span', { class: 'im-cand-name', text: v.seats[i].name }));
      b.addEventListener('click', () => { sel = id; renderVote(cur); });
      candEls.set(id, b);
      return b;
    });
    if (v.opts.allowSkip) {
      const b = h('button', { class: 'im-cand im-skip', type: 'button', 'data-id': 'skip', 'aria-pressed': 'false' }, 'Enthalten');
      b.addEventListener('click', () => { sel = 'skip'; renderVote(cur); });
      candEls.set('skip', b);
      els.push(b);
    }
    candGrid.replaceChildren(...els);
  }

  function renderVote(v) {
    const on = v.phase === 'vote';
    voteBox.hidden = !on;
    if (!on) { voteKey = ''; return; }
    const key = v.roundId + ':' + v.cycle + ':' + (v.vote.candidates ? v.vote.candidates.join(',') : '-');
    if (key !== voteKey) { voteKey = key; sel = null; editing = false; buildCands(v); }
    const canVote = v.you >= 0 && !amOut(v);
    const voted = v.vote.mine !== null;
    const picking = canVote && (!voted || editing);
    candGrid.hidden = !picking;
    voteConfirm.hidden = !picking;
    for (const [id, b] of candEls) {
      const on2 = sel === id;
      b.setAttribute('aria-pressed', on2 ? 'true' : 'false');
      b.classList.toggle('sel', on2);
    }
    voteConfirm.textContent = voted ? 'Stimme ändern' : 'Abstimmen';
    voteConfirm.disabled = sel === null || (voted && sel === v.vote.mine);
    voteMine.hidden = !(canVote && voted && !editing);
    if (!voteMine.hidden) voteMine.textContent = 'Deine Stimme: ' + (v.vote.mine === 'skip' ? 'Enthaltung' : nameById(v, v.vote.mine));
    voteChange.hidden = !(canVote && voted && !editing && v.vote.changesLeft > 0);
    voteInfo.textContent = v.vote.voted + ' von ' + v.vote.total + ' haben abgestimmt.';
  }
  voteConfirm.addEventListener('click', () => {
    if (sel === null) return;
    ctx.act({ t: 'vote', target: sel });
    editing = false;
  });
  voteChange.addEventListener('click', () => { editing = true; sel = cur.vote.mine; renderVote(cur); });

  function renderResult(v) {
    const on = v.phase === 'voteResult' && v.result;
    resultBox.hidden = !on;
    if (!on) return;
    const r = v.result;
    const groups = new Map();
    for (const row of r.rows) {
      const key = row.target === null ? 'none' : row.target;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(nameById(v, row.voter));
    }
    const order = [...groups.keys()].filter((k) => k !== 'skip' && k !== 'none')
      .sort((a, b) => groups.get(b).length - groups.get(a).length);
    const rows = order.map((id) => h('li', { class: 'im-row-item' },
      h('strong', { text: nameById(v, id) }),
      h('span', { class: 'im-count', text: groups.get(id).length + (groups.get(id).length === 1 ? ' Stimme' : ' Stimmen') }),
      h('small', { text: groups.get(id).join(', ') })));
    if (groups.has('skip')) rows.push(h('li', { class: 'im-row-item muted' }, h('strong', { text: 'Enthalten' }), h('small', { text: groups.get('skip').join(', ') })));
    if (groups.has('none')) rows.push(h('li', { class: 'im-row-item muted' }, h('strong', { text: 'Nicht abgestimmt' }), h('small', { text: groups.get('none').join(', ') })));
    resultList.replaceChildren(...rows);
    const can = v.you >= 0 && !amOut(v) && !v.me.done;
    resultNext.hidden = !can;
    resultInfo.textContent = v.resultWait && v.resultWait.need > 0
      ? v.resultWait.done + ' von ' + v.resultWait.need + ' wollen weiter. Sonst geht es gleich von allein weiter.' : 'Es geht gleich weiter.';
  }

  function renderGuess(v) {
    const on = v.phase === 'guess';
    guessBox.hidden = !on;
    if (!on) { guessInput.value = ''; return; }
    const mine = v.guess.by.includes(myId(v)) && !v.guess.done.includes(myId(v));
    guessInput.parentElement.hidden = !mine;
    guessInfo.textContent = mine ? 'Du hast einen Versuch.' : '';
    guessInfo.hidden = !mine;
  }

  function renderOver(v) {
    const on = v.phase === 'over' && v.reveal;
    overBox.hidden = !on;
    if (!on) return;
    const r = v.reveal;
    const guesses = new Map(r.guesses.map((g) => [g.id, g]));
    overBox.replaceChildren(
      h('h2', { class: 'im-over-title', text: statusText(v) }),
      h('p', { class: 'im-over-word' }, 'Das Wort war ', h('strong', { text: r.word }), ' (' + r.category + ').'),
      r.reason ? h('p', { class: 'im-info', text: r.reason }) : null,
      h('ul', { class: 'im-roles' }, v.seats.map((s, i) => {
        const g = guesses.get(s.id);
        return h('li', { class: 'im-role-item ' + s.role },
          h('span', { class: 'chip-mark s' + (i % 4) }, mark(i)),
          h('strong', { text: s.name }),
          h('span', { class: 'chip-tag im-roletag ' + s.role, text: ROLE[s.role] }),
          g ? h('small', { text: g.text ? 'Tipp: ' + g.text + (g.ok ? ' ✓' : ' ✗') : 'kein Tipp' }) : null);
      })));
  }

  function tickTimer() {
    if (!cur || !cur.timer) { timer.hidden = true; return; }
    timer.hidden = false;
    const left = Math.max(0, cur.timer.left - (performance.now() - recvAt));
    timerFill.style.width = (100 * left / cur.timer.total) + '%';
    timer.classList.toggle('low', left < 5000 && cur.timer.total > 8000);
  }

  // ------------------------------------------------------------ Update

  cardBtn.addEventListener('click', () => { shown = !shown; renderCard(cur); });

  function update(v) {
    cur = v;
    recvAt = performance.now();
    if (v.roundId !== roundId) {
      roundId = v.roundId;
      shown = false;
      sel = null;
      editing = false;
      voteKey = '';
      wasMyTurn = false;
      lastPhase = null;
    }
    if (v.phase !== lastPhase) {
      if (lastPhase !== null) shown = false; // beim Phasenwechsel die Karte wieder zudecken
      lastPhase = v.phase;
    }
    renderPlayers(v);
    renderCard(v);
    ackBox.hidden = !(v.phase === 'reveal' && v.me && !v.me.done);
    renderHints(v);
    renderDiscuss(v);
    renderVote(v);
    renderResult(v);
    renderGuess(v);
    renderOver(v);
    renderBoard(v);
    status.textContent = statusText(v);
    rules.textContent = rulesText(v);
    tickTimer();
  }

  const iv = setInterval(tickTimer, 100);

  return {
    update,
    destroy() { clearInterval(iv); root.replaceChildren(); },
  };
}
