package projects

import (
	"context"
	"errors"
	"net/http"
	"strconv"

	"github.com/google/uuid"
	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
	"app/runner"
)

type Application struct{}
type ApplicationRollback struct{}

var errApplicationLimit = errors.New("Your workspace has two backend projects. Delete a backend project to free a slot.")

type ApplicationUpload struct {
	Repository string      `json:"repository"`
	Branch     string      `json:"branch"`
	Folder     string      `json:"folder"`
	Archive    *web.Upload `json:"archive"`
	Revision   int64       `json:"revision"`
}

func (f *ApplicationUpload) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Archive, rule.File, rule.Max(runner.MaxArchive/1024)),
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

func applicationViewFor(ctx context.Context, projectID int64) (applicationView, error) {
	key, err := applicationKey(ctx, projectID)
	if err != nil {
		return applicationView{}, err
	}
	client, origin, err := runner.Configured(ctx)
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
	client, _, err := runner.Configured(r)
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
	archive, err := sourceArchive(r, input.Archive, input.Repository, input.Branch, input.Folder, true)
	if err != nil {
		return web.Invalid("archive", err.Error())
	}
	if _, err := runner.ReadSource(archive, archive.Size()); err != nil {
		return web.Invalid("archive", err.Error())
	}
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
	err = changeApplication(r, project, client, func(ctx context.Context, key string) error {
		return client.Deploy(ctx, key, input.Revision, archive)
	})
	return applicationResponse(r, project.ID, "archive", "Application deployed.", err)
}

func (ApplicationRollback) Store(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	client, _, err := runner.Configured(r)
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
	err = changeApplication(r, project, client, func(ctx context.Context, key string) error {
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

func changeApplication(ctx context.Context, project models.WorkspaceProject, client runner.Client, change func(context.Context, string) error) error {
	var rejection error
	err := db.Transaction(ctx, func(ctx context.Context) error {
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
		if err := change(ctx, key); err != nil {
			rejected, ok := errors.AsType[*runner.Rejected](err)
			if !ok || rejected.Status != http.StatusServiceUnavailable {
				return err
			}
			// Preserve the key after transport failures or when the runner still has state.
			status, lookupErr := client.Show(ctx, key)
			if lookupErr != nil || status != (runner.Status{}) {
				return err
			}
			if _, deleteErr := db.Table("workspace_applications").WhereEq("workspace_project_id", project.ID).WhereEq("application_key", key).Delete(ctx); deleteErr != nil {
				return deleteErr
			}
			rejection = err
			return nil
		}
		return project.RecordChange(ctx)
	})
	if err != nil {
		return err
	}
	return rejection
}

func removeApplication(ctx context.Context, projectID int64) error {
	key, err := applicationKey(ctx, projectID)
	if err != nil || key == "" {
		return err
	}
	client, _, err := runner.Configured(ctx)
	if err != nil {
		return runner.ErrUnavailable
	}
	return client.Delete(ctx, key)
}

func applicationKey(ctx context.Context, projectID int64) (string, error) {
	return db.SelectOne[string](ctx, "SELECT COALESCE((SELECT application_key FROM workspace_applications WHERE workspace_project_id = ?), '')", projectID)
}

func applicationResponse(r *web.Request, projectID int64, field, notice string, err error) *web.Response {
	if rejected, ok := errors.AsType[*runner.Rejected](err); ok && rejected.Status == http.StatusConflict {
		return web.Invalid("revision", rejected.Message)
	}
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
