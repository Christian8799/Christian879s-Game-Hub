import { h, toast } from '../ui.js';

/** Startseite: Name, Lobby erstellen, offene Lobbys, Beitritt per Code. */
export function homeScreen({ net, getName, setName, onCreate, onJoin }) {
  const nameInput = h('input', {
    type: 'text', maxlength: 16, placeholder: 'Dein Name', value: getName(),
    autocomplete: 'nickname', 'aria-label': 'Dein Name',
  });
  nameInput.addEventListener('input', () => setName(nameInput.value));

  const join = (code) => {
    if (code.length !== 4) { toast('Der Code hat 4 Buchstaben.'); return; }
    onJoin(nameInput.value, code);
  };

  const codeInput = h('input', {
    type: 'text', class: 'codeinput', maxlength: 4, placeholder: 'CODE',
    autocapitalize: 'characters', autocomplete: 'off', 'aria-label': 'Lobby-Code',
  });
  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z]/g, '');
  });
  codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(codeInput.value); });

  const roomList = h('ul', { class: 'rooms' });
  const empty = h('p', { class: 'empty', text: 'Noch keine offene Lobby. Erstelle eine oder tippe einen Code ein.' });

  function setRooms(rooms) {
    roomList.replaceChildren(...rooms.map((r) => h('li', null,
      h('button', { class: 'room', type: 'button', onclick: () => join(r.code) },
        h('span', { class: 'room-icon', text: r.meta.icon || '?' }),
        h('span', { class: 'room-main' },
          h('strong', { text: r.meta.name || 'Lobby' }),
          h('small', { text: (r.meta.game || '') + ', ' + (r.meta.humans ?? r.online) + ' online' })),
        h('span', { class: 'room-code', text: r.code })))));
    empty.hidden = rooms.length > 0;
  }

  const el = h('main', { class: 'screen home' },
    h('header', { class: 'brand' },
      h('div', { class: 'pawns', 'aria-hidden': 'true' },
        h('i', { class: 'pawn p0' }), h('i', { class: 'pawn p1' }), h('i', { class: 'pawn p2' }), h('i', { class: 'pawn p3' })),
      h('h1', { text: 'Game Hub' }),
      h('p', { class: 'lead', text: 'Spielt zusammen im selben WLAN, ganz ohne Internet.' })),
    h('section', { class: 'card' },
      h('label', { class: 'field-label', for: 'name' }, 'Wie heißt du?'),
      nameInput,
      h('button', { class: 'btn primary big', type: 'button', style: { marginTop: '14px' }, onclick: () => onCreate(nameInput.value) }, 'Lobby erstellen')),
    h('section', { class: 'card' },
      h('h2', { text: 'Einer Lobby beitreten' }),
      roomList, empty,
      h('div', { class: 'joinrow' }, codeInput, h('button', { class: 'btn', type: 'button', onclick: () => join(codeInput.value) }, 'Beitreten'))),
    h('p', { class: 'foot', text: 'Alle Spiele laufen auf dem Handy des Hosts. Es werden keine Daten ins Internet gesendet.' }));
  nameInput.id = 'name';

  const off = net.on('rooms', (m) => setRooms(m.rooms || []));
  const poll = setInterval(() => net.send({ t: 'list' }), 3000);
  net.send({ t: 'list' });
  setRooms([]);

  return { el, destroy() { off(); clearInterval(poll); } };
}
