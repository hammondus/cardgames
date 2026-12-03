# Solitaire

Diamond Mine and Forty Thieves in the browser, with the rules of GNOME
AisleRiot. There are no dependencies.

## Play

To play on this machine, run:

```sh
make run
```

Then open <http://127.0.0.1:8080/>. The page needs Go to build the local
server, and a current Safari, Chrome, or Firefox to play.

**Rules** in the toolbar explains each game and the controls.

## Develop

| Command | What it does |
|---|---|
| `make test` | Runs the rule, session, and solver tests (Node's built-in runner). |
| `make winnable` | Rebuilds `js/winnable.js`, the list of proven-winnable deals. It takes several minutes. |
| `make release` | Copies the files a web server needs into `dist/site/`. |

## Layout

| Path | Contents |
|---|---|
| `index.html`, `css/style.css` | The page and its styles. |
| `js/cards.js` | Cards, the seeded shuffle, and pile helpers. |
| `js/games/` | One module per game: layout, rules, hints, and scoring. |
| `js/engine.js` | A deal in play: moves, undo, redo, and saving. |
| `js/advice.js` | Hints and dead-game detection, for any game. |
| `js/board.js` | Drawing the table, and pointer and keyboard input. |
| `js/main.js` | The toolbar, dialogs, status line, and settings. |
| `js/solver.js` | The search that proves deals winnable. |
| `tools/` | The local server and the winnable-deal generator. |
| `test/` | Tests. |

To add a game, write a module with the same shape as the two in `js/games/`
and list it in `js/games/index.js`. `DESIGN-DECISIONS.md` explains the
choices behind this layout.
