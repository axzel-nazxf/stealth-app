package feature_test

import (
	"fmt"
	"net/url"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func TestWorkspaceProjects(t *testing.T) {
	c := tests.New(t)
	owner := c.Create(factories.User)
	other := c.Create(factories.User)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	const collection = "/dashboard/projects"

	c.Post(collection, url.Values{"name": {"my-website"}}).AssertRedirect("/login")
	c.ActingAs(&admin).Post(collection, url.Values{"name": {"my-website"}}).AssertForbidden()
	c.ActingAs(&owner).Get("/dashboard").AssertOK().AssertInertia("dashboard/Overview").AssertPropCount("workspace.projects", 0)
	c.ActingAs(&owner).Post(collection, url.Values{"name": {"Invalid Name"}}).AssertInvalid("name")
	created := c.ActingAs(&owner).Post(collection, url.Values{"name": {"my-website"}})

	project, err := model.Query[models.WorkspaceProject]().WhereEq("user_id", owner.ID).First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	path := fmt.Sprintf("%s/%d", collection, project.ID)
	created.AssertRedirect(path)
	c.ActingAs(&owner).Get(path).AssertOK().AssertHeaderContains("Cache-Control", "no-store").AssertInertia("dashboard/Overview").
		AssertProp("workspace.project.name", "my-website").AssertProp("workspace.project.revision", 1).AssertPropMissing("workspace.project.user_id")
	c.ActingAs(&other).Get("/dashboard").AssertOK().AssertInertia("dashboard/Overview").AssertPropCount("workspace.projects", 0)
	c.ActingAs(&other).Get(path).AssertNotFound()
	c.ActingAs(&other).Patch(path, url.Values{"name": {"changed"}, "revision": {"1"}}).AssertNotFound()
	c.ActingAs(&other).DeleteJSON(path, map[string]int{"revision": 1}).AssertNotFound()
	c.ActingAs(&other).Post(collection, url.Values{"name": {"my-website"}}).AssertOK().AssertProp("workspace.project.name", "my-website")

	c.ActingAs(&owner).Patch(path, url.Values{"name": {"renamed"}, "revision": {"1"}}).AssertRedirect(path)
	c.ActingAs(&owner).Patch(path, url.Values{"name": {"old-edit"}, "revision": {"1"}}).AssertInvalid("revision")
	c.ActingAs(&owner).DeleteJSON(path, map[string]int{"revision": 1}).AssertInvalid("revision")
	c.ActingAs(&owner).Get(path).AssertOK().AssertProp("workspace.project.name", "renamed").AssertProp("workspace.project.revision", 2)
	c.ActingAs(&owner).Post(path+"/services", url.Values{"serviceName": {"database"}, "kind": {"MySQL"}}).AssertRedirect(path)
	c.ActingAs(&owner).DeleteJSON(path, map[string]int{"revision": 2}).AssertRedirect("/dashboard")
	c.ActingAs(&owner).Get(path).AssertNotFound()
	c.AssertDatabaseMissing("workspace_services", db.Values{"workspace_project_id": project.ID})
	c.AssertDatabaseHas("workspace_projects", db.Values{"user_id": other.ID, "name": "my-website"})
}

func TestWorkspaceServiceDefinitions(t *testing.T) {
	c := tests.New(t, laraveltest.Env(map[string]string{"APP_ENV": "production", "APP_URL": "http://example.com"}))
	owner := c.Create(factories.User)
	other := c.Create(factories.User)
	c.ActingAs(&owner).Post("/dashboard/projects", url.Values{"name": {"studio"}}).AssertOK().AssertProp("workspace.project.name", "studio")
	c.ActingAs(&owner).Post("/dashboard/projects", url.Values{"name": {"auxiliary"}}).AssertOK().AssertProp("workspace.project.name", "auxiliary")
	project, err := model.Query[models.WorkspaceProject]().WhereEq("user_id", owner.ID).WhereEq("name", "studio").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	auxiliary, err := model.Query[models.WorkspaceProject]().WhereEq("user_id", owner.ID).WhereEq("name", "auxiliary").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	path := fmt.Sprintf("/dashboard/projects/%d", project.ID)
	collection := path + "/services"
	serviceInput := url.Values{"serviceName": {"website"}, "kind": {"Web app"}}
	c.ActingAs(&other).Post(collection, serviceInput).AssertNotFound()
	c.ActingAs(&owner).Post(collection, url.Values{"serviceName": {"website"}, "kind": {"unsupported"}}).AssertInvalid("kind")
	c.ActingAs(&owner).Post(collection, serviceInput).AssertRedirect(path)
	c.ActingAs(&owner).Post(collection, serviceInput).AssertInvalid("serviceName")
	c.ActingAs(&owner).Get(path).AssertOK().AssertProp("workspace.services.0.name", "website").AssertProp("workspace.services.0.kind", "Web app")

	service, err := model.Query[models.WorkspaceService]().WhereEq("workspace_project_id", project.ID).First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	servicePath := fmt.Sprintf("%s/%d", collection, service.ID)
	c.ActingAs(&owner).Delete(fmt.Sprintf("/dashboard/projects/%d/services/%d", auxiliary.ID, service.ID)).AssertNotFound()
	c.ActingAs(&other).Delete(servicePath).AssertNotFound()
	c.ActingAs(&owner).Delete(servicePath).AssertRedirect(path)
	c.AssertDatabaseMissing("workspace_services", db.Values{"id": service.ID})
}
