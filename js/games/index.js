// The games, in menu order. To add a game, write a module with the same
// shape as these and list it here.

import diamondMine from './diamond-mine.js';
import fortyThieves from './forty-thieves.js';

export const GAMES = [diamondMine, fortyThieves];
export const gameById = (id) => GAMES.find((g) => g.id === id);
