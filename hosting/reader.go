package hosting

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net"
	"net/http"
	"path"
	"strings"
	"time"
)

func Reader(origin Origin, database *sql.DB) http.Handler {
	requests := make(chan struct{}, 24)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'")
		host := strings.ToLower(r.Host)
		if hostname, _, err := net.SplitHostPort(host); err == nil {
			host = hostname
		}
		key := origin.KeyForHost(host)
		if key == "" && (host != origin.domain || r.URL.Path != "/up") {
			http.NotFound(w, r)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		select {
		case requests <- struct{}{}:
			defer func() { <-requests }()
		default:
			http.Error(w, "Hosting busy", http.StatusServiceUnavailable)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		if key == "" {
			if err := database.PingContext(ctx); err != nil {
				http.Error(w, "Hosting unavailable", http.StatusServiceUnavailable)
				return
			}
			w.WriteHeader(http.StatusOK)
			return
		}
		serveAsset(w, r.WithContext(ctx), database, key)
	})
}

func serveAsset(w http.ResponseWriter, r *http.Request, database *sql.DB, key string) {
	name := strings.TrimPrefix(r.URL.Path, "/")
	if r.URL.Path != "/" && !validPath(strings.TrimSuffix(name, "/")) {
		http.NotFound(w, r)
		return
	}
	index := ""
	if name == "" {
		name = "index.html"
	} else if path.Ext(strings.TrimSuffix(name, "/")) == "" || strings.HasSuffix(name, "/") {
		index = strings.TrimSuffix(name, "/") + "/index.html"
	}
	fallback := path.Ext(strings.TrimSuffix(name, "/")) == "" && strings.Contains(r.Header.Get("Accept"), "text/html")
	var filename, contentType string
	var content []byte
	var revision int64
	err := database.QueryRowContext(r.Context(), `SELECT path, media_type, content, revision FROM published_site_assets
WHERE site_key = $1 AND (path = $2 OR path = $3 OR ($4 AND spa AND path = 'index.html'))
ORDER BY CASE WHEN path = $2 THEN 0 WHEN path = $3 THEN 1 ELSE 2 END LIMIT 1`, key, name, index, fallback).
		Scan(&filename, &contentType, &content, &revision)
	if errors.Is(err, sql.ErrNoRows) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		http.Error(w, "Hosting unavailable", http.StatusServiceUnavailable)
		return
	}
	if filename == index && !strings.HasSuffix(r.URL.Path, "/") {
		target := *r.URL
		target.Path += "/"
		target.RawPath = ""
		http.Redirect(w, r, target.RequestURI(), http.StatusTemporaryRedirect)
		return
	}
	w.Header().Set("ETag", fmt.Sprintf(`"%s-%d"`, key, revision))
	w.Header().Set("Content-Type", contentType)
	http.ServeContent(w, r, filename, time.Time{}, bytes.NewReader(content))
}
