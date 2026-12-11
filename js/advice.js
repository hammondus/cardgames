// Hints and dead-game detection, for any game. Both use only what the player
// can see: neither deals from the stock nor looks at a face-down card.
//
// A game supplies:
//   stockMove(state)         if it has a stock: the deal or redeal a tap on
//                            the stock makes, or null
//   progress(state)          a number that grows as the position improves
//   isProgressMove(state, m) true for a move that gets the game somewhere
//   stuckText                what to say when no series of moves gets anywhere
//   deadReason(state)        optional: a quick rule that spots a dead game

const AUTO_LIMIT = 200;
const SEARCH_NODES = 4000; // positions; about 70 ms in the worst case measured

// Apply the safe automatic moves, as the session would.
function settle(game, state) {
  for (let i = 0; i < AUTO_LIMIT; i++) {
    const m = game.autoMove(state);
    if (!m) break;
    state = game.move(state, m);
  }
  return state;
}

// A deal or a redeal. Only the stock fallback in `hint` suggests one: a deal
// reveals a hidden card, and a redeal leads to the next deal.
export const isStockMove = (game, m) => m.from === game.stock || m.to === game.stock;

// Legal moves worth considering: no stock moves, no pointless moves, and one
// representative of each set of interchangeable empty piles.
function candidates(game, state) {
  const firstEmpty = new Map();
  return game.legalMoves(state).filter((m) => {
    if (isStockMove(game, m) || game.isPointless(state, m)) return false;
    if (state.piles[m.to].cards.length > 0) return true;
    const kind = game.layout.piles[m.to].kind;
    if (!firstEmpty.has(kind)) firstEmpty.set(kind, m.to);
    return firstEmpty.get(kind) === m.to;
  });
}

const turnsCardOver = (game, before, after) =>
  before.piles.some((p, i) => i !== game.stock && p.down !== after.piles[i].down);

// Apply a move, then the automatic moves, unless the move turned a card
// over: automatic moves after that could depend on the card, which the
// player hasn't seen.
function apply(game, state, m) {
  const moved = game.move(state, m);
  const turns = turnsCardOver(game, state, moved);
  return { after: turns ? moved : settle(game, moved), turns };
}

// The move that most improves `progress` within two moves: { move, then },
// where `then` is the planned second move when the first one costs progress
// on its own. Or a deal from the stock, or null.
//
// Two moves, because some good moves cost something first: moving a card
// into an empty pile loses the pile but can free a card for a foundation.
// `visited` holds the keys of positions already reached in this deal. A hint
// never leads back to one, so following the hints can't go round in circles.
// After a move that turns a card over, there is no second move: choosing it
// would need the card the player hasn't seen.
export function hint(game, state, visited = new Set()) {
  if (game.isWon(state)) return null;
  const base = game.progress(state);
  let best = null;
  for (const m of candidates(game, state)) {
    const { after, turns } = apply(game, state, m);
    if (visited.has(game.key(after))) continue;
    const first = game.progress(after) - base;
    let total = first;
    let then = null;
    if (!turns) {
      for (const m2 of candidates(game, after)) {
        const end = apply(game, after, m2).after;
        if (visited.has(game.key(end))) continue;
        const gain = game.progress(end) - base;
        if (gain > total) {
          total = gain;
          then = m2;
        }
      }
    }
    if (total <= 0) continue;
    if (!best || total > best.total || (total === best.total && first > best.first)) {
      best = { move: m, then: first > 0 ? null : then, total, first };
    }
  }
  if (best) return { move: best.move, then: best.then };
  // Nothing pays off within two moves. Look further, before dealing: a deal
  // can't be taken back in a real game.
  const far = pathToProgress(game, state, SEARCH_NODES, visited);
  if (far.path) return { move: far.path[0], then: null };
  // A stock move back to a position already reached means a full pass
  // through the stock changed nothing. With unlimited redeals, hinting it
  // again would go round the stock for ever. Both forms of the position are
  // checked, because the session stores it without automatic moves when the
  // player has turned them off.
  const deal = game.stockMove?.(state);
  if (!deal) return null;
  const dealt = game.move(state, deal);
  if (visited.has(game.key(dealt)) || visited.has(game.key(settle(game, dealt)))) return null;
  return { move: deal, then: null };
}

// Search outward from `state`, breadth first, for the shortest series of
// moves that ends with a progress move. Returns { path }, or { dead: true }
// when no series exists, or { unknown: true } when the search ran out of
// budget. It never deals from the stock, and it stops at a progress move, so
// it never needs to know a face-down card: in Diamond Mine, turning a card
// over is a progress move.
//
// A move that lets the stock deal when it couldn't before also counts as
// progress. Spider deals only when no pile is empty, so filling the last
// empty pile is a way forward even if it turns nothing over.
function pathToProgress(game, state, budget = SEARCH_NODES, visited = new Set()) {
  const couldDeal = Boolean(game.stockMove?.(state));
  const seen = new Set([...visited, game.key(state)]);
  budget += seen.size;
  let frontier = [{ state, path: [] }];
  let moves = 0;
  while (frontier.length > 0) {
    const next = [];
    for (const { state: s, path } of frontier) {
      for (const m of game.legalMoves(s)) {
        if (isStockMove(game, m)) continue;
        moves++;
        // A whole pile into an empty pile gives the same position back.
        if (m.index === 0 && s.piles[m.to].cards.length === 0 && game.layout.piles[m.from].kind === 'tableau') continue;
        // Positions are compared after the automatic moves, as the session
        // stores them. Otherwise a card taken down from a foundation, which
        // the automatic moves put straight back, looks like a new position.
        const moved = game.move(s, m);
        const t = turnsCardOver(game, s, moved) ? moved : settle(game, moved);
        const k = game.key(t);
        // settle returns its argument when no automatic move runs. An
        // automatic move is a foundation move, so it is progress too.
        if (game.isProgressMove(s, m) || t !== moved || (!couldDeal && game.stockMove?.(t))) {
          // Progress back to a position already reached in this deal is no
          // way forward. In Baker's Dozen, a card can come down from a
          // foundation and go up again.
          if (!visited.has(k)) return { path: [...path, m] };
          continue;
        }
        if (seen.has(k)) continue;
        if (seen.size >= budget) return { unknown: true };
        seen.add(k);
        next.push({ state: t, path: [...path, m] });
      }
    }
    frontier = next;
  }
  return { dead: true, noMoves: moves === 0 };
}

// Why the game can't move forward any more, or null if it can (or might).
//
// A game's quick rule goes first. Otherwise, while the stock can deal or
// redeal, the game can always go on. Then the search tries every series of
// moves, including those that let the stock deal again. If it runs out of
// budget, the answer is null: the page says a game is dead only when it has
// proved it.
export function deadReason(game, state) {
  if (game.isWon(state)) return null;
  const quick = game.deadReason?.(state);
  if (quick) return quick;
  if (game.stockMove?.(state)) return null;
  const r = pathToProgress(game, state);
  if (!r.dead) return null;
  return r.noMoves ? 'There are no moves left.' : game.stuckText;
}
