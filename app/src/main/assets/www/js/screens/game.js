import { h } from '../ui.js';
import { getGame } from '../games/index.js';

function outcomeText(v, meId) {
  const o = v.outcome;
  const nameOf = (id) => v.seats.find((s) => s.id === id)?.name ?? '?';
  if (o.draw) return { title: 'Unentschieden', sub: o.reason || 'Niemand hat gewonnen.' };
  const names = o.winners.map(nameOf).join(' und ');
  let sub = '';
  if (o.reason) sub = o.reason;
  else if (o.loser) sub = o.loser === meId ? 'Du hast die Reihe gelegt.' : nameOf(o.loser) + ' hat die Reihe gelegt.';
  if (o.winners.includes(meId)) return { title: 'Du hast gewonnen!', sub };
  return { title: names + (o.winners.length > 1 ? ' gewinnen' : ' gewinnt'), sub };
}

/** Spielbildschirm: bindet die Ansicht des Spiels ein und zeigt Ergebnis, Siege und Host-Aktionen. */
export function gameScreen(session, { onMenu }) {
  const game = getGame(session.lobby.game);
  const stage = h('div', { class: 'stage' }, h('p', { class: 'waiting', text: 'Warte auf den Spielstand …' }));
  const scoresEl = h('div', { class: 'scores' });
  const resultEl = h('section', { class: 'card result', hidden: true });
  const offlineEl = h('section', { class: 'card offline', hidden: true });
  let ui = null;
  let lastView = null;

  const el = h('main', { class: 'screen game' },
    h('div', { class: 'topbar' },
      h('button', { class: 'btn ghost small', type: 'button', onclick: onMenu }, session.isHost ? 'Beenden' : 'Verlassen'),
      h('h2', { class: 'gname', text: game.name })),
    stage, offlineEl, resultEl, scoresEl);

  function renderScores(l) {
    const chips = l.members.filter((m) => l.scores[m.id]).map((m) => h('span', { class: 'score', text: m.name + ' ★ ' + l.scores[m.id] }));
    scoresEl.replaceChildren(...chips);
  }

  function renderOffline() {
    if (!session.isHost) { offlineEl.hidden = true; return; }
    const blockers = session.offlineBlockers();
    offlineEl.hidden = blockers.length === 0;
    offlineEl.replaceChildren(...blockers.map((m) => h('div', { class: 'offrow' },
      h('p', { text: m.name + ' ist offline, das Spiel wartet.' }),
      h('button', { class: 'btn small', type: 'button', onclick: () => session.replaceWithBot(m.id) }, 'Durch Bot ersetzen'))));
  }

  function renderResult(v) {
    if (!v || !v.outcome) { resultEl.hidden = true; return; }
    const t = outcomeText(v, session.me);
    resultEl.hidden = false;
    resultEl.replaceChildren(
      h('h2', { text: t.title }),
      t.sub ? h('p', { text: t.sub }) : null,
      session.isHost
        ? h('div', { class: 'actions' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => session.rematch() }, 'Nochmal'),
          h('button', { class: 'btn', type: 'button', onclick: () => session.toLobby() }, 'Zurück zur Lobby'))
        : h('p', { class: 'field-help', text: 'Der Host startet die nächste Runde.' }));
  }

  function update(v) {
    if (!v) return;
    lastView = v;
    if (!ui) {
      stage.replaceChildren();
      ui = game.mount(stage, { act: (a) => session.act(a), meId: session.me });
    }
    ui.update(v);
    renderResult(v);
    renderOffline();
  }

  function onLobby(l) {
    renderScores(l);
    renderOffline();
  }

  return { el, update, onLobby, destroy() { ui?.destroy(); } };
}
