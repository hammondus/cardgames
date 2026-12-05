// Canfield: one deck, a reserve of thirteen cards with the top one face up,
// four tableau piles of one card, four foundations, and a stock that turns
// three cards at a time onto the waste, with unlimited redeals.
//
// One card starts the first foundation, and its rank is the base: every
// foundation starts with a card of that rank and builds up in suit, wrapping
// from king to ace. A card of the base rank never leaves its foundation.
//
// The tableau builds down in alternating colours, also wrapping: a king goes
// on an ace. A run in sequence moves as a unit. When a tableau pile empties,
// the top card of the reserve fills it. Once the reserve is empty, any card
// or run can go into an empty pile.

import { shuffledDeck, pile, moveCards, top, isEmpty, faceChar, suit, rank, isRed, RANK_LABEL } from '../cards.js';
import {
  safeForAlternating, allMoves, solverOrder, pileKey, stockMove, isStockMove, playStock, stockPlays,
} from './common.js';

const STOCK = 0;
const WASTE = 1;
const FOUNDATIONS = [2, 3, 4, 5];
const RESERVE = 6;
const TABLEAU = [7, 8, 9, 10];
const STOCK_RULES = { stock: STOCK, waste: WASTE, count: 3, redeals: Infinity };

const isFoundation = (p) => p >= 2 && p <= 5;
const isTableau = (p) => p >= 7;

const next = (r) => (r % 13) + 1; // the rank above, king to ace

// The base card never leaves the first foundation.
const baseRank = (state) => rank(state.piles[FOUNDATIONS[0]].cards[0]);

// `lower` can sit on `higher` in the tableau.
const builds = (lower, higher) => isRed(lower) !== isRed(higher) && next(rank(lower)) === rank(higher);

function isRun(cards, from) {
  for (let i = from + 1; i < cards.length; i++) {
    if (!builds(cards[i], cards[i - 1])) return false;
  }
  return true;
}

function fitsFoundation(state, dest, card) {
  if (isEmpty(dest)) return rank(card) === baseRank(state);
  return suit(top(dest)) === suit(card) && next(rank(top(dest))) === rank(card);
}

function deal(seed) {
  const deck = shuffledDeck(1, seed);
  const reserve = deck.splice(-13);
  const tableau = TABLEAU.map(() => [deck.pop()]);
  const base = deck.pop();
  return {
    piles: [
      pile(deck, deck.length),
      pile(),
      pile([base]), pile(), pile(), pile(),
      pile(reserve, 12),
      ...tableau.map((cards) => pile(cards)),
    ],
    redeals: 0,
  };
}

function canLift(state, p, index) {
  const { cards } = state.piles[p];
  if (index < 0 || index >= cards.length) return false;
  if (p === WASTE || p === RESERVE) return index === cards.length - 1;
  if (isFoundation(p)) return index === cards.length - 1 && rank(cards[index]) !== baseRank(state);
  if (isTableau(p)) return isRun(cards, index);
  return false;
}

function canDrop(state, from, index, to) {
  if (from === to) return false;
  if (from === STOCK || to === STOCK) return isStockMove(state, { from, index, to }, STOCK_RULES);
  if (!canLift(state, from, index)) return false;
  const moving = state.piles[from].cards.slice(index);
  const dest = state.piles[to];
  if (isFoundation(to)) return !isFoundation(from) && moving.length === 1 && fitsFoundation(state, dest, moving[0]);
  if (!isTableau(to)) return false;
  return isEmpty(dest) || builds(moving[0], top(dest));
}

function move(state, m) {
  if (m.from === STOCK || m.to === STOCK) return playStock(state, m, STOCK_RULES);
  let after = moveCards(state, m.from, m.index, m.to, { flip: m.from === RESERVE });
  const reserve = after.piles[RESERVE];
  if (isTableau(m.from) && isEmpty(after.piles[m.from]) && !isEmpty(reserve)) {
    after = moveCards(after, RESERVE, reserve.cards.length - 1, m.from, { flip: true });
  }
  return after;
}

function legalMoves(state) {
  const moves = allMoves(state, canLift, canDrop).filter((m) => m.to !== STOCK);
  const deal = stockMove(state, STOCK_RULES);
  if (deal) moves.push(deal);
  return moves;
}

// The safe rule of the other alternating-colour games, with ranks counted
// from the base: the base rank counts as 1. A card of the base rank, and the
// rank after it, are always safe.
function autoMove(state) {
  const base = baseRank(state);
  const heights = [0, 0, 0, 0];
  for (const f of FOUNDATIONS) {
    const p = state.piles[f];
    if (!isEmpty(p)) heights[suit(top(p))] = p.cards.length;
  }
  for (const p of [WASTE, RESERVE, ...TABLEAU]) {
    const src = state.piles[p];
    if (isEmpty(src)) continue;
    const card = top(src);
    if (!safeForAlternating(heights, card, ((rank(card) - base + 13) % 13) + 1)) continue;
    for (const f of FOUNDATIONS) {
      if (fitsFoundation(state, state.piles[f], card)) return { from: p, index: src.cards.length - 1, to: f };
    }
  }
  return null;
}

// A whole pile into an empty pile gives the same position back.
const isPointless = (state, { from, index, to }) =>
  isTableau(from) && index === 0 && isTableau(to) && isEmpty(state.piles[to]);

// A move that brings a reserve card into play, and turns over the next one.
const freesReserve = (state, { from, index }) =>
  from === RESERVE || (isTableau(from) && index === 0 && !isEmpty(state.piles[RESERVE]));

// How far along a position is, for hints. Cards on foundations count most,
// then cards out of the reserve, then cards out of the stock and waste.
function progress(state) {
  let value = 0;
  for (const f of FOUNDATIONS) value += 1000 * state.piles[f].cards.length;
  value -= 100 * state.piles[RESERVE].cards.length;
  value -= 5 * (state.piles[STOCK].cards.length + state.piles[WASTE].cards.length);
  return value;
}

const isProgressMove = (state, m) => isFoundation(m.to) || freesReserve(state, m);

// The solver tries moves in this order. A play after deals from the stock
// comes after the moves on the table, and fewer deals come first.
function orderScore(state, m) {
  if (m.steps) return (isFoundation(m.to) ? 50 : 25) - m.steps.length / 100;
  if (isFoundation(m.to)) return 100;
  if (freesReserve(state, m)) return 90;
  if (m.from === WASTE) return 60;
  if (isEmpty(state.piles[m.to])) return 30;
  return 5;
}

// The solver never takes a card back from a foundation. Those moves multiply
// the positions to search, and a deal that needs one is rare. It uses the
// stock only through stockPlays.
function solverMoves(state) {
  const moves = legalMoves(state).filter((m) => !isFoundation(m.from) && m.from !== STOCK && m.to !== STOCK);
  moves.push(...stockPlays(state, STOCK_RULES, canDrop, [...FOUNDATIONS, ...TABLEAU]));
  return solverOrder(game, state, moves, orderScore);
}

const score = (state) => FOUNDATIONS.reduce((n, f) => n + state.piles[f].cards.length, 0);
const isWon = (state) => score(state) === 52;

// Tableau piles are interchangeable. A foundation is known by its suit and
// height. Redeals are unlimited, so their number doesn't matter.
function key(state) {
  const p = state.piles;
  const foundations = FOUNDATIONS.filter((f) => !isEmpty(p[f]))
    .map((f) => `${suit(top(p[f]))}${p[f].cards.length}`).toSorted().join(',');
  const tableau = TABLEAU.map((t) => pileKey(p[t])).toSorted().join('/');
  const stock = p[STOCK].cards.map(faceChar).join('');
  const waste = p[WASTE].cards.map(faceChar).join('');
  return `${foundations}|${pileKey(p[RESERVE])}|${tableau}|${stock}|${waste}`;
}

const help = {
  summary: 'One deck. Move every card to the four foundations.',
  sections: [
    ['Foundations', 'Four piles at the top right. One card starts the first foundation, and its rank is the base: start each of the others with a card of that rank. Build up in suit, from the base rank round to the rank below it, with an ace after a king. The top card of a foundation can come back to the tableau, unless it is of the base rank.'],
    ['Reserve', 'Thirteen cards at the left, with only the top one face up. The top card can go to a foundation or the tableau, and the next card then turns over.'],
    ['Tableau', 'Four piles of one card. Build down in alternating colours, with a king on an ace. Move a run in sequence as a unit. When a pile empties, the top card of the reserve fills it. Once the reserve is empty, any card or run can go into an empty pile.'],
    ['Stock and waste', 'Tap or click the stock to turn three cards onto the waste, or what is left if fewer. Only the top card of the waste is in play. When the stock is empty, tap or click it to turn the waste back over, as often as you like.'],
    ['Scoring', 'Each card on a foundation scores 1, including the base card you start with. The maximum is 52.'],
    ['Strategy', 'Empty the reserve first: it holds a third of the deck, and each card out of it turns over a new one. Few deals can be won, so count the cards you get to the foundations.'],
  ],
};

const game = {
  id: 'canfield',
  name: 'Canfield',
  decks: 1,
  maxScore: 52,
  stock: STOCK,
  waste: WASTE,
  redeals: Infinity,
  stockMove: (state) => stockMove(state, STOCK_RULES),
  // An empty foundation shows the base rank, which changes from deal to deal.
  slotMark: (state, p) => (isFoundation(p) ? RANK_LABEL[baseRank(state)] : undefined),
  layout: {
    width: 7,
    rows: 2,
    piles: [
      { kind: 'stock', x: 0, y: 0, fan: 'none' },
      { kind: 'waste', x: 1, y: 0, fan: 'right', span: 2, show: 3 },
      ...FOUNDATIONS.map((_, i) => ({ kind: 'foundation', x: 3 + i, y: 0, fan: 'none' })),
      { kind: 'reserve', x: 0, y: 1, fan: 'down' },
      ...TABLEAU.map((_, i) => ({ kind: 'tableau', x: 3 + i, y: 1, fan: 'down' })),
    ],
  },
  pileName(p) {
    if (p === STOCK) return 'Stock';
    if (p === WASTE) return 'Waste';
    if (isFoundation(p)) return `Foundation ${p - 1}`;
    if (p === RESERVE) return 'Reserve';
    return `Tableau pile ${p - 6}`;
  },
  deal, canLift, canDrop, move, legalMoves, autoMove, isPointless,
  progress, isProgressMove,
  stuckText: 'No series of moves gets another card to a foundation or out of the reserve.',
  score, isWon, key, solverMoves, help,
};

export default game;
