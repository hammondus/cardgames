// Rule tests for Diamond Mine and Forty Thieves, and tests that run on every
// game: legal moves, the session, the solver, and hints. Each other game has
// its own file of rule tests.
// Run with `make test` (node --test). No dependencies.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { shuffledDeck, pile, CLUBS, DIAMONDS, HEARTS, SPADES } from '../js/cards.js';
import fortyThieves from '../js/games/forty-thieves.js';
import diamondMine from '../js/games/diamond-mine.js';
import { GAMES } from '../js/games/index.js';
import { Session } from '../js/engine.js';
import { solve } from '../js/solver.js';

// A card id from suit, rank (1-13), and deck (0 or 1).
const c = (s, r, deck = 0) => deck * 52 + s * 13 + r - 1;

test('a seed always deals the same shuffled deck', () => {
  const a = shuffledDeck(2, 1234);
  assert.deepEqual(a, shuffledDeck(2, 1234));
  assert.notDeepEqual(a, shuffledDeck(2, 1235));
  assert.deepEqual(a.toSorted((x, y) => x - y), Array.from({ length: 104 }, (_, i) => i));
});

// Play random legal moves and, at every position, check that legalMoves
// lists exactly the moves canDrop accepts.
for (const game of GAMES) {
  test(`${game.name}: legalMoves agrees with canDrop`, () => {
    for (let seed = 1; seed <= 15; seed++) {
      let state = game.deal(seed);
      let random = seed;
      for (let step = 0; step < 120; step++) {
        const listed = game.legalMoves(state).map((m) => `${m.from},${m.index},${m.to}`).toSorted();
        const brute = [];
        state.piles.forEach((p, from) => {
          for (let index = 0; index < p.cards.length; index++) {
            for (let to = 0; to < state.piles.length; to++) {
              if (game.canDrop(state, from, index, to)) brute.push(`${from},${index},${to}`);
            }
          }
        });
        assert.deepEqual(listed, brute.toSorted(), `${game.id} seed ${seed} step ${step}`);
        const moves = game.legalMoves(state);
        if (moves.length === 0) break;
        random = (random * 1103515245 + 12345) % 2 ** 31;
        state = game.move(state, moves[random % moves.length]);
      }
    }
  });
}

// ----- Forty Thieves ------------------------------------------------------------

// A Forty Thieves state from tableau piles, with the other piles empty
// unless given.
function ft({ tableau = [], foundations = [], stock = [], waste = [] }) {
  const t = Array.from({ length: 10 }, (_, i) => pile(tableau[i] ?? []));
  const f = Array.from({ length: 8 }, (_, i) => pile(foundations[i] ?? []));
  return { piles: [pile(stock, stock.length), pile(waste), ...f, ...t] };
}

test('Forty Thieves: the deal', () => {
  const s = fortyThieves.deal(7);
  assert.equal(s.piles[0].cards.length, 64);
  assert.equal(s.piles[1].cards.length, 0);
  for (let t = 10; t < 20; t++) assert.equal(s.piles[t].cards.length, 4);
});

test('Forty Thieves: the tableau builds down in suit', () => {
  const s = ft({ tableau: [[c(SPADES, 9), c(CLUBS, 5)], [c(SPADES, 8)], [c(HEARTS, 8)], [c(CLUBS, 2)], [c(CLUBS, 2)], [c(CLUBS, 2)], [c(CLUBS, 2)], [c(CLUBS, 2)], [c(CLUBS, 2)], [c(CLUBS, 2)]] });
  assert.equal(fortyThieves.canDrop(s, 11, 0, 10), false); // 8♠ onto 5♣
  assert.equal(fortyThieves.canDrop(s, 10, 1, 11), false); // 5♣ onto 8♠
  const t = ft({ tableau: [[c(SPADES, 9)], [c(SPADES, 8)], [c(HEARTS, 8)], [c(CLUBS, 2)], [c(CLUBS, 2)], [c(CLUBS, 2)], [c(CLUBS, 2)], [c(CLUBS, 2)], [c(CLUBS, 2)], [c(CLUBS, 2)]] });
  assert.equal(fortyThieves.canDrop(t, 11, 0, 10), true); // 8♠ onto 9♠
  assert.equal(fortyThieves.canDrop(t, 12, 0, 10), false); // 8♥ onto 9♠
});

test('Forty Thieves: a run moves only if enough piles are empty', () => {
  const run = [c(SPADES, 7), c(SPADES, 6), c(SPADES, 5)];
  const full = (n) => Array.from({ length: n }, () => [c(CLUBS, 13)]);
  // No empty pile: one card at a time.
  let s = ft({ tableau: [[c(SPADES, 8)], run, ...full(8)] });
  assert.equal(fortyThieves.canDrop(s, 11, 2, 10), false); // the 5 alone can't go on the 8
  assert.equal(fortyThieves.canDrop(s, 11, 0, 10), false); // three cards, room for one
  // One empty pile: two cards.
  s = ft({ tableau: [[c(SPADES, 8)], run, [], ...full(7)] });
  assert.equal(fortyThieves.canDrop(s, 11, 0, 10), false);
  // Two empty piles: four cards.
  s = ft({ tableau: [[c(SPADES, 8)], run, [], [], ...full(6)] });
  assert.equal(fortyThieves.canDrop(s, 11, 0, 10), true);
  // Into an empty pile, that pile doesn't count as space.
  s = ft({ tableau: [[c(HEARTS, 1)], run, [], ...full(7)] });
  assert.equal(fortyThieves.canDrop(s, 11, 1, 12), false);
  assert.equal(fortyThieves.canDrop(s, 11, 2, 12), true);
});

test('Forty Thieves: a run goes to a foundation in one move', () => {
  const s = ft({
    tableau: [[c(HEARTS, 4), c(HEARTS, 3), c(HEARTS, 2)]],
    foundations: [[c(HEARTS, 1)]],
  });
  assert.equal(fortyThieves.canDrop(s, 10, 0, 2), true);
  const after = fortyThieves.move(s, { from: 10, index: 0, to: 2 });
  assert.deepEqual(after.piles[2].cards, [c(HEARTS, 1), c(HEARTS, 2), c(HEARTS, 3), c(HEARTS, 4)]);
});

test('Forty Thieves: dealing turns one card onto the waste', () => {
  const s = ft({ stock: [c(CLUBS, 3), c(CLUBS, 9)] });
  const after = fortyThieves.move(s, { from: 0, index: 1, to: 1 });
  assert.deepEqual(after.piles[0].cards, [c(CLUBS, 3)]);
  assert.equal(after.piles[0].down, 1);
  assert.deepEqual(after.piles[1].cards, [c(CLUBS, 9)]);
  assert.equal(after.piles[1].down, 0);
  assert.equal(fortyThieves.canDrop(s, 0, 0, 1), false); // only the top card deals
});

test('Forty Thieves: automatic moves wait until no card could need the card', () => {
  // One 3♠ is still out, and it could want to sit on the 4♠, so the 4♠ stays.
  const s = ft({
    tableau: [[c(SPADES, 4)]],
    foundations: [[c(SPADES, 1), c(SPADES, 2), c(SPADES, 3)], [c(SPADES, 1, 1), c(SPADES, 2, 1)]],
  });
  assert.equal(fortyThieves.autoMove(s), null);
  // Once both 3♠ are up, nothing needs the 4♠.
  const t = ft({
    tableau: [[c(SPADES, 4)]],
    foundations: [[c(SPADES, 1), c(SPADES, 2), c(SPADES, 3)], [c(SPADES, 1, 1), c(SPADES, 2, 1), c(SPADES, 3, 1)]],
  });
  assert.deepEqual(fortyThieves.autoMove(t), { from: 10, index: 0, to: 2 });
  const aces = ft({ tableau: [[c(DIAMONDS, 1)]] });
  assert.deepEqual(fortyThieves.autoMove(aces), { from: 10, index: 0, to: 2 });
});

test('Forty Thieves: score and win', () => {
  const kingHigh = (s, deck) => Array.from({ length: 13 }, (_, i) => c(s, i + 1, deck));
  const all = [CLUBS, DIAMONDS, HEARTS, SPADES].flatMap((s) => [kingHigh(s, 0), kingHigh(s, 1)]);
  const won = ft({ foundations: all });
  assert.equal(fortyThieves.score(won), 1000);
  assert.equal(fortyThieves.isWon(won), true);
  const part = ft({ foundations: [kingHigh(CLUBS, 0), [c(HEARTS, 1), c(HEARTS, 2)]] });
  assert.equal(fortyThieves.score(part), 13 * 5 + 60 + 2 * 5);
  assert.equal(fortyThieves.isWon(part), false);
});

// ----- Diamond Mine ---------------------------------------------------------------

function dm({ foundation = [], tableau = [] }) {
  const t = Array.from({ length: 13 }, (_, i) => {
    const spec = tableau[i] ?? [];
    return Array.isArray(spec) ? pile(spec) : pile(spec.cards, spec.down);
  });
  return { piles: [pile(foundation), ...t] };
}

test('Diamond Mine: the deal', () => {
  const s = diamondMine.deal(7);
  assert.equal(s.piles[0].cards.length, 0);
  for (let t = 1; t <= 13; t++) {
    assert.equal(s.piles[t].cards.length, 4);
    assert.equal(s.piles[t].down, 3);
  }
});

test('Diamond Mine: builds go down regardless of suit, never on or with a diamond', () => {
  const s = dm({
    tableau: [[c(SPADES, 9)], [c(HEARTS, 8)], [c(DIAMONDS, 9)], [c(DIAMONDS, 8)], [c(CLUBS, 7)]],
  });
  assert.equal(diamondMine.canDrop(s, 2, 0, 1), true); // 8♥ on 9♠
  assert.equal(diamondMine.canDrop(s, 2, 0, 3), false); // 8♥ on 9♦
  assert.equal(diamondMine.canDrop(s, 4, 0, 1), false); // 8♦ on 9♠
  assert.equal(diamondMine.canDrop(s, 4, 0, 6), false); // 8♦ into an empty pile
  assert.equal(diamondMine.canDrop(s, 5, 0, 6), true); // 7♣ into an empty pile
});

test('Diamond Mine: the foundation starts anywhere and wraps from king to ace', () => {
  const s = dm({ tableau: [[c(DIAMONDS, 12)], [c(DIAMONDS, 1)]] });
  assert.equal(diamondMine.canDrop(s, 2, 0, 0), true); // any diamond starts it
  const k = dm({ foundation: [c(DIAMONDS, 12), c(DIAMONDS, 13)], tableau: [[c(DIAMONDS, 2)], [c(DIAMONDS, 1)]] });
  assert.equal(diamondMine.canDrop(k, 1, 0, 0), false);
  assert.equal(diamondMine.canDrop(k, 2, 0, 0), true);
});

test('Diamond Mine: uncovering a face-down card turns it over', () => {
  const s = dm({ tableau: [{ cards: [c(CLUBS, 2), c(CLUBS, 3), c(SPADES, 6)], down: 2 }, [c(HEARTS, 7)]] });
  const after = diamondMine.move(s, { from: 1, index: 2, to: 2 });
  assert.equal(after.piles[1].down, 1);
  assert.deepEqual(after.piles[1].cards, [c(CLUBS, 2), c(CLUBS, 3)]);
});

test('Diamond Mine: automatic moves never start the foundation', () => {
  const s = dm({ tableau: [[c(DIAMONDS, 5)]] });
  assert.equal(diamondMine.autoMove(s), null);
  const t = dm({ foundation: [c(DIAMONDS, 4)], tableau: [[c(DIAMONDS, 5)]] });
  assert.deepEqual(diamondMine.autoMove(t), { from: 1, index: 0, to: 0 });
});

test('Diamond Mine: score and win', () => {
  const down = (s) => Array.from({ length: 13 }, (_, i) => c(s, 13 - i));
  const diamonds = Array.from({ length: 13 }, (_, i) => c(DIAMONDS, ((i + 4) % 13) + 1));
  const won = dm({ foundation: diamonds, tableau: [down(CLUBS), down(HEARTS), down(SPADES)] });
  assert.equal(diamondMine.score(won), 91 + 9);
  assert.equal(diamondMine.isWon(won), true);
  const mixed = down(CLUBS).with(12, c(SPADES, 1));
  const notYet = dm({ foundation: diamonds, tableau: [mixed] });
  assert.equal(diamondMine.isWon(notYet), false);
});

// ----- Session and solver ------------------------------------------------------------

test('Session: undo and redo work in steps, and a saved game replays', () => {
  const session = new Session(fortyThieves, 8);
  const moves = fortyThieves.legalMoves(session.state).filter((m) => m.from !== 0);
  assert.ok(session.play(moves[0]));
  assert.ok(session.play({ from: 0, index: session.state.piles[0].cards.length - 1, to: 1 }));
  const after = session.state;
  assert.equal(session.undo(), true);
  assert.equal(session.redoSteps.length, 1);
  const data = JSON.parse(JSON.stringify(session.toJSON()));
  const restored = Session.fromJSON(fortyThieves, data);
  assert.deepEqual(restored.state, session.state);
  assert.equal(restored.redo(), true);
  assert.deepEqual(restored.state, after);
  assert.equal(session.play({ from: 1, index: 5, to: 2 }), null); // illegal
});

test('Session: a saved game with an illegal move does not load', () => {
  const data = { game: 'diamond-mine', seed: 3, steps: [[[1, 0, 2]]], redo: [] };
  assert.equal(Session.fromJSON(diamondMine, data), null);
});

// A deal per game that the solver wins within the budget below.
const SOLVABLE = {
  'bakers-dozen': 3, canfield: 2, 'diamond-mine': 6, 'forty-thieves': 8, freecell: 1, golf: 17,
  klondike: 1, 'klondike-deal-three': 1, 'klondike-no-redeal': 3, 'klondike-unlimited': 1, scorpion: 6,
  'spider-one-suit': 1, 'spider-two-suits': 9, yukon: 4,
};

// A game with no list of winnable deals has no deal the solver can prove.
for (const game of GAMES.filter((g) => g.winnableList !== false)) {
  const seed = SOLVABLE[game.id];
  test(`${game.name}: the solver's solution replays to a win`, () => {
    assert.ok(seed, `add a solvable deal for ${game.id} to SOLVABLE`);
    const r = solve(game, game.deal(seed), { maxNodes: 50_000 });
    assert.equal(r.result, 'won');
    let state = game.deal(seed);
    for (const m of r.moves) {
      assert.ok(game.canDrop(state, m.from, m.index, m.to));
      state = game.move(state, m);
    }
    assert.equal(game.isWon(state), true);
  });
}

// ----- Hints and dead games ---------------------------------------------------------

test('Diamond Mine: a game is dead when the next diamond is under the diamonds waiting for it', () => {
  // The position in a reported screenshot: the foundation needs the 4♦, and
  // every face-down card is under the 5♦, 6♦, or 7♦.
  const kingDown = (s, to) => Array.from({ length: 14 - to }, (_, i) => c(s, 13 - i));
  const s = dm({
    foundation: [c(DIAMONDS, 1), c(DIAMONDS, 2), c(DIAMONDS, 3)],
    tableau: [
      { cards: [c(DIAMONDS, 4), c(DIAMONDS, 8), c(DIAMONDS, 9), c(DIAMONDS, 5)], down: 3 },
      [],
      { cards: [c(DIAMONDS, 10), c(DIAMONDS, 11), c(DIAMONDS, 7)], down: 2 },
      [c(SPADES, 5), c(SPADES, 4), c(CLUBS, 3), c(CLUBS, 2), c(CLUBS, 1)],
      { cards: [c(DIAMONDS, 12), c(DIAMONDS, 13), c(HEARTS, 1), c(DIAMONDS, 6)], down: 3 },
      [c(HEARTS, 11), c(HEARTS, 10), c(HEARTS, 9), c(SPADES, 8)],
    ],
  });
  assert.match(diamondMine.deadReason(s), /4 of diamonds is face down/);
  const session = Object.assign(new Session(diamondMine, 1), { steps: [{ moves: [], states: [s] }] });
  assert.ok(session.deadReason());
  // Not dead while a non-diamond still covers a face-down card.
  const alive = dm({
    foundation: [c(DIAMONDS, 1)],
    tableau: [{ cards: [c(DIAMONDS, 2), c(CLUBS, 9)], down: 1 }, [c(HEARTS, 10)]],
  });
  assert.equal(diamondMine.deadReason(alive), null);
  assert.equal(new Session(diamondMine, 1).deadReason(), null);
});

test('Forty Thieves: with the stock empty, the search proves a dead end', () => {
  // Nothing can reach a foundation, and no tableau move helps: the 2♥ is
  // under the 9♣, which has nowhere to go.
  const dead = ft({
    tableau: [[c(HEARTS, 2), c(CLUBS, 9)], [c(SPADES, 5)], [c(SPADES, 7)], [c(DIAMONDS, 4)], [c(DIAMONDS, 6)], [c(CLUBS, 3)], [c(CLUBS, 5)], [c(HEARTS, 6)], [c(HEARTS, 8)], [c(SPADES, 10)]],
    foundations: [[c(HEARTS, 1)]],
  });
  const session = Object.assign(new Session(fortyThieves, 1), { steps: [{ moves: [], states: [dead] }] });
  assert.ok(session.deadReason());
  // With one empty pile, the 9♣ can move off the 2♥, which then goes up.
  const alive = ft({
    tableau: [[c(HEARTS, 2), c(CLUBS, 9)], [c(SPADES, 5)], [c(SPADES, 7)], [c(DIAMONDS, 4)], [c(DIAMONDS, 6)], [c(CLUBS, 3)], [c(CLUBS, 5)], [c(HEARTS, 6)], [c(HEARTS, 8)], []],
    foundations: [[c(HEARTS, 1)]],
  });
  Object.assign(session, { steps: [{ moves: [], states: [alive] }] });
  assert.equal(session.deadReason(), null);
  assert.deepEqual(session.hint(), { from: 10, index: 1, to: 19 });
});

for (const game of GAMES) {
  test(`${game.name}: following the hints never repeats a position`, () => {
    for (let seed = 1; seed <= 8; seed++) {
      const session = new Session(game, seed);
      const seen = new Set([game.key(session.state)]);
      for (let step = 0; step < 400; step++) {
        const m = session.hint();
        if (!m) break;
        assert.ok(session.play(m), `${game.id} seed ${seed} step ${step}: hint is legal`);
        const k = game.key(session.state);
        assert.ok(!seen.has(k), `${game.id} seed ${seed} step ${step}: position repeated`);
        seen.add(k);
      }
    }
  });
}

test('Diamond Mine: a hint never depends on face-down cards', () => {
  // Play some hinted moves, then swap the top face-down cards of two piles:
  // the cards the next uncovering moves would turn over. The hint must not
  // change.
  let compared = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const session = new Session(diamondMine, seed);
    for (let step = 0; step < 12; step++) {
      const { state } = session;
      const hidden = state.piles.map((p, i) => i).filter((i) => state.piles[i].down > 0);
      if (hidden.length >= 2) {
        const [x, y] = hidden;
        const piles = state.piles.slice();
        const a = piles[x].cards.slice();
        const b = piles[y].cards.slice();
        const ia = piles[x].down - 1;
        const ib = piles[y].down - 1;
        [a[ia], b[ib]] = [b[ib], a[ia]];
        piles[x] = pile(a, piles[x].down);
        piles[y] = pile(b, piles[y].down);
        const swapped = new Session(diamondMine, seed);
        swapped.steps.push({ moves: [], states: [{ piles }] });
        assert.deepEqual(session.hint(), swapped.hint(), `seed ${seed} step ${step}`);
        compared++;
      }
      const m = session.hint();
      if (!m) break;
      session.play(m);
    }
  }
  assert.ok(compared > 100);
});
