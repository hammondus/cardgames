// The games, in menu order (alphabetical). To add a game, write a module with
// the same shape as these and list it here.

import bakersDozen from './bakers-dozen.js';
import canfield from './canfield.js';
import diamondMine from './diamond-mine.js';
import fortyThieves from './forty-thieves.js';
import freecell from './freecell.js';
import golf from './golf.js';
import { klondike, klondikeDealThree, klondikeNoRedeal, klondikeUnlimited } from './klondike.js';
import scorpion from './scorpion.js';
import { spider, spiderTwoSuits, spiderOneSuit, spiderette } from './spider.js';
import yukon from './yukon.js';

export const GAMES = [
  bakersDozen, canfield, diamondMine, fortyThieves, freecell, golf,
  klondike, klondikeDealThree, klondikeNoRedeal, klondikeUnlimited,
  scorpion, spider, spiderOneSuit, spiderTwoSuits, spiderette, yukon,
];
export const gameById = (id) => GAMES.find((g) => g.id === id);
