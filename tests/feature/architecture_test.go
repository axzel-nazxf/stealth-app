package feature_test

import (
	"fmt"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func TestWorkspaceArchitecture(t *testing.T) {
	c := tests.New(t)
	owner := c.Create(factories.User)
	other := c.Create(factories.User)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	project := models.WorkspaceProject{UserID: owner.ID, Name: "studio", Revision: 1}
	foreignProject := models.WorkspaceProject{UserID: other.ID, Name: "studio", Revision: 1}
	for _, item := range []*models.WorkspaceProject{&project, &foreignProject} {
		if err := model.Create(c.Context(), item); err != nil {
			t.Fatal(err)
		}
	}
	website := models.WorkspaceService{WorkspaceProjectID: project.ID, Name: "website", Kind: "Web app"}
	database := models.WorkspaceService{WorkspaceProjectID: project.ID, Name: "database", Kind: "MySQL"}
	foreign := models.WorkspaceService{WorkspaceProjectID: foreignProject.ID, Name: "private-api", Kind: "API"}
	for _, item := range []*models.WorkspaceService{&website, &database, &foreign} {
		if err := model.Create(c.Context(), item); err != nil {
			t.Fatal(err)
		}
	}
	path := fmt.Sprintf("/dashboard/projects/%d", project.ID)
	endpoint := path + "/architecture"

	position := map[string]int64{"service": website.ID, "x": 180, "y": -40}
	link := map[string]int64{"source": website.ID, "target": database.ID}
	payload := map[string]any{
		"revision":  1,
		"positions": []map[string]int64{position},
		"links":     []map[string]int64{link},
	}

	c.PatchJSON(endpoint, payload).AssertUnauthorized()
	c.ActingAs(&other).PatchJSON(endpoint, payload).AssertNotFound()
	c.ActingAs(&admin).PatchJSON(endpoint, payload).AssertForbidden()
	c.ActingAs(&owner).PatchJSON(endpoint, map[string]any{
		"revision": 1, "positions": []map[string]int64{position, position},
	}).AssertInvalid("positions")
	c.ActingAs(&owner).PatchJSON(endpoint, map[string]any{
		"revision": 1, "positions": []map[string]int64{{"service": website.ID, "x": 10001}},
	}).AssertInvalid("positions")
	c.ActingAs(&owner).PatchJSON(endpoint, map[string]any{
		"revision": 1, "links": []map[string]int64{{"source": website.ID, "target": foreign.ID}},
	}).AssertInvalid("links")
	c.ActingAs(&owner).PatchJSON(endpoint, map[string]any{
		"revision": 1, "links": []map[string]int64{link, link},
	}).AssertInvalid("links")
	c.AssertDatabaseMissing("workspace_architectures", db.Values{"workspace_project_id": project.ID})

	c.ActingAs(&owner).PatchJSON(endpoint, payload).AssertRedirect(path)
	c.AssertDatabaseHas("workspace_architectures", db.Values{"workspace_project_id": project.ID})
	c.ActingAs(&owner).Get(path).AssertOK().
		AssertProp("workspace.architecture.positions.0.x", 180).
		AssertProp("workspace.architecture.positions.0.y", -40).
		AssertProp("workspace.architecture.links.0.target", database.ID)
	c.ActingAs(&owner).PatchJSON(endpoint, payload).AssertInvalid("revision")

	payload["revision"] = 2
	payload["positions"] = []map[string]int64{{"service": website.ID, "x": 300, "y": 60}}
	c.ActingAs(&owner).PatchJSON(endpoint, payload).AssertRedirect(path)
	c.ActingAs(&owner).Delete(fmt.Sprintf("%s/services/%d", path, database.ID)).AssertRedirect(path)
	c.ActingAs(&owner).Get(path).AssertOK().
		AssertProp("workspace.architecture.positions.0.x", 300).
		AssertPropCount("workspace.architecture.links", 0)
	c.ActingAs(&owner).DeleteJSON(path, map[string]int{"revision": 4}).AssertRedirect("/dashboard")
	c.AssertDatabaseMissing("workspace_architectures", db.Values{"workspace_project_id": project.ID})
}
