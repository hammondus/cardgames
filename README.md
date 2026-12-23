# Solitaire

Baker's Dozen, Canfield, Diamond Mine, Forty Thieves, FreeCell, Golf,
Klondike, Scorpion, Spider, Spiderette, and Yukon in the browser, with the
rules of GNOME AisleRiot. Klondike comes in four versions, which differ in how
the stock deals, and Spider in three, with four, two, or one suit. There are
no dependencies. The game installs as an app and plays offline.

## Play on an iPad or iPhone

To install the game as an app:

1. In Safari, open <https://cards.hammond.zone/>.
2. Tap **Share**, then **Add to Home Screen**.
3. Open **Solitaire** from the Home Screen.

The first visit caches the whole game. After that, it plays with no
connection. When a new release is out, the status line shows
**A new version is ready**; tap **Reload** to use it. Your game is kept.

The app on the Home Screen keeps its own saved game and statistics, separate
from Safari's.

If you added the app before 2026-12-20, remove it from the Home Screen and add
it again. iOS reads how the app draws around the status bar only when the app
is added. Removing the app deletes its saved game and statistics.

## Play on this machine

To play on this machine, run:

```sh
make run
```

Then open <http://127.0.0.1:8080/>. The page needs Go to build the local
server, and a current Safari, Chrome, or Firefox to play.

**Rules** in the toolbar explains each game and the controls. To turn on sound
effects, open **Menu**, then **Settings**.

## Develop

| Command | What it does |
|---|---|
| `make test` | Runs the rule, session, and solver tests (Node's built-in runner). |
| `make winnable` | Rebuilds `js/winnable.js`, the list of proven-winnable deals. It takes about 40 minutes; `tools/find-winnable.js` can rebuild single games. |
| `make release` | Copies the files a web server needs into `dist/site/`, and stamps the service worker with a version and the list of files to cache. |
| `make run-release` | Serves the release on <http://127.0.0.1:8081/>, to try offline play. |
| `make icons` | Renders the PNG icons from `icons/icon.svg` (macOS). |
| `make deploy` | On the server: pulls, rebuilds the image, and restarts the container. |

## Deploy

The site runs as a Docker container on the server, behind Nginx Proxy Manager,
which terminates TLS. For why, see **Hosting** in `DESIGN-DECISIONS.md`.

1. If `cards.hammond.zone` has no DNS record, add one that points at the
   server.
2. On the server, clone <https://github.com/hammondus/cardgames> and change
   into its directory.
3. Run `make deploy`.
4. In Nginx Proxy Manager, add a proxy host for `cards.hammond.zone` that
   forwards to `cardgames` on port `8080` over `http`. Request an SSL
   certificate, and turn on **Force SSL**.
5. In the same proxy host, leave **Cache Assets** off. That option makes the
   proxy cache `.js`, `.css`, and image files and replace the site's
   `Cache-Control`, so players could get a stale `sw.js` or a mix of old and
   new modules.

To release a change, push it to GitHub, then run `make deploy` on the server.

## Layout

| Path | Contents |
|---|---|
| `index.html`, `css/style.css` | The page and its styles. |
| `manifest.webmanifest`, `icons/` | What the Home Screen app is called and its icon. |
| `sw.js`, `js/offline.js` | The service worker that caches the game for offline play, and its registration. |
| `js/menu.js` | The **Menu** popup. |
| `js/cards.js` | Cards, the seeded shuffle, and pile helpers. |
| `js/games/` | One module per game: layout, rules, hints, and scoring. `common.js` holds the rule and solver helpers several games share. |
| `js/engine.js` | A deal in play: moves, undo, redo, and saving. |
| `js/advice.js` | Hints and dead-game detection, for any game. |
| `js/board.js` | Drawing the table, and pointer and keyboard input. |
| `js/main.js` | The toolbar, dialogs, status line, and settings. |
| `js/solver.js` | The search that proves deals winnable. |
| `js/celebrate.js` | The paths the cards take off the table when you win. |
| `js/sound.js` | The sound effects: how each one is generated, and playing them. |
| `tools/` | The local server, the service-worker stamp, and the winnable-deal generator. |
| `Dockerfile`, `compose.yaml` | The deployed site: nitro on distroless, behind Nginx Proxy Manager. |
| `test/` | Tests: `games.test.js` runs on every game, and each game added later has its own file of rule tests. |

To add a game, write a module with the same shape as the others in
`js/games/`, list it in `js/games/index.js`, add a solvable deal for it to
`SOLVABLE` in `test/games.test.js`, and add a file of rule tests.
`DESIGN-DECISIONS.md` explains the choices behind this layout.
