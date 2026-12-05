//go:build ignore

// Command serve serves the game from this directory for local play and
// development.
//
// The page loads its JavaScript as ES modules, and browsers refuse to load
// modules from file:// URLs, so the page needs an HTTP server. This one sets
// Cache-Control: no-cache on every response: the modules import each other by
// plain URL, so a cached sibling would pair new code with old after an edit.
// The file server sends Last-Modified, so each revalidation is a 304.
//
// It uses only the standard library and needs no go.mod:
//
//	go run tools/serve.go -addr 127.0.0.1:8080
package main

import (
	"flag"
	"log"
	"net/http"
	"os"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:8080", "listen address")
	dir := flag.String("dir", ".", "directory to serve")
	flag.Parse()

	// os.Root keeps requests inside dir, including through symlinks.
	root, err := os.OpenRoot(*dir)
	if err != nil {
		log.Fatal(err)
	}
	files := http.FileServerFS(root.FS())

	mux := http.NewServeMux()
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		files.ServeHTTP(w, r)
	})

	log.Printf("serving %s on http://%s/", *dir, *addr)
	log.Fatal(http.ListenAndServe(*addr, mux))
}
