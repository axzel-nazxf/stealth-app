package feature_test

import (
	"fmt"
	"net/url"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/laraveltest"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func TestManagedSubdomains(t *testing.T) {
	c := tests.New(t, laraveltest.Env(map[string]string{"APP_URL": "https://dashboard.example.org"}))
	t.Setenv("STEALTH_SITES_URL", "https://host.example.net")
	a := c.Create(factories.User)
	b := c.Create(factories.User)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	create := func(u *models.User, name string) string {
		c.ActingAs(u).Post("/dashboard/projects", url.Values{"name": {name}}).AssertOK()
		id, err := db.Table("workspace_projects").WhereEq("user_id", u.ID).Value[int64](c.Context(), "id")
		if err != nil {
			t.Fatal(err)
		}
		return fmt.Sprintf("/dashboard/projects/%d", id)
	}
	first := create(&a, "store")
	second := create(&b, "another-store")
	name := func(label string) url.Values { return url.Values{"label": {label}, "target": {"site"}} }

	c.ActingAs(&admin).Post(first+"/subdomain", name("toko-andi")).AssertForbidden()
	c.ActingAs(&b).Post(first+"/subdomain", name("toko-andi")).AssertNotFound()
	c.ActingAs(&a).From(first).Post(first+"/subdomain", name("ai")).AssertInvalid("label")
	c.ActingAs(&a).Post(first+"/subdomain", name("TOKO-ANDI")).AssertRedirect(first)
	c.ActingAs(&a).Get(first).AssertProp("workspace.subdomain.url", "https://toko-andi.host.example.net/")
	c.ActingAs(&b).Post(second+"/subdomain", name("other-shop")).AssertRedirect(second)
	c.ActingAs(&b).From(second).Post(second+"/subdomain", name("toko-andi")).AssertInvalid("label")
	c.ActingAs(&b).Get(second).AssertProp("workspace.subdomain.label", "other-shop")
	c.ActingAs(&b).DeleteJSON(first+"/subdomain", map[string]string{}).AssertNotFound()
	c.ActingAs(&a).Post(first+"/subdomain", name("new-toko")).AssertRedirect(first)
	c.ActingAs(&b).From(second).Post(second+"/subdomain", name("toko-andi")).AssertInvalid("label")
	c.ActingAs(&a).DeleteJSON(first, map[string]int{"revision": 1}).AssertRedirect("/dashboard")
	c.ActingAs(&b).From(second).Post(second+"/subdomain", name("new-toko")).AssertInvalid("label")
	c.ActingAs(&b).DeleteJSON(second+"/subdomain", map[string]string{}).AssertRedirect(second)
	c.ActingAs(&b).Get(second).AssertProp("workspace.subdomain.label", "")
}
