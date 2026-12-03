// Per-game statistics in localStorage.
//
// A deal counts as played from its first move, so dealing and redealing
// without playing doesn't count. A played deal that ends without a win, by a
// new deal, a restart, or a switch of game, counts as a loss.

const KEY = 'cardgames.stats.v1';

const blank = () => ({ played: 0, won: 0, streak: 0, bestStreak: 0, bestScore: 0, fastestMs: null });

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

function update(gameId, change) {
  const all = load();
  const s = { ...blank(), ...all[gameId] };
  change(s);
  all[gameId] = s;
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function get(gameId) {
  return { ...blank(), ...load()[gameId] };
}

export function recordStart(gameId) {
  update(gameId, (s) => {
    s.played += 1;
  });
}

export function recordWin(gameId, { score, ms }) {
  update(gameId, (s) => {
    s.won += 1;
    s.streak += 1;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    s.bestScore = Math.max(s.bestScore, score);
    s.fastestMs = s.fastestMs === null ? ms : Math.min(s.fastestMs, ms);
  });
}

export function recordLoss(gameId, { score }) {
  update(gameId, (s) => {
    s.streak = 0;
    s.bestScore = Math.max(s.bestScore, score);
  });
}

export function reset() {
  localStorage.removeItem(KEY);
}
