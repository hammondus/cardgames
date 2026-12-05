// Golf: one deck, seven tableau piles of five face-up cards, and a stock that
// turns one card at a time onto the waste, with no redeal.
//
// The top card of a tableau pile goes on the waste if it is one rank above or
// below the waste's top card, whatever the suit. Aces are low: only a 2 goes
// on an ace, and nothing goes on a king. To win, clear the tableau; cards left
// in the stock don't matter.

import { shuffledDeck, pile, moveCards, top, isEmpty, faceChar, rank } from '../cards.js';
import { allMoves, solverOrder, stockMove } from './common.js';

const STOCK = 0;
const WASTE = 1;
const STOCK_RULES = { stock: STOCK, waste: WASTE, count: 1, redeals: 0 };
const TABLEAU = [2, 3, 4, 5, 6, 7, 8];
const TABLEAU_CARDS = 35;

const isTableau = (p) => p >= 2;

function deal(seed) {
  const deck = shuffledDeck(1, seed);
  const tableau = TABLEAU.map(() => []);
  for (let row = 0; row < 5; row++) {
    for (const t of tableau) t.push(deck.pop());
  }
  return { piles: [pile(deck, deck.length), pile(), ...tableau.map((cards) => pile(cards))] };
}

function canLift(state, p, index) {
  if (p === WASTE) return false;
  return index >= 0 && index === state.piles[p].cards.length - 1;
}

// The waste takes a card one rank above or below its top card, unless its
// top card is a king.
function fitsWaste(state, card) {
  const waste = state.piles[WASTE];
  if (isEmpty(waste)) return false;
  const r = rank(top(waste));
  return r !== 13 && Math.abs(rank(card) - r) === 1;
}

function canDrop(state, from, index, to) {
  if (to !== WASTE || !canLift(state, from, index)) return false;
  return from === STOCK || fitsWaste(state, state.piles[from].cards[index]);
}

function move(state, { from, index, to }) {
  return moveCards(state, from, index, to);
}

const legalMoves = (state) => allMoves(state, canLift, canDrop);

// Nothing moves by itself: every card the waste takes is the player's choice.
const autoMove = () => null;
const isPointless = () => false;

const tableauCards = (state) => TABLEAU.reduce((n, t) => n + state.piles[t].cards.length, 0);

// How far along a position is, for hints: the fewer cards left on the
// tableau, the better.
const progress = (state) => -1000 * tableauCards(state);

const isProgressMove = (state, m) => isTableau(m.from);

// The solver plays from the tableau before it deals, and prefers the card
// that leaves another play open on the new waste card.
function orderScore(state, m) {
  if (m.from === STOCK) return 0;
  const card = top(state.piles[m.from]);
  const next = TABLEAU.some((t) => t !== m.from && !isEmpty(state.piles[t]) &&
    rank(card) !== 13 && Math.abs(rank(top(state.piles[t])) - rank(card)) === 1);
  return next ? 20 : 10;
}

const solverMoves = (state) => solverOrder(game, state, legalMoves(state), orderScore);

const score = (state) => TABLEAU_CARDS - tableauCards(state);
const isWon = (state) => tableauCards(state) === 0;

// Only the waste's top card matters, and the stock's contents follow from its
// size. Tableau piles are interchangeable.
function key(state) {
  const p = state.piles;
  const waste = isEmpty(p[WASTE]) ? '' : faceChar(top(p[WASTE]));
  const tableau = TABLEAU.map((t) => p[t].cards.map(faceChar).join('')).toSorted().join('/');
  return `${p[STOCK].cards.length}|${waste}|${tableau}`;
}

const help = {
  summary: 'One deck. Clear all seven tableau piles onto the waste.',
  sections: [
    ['Tableau', 'Seven piles of five face-up cards. Only the top card of a pile can move.'],
    ['Stock and waste', 'Tap or click the stock to turn one card onto the waste. The stock is dealt once, with no redeal.'],
    ['Moving cards', 'Move a tableau card onto the waste if it is one rank above or below the waste\'s top card, whatever the suit. Aces are low: only a 2 goes on an ace, and nothing goes on a king.'],
    ['Winning', 'Clear the tableau. Cards left in the stock don\'t matter.'],
    ['Scoring', 'Each card moved from the tableau to the waste scores 1. The maximum is 35.'],
    ['Strategy', 'Look for long chains before you play: a run up and down, such as 5, 6, 5, 4, clears several cards for one card from the stock. A king on the waste blocks it until the next card from the stock, so play kings late.'],
  ],
};

const game = {
  id: 'golf',
  name: 'Golf',
  decks: 1,
  maxScore: TABLEAU_CARDS,
  stock: STOCK,
  waste: WASTE,
  redeals: 0,
  stockMove: (state) => stockMove(state, STOCK_RULES),
  layout: {
    width: 7,
    rows: 2,
    piles: [
      { kind: 'stock', x: 0, y: 0, fan: 'none' },
      { kind: 'waste', x: 1, y: 0, fan: 'right', span: 6 },
      ...TABLEAU.map((_, i) => ({ kind: 'tableau', x: i, y: 1, fan: 'down' })),
    ],
  },
  pileName(p) {
    if (p === STOCK) return 'Stock';
    if (p === WASTE) return 'Waste';
    return `Tableau pile ${p - 1}`;
  },
  deal, canLift, canDrop, move, legalMoves, autoMove, isPointless,
  progress, isProgressMove, stuckText: 'The stock is empty, and no card on the tableau can go on the waste.',
  score, isWon, key, solverMoves, help,
};

export default game;
