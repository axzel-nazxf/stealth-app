package feature_test

import (
	"app/database/factories"
	"app/models"
	"app/tests"
	"go.laravel.com/db"
	"net/url"
	"testing"
)

func TestDomainChecksBelongToCustomer(t *testing.T) {
	c := tests.New(t)
	owner := c.Create(factories.User)
	other := c.Create(factories.User)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	const path = "/dashboard/domains"
	form := url.Values{"hostname": {"App.Example.org"}}
	c.Post(path, form).AssertRedirect("/login")
	c.ActingAs(&admin).Post(path, form).AssertForbidden()
	c.ActingAs(&owner).From(path).Post(path, url.Values{"hostname": {"localhost"}}).AssertInvalid("hostname")
	c.ActingAs(&owner).Post(path, form).AssertRedirect(path)
	c.ActingAs(&owner).Get(path).AssertProp("domainChecks.0.hostname", "app.example.org").AssertProp("domainChecks.0.verified", 0)
	c.ActingAs(&owner).From(path).Post(path, form).AssertInvalid("hostname")
	key, err := db.Table("domain_checks").WhereEq("user_id", owner.ID).Value[string](c.Context(), "challenge")
	if err != nil {
		t.Fatal(err)
	}
	item := path + "/" + key
	c.ActingAs(&other).Get(path).AssertPropCount("domainChecks", 0)
	c.ActingAs(&other).Post(item+"/verification", url.Values{}).AssertNotFound()
	c.ActingAs(&other).DeleteJSON(item, map[string]string{}).AssertNotFound()
	c.ActingAs(&admin).DeleteJSON(item, map[string]string{}).AssertForbidden()
	c.ActingAs(&owner).DeleteJSON(item, map[string]string{}).AssertRedirect(path)
	c.AssertDatabaseMissing("domain_checks", db.Values{"challenge": key})
}

func TestDomainRouteRequiresClaimOwnershipAndProof(t *testing.T) {
	c := tests.New(t)
	owner := c.Create(factories.User)
	other := c.Create(factories.User)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	const path = "/dashboard/domains"
	c.ActingAs(&owner).Post(path, url.Values{"hostname": {"app.example.org"}}).AssertRedirect(path)
	key, err := db.Table("domain_checks").WhereEq("user_id", owner.ID).Value[string](c.Context(), "challenge")
	if err != nil {
		t.Fatal(err)
	}
	route := path + "/" + key + "/route"
	form := url.Values{"projectId": {"1"}, "target": {"site"}}
	c.ActingAs(&admin).Post(route, form).AssertForbidden()
	c.ActingAs(&other).Post(route, form).AssertNotFound()
	c.ActingAs(&owner).From(path).Post(route, form).AssertInvalid("target")
}
