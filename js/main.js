// Page wiring: the toolbar, dialogs, status line, clock, saved game, and
// settings. The rules live in js/games/, the move history in js/engine.js,
// and the drawing and input in js/board.js.

import { GAMES, gameById } from './games/index.js';
import { Session } from './engine.js';
import { Board, FLY_MS } from './board.js';
import * as stats from './stats.js';
import { WINNABLE } from './winnable.js';
import { randomSeed, cardName, MAX_SEED } from './cards.js';
import { setUpMenu } from './menu.js';
import { setUpOffline } from './offline.js';
import { setUpSound, setSound, playSound } from './sound.js';

const SAVE_KEY = 'cardgames.current.v1';
const SETTINGS_KEY = 'cardgames.settings.v1';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// How long a winning move's last card can take to land, at the slowest
// automatic-move speed, with a margin. The cards fly off after that.
const SETTLE_MS = 600;
// How automatic moves play out. `flyMs` is how long each card takes to reach
// its pile. `gapMs` is the time from one card landing to the next card
// leaving; below zero, the next card leaves before the last one lands. Fast is
// the original timing. The slower speeds let each card land first, so the eye
// can follow one card at a time.
const AUTO_SPEEDS = {
  fast: { flyMs: FLY_MS, gapMs: -70 },
  medium: { flyMs: 320, gapMs: 40 },
  slow: { flyMs: 500, gapMs: 60 },
};

// When a card's sound plays, as a share of its flight. Cards slow down as they
// arrive, so at this point a card already looks as if it has landed.
const LANDED = 0.6;

const $ = (id) => document.getElementById(id);

const settings = {
  game: GAMES[0].id,
  autoFoundation: true,
  winnableOnly: false,
  autoSpeed: 'fast',
  sound: false,
  ...readJSON(SETTINGS_KEY),
};
if (!Object.hasOwn(AUTO_SPEEDS, settings.autoSpeed)) settings.autoSpeed = 'fast';

let session = null;
let counted = false; // the deal has had its first move and counts as played
let busy = false; // an animation is running
let deadReported = false; // the dead-game dialog has shown for this dead end
const clock = { ms: 0, since: null, paused: false };

const board = new Board($('board'), {
  canLift: (p, i) => !session.isWon && session.game.canLift(session.state, p, i),
  canDrop: (from, index, to) => session.canDrop(from, index, to),
  busy: () => busy,
  onMove: (move) => play(move),
  onStock: () => dealFromStock(),
  onAutoMove: (p, i) => autoMove(p, i),
  announce: (text) => say(text),
  refuse: (text) => refuse(text),
});

// ----- Starting and ending deals ------------------------------------------------

function start(gameId, seed) {
  abandon();
  const game = gameById(gameId) ?? GAMES[0];
  settings.game = game.id;
  saveSettings();
  session = new Session(game, seed, { autoFoundation: settings.autoFoundation });
  counted = false;
  deadReported = false;
  clock.ms = 0;
  clock.since = null;
  board.setGame(game, session.state);
  showGame();
  save();
  say(`${game.name}, deal ${seed}.`);
}

function newSeed(game) {
  const list = WINNABLE[game.id];
  if (settings.winnableOnly && list?.length) return list[Math.floor(Math.random() * list.length)];
  return randomSeed();
}

// The current deal ends without a win. It counts as a loss only if it was
// played.
function abandon() {
  if (session && counted && !session.isWon) stats.recordLoss(session.game.id, { score: session.score });
  counted = false;
}

function resume() {
  const data = readJSON(SAVE_KEY);
  const game = data && gameById(data.game);
  const restored = game && Session.fromJSON(game, data, { autoFoundation: settings.autoFoundation });
  if (!restored) {
    const g = gameById(settings.game) ?? GAMES[0];
    start(g.id, newSeed(g));
    return;
  }
  session = restored;
  counted = Boolean(data.counted);
  clock.ms = data.ms ?? 0;
  clock.since = counted && !session.isWon ? performance.now() : null;
  board.setGame(game, session.state);
  showGame();
}

// ----- Moves ----------------------------------------------------------------------

async function play(move) {
  if (busy) return;
  const before = session.state;
  const states = session.play(move);
  if (!states) {
    console.warn('Move rejected:', move);
    refuse("That move isn't allowed.");
    board.render(session.state);
    return;
  }
  if (!counted) {
    counted = true;
    stats.recordStart(session.game.id);
    clock.since = performance.now();
  }
  say(describeMove(before, move, states.length - 1));
  await animate(states, 1, moveSound(move));
  afterChange();
}

function dealFromStock() {
  const { game, state } = session;
  if (game.stock === null) return;
  const move = game.stockMove(state);
  const refusal = game.stockRefusal?.(state);
  if (move) play(move);
  else if (refusal) refuse(refusal);
  else if (game.redeals === 0) refuse('The stock is empty. This game has no redeal.');
  else if (state.piles[game.waste].cards.length === 0) refuse('The stock and the waste are empty.');
  else refuse('The stock is empty, and no redeals are left.');
}

function autoMove(p, index) {
  const move = session.preferredMove(p, index);
  if (move) play(move);
  else refuse('Those cards have nowhere to go.');
}

function moveSound(move) {
  const { game } = session;
  if (move.to === game.stock) return 'redeal';
  if (move.from === game.stock) return 'slide';
  return game.layout.piles[move.to].kind === 'foundation' ? 'foundation' : 'place';
}

// Show each state in turn. The states from index `autoFrom` on are automatic
// moves, paced by the speed setting. The player's own move always takes
// FLY_MS, so a slow setting doesn't make the game feel sluggish to play. It
// makes `sound`; automatic moves all go to a foundation.
async function animate(states, autoFrom, sound) {
  busy = true;
  const speed = AUTO_SPEEDS[settings.autoSpeed];
  let flyMs = FLY_MS; // how long the previous card takes to land
  for (const [i, state] of states.entries()) {
    if (i > 0 && !reducedMotion.matches) {
      await new Promise((r) => setTimeout(r, Math.max(0, flyMs + speed.gapMs)));
    }
    flyMs = i >= autoFrom ? speed.flyMs : FLY_MS;
    board.render(state, { flyMs });
    const name = i >= autoFrom ? 'foundation' : sound;
    const lands = name === 'foundation' || name === 'place';
    playSound(name, lands && !reducedMotion.matches ? LANDED * flyMs : 0);
  }
  busy = false;
}

function undo() {
  if (busy || session.isWon || !session.undo()) return;
  board.render(session.state);
  playSound('slide');
  say('Undone.');
  afterChange();
}

function redo() {
  if (busy || !session.redo()) return;
  board.render(session.state);
  playSound('slide');
  say('Redone.');
  afterChange();
}

function hint() {
  if (busy) return;
  if (session.isWon) {
    say('You have won this deal.');
    return;
  }
  const dead = session.deadReason();
  if (dead) {
    say(`${dead} Undo, or start a new deal.`);
    return;
  }
  const move = session.hint();
  if (!move) {
    say('No move improves the position. Try a move of your own, or undo.');
    return;
  }
  const { game, state } = session;
  if (move.to === game.stock) {
    board.showPileHint(game.stock);
    say('Turn the waste over to make a new stock.');
    return;
  }
  if (move.from === game.stock) {
    board.showPileHint(game.stock);
    say('Deal from the stock.');
    return;
  }
  board.showHint(move);
  const cards = state.piles[move.from].cards.slice(move.index);
  const what = cards.length === 1 ? `the ${cardName(cards[0])}` : `the ${cardName(cards[0])} and the cards on it`;
  say(`Move ${what} to ${game.pileName(move.to)}.`);
}

async function afterChange() {
  if (session.isWon) {
    stopClock();
    stats.recordWin(session.game.id, { score: session.score, ms: clock.ms });
    save();
    showStatus();
    $('won-summary').textContent =
      `Score ${session.score} of ${session.game.maxScore}, in ${plural(session.moveCount, 'move')} and ${formatTime(clock.ms)}.`;
    const won = session;
    await celebrate(won);
    // A new deal started during the celebration replaces the won deal.
    if (session === won) $('won-dialog').showModal();
    return;
  }
  save();
  showStatus();
  checkDead();
}

// The cards fly off the table, then the win dialog opens. With reduced
// motion, the dialog opens at once.
async function celebrate(won) {
  if (reducedMotion.matches) {
    playSound('won');
    return;
  }
  busy = true;
  await new Promise((r) => setTimeout(r, SETTLE_MS));
  if (session === won) {
    playSound('won');
    await board.flyAway();
  }
  busy = false;
}

// Tell the player once when the game can't go any further. After an undo
// that brings it back to life, the next dead end is reported again.
function checkDead() {
  const reason = session.deadReason();
  if (!reason) {
    deadReported = false;
    return;
  }
  say(`${reason} Undo, or start a new deal.`);
  if (deadReported) return;
  deadReported = true;
  playSound('dead');
  $('dead-reason').textContent = reason;
  $('dead-dialog').showModal();
}

function describeMove(before, move, autoCount) {
  const { game } = session;
  const auto = autoCount > 0 ? ` ${plural(autoCount, 'card')} moved to the foundations.` : '';
  if (move.to === game.stock) return redealText(game, session.state);
  if (move.from === game.stock && game.waste === null) {
    // A deal onto the tableau: one card on each pile, as far as they go.
    const n = before.piles[move.from].cards.length - move.index;
    const piles = game.layout.piles.filter((p) => p.kind === 'tableau').length;
    return n === piles ? `Dealt a card onto each tableau pile.${auto}` : `Dealt a card onto each of the first ${n} tableau piles.${auto}`;
  }
  if (move.from === game.stock) {
    const dealt = before.piles[move.from].cards.slice(move.index);
    // The top card of the stock lands lowest, so the card now on top of the
    // waste is the lowest one dealt.
    if (dealt.length === 1) return `Dealt the ${cardName(dealt[0])}.${auto}`;
    return `Dealt ${dealt.length} cards. The ${cardName(dealt[0])} is on top.${auto}`;
  }
  const cards = before.piles[move.from].cards.slice(move.index);
  const what = cards.length === 1 ? cardName(cards[0]) : `${cards.length} cards from the ${cardName(cards[0])}`;
  return `Moved ${what} to ${game.pileName(move.to)}.${auto}`;
}

function redealText(game, state) {
  if (game.redeals === Infinity) return 'Turned the waste over to make a new stock.';
  const left = game.redeals - state.redeals;
  return `Turned the waste over to make a new stock. ${left === 0 ? 'No' : left} ${left === 1 ? 'redeal is' : 'redeals are'} left.`;
}

// ----- Status line and clock ---------------------------------------------------------

function showGame() {
  const { game } = session;
  $('game-select').value = game.id;
  document.title = `${game.name} – Solitaire`;
  $('table-title').textContent = game.name;
  $('rules-title').textContent = game.name;
  $('rules-summary').textContent = game.help.summary;
  $('rules-sections').replaceChildren(
    ...game.help.sections.flatMap(([term, text]) => [el('dt', term), el('dd', text)]),
  );
  showStatus();
}

function showStatus() {
  $('deal-number').textContent = `Deal ${session.seed}`;
  $('score').textContent = `Score ${session.score} of ${session.game.maxScore}`;
  $('moves').textContent = plural(session.moveCount, 'move');
  $('undo').disabled = session.steps.length === 0 || session.isWon;
  $('redo').disabled = session.redoSteps.length === 0;
  $('restart').disabled = session.steps.length === 0;
  // Menu items that stand in for toolbar buttons follow their state.
  for (const item of document.querySelectorAll('[data-for]')) item.disabled = $(item.dataset.for).disabled;
  showClock();
}

function elapsed() {
  return clock.ms + (clock.since === null ? 0 : performance.now() - clock.since);
}

function stopClock() {
  clock.ms = elapsed();
  clock.since = null;
}

function showClock() {
  $('clock').textContent = formatTime(elapsed());
}

// The clock stops while the page is hidden.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (clock.since !== null) {
      stopClock();
      clock.paused = true;
    }
    save();
  } else if (clock.paused) {
    clock.paused = false;
    clock.since = performance.now();
  }
});
setInterval(showClock, 1000);

function formatTime(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

let sayTimer = 0;
function say(text) {
  const msg = $('message');
  msg.textContent = text;
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => {
    msg.textContent = '';
  }, 4000);
}

// Say why something can't be done, with a sound.
function refuse(text) {
  playSound('refused');
  say(text);
}

// ----- Saving ------------------------------------------------------------------------

function save() {
  const data = { ...session.toJSON(), counted, ms: elapsed() };
  localStorage.setItem(SAVE_KEY, JSON.stringify(data));
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

// ----- Toolbar, dialogs, and keys ----------------------------------------------------

function setUp() {
  $('game-select').replaceChildren(...GAMES.map((g) => Object.assign(el('option', g.name), { value: g.id })));
  $('game-select').addEventListener('change', (e) => {
    const game = gameById(e.target.value);
    start(game.id, newSeed(game));
  });
  $('new-deal').addEventListener('click', () => start(session.game.id, newSeed(session.game)));
  $('restart').addEventListener('click', () => start(session.game.id, session.seed));
  $('undo').addEventListener('click', undo);
  $('redo').addEventListener('click', redo);
  $('hint').addEventListener('click', hint);
  setUpMenu($('menu-button'), $('menu'));
  for (const item of document.querySelectorAll('[data-for]')) {
    item.addEventListener('click', () => $(item.dataset.for).click());
  }
  // The game is saved after every move. Saving again keeps the time on the
  // clock since the last move.
  $('reload').addEventListener('click', () => {
    save();
    location.reload();
  });
  setUpOffline($('update'));

  const auto = $('auto-foundation');
  const speed = $('auto-speed');
  const winnable = $('winnable-only');
  const sound = $('sound');
  auto.checked = settings.autoFoundation;
  speed.value = settings.autoSpeed;
  speed.disabled = !auto.checked;
  winnable.checked = settings.winnableOnly;
  sound.checked = settings.sound;
  setUpSound(settings.sound);
  // The games the solver can't prove deals for, which deal any deal.
  const missing = GAMES.filter((g) => !WINNABLE[g.id]?.length).map((g) => g.name);
  if (missing.length > 0) {
    const names = missing.length === 1 ? missing[0]
      : missing.length === 2 ? missing.join(' and ')
      : `${missing.slice(0, -1).join(', ')}, and ${missing.at(-1)}`;
    $('winnable-missing').textContent = `${names} ${missing.length === 1 ? 'has' : 'have'} no such list, so ${missing.length === 1 ? 'it deals' : 'they deal'} any deal.`;
  }
  auto.addEventListener('change', async () => {
    settings.autoFoundation = auto.checked;
    session.autoFoundation = auto.checked;
    speed.disabled = !auto.checked;
    saveSettings();
    // Turned on mid-game: make the moves that are now due.
    const states = auto.checked ? session.settle() : null;
    if (states) {
      await animate(states, 0);
      afterChange();
    }
  });
  speed.addEventListener('change', () => {
    settings.autoSpeed = speed.value;
    saveSettings();
  });
  winnable.addEventListener('change', () => {
    settings.winnableOnly = winnable.checked;
    saveSettings();
  });

  sound.addEventListener('change', () => {
    settings.sound = sound.checked;
    saveSettings();
    setSound(sound.checked);
    playSound('foundation'); // a sample, to set the volume by
  });

  // The invoker buttons fire `command` on the dialog before it opens.
  $('stats-dialog').addEventListener('command', (e) => {
    if (e.command === 'show-modal') fillStats();
  });
  $('reset-dialog').addEventListener('close', (e) => {
    if (e.target.returnValue === 'reset') {
      stats.reset();
      fillStats();
    }
    e.target.returnValue = '';
  });

  $('deal-dialog').addEventListener('command', (e) => {
    if (e.command === 'show-modal') $('deal-input').value = session.seed;
  });
  $('deal-dialog').addEventListener('close', (e) => {
    const dialog = e.target;
    if (dialog.returnValue === 'play') {
      const seed = Number($('deal-input').value);
      if (Number.isInteger(seed) && seed >= 1 && seed <= MAX_SEED) start(session.game.id, seed);
    }
    dialog.returnValue = '';
  });

  $('dead-dialog').addEventListener('close', (e) => {
    const choice = e.target.returnValue;
    e.target.returnValue = '';
    if (choice === 'undo') undo();
    else if (choice === 'new') start(session.game.id, newSeed(session.game));
  });

  $('won-dialog').addEventListener('close', (e) => {
    if (e.target.returnValue === 'new') start(session.game.id, newSeed(session.game));
    else board.landCards();
    e.target.returnValue = '';
  });

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (e.target.closest('input, select, textarea')) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (mod && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (mod && key === 'y') {
      e.preventDefault();
      redo();
    } else if (!mod && !e.altKey) {
      if (key === 'h') hint();
      else if (key === 'n') start(session.game.id, newSeed(session.game));
      else if (key === 'd') dealFromStock();
      else return;
      e.preventDefault();
    }
  });
}

function fillStats() {
  const rows = GAMES.map((g) => {
    const s = stats.get(g.id);
    const rate = s.played ? `${Math.round((100 * s.won) / s.played)}%` : '–';
    const fastest = s.fastestMs === null ? '–' : formatTime(s.fastestMs);
    const tr = el('tr');
    tr.append(
      Object.assign(el('th', g.name), { scope: 'row' }),
      ...[s.played, s.won, rate, s.streak, s.bestStreak, s.bestScore, fastest].map((v) => el('td', String(v))),
    );
    return tr;
  });
  $('stats-table').tBodies[0].replaceChildren(...rows);
}

function el(tag, text) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  return e;
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

setUp();
resume();
