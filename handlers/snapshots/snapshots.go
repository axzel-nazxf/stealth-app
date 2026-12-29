package snapshots

import (
	"app/models"
	"context"
	"encoding/json"
	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"
	"regexp"
	"slices"
	"strings"
)

type node struct {
	ID         string  `json:"id"`
	Kind       string  `json:"kind"`
	Technology string  `json:"technology,omitempty"`
	X          float64 `json:"x"`
	Y          float64 `json:"y"`
	Stopped    bool    `json:"stopped"`
}
type link struct {
	Source string `json:"source"`
	Target string `json:"target"`
}
type project struct {
	Name   string `json:"name"`
	Source string `json:"source"`
	Layout []node `json:"layout"`
	Links  []link `json:"links"`
}
type Snapshot struct {
	Workspace string    `json:"workspace"`
	Projects  []project `json:"projects"`
}

func (f *Snapshot) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Workspace, rule.Required, rule.Max(60)), rule.Field(&f.Projects, rule.Required, rule.Max(25)))
}

type Removal struct {
	ID int64 `json:"id"`
}

func (f *Removal) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.ID, rule.Required))
}

var projectName = regexp.MustCompile("^[a-z0-9]+(-[a-z0-9]+)*$")
var serviceName = regexp.MustCompile("^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$")

func valid(projects []project) bool {
	names := map[string]bool{}
	for _, p := range projects {
		if !projectName.MatchString(p.Name) || len(p.Name) > 48 || names[p.Name] || len(p.Layout) > 25 || len(p.Links) > 300 || p.Layout == nil || p.Links == nil {
			return false
		}
		names[p.Name] = true
		if !slices.Contains([]string{"GitHub repository", "Upload files", "Docker image", "Template", "MySQL", "Empty project"}, p.Source) {
			return false
		}
		ids := map[string]bool{}
		for _, s := range p.Layout {
			if !serviceName.MatchString(s.ID) || ids[s.ID] || !slices.Contains([]string{"Web app", "API", "Worker", "Static site", "MySQL"}, s.Kind) {
				return false
			}
			if s.Technology != "" && (s.Kind == "MySQL" || !slices.Contains([]string{"laravel", "python", "react", "nodejs", "go", "nextjs"}, s.Technology)) {
				return false
			}
			ids[s.ID] = true
		}
		edges := map[link]bool{}
		for _, e := range p.Links {
			if !ids[e.Source] || !ids[e.Target] || e.Source == e.Target || edges[e] {
				return false
			}
			edges[e] = true
		}
	}
	return len(projects) > 0
}

func Index(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	rows, err := model.Query[models.WorkspaceSnapshot]().WhereEq("user_id", models.CurrentUser(r).ID).OrderByDesc("id").Limit(10).Get(r)
	if err != nil {
		return web.Fail(err)
	}
	if rows == nil {
		rows = []models.WorkspaceSnapshot{}
	}
	return web.JSON(rows).WithHeader("Cache-Control", "no-store")
}

func Store(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	f, err := r.Validate[Snapshot]()
	if err != nil {
		return web.Fail(err)
	}
	if !valid(f.Projects) || strings.ContainsAny(f.Workspace, "=:/@") {
		return web.Abort(422)
	}
	data, err := json.Marshal(f.Projects)
	if err != nil || len(data) > 262144 {
		return web.Abort(422)
	}
	row := models.WorkspaceSnapshot{UserID: models.CurrentUser(r).ID, Workspace: f.Workspace, Projects: string(data)}
	err = db.Transaction(r, func(ctx context.Context) error {
		if err := model.Create(ctx, &row); err != nil {
			return err
		}
		recent, err := model.Query[models.WorkspaceSnapshot]().WhereEq("user_id", row.UserID).OrderByDesc("id").Limit(10).Get(ctx)
		if err != nil {
			return err
		}
		if len(recent) == 10 {
			_, err = model.Query[models.WorkspaceSnapshot]().WhereEq("user_id", row.UserID).WhereLt("id", recent[9].ID).Delete(ctx)
		}
		return err
	})
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(row).WithHeader("Cache-Control", "no-store")
}
func Destroy(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	f, err := r.Validate[Removal]()
	if err != nil {
		return web.Fail(err)
	}
	n, err := model.Query[models.WorkspaceSnapshot]().WhereEq("user_id", models.CurrentUser(r).ID).WhereEq("id", f.ID).Delete(r)
	if err != nil {
		return web.Fail(err)
	}
	if n == 0 {
		return web.Abort(404)
	}
	return web.JSON(true)
}
