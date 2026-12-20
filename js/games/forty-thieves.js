// Forty Thieves: two decks, ten tableau piles of four face-up cards, eight
// foundations built up in suit from ace to king. The stock deals one card at a
// time to the waste, with no redeal.
//
// The tableau builds down in suit. Cards move one at a time; as a shortcut a
// same-suit run moves as a unit when enough tableau piles are empty to have
// moved it one card at a time. A run can also go straight to a foundation.

import {
  shuffledDeck, pile, moveCards, isRun, top, isEmpty,
  suit, rank, face, faceChar,
} from '../cards.js';
import { stockMove, twoBands } from './common.js';

const STOCK = 0;
const WASTE = 1;
const STOCK_RULES = { stock: STOCK, waste: WASTE, count: 1, redeals: 0 };
const FOUNDATIONS = [2, 3, 4, 5, 6, 7, 8, 9];
const TABLEAU = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

const isFoundation = (p) => p >= 2 && p <= 9;
const isTableau = (p) => p >= 10 && p <= 19;

function deal(seed) {
  const deck = shuffledDeck(2, seed);
  const tableau = TABLEAU.map(() => []);
  for (let row = 0; row < 4; row++) {
    for (const t of tableau) t.push(deck.pop());
  }
  return {
    piles: [
      pile(deck, deck.length),
      pile(),
      ...FOUNDATIONS.map(() => pile()),
      ...tableau.map((cards) => pile(cards)),
    ],
  };
}

const emptyTableau = (state) => TABLEAU.filter((p) => isEmpty(state.piles[p])).length;

// With e empty piles to park cards in, a run of 2^e cards can move one card
// at a time. The source and destination don't count as parking space.
function maxRun(state, from, to) {
  const spaces = emptyTableau(state) - (isEmpty(state.piles[to]) ? 1 : 0);
  return 2 ** Math.max(0, spaces);
}

function canLift(state, p, index) {
  const { cards } = state.piles[p];
  if (index < 0 || index >= cards.length) return false;
  if (p === STOCK || p === WASTE) return index === cards.length - 1;
  if (isTableau(p)) return isRun(cards, index, true);
  return false;
}

function canDrop(state, from, index, to) {
  if (from === to || !canLift(state, from, index)) return false;
  if (from === STOCK) return to === WASTE;
  const moving = state.piles[from].cards.slice(index);
  const dest = state.piles[to];

  if (isFoundation(to)) {
    const lowest = moving.at(-1);
    if (isEmpty(dest)) return rank(lowest) === 1;
    return suit(lowest) === suit(top(dest)) && rank(lowest) === rank(top(dest)) + 1;
  }
  if (isTableau(to)) {
    if (moving.length > maxRun(state, from, to)) return false;
    if (isEmpty(dest)) return true;
    return suit(moving[0]) === suit(top(dest)) && rank(moving[0]) + 1 === rank(top(dest));
  }
  return false;
}

function move(state, { from, index, to }) {
  return moveCards(state, from, index, to, { reverse: isFoundation(to) });
}

// Every legal move. Used by hints, by the dead-game check, by double-click,
// and by the solver, where it is the hot loop. It builds moves directly
// rather than asking canDrop about every pair of piles, which was a third of
// the solver's time. A test checks that the two agree.
function legalMoves(state) {
  const p = state.piles;
  const moves = [];
  const stock = p[STOCK].cards.length;
  if (stock > 0) moves.push({ from: STOCK, index: stock - 1, to: WASTE });

  const sources = [];
  if (p[WASTE].cards.length > 0) sources.push([WASTE, p[WASTE].cards.length - 1]);
  for (const t of TABLEAU) {
    const c = p[t].cards;
    for (let i = c.length - 1; i >= 0; i--) {
      if (i < c.length - 1 && (suit(c[i]) !== suit(c[i + 1]) || rank(c[i]) !== rank(c[i + 1]) + 1)) break;
      sources.push([t, i]);
    }
  }

  const empties = emptyTableau(state);
  for (const [from, index] of sources) {
    const c = p[from].cards;
    const bottom = c[index];
    const lowest = c.at(-1);
    const n = c.length - index;
    for (const f of FOUNDATIONS) {
      const d = p[f].cards;
      const fits = d.length === 0
        ? rank(lowest) === 1
        : suit(lowest) === suit(d.at(-1)) && rank(lowest) === rank(d.at(-1)) + 1;
      if (fits) moves.push({ from, index, to: f });
    }
    for (const t of TABLEAU) {
      if (t === from) continue;
      const d = p[t].cards;
      const fits = d.length === 0
        ? n <= 2 ** Math.max(0, empties - 1)
        : n <= 2 ** empties && suit(bottom) === suit(d.at(-1)) && rank(bottom) + 1 === rank(d.at(-1));
      if (fits) moves.push({ from, index, to: t });
    }
  }
  return moves;
}

const foundationsOf = (state, s) =>
  FOUNDATIONS.filter((f) => !isEmpty(state.piles[f]) && suit(top(state.piles[f])) === s);

// A foundation move is safe when no other card could want to sit on the card:
// the only cards that build on a card of rank r are the two copies of r - 1
// in its suit. Once both are on foundations, the card is no use in the
// tableau. Aces and twos are always safe.
function isSafeForFoundation(state, card) {
  const r = rank(card);
  if (r <= 2) return true;
  const holders = foundationsOf(state, suit(card)).filter((f) => rank(top(state.piles[f])) >= r - 1);
  return holders.length === 2;
}

function autoMove(state) {
  for (const p of [WASTE, ...TABLEAU]) {
    const src = state.piles[p];
    if (isEmpty(src) || !isSafeForFoundation(state, top(src))) continue;
    for (const f of FOUNDATIONS) {
      if (canDrop(state, p, src.cards.length - 1, f)) return { from: p, index: src.cards.length - 1, to: f };
    }
  }
  return null;
}

// A move that changes nothing a player would care about.
function isPointless(state, { from, index, to }) {
  const src = state.piles[from].cards;
  // A whole pile into an empty pile.
  if (isTableau(from) && index === 0 && isEmpty(state.piles[to])) return true;
  // A run from one card to an identical card in another pile.
  if (isTableau(from) && isTableau(to) && index > 0 && !isEmpty(state.piles[to])) {
    const under = src[index - 1];
    if (face(under) === face(top(state.piles[to]))) return true;
  }
  return false;
}

// How far along a position is, for hints (see Session.hint). A card on a
// foundation outweighs everything else. Then come empty tableau piles, which
// give room to move, and same-suit runs, which will go up together later.
function progress(state) {
  let value = 0;
  for (const f of FOUNDATIONS) value += 1000 * state.piles[f].cards.length;
  for (const t of TABLEAU) {
    const c = state.piles[t].cards;
    if (c.length === 0) value += 20;
    for (let i = 1; i < c.length; i++) {
      if (suit(c[i]) === suit(c[i - 1]) && rank(c[i]) === rank(c[i - 1]) - 1) value += 10;
    }
  }
  return value;
}

// With the stock empty, every card is face up, so the dead-game search can
// look at all of them. The game moves forward only when a card goes up.
const isProgressMove = (state, m) => isFoundation(m.to);

// The solver tries moves in this order.
function orderScore(state, m) {
  if (isFoundation(m.to)) return 100;
  const toEmpty = isEmpty(state.piles[m.to]);
  const src = state.piles[m.from].cards;
  if (m.from === WASTE) return toEmpty ? 10 : 40;
  // A tableau run.
  if (!toEmpty) {
    let score = 30;
    if (m.index === 0) score += 25; // empties a pile
    else if (exposedCardHasUse(state, src[m.index - 1])) score += 15;
    return score;
  }
  // A run into an empty pile is worth it only if the card it uncovers can move.
  return exposedCardHasUse(state, src[m.index - 1]) ? 8 : 0;
}

function exposedCardHasUse(state, card) {
  for (const f of FOUNDATIONS) {
    const dest = state.piles[f];
    if (isEmpty(dest) ? rank(card) === 1 : suit(top(dest)) === suit(card) && rank(top(dest)) + 1 === rank(card)) {
      return true;
    }
  }
  return TABLEAU.some((t) => {
    const dest = state.piles[t];
    return !isEmpty(dest) && suit(top(dest)) === suit(card) && rank(top(dest)) === rank(card) + 1;
  });
}

function score(state) {
  let total = 0;
  for (const f of FOUNDATIONS) {
    const n = state.piles[f].cards.length;
    total += 5 * n + (n === 13 ? 60 : 0);
  }
  return total;
}

const isWon = (state) => FOUNDATIONS.every((f) => state.piles[f].cards.length === 13);

// ----- Solver support -------------------------------------------------------

// A position key that treats identical positions as one: tableau piles are
// interchangeable, two foundations of a suit are interchangeable, and the
// stock's contents follow from its size because its order never changes.
function key(state) {
  const p = state.piles;
  const foundations = [0, 1, 2, 3].map((s) =>
    foundationsOf(state, s).map((f) => p[f].cards.length).toSorted().join(','),
  );
  const tableau = TABLEAU.map((t) => p[t].cards.map(faceChar).join('')).toSorted();
  return `${p[STOCK].cards.length}|${p[WASTE].cards.map(faceChar).join('')}|${foundations.join(';')}|${tableau.join('/')}`;
}

// Legal moves, pruned and ordered for the solver: progress first, dealing
// last. Pruning only ever loses solutions, never invents one, and the solver
// is used only to prove deals winnable, so a lost solution costs a deal from
// the list and nothing more.
function solverMoves(state) {
  const scored = [];
  const firstEmptyFoundation = FOUNDATIONS.find((f) => isEmpty(state.piles[f]));
  const firstEmptyTableau = TABLEAU.find((t) => isEmpty(state.piles[t]));
  for (const m of legalMoves(state)) {
    if (isPointless(state, m)) continue;
    // Empty piles of one kind are interchangeable; try only the first.
    if (isFoundation(m.to) && isEmpty(state.piles[m.to]) && m.to !== firstEmptyFoundation) continue;
    if (isTableau(m.to) && isEmpty(state.piles[m.to]) && m.to !== firstEmptyTableau) continue;
    if (m.from === STOCK) {
      scored.push([1, m]);
      continue;
    }
    // A run to a foundation is the same as single moves the solver makes anyway.
    if (isFoundation(m.to) && m.index !== state.piles[m.from].cards.length - 1) continue;
    scored.push([orderScore(state, m) + 2, m]);
  }
  return scored.toSorted((a, b) => b[0] - a[0]).map(([, m]) => m);
}

const help = {
  summary: 'Two decks. Move every card to the eight foundations.',
  sections: [
    ['Foundations', 'Eight piles at the top right. Build each up in one suit, from ace to king.'],
    ['Tableau', 'Ten piles of four face-up cards. Build down in the same suit. Any card can go into an empty pile.'],
    ['Moving cards', 'Move one card at a time. If enough tableau piles are empty to move a same-suit run one card at a time, you can move the run in one go. A run can also go straight to a foundation.'],
    ['Stock and waste', 'Tap or click the stock to turn one card onto the waste. Only the top card of the waste can move. The stock is dealt once, with no redeal.'],
    ['Scoring', 'Each card on a foundation scores 5. Each complete foundation scores 60 more. The maximum is 1000.'],
    ['Strategy', 'Empty a tableau pile early and keep it for as long as you can. Weigh each empty pile against low cards you would bury in the waste.'],
  ],
};

export default {
  id: 'forty-thieves',
  name: 'Forty Thieves',
  maxScore: 1000,
  stock: STOCK,
  waste: WASTE,
  redeals: 0,
  stockMove: (state) => stockMove(state, STOCK_RULES),
  layout: {
    width: 11,
    rows: 2,
    piles: [
      { kind: 'stock', x: 0, y: 0, fan: 'none' },
      { kind: 'waste', x: 1, y: 0, fan: 'right', span: 2 },
      ...FOUNDATIONS.map((_, i) => ({ kind: 'foundation', x: 3 + i, y: 0, fan: 'none' })),
      ...TABLEAU.map((_, i) => ({ kind: 'tableau', x: 0.5 + i, y: 1, fan: 'down' })),
    ],
    // The eight foundations take two rows of four, to the right of the stock
    // and waste.
    narrow: {
      width: 7,
      rows: 2,
      bands: 2,
      piles: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        ...FOUNDATIONS.map((_, i) => ({ x: 3 + (i % 4), y: Math.floor(i / 4) })),
        ...twoBands(TABLEAU.length, 7),
      ],
    },
  },
  pileName(p) {
    if (p === STOCK) return 'Stock';
    if (p === WASTE) return 'Waste';
    if (isFoundation(p)) return `Foundation ${p - 1}`;
    return `Tableau pile ${p - 9}`;
  },
  deal, canLift, canDrop, move, legalMoves, autoMove, isPointless,
  progress, isProgressMove, stuckText: 'The stock is empty, and no series of moves gets another card to a foundation.',
  score, isWon, key, solverMoves, help,
};
