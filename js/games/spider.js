// Spider and Spiderette.
//
// Spider: 104 cards, ten tableau piles, eight foundations, and a stock. Piles
// 1, 4, 7, and 10 get five face-down cards and one face up; the others get
// four and one. The other 50 cards form the stock. Spiderette: one deck,
// seven piles dealt like Klondike's, four foundations, and a stock of 24.
//
// The tableau builds down in any suit, but only a run in one suit moves as a
// unit. Any card or run goes into an empty pile. A face-down card turns over
// when it is uncovered. A complete run from king to ace in one suit goes to a
// foundation, and is out of play.
//
// A tap on the stock deals one card face up onto each tableau pile, or onto
// the first piles if fewer cards are left. It deals only when no pile is
// empty.
//
// AisleRiot offers Spider with four, two, or one suit as options. Here each is
// its own game, like the versions of Klondike. Every Spider deck has 104
// cards: two decks, or the hearts and spades of four, or the spades of eight.

import { shuffled, pile, moveCards, top, isEmpty, isRun, rank, suit, CLUBS, DIAMONDS, HEARTS, SPADES } from '../cards.js';
import { allMoves, solverOrder, pileKey, tableauDeal, playTableauDeal, suitPairs, twoBands } from './common.js';

const STOCK = 0;

// The ids of the given suits from `decks` decks.
const cardsOf = (decks, suits) =>
  Array.from({ length: decks }, (_, d) => suits.flatMap((s) => Array.from({ length: 13 }, (_, r) => d * 52 + s * 13 + r))).flat();

function makeGame({ id, name, ids, sizes, foundations: nFoundations, summary, cardsHelp, search, winnableList }) {
  const FOUNDATIONS = Array.from({ length: nFoundations }, (_, i) => 1 + i);
  const TABLEAU = sizes.map((_, i) => 1 + nFoundations + i);
  const isFoundation = (p) => p >= 1 && p <= nFoundations;
  const isTableau = (p) => p > nFoundations;
  const maxScore = 12 * nFoundations;

  function deal(seed) {
    const deck = shuffled(ids, seed);
    const tableau = sizes.map((size) => pile(deck.splice(-size), size - 1));
    return { piles: [pile(deck, deck.length), ...FOUNDATIONS.map(() => pile()), ...tableau] };
  }

  const anyEmpty = (state) => TABLEAU.some((t) => isEmpty(state.piles[t]));

  function stockMove(state) {
    return anyEmpty(state) ? null : tableauDeal(state, STOCK, TABLEAU);
  }

  // Why a tap on the stock can't deal, or null.
  function stockRefusal(state) {
    if (isEmpty(state.piles[STOCK]) || !anyEmpty(state)) return null;
    const onTable = TABLEAU.reduce((n, t) => n + state.piles[t].cards.length, 0);
    if (onTable < TABLEAU.length) return 'There are fewer cards on the table than piles, so the stock can\'t deal. Undo to get more cards out.';
    return 'Fill every empty pile before you deal.';
  }

  function canLift(state, p, index) {
    if (!isTableau(p)) return false;
    const { cards, down } = state.piles[p];
    return index >= down && index < cards.length && isRun(cards, index, true);
  }

  function canDrop(state, from, index, to) {
    if (from === to) return false;
    if (from === STOCK) {
      const m = stockMove(state);
      return m !== null && m.index === index && m.to === to;
    }
    if (!canLift(state, from, index)) return false;
    const moving = state.piles[from].cards.slice(index);
    const dest = state.piles[to];
    // A same-suit run of 13 cards is king to ace.
    if (isFoundation(to)) return isEmpty(dest) && moving.length === 13;
    if (!isTableau(to)) return false;
    return isEmpty(dest) || rank(top(dest)) === rank(moving[0]) + 1;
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

  // A complete suit goes out as soon as it forms. Nothing can build on an
  // ace, and a king sits on nothing, so the run can't help where it is.
  function autoMove(state) {
    for (const t of TABLEAU) {
      const n = state.piles[t].cards.length;
      if (n < 13 || !canLift(state, t, n - 13)) continue;
      const f = FOUNDATIONS.find((f) => isEmpty(state.piles[f]));
      return { from: t, index: n - 13, to: f };
    }
    return null;
  }

  // A whole pile into an empty pile gives the same position back.
  const isPointless = (state, { from, index, to }) =>
    isTableau(from) && index === 0 && isTableau(to) && isEmpty(state.piles[to]);

  const uncovers = (state, { from, index }) => isTableau(from) && index > 0 && index === state.piles[from].down;

  // How far along a position is, for hints. Complete suits count most, then
  // face-down cards turned over, then cards built in suit, then empty piles.
  function progress(state) {
    let value = 0;
    for (const f of FOUNDATIONS) value += 100 * state.piles[f].cards.length;
    for (const t of TABLEAU) {
      const p = state.piles[t];
      value -= 60 * p.down;
      value += 15 * suitPairs(p);
      if (isEmpty(p)) value += 30;
    }
    return value;
  }

  const isProgressMove = (state, m) => isFoundation(m.to) || uncovers(state, m);

  // Whether the run sits on the card above it in suit, which a move would
  // break up.
  function seatedInSuit(state, { from, index }) {
    const cards = state.piles[from].cards;
    return index > state.piles[from].down &&
      suit(cards[index - 1]) === suit(cards[index]) && rank(cards[index - 1]) === rank(cards[index]) + 1;
  }

  function orderScore(state, m) {
    if (isFoundation(m.to)) return 100;
    if (uncovers(state, m)) return 80;
    if (m.from === STOCK) return 1;
    if (seatedInSuit(state, m)) return 2;
    const dest = state.piles[m.to];
    if (isEmpty(dest)) return 10;
    if (suit(top(dest)) === suit(state.piles[m.from].cards[m.index])) return 60;
    return 30;
  }

  // For the solver: a move between tableau piles that can lead somewhere. A
  // run that sits in suit on the card under it is worth moving only to a
  // foundation, and a run that sits on the next rank up in another suit only
  // onto a card of its own suit. Other such moves trade one seat for an
  // equal one.
  function worthTrying(state, m) {
    if (!isTableau(m.from) || !isTableau(m.to)) return true;
    const { cards, down } = state.piles[m.from];
    if (m.index <= down) return true;
    const under = cards[m.index - 1];
    const card = cards[m.index];
    if (rank(under) !== rank(card) + 1) return true;
    if (suit(under) === suit(card)) return false;
    const dest = state.piles[m.to];
    return !isEmpty(dest) && suit(top(dest)) === suit(card);
  }

  const solverMoves = (state) =>
    solverOrder(game, state, legalMoves(state).filter((m) => worthTrying(state, m)), orderScore);

  // Each pair in suit scores 1, so a complete suit scores 12, in the tableau
  // or on a foundation.
  function score(state) {
    let n = 0;
    for (const f of FOUNDATIONS) n += 12 * (state.piles[f].cards.length / 13);
    for (const t of TABLEAU) n += suitPairs(state.piles[t]);
    return n;
  }

  // Every suit complete. AisleRiot also counts a win when every suit is
  // complete with some still in the tableau, so the score decides.
  const isWon = (state) => score(state) === maxScore;

  // Tableau piles are interchangeable, and so are foundations. The stock's
  // order is fixed, so its size says what is in it.
  function key(state) {
    const p = state.piles;
    const out = FOUNDATIONS.filter((f) => !isEmpty(p[f])).length;
    const tableau = TABLEAU.map((t) => pileKey(p[t])).toSorted().join('/');
    return `${out}|${p[STOCK].cards.length}|${tableau}`;
  }

  const help = {
    summary,
    sections: [
      ['Cards', cardsHelp],
      ['Tableau', 'Build down in any suit. Only a run in one suit moves as a unit. Any card or run goes into an empty pile. A face-down card turns over when you uncover it.'],
      ['Foundations', `${nFoundations === 8 ? 'Eight' : 'Four'} piles at the top. Each takes a complete run from king to ace in one suit, which then leaves play. A complete run goes there by itself if automatic moves are on; otherwise double-click it.`],
      ['Stock', 'Tap or click the stock to deal one card face up onto each tableau pile, or onto the first piles if fewer cards are left. The stock deals only when no pile is empty.'],
      ['Scoring', `Each card on the card one rank above it in the same suit scores 1, so a complete suit scores 12. The maximum is ${maxScore}.`],
      ['Strategy', 'Build in suit whenever you can: a run in mixed suits can\'t move as a unit. Turn over face-down cards before you deal, and fill empty piles with cards that unblock others.'],
    ],
  };

  const game = {
    id,
    name,
    maxScore,
    stock: STOCK,
    waste: null,
    redeals: 0,
    stockMove,
    stockRefusal,
    solverSearch: search,
    winnableList,
    // A foundation takes a whole suit, not an ace, so it shows no mark.
    slotMark: (state, p) => (isFoundation(p) ? '' : undefined),
    layout: {
      width: TABLEAU.length,
      rows: 2,
      piles: [
        { kind: 'stock', x: 0, y: 0, fan: 'none' },
        ...FOUNDATIONS.map((_, i) => ({ kind: 'foundation', x: TABLEAU.length - nFoundations + i, y: 0, fan: 'none' })),
        ...TABLEAU.map((_, i) => ({ kind: 'tableau', x: i, y: 1, fan: 'down' })),
      ],
      // Spider's 10 piles need two bands on a narrow screen; Spiderette's 7
      // fit in one row. The foundations overlap to fit beside the stock: each
      // holds a finished suit, so only its top card's corner needs to show.
      narrow: TABLEAU.length < 10 ? undefined : {
        width: 7,
        rows: 1,
        bands: 2,
        piles: [
          { x: 0, y: 0 },
          ...FOUNDATIONS.map((_, i) => ({ x: 1.5 + (i * 4.5) / (nFoundations - 1), y: 0 })),
          ...twoBands(TABLEAU.length, 7),
        ],
      },
    },
    pileName(p) {
      if (p === STOCK) return 'Stock';
      if (isFoundation(p)) return `Foundation ${p}`;
      return `Tableau pile ${p - nFoundations}`;
    },
    deal, canLift, canDrop, move, legalMoves, autoMove, isPointless,
    progress, isProgressMove,
    stuckText: 'No series of moves turns over a card or completes a suit.',
    score, isWon, key, solverMoves, help,
  };
  return game;
}

const SPIDER_SIZES = [6, 5, 5, 6, 5, 5, 6, 5, 5, 6];
const SPIDER_SUMMARY = '104 cards. Build eight runs from king to ace, each in one suit.';

export const spider = makeGame({
  id: 'spider',
  name: 'Spider',
  ids: cardsOf(2, [CLUBS, DIAMONDS, HEARTS, SPADES]),
  sizes: SPIDER_SIZES,
  foundations: 8,
  summary: SPIDER_SUMMARY,
  // The solver proved none of the first 100 deals winnable, depth first or
  // best first, so there is no list of winnable deals.
  search: 'best',
  winnableList: false,
  cardsHelp: 'Two decks: each card appears twice. Ten tableau piles, 54 cards in all, with only the top card of each face up. The other 50 cards form the stock.',
});

export const spiderTwoSuits = makeGame({
  id: 'spider-two-suits',
  name: 'Spider (two suits)',
  ids: cardsOf(4, [HEARTS, SPADES]),
  sizes: SPIDER_SIZES,
  foundations: 8,
  summary: SPIDER_SUMMARY,
  search: 'best',
  cardsHelp: 'The hearts and spades of four decks: each card appears four times. Ten tableau piles, 54 cards in all, with only the top card of each face up. The other 50 cards form the stock.',
});

export const spiderOneSuit = makeGame({
  id: 'spider-one-suit',
  name: 'Spider (one suit)',
  ids: cardsOf(8, [SPADES]),
  sizes: SPIDER_SIZES,
  foundations: 8,
  summary: SPIDER_SUMMARY,
  search: 'depth',
  cardsHelp: 'The spades of eight decks: each card appears eight times. Ten tableau piles, 54 cards in all, with only the top card of each face up. The other 50 cards form the stock.',
});

export const spiderette = makeGame({
  id: 'spiderette',
  name: 'Spiderette',
  ids: cardsOf(1, [CLUBS, DIAMONDS, HEARTS, SPADES]),
  sizes: [1, 2, 3, 4, 5, 6, 7],
  foundations: 4,
  summary: 'One deck. Build four runs from king to ace, each in one suit.',
  // The solver proved none of the first 200 deals winnable, so there is no
  // list of winnable deals.
  search: 'best',
  winnableList: false,
  cardsHelp: 'One deck. Seven tableau piles: pile 1 has one card, pile 7 has seven, and only the top card of each starts face up. The other 24 cards form the stock, which deals seven cards three times and then three.',
});
