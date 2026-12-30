package projects

import (
	"context"
	"errors"
	"strconv"
	"strings"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/hosting"
)

type Subdomains struct{}

type subdomainInput struct {
	Label  string `json:"label"`
	Target string `json:"target"`
}

func (f *subdomainInput) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Label, rule.Required, rule.Max(63)),
		rule.Field(&f.Target, rule.Required, rule.Max(7)))
}

type subdomain struct {
	Label  string `json:"label"`
	Target string `json:"target"`
	URL    string `json:"url"`
	Suffix string `json:"suffix"`
}

var errSubdomainTaken = errors.New("subdomain already claimed")

func projectSubdomain(ctx context.Context, projectID int64, origin hosting.Origin) (subdomain, error) {
	values, err := db.Table("managed_subdomains").Select("label", "target").WhereEq("workspace_project_id", projectID).Get[subdomain](ctx)
	if err != nil {
		return subdomain{}, err
	}
	data := subdomain{Suffix: origin.SubdomainSuffix()}
	if len(values) > 0 {
		data.Label = values[0].Label
		data.Target = values[0].Target
		data.URL = origin.SubdomainURL(data.Label)
	}
	return data, nil
}

func (Subdomains) Store(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	if _, err := hosting.ConfiguredOrigin(r); err != nil {
		return web.Abort(503)
	}
	if _, err := rate.Attempt(r, "claim-subdomain:"+strconv.FormatInt(project.UserID, 10), rate.PerMinute(12)); err != nil {
		return web.Fail(err)
	}
	input, err := r.Validate[subdomainInput]()
	if err != nil {
		return web.Fail(err)
	}
	label := strings.ToLower(strings.TrimSpace(input.Label))
	if !hosting.ValidSubdomain(label) {
		return web.Invalid("label", "Choose an available name using up to 63 letters, numbers and hyphens. Begin and end with a letter or number.")
	}
	if input.Target != "site" && input.Target != "backend" {
		return web.Invalid("target", "Choose a static site or backend.")
	}
	err = db.Transaction(r, func(ctx context.Context) error {
		if _, err := lockProject(ctx, project); err != nil {
			return err
		}
		if _, err := db.Exec(ctx, "UPDATE managed_subdomains SET workspace_project_id=NULL WHERE workspace_project_id=? AND label<>?", project.ID, label); err != nil {
			return err
		}
		result, err := db.Exec(ctx, `INSERT INTO managed_subdomains(label,workspace_project_id,target) VALUES(?,?,?)
 ON CONFLICT(label) DO UPDATE SET target=excluded.target
 WHERE managed_subdomains.workspace_project_id=excluded.workspace_project_id`, label, project.ID, input.Target)
		if err != nil {
			return err
		}
		n, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if n == 0 {
			return errSubdomainTaken
		}
		return nil
	})
	if errors.Is(err, errSubdomainTaken) {
		return web.Invalid("label", "This subdomain is already in use or has been retired. Choose another name.")
	}
	if err != nil {
		return web.Fail(err)
	}
	inertia.Flash(r, "notice", "Project address saved.")
	return web.RedirectRoute("projects.show", project.ID)
}

func (Subdomains) Destroy(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	if _, err := db.Exec(r, "UPDATE managed_subdomains SET workspace_project_id=NULL WHERE workspace_project_id=?", project.ID); err != nil {
		return web.Fail(err)
	}
	inertia.Flash(r, "notice", "Project address retired.")
	return web.RedirectRoute("projects.show", project.ID)
}
