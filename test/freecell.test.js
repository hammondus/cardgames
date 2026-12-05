// Rule tests for FreeCell. Piles: cells 0-3, foundations 4-7, tableau 8-15.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CLUBS, DIAMONDS, HEARTS, SPADES } from '../js/cards.js';
import freecell from '../js/games/freecell.js';
import { c, piles, suitRun } from './helpers.js';

const fc = ({ cells = [], foundations = [], tableau = [] }) => piles([
  ...Array.from({ length: 4 }, (_, i) => cells[i] ?? []),
  ...Array.from({ length: 4 }, (_, i) => foundations[i] ?? []),
  ...Array.from({ length: 8 }, (_, i) => tableau[i] ?? []),
]);
// A tableau pile no move can use, to fill piles that should not be empty.
const filler = () => [c(CLUBS, 13)];

test('FreeCell: the deal', () => {
  const s = freecell.deal(5);
  const sizes = s.piles.map((p) => p.cards.length);
  assert.deepEqual(sizes, [0, 0, 0, 0, 0, 0, 0, 0, 7, 7, 7, 7, 6, 6, 6, 6]);
  assert.ok(s.piles.every((p) => p.down === 0));
});

test('FreeCell: the tableau builds down in alternating colours', () => {
  const s = fc({ tableau: [[c(SPADES, 9)], [c(HEARTS, 8)], [c(CLUBS, 8)], ...Array.from({ length: 5 }, filler)] });
  assert.equal(freecell.canDrop(s, 9, 0, 8), true); // 8♥ onto 9♠
  assert.equal(freecell.canDrop(s, 10, 0, 8), false); // 8♣ onto 9♠
});

test('FreeCell: a run moves only as far as the cells and empty piles allow', () => {
  const run = [c(SPADES, 7), c(HEARTS, 6), c(CLUBS, 5), c(DIAMONDS, 4)];
  const full = (n) => Array.from({ length: n }, filler);
  const target = [c(HEARTS, 8)];
  // No free cell and no empty pile: one card.
  const blocked = [[c(CLUBS, 1)], [c(CLUBS, 2)], [c(CLUBS, 3)], [c(CLUBS, 4)]];
  let s = fc({ cells: blocked, tableau: [target, run, ...full(6)] });
  assert.equal(freecell.canDrop(s, 9, 0, 8), false);
  // Three free cells: four cards.
  s = fc({ cells: [[c(CLUBS, 1)]], tableau: [target, run, ...full(6)] });
  assert.equal(freecell.canDrop(s, 9, 0, 8), true);
  // One free cell and one empty pile: (1 + 1) x 2 = four cards.
  s = fc({ cells: blocked.slice(0, 3), tableau: [target, run, [], ...full(5)] });
  assert.equal(freecell.canDrop(s, 9, 0, 8), true);
  // Into the empty pile, that pile doesn't count: (1 + 1) x 1 = two cards.
  assert.equal(freecell.canDrop(s, 9, 1, 10), false);
  assert.equal(freecell.canDrop(s, 9, 2, 10), true);
});

test('FreeCell: cells and foundations take one card at a time', () => {
  const s = fc({ tableau: [[c(HEARTS, 2), c(SPADES, 1)], [c(HEARTS, 1)]], foundations: [] });
  assert.equal(freecell.canDrop(s, 8, 0, 0), false); // two cards into a cell
  assert.equal(freecell.canDrop(s, 8, 1, 0), true);
  assert.equal(freecell.canDrop(s, 8, 1, 4), true); // A♠ to a foundation
  const t = fc({ cells: [[c(SPADES, 9)]], tableau: [[c(HEARTS, 1)]] });
  assert.equal(freecell.canDrop(t, 8, 0, 0), false); // a full cell
});

test('FreeCell: automatic moves wait until no card could need the card', () => {
  // A 4♥ could still hold the 3♣, which is out.
  const s = fc({
    foundations: [[c(HEARTS, 1), c(HEARTS, 2), c(HEARTS, 3)], [c(CLUBS, 1), c(CLUBS, 2)], suitRun(SPADES)],
    tableau: [[c(HEARTS, 4)]],
  });
  assert.equal(freecell.autoMove(s), null);
  const t = fc({
    foundations: [[c(HEARTS, 1), c(HEARTS, 2), c(HEARTS, 3)], [c(CLUBS, 1), c(CLUBS, 2), c(CLUBS, 3)], suitRun(SPADES)],
    tableau: [[c(HEARTS, 4)]],
  });
  assert.deepEqual(freecell.autoMove(t), { from: 8, index: 0, to: 4 });
});

test('FreeCell: score and win', () => {
  const won = fc({ foundations: [CLUBS, DIAMONDS, HEARTS, SPADES].map(suitRun) });
  assert.equal(freecell.score(won), 52);
  assert.equal(freecell.isWon(won), true);
  assert.equal(freecell.isWon(fc({ foundations: [suitRun(CLUBS)] })), false);
});
