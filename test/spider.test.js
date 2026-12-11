// Rule tests for Spider and Spiderette. Spider piles: stock 0, foundations
// 1-8, tableau 9-18. Spiderette: stock 0, foundations 1-4, tableau 5-11.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CLUBS, DIAMONDS, HEARTS, SPADES, suit } from '../js/cards.js';
import { spider, spiderTwoSuits, spiderOneSuit, spiderette } from '../js/games/spider.js';
import { c, piles, suitRun } from './helpers.js';
import { deadReason, hint } from '../js/advice.js';

const sp = ({ stock = [], foundations = [], tableau = [] }) => piles([
  { cards: stock, down: stock.length },
  ...Array.from({ length: 8 }, (_, i) => foundations[i] ?? []),
  ...Array.from({ length: 10 }, (_, i) => tableau[i] ?? [c(CLUBS, 13)]),
]);
// King to ace in one suit, as it sits in the tableau.
const kingDown = (s, deck = 0) => suitRun(s).map((id) => id + deck * 52).toReversed();

test('Spider: the deal', () => {
  const s = spider.deal(3);
  assert.deepEqual(s.piles.map((p) => p.cards.length), [50, 0, 0, 0, 0, 0, 0, 0, 0, 6, 5, 5, 6, 5, 5, 6, 5, 5, 6]);
  assert.deepEqual(s.piles.slice(9).map((p) => p.down), [5, 4, 4, 5, 4, 4, 5, 4, 4, 5]);
  assert.equal(new Set(s.piles.flatMap((p) => p.cards)).size, 104);
});

test('Spider: one and two suits use 104 cards of those suits', () => {
  const one = spiderOneSuit.deal(3).piles.flatMap((p) => p.cards);
  assert.equal(new Set(one).size, 104);
  assert.ok(one.every((id) => suit(id) === SPADES));
  const two = spiderTwoSuits.deal(3).piles.flatMap((p) => p.cards);
  assert.equal(new Set(two).size, 104);
  assert.deepEqual(new Set(two.map(suit)), new Set([HEARTS, SPADES]));
});

test('Spiderette: the deal', () => {
  const s = spiderette.deal(3);
  assert.deepEqual(s.piles.map((p) => p.cards.length), [24, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(s.piles.slice(5).map((p) => p.down), [0, 1, 2, 3, 4, 5, 6]);
});

test('Spider: builds go down in any suit, but only a run in one suit moves', () => {
  const s = sp({ tableau: [
    [c(HEARTS, 9), c(HEARTS, 8), c(CLUBS, 7)],
    [c(SPADES, 8)],
    [],
  ] });
  assert.equal(spider.canDrop(s, 9, 2, 10), true); // 7♣ onto 8♠
  assert.equal(spider.canLift(s, 9, 1), false); // 8♥ with the 7♣ on it
  assert.equal(spider.canDrop(s, 9, 2, 11), true); // any card into an empty pile
  assert.equal(spider.canDrop(s, 10, 0, 9), false); // 8♠ onto 7♣
});

test('Spider: the stock deals one card onto each pile, and not while a pile is empty', () => {
  const stock = Array.from({ length: 10 }, (_, i) => c(DIAMONDS, i + 1));
  const s = sp({ stock });
  const m = spider.stockMove(s);
  assert.deepEqual(m, { from: 0, index: 0, to: 9 });
  const after = spider.move(s, m);
  // The top card of the stock goes onto the first pile, face up.
  assert.equal(after.piles[9].cards.at(-1), c(DIAMONDS, 10));
  assert.equal(after.piles[18].cards.at(-1), c(DIAMONDS, 1));
  assert.ok(after.piles.slice(9).every((p) => p.down === 0));
  const gap = sp({ stock, tableau: [[], [c(CLUBS, 13), c(HEARTS, 12)]] });
  assert.equal(spider.stockMove(gap), null);
  assert.equal(spider.canDrop(gap, 0, 0, 9), false);
  assert.match(spider.stockRefusal(gap), /Fill every empty pile/);
  // Nine cards can't fill ten piles.
  assert.match(spider.stockRefusal(sp({ stock, tableau: [[]] })), /fewer cards on the table than piles/);
});

test('Spiderette: the last deal goes onto the first three piles', () => {
  const s = piles([
    { cards: [c(CLUBS, 1), c(CLUBS, 2), c(CLUBS, 3)], down: 3 },
    [], [], [], [],
    ...Array.from({ length: 7 }, () => [c(HEARTS, 13)]),
  ]);
  const after = spiderette.move(s, spiderette.stockMove(s));
  assert.deepEqual(after.piles.slice(5).map((p) => p.cards.length), [2, 2, 2, 1, 1, 1, 1]);
});

test('Spider: a complete suit goes to a foundation by itself', () => {
  const s = sp({ tableau: [{ cards: [c(CLUBS, 4), ...kingDown(HEARTS)], down: 1 }] });
  assert.deepEqual(spider.autoMove(s), { from: 9, index: 1, to: 1 });
  const after = spider.move(s, spider.autoMove(s));
  assert.equal(after.piles[9].down, 0); // the 4♣ turns over
  assert.equal(spider.canDrop(s, 9, 2, 2), false); // twelve cards aren't a suit
});

test('Spider: score counts pairs in suit, and a win is every suit complete', () => {
  const s = sp({ tableau: [[c(HEARTS, 9), c(HEARTS, 8), c(CLUBS, 7), c(CLUBS, 6)]] });
  assert.equal(spider.score(s), 2);
  const won = piles([
    { cards: [], down: 0 },
    ...[CLUBS, CLUBS, DIAMONDS, DIAMONDS, HEARTS, HEARTS, SPADES, SPADES].map((x, i) => kingDown(x, i % 2)),
    ...Array.from({ length: 10 }, () => []),
  ]);
  assert.equal(spider.score(won), 96);
  assert.equal(spider.isWon(won), true);
});

// A dead-game check that ignored the deal called this dead: nothing can turn
// a card over, but a king can fill the empty pile, and then the stock deals.
test('Spider: a game that can fill its empty pile and deal is not dead', () => {
  const s = sp({
    stock: Array.from({ length: 10 }, () => c(SPADES, 5)),
    tableau: [
      ...Array.from({ length: 9 }, () => ({ cards: [c(SPADES, 7), c(SPADES, 1), c(SPADES, 13)], down: 1 })),
      [],
    ],
  });
  assert.equal(deadReason(spiderOneSuit, s), null);
  const h = hint(spiderOneSuit, s);
  assert.equal(h.move.to, 18);
  assert.ok(spiderOneSuit.stockMove(spiderOneSuit.move(s, h.move)));
});

// With fewer cards on the table than piles, no move fills them all, so the
// stock can never deal again.
test('Spider: a game that can never fill its empty piles is dead', () => {
  const s = sp({
    stock: Array.from({ length: 10 }, () => c(SPADES, 5)),
    tableau: [
      [c(SPADES, 9), c(SPADES, 1)],
      ...Array.from({ length: 9 }, () => []),
    ],
  });
  assert.ok(deadReason(spiderOneSuit, s));
});
