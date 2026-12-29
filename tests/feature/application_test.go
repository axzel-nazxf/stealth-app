package feature_test

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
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
	c.ActingAs(&owner).Post(path+"/application/rollback", url.Values{"revision": {"1"}}).AssertRedirect(path)
	c.ActingAs(&owner).DeleteJSON(path, map[string]int{"revision": 1}).AssertRedirect("/dashboard")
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
