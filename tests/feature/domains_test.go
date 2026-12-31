package feature_test

import (
	"app/database/factories"
	"app/models"
	"app/tests"
	"context"
	"github.com/google/uuid"
	"go.laravel.com/db"
	"net"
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

func TestDNSLookupFailurePreservesPublishedRoute(t *testing.T) {
	fallback := net.DefaultResolver
	net.DefaultResolver = &net.Resolver{PreferGo: true, Dial: func(context.Context, string, string) (net.Conn, error) {
		return nil, &net.DNSError{Err: "i/o timeout", IsTimeout: true, IsTemporary: true}
	}}
	t.Cleanup(func() { net.DefaultResolver = fallback })
	c := tests.New(t)
	owner := c.Create(factories.User)
	ctx := c.Context()
	const page = "/dashboard/domains"
	c.ActingAs(&owner).Post(page, url.Values{"hostname": {"audit-dns.example.org"}}).AssertRedirect(page)
	key, err := db.Table("domain_checks").WhereEq("user_id", owner.ID).Value[string](ctx, "challenge")
	if err != nil {
		t.Fatal(err)
	}
	c.ActingAs(&owner).Post("/dashboard/projects", url.Values{"name": {"dns-review"}}).AssertOK()
	id, err := db.Table("workspace_projects").WhereEq("user_id", owner.ID).Value[int64](ctx, "id")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, "UPDATE domain_checks SET verified=1000 WHERE challenge=?", key); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `INSERT INTO workspace_sites(workspace_project_id,site_key,revision,file_count,size_bytes,spa,published_at,created_at,updated_at) VALUES(?,?,1,1,25,false,now(),now(),now())`, id, uuid.NewString()); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, "INSERT INTO domain_routes(domain_check_id,workspace_project_id,target) SELECT id,?,'site' FROM domain_checks WHERE challenge=?", id, key); err != nil {
		t.Fatal(err)
	}
	check := func(want int) {
		t.Helper()
		got, err := db.SelectOne[int](ctx, "SELECT count(*) FROM published_domain_routes WHERE challenge=?", key)
		if err != nil || got != want {
			t.Fatalf("routes=%d, want %d, err=%v", got, want, err)
		}
	}
	check(1)
	c.ActingAs(&owner).From(page).Post(page+"/"+key+"/verification", url.Values{}).AssertInvalid("verification")
	check(1)
}
