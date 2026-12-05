//go:build ignore

// Command stamp prepares a copy of the site for release: it writes the version
// and the file list into the copy's sw.js, the service worker.
//
// The service worker serves every file from its cache, so a release reaches
// players only when sw.js changes. Stamp sets VERSION to a hash of every file
// in the site, so any change to any file changes sw.js. It sets FILES to the
// list of those files, which the worker caches at install, so the list can't
// fall out of step with the files on disk.
//
// Stamp edits the copy, never the repository: the sw.js in the repository
// stays a dev worker that caches nothing. `make release` runs it on dist/site.
//
// It uses only the standard library and needs no go.mod:
//
//	go run tools/stamp.go dist/site
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// The two lines of sw.js that stamp replaces. Each must occur exactly once.
const (
	versionLine = "const VERSION = 'dev';"
	filesLine   = "const FILES = [];"
)

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: go run tools/stamp.go <site-dir>")
		os.Exit(2)
	}
	version, err := stamp(os.Args[1])
	if err != nil {
		fmt.Fprintln(os.Stderr, "stamp:", err)
		os.Exit(1)
	}
	fmt.Println("stamped sw.js with version", version)
}

func stamp(dir string) (string, error) {
	site := os.DirFS(dir)
	files, err := siteFiles(site)
	if err != nil {
		return "", err
	}

	// The hash covers each path and its contents, sw.js included as it is
	// before stamping, so a change to the worker alone is a new version too.
	// The path counts, so a rename is a new version.
	h := sha256.New()
	for _, name := range files {
		data, err := fs.ReadFile(site, name)
		if err != nil {
			return "", err
		}
		fmt.Fprintf(h, "%s\x00%d\x00", name, len(data))
		h.Write(data)
	}
	version := hex.EncodeToString(h.Sum(nil))[:12]

	// The list of URLs to cache. The browser fetches sw.js for itself, so
	// the worker doesn't cache it. The page goes in as "./", not
	// "index.html": the server answers /index.html with a redirect to ./,
	// and a browser refuses a redirected response from a service worker as
	// the answer to a navigation.
	var urls []string
	for _, name := range files {
		switch name {
		case "sw.js":
		case "index.html":
			urls = append(urls, "./")
		default:
			urls = append(urls, name)
		}
	}
	list, err := json.Marshal(urls)
	if err != nil {
		return "", err
	}

	swPath := filepath.Join(dir, "sw.js")
	sw, err := os.ReadFile(swPath)
	if err != nil {
		return "", err
	}
	out := string(sw)
	for _, r := range []struct{ old, new string }{
		{versionLine, fmt.Sprintf("const VERSION = '%s';", version)},
		{filesLine, fmt.Sprintf("const FILES = %s;", list)},
	} {
		if n := strings.Count(out, r.old); n != 1 {
			return "", fmt.Errorf("%s: want the line %q once, found it %d times (already stamped?)", swPath, r.old, n)
		}
		out = strings.Replace(out, r.old, r.new, 1)
	}
	if err := os.WriteFile(swPath, []byte(out), 0o644); err != nil {
		return "", err
	}
	return version, nil
}

// siteFiles lists the site's files as slash-separated paths relative to the
// site, sorted. It leaves out dotfiles such as .DS_Store.
func siteFiles(site fs.FS) ([]string, error) {
	var files []string
	err := fs.WalkDir(site, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if strings.HasPrefix(d.Name(), ".") && name != "." {
			if d.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if d.Type().IsRegular() {
			files = append(files, name)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	for _, want := range []string{"index.html", "sw.js"} {
		if !slices.Contains(files, want) {
			return nil, fmt.Errorf("no %s in the site", want)
		}
	}
	slices.Sort(files)
	return files, nil
}
