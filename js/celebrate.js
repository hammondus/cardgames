// The flight of one card off the table when a deal is won: a toss to one side
// with a small hop, then a fall under gravity, spinning, until the card has
// left the bottom of the board. Pure arithmetic, so the tests can check it
// without a page; board.js plays the result with element.animate().

// Gravity, in board heights per second squared. A card falls the height of
// the board in about 0.9 seconds.
const GRAVITY = 2.4;
// Keyframes per flight. The path is sampled, and the animation runs straight
// between samples; at this count the arc looks smooth on a phone or a Mac.
const STEPS = 16;

// The keyframes and duration of a card's flight from `start`, the top-left
// corner of the card in board pixels, on a board W wide and H high, for a card
// h high. `rand` returns numbers in [0, 1); the tests pass a fixed sequence.
export function flightPath(start, { W, H, h }, rand = Math.random) {
  const g = GRAVITY * H;
  const dir = rand() < 0.5 ? -1 : 1;
  const vx = dir * (0.15 + 0.35 * rand()) * W;
  // A hop up, but no higher than the board's top edge: the board clips what
  // leaves it, and a card that went over the top would vanish and come back.
  const maxHop = Math.sqrt(2 * g * Math.max(0, start.y));
  const vy = -Math.min(0.6 * H, maxHop) * (0.4 + 0.6 * rand());
  const spin = dir * (180 + 360 * rand());
  // The flight ends when the card's top edge is a fifth of a card below the
  // board's bottom edge: a spinning card's corners rise above its top edge by
  // up to about a tenth of its height. Solve start.y + vy t + g t² / 2 = end.
  const end = H + 0.2 * h;
  const t = (-vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, end - start.y))) / g;
  const keyframes = [];
  for (let k = 0; k <= STEPS; k++) {
    const tk = (t * k) / STEPS;
    const x = start.x + vx * tk;
    const y = start.y + vy * tk + (g * tk * tk) / 2;
    keyframes.push({ translate: `${x}px ${y}px`, rotate: `${(spin * k) / STEPS}deg` });
  }
  return { keyframes, duration: t * 1000 };
}

// The order cards leave in: the top card of each pile in turn, then the next
// card down of each, and so on, so every pile empties together. `piles` holds
// each pile's cards from bottom to top.
export function launchOrder(piles) {
  const order = [];
  const deepest = Math.max(0, ...piles.map((p) => p.length));
  for (let depth = 1; depth <= deepest; depth++) {
    for (const pile of piles) if (pile.length >= depth) order.push(pile[pile.length - depth]);
  }
  return order;
}
