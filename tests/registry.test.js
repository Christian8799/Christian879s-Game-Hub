import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, SOON, getGame } from '../app/src/main/assets/www/js/games/index.js';

const KEYS = ['id', 'name', 'icon', 'tagline', 'schema', 'defaults', 'sanitize', 'players', 'createEngine', 'botAct', 'mount'];

test('Spiele-Registry: jedes fertige Spiel erfüllt die Schnittstelle', () => {
  const ids = new Set();
  for (const g of GAMES) {
    for (const k of KEYS) assert.ok(g[k] !== undefined, `${g.id}: "${k}" fehlt`);
    assert.ok(!g.soon, g.id + ' ist fertig und darf kein soon-Flag haben');
    assert.ok(!ids.has(g.id), 'doppelte Spiel-ID ' + g.id);
    ids.add(g.id);
    const cfg = g.defaults();
    assert.deepEqual(g.sanitize(cfg), cfg, g.id + ': Standardwerte müssen unverändert bleiben');
    const { min, max } = g.players(cfg);
    assert.ok(Number.isInteger(min) && Number.isInteger(max) && min >= 1 && min <= max, g.id + ': players()');
    assert.equal(getGame(g.id), g);
  }
  for (const g of SOON) {
    assert.equal(g.soon, true);
    assert.ok(g.id && g.name && g.icon);
    assert.equal(getGame(g.id), undefined, 'Platzhalter sind nicht spielbar');
  }
  assert.equal(GAMES.length + SOON.length, 8);
});
