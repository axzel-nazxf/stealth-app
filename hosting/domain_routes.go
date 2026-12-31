package hosting

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/http/httputil"
	"net/url"
	"time"
)

// Routes never resolve customer-controlled hostnames. Both destinations are local.
func DomainRoutes(sites, apps Origin, database *sql.DB, next http.Handler) http.Handler {
	alias := sites
	alias.prefix = "route-"
	slots := make(chan struct{}, 16)
	transport := &http.Transport{ResponseHeaderTimeout: 9 * time.Second, MaxResponseHeaderBytes: 16 << 10, DisableCompression: true, IdleConnTimeout: 30 * time.Second}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u := url.URL{Host: r.Host}
		host := u.Hostname()
		if sites.KeyForHost(host) != "" {
			next.ServeHTTP(w, r)
			return
		}
		key := alias.KeyForHost(host)
		label := sites.NameForHost(host)
		if key == "" && label == "" {
			next.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.Method == "CONNECT" || r.Header.Get("Upgrade") != "" {
			http.Error(w, "Unsupported request", 405)
			return
		}
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			http.Error(w, "Hosting busy", 503)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 14*time.Second)
		defer cancel()
		var kind, resource string
		var err error
		if key != "" {
			err = database.QueryRowContext(ctx, "SELECT target,resource FROM published_domain_routes WHERE challenge=$1", key).Scan(&kind, &resource)
		} else {
			err = database.QueryRowContext(ctx, "SELECT target,resource FROM published_managed_subdomains WHERE label=$1", label).Scan(&kind, &resource)
		}
		if errors.Is(err, sql.ErrNoRows) {
			http.NotFound(w, r)
			return
		}
		if err != nil || !siteKey.MatchString(resource) {
			http.Error(w, "Route unavailable", 503)
			return
		}
		if key != "" && r.URL.Path == "/.well-known/stealth-route" && r.Method == http.MethodGet {
			w.Header().Set("Access-Control-Allow-Origin", "*")
			w.Header().Set("Content-Type", "text/plain")
			_, _ = w.Write([]byte(key))
			return
		}
		if kind == "site" {
			if r.Method != "GET" && r.Method != "HEAD" {
				http.Error(w, "Method not allowed", 405)
				return
			}
			w.Header().Set("Referrer-Policy", "no-referrer")
			w.Header().Set("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'")
			serveAsset(w, r.WithContext(ctx), database, resource)
			return
		}
		if kind != "backend" || apps.domain == "" {
			http.NotFound(w, r)
			return
		}
		origin, _ := url.Parse(apps.SiteURL(resource))
		proxy := httputil.ReverseProxy{
			Transport: transport,
			Rewrite: func(pr *httputil.ProxyRequest) {
				pr.Out.URL.Scheme = "http"
				pr.Out.URL.Host = "172.30.0.1:8144"
				pr.Out.Host = origin.Host
			},
			ModifyResponse: func(res *http.Response) error {
				res.Header.Set("Cache-Control", "private, no-store")
				return nil
			},
			ErrorHandler: func(w http.ResponseWriter, _ *http.Request, _ error) { http.Error(w, "Backend unreachable", 502) },
		}
		proxy.ServeHTTP(w, r.WithContext(ctx))
	})
}
