package projects

import (
	"context"
	"encoding/json"
	"errors"
	"slices"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
)

type Architecture struct{}

type servicePosition struct {
	Service int64 `json:"service"`
	X       int   `json:"x"`
	Y       int   `json:"y"`
}

type serviceLink struct {
	Source int64 `json:"source"`
	Target int64 `json:"target"`
}

type architectureLayout struct {
	Positions []servicePosition `json:"positions"`
	Links     []serviceLink     `json:"links"`
}

type architectureUpdate struct {
	Revision  int64             `json:"revision"`
	Positions []servicePosition `json:"positions"`
	Links     []serviceLink     `json:"links"`
}

func (f *architectureUpdate) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Revision, rule.Required, rule.Min(1)),
		rule.Field(&f.Positions, rule.Max(25)),
		rule.Field(&f.Links, rule.Max(600)),
	)
}

var (
	errArchitectureStale     = errors.New("The project changed. Load the latest architecture before saving.")
	errArchitecturePositions = errors.New("Each position must belong to a different service in this project and fit on the canvas.")
	errArchitectureLinks     = errors.New("Each connection must be unique and join two different services in this project.")
)

func (Architecture) Update(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	input, err := r.Validate[architectureUpdate]()
	if err != nil {
		return web.Fail(err)
	}
	err = db.Transaction(r, func(ctx context.Context) error {
		current, err := lockProject(ctx, project)
		if err != nil {
			return err
		}
		if current.Revision != input.Revision {
			return errArchitectureStale
		}
		services, err := model.Query[models.WorkspaceService]().WhereEq("workspace_project_id", project.ID).Get(ctx)
		if err != nil {
			return err
		}
		layout := architectureLayout{Positions: input.Positions, Links: input.Links}
		if err := layout.validate(serviceIDs(services)); err != nil {
			return err
		}
		encoded, err := json.Marshal(layout)
		if err != nil {
			return err
		}
		_, err = db.Table("workspace_architectures").Upsert(ctx,
			[]db.Values{{"workspace_project_id": project.ID, "layout": string(encoded)}},
			[]string{"workspace_project_id"}, []string{"layout"})
		if err != nil {
			return err
		}
		return current.RecordChange(ctx)
	})
	switch {
	case errors.Is(err, errArchitectureStale):
		return web.Invalid("revision", err.Error())
	case errors.Is(err, errArchitecturePositions):
		return web.Invalid("positions", err.Error())
	case errors.Is(err, errArchitectureLinks):
		return web.Invalid("links", err.Error())
	case err != nil:
		return web.Fail(err)
	}
	inertia.Flash(r, "notice", "Architecture saved.")
	return web.RedirectRoute("projects.show", project.ID)
}

func (l architectureLayout) validate(services map[int64]bool) error {
	const extent = 10_000
	positioned := make(map[int64]bool, len(l.Positions))
	for _, position := range l.Positions {
		if !services[position.Service] || positioned[position.Service] ||
			position.X < -extent || position.X > extent || position.Y < -extent || position.Y > extent {
			return errArchitecturePositions
		}
		positioned[position.Service] = true
	}
	linked := make(map[serviceLink]bool, len(l.Links))
	for _, link := range l.Links {
		if !services[link.Source] || !services[link.Target] || link.Source == link.Target || linked[link] {
			return errArchitectureLinks
		}
		linked[link] = true
	}
	return nil
}

func architectureFor(ctx context.Context, projectID int64, services []models.WorkspaceService) (architectureLayout, error) {
	layout := architectureLayout{}
	stored, err := db.SelectOne[string](ctx,
		"SELECT COALESCE((SELECT layout FROM workspace_architectures WHERE workspace_project_id = ?), '{}')", projectID)
	if err != nil {
		return layout, err
	}
	if err := json.Unmarshal([]byte(stored), &layout); err != nil {
		return layout, err
	}
	ids := serviceIDs(services)
	layout.Positions = slices.DeleteFunc(layout.Positions, func(p servicePosition) bool { return !ids[p.Service] })
	layout.Links = slices.DeleteFunc(layout.Links, func(l serviceLink) bool { return !ids[l.Source] || !ids[l.Target] })
	return layout, nil
}

func serviceIDs(services []models.WorkspaceService) map[int64]bool {
	ids := make(map[int64]bool, len(services))
	for _, service := range services {
		ids[service.ID] = true
	}
	return ids
}
