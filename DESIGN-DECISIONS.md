# Design decisions

This file records choices where another route was reasonable, and why this
one was taken.

## Scope: game play, not a copy of AisleRiot

The rules of each game match GNOME AisleRiot's, which were checked against
AisleRiot's help pages and Scheme rule files on 2026-12-03. Nothing else comes
from AisleRiot: not the code, card art, layout, names, or help text. The card
faces, table, and wording are original.

Rule details confirmed from AisleRiot's rule files:

- Diamond Mine: the foundation starts with any diamond and wraps from king to
  ace. Nothing builds on a diamond, and diamonds go only to the foundation.
  Score is the face value of each diamond, plus 3 for each tableau pile sorted
  king to ace in one suit. The maximum is 100.
- Forty Thieves: a same-suit run moves as a unit if it is at most 2^e cards,
  where e is the number of empty tableau piles other than the destination.
  A run can go straight to a foundation. Score is 5 per foundation card, plus
  60 per complete foundation. The maximum is 1000.

## Web page, split into HTML, CSS, and ES modules

You chose a web stack, split into separate files. The JavaScript is ES
modules with no bundler and no dependencies, so every file the browser runs
is a file in this repository.

Browsers refuse to load ES modules from `file://` URLs, so the page needs an
HTTP server, even locally. `make run` starts one. Classic scripts would open
from Finder, but the rules would then share one global namespace, and Node
could not import them for tests.

## Browser support

The page targets current Safari, Chrome, and Firefox. The dialogs open with
invoker commands (`command` and `commandfor`), which are Baseline since
2025-12 (Safari 26.2). There is no polyfill: on an older browser, the
**Choose deal**, **Statistics**, **Settings**, and **Rules** buttons do
nothing, and play still works. `closedby="any"` adds click-outside to close
where it is supported; Safari lacks it, and `Esc` still closes the dialogs.

## Games are data plus pure functions

Each game is a module that exports its layout and pure functions over an
immutable state: `deal`, `canLift`, `canDrop`, `move`, `legalMoves`,
`autoMove`, `hint`, `score`, and `isWon`. The engine, board, and solver work
with any module of that shape. Adding a game means writing one module and
listing it in `js/games/index.js`.

A state is never changed in place. A move builds a new state that shares the
piles it did not touch. This makes undo a stack of old states, and lets the
solver hold many positions at once, with no copying beyond the two piles a
move changes.

A card is an integer. With two decks, ids run to 103, and `id % 52` gives the
face. A pile stores a count of face-down cards instead of a flag per card,
because face-down cards are always at the bottom of a pile in these games.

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
  needs a face-down card, and in Forty Thieves it runs only once the stock is
  empty. The search has a budget of 4,000 positions, about 70 ms at worst. If
  it runs out, the page says nothing: it calls a game dead only when it has
  proved it.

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

## Cards are positioned, not laid out

Every card is an absolutely positioned element that lives for the whole deal.
A render changes only each card's `translate`, so one CSS transition animates
moves, undo, and automatic moves. Tall tableau piles squeeze their spacing to
fit the window, the way a physical table runs out of room.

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

## Local server

`tools/serve.go` serves the directory for `make run`. It is one standard
library file and needs no `go.mod`. It sets `Cache-Control: no-cache` on
every response: the modules import each other by plain URL, so a cached
module could run against a newer one after an edit. The file server sends
`Last-Modified`, so each check is a 304.

## Hosting

Open question. The page runs locally with `make run`. If you want it on your
server, the house standard for static sites is nitro on distroless. The
`docker-build`, `deploy`, and `logs` targets exit with a message until that
is decided.
