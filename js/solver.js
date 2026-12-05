// A depth-first solver with a table of positions already seen. It knows every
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
export function solve(game, start, { maxNodes = 500_000 } = {}) {
  const plans = game.solverPlans?.(start) ?? [null];
  const budget = { nodes: 0, max: maxNodes };
  for (const plan of plans) {
    const outcome = search(game, start, plan, budget);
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
