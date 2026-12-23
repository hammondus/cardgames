// Tests for the generated sound effects.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SOUNDS, samples } from '../js/sound.js';
import { sequence } from './helpers.js';

const RATE = 48000;

for (const [name, parts] of Object.entries(SOUNDS)) {
  const data = samples(parts, RATE, sequence(1));
  const loudest = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

  test(`${name} is audible and doesn't clip`, () => {
    // NaN fails both comparisons.
    assert.ok(data.every((v) => Math.abs(v) <= 1));
    assert.ok(loudest > 0.1, `peaks at ${loudest}`);
  });

  test(`${name} starts and ends in silence, so it doesn't click`, () => {
    assert.ok(Math.abs(data[0]) < 0.001, `starts at ${data[0]}`);
    assert.ok(Math.abs(data.at(-1)) < 0.001, `ends at ${data.at(-1)}`);
  });
}

test('one card is over quickly enough for a run of automatic moves', () => {
  for (const name of ['place', 'slide']) assert.ok(samples(SOUNDS[name], RATE).length / RATE < 0.15);
});
