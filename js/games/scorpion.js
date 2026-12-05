// Scorpion: one deck, seven tableau piles of seven cards, a stock of three,
// and no foundations. In each of the first four piles, the bottom three cards
// are face down; every other card is face up.
//
// The tableau builds down in suit, but any group of face-up cards moves, in
// sequence or not: what counts is that the group's bottom card fits the card
// it goes on. Only a king, or a group with a king at the bottom, goes into an
// empty pile. A face-down card turns over when it is uncovered. At any time, a
// tap on the stock deals its three cards, one each onto the first three
// piles.
//
// The game is won when every pile is empty or holds one suit from king to
// ace.

import { shuffledDeck, pile, moveCards, top, isEmpty, isRun, rank, suit } from '../cards.js';
import { allMoves, solverOrder, pileKey, tableauDeal, playTableauDeal, suitPairs } from './common.js';

const STOCK = 0;
const TABLEAU = [1, 2, 3, 4, 5, 6, 7];

const isTableau = (p) => p >= 1;

function deal(seed) {
  const deck = shuffledDeck(1, seed);
  const tableau = TABLEAU.map((_, i) => pile(deck.splice(-7), i < 4 ? 3 : 0));
  return { piles: [pile(deck, deck.length), ...tableau] };
}

const stockMove = (state) => tableauDeal(state, STOCK, TABLEAU);

function canLift(state, p, index) {
  if (!isTableau(p)) return false;
  const { cards, down } = state.piles[p];
  return index >= down && index < cards.length;
}

function canDrop(state, from, index, to) {
  if (from === to) return false;
  if (from === STOCK) {
    const m = stockMove(state);
    return m !== null && m.index === index && m.to === to;
  }
  if (!canLift(state, from, index) || !isTableau(to)) return false;
  const card = state.piles[from].cards[index];
  const dest = state.piles[to];
  if (isEmpty(dest)) return rank(card) === 13;
  return suit(top(dest)) === suit(card) && rank(top(dest)) === rank(card) + 1;
}

function move(state, m) {
  if (m.from === STOCK) return playTableauDeal(state, m, STOCK, TABLEAU);
  return moveCards(state, m.from, m.index, m.to, { flip: true });
}

function legalMoves(state) {
  const moves = allMoves(state, canLift, canDrop);
  const d = stockMove(state);
  if (d) moves.push(d);
  return moves;
}

// No foundations, so nothing moves by itself.
const autoMove = () => null;

// A whole pile into an empty pile gives the same position back.
const isPointless = (state, { from, index, to }) => index === 0 && isEmpty(state.piles[to]);

const uncovers = (state, { from, index }) => index > 0 && index === state.piles[from].down;

// A pile of one suit from king to ace.
const isComplete = (p) => p.cards.length === 13 && p.down === 0 && isRun(p.cards, 0, true);

// The change in pairs built in suit that a move makes: it always builds one
// on a card, and it breaks one if the group sat in suit on the card under it.
function pairGain(state, { from, index, to }) {
  const cards = state.piles[from].cards;
  const made = isEmpty(state.piles[to]) ? 0 : 1;
  const broken = index > state.piles[from].down &&
    suit(cards[index - 1]) === suit(cards[index]) && rank(cards[index - 1]) === rank(cards[index]) + 1 ? 1 : 0;
  return made - broken;
}

// How far along a position is, for hints. Face-down cards turned over count
// most, then cards built in suit.
function progress(state) {
  let value = 0;
  for (const t of TABLEAU) {
    const p = state.piles[t];
    value -= 100 * p.down;
    value += 10 * suitPairs(p);
  }
  return value;
}

// With no foundations, progress is a card turned over or one more pair built
// in suit.
const isProgressMove = (state, m) => uncovers(state, m) || pairGain(state, m) > 0;

function orderScore(state, m) {
  if (uncovers(state, m)) return 80;
  if (m.from === STOCK) return 1;
  const gain = pairGain(state, m);
  if (gain > 0) return 50 + (m.index === state.piles[m.from].cards.length - 1 ? 5 : 0);
  if (isEmpty(state.piles[m.to])) return 20;
  return 2;
}

const solverMoves = (state) => solverOrder(game, state, legalMoves(state), orderScore);

// AisleRiot's score: 1 for each pair built in suit, 3 for each card that
// started face down and is now face up, and 4 for each complete suit in a
// pile of its own. The maximum is 48 + 36 + 16 = 100.
function score(state) {
  let n = 36;
  for (const t of TABLEAU) {
    const p = state.piles[t];
    n += suitPairs(p) - 3 * p.down + (isComplete(p) ? 4 : 0);
  }
  return n;
}

const isWon = (state) => TABLEAU.every((t) => isEmpty(state.piles[t]) || isComplete(state.piles[t]));

// Tableau piles are interchangeable. The stock is all or nothing.
function key(state) {
  const tableau = TABLEAU.map((t) => pileKey(state.piles[t])).toSorted().join('/');
  return `${state.piles[STOCK].cards.length}|${tableau}`;
}

const help = {
  summary: 'One deck, no foundations. Build four runs from king to ace, each in one suit and in a pile of its own.',
  sections: [
    ['Tableau', 'Seven piles of seven cards. In the first four piles, the bottom three cards start face down; every other card is face up.'],
    ['Moving cards', 'Build down in suit. Any group of face-up cards moves, in sequence or not, if its bottom card is one rank below the card it goes on, in the same suit. Only a king, or a group with a king at the bottom, goes into an empty pile. A face-down card turns over when you uncover it.'],
    ['Stock', 'Three cards. At any time, tap or click the stock to deal them, one each onto the first three piles.'],
    ['Winning', 'Every pile is empty or holds one suit, from king at the bottom to ace on top.'],
    ['Scoring', 'Each card on the card one rank above it in the same suit scores 1. Each face-down card turned over scores 3, and each finished suit in a pile of its own scores 4. The maximum is 100.'],
    ['Strategy', 'Free the face-down cards first: they lock up three of the first four piles. Moving a group out of sequence can tangle a pile, so look at what lies under the card you move.'],
  ],
};

const game = {
  id: 'scorpion',
  name: 'Scorpion',
  maxScore: 100,
  stock: STOCK,
  waste: null,
  redeals: 0,
  stockMove,
  layout: {
    width: 8,
    rows: 1,
    piles: [
      { kind: 'stock', x: 0, y: 0, fan: 'none' },
      ...TABLEAU.map((_, i) => ({ kind: 'tableau', x: 1 + i, y: 0, fan: 'down' })),
    ],
  },
  pileName(p) {
    if (p === STOCK) return 'Stock';
    return `Tableau pile ${p}`;
  },
  deal, canLift, canDrop, move, legalMoves, autoMove, isPointless,
  progress, isProgressMove,
  stuckText: 'No series of moves turns over a card or builds another card in suit.',
  score, isWon, key, solverMoves, help,
};

export default game;
