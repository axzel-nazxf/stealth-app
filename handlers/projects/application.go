package projects

import (
	"context"
	"errors"
	"os"
	"strconv"

	"github.com/google/uuid"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/hosting"
	"app/models"
	"app/runner"
)

type Application struct{}
type ApplicationRollback struct{}

var errApplicationLimit = errors.New("Your workspace has two backend projects. Delete a backend project to free a slot.")

type ApplicationUpload struct {
	Archive  *web.Upload `json:"archive"`
	Revision int64       `json:"revision"`
}

func (f *ApplicationUpload) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Archive, rule.Required, rule.File, rule.Max(runner.MaxArchive/1024)),
		rule.Field(&f.Revision, rule.Min(0)),
	)
}

type ApplicationRevision struct {
	Revision int64 `json:"revision"`
}

func (f *ApplicationRevision) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Revision, rule.Min(1)))
}

type applicationView struct {
	Enabled     bool   `json:"enabled"`
	Unavailable bool   `json:"unavailable"`
	URL         string `json:"url"`
	runner.Status
}

func applicationConfig(ctx context.Context) (runner.Client, hosting.Origin, error) {
	dashboard := config.From(ctx).App.URL
	client, err := runner.Connect(os.Getenv("STEALTH_RUNNER_URL"), os.Getenv("STEALTH_RUNNER_TOKEN"), dashboard, os.Getenv("STEALTH_RUNNER_CA_FILE"))
	if err != nil {
		return client, hosting.Origin{}, err
	}
	origin, err := hosting.ParsePrefixedOrigin(os.Getenv("STEALTH_APPLICATIONS_URL"), dashboard, os.Getenv("STEALTH_APPLICATIONS_HOST_PREFIX"))
	return client, origin, err
}

func applicationViewFor(ctx context.Context, projectID int64) (applicationView, error) {
	key, err := applicationKey(ctx, projectID)
	if err != nil {
		return applicationView{}, err
	}
	client, origin, err := applicationConfig(ctx)
	if err != nil {
		return applicationView{Unavailable: key != ""}, nil
	}
	view := applicationView{Enabled: true}
	if key != "" {
		view.Status, err = client.Show(ctx, key)
		view.Unavailable = err != nil
		if view.Running {
			view.URL = origin.SiteURL(key)
		}
	}
	return view, nil
}

func (Application) Store(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	client, _, err := applicationConfig(r)
	if err != nil {
		return web.Invalid("archive", "Backend hosting is unavailable.")
	}
	input, err := r.Validate[ApplicationUpload]()
	if err != nil {
		return web.Fail(err)
	}
	if response := limitApplicationChanges(r, project.UserID, "archive"); response != nil {
		return response
	}
	archive, err := input.Archive.Open()
	if err != nil {
		return web.Fail(err)
	}
	defer archive.Close()
	// The key survives a lost HTTP response, so project deletion can still find the workload.
	if err := db.Transaction(r, func(ctx context.Context) error {
		if _, err := model.Query[models.User]().LockForUpdate().Find(ctx, project.UserID); err != nil {
			return err
		}
		if _, err := lockProject(ctx, project); err != nil {
			return err
		}
		key, err := applicationKey(ctx, project.ID)
		if err != nil || key != "" {
			return err
		}
		count, err := db.SelectOne[int64](ctx, `SELECT count(*) FROM workspace_applications AS applications
JOIN workspace_projects AS projects ON projects.id = applications.workspace_project_id WHERE projects.user_id = ?`, project.UserID)
		if err != nil {
			return err
		}
		if count >= 2 {
			return errApplicationLimit
		}
		_, err = db.Exec(ctx, "INSERT INTO workspace_applications (workspace_project_id, application_key) VALUES (?, ?)", project.ID, uuid.NewString())
		return err
	}); err != nil {
		if errors.Is(err, errApplicationLimit) {
			return web.Invalid("archive", errApplicationLimit.Error())
		}
		return web.Fail(err)
	}
	err = changeApplication(r, project, func(ctx context.Context, key string) error {
		return client.Deploy(ctx, key, input.Revision, archive)
	})
	return applicationResponse(r, project.ID, "archive", "Application deployed.", err)
}

func (ApplicationRollback) Store(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	client, _, err := applicationConfig(r)
	if err != nil {
		return web.Invalid("revision", "Backend hosting is unavailable.")
	}
	input, err := r.Validate[ApplicationRevision]()
	if err != nil {
		return web.Fail(err)
	}
	if response := limitApplicationChanges(r, project.UserID, "revision"); response != nil {
		return response
	}
	err = changeApplication(r, project, func(ctx context.Context, key string) error {
		return client.Rollback(ctx, key, input.Revision)
	})
	return applicationResponse(r, project.ID, "revision", "Application rolled back.", err)
}

func limitApplicationChanges(r *web.Request, userID int64, field string) *web.Response {
	_, err := rate.Attempt(r, "application-deploy:"+strconv.FormatInt(userID, 10), rate.PerMinute(5))
	if limited, ok := errors.AsType[*rate.TooManyAttemptsError](err); ok {
		return web.Fail(limited.On(field, "Too many application changes. Try again in a minute."))
	}
	if err != nil {
		return web.Fail(err)
	}
	return nil
}

func changeApplication(ctx context.Context, project models.WorkspaceProject, change func(context.Context, string) error) error {
	return db.Transaction(ctx, func(ctx context.Context) error {
		if _, err := lockProject(ctx, project); err != nil {
			return err
		}
		key, err := applicationKey(ctx, project.ID)
		if err != nil {
			return err
		}
		if key == "" {
			return runner.ErrUnavailable
		}
		return change(ctx, key)
	})
}

func removeApplication(ctx context.Context, projectID int64) error {
	key, err := applicationKey(ctx, projectID)
	if err != nil || key == "" {
		return err
	}
	client, _, err := applicationConfig(ctx)
	if err != nil {
		return runner.ErrUnavailable
	}
	return client.Delete(ctx, key)
}

func applicationKey(ctx context.Context, projectID int64) (string, error) {
	return db.SelectOne[string](ctx, "SELECT COALESCE((SELECT application_key FROM workspace_applications WHERE workspace_project_id = ?), '')", projectID)
}

func lockProject(ctx context.Context, project models.WorkspaceProject) (models.WorkspaceProject, error) {
	return model.Query[models.WorkspaceProject]().WhereEq("user_id", project.UserID).LockForUpdate().Find(ctx, project.ID)
}

func applicationResponse(r *web.Request, projectID int64, field, notice string, err error) *web.Response {
	if message := applicationError(err); message != "" {
		return web.Invalid(field, message)
	}
	if err != nil {
		return web.Fail(err)
	}
	inertia.Flash(r, "notice", notice)
	return web.RedirectRoute("projects.show", projectID)
}

func applicationError(err error) string {
	if rejected, ok := errors.AsType[*runner.Rejected](err); ok {
		return rejected.Message
	}
	if errors.Is(err, runner.ErrUnavailable) {
		return runner.ErrUnavailable.Error()
	}
	return ""
}
