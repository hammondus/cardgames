// Yukon: one deck, seven tableau piles and four foundations, with no stock.
// The first pile is one face-up card. Pile n has n - 1 face-down cards under
// five face-up cards.
//
// The tableau builds down in alternating colours, but any group of face-up
// cards can move, in sequence or not: what counts is that the group's bottom
// card fits the card it goes on. Only a king, or a group with a king at the
// bottom, goes into an empty pile. A face-down card turns over when it is
// uncovered. Foundations build up in suit from ace to king, one card at a
// time.

import { shuffledDeck, pile, moveCards, top, isEmpty, suit, rank } from '../cards.js';
import {
  alternates, fitsFoundation, foundationRanks, safeForAlternating, allMoves, solverOrder, pileKey,
} from './common.js';

const FOUNDATIONS = [0, 1, 2, 3];
const TABLEAU = [4, 5, 6, 7, 8, 9, 10];

const isFoundation = (p) => p <= 3;
const isTableau = (p) => p >= 4;

function deal(seed) {
  const deck = shuffledDeck(1, seed);
  const piles = TABLEAU.map((_, i) => {
    const size = i === 0 ? 1 : i + 5;
    return pile(deck.splice(-size), i);
  });
  return { piles: [...FOUNDATIONS.map(() => pile()), ...piles] };
}

function canLift(state, p, index) {
  if (!isTableau(p)) return false;
  const { cards, down } = state.piles[p];
  return index >= down && index < cards.length;
}

function canDrop(state, from, index, to) {
  if (from === to || !canLift(state, from, index)) return false;
  const moving = state.piles[from].cards.slice(index);
  const dest = state.piles[to];
  if (isFoundation(to)) return moving.length === 1 && fitsFoundation(dest, moving[0]);
  if (isEmpty(dest)) return rank(moving[0]) === 13;
  return alternates(moving[0], top(dest));
}

function move(state, { from, index, to }) {
  return moveCards(state, from, index, to, { flip: true });
}

const legalMoves = (state) => allMoves(state, canLift, canDrop);

function autoMove(state) {
  const ranks = foundationRanks(state, FOUNDATIONS);
  for (const t of TABLEAU) {
    const src = state.piles[t];
    if (isEmpty(src) || !safeForAlternating(ranks, top(src))) continue;
    for (const f of FOUNDATIONS) {
      if (fitsFoundation(state.piles[f], top(src))) return { from: t, index: src.cards.length - 1, to: f };
    }
  }
  return null;
}

// A whole pile with a king at the bottom into an empty pile changes nothing.
const isPointless = (state, { from, index, to }) =>
  isTableau(from) && index === 0 && isEmpty(state.piles[to]);

const uncovers = (state, { from, index }) => {
  const { down } = state.piles[from];
  return down > 0 && index === down;
};

// How far along a position is, for hints. Cards on foundations count most,
// then face-down cards turned over, then ordered cards.
function progress(state) {
  let value = 0;
  for (const f of FOUNDATIONS) value += 1000 * state.piles[f].cards.length;
  for (const t of TABLEAU) {
    const { cards, down } = state.piles[t];
    value -= 100 * down;
    for (let i = down + 1; i < cards.length; i++) if (alternates(cards[i], cards[i - 1])) value += 10;
  }
  return value;
}

// Turning a card over is progress too. It also keeps the dead-game search
// from looking at a face-down card: the search stops at a progress move.
const isProgressMove = (state, m) => isFoundation(m.to) || uncovers(state, m);

function orderScore(state, m) {
  if (isFoundation(m.to)) return 100;
  if (uncovers(state, m)) return 80;
  const { cards, down } = state.piles[m.from];
  // A group that already sits on the card it builds on gains little by moving.
  if (m.index > down && alternates(cards[m.index], cards[m.index - 1])) return 5;
  return isEmpty(state.piles[m.to]) ? 20 : 30;
}

const solverMoves = (state) => solverOrder(game, state, legalMoves(state), orderScore);

const score = (state) => FOUNDATIONS.reduce((n, f) => n + state.piles[f].cards.length, 0);
const isWon = (state) => score(state) === 52;

// Tableau piles are interchangeable. A foundation is known by its suit and
// height.
function key(state) {
  const p = state.piles;
  const foundations = FOUNDATIONS.filter((f) => !isEmpty(p[f]))
    .map((f) => `${suit(top(p[f]))}${p[f].cards.length}`).toSorted().join(',');
  const tableau = TABLEAU.map((t) => pileKey(p[t])).toSorted().join('/');
  return `${foundations}|${tableau}`;
}

const help = {
  summary: 'One deck, no stock. Move every card to the four foundations.',
  sections: [
    ['Foundations', 'Four piles at the top. Build each up in one suit, from ace to king.'],
    ['Tableau', 'Seven piles. The first is one face-up card. Each of the others has face-down cards under five face-up cards. When you uncover a face-down card, it turns over.'],
    ['Moving cards', 'Build down in alternating colours. Any group of face-up cards can move, in order or not, as long as its bottom card fits the card it goes on. Only a king, or a group with a king at the bottom, can go into an empty pile.'],
    ['Scoring', 'Each card on a foundation scores 1. The maximum is 52.'],
    ['Strategy', 'Turn over face-down cards as early as you can. A group can move out of order, so look for the card you need anywhere in a pile, not only at the top.'],
  ],
};

const game = {
  id: 'yukon',
  name: 'Yukon',
  decks: 1,
  maxScore: 52,
  stock: null,
  waste: null,
  layout: {
    width: 7,
    rows: 2,
    piles: [
      ...FOUNDATIONS.map((_, i) => ({ kind: 'foundation', x: 3 + i, y: 0, fan: 'none' })),
      ...TABLEAU.map((_, i) => ({ kind: 'tableau', x: i, y: 1, fan: 'down' })),
    ],
  },
  pileName(p) {
    if (isFoundation(p)) return `Foundation ${p + 1}`;
    return `Tableau pile ${p - 3}`;
  },
  deal, canLift, canDrop, move, legalMoves, autoMove, isPointless,
  progress, isProgressMove, stuckText: 'No series of moves gets a card to a foundation or turns a card over.',
  score, isWon, key, solverMoves, help,
};

export default game;
