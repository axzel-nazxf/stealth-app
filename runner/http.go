//go:build linux

package runner

import (
	"bytes"
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strconv"
	"strings"
	"time"

	"app/hosting"
)

type traffic struct {
	minute int64
	count  int
	active int
}

func (s *Server) Management() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /overview", s.overview)
	mux.HandleFunc("GET /applications/{key}", s.show)
	mux.HandleFunc("PUT /applications/{key}", s.deploy)
	mux.HandleFunc("POST /applications/{key}/rollback", s.rollback)
	mux.HandleFunc("DELETE /applications/{key}", s.destroy)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+s.token)) != 1 {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func (s *Server) show(w http.ResponseWriter, r *http.Request) {
	key := r.PathValue("key")
	if !applicationKey.MatchString(key) {
		http.NotFound(w, r)
		return
	}
	app := s.get(key)
	status := Status{Revision: app.Revision, Current: app.Current.Number, Previous: app.Previous.Number,
		Failure: app.Failure, BuildLog: app.BuildLog}
	if app.Current.ID != "" {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		_, running, err := containerAddress(ctx, app.Current.ID, app.Current.Network)
		status.Running = err == nil && running
		if status.Running {
			status.Logs = s.logs(app.Current.ID)
		}
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(status)
}

func (s *Server) mutation(w http.ResponseWriter, r *http.Request, operation string, run func(context.Context, string, application)) {
	key := r.PathValue("key")
	if !applicationKey.MatchString(key) {
		http.NotFound(w, r)
		return
	}
	if !s.update.TryLock() {
		http.Error(w, "The runner is busy. Try again shortly.", http.StatusServiceUnavailable)
		return
	}
	defer s.update.Unlock()
	app := s.get(key)
	revision, err := strconv.ParseInt(r.Header.Get("If-Match"), 10, 64)
	if r.Method != http.MethodDelete && (err != nil || revision != app.Revision) {
		http.Error(w, "This application changed. Review its latest deployment.", http.StatusConflict)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 23*time.Second)
	defer cancel()
	s.mu.Lock()
	s.operation = operation
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		s.operation = ""
		s.mu.Unlock()
	}()
	run(ctx, key, app)
}

func (s *Server) deploy(w http.ResponseWriter, r *http.Request) {
	s.mutation(w, r, "Deploy", func(ctx context.Context, key string, app application) {
		if app == (application{}) && len(s.apps) >= maxApplications {
			http.Error(w, "The runner has reached its application limit.", http.StatusServiceUnavailable)
			return
		}
		data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxArchive))
		if err != nil {
			http.Error(w, "Choose a ZIP archive up to 256 KiB.", http.StatusBadRequest)
			return
		}
		code, err := ReadSource(bytes.NewReader(data), int64(len(data)))
		if err != nil {
			http.Error(w, err.Error(), http.StatusUnprocessableEntity)
			return
		}
		if err := s.prune(ctx, key, app); err != nil {
			http.Error(w, "Could not clean up unused release resources.", http.StatusServiceUnavailable)
			return
		}
		logs, err := s.build(ctx, key, code)
		if err != nil {
			s.failed(w, key, app, err.Error(), logs)
			return
		}
		id, network, err := s.create(ctx, key, app.Revision+1, code, false)
		if err != nil {
			s.failed(w, key, app, err.Error(), "")
			return
		}
		address, err := start(ctx, id, network)
		if err != nil {
			logs := s.logs(id)
			_ = s.removeRelease(release{ID: id, Network: network})
			s.failed(w, key, app, err.Error(), logs)
			return
		}
		next := application{Revision: app.Revision + 1,
			Current: release{ID: id, Number: app.Revision + 1, Source: string(code), Network: network, Address: address}, Previous: app.Current}
		next.Previous.Address = ""
		if err := s.save(key, next); err != nil {
			_ = s.removeRelease(next.Current)
			http.Error(w, "Could not save the release.", http.StatusServiceUnavailable)
			return
		}
		s.stop(app.Current.ID)
		if err := s.removeRelease(app.Previous); err != nil {
			log.Printf("runner could not remove the previous release: %v", err)
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

func (s *Server) failed(w http.ResponseWriter, key string, app application, message, logs string) {
	app.Revision++
	app.Failure = message
	app.BuildLog = logs
	if err := s.save(key, app); err != nil {
		http.Error(w, "Could not save the failure status.", http.StatusServiceUnavailable)
		return
	}
	http.Error(w, message, http.StatusUnprocessableEntity)
}

func (s *Server) rollback(w http.ResponseWriter, r *http.Request) {
	s.mutation(w, r, "Rollback", func(ctx context.Context, key string, app application) {
		if app.Previous.ID == "" {
			http.Error(w, "There is no previous release.", http.StatusConflict)
			return
		}
		address, err := start(ctx, app.Previous.ID, app.Previous.Network)
		if err != nil {
			logs := s.logs(app.Previous.ID)
			s.stop(app.Previous.ID)
			s.failed(w, key, app, err.Error(), logs)
			return
		}
		next := application{Revision: app.Revision + 1, Current: app.Previous, Previous: app.Current}
		next.Current.Address = address
		next.Previous.Address = ""
		if err := s.save(key, next); err != nil {
			s.stop(app.Previous.ID)
			http.Error(w, "Could not save the rollback.", http.StatusServiceUnavailable)
			return
		}
		s.stop(app.Current.ID)
		w.WriteHeader(http.StatusNoContent)
	})
}

func (s *Server) destroy(w http.ResponseWriter, r *http.Request) {
	s.mutation(w, r, "Delete", func(_ context.Context, key string, _ application) {
		if s.cleanup(key) != nil || s.save(key, application{}) != nil {
			http.Error(w, "Could not remove the application. Try again.", http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

func (s *Server) prune(ctx context.Context, key string, app application) error {
	out, err := docker(ctx, nil, "ps", "-a", "--no-trunc", "--filter", "label="+containerLabel,
		"--filter", "label=stealth.application="+key, "--format", "{{.ID}}")
	if err != nil {
		log.Printf("runner could not inventory application containers: %v", err)
		return err
	}
	for id := range strings.FieldsSeq(out) {
		if id != app.Current.ID && id != app.Previous.ID {
			value, inspectErr := docker(ctx, nil, "inspect", "-f",
				`{{range $name, $network := .NetworkSettings.Networks}}{{$name}} {{end}}`, id)
			if inspectErr != nil {
				return errors.New("Could not inspect an unused application container.")
			}
			networks := strings.Fields(value)
			if len(networks) > 1 {
				return errors.New("An application container uses unexpected networks.")
			}
			if err := s.remove(id); err != nil {
				log.Printf("runner could not remove an unused application container: %v", err)
				return err
			}
			if len(networks) == 1 {
				if err := s.removeNetwork(networks[0]); err != nil {
					log.Printf("runner could not remove an unused application network: %v", err)
					return err
				}
			}
		}
	}
	networks, err := docker(ctx, nil, "network", "ls", "--no-trunc", "--filter", "label="+containerLabel,
		"--filter", "label=stealth.application="+key, "--format", "{{.Name}}")
	if err != nil {
		return errors.New("Could not inventory application networks.")
	}
	for name := range strings.FieldsSeq(networks) {
		if name != app.Current.Network && name != app.Previous.Network {
			if err := s.removeNetwork(name); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *Server) admit(key string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.apps[key].Current.ID == "" {
		return false
	}
	window := s.traffic[key]
	minute := time.Now().Unix() / 60
	if window.minute != minute {
		window.minute, window.count = minute, 0
	}
	if window.count >= 60 || window.active >= 4 {
		return false
	}
	window.count++
	window.active++
	s.traffic[key] = window
	return true
}

func (s *Server) releaseSlot(key string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if window, ok := s.traffic[key]; ok && window.active > 0 {
		window.active--
		s.traffic[key] = window
	}
}

const outboundLimit = 4 << 20

func (s *Server) Public(origin hosting.Origin) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		host := strings.ToLower(r.Host)
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		key := origin.KeyForHost(host)
		app := s.get(key)
		if app.Current.ID == "" {
			http.NotFound(w, r)
			return
		}
		if !validWorkloadAddress(app.Current.Address) {
			http.Error(w, "Application unavailable", http.StatusBadGateway)
			return
		}
		if r.Method == http.MethodConnect || r.Header.Get("Upgrade") != "" {
			http.Error(w, "Unsupported HTTP request", http.StatusBadRequest)
			return
		}
		if r.ContentLength > 1<<20 {
			http.Error(w, "Request too large", http.StatusRequestEntityTooLarge)
			return
		}
		select {
		case s.publicSlots <- struct{}{}:
			defer func() { <-s.publicSlots }()
		default:
			http.Error(w, "Hosting busy", http.StatusServiceUnavailable)
			return
		}
		if !s.admit(key) {
			http.Error(w, "Application request limit exceeded", http.StatusTooManyRequests)
			return
		}
		defer s.releaseSlot(key)
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
		defer cancel()
		target := &url.URL{Scheme: "http", Host: net.JoinHostPort(app.Current.Address, "8080")}
		proxy := &httputil.ReverseProxy{
			Rewrite: func(req *httputil.ProxyRequest) {
				req.SetURL(target)
				req.Out.Host = host
				req.Out.Header.Del("Forwarded")
				req.Out.Header.Del("X-Real-IP")
			},
			Transport: &http.Transport{
				DisableKeepAlives: true, DisableCompression: true,
				ResponseHeaderTimeout: 8 * time.Second, MaxResponseHeaderBytes: 16 << 10,
				DialContext: (&net.Dialer{Timeout: 2 * time.Second}).DialContext,
			},
			ModifyResponse: func(res *http.Response) error {
				if res.ContentLength > outboundLimit || res.StatusCode == http.StatusSwitchingProtocols {
					return errors.New("unsupported workload response")
				}
				res.Header.Del("Alt-Svc")
				res.Header.Del("Clear-Site-Data")
				res.Header.Del("Strict-Transport-Security")
				res.Header.Set("X-Content-Type-Options", "nosniff")
				cookies := res.Cookies()
				res.Header.Del("Set-Cookie")
				for _, cookie := range cookies {
					cookie.Domain = ""
					res.Header.Add("Set-Cookie", cookie.String())
				}
				if t, _, _ := mime.ParseMediaType(res.Header.Get("Content-Type")); t == "text/event-stream" {
					return errors.New("streaming is unsupported")
				}
				res.Body = http.MaxBytesReader(nil, res.Body, outboundLimit)
				return nil
			},
			ErrorHandler: func(w http.ResponseWriter, _ *http.Request, _ error) {
				http.Error(w, "Application unavailable", http.StatusBadGateway)
			},
		}
		proxy.ServeHTTP(w, r.WithContext(ctx))
	})
}
