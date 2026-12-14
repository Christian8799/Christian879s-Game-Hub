import { h, buildForm } from '../ui.js';
import { GAMES, SOON, getGame } from '../games/index.js';
import { HUB_SCHEMA, BOT_LEVELS } from '../session.js';

const tag = (text, kind) => h('span', { class: 'tag' + (kind ? ' ' + kind : ''), text });

/** Lobby: Spieler, Spielauswahl, Einstellungen (nur der Host darf ändern). */
export function lobbyScreen(session, { onLeave }) {
  const isHost = session.isHost;
  const localhost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  const codeEl = h('div', { class: 'code', role: 'img' });
  const hintEl = h('p', { class: 'codehint' });
  const seatInfo = h('p', { class: 'seatinfo' });
  const membersEl = h('ul', { class: 'members' });
  const gamesEl = h('div', { class: 'gamegrid' });
  const startBtn = h('button', { class: 'btn primary big', type: 'button', onclick: () => session.start() }, 'Spiel starten');
  const hintStart = h('p', { class: 'hint' });

  const botLevel = h('select', { 'aria-label': 'Stärke des neuen Bots' }, BOT_LEVELS.map((l) => h('option', { value: l.value, text: l.label })));
  const addBot = h('button', { class: 'btn small', type: 'button', onclick: () => session.addBot(botLevel.value) }, 'Bot hinzufügen');

  const gameFormBox = h('div');
  const hubForm = buildForm(HUB_SCHEMA, { readonly: !isHost, onChange: (k, v) => session.setHub(k, v) });
  let gameForm = null;
  let formGame = null;
  let lastMembersKey = '';
  let lastGamesKey = '';

  const el = h('main', { class: 'screen lobby' },
    h('div', { class: 'topbar' },
      h('button', { class: 'btn ghost small', type: 'button', onclick: onLeave }, isHost ? 'Lobby beenden' : 'Verlassen')),
    h('section', { class: 'card codecard' }, codeEl, hintEl),
    h('section', { class: 'card' },
      h('h2', { text: 'Spieler' }), seatInfo, membersEl,
      isHost ? h('div', { class: 'addbot' }, botLevel, addBot) : null),
    h('section', { class: 'card' }, h('h2', { text: 'Spiel' }), gamesEl),
    h('section', { class: 'card' },
      h('h2', { text: 'Einstellungen' }),
      isHost ? null : h('p', { class: 'field-help', text: 'Nur der Host kann die Einstellungen ändern.' }),
      gameFormBox,
      h('details', { class: 'more' }, h('summary', { text: 'Lobby-Optionen' }), hubForm.el)),
    h('div', { class: 'startbar' }, isHost ? startBtn : null, hintStart));

  function renderCode(code) {
    if (codeEl.dataset.code === code) return;
    codeEl.dataset.code = code;
    codeEl.setAttribute('aria-label', 'Lobby-Code ' + code.split('').join(' '));
    codeEl.replaceChildren(...code.split('').map((ch, i) => h('span', { class: 'tile t' + i, text: ch })));
    hintEl.textContent = isHost
      ? (localhost
        ? 'Mitspieler verbinden sich mit deinem Hotspot und scannen den QR-Code in der Game-Hub-App.'
        : 'Mitspieler öffnen ' + location.host + ' im Browser und wählen diese Lobby oder tippen den Code ein.')
      : 'Du bist in dieser Lobby. Der Host wählt das Spiel und startet die Runde.';
  }

  function renderMembers(l) {
    const key = JSON.stringify([l.members, l.hostId, l.scores, l.range]);
    if (key === lastMembersKey) return;
    lastMembersKey = key;
    const seated = l.members.filter((m) => !m.spec).length;
    seatInfo.textContent = l.range.min === l.range.max
      ? 'Plätze belegt: ' + seated + ' von ' + l.range.max
      : 'Plätze belegt: ' + seated + ' (' + l.range.min + ' bis ' + l.range.max + ')';
    membersEl.replaceChildren(...l.members.map((m, i) => {
      const tags = [];
      if (m.id === l.hostId) tags.push(tag('Host'));
      if (m.bot) tags.push(tag('Bot'));
      if (m.spec) tags.push(tag('Zuschauer'));
      if (!m.online) tags.push(tag('offline', 'warn'));
      if (m.id === session.me) tags.push(tag('du'));
      const controls = [];
      if (isHost && m.bot) {
        const sel = h('select', { 'aria-label': 'Stärke von ' + m.name }, BOT_LEVELS.map((lv) => h('option', { value: lv.value, text: lv.label, selected: lv.value === m.diff })));
        sel.addEventListener('change', () => session.setBotLevel(m.id, sel.value));
        controls.push(sel, h('button', { class: 'btn small danger', type: 'button', onclick: () => session.removeMember(m.id) }, 'Entfernen'));
      } else if (isHost && m.id !== session.me) {
        controls.push(
          h('button', { class: 'btn small', type: 'button', onclick: () => session.setSpectator(m.id, !m.spec) }, m.spec ? 'Spielt mit' : 'Zuschauer'),
          h('button', { class: 'btn small danger', type: 'button', onclick: () => session.removeMember(m.id) }, 'Entfernen'));
      }
      return h('li', { class: 'member' },
        h('span', { class: 'avatar p' + (i % 4), text: m.name.slice(0, 1).toUpperCase() }),
        h('div', { class: 'member-main' }, h('strong', { text: m.name }), h('div', { class: 'tags' }, tags)),
        l.scores[m.id] ? h('span', { class: 'wins', title: 'Siege', text: '★ ' + l.scores[m.id] }) : null,
        controls.length ? h('div', { class: 'member-controls' }, controls) : null);
    }));
    addBot.disabled = seated >= l.range.max;
  }

  function renderGames(l) {
    const key = l.game;
    if (key === lastGamesKey) return;
    lastGamesKey = key;
    gamesEl.replaceChildren(
      ...GAMES.map((g) => h('button', {
        class: 'gamecard' + (g.id === l.game ? ' selected' : ''), type: 'button', disabled: !isHost,
        'aria-pressed': g.id === l.game ? 'true' : 'false', onclick: () => session.setGame(g.id),
      }, h('span', { class: 'gamecard-icon', text: g.icon }), h('strong', { text: g.name }), h('small', { text: g.tagline }))),
      ...SOON.map((g) => h('button', { class: 'gamecard soon', type: 'button', disabled: true },
        h('span', { class: 'gamecard-icon', text: g.icon }), h('strong', { text: g.name }), h('small', { text: 'kommt bald' }))));
  }

  function renderStart(l) {
    if (isHost) {
      startBtn.disabled = !l.check.ok;
      hintStart.textContent = !l.check.ok ? l.check.reason
        : l.check.fill > 0 ? l.check.fill + (l.check.fill === 1 ? ' Bot füllt' : ' Bots füllen') + ' die freien Plätze auf.'
          : 'Alles bereit.';
    } else {
      hintStart.textContent = 'Warte, bis der Host das Spiel startet …';
    }
  }

  function update(l) {
    renderCode(l.code);
    renderMembers(l);
    renderGames(l);
    if (formGame !== l.game) {
      formGame = l.game;
      const g = getGame(l.game);
      gameForm = buildForm(g.schema, { readonly: !isHost, onChange: (k, v) => session.setConfig(k, v) });
      gameFormBox.replaceChildren(gameForm.el);
    }
    gameForm.update(l.config);
    hubForm.update(l.hub);
    renderStart(l);
  }

  return { el, update, destroy() {} };
}
