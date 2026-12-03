// A session is one deal being played: the moves made so far, undo and redo,
// and the automatic foundation moves. It knows nothing about the page, so the
// tests drive it directly.
//
// Undo works in steps. A step is the player's move plus any automatic moves
// that followed it, so one undo takes back what one action did.

import { suit } from './cards.js';
import { hint, deadReason } from './advice.js';

const AUTO_LIMIT = 200; // more automatic moves than any game has cards

export class Session {
  #plan = null; // { key, move }: the second move of a hinted two-move plan
  constructor(game, seed, { autoFoundation = true } = {}) {
    this.game = game;
    this.seed = seed;
    this.autoFoundation = autoFoundation;
    this.initial = game.deal(seed);
    this.steps = []; // { moves, states }: the states after each move
    this.redoSteps = [];
  }

  get state() {
    return this.steps.at(-1)?.states.at(-1) ?? this.initial;
  }

  get moveCount() {
    return this.steps.length;
  }

  get isWon() {
    return this.game.isWon(this.state);
  }

  get score() {
    return this.game.score(this.state);
  }

  canDrop(from, index, to) {
    return !this.isWon && this.game.canDrop(this.state, from, index, to);
  }

  // Play a move and the automatic moves after it. Returns the states to
  // animate through, or null if the move is illegal.
  play(move) {
    if (!this.canDrop(move.from, move.index, move.to)) return null;
    const moves = [move];
    const states = [this.game.move(this.state, move)];
    if (this.autoFoundation) this.#settle(moves, states);
    this.steps.push({ moves, states });
    this.redoSteps = [];
    return states;
  }

  // Make the automatic moves now, as their own undo step. Used when the player
  // turns automatic moves on mid-game.
  settle() {
    const moves = [];
    const states = [this.state];
    this.#settle(moves, states);
    if (moves.length === 0) return null;
    states.shift();
    this.steps.push({ moves, states });
    this.redoSteps = [];
    return states;
  }

  #settle(moves, states) {
    for (let i = 0; i < AUTO_LIMIT; i++) {
      const m = this.game.autoMove(states.at(-1));
      if (!m) return;
      moves.push(m);
      states.push(this.game.move(states.at(-1), m));
    }
  }

  undo() {
    const step = this.steps.pop();
    if (step) this.redoSteps.push(step);
    return Boolean(step);
  }

  redo() {
    const step = this.redoSteps.pop();
    if (step) this.steps.push(step);
    return Boolean(step);
  }

  // The move a double-click makes on cards[index..] of a pile: a foundation
  // first, then a pile with cards on it, then an empty pile. Same-suit builds
  // win ties.
  preferredMove(from, index) {
    const { state, game } = this;
    let best = null;
    let bestRank = 0;
    for (let to = 0; to < state.piles.length; to++) {
      if (!this.canDrop(from, index, to)) continue;
      const m = { from, index, to };
      if (game.isPointless(state, m)) continue;
      const kind = game.layout.piles[to].kind;
      const dest = state.piles[to].cards;
      let r = 1;
      if (kind === 'foundation') r = 4;
      else if (dest.length > 0) r = sameSuit(state.piles[from].cards[index], dest.at(-1)) ? 3 : 2;
      if (r > bestRank) {
        best = m;
        bestRank = r;
      }
    }
    return best;
  }

  // The hinted move, or null. When the last hint was the first half of a
  // two-move plan and the player made that move, the second half comes next.
  hint() {
    const { game, state } = this;
    const plan = this.#plan;
    this.#plan = null;
    if (plan && plan.key === game.key(state) && game.canDrop(state, plan.move.from, plan.move.index, plan.move.to)) {
      return plan.move;
    }
    const visited = new Set([this.initial, ...this.steps.flatMap((st) => st.states)].map(game.key));
    const h = hint(game, state, visited);
    if (!h) return null;
    if (h.then) {
      const after = game.move(state, h.move);
      this.#plan = { key: game.key(this.autoFoundation ? settleAll(game, after) : after), move: h.then };
    }
    return h.move;
  }

  // Why no series of moves can get this game any further, or null.
  deadReason() {
    return deadReason(this.game, this.state);
  }

  // Compact form for localStorage: moves as [from, index, to] triples.
  toJSON() {
    const pack = (steps) => steps.map((s) => s.moves.map((m) => [m.from, m.index, m.to]));
    return { game: this.game.id, seed: this.seed, steps: pack(this.steps), redo: pack(this.redoSteps) };
  }

  // Rebuild a session by replaying its moves. Returns null if any move is no
  // longer legal, for example after a rule change.
  static fromJSON(game, data, options) {
    const session = new Session(game, data.seed, options);
    const replay = (packed) => {
      const step = { moves: [], states: [] };
      let prev = session.state;
      for (const [from, index, to] of packed) {
        if (!game.canDrop(prev, from, index, to)) return null;
        const m = { from, index, to };
        prev = game.move(prev, m);
        step.moves.push(m);
        step.states.push(prev);
      }
      return step.moves.length > 0 ? step : null;
    };
    for (const packed of data.steps) {
      const step = replay(packed);
      if (!step) return null;
      session.steps.push(step);
    }
    // Redo steps replay on top of the steps they were undone from, in reverse.
    const redo = [];
    for (const packed of data.redo.toReversed()) {
      const step = replay(packed);
      if (!step) break;
      session.steps.push(step);
      redo.push(step);
    }
    session.steps.length -= redo.length;
    session.redoSteps = redo.toReversed();
    return session;
  }
}

const sameSuit = (a, b) => suit(a) === suit(b);

function settleAll(game, state) {
  for (let i = 0; i < AUTO_LIMIT; i++) {
    const m = game.autoMove(state);
    if (!m) break;
    state = game.move(state, m);
  }
  return state;
}
