//go:build linux

package runner

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

func (s *Server) overview(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	report, err := s.readOverview(ctx)
	if err != nil {
		http.Error(w, "Runner inventory unavailable", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(report)
}

// Hold the inventory lock separately so a slow engine cannot block ingress.
func (s *Server) readOverview(ctx context.Context) (Overview, error) {
	s.inventoryMu.Lock()
	defer s.inventoryMu.Unlock()
	if time.Since(s.inventoryAt) < 2*time.Second {
		return s.snapshot(time.Now().UTC(), s.runningIDs), nil
	}
	ids, err := docker(ctx, nil, "ps", "--no-trunc", "--filter", "label="+containerLabel, "--filter", "status=running", "--format", "{{.ID}}")
	if err != nil {
		return Overview{}, err
	}
	running := map[string]bool{}
	for id := range strings.FieldsSeq(ids) {
		if !containerID.MatchString(id) {
			return Overview{}, ErrUnavailable
		}
		running[id] = true
	}
	s.inventoryAt = time.Now()
	s.runningIDs = running
	return s.snapshot(time.Now().UTC(), running), nil
}

func (s *Server) snapshot(now time.Time, running map[string]bool) Overview {
	s.mu.RLock()
	defer s.mu.RUnlock()
	result := Overview{Capacity: maxApplications, Operation: s.operation, CheckedAt: now, Applications: make(map[string]Workload, len(s.apps))}
	for key, app := range s.apps {
		window := s.traffic[key]
		if window.minute != now.Unix()/60 {
			window.count = 0
		}
		result.Applications[key] = Workload{
			Current: app.Current.Number, Running: running[app.Current.ID] && validWorkloadAddress(app.Current.Address),
			Failed: app.Failure != "", Requests: window.count, Active: window.active,
		}
	}
	return result
}
