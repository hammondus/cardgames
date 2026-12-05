// Rule tests for Canfield. Piles: stock 0, waste 1, foundations 2-5,
// reserve 6, tableau 7-10.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CLUBS, DIAMONDS, HEARTS, SPADES, rank } from '../js/cards.js';
import canfield from '../js/games/canfield.js';
import { c, piles } from './helpers.js';

const cf = ({ stock = [], waste = [], foundations = [], reserve = [], tableau = [] }) => ({
  ...piles([
    { cards: stock, down: stock.length },
    waste,
    ...Array.from({ length: 4 }, (_, i) => foundations[i] ?? []),
    { cards: reserve, down: Math.max(0, reserve.length - 1) },
    ...Array.from({ length: 4 }, (_, i) => tableau[i] ?? []),
  ]),
  redeals: 0,
});

test('Canfield: the deal', () => {
  const s = canfield.deal(2);
  assert.deepEqual(s.piles.map((p) => p.cards.length), [34, 0, 1, 0, 0, 0, 13, 1, 1, 1, 1]);
  assert.equal(s.piles[0].down, 34);
  assert.equal(s.piles[6].down, 12);
  assert.equal(canfield.score(s), 1);
});

test('Canfield: foundations start at the base rank and wrap from king to ace', () => {
  const s = cf({
    foundations: [[c(HEARTS, 12), c(HEARTS, 13)]],
    tableau: [[c(HEARTS, 1)], [c(SPADES, 12)], [c(SPADES, 1)]],
  });
  assert.equal(canfield.canDrop(s, 7, 0, 2), true); // A♥ on K♥
  assert.equal(canfield.canDrop(s, 8, 0, 3), true); // a queen starts a foundation
  assert.equal(canfield.canDrop(s, 9, 0, 3), false); // an ace doesn't
  assert.equal(canfield.canLift(s, 2, 0), false); // nor can a queen leave one
  assert.equal(canfield.canLift(s, 2, 1), true);
});

test('Canfield: the tableau builds down in alternating colours, with a king on an ace', () => {
  const s = cf({ foundations: [[c(HEARTS, 5)]], reserve: [c(CLUBS, 9)], tableau: [[c(HEARTS, 1)], [c(SPADES, 13)], [c(CLUBS, 13)]] });
  assert.equal(canfield.canDrop(s, 8, 0, 7), true);
  assert.equal(canfield.canDrop(s, 9, 0, 7), true);
  assert.equal(canfield.canDrop(s, 7, 0, 8), false); // an ace doesn't go on a king
});

test('Canfield: the reserve fills an empty pile, and then any card can', () => {
  const s = cf({
    foundations: [[c(HEARTS, 5)]],
    reserve: [c(DIAMONDS, 2), c(CLUBS, 9)],
    tableau: [[c(SPADES, 7), c(HEARTS, 6)], [c(CLUBS, 8)], [c(CLUBS, 3)], [c(HEARTS, 4)]],
  });
  let after = canfield.move(s, { from: 7, index: 0, to: 8 }); // 7♠ 6♥ onto 8♣
  assert.deepEqual(after.piles[7].cards, [c(CLUBS, 9)]);
  assert.deepEqual(after.piles[6], { cards: [c(DIAMONDS, 2)], down: 0 }); // the next card turns over
  after = canfield.move(after, { from: 6, index: 0, to: 9 }); // 2♦ onto 3♣
  assert.equal(after.piles[6].cards.length, 0);
  // With the reserve empty, an emptied pile stays empty.
  after = canfield.move(after, { from: 9, index: 0, to: 10 }); // 3♣ 2♦ onto 4♥
  assert.equal(after.piles[9].cards.length, 0);
  const empty = cf({ foundations: [[c(HEARTS, 5)]], tableau: [[], [c(CLUBS, 8)]] });
  assert.equal(canfield.canDrop(empty, 8, 0, 7), true);
});

test('Canfield: three cards at a time, with unlimited redeals', () => {
  const s = cf({ foundations: [[c(HEARTS, 5)]], waste: [c(CLUBS, 2)] });
  assert.deepEqual(canfield.stockMove({ ...s, redeals: 99 }), { from: 1, index: 0, to: 0 });
  const t = cf({ foundations: [[c(HEARTS, 5)]], stock: [c(CLUBS, 1), c(CLUBS, 2), c(CLUBS, 3), c(CLUBS, 4)] });
  assert.deepEqual(canfield.stockMove(t), { from: 0, index: 1, to: 1 });
});

test('Canfield: automatic moves count ranks from the base', () => {
  // Base 5. The 7♥ is third from the base; the 6♣ and 6♠ are out, so a black
  // 6 could still need it.
  const foundations = [[c(HEARTS, 5), c(HEARTS, 6)], [c(CLUBS, 5)], [c(SPADES, 5)]];
  const s = cf({ foundations, tableau: [[c(HEARTS, 7)]] });
  assert.equal(canfield.autoMove(s), null);
  foundations[1] = [c(CLUBS, 5), c(CLUBS, 6)];
  foundations[2] = [c(SPADES, 5), c(SPADES, 6)];
  assert.deepEqual(canfield.autoMove(cf({ foundations, tableau: [[c(HEARTS, 7)]] })), { from: 7, index: 0, to: 2 });
  // A card of the base rank, and the rank after it, always go up.
  const base = cf({ foundations: [[c(HEARTS, 5)]], tableau: [[c(SPADES, 5)]] });
  assert.equal(rank(base.piles[7].cards[0]), 5);
  assert.deepEqual(canfield.autoMove(base), { from: 7, index: 0, to: 3 });
});
