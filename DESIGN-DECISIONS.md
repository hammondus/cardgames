# Design decisions

This file records choices where another route was reasonable, and why this
one was taken.

## Scope: game play, not a copy of AisleRiot

The rules of each game match GNOME AisleRiot's, which were checked against
AisleRiot's help pages and Scheme rule files: Diamond Mine and Forty Thieves on
2026-12-03, and Baker's Dozen, Canfield, FreeCell, Golf, Klondike, Scorpion,
Spider, Spiderette, and Yukon on 2026-12-05, from the `GNOME/aisleriot` mirror
on GitHub. Nothing else comes from AisleRiot: not
the code, card art, layout, or help text. The card faces, table, and wording
are original. The game names are the traditional names of the games.

Rule details confirmed from AisleRiot's rule files:

- Diamond Mine: the foundation starts with any diamond and wraps from king to
  ace. Nothing builds on a diamond, and diamonds go only to the foundation.
  Score is the face value of each diamond, plus 3 for each tableau pile sorted
  king to ace in one suit. The maximum is 100.
- Forty Thieves: a same-suit run moves as a unit if it is at most 2^e cards,
  where e is the number of empty tableau piles other than the destination.
  A run can go straight to a foundation. Score is 5 per foundation card, plus
  60 per complete foundation. The maximum is 1000.
- Baker's Dozen: kings start at the bottom of their piles. Only the top card
  moves, onto a card one rank higher in any suit. An empty pile can't be
  filled. The top card of a foundation can come back to the tableau.
- FreeCell: a run moves as a unit if it is at most (c + 1) × 2^e cards, where
  c is the number of empty free cells and e the number of empty tableau piles
  other than the destination. Only single cards go to foundations and cells.
- Golf: aces are low, so only a 2 goes on an ace, and nothing goes on a king.
  Nothing goes on an empty waste, so the first move is a deal. The game is
  won when the tableau is clear, whatever is left in the stock. Score is 1 per
  card from the tableau; the maximum is 35.
- Yukon: any group of face-up cards moves, in sequence or not, if its bottom
  card fits. Only a king, or a group with a king at the bottom, goes into an
  empty pile. Foundations take one card at a time.
- Klondike: a run in sequence moves as a unit. Only a king, or a run with a
  king at the bottom, goes into an empty pile. A foundation's top card can
  come back to the tableau. AisleRiot's four options are four games here; see
  "Klondike versions are separate games".
- Canfield: the first foundation card sets the base rank. Each foundation
  starts with that rank and builds up in suit, wrapping from king to ace. A
  card of the base rank never leaves its foundation. The tableau builds down
  in alternating colours and wraps too, so a king goes on an ace. When a
  tableau pile empties, the reserve's top card fills it as part of the same
  move. Once the reserve is empty, any card or run goes into an empty pile.
  The stock deals three, with unlimited redeals.
- Spider and Spiderette: only a run in one suit moves as a unit, though builds
  go down in any suit. Any card or run goes into an empty pile. The stock
  deals one card onto each tableau pile, and only when no pile is empty;
  Spiderette's last deal is three cards, onto the first three piles. A
  complete suit goes to a foundation. Score is 1 for each card on the card
  one rank above it in the same suit, so a complete suit scores 12, in the
  tableau or on a foundation. AisleRiot keeps that score as a running total;
  here it is computed from the position, with the same result. AisleRiot's
  three Spider options, four, two, or one suit, are three games here, as with
  Klondike.
- Scorpion: any group of face-up cards moves, as in Yukon, but builds go down
  in suit. Only a king, or a group with a king at the bottom, goes into an
  empty pile. The stock's three cards go onto the first three piles at any
  time. There are no foundations: the game is won when every pile is empty or
  holds one suit from king to ace. Score follows AisleRiot: 1 per pair in
  suit, 3 per card turned over that started face down, and 4 per complete
  suit in a pile of its own, for a maximum of 100.
- Baker's Dozen, Canfield, FreeCell, Klondike, and Yukon all score 1 per
  foundation card, with a maximum of 52. Canfield starts at 1, for the base
  card.

## Web page, split into HTML, CSS, and ES modules

You chose a web stack, split into separate files. The JavaScript is ES
modules with no bundler and no dependencies, so every file the browser runs
is a file in this repository.

Browsers refuse to load ES modules from `file://` URLs, so the page needs an
HTTP server, even locally. `make run` starts one. Classic scripts would open
from Finder, but the rules would then share one global namespace, and Node
could not import them for tests.

## Browser support

The page targets current Safari, Chrome, and Firefox. The main device is an
iPad mini 6 on iPadOS 27.2.

- The **Menu** button opens its popover, and the menu items open the dialogs,
  with invoker commands (`command` and `commandfor`). Invoker commands have
  been Baseline since 2025-12 (Safari 26.2). There is no polyfill: on an older
  browser, **Menu** does nothing, and play still works.
- The menu sits under its button through CSS anchor positioning, which has
  been Baseline since 2026-01 (Safari 26).
- `focusgroup` gives the menu its arrow keys in Chromium. Safari and Firefox
  lack it, so `js/menu.js` adds the roles and keys itself when the browser
  doesn't have it.
- `closedby="any"` adds click-outside to close where it is supported. Safari
  lacks it, and `Esc` still closes the dialogs.

## Games are data plus pure functions

Each game is a module that exports its layout and pure functions over an
immutable state: `deal`, `canLift`, `canDrop`, `move`, `legalMoves`,
`autoMove`, `progress`, `score`, `isWon`, and, for a game with a stock,
`stockMove`. The engine, board, and solver work
with any module of that shape. Adding a game means writing one module and
listing it in `js/games/index.js`.

A state is never changed in place. A move builds a new state that shares the
piles it did not touch. This makes undo a stack of old states, and lets the
solver hold many positions at once, with no copying beyond the two piles a
move changes.

A card is an integer. With two decks, ids run to 103, and `id % 52` gives the
face. A pile stores a count of face-down cards instead of a flag per card,
because face-down cards are always at the bottom of a pile in these games.

## Stock moves are ordinary moves

A deal or a redeal is a `{ from, index, to }` move like any other, so undo,
saved games, and the solver need no special case.

- A deal moves the top cards of the stock to the waste, one, or three, or
  what is left. The cards turn over one at a time, so the top card of the
  stock ends up lowest of those dealt.
- A redeal moves the whole waste onto the empty stock, turned over as one, so
  the first card dealt is on top again.
- The number of redeals made is part of the state, as `state.redeals`. A game
  whose redeals are limited counts it in its position key; a game with
  unlimited redeals doesn't, because the count changes nothing about what
  can happen next.
- Each game's `stockMove(state)` gives the one move a tap on the stock makes.
  `canDrop` accepts a stock move only if it is that move, so a deal of one
  card in a deal-three game is illegal.
- The helpers live in `js/games/common.js`: `stockMove`, `isStockMove`, and
  `playStock`.
- A deal onto the tableau, as in Spider and Scorpion, is one move too:
  `{ from: stock, index, to: the first tableau pile }`, which the game's
  `move` spreads over the piles with `playTableauDeal`. A game that can't deal
  for a reason other than an empty stock says why in `stockRefusal`; Spider
  refuses while a pile is empty.

## Klondike versions are separate games

AisleRiot has four Klondike options: deal one with two redeals (its default),
deal three with unlimited redeals, deal one with no redeal, and deal one with
unlimited redeals. Here each is its own entry in the game list, built by one
factory in `js/games/klondike.js`.

- Each keeps its own statistics. A win with no redeal is a different feat from
  a win with unlimited redeals, and one win rate across them would mean
  nothing.
- Each has its own list of winnable deals, because the same deal can be
  winnable in one version and not another.
- A setting would have needed per-option keys in the statistics and the
  winnable-deal lists. Separate games need nothing new.
- Spider's suit options follow the same pattern, in `js/games/spider.js`,
  which also builds Spiderette. One-suit and two-suit Spider use 104 cards
  of fewer suits: the spades of eight decks, or the hearts and spades of
  four. Card ids still encode their face as `id % 52`; they only run higher.
  So the board makes one element for each card in the deal, not for every id
  up to a deck count, and the games no longer declare a deck count.

## Score is computed from the position

AisleRiot keeps a running score that each move adds to or takes from. Here,
`score(state)` computes the score from the position. Undo, redo, and a reloaded
game can't drift from the cards on the table.

## Undo works in steps

One undo takes back the player's move and the automatic foundation moves that
followed it, because that is what the player did in one action.

## Automatic moves are only the safe ones

- Forty Thieves: a card goes up automatically when both copies of the card one
  rank lower in its suit are already on foundations. At that point no card can
  need to build on it. Aces and twos always go up.
- Diamond Mine: the next diamond always goes up, because a diamond can't
  move anywhere else or hold a card. Starting the foundation is left to you,
  because the choice of first diamond decides the game.
- FreeCell and Yukon build in alternating colours, so only the two cards of
  the other colour one rank lower build on a card. A card goes up when both of
  those are on foundations. AisleRiot's FreeCell moves cards up sooner, with a
  rule that lets a card go up while a card that could build on it is still
  out. That doesn't fit the setting's promise, so the page doesn't use it.
- Baker's Dozen builds down in any suit, so a card goes up when all four cards
  of the rank below are on foundations.
- Golf has no automatic moves: every card the waste takes is your choice.
- Spider and Spiderette: a complete suit goes to a foundation as soon as it
  forms. Nothing builds on an ace and a king sits on nothing, so the suit
  can't help where it is. AisleRiot leaves this to a double-click.
- Scorpion has no foundations, so no automatic moves.
- Klondike uses the same rule as FreeCell and Yukon, for the waste and the
  tableau.
- Canfield uses the same rule, with ranks counted from the base: the base rank
  counts as an ace would. The reserve filling an empty pile isn't an automatic
  move. It is part of the rules, so it happens even with automatic moves
  turned off.

## Hints

Hints live in `js/advice.js` and work for any game. Each game supplies a
`progress` score: cards on foundations count most, then cards turned over,
then empty piles and same-suit runs.

- A hint is the move that most raises the score within two moves. Two,
  because some good moves cost something first: moving a card into an empty
  pile loses the pile but can free a card for a foundation. When the hint is
  the first half of such a pair, the next hint is the second half.
- If nothing pays off within two moves, the hint is the first move of the
  shortest series of moves that reaches real progress: a card to a
  foundation, or, in Diamond Mine, a card turned over. In Forty Thieves this
  comes before a suggestion to deal, because a deal can't be taken back in a
  real game.
- A hint never leads back to a position already reached in the deal. Without
  this rule, a hint could move cards onto a pile and the next hint move them
  back. Following hints on 300 deals of each game repeated no position.
- The search compares positions after the automatic moves, as the session
  stores them. Baker's Dozen showed why. A card can come down from a
  foundation there, and the first version of the search hinted a card down
  and back up in turn, or hinted taking down a 2 that the automatic moves put
  straight back. Each looked like a new position to a search that compared
  positions before the automatic moves. The search also counts a move as
  progress when automatic moves follow it, because they are foundation moves.
- Hints suggest a deal or redeal only when nothing else gets anywhere, and
  never one that leads back to a position already reached in the deal. That
  position means a whole pass through the stock changed nothing. With
  unlimited redeals, a hint would otherwise go round the stock for ever.
  Without automatic moves, the session stores positions before them, so
  both forms of the position are checked.
- Hints never use hidden cards. They never deal from the stock, and after a
  move that turns a card over, they look no further and make no automatic
  moves, since both would depend on that card. A test swaps face-down cards
  and checks that the hint doesn't change.

## Dead games

A first version reported "no moves left" only when there was no legal move at
all, and said so in the status line for 6 seconds. That missed the usual dead
end: plenty of legal moves, none of which gets anywhere. The page now proves
a game is dead and says so in a dialog with **Undo** and **New deal**. The
dialog shows once per dead end; after an undo brings the game back to life,
the next dead end shows it again.

- Diamond Mine has a quick rule for the common case: no diamond can go up, and
  every face-down card is under a diamond. The diamond the foundation needs
  is then face down under diamonds that are waiting for it. The rule uses only
  face-up cards.
- Otherwise, a breadth-first search tries every series of moves for one that
  ends in progress. It stops at a move that turns a card over, so it never
  needs a face-down card, and it runs only once the stock can neither deal
  nor redeal. A move that lets the stock deal again also counts as progress:
  Spider refuses to deal while a pile is empty, so filling that pile is a way
  forward. An earlier version left this out and called live Spider games
  dead. The search has a budget of 4,000 positions, about 70 ms at worst. If
  it runs out, the page says nothing: it calls a game dead only when it has
  proved it.
- Scorpion's progress is a card turned over or one more pair built in suit,
  since it has no foundations. Without the pairs, every game would be called
  dead once its face-down cards were all turned over.
- So a game with unlimited redeals, such as Canfield, is never reported dead
  while the stock or the waste holds a card. Proving it dead would mean
  following every order of play through every pass of the stock, and the
  page doesn't try.

## Double-clicks are detected from clicks, not `dblclick`

The browser's `dblclick` event counts a drag as a click, because the pointer
goes down and up on the same card element. A click on a card followed quickly
by a drag of that card fired a double-click on the card in its new pile, which
sent it to its "best place", often the pile it had come from. The drop looked
as if it had failed. The board now counts two clicks on the same card within
450 ms, and a drag resets the count.

## A drag ends where the window hears the release

The first board listened for pointer movement and release on the board, and
relied on pointer capture to route them there. When the card lost capture, the
board cancelled the drag. A screen recording on 2026-12-03 showed a drag over
a highlighted, legal pile that sent the cards back on release. Synthetic tests
reproduced that result in two ways: capture lost during the drag, and a
release outside the board.

The board now:

- Listens for movement, release, and `pointercancel` on the window, so losing
  capture doesn't end the drag.
- Drops on the highlighted pile if the release point finds no pile, because the
  highlight is what the player saw.
- Treats a mouse move with no button held as the release, for a release the
  page never heard.
- Logs `Drag cancelled: <reason>` or `Move rejected` to the console. The
  recording didn't show which path failed, so the log is there to name it if
  a drop fails again.

## Winnable deals come from a list built offline

**Winnable deals only** picks from `js/winnable.js`, a list of deal numbers
the solver has proved winnable. `make winnable` rebuilds it with
`tools/find-winnable.js`. The list is generated offline because proving a
Forty Thieves deal can take seconds, which is too slow at the moment you press
**New deal**.

- The solver sees face-down cards and the stock. A listed deal can be won,
  but a player who doesn't know where the cards are can still lose it.
- Each deal gets a fixed search budget. A deal the solver can't settle within
  it is skipped, so the list leaves out some winnable deals. It never includes
  an unwinnable one: the generator replays each solution against the rules
  before it lists the deal.
- Diamond Mine search runs once per choice of first diamond. Diamonds in one
  pile must go up top first, because a diamond can leave its pile only for
  the foundation. That rule rules out most first diamonds before any search.
  Most deals are settled at once; about 40% of the first 20 were winnable.
- Forty Thieves at a budget of 20,000 positions proved about 1 deal in 9 of
  the first 200. Most of the rest ran out of budget rather than being proved
  lost.
- Each game orders the solver's moves, best first, in `solverMoves`.
  `js/games/common.js` holds the shared part: no pointless moves, and one
  empty pile of each kind, since empty piles of a kind are interchangeable.
- FreeCell: trying a run that already sits on a card it builds on last took
  the solver from 8 to 17 of the first 20 deals at 20,000 positions, and from
  10 s to 2 s. Using AisleRiot's sooner automatic rule in the solver made no
  difference, so it isn't used.
- Baker's Dozen: the solver never takes a card back from a foundation. The
  same 7 of the first 20 deals were proved, 30% faster. The same ordering
  idea as FreeCell made it worse: 5 of 20.
- Golf is hard to settle: at 200,000 positions, 11 of the first 20 deals ran
  out of budget. The list is built at the usual budget.
- Klondike and Canfield: in the search, a play from the waste after some
  number of deals is one move, built by `stockPlays` in `js/games/common.js`.
  The solver runs the move's `steps` in order and lists them in the solution,
  so the solution still replays move by move. A deal only matters for the
  card it brings to the waste, so these moves replace deals in the search.
  On their own they changed little: 7 of the first 20 Klondike deals proved
  instead of 8.
- What made the difference in Klondike was cutting aimless tableau moves. The
  solver moves cards between tableau piles only to turn a card over, to empty
  a pile when a king could go into it, or to leave a card that can go to a
  foundation or take the waste's top card. Other moves only shuttle a run
  between two cards of the same rank. With the cut, the solver proves 10 or
  11 of the first 20 deals in the three versions with redeals, instead of 7
  or 8, in about two-thirds of the time.
- Klondike with no redeal proves 2 of the first 20 deals. At 100,000
  positions it still proves 2, and proves 8 lost, so the version is hard
  rather than the search weak. The list is built at the usual budget.
- Spider: the solver doesn't move a run that sits in suit on the card under
  it, except to a foundation, and moves a run that sits on the next rank up
  in another suit only onto a card of its own suit. Other such moves trade one
  seat for an equal one. With the cut, one-suit Spider proves all of the
  first 20 deals in 0.1 s.
- Two-suit Spider proved 1 of the first 20 deals depth first. The solver can
  also search best first, expanding the position with the highest `progress`
  score so far, which a game asks for with `solverSearch: 'best'`. Depth first
  commits to its early choices, and in Spider with more than one suit what
  lies under a poor early choice is too big to search to the end. Best first
  proves 9 of the first 40 two-suit deals. One-suit Spider stays depth first,
  which is faster there.
- Four-suit Spider and Spiderette proved none: 0 of 100 Spider deals and 0 of
  200 Spiderette deals, by either search, and none of 4 Spider deals at
  300,000 positions. A score that counted cards still in the stock made it
  worse. The search reaches the end of the stock with a dozen or more cards
  still face down. These two games set `winnableList: false`, so
  `make winnable` skips them, and the setting says that they deal any deal.
  Solving them needs a better solver, not a bigger budget.
- Scorpion: of the first 40 deals, the solver proves 1 winnable and 15 lost,
  depth first or best first. Over more deals the yield is better: the build
  needed 1,843 deals for 200.
- The generator stops a game after 5,000 deals, so a game whose deals are
  seldom winnable gets a shorter list instead of a build that never ends.
  Golf, the slowest, needed about 4,100 deals for 200. A first cap of 3,000
  cut Golf's list to 136 deals. At 400 deals and 30,000 positions, Golf
  reaches the cap with 285.
- `tools/find-winnable.js` takes game ids after its two numbers, to rebuild
  only those lists and keep the rest, because the whole build is slow: about
  40 minutes at 200 deals and 20,000 positions.
- The 2026-12-05 build, at 20,000 positions, needed this many deals to find
  200 winnable ones: Baker's Dozen 1143, Canfield 359, Diamond Mine 710, Forty
  Thieves 1725, FreeCell 238, Golf 4116, Klondike 340, Klondike (deal three)
  297, Klondike (no redeal) 1997, Klondike (unlimited redeals) 283, Scorpion
  1843, Spider (one suit) 204, Spider (two suits) 1302, and Yukon 378. It took
  about 41 minutes. The slowest were Spider (two suits) at 11 minutes and
  Klondike (no redeal) at 9.
- A later build, at 30,000 positions, needed this many deals to find 400
  winnable ones: Baker's Dozen 2041, Canfield 749, Diamond Mine 1352, Forty
  Thieves 3350, FreeCell 457, Klondike 641, Klondike (deal three) 581,
  Klondike (no redeal) 3546, Klondike (unlimited redeals) 541, Scorpion
  3453, Spider (one suit) 406, Spider (two suits) 2249, and Yukon 678. Golf
  stopped at the 5,000-deal cap with 285. Its time wasn't recorded.

## Deals are numbered

A seeded generator (mulberry32) shuffles the deck, so a deal number always
gives the same cards. That makes restart, a saved game, **Choose deal**, and
the winnable list work without storing card orders.

## Saved game and statistics in localStorage

The current game is saved after every move as its game, deal number, and list
of moves. On load, the page replays the moves through the rules, so a save
that a rule change has made illegal is dropped, not loaded into a broken
position. No data leaves the browser.

A deal counts as played from its first move. A played deal that ends without
a win, through a new deal, restart, or change of game, counts as a loss.

On iPadOS, the app on the Home Screen keeps its own storage, separate from
Safari's. A game or statistics from Safari don't carry over to the app. WebKit
doesn't apply its seven-day limit on script-written storage to Home Screen
apps. The page also asks for persistent storage, so the browser keeps the
data when the device runs low on space; nothing depends on the answer.

## Cards are positioned, not laid out

Every card is an absolutely positioned element that lives for the whole deal.
A render changes only each card's `translate`, so one CSS transition animates
moves, undo, and automatic moves. Tall tableau piles squeeze their spacing to
fit the window, the way a physical table runs out of room.

Layout columns can be fractional. FreeCell's top row has half a column
between the free cells and the foundations: with every pile full, eight
piles in an even row looked like one group. The tableau sits a quarter column
in, centred under the top row. The extra half column makes cards about 5%
smaller where the board's width sets their size, as on an iPad mini held
upright (74 px instead of 78 px).

## Winning: the cards fly off the table

When a deal is won, the cards leave the table one at a time, each tossed to
one side with a small hop, then falling and spinning off the bottom of the
board. The win dialog opens when the last card has gone.

- **The real cards move.** The board animates the existing card elements
  with `element.animate()`, on `translate` and `rotate` only, which the
  browser can run without laying out the page again. Nothing is drawn on a
  canvas, so card faces are drawn in one place only. Cards that bounce and
  leave trails were considered; the trails need a canvas and a second way to
  draw a card, and the look is that of the best-known solitaire game.
- **The path is arithmetic, kept apart.** `js/celebrate.js` works out each
  card's path as keyframes and has no access to the page, so the Node tests
  check it: each flight starts at the card, never rises above the board's top
  edge, which clips it, and ends a fifth of a card below the bottom edge, so a
  spinning card's corners don't show.
- **Order and timing.** The top card of each pile leaves first, then the next
  card down of each, so the piles empty together; this works wherever the
  cards end, such as Golf's waste pile. The cards leave over about 1.3
  seconds, so 52 and 104 cards take about the same time, and the whole
  celebration lasts about 2.5 seconds. It starts 600 ms after the winning
  move, which is how long that move's last card can take to land at the
  slowest automatic-move speed.
- **Skipping and reduced motion.** A tap or a key press ends every flight at
  once and opens the dialog. The key or tap also does what it would have
  done, such as N for a new deal. With reduced motion, there is no animation
  and the dialog opens at once. The celebration is under 5 seconds and can be
  skipped, so it needs no pause control (WCAG 2.2.2).
- **After the dialog.** **New deal** builds a new board, as before. **Close**
  cancels the flights, which puts the cards back on their piles. A new deal
  started during the celebration cancels the flights, and the old win's
  dialog doesn't open.

## Sound effects are generated, and off by default

**Sound effects** in Settings turns on sounds for cards landing, foundations,
deals, redeals, undo and redo, refused moves, a win, and a dead game.

- **Generated, not recorded.** `js/sound.js` works out each sound from noise
  and sine waves. Recordings would sound more like real cards, but they add
  binary files and licences to track. As with the win celebration, the
  arithmetic has no access to the page, so the Node tests check that no sound
  clips, or starts or ends with a click.
- **Off by default.** A game that was silent doesn't start to make noise after
  an update. There is no volume slider: the device has one. Turning the
  setting on plays a sample.
- **Timing.** A landing sound plays 60% of the way through the card's flight.
  Cards slow down as they arrive, so a sound at the end of the flight seems
  late. Card sounds vary a little in pitch and level, because a run of
  automatic moves repeats one sound every 110 ms at **Fast**.
- **Starting audio.** Browsers start audio only from a tap or a key press, and
  iOS can stop it again, for example for a phone call. Every tap therefore
  checks that audio is running. A sound held back for more than 300 ms is
  dropped, so held sounds don't all play at once. Audio stops while the page
  is hidden, to save power.
- **Ambient audio.** Where the browser has the Audio Session API, the game asks
  for the `ambient` type. It mixes with music from other apps instead of
  stopping it, and the silent switch mutes it.
- **A cancelled drag is silent.** The board can't tell cards dropped on the
  wrong pile from cards put back on purpose, so neither makes a sound.
- **Reduced motion doesn't affect sound.** It is a setting about movement. With
  no flight to wait for, sounds play at once.

## Automatic-move speed applies to automatic moves only

**Speed of automatic moves** in Settings slows the cards that move by
themselves. It doesn't slow the player's own moves, undo, or redo: those keep
the 180 ms flight, so a slow setting doesn't make the game feel sluggish.

- **Fast** is the original timing. Each card flies for 180 ms, and the next
  card leaves 110 ms after the last one left, before it lands. The overlap is
  what made a run of automatic moves hard to follow.
- **Medium** (320 ms flight) and **Slow** (500 ms flight) let each card land
  before the next one leaves.

`main.js` defines each speed as a flight time and a gap, from one card landing
to the next leaving. A negative gap means the cards overlap. The wait before
the first automatic move is counted from the player's card, which takes
180 ms, so a slow setting adds no dead pause after the player's move.

The board takes the flight time as a render option and sets it on the board
as `--fly-ms`, which the card transition reads. A card already in flight keeps
the duration it started with, so a slow render doesn't stretch a card that is
still moving. With reduced motion, cards don't animate and the setting has no
effect.

## Keyboard and screen readers

Each pile has a transparent button laid over it, with `pointer-events: none`.
The buttons take keyboard focus in pile order and carry an accessible name
that lists the pile's visible cards. A status line with `aria-live` reports
each move. Click-to-select and click-to-move give a way to play without
dragging.

## Touch first, sized for an iPad mini

The iPad mini's screen is 1133 by 744 points. The width limits the card size,
because Diamond Mine needs 13 columns and Forty Thieves 11:

| | Landscape | Portrait |
|---|---|---|
| Forty Thieves | 87 px cards | 57 px cards |
| Diamond Mine | 74 px cards | 48 px cards |

Both orientations work. Landscape gives larger cards, and portrait gives
smaller cards with room for long piles.

- **Toolbar.** On a touch screen, controls are at least 44 px (WCAG 2.5.5).
  Ten controls of that size don't fit in one row, and a second row would take
  height from the board. **Choose deal**, **Statistics**, and **Settings** are
  therefore in a **Menu** popover. The play buttons and **Rules** stay on the
  toolbar: the play buttons are used during play, and **Rules** is opened
  often enough that a menu in the way costs a tap each time.
- **The toolbar wraps in portrait.** In landscape, it fits in one row on an
  iPad mini. Held upright, the iPad mini is 744 px wide, and the toolbar needs
  about 800 px: the game list is as wide as its longest name, "Klondike
  (unlimited redeals)". **Rules** and **Menu** then wrap to a second row. The
  second row costs no card size: in portrait, the board's width sets the card
  size, and the board has height to spare. `field-sizing: content` would size
  the list to the chosen game, but the three longest Klondike names would
  still wrap, and the play buttons would shift whenever the game changes.
- **Fanned piles.** On a touch screen, face-up cards in a fanned pile are at
  least 32 px apart, so a fingertip can pick a card from the middle of a run.
  At a quarter of a card's height, portrait Forty Thieves would give 19 px. At
  32 px, a sliver of a card's centre symbol shows below its index. A pile too
  long for the table squeezes its face-down cards first, to a sliver each,
  because nobody picks a face-down card. Its face-up cards squeeze only after
  that.
- **Safe areas.** The page draws under the home indicator, and beside the
  notch on a phone on its side (`viewport-fit=cover`). The toolbar and status
  line are padded by the safe-area insets. The status bar is opaque: see
  **The status bar is opaque** under **Phones**.
- **No accidental gestures.** `touch-action: manipulation` stops double-tap
  zoom, which would also delay every tap. The board keeps
  `touch-action: none`. Safari's long-press menu is off on the board, and
  `overscroll-behavior: none` stops the page from bouncing.
- **Hover only where it exists.** Hover styles are inside
  `@media (hover: hover)`. On a touch screen, `:hover` stays on the last
  button tapped.

## Phones

On an iPhone held upright (393 points wide), the 13 columns of Diamond Mine
and Baker's Dozen fit only at 25 px a card. The board doesn't size cards below
36 px, so the columns ran off both edges. Spider (10 columns) and Forty
Thieves (11) overflowed too. The games with 7 or 8 columns already fit, at
39 to 47 px.

- **Two bands.** Each of the four wide games has a second layout,
  `layout.narrow`, that splits its tableau into two bands, one above the
  other, 7 columns wide. A band layout gives the positions only; each pile
  keeps its kind, fan, and mark from the game's own layout. The rest of the
  code reads only kinds from a layout, so the rules, hints, and solver don't
  know which layout is showing.
- **The board chooses the layout by card size.** It measures both layouts on
  every render and uses the one that gives larger cards, with no media query.
  Rotating the device switches layouts on the next render, which the resize
  already triggers. On a phone held upright the bands win, at about 47 px
  cards instead of 25. On a phone on its side the single row wins. On an iPad
  mini held upright the bands also win: Diamond Mine's cards grow from 48 px
  to about 88 px, with less height for each pile.
- **Each band has its own floor.** A fanned pile squeezes to fit the space
  above the band below it, not the bottom of the board.
- **Alternatives considered.** Asking the player to rotate the phone was the
  least work, but the wide games then can't be played upright. Fitting all 13
  columns at about 28 px with a larger corner index keeps one layout, but the
  cards are well under the 44 px touch size. iOS ignores the manifest's
  `orientation`, so the page can't lock the phone to landscape.
- **Spider's foundations overlap.** Spider's eight foundations sit beside the
  stock, each 0.64 of a column from the last. A foundation holds a finished
  suit, and only its king's corner needs to show.
- **Small cards get a larger index and a simpler face.** The corner index is
  usually a fifth of the card's width, which is 9 px on a 47 px card. On cards
  under 60 px wide, which in practice means a phone, the index is 18 px. The
  first try, a 12 px floor, was legible but still small on the phone. At
  18 px, the two indexes and the centre symbol don't fit on the card, so the
  foot index goes and the centre symbol sits below the top index. A fanned
  pile shows only the top of each card, so the foot index added little.
  Face-up cards in a pile are always at least the index's height apart.
  Larger cards keep the usual face: an 18 px floor on all cards would also
  have changed the iPad mini's 74 px cards.
- **A floor on the row gap.** The gap between rows is at least 22 px, so the
  count under a stock doesn't overlap the row below. This changes only cards
  under about 75 px wide.
- **A one-row toolbar.** Below 600 px wide, or 500 px high, **New deal**,
  **Restart**, **Redo**, and **Rules** move into **Menu**, and the toolbar
  keeps the game list, **Undo**, **Hint**, and **Menu** on one row. The play
  buttons in the menu click their hidden toolbar buttons, so each action has
  one handler, and they copy the toolbar buttons' disabled state. The iPad
  mini held upright (744 px) keeps the full toolbar on two rows, for the
  reasons in the toolbar notes above. A phone on its side is about 850 px
  wide but short, so the height test gives it the one-row toolbar.
- **Messages share the counts' line.** On a phone held upright, the deal,
  score, moves, and time take one line, and a message shows in their place
  until `main.js` clears it, 4 seconds later. The update notice takes the
  same place and wins over both. The stylesheet does this with `:has()`, so
  no script decides what shows. A first version reserved a second line for
  messages; it was empty most of the time and made the status line too tall.
  A message too long for one line still grows the status line, and the board
  with it, until the message clears.
- **The status bar is opaque.** The Home Screen app first drew under the
  status bar (`black-translucent`). On a recent iOS, that blurred the upper
  half of the toolbar, and the window was shorter than the screen by the top
  safe-area inset (59 points on an iPhone 15), which left an empty band below
  the status line. WebKit bug reports describe both: iOS blurs content under
  the status bar, and with `black-translucent` it can size the window short by
  that inset ([313800](https://bugs.webkit.org/show_bug.cgi?id=313800),
  [336512](https://bugs.webkit.org/show_bug.cgi?id=336512)). With
  `apple-mobile-web-app-status-bar-style` set to `black`, the app starts below
  the status bar. iOS reads this setting when the icon is added to the Home
  Screen, so the app has to be removed and added again to pick it up
  ([316008](https://bugs.webkit.org/show_bug.cgi?id=316008)).
- **Two wrong fixes, undone.** Before the screenshots showed that the blur
  followed the screen position, I took it for a fault of the native game
  list and drew the list with `appearance: none`. The blur was in the status
  bar's zone, where only the list sat at the time, so the list is native
  again. I also took the empty band for a `100dvh` fault and sized the body
  with `position: fixed; inset: 0`. That alone didn't remove the band. The
  body keeps it, because the same bug reports say viewport units can be wrong
  in a Home Screen app.

As of 2026-12-20, the layouts, toolbar, and status line were checked in Safari
on the iOS 17.5 simulator (iPhone 15, 393 points wide) and in Chrome frames of
phone size. The status bar change can only be checked in the Home Screen app
on a newer iOS, which this machine can't run.

## Offline play

The game is a Progressive Web App (PWA): you add it to the Home Screen, and
it plays with no connection. A service worker, `sw.js`, caches every file of
the site when it installs. After that, every file comes from the cache first,
and the network is used only for a file the cache doesn't hold.

The sudoku project (`~/dev/games/sudoku`) fetches from the network first and
falls back to the cache. That suits sudoku, which has an API. This game has no server logic and mostly runs
offline, so cache-first is the better fit:

- A start on a slow or captive network is instant, with no network timeout to
  wait out.
- Every file comes from one release, so a new `main.js` can't run against an
  old `board.js`.

The cost is that a release reaches the player only when `sw.js` changes,
because the browser compares the bytes of `sw.js` to decide whether a new
release exists. To make that automatic, `make release` runs `tools/stamp.go`
on the copy in `dist/site/`. The tool writes two values into that copy of
`sw.js`:

- `VERSION`, a hash of every file in the site, including `sw.js` as it is
  before stamping. Any change to any file is a new version, and the cache is
  named after it.
- `FILES`, the list of files to cache, read from the directory. A new module
  can't be left out of the cache by mistake.

The myword project bumps its cache name by hand, and its notes call that a
risk. The stamp removes the risk. In the repository, `VERSION` stays `'dev'`. A dev worker
caches nothing and answers no requests, so `make run` always serves the files
on disk.

- **The page is cached as `./`, not `index.html`.** Both the local server and
  nitro answer `/index.html` with a redirect to `./`. Chrome refuses a
  redirected response from a service worker as the answer to a navigation,
  and the first test build failed to load that way.
- **Updates.** A new worker takes over as soon as it has cached its files.
  The open page loaded all its modules at startup, so it keeps running the
  old release, and it shows **A new version is ready** with a **Reload**
  button. Reloading is safe because the game is saved after every move;
  **Reload** saves once more to keep the clock. An app on the Home Screen can
  stay in the background for days without loading the page again, so the
  page also checks for a new worker each time the app comes back into view.
- **HTTPS.** Browsers run service workers only on a secure origin or on
  `localhost`. The iPad can install the app only from the hosted site, not
  from `make run` on the Mac over the local network.
- **Icons.** iPadOS ignores SVG icons on the Home Screen, so `make icons`
  renders PNGs from `icons/icon.svg` with `sips`, which ships with macOS. The
  PNGs are committed, and neither the build nor the server needs the tool.
  The SVG is full-bleed, with the cards inside the central 80% circle, so one
  image serves as the plain icon, the maskable icon, and the Apple touch icon.

To try offline play on the Mac, run `make run-release`, open
<http://127.0.0.1:8081/>, stop the server, and reload. The release build has
its own port, so its worker and cache don't mix with the dev worker on 8080.

## Local server

`tools/serve.go` serves the directory for `make run`. It is one standard
library file and needs no `go.mod`. It sets `Cache-Control: no-cache` on
every response: the modules import each other by plain URL, so a cached
module could run against a newer one after an edit. The file server sends
`Last-Modified`, so each check is a 304.

`tools/serve.go` and `tools/stamp.go` each carry `//go:build ignore`. Both
are `package main` in one directory with no `go.mod`, which editors report as
`main` declared twice. `go run`, `go build`, and `go vet` still build a file
named on the command line.

`make release` deletes `dist/site/` and builds it again. A `make run-release`
server that is still running keeps serving the deleted directory, so restart
it after a release.

## Hosting

The site runs at <https://cards.hammond.zone/> on the usual linux/arm64
server, behind Nginx Proxy Manager, which terminates TLS. It went live on
2026-12-20. This follows the house standard for static sites: nitro on
distroless.

- The `Dockerfile` installs a pinned nitro release and runs `make release` in
  the build stage, so the deployed site is built the same way as a local
  release. The image holds nitro and `dist/site/` and nothing else.
- nitro serves every file as `Cache-Control: no-cache` with `Last-Modified`.
  That suits this site: the files have plain URLs, the browser checks `sw.js`
  for changes on its own, and the service worker caches by release.
- The container joins the shared `blobbyboo` network and publishes no ports,
  as sudoku does.
- The proxy host has **Cache Assets** off. That option caches `.js`, `.css`,
  and image files in the proxy and overrides the site's `Cache-Control`. The
  site depends on every file revalidating: `sw.js` decides when a release
  reaches the player, and the modules import each other by plain URL.
