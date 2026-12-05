// Rule tests for Yukon. Piles: foundations 0-3, tableau 4-10.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CLUBS, DIAMONDS, HEARTS, SPADES } from '../js/cards.js';
import yukon from '../js/games/yukon.js';
import { c, piles, suitRun } from './helpers.js';

const yk = ({ foundations = [], tableau = [] }) => piles([
  ...Array.from({ length: 4 }, (_, i) => foundations[i] ?? []),
  ...Array.from({ length: 7 }, (_, i) => tableau[i] ?? []),
]);

test('Yukon: the deal', () => {
  const s = yukon.deal(3);
  const shape = s.piles.slice(4).map((p) => [p.cards.length, p.down]);
  assert.deepEqual(shape, [[1, 0], [6, 1], [7, 2], [8, 3], [9, 4], [10, 5], [11, 6]]);
});

test('Yukon: any face-up group moves if its bottom card fits', () => {
  // The 5♥ is under two cards out of order, and still moves with them.
  const s = yk({ tableau: [
    { cards: [c(CLUBS, 9), c(HEARTS, 5), c(CLUBS, 12), c(DIAMONDS, 2)], down: 1 },
    [c(SPADES, 6)],
  ] });
  assert.equal(yukon.canLift(s, 4, 0), false); // face down
  assert.equal(yukon.canDrop(s, 4, 1, 5), true); // 5♥ and the cards on it onto 6♠
  const after = yukon.move(s, { from: 4, index: 1, to: 5 });
  assert.equal(after.piles[4].down, 0); // the 9♣ turns over
  assert.equal(after.piles[5].cards.length, 4);
});

test('Yukon: only a king, or a group on a king, goes into an empty pile', () => {
  const s = yk({ tableau: [[c(HEARTS, 13), c(SPADES, 12)], [c(CLUBS, 7)], []] });
  assert.equal(yukon.canDrop(s, 4, 0, 6), true);
  assert.equal(yukon.canDrop(s, 4, 1, 6), false);
  assert.equal(yukon.canDrop(s, 5, 0, 6), false);
});

test('Yukon: foundations take one card at a time', () => {
  const s = yk({ tableau: [[c(SPADES, 2), c(HEARTS, 1)]], foundations: [] });
  assert.equal(yukon.canDrop(s, 4, 1, 0), true);
  const t = yk({ tableau: [[c(HEARTS, 2), c(SPADES, 1)]], foundations: [[c(HEARTS, 1)]] });
  assert.equal(yukon.canDrop(t, 4, 0, 0), false); // the 2♥ with the A♠ on it
});

test('Yukon: score and win', () => {
  const won = yk({ foundations: [CLUBS, DIAMONDS, HEARTS, SPADES].map(suitRun) });
  assert.equal(yukon.score(won), 52);
  assert.equal(yukon.isWon(won), true);
});
