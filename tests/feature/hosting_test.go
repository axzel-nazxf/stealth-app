package feature_test

import (
	"archive/zip"
	"bytes"
	"fmt"
	"net/url"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/webtest"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func TestPublishingWorkspaceSite(t *testing.T) {
	t.Setenv("STEALTH_SITES_URL", "http://localhost:8143")
	c := tests.New(t, laraveltest.Env(map[string]string{"APP_URL": "http://127.0.0.1:8142"}))
	owner := c.Create(factories.User)
	other := c.Create(factories.User)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	c.ActingAs(&owner).Post("/dashboard/projects", url.Values{"name": {"studio"}}).AssertOK()
	project, err := model.Query[models.WorkspaceProject]().WhereEq("user_id", owner.ID).First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	path := fmt.Sprintf("/dashboard/projects/%d", project.ID)
	deploy := path + "/deployment"
	first := siteArchive(t, map[string]string{"index.html": "<h1>First</h1>", "assets/main.js": "void 0;"})
	initial := url.Values{"revision": {"0"}, "spa": {"true"}}
	c.Upload(deploy, initial, first).AssertRedirect("/login")
	c.ActingAs(&other).Upload(deploy, initial, first).AssertNotFound()
	c.ActingAs(&admin).Upload(deploy, initial, first).AssertForbidden()
	c.ActingAs(&owner).Upload(deploy, initial, first).AssertRedirect(path)

	site, err := model.Query[models.WorkspaceSite]().WhereEq("workspace_project_id", project.ID).First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	publicURL := "http://" + site.SiteKey + ".localhost:8143/"
	c.ActingAs(&owner).Get(path).AssertOK().AssertInertia("dashboard/Overview").
		AssertProp("workspace.hosting.url", publicURL).AssertProp("workspace.hosting.site.revision", 1).
		AssertProp("workspace.hosting.site.fileCount", 2).AssertProp("workspace.hosting.site.spa", true)
	for _, list := range []string{"/dashboard/deployments", "/dashboard/domains"} {
		c.ActingAs(&owner).Get(list).AssertOK().AssertInertia("dashboard/Overview").
			AssertPropCount("publishedSites", 1).AssertProp("publishedSites.0.url", publicURL).
			AssertProp("publishedSites.0.projectName", project.Name).AssertProp("publishedSites.0.revision", 1)
		c.ActingAs(&other).Get(list).AssertOK().AssertPropCount("publishedSites", 0)
		c.ActingAs(&admin).Get(list).AssertForbidden()
	}
	c.AssertDatabaseHas("published_site_assets", db.Values{"site_key": site.SiteKey, "path": "assets/main.js"})

	invalid := siteArchive(t, map[string]string{"other.html": "<h1>Missing index</h1>"})
	c.ActingAs(&owner).From(path).Upload(deploy, url.Values{"revision": {"1"}}, invalid).AssertInvalid("archive")
	c.AssertDatabaseHas("published_site_assets", db.Values{"site_key": site.SiteKey, "path": "index.html", "revision": 1})
	second := siteArchive(t, map[string]string{"index.html": "<h1>Second</h1>"})
	c.ActingAs(&owner).From(path).Upload(deploy, initial, second).AssertInvalid("revision")
	c.ActingAs(&owner).Upload(deploy, url.Values{"revision": {"1"}}, second).AssertRedirect(path)
	c.AssertDatabaseMissing("published_site_assets", db.Values{"site_key": site.SiteKey, "path": "assets/main.js"})
	c.ActingAs(&owner).Get(path).AssertOK().AssertProp("workspace.hosting.url", publicURL).AssertProp("workspace.hosting.site.revision", 2)

	c.ActingAs(&other).DeleteJSON(deploy, map[string]int{"revision": 2}).AssertNotFound()
	c.ActingAs(&owner).DeleteJSON(deploy, map[string]int{"revision": 2}).AssertRedirect(path)
	c.AssertDatabaseMissing("published_site_assets", db.Values{"site_key": site.SiteKey})
	c.ActingAs(&owner).Get("/dashboard/domains").AssertOK().AssertPropCount("publishedSites", 0)
	c.ActingAs(&owner).Upload(deploy, url.Values{"revision": {"3"}}, second).AssertRedirect(path)
	c.ActingAs(&owner).Get(path).AssertOK().AssertProp("workspace.hosting.url", publicURL)
	c.ActingAs(&owner).DeleteJSON(path, map[string]int{"revision": 1}).AssertInvalid("revision")
	c.ActingAs(&owner).Get(path).AssertOK().AssertProp("workspace.project.revision", 5)
	c.ActingAs(&owner).DeleteJSON(path, map[string]int{"revision": 5}).AssertRedirect("/dashboard")
	c.AssertDatabaseMissing("published_site_assets", db.Values{"site_key": site.SiteKey})
}

func TestDeletingAProjectRetiresItsProvisionedAddress(t *testing.T) {
	const key = "230b90b5-5638-489f-94bf-25cca04e537a"
	t.Setenv("STEALTH_SITES_URL", "https://example.net")
	t.Setenv("STEALTH_SITES_HOST_PREFIX", "site-")
	t.Setenv("STEALTH_SITES_KEYS", key)
	c := tests.New(t, laraveltest.Env(map[string]string{"APP_URL": "https://dashboard.example.com"}))
	owner := c.Create(factories.User)
	other := c.Create(factories.User)
	projectPath := func(user models.User) string {
		t.Helper()
		project, err := model.Query[models.WorkspaceProject]().WhereEq("user_id", user.ID).First(c.Context())
		if err != nil {
			t.Fatal(err)
		}
		return fmt.Sprintf("/dashboard/projects/%d", project.ID)
	}
	archive := siteArchive(t, map[string]string{"index.html": "<h1>Published</h1>"})
	fields := url.Values{"revision": {"0"}}
	c.ActingAs(&owner).Post("/dashboard/projects", url.Values{"name": {"first"}}).AssertOK()
	first := projectPath(owner)
	c.ActingAs(&owner).Upload(first+"/deployment", fields, archive).AssertRedirect(first)
	c.ActingAs(&owner).Get(first).AssertOK().AssertProp("workspace.hosting.url", "https://site-"+key+".example.net/")
	c.ActingAs(&owner).DeleteJSON(first, map[string]int{"revision": 2}).AssertRedirect("/dashboard")
	c.ActingAs(&other).Post("/dashboard/projects", url.Values{"name": {"second"}}).AssertOK()
	second := projectPath(other)
	c.ActingAs(&other).From(second).Upload(second+"/deployment", fields, archive).AssertInvalid("archive")
	c.AssertDatabaseHas("reserved_site_addresses", db.Values{"site_key": key})
	c.AssertDatabaseMissing("published_site_assets", db.Values{"site_key": key})
}

func siteArchive(t *testing.T, files map[string]string) webtest.File {
	t.Helper()
	var content bytes.Buffer
	archive := zip.NewWriter(&content)
	for name, body := range files {
		file, err := archive.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = file.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := archive.Close(); err != nil {
		t.Fatal(err)
	}
	return webtest.File{Field: "archive", Name: "site.zip", Content: content.Bytes()}
}
