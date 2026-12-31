package feature_test

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func TestBackendApplicationsAreScopedToTheirProjectOwner(t *testing.T) {
	token := strings.Repeat("a", 40)
	events := make(chan string, 10)
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+token {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if r.Method == http.MethodGet {
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, "{}")
			return
		}
		if r.Method == http.MethodPut && r.Header.Get("If-Match") == "99" {
			http.Error(w, "This application changed.", http.StatusConflict)
			return
		}
		events <- r.Method + " " + r.URL.Path
		_, _ = io.Copy(io.Discard, r.Body)
		w.WriteHeader(http.StatusNoContent)
	}))
	defer remote.Close()
	t.Setenv("STEALTH_RUNNER_URL", remote.URL)
	t.Setenv("STEALTH_RUNNER_TOKEN", token)
	t.Setenv("STEALTH_APPLICATIONS_URL", "http://localhost:8144")
	c := tests.New(t, laraveltest.Env(map[string]string{"APP_URL": "http://127.0.0.1:8142"}))
	owner := c.Create(factories.User)
	other := c.Create(factories.User)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	c.ActingAs(&owner).Post("/dashboard/projects", url.Values{"name": {"backend"}}).AssertOK()
	project, err := model.Query[models.WorkspaceProject]().WhereEq("user_id", owner.ID).First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	path := fmt.Sprintf("/dashboard/projects/%d", project.ID)
	upload := siteArchive(t, map[string]string{"server.cjs": "void 0;"})
	fields := url.Values{"revision": {"0"}}
	c.ActingAs(&other).Upload(path+"/application", fields, upload).AssertNotFound()
	c.ActingAs(&other).Post(path+"/application/rollback", url.Values{"revision": {"1"}}).AssertNotFound()
	c.ActingAs(&admin).Upload(path+"/application", fields, upload).AssertForbidden()
	c.ActingAs(&other).DeleteJSON(path, map[string]int{"revision": 1}).AssertNotFound()
	if len(events) != 0 {
		t.Fatal("unauthorized project operations reached the application runner")
	}
	c.ActingAs(&owner).Upload(path+"/application", fields, upload).AssertRedirect(path)
	key, err := db.SelectOne[string](c.Context(), "SELECT application_key FROM workspace_applications WHERE workspace_project_id = ?", project.ID)
	if err != nil {
		t.Fatal(err)
	}
	c.ActingAs(&owner).From(path).Upload(path+"/application", url.Values{"revision": {"99"}}, upload).AssertInvalid("revision")
	c.ActingAs(&owner).Post(path+"/application/rollback", url.Values{"revision": {"1"}}).AssertRedirect(path)
	c.ActingAs(&owner).DeleteJSON(path, map[string]int{"revision": 1}).AssertInvalid("revision")
	c.ActingAs(&owner).Get(path).AssertOK().AssertProp("workspace.project.revision", 3)
	c.ActingAs(&owner).DeleteJSON(path, map[string]int{"revision": 3}).AssertRedirect("/dashboard")
	c.AssertDatabaseMissing("workspace_applications", db.Values{"workspace_project_id": project.ID})
	want := []string{"PUT /applications/" + key, "POST /applications/" + key + "/rollback", "DELETE /applications/" + key}
	for _, expected := range want {
		select {
		case event := <-events:
			if event != expected {
				t.Fatalf("runner request = %q, want %q", event, expected)
			}
		default:
			t.Fatalf("runner request %q was not sent", expected)
		}
	}
}

func TestInvalidBackendArchivesDoNotReserveProjectSlots(t *testing.T) {
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Error("invalid archive reached the runner")
		http.Error(w, "Invalid archive", http.StatusUnprocessableEntity)
	}))
	defer remote.Close()
	t.Setenv("STEALTH_RUNNER_URL", remote.URL)
	t.Setenv("STEALTH_RUNNER_TOKEN", strings.Repeat("a", 40))
	t.Setenv("STEALTH_APPLICATIONS_URL", "http://localhost:8144")
	c := tests.New(t, laraveltest.Env(map[string]string{"APP_URL": "http://127.0.0.1:8142"}))
	owner := c.Create(factories.User)
	for name, files := range map[string]map[string]string{
		"wrong-entry":  {"index.html": "Hello"},
		"empty-source": {"server.cjs": ""},
		"large-source": {"server.cjs": strings.Repeat("x", (96<<10)+1)},
	} {
		c.ActingAs(&owner).Post("/dashboard/projects", url.Values{"name": {name}}).AssertOK()
		project, err := model.Query[models.WorkspaceProject]().WhereEq("user_id", owner.ID).WhereEq("name", name).First(c.Context())
		if err != nil {
			t.Fatal(err)
		}
		path := fmt.Sprintf("/dashboard/projects/%d", project.ID)
		c.ActingAs(&owner).From(path).Upload(path+"/application", url.Values{"revision": {"0"}}, siteArchive(t, files)).AssertInvalid("archive")
		c.AssertDatabaseMissing("workspace_applications", db.Values{"workspace_project_id": project.ID})
	}
}

func TestRunnerOverviewScopesDeploymentsAndSeparatesUnknownFromStopped(t *testing.T) {
	const live = "11111111-2222-3333-4444-555555555555"
	const stopped = "66666666-2222-3333-4444-555555555555"
	token := strings.Repeat("a", 40)
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/overview" || r.Header.Get("Authorization") != "Bearer "+token {
			http.Error(w, "Unauthorized", 401)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"checkedAt":"2026-12-30T12:15:00Z","capacity":8,"operation":"Rollback","applications":{"%s":{"current":4,"running":true,"requests":7,"logs":"private"},"%s":{"current":2,"running":false}}}`, live, stopped)
	}))
	defer remote.Close()
	t.Setenv("STEALTH_RUNNER_URL", remote.URL)
	t.Setenv("STEALTH_RUNNER_TOKEN", token)
	t.Setenv("STEALTH_APPLICATIONS_URL", "http://localhost:8144")
	c := tests.New(t, laraveltest.Env(map[string]string{"APP_URL": "http://127.0.0.1:8142"}))
	owner := c.Create(factories.User)
	other := c.Create(factories.User)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	c.Get("/dashboard/monitoring").AssertRedirect("/login")
	for _, item := range []struct {
		user      *models.User
		name, key string
	}{{&owner, "frontend", live}, {&other, "worker", stopped}} {
		c.ActingAs(item.user).Post("/dashboard/projects", url.Values{"name": {item.name}}).AssertOK()
		if _, err := db.Exec(c.Context(), "INSERT INTO workspace_applications (workspace_project_id,application_key) SELECT id, ? FROM workspace_projects WHERE user_id = ?", item.key, item.user.ID); err != nil {
			t.Fatal(err)
		}
	}
	for _, path := range []string{"/dashboard/monitoring", "/dashboard/domains", "/dashboard/deployments", "/dashboard/notifications"} {
		c.ActingAs(&owner).Get(path).AssertOK().AssertHeaderContains("Cache-Control", "no-store").
			AssertPropCount("backends", 1).AssertProp("backends.0.projectName", "frontend").AssertProp("backends.0.status.requests", 7).
			AssertProp("backends.0.url", "http://"+live+".localhost:8144/").AssertPropMissing("backends.0.status.logs").AssertPropMissing("runnerSummary")
		c.ActingAs(&admin).Get(path).AssertForbidden()
	}
	c.ActingAs(&owner).Get("/dashboard/activity-logs").AssertOK().AssertPropCount("workspaceEvents", 1).AssertProp("workspaceEvents.0.name", "frontend")
	c.ActingAs(&other).Get("/dashboard/domains").AssertOK().AssertPropMissing("backends.0.url").AssertProp("backends.0.status.running", false)
	c.ActingAs(&owner).Get("/admin/incidents").AssertForbidden()
	c.ActingAs(&admin).Get("/admin/incidents").AssertOK().AssertProp("runnerSummary.issues", 1).AssertPropCount("backends", 1).
		AssertProp("backends.0.projectName", "worker").AssertPropMissing("backends.0.applicationKey")
	c.ActingAs(&admin).Get("/admin/infrastructure").AssertOK().AssertProp("runnerSummary.used", 2).AssertProp("runnerSummary.capacity", 8)
	c.ActingAs(&admin).Get("/admin/build-queue").AssertOK().AssertProp("runnerSummary.operation", "Rollback")
	remote.Close()
	c.ActingAs(&owner).Get("/dashboard/monitoring").AssertOK().AssertProp("backends.0.status", nil).AssertPropMissing("backends.0.url")
	c.ActingAs(&admin).Get("/admin/incidents").AssertOK().AssertPropMissing("runnerSummary")
}

func TestBusyRunnerDoesNotKeepUnusedReservations(t *testing.T) {
	var busy atomic.Bool
	var calls atomic.Int32
	busy.Store(true)
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "PUT" {
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, "{}")
			return
		}
		calls.Add(1)
		if busy.Load() {
			http.Error(w, "The runner is busy. Try again shortly.", 503)
			return
		}
		w.WriteHeader(204)
	}))
	defer remote.Close()
	t.Setenv("STEALTH_RUNNER_URL", remote.URL)
	t.Setenv("STEALTH_RUNNER_TOKEN", strings.Repeat("a", 40))
	t.Setenv("STEALTH_APPLICATIONS_URL", "http://localhost:8144")
	c := tests.New(t, laraveltest.Env(map[string]string{"APP_URL": "http://127.0.0.1:8142"}))
	owner := c.Create(factories.User)
	for i := 1; i <= 3; i++ {
		name := fmt.Sprintf("busy-review-%d", i)
		c.ActingAs(&owner).Post("/dashboard/projects", url.Values{"name": {name}}).AssertOK()
		id, err := db.Table("workspace_projects").WhereEq("user_id", owner.ID).WhereEq("name", name).Value[int64](c.Context(), "id")
		if err != nil {
			t.Fatal(err)
		}
		path := fmt.Sprintf("/dashboard/projects/%d", id)
		if i == 3 {
			busy.Store(false)
		}
		response := c.ActingAs(&owner).From(path).Upload(path+"/application", url.Values{"revision": {"0"}}, siteArchive(t, map[string]string{"server.cjs": "void 0;"}))
		if i == 3 {
			response.AssertRedirect(path)
		} else {
			response.AssertInvalid("archive")
		}

	}
	count, err := db.SelectOne[int](c.Context(), "SELECT count(*) FROM workspace_applications a JOIN workspace_projects p ON a.workspace_project_id=p.id WHERE p.user_id=?", owner.ID)
	if err != nil || count != 1 || calls.Load() != 3 {
		t.Fatalf("slots=%d runner calls=%d err=%v", count, calls.Load(), err)
	}
}
