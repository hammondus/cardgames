// Tests for the win celebration's card flights.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { flightPath, launchOrder } from '../js/celebrate.js';

const board = { W: 400, H: 600, h: 100 };
const xy = (frame) => frame.translate.split(' ').map(parseFloat);

// A seeded sequence, so each run checks the same spread of flights.
function sequence(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

test('a flight starts where the card is and ends a fifth of a card below the board', () => {
  const rand = sequence(1);
  for (const start of [{ x: 10, y: 8 }, { x: 200, y: 300 }, { x: 350, y: 590 }]) {
    for (let i = 0; i < 50; i++) {
      const { keyframes } = flightPath(start, board, rand);
      assert.deepEqual(xy(keyframes[0]), [start.x, start.y]);
      const [, endY] = xy(keyframes.at(-1));
      assert.ok(Math.abs(endY - (board.H + 0.2 * board.h)) < 0.001, `ends at y ${endY}`);
    }
  }
});

test('a flight never rises above the top of the board', () => {
  const rand = sequence(2);
  for (const start of [{ x: 10, y: 0 }, { x: 10, y: 8 }, { x: 200, y: 300 }]) {
    for (let i = 0; i < 50; i++) {
      const { keyframes } = flightPath(start, board, rand);
      // This checks the samples, which are what the animation draws: it runs
      // straight from one sample to the next.
      for (const frame of keyframes) assert.ok(xy(frame)[1] >= -0.001, `rises to ${xy(frame)[1]}`);
    }
  }
});

test('a flight lasts between 0.3 and 2 seconds', () => {
  const rand = sequence(3);
  for (const start of [{ x: 10, y: 8 }, { x: 200, y: 300 }]) {
    for (let i = 0; i < 50; i++) {
      const { duration } = flightPath(start, board, rand);
      assert.ok(duration > 300 && duration < 2000, `lasts ${duration} ms`);
    }
  }
});

test('cards leave from the top of each pile in turn', () => {
  assert.deepEqual(launchOrder([['a1', 'a2', 'a3'], [], ['b1'], ['c1', 'c2']]), ['a3', 'b1', 'c2', 'a2', 'c1', 'a1']);
  assert.deepEqual(launchOrder([]), []);
});
