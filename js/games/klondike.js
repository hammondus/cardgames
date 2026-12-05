// Klondike: one deck, seven tableau piles, four foundations, and a stock.
// Pile n holds n cards, the top one face up. The other 24 cards form the
// stock.
//
// The tableau builds down in alternating colours. A run in sequence moves as
// a unit, and only a king, or a run with a king at the bottom, goes into an
// empty pile. A face-down card turns over when it is uncovered. Foundations
// build up in suit from ace to king, one card at a time, and their top cards
// can come back to the tableau.
//
// The stock turns one or three cards at a time onto the waste, whose top card
// is in play. Once the stock is empty, the waste turns back over to make a new
// stock, as many times as the version allows.
//
// AisleRiot offers four versions as options. Here each is its own game, with
// its own statistics and list of winnable deals: a win at one is a different
// feat from a win at another.

import { shuffledDeck, pile, moveCards, top, isEmpty, faceChar, suit, rank } from '../cards.js';
import {
  alternates, isAlternatingRun, fitsFoundation, foundationRanks, safeForAlternating,
  allMoves, solverOrder, pileKey, stockMove, isStockMove, playStock, stockPlays,
} from './common.js';

const STOCK = 0;
const WASTE = 1;
const FOUNDATIONS = [2, 3, 4, 5];
const TABLEAU = [6, 7, 8, 9, 10, 11, 12];

const isFoundation = (p) => p >= 2 && p <= 5;
const isTableau = (p) => p >= 6;

function deal(seed) {
  const deck = shuffledDeck(1, seed);
  const tableau = TABLEAU.map((_, i) => pile(deck.splice(-(i + 1)), i));
  return {
    piles: [pile(deck, deck.length), pile(), ...FOUNDATIONS.map(() => pile()), ...tableau],
    redeals: 0,
  };
}

function canLift(state, p, index) {
  const { cards, down } = state.piles[p];
  if (index < 0 || index >= cards.length) return false;
  if (p === WASTE || isFoundation(p)) return index === cards.length - 1;
  if (isTableau(p)) return index >= down && isAlternatingRun(cards, index);
  return false;
}

function makeGame({ id, name, count, redeals, stockHelp }) {
  const rules = { stock: STOCK, waste: WASTE, count, redeals };

  function canDrop(state, from, index, to) {
    if (from === to) return false;
    if (from === STOCK || to === STOCK) return isStockMove(state, { from, index, to }, rules);
    if (!canLift(state, from, index)) return false;
    const moving = state.piles[from].cards.slice(index);
    const dest = state.piles[to];
    if (isFoundation(to)) return !isFoundation(from) && moving.length === 1 && fitsFoundation(dest, moving[0]);
    if (!isTableau(to)) return false;
    if (isEmpty(dest)) return rank(moving[0]) === 13;
    return alternates(moving[0], top(dest));
  }

  function move(state, m) {
    if (m.from === STOCK || m.to === STOCK) return playStock(state, m, rules);
    return moveCards(state, m.from, m.index, m.to, { flip: isTableau(m.from) });
  }

  // The stock move is listed on its own: it is the only move of several
  // cards from the stock, and the only move onto it.
  function legalMoves(state) {
    const moves = allMoves(state, canLift, canDrop).filter((m) => m.to !== STOCK);
    const deal = stockMove(state, rules);
    if (deal) moves.push(deal);
    return moves;
  }

  // The solver never takes a card back from a foundation. Those moves
  // multiply the positions to search, and a deal that needs one is rare. It
  // uses the stock only through stockPlays.
  function solverMoves(state) {
    const moves = legalMoves(state).filter((m) =>
      !isFoundation(m.from) && m.from !== STOCK && m.to !== STOCK && worthTrying(state, m));
    moves.push(...stockPlays(state, rules, canDrop, [...FOUNDATIONS, ...TABLEAU]));
    return solverOrder(game, state, moves, orderScore);
  }

  // The number of redeals made matters only when redeals are limited.
  function key(state) {
    const p = state.piles;
    const foundations = FOUNDATIONS.filter((f) => !isEmpty(p[f]))
      .map((f) => `${suit(top(p[f]))}${p[f].cards.length}`).toSorted().join(',');
    const tableau = TABLEAU.map((t) => pileKey(p[t])).toSorted().join('/');
    const stock = p[STOCK].cards.map(faceChar).join('');
    const waste = p[WASTE].cards.map(faceChar).join('');
    const passes = redeals === Infinity ? '' : state.redeals;
    return `${foundations}|${tableau}|${stock}|${waste}|${passes}`;
  }

  const help = {
    summary: 'One deck. Move every card to the four foundations.',
    sections: [
      ['Foundations', 'Four piles at the top right. Build each up in one suit, from ace to king. The top card of a foundation can come back to the tableau.'],
      ['Tableau', 'Seven piles. Pile 1 has one card, pile 7 has seven, and only the top card of each starts face up. Build down in alternating colours. Move a run in sequence as a unit. Only a king, or a run with a king at the bottom, goes into an empty pile. A face-down card turns over when you uncover it.'],
      ['Stock and waste', stockHelp],
      ['Scoring', 'Each card on a foundation scores 1. The maximum is 52.'],
      ['Strategy', 'Turning over face-down cards matters most, so work on the piles with the most of them. Don\'t empty a pile unless a king is ready to go into it.'],
    ],
  };

  const game = {
    id,
    name,
    decks: 1,
    maxScore: 52,
    stock: STOCK,
    waste: WASTE,
    redeals,
    stockMove: (state) => stockMove(state, rules),
    layout: {
      width: 7,
      rows: 2,
      piles: [
        { kind: 'stock', x: 0, y: 0, fan: 'none' },
        count === 1
          ? { kind: 'waste', x: 1, y: 0, fan: 'none' }
          : { kind: 'waste', x: 1, y: 0, fan: 'right', span: 2, show: count },
        ...FOUNDATIONS.map((_, i) => ({ kind: 'foundation', x: 3 + i, y: 0, fan: 'none' })),
        ...TABLEAU.map((_, i) => ({ kind: 'tableau', x: i, y: 1, fan: 'down' })),
      ],
    },
    pileName,
    deal, canLift, canDrop, move, legalMoves, autoMove, isPointless,
    progress, isProgressMove,
    stuckText: 'No series of moves turns over a card or gets another card to a foundation.',
    score, isWon, key, solverMoves, help,
  };
  return game;
}

function pileName(p) {
  if (p === STOCK) return 'Stock';
  if (p === WASTE) return 'Waste';
  if (isFoundation(p)) return `Foundation ${p - 1}`;
  return `Tableau pile ${p - 5}`;
}

function autoMove(state) {
  const ranks = foundationRanks(state, FOUNDATIONS);
  for (const p of [WASTE, ...TABLEAU]) {
    const src = state.piles[p];
    if (isEmpty(src) || !safeForAlternating(ranks, top(src))) continue;
    for (const f of FOUNDATIONS) {
      if (fitsFoundation(state.piles[f], top(src))) return { from: p, index: src.cards.length - 1, to: f };
    }
  }
  return null;
}

// A whole pile into an empty pile gives the same position back.
const isPointless = (state, { from, index, to }) =>
  isTableau(from) && index === 0 && isTableau(to) && isEmpty(state.piles[to]);

const uncovers = (state, { from, index }) => isTableau(from) && index > 0 && index === state.piles[from].down;

// For the solver: a move between tableau piles that can lead somewhere. It
// turns a card over, empties a pile for a king, or leaves a card that can go
// to a foundation or take the waste's top card. Other such moves only shuttle
// a run between two cards of the same rank.
// A king that could go into an empty pile: one in the stock or waste, or one
// in the tableau with a card under it.
function kingWaiting(state) {
  const p = state.piles;
  if ([...p[STOCK].cards, ...p[WASTE].cards].some((card) => rank(card) === 13)) return true;
  return TABLEAU.some((t) => p[t].cards.some((card, i) => i > 0 && i >= p[t].down && rank(card) === 13));
}

function worthTrying(state, m) {
  if (!isTableau(m.from) || !isTableau(m.to)) return true;
  const { cards, down } = state.piles[m.from];
  if (m.index > 0 && m.index === down) return true;
  if (m.index === 0) return kingWaiting(state);
  const left = cards[m.index - 1];
  const waste = state.piles[WASTE];
  return FOUNDATIONS.some((f) => fitsFoundation(state.piles[f], left)) ||
    (!isEmpty(waste) && alternates(top(waste), left));
}

// How far along a position is, for hints. Cards on foundations count most,
// then face-down cards turned over, then cards out of the stock and waste.
function progress(state) {
  let value = 0;
  for (const f of FOUNDATIONS) value += 1000 * state.piles[f].cards.length;
  for (const t of TABLEAU) value -= 100 * state.piles[t].down;
  value -= 5 * (state.piles[STOCK].cards.length + state.piles[WASTE].cards.length);
  return value;
}

const isProgressMove = (state, m) => isFoundation(m.to) || uncovers(state, m);

// The solver tries moves in this order. A play after deals from the stock
// comes after the moves on the table, and fewer deals come first.
function orderScore(state, m) {
  if (m.steps) return (isFoundation(m.to) ? 50 : 25) - m.steps.length / 100;
  if (isFoundation(m.to)) return 100;
  if (uncovers(state, m)) return 80;
  if (m.from === WASTE) return 60;
  if (isEmpty(state.piles[m.to])) return 30;
  return 5; // part of a run, to free a card under it
}

const score = (state) => FOUNDATIONS.reduce((n, f) => n + state.piles[f].cards.length, 0);
const isWon = (state) => score(state) === 52;

export const klondike = makeGame({
  id: 'klondike',
  name: 'Klondike',
  count: 1,
  redeals: 2,
  stockHelp: 'Tap or click the stock to turn one card onto the waste. The top card of the waste is in play. When the stock is empty, tap or click it to turn the waste back over. You can do this twice, so you go through the stock three times.',
});

export const klondikeDealThree = makeGame({
  id: 'klondike-deal-three',
  name: 'Klondike (deal three)',
  count: 3,
  redeals: Infinity,
  stockHelp: 'Tap or click the stock to turn three cards onto the waste, or what is left if fewer. Only the top card of the waste is in play. When the stock is empty, tap or click it to turn the waste back over, as often as you like.',
});

export const klondikeNoRedeal = makeGame({
  id: 'klondike-no-redeal',
  name: 'Klondike (no redeal)',
  count: 1,
  redeals: 0,
  stockHelp: 'Tap or click the stock to turn one card onto the waste. The top card of the waste is in play. You go through the stock once, with no redeal.',
});

export const klondikeUnlimited = makeGame({
  id: 'klondike-unlimited',
  name: 'Klondike (unlimited redeals)',
  count: 1,
  redeals: Infinity,
  stockHelp: 'Tap or click the stock to turn one card onto the waste. The top card of the waste is in play. When the stock is empty, tap or click it to turn the waste back over, as often as you like.',
});
