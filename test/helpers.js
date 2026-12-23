// Helpers for the rule tests. Not a test file: `make test` runs only
// test/*.test.js.

import { pile } from '../js/cards.js';

// A card id from suit, rank (1-13), and deck (0 or 1).
export const c = (s, r, deck = 0) => deck * 52 + s * 13 + r - 1;

// A state from a list of pile specs. A spec is an array of cards (all face
// up) or { cards, down }.
export const piles = (specs) => ({
  piles: specs.map((spec) => (Array.isArray(spec) ? pile(spec) : pile(spec.cards, spec.down))),
});

// Thirteen cards of one suit, ace to king.
export const suitRun = (s) => Array.from({ length: 13 }, (_, i) => c(s, i + 1));

// Numbers in [0, 1) from a seed, in place of Math.random, so each run of a test
// checks the same values.
export function sequence(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}
