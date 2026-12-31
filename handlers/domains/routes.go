package domains

import (
	"context"
	"errors"
	"net"
	"time"

	"app/models"
	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"
)

type Routes struct{}
type destination struct {
	ProjectID int64  `json:"projectId"`
	Target    string `json:"target"`
}

func (f *destination) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.ProjectID, rule.Min(1)), rule.Field(&f.Target, rule.Required, rule.Max(16)))
}

func ownership(ctx context.Context, name, key string) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	records, err := net.DefaultResolver.LookupTXT(ctx, "_stealth."+name+".")
	if dns, ok := errors.AsType[*net.DNSError](err); ok && dns.IsNotFound {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return matches(key, records), nil
}

func (Routes) Store(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	f, err := r.Validate[destination]()
	if err != nil {
		return web.Fail(err)
	}
	if f.Target != "site" && f.Target != "backend" {
		return web.Abort(422)
	}
	user := models.CurrentUser(r)
	challenge := r.PathValue("challenge")
	list, err := db.Table("domain_checks").Select("hostname", "verified").WhereEq("user_id", user.ID).WhereEq("challenge", challenge).Get[Claim](r)
	if err != nil {
		return web.Fail(err)
	}
	if len(list) != 1 {
		return web.Abort(404)
	}
	if list[0].Verified == 0 {
		return web.Invalid("target", "Verify the TXT record before connecting this hostname.")
	}
	match, err := ownership(r, list[0].Hostname, challenge)
	if err != nil {
		return web.Invalid("target", "DNS lookup failed temporarily. Try again shortly.")
	}
	if !match {
		return web.Invalid("target", "Verify the TXT record before connecting this hostname.")
	}
	ok, err := attach(r, user.ID, challenge, f)
	if err != nil {
		return web.Fail(err)
	}
	if !ok {
		return web.Invalid("target", "Choose a published site or backend in your workspace.")
	}
	return web.Redirect("/dashboard/domains")
}

func attach(ctx context.Context, user int64, key string, f destination) (bool, error) {
	n, err := db.Exec(ctx, `INSERT INTO domain_routes(domain_check_id,workspace_project_id,target)
 SELECT c.id,p.id,? FROM domain_checks c JOIN workspace_projects p ON p.user_id=c.user_id
 WHERE c.challenge=? AND c.user_id=? AND c.verified>0 AND p.id=? AND
 ((?='site' AND EXISTS (SELECT 1 FROM workspace_sites WHERE workspace_project_id=p.id AND published_at IS NOT NULL))
 OR (?='backend' AND EXISTS (SELECT 1 FROM workspace_applications WHERE workspace_project_id=p.id)))
 ON CONFLICT (domain_check_id) DO UPDATE SET workspace_project_id=excluded.workspace_project_id,target=excluded.target`, f.Target, key, user, f.ProjectID, f.Target, f.Target)
	if err != nil {
		return false, err
	}
	count, err := n.RowsAffected()
	return count > 0, err
}

func (Routes) Destroy(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	_, err := db.Exec(r, `DELETE FROM domain_routes WHERE domain_check_id IN (SELECT id FROM domain_checks WHERE user_id=? AND challenge=?)`, models.CurrentUser(r).ID, r.PathValue("challenge"))
	if err != nil {
		return web.Fail(err)
	}
	return web.Redirect("/dashboard/domains")
}
