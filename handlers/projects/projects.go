package projects

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"unicode/utf8"

	"go.laravel.com/auth"
	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/handlers/dashboards"
	"app/hosting"
	"app/models"
)

var errProjectChanged = errors.New("This project changed. Review the project before deleting it.")

var resourceName = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

const nameMessage = "Use lowercase letters, numbers and single hyphens between words."

type ProjectName struct {
	Name string `json:"name"`
}

func (f *ProjectName) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Name, rule.Required, rule.Max(48)))
}

type ProjectEdit struct {
	Name     string `json:"name"`
	Revision int64  `json:"revision"`
}

func (f *ProjectEdit) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Name, rule.Required, rule.Max(48)), rule.Field(&f.Revision, rule.Min(1)))
}

type ProjectRemoval struct {
	Revision int64 `json:"revision"`
}

func (f *ProjectRemoval) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Revision, rule.Min(1)))
}

type filters struct {
	Search string `json:"q"`
	Order  string `json:"sort"`
	State  string `json:"state"`
}

func Index(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	filter, err := r.Query[filters]()
	if err != nil {
		return web.Fail(err)
	}
	filter.Search = strings.TrimSpace(filter.Search)
	if utf8.RuneCountInString(filter.Search) > 100 {
		return web.Abort(400)
	}
	q := dashboards.ProjectSummaries(models.CurrentUser(r).ID)
	if filter.Search != "" {
		q = q.WhereRaw("strpos(lower(projects.name || ' #' || projects.id),lower(?)) > 0", filter.Search)
	}
	switch filter.State {
	case "published":
		q = q.WhereNotNull("sites.published_at")
	case "backend":
		q = q.WhereNotNull("applications.workspace_project_id")
	case "draft":
		q = q.WhereNull("sites.published_at").WhereNull("applications.workspace_project_id")
	default:
		filter.State = ""
	}
	switch filter.Order {
	case "name":
		q = q.OrderBy("projects.name")
	case "updated":
		q = q.OrderByDesc("projects.updated_at")
	default:
		filter.Order = ""
	}
	projects, err := q.OrderByDesc("projects.id").Paginate[dashboards.ProjectSummary](r, r.Page(20))
	if err != nil {
		return web.Fail(err)
	}
	return dashboards.Projects(r, inertia.Props{"filters": filter, "projects": projects.Items(), "page": projects.CurrentPage(), "lastPage": projects.LastPage()})
}

func Show(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	services, err := model.Query[models.WorkspaceService]().WhereEq("workspace_project_id", project.ID).OrderBy("name").Get(r)
	if err != nil {
		return web.Fail(err)
	}
	layout, err := architectureFor(r, project.ID, services)
	if err != nil {
		return web.Fail(err)
	}
	site, err := hosting.Site(r, project.ID)
	if err != nil {
		return web.Fail(err)
	}
	application, err := applicationViewFor(r, project.ID)
	if err != nil {
		return web.Fail(err)
	}
	origin, originErr := hosting.ConfiguredOrigin(r)
	var address *subdomain
	if originErr == nil {
		value, err := projectSubdomain(r, project.ID, origin)
		if err != nil {
			return web.Fail(err)
		}
		address = &value
	}
	siteURL := ""
	if originErr == nil && site.PublishedAt != nil {
		siteURL = origin.SiteURL(site.SiteKey)
	}
	return dashboards.Projects(r, inertia.Props{
		"project": project, "services": services, "architecture": layout, "subdomain": address, "application": application, "hosting": inertia.Props{
			"enabled": originErr == nil, "site": site, "url": siteURL,
		},
	})
}

func Store(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	input, err := r.Validate[ProjectName]()
	if err != nil {
		return web.Fail(err)
	}
	if !resourceName.MatchString(input.Name) {
		return web.Invalid("name", nameMessage)
	}
	project := models.WorkspaceProject{UserID: models.CurrentUser(r).ID, Name: input.Name, Revision: 1}
	if err := model.Create(r, &project); err != nil {
		return projectWriteError(err)
	}
	inertia.Flash(r, "notice", "Project created.")
	return web.RedirectRoute("projects.show", project.ID)
}

func Update(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	input, err := r.Validate[ProjectEdit]()
	if err != nil {
		return web.Fail(err)
	}
	if !resourceName.MatchString(input.Name) {
		return web.Invalid("name", nameMessage)
	}
	updated, err := model.Query[models.WorkspaceProject]().WhereEq("id", project.ID).WhereEq("user_id", project.UserID).
		WhereEq("revision", input.Revision).Update(r, db.Values{
		"name": input.Name, "revision": input.Revision + 1, "updated_at": date.Now(r),
	})
	if err != nil {
		return projectWriteError(err)
	}
	if updated == 0 {
		return web.Invalid("revision", "This project changed. Review the latest name and try again.")
	}
	inertia.Flash(r, "notice", "Project name saved.")
	return web.RedirectRoute("projects.show", project.ID)
}

func Destroy(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	input, err := r.Validate[ProjectRemoval]()
	if err != nil {
		return web.Fail(err)
	}
	err = db.Transaction(r, func(ctx context.Context) error {
		locked, err := lockProject(ctx, project)
		if err != nil {
			return err
		}
		if locked.Revision != input.Revision {
			return errProjectChanged
		}
		if err := removeApplication(ctx, project.ID); err != nil {
			return err
		}
		_, err = model.Query[models.WorkspaceProject]().WhereEq("id", project.ID).Delete(ctx)
		return err
	})
	if errors.Is(err, errProjectChanged) {
		return web.Invalid("revision", errProjectChanged.Error())
	}
	if message := applicationError(err); message != "" {
		return web.Invalid("revision", message)
	}
	if err != nil {
		return web.Fail(err)
	}
	inertia.Flash(r, "notice", "Project deleted.")
	return web.RedirectRoute("dashboard")
}

func ownedProject(r *web.Request) (models.WorkspaceProject, *web.Response) {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return models.WorkspaceProject{}, web.Fail(err)
	}
	project, err := model.Query[models.WorkspaceProject]().WhereEq("user_id", models.CurrentUser(r).ID).Find(r, r.PathValue("project"))
	if err != nil {
		return models.WorkspaceProject{}, web.Fail(err)
	}
	return project, nil
}

func lockProject(ctx context.Context, project models.WorkspaceProject) (models.WorkspaceProject, error) {
	return model.Query[models.WorkspaceProject]().WhereEq("user_id", project.UserID).LockForUpdate().Find(ctx, project.ID)
}

func projectWriteError(err error) *web.Response {
	if db.IsUniqueViolation(err) {
		return web.Invalid("name", "A project with this name already exists in your workspace.")
	}
	return web.Fail(err)
}
