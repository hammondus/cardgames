// Rule tests for Golf. Piles: stock 0, waste 1, tableau 2-8.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CLUBS, DIAMONDS, HEARTS, SPADES } from '../js/cards.js';
import golf from '../js/games/golf.js';
import { c, piles } from './helpers.js';

const gf = ({ stock = [], waste = [], tableau = [] }) => piles([
  { cards: stock, down: stock.length },
  waste,
  ...Array.from({ length: 7 }, (_, i) => tableau[i] ?? []),
]);

test('Golf: the deal', () => {
  const s = golf.deal(9);
  assert.deepEqual(s.piles.map((p) => p.cards.length), [17, 0, 5, 5, 5, 5, 5, 5, 5]);
  assert.equal(s.piles[0].down, 17);
});

test('Golf: the waste takes a card one rank above or below', () => {
  const s = gf({ waste: [c(HEARTS, 7)], tableau: [[c(CLUBS, 8)], [c(SPADES, 6)], [c(DIAMONDS, 9)], [c(CLUBS, 3), c(HEARTS, 6)]] });
  assert.equal(golf.canDrop(s, 2, 0, 1), true);
  assert.equal(golf.canDrop(s, 3, 0, 1), true);
  assert.equal(golf.canDrop(s, 4, 0, 1), false);
  assert.equal(golf.canDrop(s, 5, 0, 1), false); // not the top card
  assert.equal(golf.canDrop(s, 5, 1, 1), true);
  assert.equal(golf.canDrop(s, 2, 0, 3), false); // nothing builds on the tableau
});

test('Golf: aces are low, and nothing goes on a king', () => {
  const ace = gf({ waste: [c(HEARTS, 1)], tableau: [[c(CLUBS, 2)], [c(SPADES, 13)]] });
  assert.equal(golf.canDrop(ace, 2, 0, 1), true);
  assert.equal(golf.canDrop(ace, 3, 0, 1), false); // no wrap from ace to king
  const king = gf({ waste: [c(HEARTS, 13)], tableau: [[c(CLUBS, 12)]] });
  assert.equal(golf.canDrop(king, 2, 0, 1), false);
  const queen = gf({ waste: [c(HEARTS, 12)], tableau: [[c(CLUBS, 13)]] });
  assert.equal(golf.canDrop(queen, 2, 0, 1), true);
});

test('Golf: nothing goes on an empty waste, so the first move deals', () => {
  const s = gf({ stock: [c(CLUBS, 5)], tableau: [[c(CLUBS, 4)]] });
  assert.equal(golf.canDrop(s, 2, 0, 1), false);
  assert.equal(golf.canDrop(s, 0, 0, 1), true);
});

test('Golf: score and win, whatever is left in the stock', () => {
  const s = gf({ stock: [c(CLUBS, 5)], tableau: [] });
  assert.equal(golf.isWon(s), true);
  assert.equal(golf.score(s), 35);
  assert.equal(golf.score(golf.deal(1)), 0);
});
