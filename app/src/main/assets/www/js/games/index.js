import tictactoe from './tictactoe/index.js';
import kaesekaestchen from './kaesekaestchen/index.js';
import muehle from './muehle/index.js';

/** Fertige Spiele. Neue Spiele hier eintragen - Lobby, Konfiguration und Bots funktionieren automatisch. */
export const GAMES = [tictactoe, kaesekaestchen, muehle];

/** Geplant, aber noch nicht gebaut (werden in der Lobby ausgegraut angezeigt). */
export const SOON = [
  { id: 'schiffe', name: 'Schiffe versenken', icon: '⚓' },
  { id: 'schach', name: 'Schach', icon: '♞' },
  { id: 'imposter', name: 'Imposter', icon: '?' },
  { id: 'slf', name: 'Stadt Land Fluss', icon: 'A' },
];

export const getGame = (id) => GAMES.find((g) => g.id === id);
