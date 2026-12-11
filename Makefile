# Solitaire: a static web page (HTML, CSS, ES modules) with no build step,
# installable as an offline app. Node runs the tests and the winnable-deal
# generator. Go builds the local server and stamps the service worker; both
# tools are stdlib only and need no go.mod.

# Build output goes in bin/ and dist/, never the repository root: `clean`
# removes its targets recursively.
BIN  := bin
DIST := dist
ADDR := 127.0.0.1:8080
# A second origin for the release build, so its service worker and cache
# don't mix with the dev worker on ADDR.
RELEASE_ADDR := 127.0.0.1:8081
SERVICE := cardgames

# What a web server needs to serve. Tests, tools, and docs stay out.
SITE := index.html manifest.webmanifest sw.js css js icons

# Icon sizes: 180 is the Apple touch icon; 192 and 512 are for the manifest.
ICON_SIZES := 180 192 512

.PHONY: build test run release run-release icons clean winnable docker-build deploy logs

build: ## build the local server for this machine
	go build -trimpath -o $(BIN)/serve tools/serve.go

test: ## vet the tools, then run the rule, session, and solver tests
	go vet tools/serve.go
	go vet tools/stamp.go
	node --test 'test/*.test.js'

run: build ## serve the game from the repository on http://127.0.0.1:8080/
	$(BIN)/serve -addr $(ADDR) -dir .

# The site is static, so a release is a copy of the files a server serves,
# with the service worker stamped with a version and its file list. The
# Dockerfile runs this target too, so the deployed site is built the same way.
release: ## copy the servable files into dist/site/ and stamp sw.js
	rm -rf $(DIST)/site
	mkdir -p $(DIST)/site
	cp -R $(SITE) $(DIST)/site/
	find $(DIST)/site -name '.*' -type f -delete # .DS_Store and the like
	go run tools/stamp.go $(DIST)/site

# To try offline play on this machine, open the page, stop the server, and
# reload. Service workers run on localhost without HTTPS.
run-release: build release ## serve the stamped release on http://127.0.0.1:8081/
	$(BIN)/serve -addr $(RELEASE_ADDR) -dir $(DIST)/site

# Renders the PNG icons from icons/icon.svg with sips, which ships with macOS.
# The PNGs are committed, so only a change to the SVG needs this.
icons: ## render the PNG icons from icons/icon.svg (macOS)
	sips -s format png icons/icon.svg -z 180 180 --out icons/apple-touch-icon.png
	sips -s format png icons/icon.svg -z 192 192 --out icons/icon-192.png
	sips -s format png icons/icon.svg -z 512 512 --out icons/icon-512.png

clean: ## remove build output
	rm -rf $(BIN) $(DIST)

# Regenerates js/winnable.js. Most of the time goes on deals the solver can't
# settle within its budget. At 200 deals and 20,000 nodes the build took about
# 40 minutes; the time at the current settings hasn't been measured. To
# rebuild some games only, run `node tools/find-winnable.js 400 30000 <game id> ...`.
# Arguments: deals per game, then the solver's node budget per deal.
winnable: ## rebuild the list of proven-winnable deals
	node tools/find-winnable.js 400 30000

docker-build: ## check that the image builds
	docker compose build --pull

deploy: ## on the server: pull, rebuild, and restart
	git pull
	docker compose build --pull
	docker compose up -d

logs: ## follow the server's logs
	docker compose logs -f $(SERVICE)
