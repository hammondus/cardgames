// Cards, the seeded shuffle, and the pile helpers that every game shares.
//
// A card is an integer id. With more than one deck, ids run past 51, and
// id % 52 gives the card's face, so two identical cards from different decks
// stay distinct on the board but compare equal by suit and rank.
//
// A pile is { cards, down }. `cards` runs from the bottom of the pile to the
// top. The first `down` cards are face down. Face-down cards are always at the
// bottom of a pile in these games, so a count is enough; no per-card flag is
// needed.
//
// A state is { piles }. States are never changed in place: a move builds a new
// state that shares the piles it did not touch. Undo keeps old states, and the
// solver keeps many states alive at once, so in-place changes would corrupt
// both.

export const CLUBS = 0;
export const DIAMONDS = 1;
export const HEARTS = 2;
export const SPADES = 3;

// U+FE0E asks for the text glyph. Without it, some platforms draw the heart
// and diamond as colour emoji.
export const SUIT_SYMBOL = ['♣︎', '♦︎', '♥︎', '♠︎'];
export const SUIT_NAME = ['clubs', 'diamonds', 'hearts', 'spades'];
export const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RANK_NAME = ['', 'ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'jack', 'queen', 'king'];

export const suit = (id) => Math.floor((id % 52) / 13);
export const rank = (id) => (id % 13) + 1;
export const face = (id) => id % 52;
export const isRed = (id) => suit(id) === DIAMONDS || suit(id) === HEARTS;
export const cardName = (id) => `${RANK_NAME[rank(id)]} of ${SUIT_NAME[suit(id)]}`;

export const top = (pile) => pile.cards.at(-1);
export const isEmpty = (pile) => pile.cards.length === 0;

// mulberry32: a 32-bit seeded generator. Math.random can't be seeded, and a
// deal has to be reproducible from its number for restart, saved games, and
// the list of winnable deals.
function generator(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MAX_SEED = 99_999_999;

export function randomSeed() {
  return 1 + Math.floor(Math.random() * MAX_SEED);
}

// Fisher-Yates shuffle of `decks` standard decks, driven by `seed`.
export function shuffledDeck(decks, seed) {
  return shuffled(Array.from({ length: 52 * decks }, (_, i) => i), seed);
}

// The same shuffle of any list of card ids, for a game whose cards aren't
// whole standard decks: one-suit Spider uses the spades of eight decks.
export function shuffled(ids, seed) {
  const cards = ids.slice();
  const random = generator(seed);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export const pile = (cards = [], down = 0) => ({ cards, down });

// True if cards[from..] descend by one rank each, optionally in one suit.
export function isRun(cards, from, sameSuit) {
  for (let i = from + 1; i < cards.length; i++) {
    if (rank(cards[i]) !== rank(cards[i - 1]) - 1) return false;
    if (sameSuit && suit(cards[i]) !== suit(cards[i - 1])) return false;
  }
  return true;
}

// Move cards[index..] of pile `from` onto pile `to` and return the new state.
// `reverse` puts the moved cards on in the opposite order, for a descending
// run going onto an ascending foundation. `flip` turns up the new top card of
// `from` when only face-down cards remain under it.
export function moveCards(state, from, index, to, { reverse = false, flip = false } = {}) {
  const src = state.piles[from];
  const dst = state.piles[to];
  const moving = src.cards.slice(index);
  const rest = src.cards.slice(0, index);
  let down = Math.min(src.down, rest.length);
  if (flip && rest.length > 0 && down === rest.length) down -= 1;

  const piles = state.piles.slice();
  piles[from] = pile(rest, down);
  piles[to] = pile(dst.cards.concat(reverse ? moving.toReversed() : moving), dst.down);
  return { ...state, piles };
}

// Compact text form of a card's face, one character per card, for the
// solver's position keys.
export const faceChar = (id) => String.fromCharCode(48 + face(id));
