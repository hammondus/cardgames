// Rule tests for Klondike. Piles: stock 0, waste 1, foundations 2-5,
// tableau 6-12.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CLUBS, DIAMONDS, HEARTS, SPADES } from '../js/cards.js';
import { klondike, klondikeDealThree, klondikeNoRedeal, klondikeUnlimited } from '../js/games/klondike.js';
import { c, piles, suitRun } from './helpers.js';

const kl = ({ stock = [], waste = [], foundations = [], tableau = [], redeals = 0 }) => ({
  ...piles([
    { cards: stock, down: stock.length },
    waste,
    ...Array.from({ length: 4 }, (_, i) => foundations[i] ?? []),
    ...Array.from({ length: 7 }, (_, i) => tableau[i] ?? []),
  ]),
  redeals,
});

test('Klondike: the deal', () => {
  const s = klondike.deal(4);
  assert.deepEqual(s.piles.map((p) => p.cards.length), [24, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(s.piles.slice(6).map((p) => p.down), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(s.piles[0].down, 24);
  assert.equal(s.redeals, 0);
});

test('Klondike: dealing one card, then redealing twice', () => {
  let s = kl({ stock: [c(CLUBS, 9), c(HEARTS, 4)] });
  for (let pass = 0; pass < 3; pass++) {
    s = klondike.move(s, klondike.stockMove(s)); // the 4♥
    s = klondike.move(s, klondike.stockMove(s)); // the 9♣
    assert.deepEqual(s.piles[1].cards, [c(HEARTS, 4), c(CLUBS, 9)]);
    assert.deepEqual(klondike.stockMove(s), pass < 2 ? { from: 1, index: 0, to: 0 } : null);
    if (pass < 2) {
      s = klondike.move(s, klondike.stockMove(s));
      // The first card dealt is on top again, and the stock is face down.
      assert.deepEqual(s.piles[0], { cards: [c(CLUBS, 9), c(HEARTS, 4)], down: 2 });
      assert.equal(s.redeals, pass + 1);
    }
  }
});

test('Klondike (no redeal) and (unlimited redeals)', () => {
  const s = kl({ waste: [c(HEARTS, 4)], redeals: 50 });
  assert.equal(klondikeNoRedeal.stockMove(kl({ waste: [c(HEARTS, 4)] })), null);
  assert.deepEqual(klondikeUnlimited.stockMove(s), { from: 1, index: 0, to: 0 });
  // Only a limited number of redeals tells positions apart.
  const t = { ...s, redeals: 3 };
  assert.equal(klondikeUnlimited.key(s), klondikeUnlimited.key(t));
  assert.notEqual(klondike.key(s), klondike.key(t));
});

test('Klondike (deal three): three cards at a time, then what is left', () => {
  const stock = [c(CLUBS, 1), c(CLUBS, 2), c(CLUBS, 3), c(CLUBS, 4), c(CLUBS, 5)];
  let s = kl({ stock });
  assert.deepEqual(klondikeDealThree.stockMove(s), { from: 0, index: 2, to: 1 });
  assert.equal(klondikeDealThree.canDrop(s, 0, 4, 1), false); // one card isn't a deal
  s = klondikeDealThree.move(s, klondikeDealThree.stockMove(s));
  // The top card of the stock lands lowest.
  assert.deepEqual(s.piles[1].cards, [c(CLUBS, 5), c(CLUBS, 4), c(CLUBS, 3)]);
  assert.equal(klondikeDealThree.canLift(s, 1, 1), false); // only the top card is in play
  assert.deepEqual(klondikeDealThree.stockMove(s), { from: 0, index: 0, to: 1 });
});

test('Klondike: runs move as a unit, and only a king goes into an empty pile', () => {
  const s = kl({ tableau: [
    { cards: [c(CLUBS, 2), c(HEARTS, 13), c(SPADES, 12), c(HEARTS, 11)], down: 1 },
    [c(CLUBS, 12)],
    [],
    [c(DIAMONDS, 9), c(SPADES, 5)],
  ] });
  assert.equal(klondike.canDrop(s, 6, 1, 8), true); // K♥ Q♠ J♥ into the empty pile
  assert.equal(klondike.canDrop(s, 6, 3, 7), true); // J♥ onto Q♣
  assert.equal(klondike.canDrop(s, 7, 0, 8), false); // a queen into an empty pile
  assert.equal(klondike.canLift(s, 9, 0), false); // 9♦ under a 5♠ is not a run
  const after = klondike.move(s, { from: 6, index: 1, to: 8 });
  assert.equal(after.piles[6].down, 0); // the 2♣ turns over
});

test('Klondike: foundations take one card at a time, and give their top card back', () => {
  const s = kl({ foundations: [[c(HEARTS, 1), c(HEARTS, 2)]], tableau: [[c(SPADES, 3)], [c(HEARTS, 3), c(CLUBS, 1)]] });
  assert.equal(klondike.canDrop(s, 2, 1, 6), true); // 2♥ back onto the 3♠
  assert.equal(klondike.canDrop(s, 2, 1, 3), false); // not to another foundation
  assert.equal(klondike.canDrop(s, 7, 0, 2), false); // the 3♥ with the A♣ on it
});

test('Klondike: automatic moves wait until no card could need the card', () => {
  const foundations = [[c(HEARTS, 1), c(HEARTS, 2), c(HEARTS, 3)], [c(CLUBS, 1), c(CLUBS, 2), c(CLUBS, 3)], [c(SPADES, 1), c(SPADES, 2)]];
  assert.equal(klondike.autoMove(kl({ foundations, waste: [c(HEARTS, 4)] })), null); // the 3♠ is out
  foundations[2] = [c(SPADES, 1), c(SPADES, 2), c(SPADES, 3)];
  assert.deepEqual(klondike.autoMove(kl({ foundations, waste: [c(HEARTS, 4)] })), { from: 1, index: 0, to: 2 });
});

test('Klondike: score and win', () => {
  const won = kl({ foundations: [CLUBS, DIAMONDS, HEARTS, SPADES].map(suitRun) });
  assert.equal(klondike.score(won), 52);
  assert.equal(klondike.isWon(won), true);
});
