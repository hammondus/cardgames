// A solver with a table of positions already seen. It knows every
// card, face down or not, so "won" means the deal can be won by a player who
// guesses right: it proves a deal winnable, not easy.
//
// It is used offline, by tools/find-winnable.js, to build the list of
// winnable deals. A run that hits its node budget answers "unknown", and
// only "won" answers make the list.

// A move from a game's solverMoves can carry `steps`: a series of moves the
// solver makes as one, such as deals from the stock and then a play from the
// waste. The solution lists the steps, so it replays move by move.
//
// A game can split the search into plans. Diamond Mine uses one plan per
// choice of first diamond, which the player makes once and never revisits.
// Plans share one node budget.
//
// The search is depth first unless the game sets `solverSearch: 'best'`.
export function solve(game, start, { maxNodes = 500_000 } = {}) {
  const plans = game.solverPlans?.(start) ?? [null];
  const budget = { nodes: 0, max: maxNodes };
  const run = game.solverSearch === 'best' ? searchBest : search;
  for (const plan of plans) {
    const outcome = run(game, start, plan, budget);
    if (outcome.result !== 'lost') return { ...outcome, nodes: budget.nodes };
  }
  return { result: 'lost', nodes: budget.nodes };
}

function search(game, start, plan, budget) {
  const seen = new Set();
  const path = [];
  const auto = game.solverAuto ?? game.autoMove;

  const settle = (state) => {
    for (let m; (m = auto(state, plan)); ) {
      path.push(m);
      state = game.move(state, m);
    }
    return state;
  };

  // Explicit stack, not recursion: a Forty Thieves solution runs to a few
  // hundred moves deep, and each frame holds a list of moves.
  const root = settle(start);
  const stack = [{ state: root, moves: null, next: 0, mark: path.length }];
  while (stack.length > 0) {
    const frame = stack.at(-1);
    if (frame.moves === null) {
      if (game.isWon(frame.state)) return { result: 'won', moves: path.slice() };
      const k = game.key(frame.state);
      if (seen.has(k)) {
        stack.pop();
        path.length = frame.mark;
        continue;
      }
      if (++budget.nodes > budget.max) return { result: 'unknown' };
      seen.add(k);
      frame.moves = game.solverMoves(frame.state, plan);
    }
    if (frame.next >= frame.moves.length) {
      stack.pop();
      path.length = frame.mark;
      continue;
    }
    const m = frame.moves[frame.next++];
    path.length = frame.mark;
    let state = frame.state;
    for (const step of m.steps ?? [m]) {
      path.push(step);
      state = game.move(state, step);
    }
    // The mark goes after the automatic moves, so they stay in the path while
    // this position's children are tried.
    state = settle(state);
    stack.push({ state, moves: null, next: 0, mark: path.length });
  }
  return { result: 'lost' };
}

// Best-first search: always expand the position with the highest score so
// far: the game's `solverScore`, or else its `progress`. Depth first commits
// to its first choices and must exhaust
// everything under them before it tries another. In Spider with more than
// one suit, what lies under a poor early choice is too big to exhaust within
// the budget, so the search answered "unknown" for nearly every deal.
// Best first leaves a poor branch as soon as another position looks better.
//
// It can't prove a deal lost unless it exhausts every position, which it
// rarely does; that costs nothing, because only "won" answers make the list.
function searchBest(game, start, plan, budget) {
  const auto = game.solverAuto ?? game.autoMove;
  const value = game.solverScore ?? game.progress;
  // Each node keeps its parent and the moves that led to it, so the solution
  // is rebuilt only once, at the end.
  const settle = (state, moves) => {
    for (let m; (m = auto(state, plan)); ) {
      moves.push(m);
      state = game.move(state, m);
    }
    return state;
  };
  const rootMoves = [];
  const root = { state: settle(start, rootMoves), moves: rootMoves, parent: null };
  const seen = new Set([game.key(root.state)]);
  const heap = new Heap();
  heap.push(value(root.state), root);
  while (heap.size > 0) {
    const node = heap.pop();
    if (game.isWon(node.state)) {
      const parts = [];
      for (let n = node; n; n = n.parent) parts.push(n.moves);
      return { result: 'won', moves: parts.reverse().flat() };
    }
    if (++budget.nodes > budget.max) return { result: 'unknown' };
    for (const m of game.solverMoves(node.state, plan)) {
      const moves = [];
      let state = node.state;
      for (const step of m.steps ?? [m]) {
        moves.push(step);
        state = game.move(state, step);
      }
      state = settle(state, moves);
      const k = game.key(state);
      if (seen.has(k)) continue;
      seen.add(k);
      heap.push(value(state), { state, moves, parent: node });
    }
  }
  return { result: 'lost' };
}

// A binary max-heap of [priority, value] pairs. Ties go to the entry pushed
// first, so a run is deterministic and the winnable lists rebuild the same.
class Heap {
  #items = [];
  #count = 0;

  get size() {
    return this.#items.length;
  }

  push(priority, value) {
    const items = this.#items;
    items.push({ priority, order: this.#count++, value });
    let i = items.length - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (!this.#before(items[i], items[up])) break;
      [items[i], items[up]] = [items[up], items[i]];
      i = up;
    }
  }

  pop() {
    const items = this.#items;
    const first = items[0];
    const last = items.pop();
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let best = i;
        if (l < items.length && this.#before(items[l], items[best])) best = l;
        if (r < items.length && this.#before(items[r], items[best])) best = r;
        if (best === i) break;
        [items[i], items[best]] = [items[best], items[i]];
        i = best;
      }
    }
    return first.value;
  }

  #before(a, b) {
    return a.priority > b.priority || (a.priority === b.priority && a.order < b.order);
  }
}
