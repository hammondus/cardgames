// FreeCell: one deck, all face up. Four free cells each hold one card, four
// foundations build up in suit from ace to king, and eight tableau piles
// build down in alternating colours.
//
// Cards move one at a time. As a shortcut, a run moves as a unit when the
// free cells and empty piles could have moved it one card at a time: with c
// empty cells and e empty piles other than the destination, the limit is
// (c + 1) × 2^e cards. Only single cards go to the foundations and cells.

import { shuffledDeck, pile, moveCards, top, isEmpty, faceChar, suit } from '../cards.js';
import {
  alternates, isAlternatingRun, fitsFoundation, foundationRanks, safeForAlternating,
  allMoves, solverOrder,
} from './common.js';

const CELLS = [0, 1, 2, 3];
const FOUNDATIONS = [4, 5, 6, 7];
const TABLEAU = [8, 9, 10, 11, 12, 13, 14, 15];

const isCell = (p) => p <= 3;
const isFoundation = (p) => p >= 4 && p <= 7;
const isTableau = (p) => p >= 8;

function deal(seed) {
  const deck = shuffledDeck(1, seed);
  const tableau = TABLEAU.map(() => []);
  // Round the piles until the deck runs out: seven cards in the first four
  // piles, six in the last four.
  for (let i = 0; deck.length > 0; i++) tableau[i % 8].push(deck.pop());
  return {
    piles: [
      ...CELLS.map(() => pile()),
      ...FOUNDATIONS.map(() => pile()),
      ...tableau.map((cards) => pile(cards)),
    ],
  };
}

const countEmpty = (state, piles) => piles.filter((p) => isEmpty(state.piles[p])).length;

function maxRun(state, to) {
  const piles = countEmpty(state, TABLEAU) - (isEmpty(state.piles[to]) ? 1 : 0);
  return (countEmpty(state, CELLS) + 1) * 2 ** Math.max(0, piles);
}

function canLift(state, p, index) {
  const { cards } = state.piles[p];
  if (index < 0 || index >= cards.length) return false;
  if (isCell(p)) return true;
  if (isTableau(p)) return isAlternatingRun(cards, index);
  return false;
}

function canDrop(state, from, index, to) {
  if (from === to || !canLift(state, from, index)) return false;
  const moving = state.piles[from].cards.slice(index);
  const dest = state.piles[to];
  if (isCell(to)) return moving.length === 1 && isEmpty(dest);
  if (isFoundation(to)) return moving.length === 1 && fitsFoundation(dest, moving[0]);
  if (moving.length > maxRun(state, to)) return false;
  return isEmpty(dest) || alternates(moving[0], top(dest));
}

function move(state, { from, index, to }) {
  return moveCards(state, from, index, to);
}

const legalMoves = (state) => allMoves(state, canLift, canDrop);

function autoMove(state) {
  const ranks = foundationRanks(state, FOUNDATIONS);
  for (const p of [...CELLS, ...TABLEAU]) {
    const src = state.piles[p];
    if (isEmpty(src) || !safeForAlternating(ranks, top(src))) continue;
    for (const f of FOUNDATIONS) {
      if (fitsFoundation(state.piles[f], top(src))) return { from: p, index: src.cards.length - 1, to: f };
    }
  }
  return null;
}

// A move that changes nothing a player would care about.
function isPointless(state, { from, index, to }) {
  const toEmpty = isEmpty(state.piles[to]);
  if (isCell(from) && isCell(to)) return true;
  // A whole pile into an empty pile.
  return isTableau(from) && isTableau(to) && index === 0 && toEmpty;
}

// How far along a position is, for hints. Cards on foundations count most,
// then empty cells and piles, which give room to move, then ordered cards.
function progress(state) {
  let value = 0;
  for (const f of FOUNDATIONS) value += 1000 * state.piles[f].cards.length;
  value += 30 * countEmpty(state, CELLS);
  for (const t of TABLEAU) {
    const c = state.piles[t].cards;
    if (c.length === 0) value += 40;
    for (let i = 1; i < c.length; i++) if (alternates(c[i], c[i - 1])) value += 10;
  }
  return value;
}

const isProgressMove = (state, m) => isFoundation(m.to);

// The solver tries moves in this order. A run that already sits on a card it
// builds on rarely gains by moving, and trying such moves early sends the
// search shuffling runs between piles.
function orderScore(state, m) {
  if (isFoundation(m.to)) return 100;
  const toEmpty = isEmpty(state.piles[m.to]);
  if (isCell(m.from)) return toEmpty ? 20 : 60;
  const cards = state.piles[m.from].cards;
  const seated = m.index > 0 && alternates(cards[m.index], cards[m.index - 1]);
  if (seated) return 2;
  if (isCell(m.to)) return 10;
  if (toEmpty) return m.index > 0 ? 15 : 0;
  return m.index === 0 ? 55 : 40;
}

const solverMoves = (state) => solverOrder(game, state, legalMoves(state), orderScore);

const score = (state) => FOUNDATIONS.reduce((n, f) => n + state.piles[f].cards.length, 0);
const isWon = (state) => score(state) === 52;

// Cells are interchangeable, and so are tableau piles. A foundation is known
// by its suit and height.
function key(state) {
  const p = state.piles;
  const cells = CELLS.map((c) => p[c].cards.map(faceChar).join('')).toSorted().join('');
  const foundations = FOUNDATIONS.filter((f) => !isEmpty(p[f]))
    .map((f) => `${suit(top(p[f]))}${p[f].cards.length}`).toSorted().join(',');
  const tableau = TABLEAU.map((t) => p[t].cards.map(faceChar).join('')).toSorted().join('/');
  return `${cells}|${foundations}|${tableau}`;
}

const help = {
  summary: 'One deck, all face up. Move every card to the four foundations.',
  sections: [
    ['Free cells', 'Four piles at the top left. Each holds one card, which can move to the tableau or a foundation.'],
    ['Foundations', 'Four piles at the top right. Build each up in one suit, from ace to king.'],
    ['Tableau', 'Eight piles, all face up. Build down in alternating colours. Any card can go into an empty pile.'],
    ['Moving cards', 'Move one card at a time. If enough free cells and empty piles are free to move a run one card at a time, you can move the run in one go.'],
    ['Scoring', 'Each card on a foundation scores 1. The maximum is 52.'],
    ['Strategy', 'Keep the free cells empty for as long as you can. An empty pile is worth more than an empty cell: it doubles the length of run you can move.'],
  ],
};

const game = {
  id: 'freecell',
  name: 'FreeCell',
  maxScore: 52,
  stock: null,
  waste: null,
  // Half a column separates the free cells from the foundations. Without it,
  // eight full piles in a row look alike. The tableau is centred under them.
  layout: {
    width: 8.5,
    rows: 2,
    piles: [
      ...CELLS.map((_, i) => ({ kind: 'cell', x: i, y: 0, fan: 'none' })),
      ...FOUNDATIONS.map((_, i) => ({ kind: 'foundation', x: 4.5 + i, y: 0, fan: 'none' })),
      ...TABLEAU.map((_, i) => ({ kind: 'tableau', x: 0.25 + i, y: 1, fan: 'down' })),
    ],
  },
  pileName(p) {
    if (isCell(p)) return `Free cell ${p + 1}`;
    if (isFoundation(p)) return `Foundation ${p - 3}`;
    return `Tableau pile ${p - 7}`;
  },
  deal, canLift, canDrop, move, legalMoves, autoMove, isPointless,
  progress, isProgressMove, stuckText: 'No series of moves gets another card to a foundation.',
  score, isWon, key, solverMoves, help,
};

export default game;
