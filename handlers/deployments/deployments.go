package deployments

import (
	"app/handlers/staticsites"
	"app/models"
	"context"
	"html"
	"strings"
	"sync"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"
)

type Connect struct {
	DatabaseWrite     bool   `json:"databaseWrite"`
	DatabaseWorkspace string `json:"databaseWorkspace"`
	Runtime           string `json:"runtime"`
	Source            string `json:"source"`
	Repository        string `json:"repository"`
	Branch            string `json:"branch"`
	Directory         string `json:"directory"`
}

func (f *Connect) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Repository, rule.Max(140)), rule.Field(&f.Branch, rule.Max(100)), rule.Field(&f.Directory, rule.Max(140)))
}

type Change struct {
	Action   string `json:"action"`
	Revision int64  `json:"revision"`
}

func (f *Change) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Action, rule.Required, rule.In("Pause", "Resume", "Deploy", "Rollback", "Disconnect")), rule.Field(&f.Revision, rule.Required))
}

// This laptop runs one HTTP server with one deployment worker.
var changes sync.Mutex

func authorized(r *web.Request, write bool, action func(*models.LocalDeployment) *web.Response) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	project := r.PathValue("project")
	if len(project) != 36 || !pathPart.MatchString(project) {
		return web.Abort(404)
	}
	if write {
		changes.Lock()
		defer changes.Unlock()
	}
	uid := models.CurrentUser(r).ID
	rows, err := model.Query[models.LocalDeployment]().WhereEq("user_id", uid).WhereEq("project", project).Limit(1).Get(r)
	if err != nil {
		return web.Fail(err)
	}
	d := models.LocalDeployment{UserID: uid, Project: project}
	if len(rows) > 0 {
		d = rows[0]
	}
	return action(&d).WithHeader("Cache-Control", "no-store")
}
func Index(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	rows, err := model.Query[models.LocalDeployment]().WhereEq("user_id", models.CurrentUser(r).ID).OrderByDesc("updated_at").Get(r)
	if err != nil {
		return web.Fail(err)
	}
	if rows == nil {
		rows = []models.LocalDeployment{}
	}
	return web.JSON(rows).WithHeader("Cache-Control", "no-store")
}
func Show(r *web.Request) *web.Response {
	return authorized(r, false, func(d *models.LocalDeployment) *web.Response {
		return web.JSON(struct {
			*models.LocalDeployment
			Events []event `json:"events"`
		}{d, history(d)})
	})
}
func Store(r *web.Request) *web.Response {
	return authorized(r, true, func(d *models.LocalDeployment) *web.Response {
		f, err := r.Validate[Connect]()
		if err != nil {
			return web.Fail(err)
		}
		if f.Runtime == "" {
			f.Runtime = "Static"
		}
		if f.Source == "" {
			f.Source = "Public"
		}
		if f.Source == "Laptop" {
			if !archiveName.MatchString(f.Repository) {
				return web.Abort(422)
			}
			f.Repository = "laptop/" + f.Repository
			f.Branch = "local"
		}
		if f.Source == "Example" {
			f.Repository = "local/" + strings.ToLower(f.Runtime)
			f.Directory = ""
			f.Branch = "example"
		}
		if !validRuntime(f.Runtime, f.Source) || !repository.MatchString(f.Repository) || strings.Contains(f.Repository, "..") || strings.HasSuffix(f.Repository, "/.") || !validPath(f.Branch) || (f.Directory != "" && !validPath(f.Directory)) {
			return web.Abort(422)
		}
		if d.ID != 0 {
			return web.Abort(409)
		}
		if !enabled() {
			return web.Abort(503)
		}
		slots, err := model.Query[models.LocalDeployment]().Limit(4).Get(r)
		if err != nil {
			return web.Fail(err)
		}
		if len(slots) >= 4 {
			return web.Abort(429)
		}
		if f.DatabaseWrite && (f.DatabaseWorkspace == "" || f.Source == "Example") {
			return web.Abort(422)
		}
		if f.DatabaseWorkspace != "" && (f.Runtime == "Static" || len(f.DatabaseWorkspace) > 36 || !pathPart.MatchString(f.DatabaseWorkspace)) {
			return web.Abort(422)
		}
		d.DatabaseWorkspace = f.DatabaseWorkspace
		d.DatabaseWrite = f.DatabaseWrite
		d.Repository = f.Repository
		d.Branch = f.Branch
		d.Directory = f.Directory
		d.Runtime = f.Runtime
		d.Source = f.Source
		// Keep legacy static-only workers away from this queue during upgrades.
		d.Due = 1 << 60
		if !permitted(*d) {
			return web.Abort(403)
		}
		d.State = "Queued"
		d.Automatic = d.Source != "Example" && d.Source != "Laptop"
		d.Revision = 1
		d.Message = "Waiting for the local runner."
		record(d)
		if err = model.Create(r, d); err != nil {
			return web.Fail(err)
		}
		return web.JSON(d)
	})
}
func Update(r *web.Request) *web.Response {
	return authorized(r, true, func(d *models.LocalDeployment) *web.Response {
		f, err := r.Validate[Change]()
		if err != nil {
			return web.Fail(err)
		}
		if d.ID == 0 {
			return web.Abort(404)
		}
		if !enabled() {
			return web.Abort(503)
		}
		if f.Revision != d.Revision || d.State == "Removing" {
			return web.Abort(409)
		}
		if f.Action != "Disconnect" && !permitted(*d) {
			return web.Abort(403)
		}
		if (d.Source == "Example" || d.Source == "Laptop") && f.Action != "Disconnect" && f.Action != "Deploy" {
			return web.Abort(422)
		}
		d.NextCheck = 0
		switch f.Action {
		case "Pause":
			d.Automatic = false
			d.State = "Paused"
			d.Message = "Automatic checks paused."
		case "Rollback":
			if d.Previous == "" {
				return web.Abort(409)
			}
			d.State = "Rollback"
			d.Automatic = false
			d.Message = "Restoring the previous commit. Automatic checks paused."
		case "Disconnect":
			d.State = "Removing"
			d.Automatic = false
			d.Message = "Removing the local container."
		default:
			if f.Action == "Resume" {
				d.Automatic = true
			}
			d.State = "Queued"
			d.Message = "Waiting for the local runner."
		}
		d.Revision++
		record(d)
		if err = model.Save(r, d); err != nil {
			return web.Fail(err)
		}
		return web.JSON(d)
	})
}
func Preview(r *web.Request) *web.Response {
	return authorized(r, false, func(d *models.LocalDeployment) *web.Response {
		if !permitted(*d) {
			return web.Abort(403)
		}
		if d.Container == "" {
			return web.Abort(404)
		}
		ctx, cancel := context.WithTimeout(r, 6*time.Second)
		defer cancel()
		data, err := read(ctx, d.Container)
		if err != nil {
			return web.Abort(503)
		}
		if d.Runtime != "Static" {
			if safe, ok := staticsites.Document(data); ok {
				data = safe
			} else {
				data = "<pre>" + html.EscapeString(data) + "</pre>"
			}
		}
		return web.Text(data).WithHeader("Content-Type", "text/html; charset=utf-8").WithHeader("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'").WithHeader("Referrer-Policy", "no-referrer").WithHeader("X-Content-Type-Options", "nosniff")
	})
}
