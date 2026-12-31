//go:build linux

package runner

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestOverviewIsPrivateAndContainsOnlyOperationalData(t *testing.T) {
	now := time.Now()
	const key = "11111111-2222-3333-4444-555555555555"
	s := &Server{
		dir: t.TempDir(), token: strings.Repeat("a", 32), operation: "Deploy", inventoryAt: now, runningIDs: map[string]bool{"private-id": true},
		apps:    map[string]application{key: {Current: release{ID: "private-id", Number: 4, Address: "10.254.1.2", Source: "private-code"}, Failure: "private-error", BuildLog: "private-log"}},
		traffic: map[string]traffic{key: {minute: now.Unix() / 60, count: 9, active: 2}},
	}
	endpoint := s.Management()
	request := httptest.NewRequest(http.MethodGet, "/overview", nil)
	denied := httptest.NewRecorder()
	endpoint.ServeHTTP(denied, request)
	if denied.Code != http.StatusUnauthorized {
		t.Fatal(denied.Code)
	}
	request.Header.Set("Authorization", "Bearer "+s.token)
	response := httptest.NewRecorder()
	endpoint.ServeHTTP(response, request)
	if response.Code != 200 || response.Header().Get("Cache-Control") != "no-store" || strings.Contains(response.Body.String(), "private-") || strings.Contains(response.Body.String(), "10.254.") {
		t.Fatal("unexpected runner overview")
	}
	var report Overview
	if err := json.Unmarshal(response.Body.Bytes(), &report); err != nil {
		t.Fatal(err)
	}
	if report.Capacity != maxApplications || report.Operation != "Deploy" || !report.Applications[key].Running || !report.Applications[key].Failed {
		t.Fatalf("unexpected report: %+v", report)
	}
	if current := s.snapshot(now, s.runningIDs).Applications[key]; current.Requests != 9 || current.Active != 2 || current.Current != 4 {
		t.Fatal(current)
	}
	if later := s.snapshot(now.Add(time.Minute), nil).Applications[key]; later.Requests != 0 || later.Active != 2 || later.Running {
		t.Fatal(later)
	}

	if err := s.save(key, application{}); err != nil {
		t.Fatal(err)
	}
	if !s.inventoryAt.IsZero() {
		t.Fatal("a release change must invalidate the cached inventory")
	}
}
