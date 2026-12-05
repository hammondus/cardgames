// Rule tests for Baker's Dozen. Piles: foundations 0-3, tableau 4-16.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CLUBS, DIAMONDS, HEARTS, SPADES, rank } from '../js/cards.js';
import bakersDozen from '../js/games/bakers-dozen.js';
import { c, piles, suitRun } from './helpers.js';

const bd = ({ foundations = [], tableau = [] }) => piles([
  ...Array.from({ length: 4 }, (_, i) => foundations[i] ?? []),
  ...Array.from({ length: 13 }, (_, i) => tableau[i] ?? []),
]);

test("Baker's Dozen: the deal puts kings at the bottom", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = bakersDozen.deal(seed);
    for (const p of s.piles.slice(4)) {
      assert.equal(p.cards.length, 4);
      const kings = p.cards.filter((card) => rank(card) === 13).length;
      assert.ok(p.cards.slice(0, kings).every((card) => rank(card) === 13), `seed ${seed}`);
    }
  }
});

test("Baker's Dozen: the top card goes on a card one rank higher, any suit", () => {
  const s = bd({ tableau: [[c(SPADES, 9)], [c(HEARTS, 3), c(HEARTS, 8)], [c(CLUBS, 7)], []] });
  assert.equal(bakersDozen.canDrop(s, 5, 1, 4), true); // 8♥ onto 9♠
  assert.equal(bakersDozen.canDrop(s, 5, 0, 4), false); // not the top card
  assert.equal(bakersDozen.canDrop(s, 6, 0, 4), false); // 7♣ onto 9♠
  assert.equal(bakersDozen.canDrop(s, 6, 0, 7), false); // an empty pile stays empty
});

test("Baker's Dozen: a foundation's top card can come back", () => {
  const s = bd({ foundations: [[c(HEARTS, 1), c(HEARTS, 2)]], tableau: [[c(SPADES, 3)]] });
  assert.equal(bakersDozen.canDrop(s, 0, 1, 4), true);
  assert.equal(bakersDozen.canDrop(s, 0, 1, 1), false); // not to another foundation
});

test("Baker's Dozen: automatic moves wait for all four cards of the rank below", () => {
  const threes = [[c(HEARTS, 1), c(HEARTS, 2), c(HEARTS, 3)], [c(CLUBS, 1), c(CLUBS, 2), c(CLUBS, 3)],
    [c(DIAMONDS, 1), c(DIAMONDS, 2), c(DIAMONDS, 3)], [c(SPADES, 1), c(SPADES, 2)]];
  const s = bd({ foundations: threes, tableau: [[c(HEARTS, 4)]] });
  assert.equal(bakersDozen.autoMove(s), null); // the 3♠ is still out
  threes[3] = [c(SPADES, 1), c(SPADES, 2), c(SPADES, 3)];
  assert.deepEqual(bakersDozen.autoMove(bd({ foundations: threes, tableau: [[c(HEARTS, 4)]] })), { from: 4, index: 0, to: 0 });
});

test("Baker's Dozen: score and win", () => {
  const won = bd({ foundations: [CLUBS, DIAMONDS, HEARTS, SPADES].map(suitRun) });
  assert.equal(bakersDozen.score(won), 52);
  assert.equal(bakersDozen.isWon(won), true);
});
