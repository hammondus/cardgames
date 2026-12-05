// Rule tests for Scorpion. Piles: stock 0, tableau 1-7.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CLUBS, DIAMONDS, HEARTS, SPADES } from '../js/cards.js';
import scorpion from '../js/games/scorpion.js';
import { c, piles, suitRun } from './helpers.js';

const sc = ({ stock = [], tableau = [] }) => piles([
  { cards: stock, down: stock.length },
  ...Array.from({ length: 7 }, (_, i) => tableau[i] ?? []),
]);
const kingDown = (s) => suitRun(s).toReversed();

test('Scorpion: the deal', () => {
  const s = scorpion.deal(5);
  assert.deepEqual(s.piles.map((p) => p.cards.length), [3, 7, 7, 7, 7, 7, 7, 7]);
  assert.deepEqual(s.piles.slice(1).map((p) => p.down), [3, 3, 3, 3, 0, 0, 0]);
});

test('Scorpion: any face-up group moves if its bottom card fits, in suit', () => {
  const s = sc({ tableau: [
    { cards: [c(CLUBS, 2), c(HEARTS, 6), c(SPADES, 11), c(DIAMONDS, 3)], down: 1 },
    [c(HEARTS, 7)],
    [c(DIAMONDS, 7)],
  ] });
  assert.equal(scorpion.canDrop(s, 1, 1, 2), true); // 6♥ and the cards on it onto 7♥
  assert.equal(scorpion.canDrop(s, 1, 1, 3), false); // not onto 7♦
  assert.equal(scorpion.canLift(s, 1, 0), false); // face down
  const after = scorpion.move(s, { from: 1, index: 1, to: 2 });
  assert.equal(after.piles[1].down, 0); // the 2♣ turns over
});

test('Scorpion: only a king, or a group on a king, goes into an empty pile', () => {
  const s = sc({ tableau: [[c(HEARTS, 4), c(SPADES, 13), c(CLUBS, 2)], [c(HEARTS, 12)], []] });
  assert.equal(scorpion.canDrop(s, 1, 1, 3), true);
  assert.equal(scorpion.canDrop(s, 2, 0, 3), false);
});

test('Scorpion: the stock deals its three cards onto the first three piles at any time', () => {
  const s = sc({ stock: [c(CLUBS, 1), c(CLUBS, 2), c(CLUBS, 3)], tableau: [[], [c(HEARTS, 9)]] });
  assert.deepEqual(scorpion.stockMove(s), { from: 0, index: 0, to: 1 });
  const after = scorpion.move(s, scorpion.stockMove(s));
  assert.deepEqual(after.piles.slice(1, 4).map((p) => p.cards.at(-1)), [c(CLUBS, 3), c(CLUBS, 2), c(CLUBS, 1)]);
  assert.equal(scorpion.stockMove(after), null);
});

test('Scorpion: score and win', () => {
  const start = sc({ tableau: [{ cards: [c(CLUBS, 2), c(HEARTS, 6), c(HEARTS, 5)], down: 1 }] });
  assert.equal(scorpion.score(start), 36 + 1 - 3);
  const won = sc({ tableau: [kingDown(CLUBS), kingDown(DIAMONDS), [], kingDown(HEARTS), kingDown(SPADES)] });
  assert.equal(scorpion.score(won), 100);
  assert.equal(scorpion.isWon(won), true);
  const notYet = sc({ tableau: [kingDown(CLUBS), kingDown(DIAMONDS), kingDown(HEARTS).slice(0, 12), [c(HEARTS, 1)], kingDown(SPADES)] });
  assert.equal(scorpion.isWon(notYet), false);
});
