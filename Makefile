# Solitaire: a static web page (HTML, CSS, ES modules) with no build step.
# Node runs the tests and the winnable-deal generator. Go builds the local
# server, which is stdlib only and needs no go.mod.

# Build output goes in bin/ and dist/, never the repository root: `clean`
# removes its targets recursively.
BIN  := bin
DIST := dist
ADDR := 127.0.0.1:8080

# What a web server needs to serve. Tests, tools, and docs stay out.
SITE := index.html css js

.PHONY: build test run release clean winnable docker-build deploy logs

build: ## build the local server for this machine
	go build -trimpath -o $(BIN)/serve tools/serve.go

test: ## vet the server, then run the rule, session, and solver tests
	go vet tools/serve.go
	node --test 'test/*.test.js'

run: build ## serve the game on http://127.0.0.1:8080/
	$(BIN)/serve -addr $(ADDR) -dir .

# The site is static, so a release is a copy of the files a server serves.
release: ## copy the servable files into dist/site/
	rm -rf $(DIST)/site
	mkdir -p $(DIST)/site
	cp -R $(SITE) $(DIST)/site/

clean: ## remove build output
	rm -rf $(BIN) $(DIST)

# Regenerates js/winnable.js. It takes several minutes: most of the time is
# spent on Forty Thieves deals the solver can't settle within its budget.
# Arguments: deals per game, then the solver's node budget per deal.
winnable: ## rebuild the list of proven-winnable deals
	node tools/find-winnable.js 200 20000

# Not set up yet: hosting is an open question in DESIGN-DECISIONS.md.
docker-build deploy logs:
	@echo "$@: no deployment is set up yet. See 'Hosting' in DESIGN-DECISIONS.md." >&2
	@exit 1
