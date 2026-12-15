import tictactoe from './tictactoe/index.js';
import kaesekaestchen from './kaesekaestchen/index.js';

/** Fertige Spiele. Neue Spiele hier eintragen - Lobby, Konfiguration und Bots funktionieren automatisch. */
export const GAMES = [tictactoe, kaesekaestchen];

/** Geplant, aber noch nicht gebaut (werden in der Lobby ausgegraut angezeigt). */
export const SOON = [
  { id: 'muehle', name: 'Mühle', icon: '◎' },
  { id: 'schiffe', name: 'Schiffe versenken', icon: '⚓' },
  { id: 'schach', name: 'Schach', icon: '♞' },
  { id: 'imposter', name: 'Imposter', icon: '?' },
  { id: 'slf', name: 'Stadt Land Fluss', icon: 'A' },
];

export const getGame = (id) => GAMES.find((g) => g.id === id);
