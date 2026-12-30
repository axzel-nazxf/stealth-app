package projects

import (
	"context"
	"errors"
	"strconv"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
)

type Services struct{}

type ServiceDefinition struct {
	Name string `json:"serviceName"`
	Kind string `json:"kind"`
}

func (f *ServiceDefinition) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required, rule.Max(48)),
		rule.Field(&f.Kind, rule.Required, rule.In("Web app", "API", "Worker", "Static site", "MySQL")),
	)
}

var errServiceCapacity = errors.New("service definition limit exceeded")

func (Services) Store(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	input, err := r.Validate[ServiceDefinition]()
	if err != nil {
		return web.Fail(err)
	}
	if !resourceName.MatchString(input.Name) {
		return web.Invalid("serviceName", nameMessage)
	}
	err = db.Transaction(r, func(ctx context.Context) error {
		if _, err := lockProject(ctx, project); err != nil {
			return err
		}
		count, err := model.Query[models.WorkspaceService]().WhereEq("workspace_project_id", project.ID).Count(ctx)
		if err != nil {
			return err
		}
		if count >= 25 {
			return errServiceCapacity
		}
		if err := model.Create(ctx, &models.WorkspaceService{WorkspaceProjectID: project.ID, Name: input.Name, Kind: input.Kind}); err != nil {
			return err
		}
		return project.RecordChange(ctx)
	})
	switch {
	case errors.Is(err, errServiceCapacity):
		return web.Invalid("serviceName", "A project can contain up to 25 service definitions.")
	case db.IsUniqueViolation(err):
		return web.Invalid("serviceName", "A service with this name already exists in the project.")
	case err != nil:
		return web.Fail(err)
	}
	inertia.Flash(r, "notice", "Service definition added.")
	return web.RedirectRoute("projects.show", project.ID)
}

func (Services) Destroy(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	id, err := strconv.ParseInt(r.PathValue("service"), 10, 64)
	if err != nil || id < 1 {
		return web.Abort(404)
	}
	err = db.Transaction(r, func(ctx context.Context) error {
		if _, err := lockProject(ctx, project); err != nil {
			return err
		}
		deleted, err := model.Query[models.WorkspaceService]().WhereEq("id", id).WhereEq("workspace_project_id", project.ID).Delete(ctx)
		if err != nil {
			return err
		}
		if deleted == 0 {
			return &db.NotFoundError{}
		}
		return project.RecordChange(ctx)
	})
	if err != nil {
		return web.Fail(err)
	}
	inertia.Flash(r, "notice", "Service definition removed.")
	return web.RedirectRoute("projects.show", project.ID)
}
