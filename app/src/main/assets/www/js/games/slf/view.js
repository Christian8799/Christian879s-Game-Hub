// Ansicht für Stadt Land Fluss. Das DOM wird einmal aufgebaut und bei jeder neuen Sicht nur aktualisiert:
// Eingabefelder bleiben bestehen (Inhalt, Fokus und Tastatur gehen nicht verloren). Alle Texte (auch Namen
// und Antworten der Spieler) gelangen ausschließlich als Textinhalt ins DOM.
import { h, svg } from '../../ui.js';
import { useStyle } from '../style.js';

const SHAPES = [
  () => svg('path', { d: 'M24 24L76 76M76 24L24 76' }),
  () => svg('circle', { cx: 50, cy: 50, r: 29 }),
  () => svg('path', { d: 'M50 18L84 79H16Z' }),
  () => svg('rect', { x: 23, y: 23, width: 54, height: 54, rx: 7 }),
];
const mark = (seat) => svg('svg', { viewBox: '0 0 100 100', class: 'mark', 'aria-hidden': 'true' }, SHAPES[seat % 4]());

// Status einer Antwort: Symbol + Text (die Farbe ist nie die einzige Information)
const STATUS = {
  solo: ['★', 'als Einziger gültig'],
  ok: ['✓', 'gültig'],
  dup: ['=', 'doppelt'],
  invalid: ['✗', 'ungültig'],
  empty: ['–', 'leer'],
};

const SCORING_TEXT = {
  classic: '20 Punkte für die einzige gültige Antwort, 10 für eine, die nur du hast, 5 für doppelte.',
  simple: '10 Punkte für Antworten, die nur du hast, 5 für doppelte.',
  flat: '1 Punkt für jede gültige Antwort.',
};

let counter = 0;

function statusText(v) {
  const solo = v.you < 0;
  switch (v.phase) {
    case 'letter': return 'Runde ' + v.round + ': Gleich geht’s los – der Buchstabe ist ' + v.letter + '.';
    case 'write': return solo ? 'Die Mitspieler schreiben – du schaust zu.' : 'Schreibe zu jeder Kategorie ein Wort mit ' + v.letter + '.';
    case 'collect': return solo ? 'Die Antworten werden eingesammelt …' : v.rules.grace > 0 ? 'Schreib zu Ende, gleich ist Schluss!' : 'Die Antworten werden eingesammelt …';
    case 'review': return solo ? 'Die Antworten werden geprüft.' : 'Prüfen: Tippe auf Antworten, die nicht passen.';
    case 'scores': return 'Runde ' + v.round + ' ist ausgewertet.';
    default: return 'Das Spiel ist beendet.';
  }
}

function rulesText(v) {
  const r = v.rules;
  const check = r.validation === 'vote'
    ? 'Antworten, die die Mehrheit der anderen anzweifelt, zählen nicht.'
    : r.dictionary ? 'Gültig sind Wörter aus dem Wörterbuch mit passendem Anfangsbuchstaben.' : 'Gültig sind Wörter mit passendem Anfangsbuchstaben.';
  const bonus = r.stopBonus > 0 ? ' Stopp mit lauter gültigen Antworten bringt ' + r.stopBonus + ' Bonuspunkte.' : '';
  return 'Zu jeder Kategorie kommt ein Wort mit dem Buchstaben. ' + (SCORING_TEXT[r.scoring] ?? SCORING_TEXT.classic) + ' ' + check + bonus;
}

/** Namen der Sitze, bei denen die Liste (ready) noch false ist. */
const missing = (v, ready) => v.seats.filter((_, i) => !ready[i]).map((s) => s.name).join(', ');

/** Zeichnet das Spiel. update(view) wird bei jeder neuen Sicht aufgerufen. */
export function mountView(root, ctx) {
  useStyle(import.meta.url);
  const uid = ++counter;

  const players = h('div', { class: 'ttt-players sl-players' });
  const letterTile = h('div', { class: 'sl-letter', role: 'img' });
  const roundInfo = h('p', { class: 'sl-round' });
  const secs = h('span', { class: 'sl-secs', 'aria-hidden': 'true' });
  const head = h('div', { class: 'sl-head' }, letterTile, h('div', { class: 'sl-headtext' }, roundInfo, secs));
  const timerFill = h('div', { class: 'ttt-timer-fill' });
  const timer = h('div', { class: 'ttt-timer', hidden: true }, timerFill);
  const status = h('p', { class: 'ttt-status', 'aria-live': 'polite' });
  const bannerText = h('span');
  const bannerSecs = h('span', { class: 'sl-bannersecs', 'aria-hidden': 'true' });
  const banner = h('p', { class: 'sl-banner', role: 'status', hidden: true }, bannerText, bannerSecs);

  // Schreiben
  const list = h('div', { class: 'sl-fields' });
  const stopBtn = h('button', { class: 'btn primary big sl-stop', type: 'button', 'aria-describedby': 'sl-hint' + uid }, 'Stopp!');
  const stopHint = h('p', { class: 'field-help sl-hint', id: 'sl-hint' + uid, 'aria-live': 'polite' });
  const writePane = h('section', { class: 'card sl-write', 'aria-label': 'Deine Antworten' }, list, stopBtn, stopHint);

  // Prüfen und Punkte
  const cards = h('div', { class: 'sl-cards' });
  const doneBtn = h('button', { class: 'btn primary big', type: 'button' }, 'Fertig');
  const doneInfo = h('p', { class: 'sl-info', 'aria-live': 'polite' });
  const reviewPane = h('section', { class: 'sl-review', 'aria-label': 'Antworten aller Spieler' }, cards, doneBtn, doneInfo);

  const tableBox = h('div');
  const nextBtn = h('button', { class: 'btn primary big', type: 'button' }, 'Weiter');
  const nextInfo = h('p', { class: 'field-help sl-hint', 'aria-live': 'polite' });
  const scoresPane = h('section', { class: 'card sl-scores' }, tableBox, nextBtn, nextInfo);

  const overPane = h('section', { class: 'card sl-over' });
  const rules = h('p', { class: 'ttt-rules' });
  root.append(players, head, timer, status, banner, writePane, scoresPane, reviewPane, overPane, rules);

  let cur = null;
  let recvAt = 0;
  let fields = [];
  let fieldsSig = '';
  let key = '';
  let reviewKey = '';
  let scoresKey = '';
  let overKey = '';
  let prevPhase = '';
  let dirty = false;
  let sentFinal = false;
  let reviewRows = [];

  // ------------------------------------------------------------ Schreiben

  const values = () => fields.map((f) => f.value);
  const filled = () => fields.length > 0 && fields.every((f) => f.value.trim() !== '');

  function refreshStop() {
    if (!cur) return;
    const can = cur.you >= 0 && cur.phase === 'write';
    const needAll = cur.rules.stopRule === 'full';
    const ok = can && (!needAll || filled());
    stopBtn.disabled = !ok;
    stopHint.textContent = !can ? '' : ok ? (needAll ? '' : 'Du darfst jederzeit stoppen.') : 'Stopp geht erst, wenn alle Felder ausgefüllt sind.';
  }

  function buildFields(cats) {
    list.replaceChildren();
    fields = cats.map((name, i) => {
      const id = 'sl-f' + uid + '-' + i;
      const input = h('input', {
        type: 'text', id, class: 'sl-input', maxlength: '30', autocomplete: 'off', autocapitalize: 'words',
        autocorrect: 'off', spellcheck: 'false', enterkeyhint: i === cats.length - 1 ? 'done' : 'next',
      });
      input.addEventListener('input', () => { dirty = true; refreshStop(); });
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (fields[i + 1]) fields[i + 1].focus(); else input.blur();
      });
      list.append(h('div', { class: 'sl-field' }, h('label', { class: 'sl-label', for: id, text: name }), input));
      return input;
    });
  }

  stopBtn.addEventListener('click', () => {
    if (!cur || stopBtn.disabled) return;
    dirty = false;
    ctx.act({ t: 'stop', answers: values() });
  });

  /** Entwurf sichern (höchstens alle 2 s und nur bei Änderung). */
  function flushDraft() {
    if (!cur || cur.you < 0 || sentFinal || !dirty) return;
    if (cur.phase !== 'write' && cur.phase !== 'collect') return;
    dirty = false;
    ctx.act({ t: 'draft', answers: values() });
  }

  /** Nach Ablauf der Nachspielzeit: Felder sperren und den Endstand an den Host schicken. */
  function autoFinal() {
    if (!cur || cur.you < 0 || cur.phase !== 'collect' || sentFinal) return;
    const left = cur.timer ? cur.timer.left - (performance.now() - recvAt) : 0;
    if (left > 0) return;
    sentFinal = true;
    for (const f of fields) f.disabled = true;
    ctx.act({ t: 'submit', answers: values() });
  }

  // ------------------------------------------------------------ Prüfen

  function buildReview(v) {
    reviewRows = v.categories.map((cat, c) => {
      const rows = v.seats.map((s, q) => {
        const word = h('span', { class: 'sl-word' });
        const st = h('span', { class: 'sl-status' });
        const votes = h('span', { class: 'sl-votes' });
        const pts = h('span', { class: 'sl-pts' });
        const btn = h('button', { class: 'btn small sl-doubt', type: 'button', hidden: true });
        btn.addEventListener('click', () => {
          const cell = cur?.review?.[c]?.cells?.[q];
          if (cell && cur.phase === 'review') ctx.act({ t: 'flag', cat: c, who: cur.seats[q].id, on: !cell.mine });
        });
        const name = h('span', { class: 'sl-name' });
        const who = h('span', { class: 'sl-who' }, h('span', { class: 'chip-mark s' + (q % 4) }, mark(q)), name);
        const li = h('li', { class: 'sl-row' }, who, word, h('span', { class: 'sl-meta' }, st, votes, pts, btn));
        return { li, word, st, votes, pts, btn, name };
      });
      const card = h('div', { class: 'card sl-cat' }, h('h3', { class: 'sl-cat-title', text: cat }), h('ul', { class: 'sl-rows' }, rows.map((r) => r.li)));
      return { card, rows };
    });
    cards.replaceChildren(...reviewRows.map((r) => r.card));
  }

  function updateReview(v) {
    const scored = v.phase !== 'review';
    v.review.forEach((row, c) => {
      row.cells.forEach((cell, q) => {
        const r = reviewRows[c].rows[q];
        const [sym, label] = STATUS[cell.status] ?? STATUS.empty;
        r.name.textContent = v.seats[q].name + (q === v.you ? ' (du)' : '');
        r.word.textContent = cell.text || '–';
        r.li.setAttribute('class', 'sl-row ' + cell.status + (q === v.you ? ' me' : ''));
        r.st.textContent = sym + ' ' + label + (cell.known ? ' (Wörterbuch)' : '');
        r.votes.textContent = cell.votes > 0 || cell.flaggable ? 'Zweifel ' + cell.votes + '/' + v.rules.need : '';
        r.pts.textContent = scored && cell.pts != null ? '+' + cell.pts : '';
        r.btn.hidden = !cell.flaggable;
        r.btn.textContent = cell.mine ? 'Zweifel zurücknehmen' : 'Anzweifeln';
        r.btn.setAttribute('aria-pressed', cell.mine ? 'true' : 'false');
        r.btn.setAttribute('aria-label', (cell.mine ? 'Zweifel zurücknehmen: ' : 'Anzweifeln: ') + cell.text + ' (' + v.seats[q].name + ', ' + row.cat + ')');
      });
    });
  }

  doneBtn.addEventListener('click', () => { if (cur && cur.phase === 'review' && cur.you >= 0) ctx.act({ t: 'done' }); });
  nextBtn.addEventListener('click', () => { if (cur && cur.phase === 'scores' && cur.you >= 0) ctx.act({ t: 'next' }); });

  // ------------------------------------------------------------ Tabellen

  const nameCell = (v, p) => h('th', { scope: 'row', class: 'sl-tname' + (p === v.you ? ' me' : ''), text: v.seats[p].name + (p === v.you ? ' (du)' : '') });

  function scoreTable(v) {
    const showBonus = v.rules.stopBonus > 0;
    const head = h('tr', null,
      h('th', { scope: 'col', text: 'Spieler' }),
      v.categories.map((c) => h('th', { scope: 'col', text: c })),
      showBonus ? h('th', { scope: 'col', text: 'Bonus' }) : null,
      h('th', { scope: 'col', text: 'Runde' }),
      h('th', { scope: 'col', text: 'Gesamt' }));
    const rows = v.seats.map((_, p) => h('tr', { class: p === v.you ? 'me' : '' },
      nameCell(v, p),
      v.review.map((row) => h('td', { text: String(row.cells[p].pts ?? 0) })),
      showBonus ? h('td', { text: String(v.bonus?.[p] ?? 0) }) : null,
      h('td', { class: 'sl-sum', text: String(v.roundScores?.[p] ?? 0) }),
      h('td', { class: 'sl-sum', text: String(v.totals[p]) })));
    return [
      h('h3', { class: 'sl-title', text: 'Punkte in Runde ' + v.round + ' (Buchstabe ' + v.letter + ')' }),
      h('div', { class: 'sl-tablewrap', tabindex: '0', role: 'region', 'aria-label': 'Punktetabelle der Runde' },
        h('table', { class: 'sl-table' }, h('thead', null, head), h('tbody', null, rows))),
    ];
  }

  function rankList(v) {
    const order = v.seats.map((s, i) => i).sort((a, b) => v.totals[b] - v.totals[a]);
    const winners = v.outcome?.winners ?? [];
    return h('ol', { class: 'sl-rank' }, order.map((p) => {
      const rank = 1 + order.filter((q) => v.totals[q] > v.totals[p]).length;
      const win = winners.includes(v.seats[p].id);
      return h('li', { class: 'sl-rankrow' + (win ? ' win' : '') + (p === v.you ? ' me' : '') },
        h('span', { class: 'sl-rankno', text: rank + '.' }),
        h('span', { class: 'sl-rankname', text: v.seats[p].name + (p === v.you ? ' (du)' : '') + (win ? ' ★' : '') }),
        h('span', { class: 'sl-rankpts', text: v.totals[p] + (v.totals[p] === 1 ? ' Punkt' : ' Punkte') }));
    }));
  }

  function historyTable(v) {
    const head = h('tr', null, h('th', { scope: 'col', text: 'Runde' }), v.seats.map((s, p) => h('th', { scope: 'col', text: s.name + (p === v.you ? ' (du)' : '') })));
    const rows = v.history.map((r, i) => h('tr', null,
      h('th', { scope: 'row', class: 'sl-tname', text: (i + 1) + ' · ' + r.letter }),
      r.scores.map((x) => h('td', { text: String(x) }))));
    const foot = h('tr', { class: 'sl-total' }, h('th', { scope: 'row', class: 'sl-tname', text: 'Gesamt' }), v.totals.map((x) => h('td', { class: 'sl-sum', text: String(x) })));
    return h('div', { class: 'sl-tablewrap', tabindex: '0', role: 'region', 'aria-label': 'Punkte aller Runden' },
      h('table', { class: 'sl-table' }, h('thead', null, head), h('tbody', null, rows, foot)));
  }

  // ------------------------------------------------------------ Aktualisieren

  // update() kann sich selbst auslösen (ctx.act liefert die neue Sicht oft sofort zurück, z. B. beim Endstand in
  // autoFinal). Solche Aufrufe werden eingereiht und erst danach ausgeführt, damit nie mit einer veralteten Sicht
  // weitergearbeitet wird.
  let busy = false;
  let pending = null;
  function update(v) {
    if (busy) { pending = v; return; }
    busy = true;
    try { apply(v); } finally { busy = false; }
    if (pending) { const next = pending; pending = null; update(next); }
  }

  function apply(v) {
    cur = v;
    recvAt = performance.now();

    const sig = v.categories.join('\u0001');
    if (sig !== fieldsSig) { fieldsSig = sig; key = ''; buildFields(v.categories); }
    const k = v.roundId + ':' + v.round;
    if (k !== key) {
      key = k;
      sentFinal = false;
      dirty = false;
      fields.forEach((f, i) => { f.value = v.answers[i] ?? ''; });
    }

    // Kopf
    letterTile.textContent = v.letter ?? '';
    letterTile.setAttribute('aria-label', 'Buchstabe ' + v.letter);
    roundInfo.textContent = 'Runde ' + v.round + ' von ' + v.rounds;
    status.textContent = statusText(v);
    rules.textContent = rulesText(v);
    players.replaceChildren(...v.seats.map((s, i) => {
      const fertig = v.phase === 'review' || v.phase === 'scores' ? v.ready[i] : v.submitted[i];
      return h('div', { class: 'chip s' + (i % 4) + (i === v.you ? ' me' : '') + (fertig ? ' turn' : '') },
        h('span', { class: 'chip-mark' }, mark(i)),
        h('span', { class: 'chip-name', title: s.name }, h('span', { class: 'sl-cn', text: s.name }), i === v.you ? h('span', { class: 'sl-du', text: ' (du)' }) : null),
        s.bot ? h('span', { class: 'chip-tag', text: 'Bot' }) : null,
        fertig ? h('span', { class: 'chip-tag sl-fertig', text: '✓', 'aria-label': 'fertig' }) : null,
        h('span', { class: 'chip-score', text: String(v.totals[i]) }));
    }));

    // Stopp-Hinweis
    const stopper = v.stoppedBy >= 0 ? v.seats[v.stoppedBy] : null;
    banner.hidden = v.phase !== 'collect';
    bannerText.textContent = stopper ? (v.stoppedBy === v.you ? 'Du hast Stopp gerufen!' : 'Stopp von ' + stopper.name + '!') : 'Die Zeit ist um!';

    // Bereiche ein- und ausblenden
    writePane.hidden = !(v.you >= 0 && (v.phase === 'letter' || v.phase === 'write' || v.phase === 'collect'));
    reviewPane.hidden = !(v.review && (v.phase === 'review' || v.phase === 'scores'));
    scoresPane.hidden = v.phase !== 'scores';
    overPane.hidden = v.phase !== 'over';

    // Schreiben
    const canType = v.you >= 0 && (v.phase === 'write' || (v.phase === 'collect' && !sentFinal));
    for (const f of fields) if (f.disabled === canType) f.disabled = !canType;
    if (canType && prevPhase === 'letter' && v.phase === 'write' && fields[0]) fields[0].focus();
    refreshStop();
    autoFinal();

    // Prüfen und Punkte
    if (!reviewPane.hidden) {
      const rk = k + '|' + v.seats.map((s) => s.id).join(',') + '|' + sig;
      if (rk !== reviewKey) { reviewKey = rk; buildReview(v); }
      updateReview(v);
      const me = v.you >= 0;
      doneBtn.hidden = !(me && v.phase === 'review');
      doneBtn.disabled = !me || !!v.ready[v.you];
      doneInfo.textContent = v.phase === 'review' && missing(v, v.ready) ? 'Noch offen: ' + missing(v, v.ready) : '';
    }
    if (!scoresPane.hidden) {
      const sk = k + '|' + v.totals.join(',');
      if (sk !== scoresKey) { scoresKey = sk; tableBox.replaceChildren(...scoreTable(v)); }
      const me = v.you >= 0;
      nextBtn.hidden = !me;
      nextBtn.textContent = v.round >= v.rounds ? 'Endstand zeigen' : 'Weiter';
      nextBtn.disabled = !me || !!v.ready[v.you];
      nextInfo.textContent = missing(v, v.ready) ? 'Noch offen: ' + missing(v, v.ready) + ' (es geht auch automatisch weiter)' : '';
    }
    if (!overPane.hidden) {
      const ok = k + '|over|' + v.totals.join(',') + '|' + (v.outcome ? v.outcome.winners.join(',') : '');
      if (ok !== overKey) {
        overKey = ok;
        overPane.replaceChildren(
          h('h3', { class: 'sl-title', text: 'Endstand nach ' + v.history.length + (v.history.length === 1 ? ' Runde' : ' Runden') }),
          rankList(v),
          historyTable(v));
      }
    }

    tickTimer();
    prevPhase = v.phase;
  }

  function tickTimer() {
    if (!cur || !cur.timer || cur.timer.total <= 0) {
      timer.hidden = true;
      secs.textContent = '';
    } else {
      const left = Math.max(0, cur.timer.left - (performance.now() - recvAt));
      timer.hidden = false;
      timerFill.style.width = (100 * left / cur.timer.total) + '%';
      timer.classList.toggle('low', left < 5000);
      secs.textContent = Math.ceil(left / 1000) + ' s';
    }
    // Restzeit im Banner (nur sichtbar, nicht vorgelesen: sonst würde jede Sekunde angesagt)
    bannerSecs.textContent = cur && cur.phase === 'collect' && cur.timer ? ' Noch ' + secs.textContent + ' zum Fertigschreiben.' : '';
    autoFinal();
  }

  const tickIv = setInterval(tickTimer, 100);
  const draftIv = setInterval(flushDraft, 2000);

  return {
    update,
    destroy() {
      clearInterval(tickIv);
      clearInterval(draftIv);
      root.replaceChildren();
    },
  };
}
