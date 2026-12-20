// Rules and solver helpers that several games share. Each game module still
// states its own rules in full; these are only the pieces that read the same
// in every game that uses them.

import { suit, rank, isRed, top, isEmpty, faceChar, pile, moveCards } from '../cards.js';

// `lower` can sit on `higher` in a build down in alternating colours.
export const alternates = (lower, higher) => isRed(lower) !== isRed(higher) && rank(lower) + 1 === rank(higher);

// True if cards[from..] build down in alternating colours.
export function isAlternatingRun(cards, from) {
  for (let i = from + 1; i < cards.length; i++) {
    if (!alternates(cards[i], cards[i - 1])) return false;
  }
  return true;
}

// `card` can go on a foundation that builds up in one suit from ace to king.
export const fitsFoundation = (pile, card) =>
  isEmpty(pile) ? rank(card) === 1 : suit(top(pile)) === suit(card) && rank(top(pile)) + 1 === rank(card);

// The highest rank on the foundations of each suit, 0 for none. For one-deck
// games, where each suit has one foundation.
export function foundationRanks(state, foundations) {
  const ranks = [0, 0, 0, 0];
  for (const f of foundations) {
    const p = state.piles[f];
    if (!isEmpty(p)) ranks[suit(top(p))] = rank(top(p));
  }
  return ranks;
}

// A card is safe to move up automatically, in a game that builds down in
// alternating colours, when no card could need it: only the two cards of the
// other colour one rank lower build on it, so it is safe once both of those
// are on foundations. Aces and twos are always safe. A game whose foundations
// start at another rank passes `r`, the card's place counting from the base.
export function safeForAlternating(ranks, card, r = rank(card)) {
  if (r <= 2) return true;
  const other = isRed(card) ? [0, 3] : [1, 2]; // clubs and spades, or diamonds and hearts
  return other.every((s) => ranks[s] >= r - 1);
}

// Every legal move, found through canLift and canDrop. It assumes the cards a
// player can lift are always a run at the top of a pile: once one index can't
// lift, no lower index can. That holds for every game that uses it.
export function allMoves(state, canLift, canDrop) {
  const moves = [];
  const n = state.piles.length;
  for (let from = 0; from < n; from++) {
    const cards = state.piles[from].cards;
    for (let index = cards.length - 1; index >= 0 && canLift(state, from, index); index--) {
      for (let to = 0; to < n; to++) {
        if (canDrop(state, from, index, to)) moves.push({ from, index, to });
      }
    }
  }
  return moves;
}

// Legal moves pruned and ordered for the solver: no pointless moves, one empty
// pile of each kind (empty piles of a kind are interchangeable), best first.
// Pruning only ever loses solutions, never invents one, and the solver only
// proves deals winnable, so a lost solution costs a deal from the list.
export function solverOrder(game, state, moves, orderScore) {
  const firstEmpty = new Map();
  return moves
    .filter((m) => {
      if (game.isPointless(state, m)) return false;
      if (state.piles[m.to].cards.length > 0) return true;
      const kind = game.layout.piles[m.to].kind;
      if (!firstEmpty.has(kind)) firstEmpty.set(kind, m.to);
      return firstEmpty.get(kind) === m.to;
    })
    .map((m) => [orderScore(state, m), m])
    .toSorted((a, b) => b[0] - a[0])
    .map(([, m]) => m);
}

// One pile in a position key: its face-down count and its cards.
export const pileKey = (p) => `${p.down}:${p.cards.map(faceChar).join('')}`;

// ----- Stock and waste --------------------------------------------------------

// A stock that turns `count` cards at a time onto the waste. Once it is empty,
// it can be turned back over from the waste `redeals` times: 0 for never,
// Infinity for no limit. A game that redeals keeps the number of redeals made
// so far in state.redeals.
//
// The move a tap on the stock makes: a deal, a redeal, or null. A deal of
// fewer than `count` cards turns over what is left.
export function stockMove(state, { stock, waste, count, redeals }) {
  const n = state.piles[stock].cards.length;
  if (n > 0) return { from: stock, index: Math.max(0, n - count), to: waste };
  if (!isEmpty(state.piles[waste]) && (state.redeals ?? 0) < redeals) return { from: waste, index: 0, to: stock };
  return null;
}

export function isStockMove(state, { from, index, to }, rules) {
  const m = stockMove(state, rules);
  return m !== null && m.from === from && m.index === index && m.to === to;
}

// Play a stock move. A deal turns the cards over one at a time, so the top
// card of the stock ends up lowest of those dealt. A redeal turns the waste
// over as a whole, so the first card dealt is on top again.
export function playStock(state, { from, index }, { stock, waste }) {
  if (from === stock) return moveCards(state, stock, index, waste, { reverse: true });
  const cards = state.piles[waste].cards.toReversed();
  const piles = state.piles.slice();
  piles[stock] = pile(cards, cards.length);
  piles[waste] = pile();
  return { ...state, piles, redeals: state.redeals + 1 };
}

// For the solver: each play of a waste card that stock moves can bring to the
// top, as one move. The move is the play, with `steps` holding the stock
// moves and then the play. It goes once round the stock and no further.
//
// A deal only ever matters for the card it brings to the top of the waste,
// so these moves replace the stock moves in the search. Without them, every
// deal is a level of the search, and the search runs out of budget going
// round the stock.
export function stockPlays(state, rules, canDrop, targets) {
  const plays = [];
  const startWaste = state.piles[rules.waste].cards.length;
  const steps = [];
  let redealt = false;
  for (let s = state; ;) {
    const m = stockMove(s, rules);
    if (!m) break;
    steps.push(m);
    s = playStock(s, m, rules);
    if (m.to === rules.stock) {
      redealt = true;
      continue;
    }
    const index = s.piles[rules.waste].cards.length - 1;
    if (redealt && index + 1 >= startWaste) break; // round to where it started
    for (const to of targets) {
      if (canDrop(s, rules.waste, index, to)) {
        const play = { from: rules.waste, index, to };
        plays.push({ ...play, steps: [...steps, play] });
      }
    }
  }
  return plays;
}

// A stock that deals one card face up onto each tableau pile in turn, as far
// as its cards go: Spider, Spiderette, and Scorpion. The deal is one move,
// { from: stock, index, to: the first pile }, so it saves and undoes like any
// other. The top card of the stock goes to the first pile.
export function tableauDeal(state, stock, tableau) {
  const n = state.piles[stock].cards.length;
  return n > 0 ? { from: stock, index: Math.max(0, n - tableau.length), to: tableau[0] } : null;
}

export function playTableauDeal(state, { index }, stock, tableau) {
  const src = state.piles[stock];
  const dealt = src.cards.slice(index).toReversed();
  const piles = state.piles.slice();
  piles[stock] = pile(src.cards.slice(0, index), index);
  dealt.forEach((card, i) => {
    const t = piles[tableau[i]];
    piles[tableau[i]] = pile([...t.cards, card], t.down);
  });
  return { ...state, piles };
}

// Pairs of face-up cards in one tableau pile where the upper card is one rank
// below the card it sits on, in the same suit.
export function suitPairs(p) {
  let n = 0;
  for (let i = Math.max(1, p.down + 1); i < p.cards.length; i++) {
    if (suit(p.cards[i]) === suit(p.cards[i - 1]) && rank(p.cards[i]) + 1 === rank(p.cards[i - 1])) n++;
  }
  return n;
}

// Positions for a layout's `narrow` form, which splits a row of tableau piles
// into two bands, one above the other: the first half, rounded up, in the top
// band. Each band is centred in `width` columns. A phone held upright is too
// narrow for 10 or more piles side by side at a size a finger can pick.
export function twoBands(count, width) {
  const first = Math.ceil(count / 2);
  return Array.from({ length: count }, (_, i) => {
    const band = i < first ? 0 : 1;
    const inBand = band === 0 ? first : count - first;
    return { x: (width - inBand) / 2 + (band === 0 ? i : i - first), band };
  });
}
