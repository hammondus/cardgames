// Baker's Dozen: one deck, thirteen tableau piles of four face-up cards, and
// four foundations that build up in suit from ace to king. Kings start at the
// bottom of their piles.
//
// Only the top card of a pile moves. It goes on a card one rank higher,
// whatever the suit. An empty pile stays empty. The top card of a foundation
// can come back to the tableau.

import { shuffledDeck, pile, moveCards, top, isEmpty, faceChar, suit, rank } from '../cards.js';
import { fitsFoundation, foundationRanks, allMoves, solverOrder, twoBands } from './common.js';

const FOUNDATIONS = [0, 1, 2, 3];
const TABLEAU = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

const isFoundation = (p) => p <= 3;
const isTableau = (p) => p >= 4;
const isKing = (card) => rank(card) === 13;

function deal(seed) {
  const deck = shuffledDeck(1, seed);
  const tableau = TABLEAU.map(() => []);
  for (let row = 0; row < 4; row++) {
    for (const t of tableau) t.push(deck.pop());
  }
  // Kings go to the bottom of their piles, the rest keep their order.
  const sorted = tableau.map((cards) => [...cards.filter(isKing), ...cards.filter((c) => !isKing(c))]);
  return { piles: [...FOUNDATIONS.map(() => pile()), ...sorted.map((cards) => pile(cards))] };
}

function canLift(state, p, index) {
  return index >= 0 && index === state.piles[p].cards.length - 1;
}

function canDrop(state, from, index, to) {
  if (from === to || !canLift(state, from, index)) return false;
  const card = state.piles[from].cards[index];
  const dest = state.piles[to];
  if (isFoundation(to)) return isTableau(from) && fitsFoundation(dest, card);
  return !isEmpty(dest) && rank(top(dest)) === rank(card) + 1;
}

function move(state, { from, index, to }) {
  return moveCards(state, from, index, to);
}

const legalMoves = (state) => allMoves(state, canLift, canDrop);

// Any card one rank lower builds on a card, so a card is safe to move up once
// all four cards of the rank below are on foundations. Aces and twos are
// always safe.
function autoMove(state) {
  const lowest = Math.min(...foundationRanks(state, FOUNDATIONS));
  for (const t of TABLEAU) {
    const src = state.piles[t];
    if (isEmpty(src)) continue;
    const card = top(src);
    if (rank(card) > 2 && lowest < rank(card) - 1) continue;
    for (const f of FOUNDATIONS) {
      if (fitsFoundation(state.piles[f], card)) return { from: t, index: src.cards.length - 1, to: f };
    }
  }
  return null;
}

// No move is pointless. Moving a card between two cards of the same rank
// looks it, but it uncovers a card of another suit, which can matter for a
// foundation.
const isPointless = () => false;

// How far along a position is, for hints. Cards on foundations count most,
// then cards in order, each one rank below the card it sits on.
function progress(state) {
  let value = 0;
  for (const f of FOUNDATIONS) value += 1000 * state.piles[f].cards.length;
  for (const t of TABLEAU) {
    const c = state.piles[t].cards;
    for (let i = 1; i < c.length; i++) if (rank(c[i]) + 1 === rank(c[i - 1])) value += 10;
  }
  return value;
}

const isProgressMove = (state, m) => isFoundation(m.to);

function orderScore(state, m) {
  if (isFoundation(m.to)) return 100;
  return m.index === 0 ? 20 : 40; // emptying a pile loses it for good
}

// The solver never takes a card back from a foundation. Those moves multiply
// the positions to search, and a deal that needs one is rare.
const solverMoves = (state) =>
  solverOrder(game, state, legalMoves(state).filter((m) => !isFoundation(m.from)), orderScore);

const score = (state) => FOUNDATIONS.reduce((n, f) => n + state.piles[f].cards.length, 0);
const isWon = (state) => score(state) === 52;

// Tableau piles are interchangeable. A foundation is known by its suit and
// height.
function key(state) {
  const p = state.piles;
  const foundations = FOUNDATIONS.filter((f) => !isEmpty(p[f]))
    .map((f) => `${suit(top(p[f]))}${p[f].cards.length}`).toSorted().join(',');
  const tableau = TABLEAU.map((t) => p[t].cards.map(faceChar).join('')).toSorted().join('/');
  return `${foundations}|${tableau}`;
}

const help = {
  summary: 'One deck, all face up. Move every card to the four foundations.',
  sections: [
    ['Foundations', 'Four piles at the top. Build each up in one suit, from ace to king. The top card of a foundation can come back to the tableau.'],
    ['Tableau', 'Thirteen piles of four face-up cards. Kings start at the bottom of their piles.'],
    ['Moving cards', 'Only the top card of a pile moves. It goes on a card one rank higher, whatever the suit. An empty pile stays empty.'],
    ['Scoring', 'Each card on a foundation scores 1. The maximum is 52.'],
    ['Strategy', 'Don\'t bury low cards under higher ones. Try not to empty a pile: an empty pile can\'t be used again.'],
  ],
};

const game = {
  id: 'bakers-dozen',
  name: "Baker's Dozen",
  maxScore: 52,
  stock: null,
  waste: null,
  layout: {
    width: 13,
    rows: 2,
    piles: [
      ...FOUNDATIONS.map((_, i) => ({ kind: 'foundation', x: 4.5 + i, y: 0, fan: 'none' })),
      ...TABLEAU.map((_, i) => ({ kind: 'tableau', x: i, y: 1, fan: 'down' })),
    ],
    narrow: {
      width: 7,
      rows: 1,
      bands: 2,
      piles: [...FOUNDATIONS.map((_, i) => ({ x: 1.5 + i, y: 0 })), ...twoBands(TABLEAU.length, 7)],
    },
  },
  pileName(p) {
    if (isFoundation(p)) return `Foundation ${p + 1}`;
    return `Tableau pile ${p - 3}`;
  },
  deal, canLift, canDrop, move, legalMoves, autoMove, isPointless,
  progress, isProgressMove, stuckText: 'No series of moves gets another card to a foundation.',
  score, isWon, key, solverMoves, help,
};

export default game;
