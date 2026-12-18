import tictactoe from './tictactoe/index.js';
import kaesekaestchen from './kaesekaestchen/index.js';
import muehle from './muehle/index.js';
import schiffe from './schiffe/index.js';
import schach from './schach/index.js';
import imposter from './imposter/index.js';
import slf from './slf/index.js';
import halbmond from './halbmond/index.js';

/**
 * Alle Spiele in der Reihenfolge der Lobby. Ein Eintrag mit "soon: true" ist nur ein Platzhalter
 * (wird in der Lobby ausgegraut angezeigt); die echte Spiel-Definition ersetzt die Datei des Spiels.
 */
const ALL = [tictactoe, kaesekaestchen, muehle, schiffe, schach, imposter, slf, halbmond];

/** Fertige Spiele. Lobby, Konfiguration und Bots funktionieren für jedes Spiel automatisch. */
export const GAMES = ALL.filter((g) => !g.soon);

/** Geplant, aber noch nicht gebaut (werden in der Lobby ausgegraut angezeigt). */
export const SOON = ALL.filter((g) => g.soon);

export const getGame = (id) => GAMES.find((g) => g.id === id);
