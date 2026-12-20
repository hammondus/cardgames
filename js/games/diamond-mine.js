// Diamond Mine: one deck, thirteen tableau piles of three face-down cards and
// one face-up card, and one foundation for the diamonds.
//
// The foundation starts with any diamond and builds up, turning the corner
// from king to ace. Diamonds move only to the foundation, and nothing builds
// on a diamond. Other cards build down in rank regardless of suit, and a
// built run moves as a unit. To win, put all thirteen diamonds on the
// foundation and sort the other three suits into king-to-ace piles.

import {
  shuffledDeck, pile, moveCards, isRun, top, isEmpty,
  suit, rank, faceChar, cardName, DIAMONDS,
} from '../cards.js';
import { twoBands } from './common.js';

const FOUNDATION = 0;
const TABLEAU = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const isTableau = (p) => p >= 1 && p <= 13;
const isDiamond = (card) => suit(card) === DIAMONDS;

function deal(seed) {
  const deck = shuffledDeck(1, seed);
  const tableau = TABLEAU.map(() => []);
  for (let row = 0; row < 4; row++) {
    for (const t of tableau) t.push(deck.pop());
  }
  return { piles: [pile(), ...tableau.map((cards) => pile(cards, 3))] };
}

// The rank that goes on the foundation next, wrapping from king to ace.
const nextDiamondRank = (state) => (rank(top(state.piles[FOUNDATION])) % 13) + 1;

function canLift(state, p, index) {
  if (!isTableau(p)) return false;
  const { cards, down } = state.piles[p];
  if (index < down || index >= cards.length) return false;
  // A diamond can only be lifted on its own: nothing ever sits on one.
  if (index < cards.length - 1 && cards.slice(index).some(isDiamond)) return false;
  return isRun(cards, index, false);
}

function canDrop(state, from, index, to) {
  if (from === to || !canLift(state, from, index)) return false;
  const moving = state.piles[from].cards.slice(index);
  const dest = state.piles[to];

  if (to === FOUNDATION) {
    if (moving.length !== 1 || !isDiamond(moving[0])) return false;
    return isEmpty(dest) || rank(moving[0]) === nextDiamondRank(state);
  }
  if (moving.some(isDiamond)) return false;
  if (isEmpty(dest)) return true;
  return !isDiamond(top(dest)) && rank(top(dest)) === rank(moving[0]) + 1;
}

function move(state, { from, index, to }) {
  return moveCards(state, from, index, to, { flip: true });
}

function legalMoves(state) {
  const moves = [];
  for (const from of TABLEAU) {
    const { cards, down } = state.piles[from];
    for (let index = down; index < cards.length; index++) {
      for (let to = 0; to < state.piles.length; to++) {
        if (canDrop(state, from, index, to)) moves.push({ from, index, to });
      }
    }
  }
  return moves;
}

// Moving the next diamond up is always safe: a diamond can't move anywhere
// else and can't hold other cards. Starting the foundation is the player's
// choice, so autoMove never does that.
function autoMove(state) {
  if (isEmpty(state.piles[FOUNDATION])) return null;
  for (const t of TABLEAU) {
    const src = state.piles[t];
    if (!isEmpty(src) && canDrop(state, t, src.cards.length - 1, FOUNDATION)) {
      return { from: t, index: src.cards.length - 1, to: FOUNDATION };
    }
  }
  return null;
}

// What a move does, judged only on what the player can see.
function effects(state, { from, index, to }) {
  const { cards, down } = state.piles[from];
  const runSuit = suit(cards[index]);
  const toEmpty = isEmpty(state.piles[to]);
  const underFaceUp = index > down;
  return {
    toFoundation: to === FOUNDATION,
    uncovers: index === down && down > 0,
    empties: index === 0,
    joinsSuit: !toEmpty && to !== FOUNDATION && suit(top(state.piles[to])) === runSuit,
    // The run already sits on a card of its own suit, the best place it has.
    onOwnSuit: underFaceUp && suit(cards[index - 1]) === runSuit,
    // The run is the top part of a mixed-suit build.
    atSuitBreak: underFaceUp && suit(cards[index - 1]) !== runSuit,
    // Moving the run frees the card under it for a same-suit card in sight.
    freesParent: underFaceUp && suit(cards[index - 1]) !== runSuit &&
      inSight(state, suit(cards[index - 1]), rank(cards[index - 1]) - 1),
    toEmpty,
  };
}

function isPointless(state, m) {
  const e = effects(state, m);
  if (e.toFoundation) return false;
  if (e.onOwnSuit) return true;
  if (e.empties && e.toEmpty) return true;
  // Moving a run from one mixed-suit build to another gains nothing unless
  // it lands on its own suit or frees the card under it.
  if (e.atSuitBreak && !e.joinsSuit && !e.freesParent && !e.toEmpty) return true;
  return false;
}

// The solver tries moves in this order.
function orderScore(state, m) {
  const e = effects(state, m);
  if (e.toFoundation) return isEmpty(state.piles[FOUNDATION]) ? 5 : 100;
  if (e.toEmpty) {
    if (e.uncovers) return 40;
    // Splitting a mixed build is worth an empty pile only if the run's
    // same-suit parent is in sight.
    const card = state.piles[m.from].cards[m.index];
    if (e.atSuitBreak && (e.freesParent || inSight(state, suit(card), rank(card) + 1))) return 5;
    return 0;
  }
  let score = 0;
  if (e.uncovers) score += 50;
  if (e.joinsSuit) score += 30;
  if (e.empties) score += 20;
  if (e.freesParent) score += 10;
  return score;
}

// True if the card of suit s and rank r is face up somewhere in the tableau.
function inSight(state, s, r) {
  return TABLEAU.some((t) => {
    const { cards, down } = state.piles[t];
    return cards.slice(down).some((c) => suit(c) === s && rank(c) === r);
  });
}

// How far along a position is, for hints (see Session.hint). A diamond on
// the foundation outweighs everything; then each card turned over; then
// same-suit pairs in the tableau, the start of sorted piles; then empty piles.
// It counts face-down cards but never looks at them.
function progress(state) {
  let value = 1000 * state.piles[FOUNDATION].cards.length;
  for (const t of TABLEAU) {
    const { cards, down } = state.piles[t];
    if (cards.length === 0) value += 5;
    value -= 100 * down;
    for (let i = down + 1; i < cards.length; i++) {
      if (suit(cards[i]) === suit(cards[i - 1])) value += 10;
    }
  }
  return value;
}

// The game moves forward when a diamond goes up or a card turns over. The
// dead-game search stops at a move that turns a card over, so it never needs
// to know what the card is.
const isProgressMove = (state, m) =>
  m.to === FOUNDATION || (m.index === state.piles[m.from].down && m.index > 0);

// The usual way a game dies, found from the face-up cards alone: no diamond
// can go up, and every face-down card is under a diamond. The diamond the
// foundation needs is then face down, under a diamond that is waiting for it.
function deadReason(state) {
  const f = state.piles[FOUNDATION];
  if (f.cards.length === 13) return null;
  const piles = TABLEAU.map((t) => state.piles[t]).filter((p) => !isEmpty(p));
  const playable = piles.some((p) =>
    isDiamond(top(p)) && (isEmpty(f) || rank(top(p)) === nextDiamondRank(state)));
  if (playable) return null;
  if (piles.some((p) => p.down > 0 && !isDiamond(top(p)))) return null;
  if (isEmpty(f)) return 'No diamond can start the foundation.';
  const next = cardName(DIAMONDS * 13 + nextDiamondRank(state) - 1);
  return `The ${next} is face down, and every face-down card is under a diamond that has to wait for it.`;
}

const isSortedPile = (p) =>
  p.cards.length === 13 && p.down === 0 && p.cards.every((c) => suit(c) === suit(p.cards[0]));

function score(state) {
  const diamonds = state.piles[FOUNDATION].cards.reduce((sum, c) => sum + rank(c), 0);
  const sorted = TABLEAU.filter((t) => isSortedPile(state.piles[t])).length;
  return diamonds + 3 * sorted;
}

const isWon = (state) =>
  state.piles[FOUNDATION].cards.length === 13 &&
  TABLEAU.every((t) => isEmpty(state.piles[t]) || isSortedPile(state.piles[t]));

// ----- Solver support -------------------------------------------------------

// Tableau piles are interchangeable, so the key sorts them.
function key(state) {
  const f = state.piles[FOUNDATION];
  const tableau = TABLEAU.map((t) => {
    const p = state.piles[t];
    return p.down + p.cards.map(faceChar).join('');
  }).toSorted();
  return `${f.cards.length}${isEmpty(f) ? '' : faceChar(top(f))}|${tableau.join('/')}`;
}

// One plan per first diamond. A diamond leaves its pile only for the
// foundation, so the diamonds in one pile must go up top first. A first
// diamond that breaks that order in any pile can't win, and is skipped.
function solverPlans(state) {
  const plans = [];
  for (let first = 1; first <= 13; first++) {
    const order = (card) => (rank(card) - first + 13) % 13;
    const fits = TABLEAU.every((t) => {
      const diamonds = state.piles[t].cards.filter(isDiamond).map(order);
      return diamonds.every((o, i) => i === 0 || diamonds[i - 1] > o);
    });
    if (fits) plans.push(first);
  }
  return plans;
}

// Starting the foundation as soon as the planned first diamond is on top
// can't hurt: the diamond can go nowhere else and blocks its pile.
function solverAuto(state, first) {
  if (isEmpty(state.piles[FOUNDATION])) {
    for (const t of TABLEAU) {
      const c = top(state.piles[t]);
      if (c !== undefined && isDiamond(c) && rank(c) === first) {
        return { from: t, index: state.piles[t].cards.length - 1, to: FOUNDATION };
      }
    }
    return null;
  }
  return autoMove(state);
}

// The solver may use pruning the hints don't need. Moves to an empty pile are
// limited to runs that uncover a card or start at a suit break; any other
// split of a run into an empty pile can be made later from one of those.
function solverMoves(state) {
  const scored = [];
  for (const m of legalMoves(state)) {
    if (m.to === FOUNDATION) continue; // solverAuto makes every foundation move
    if (isPointless(state, m)) continue;
    const e = effects(state, m);
    if (e.toEmpty && !e.uncovers && !e.atSuitBreak) continue;
    let s = orderScore(state, m);
    if (e.toFoundation) s = 200;
    else if (s === 0) s = 1; // a mixed-suit move onto a card: keep it, try it late
    scored.push([s, m]);
  }
  return scored.toSorted((a, b) => b[0] - a[0]).map(([, m]) => m);
}

const help = {
  summary: 'One deck. Mine the diamonds onto the foundation and sort the other suits in the tableau.',
  sections: [
    ['Foundation', 'One pile at the top. Start it with any diamond, then build up in diamonds. After the king comes the ace.'],
    ['Tableau', 'Thirteen piles of three face-down cards and one face-up card. When you uncover a face-down card, it turns over.'],
    ['Moving cards', 'Build down in rank regardless of suit. A run built this way moves as a unit. Any card or run except a diamond can go into an empty pile. Diamonds move only to the foundation, and nothing builds on a diamond.'],
    ['Winning', 'Put all thirteen diamonds on the foundation, and sort each other suit into one pile from king down to ace.'],
    ['Scoring', 'Each diamond on the foundation scores its face value: ace 1, jack 11, queen 12, king 13. Each tableau pile sorted from king to ace in one suit scores 3. The maximum is 100.'],
    ['Strategy', 'Choose the first diamond with care: a buried diamond blocks the foundation until you reach it. Clean up the other suits as you go.'],
  ],
};

export default {
  id: 'diamond-mine',
  name: 'Diamond Mine',
  maxScore: 100,
  stock: null,
  waste: null,
  layout: {
    width: 13,
    rows: 2,
    piles: [
      { kind: 'foundation', x: 6, y: 0, fan: 'none', mark: DIAMONDS },
      ...TABLEAU.map((_, i) => ({ kind: 'tableau', x: i, y: 1, fan: 'down' })),
    ],
    narrow: { width: 7, rows: 1, bands: 2, piles: [{ x: 3, y: 0 }, ...twoBands(TABLEAU.length, 7)] },
  },
  pileName(p) {
    return p === FOUNDATION ? 'Diamond foundation' : `Tableau pile ${p}`;
  },
  deal, canLift, canDrop, move, legalMoves, autoMove, isPointless,
  progress, isProgressMove, stuckText: 'No series of moves plays a diamond or turns a card over.',
  deadReason, score, isWon, key, solverPlans, solverAuto, solverMoves, help,
};
