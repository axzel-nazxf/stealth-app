package projects

import (
	"errors"
	"os"
	"strconv"

	"go.laravel.com/inertia"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/hosting"
)

type Deployment struct{}

type DeploymentUpload struct {
	Repository string      `json:"repository"`
	Branch     string      `json:"branch"`
	Folder     string      `json:"folder"`
	Archive    *web.Upload `json:"archive"`
	Revision   int64       `json:"revision"`
	SPA        bool        `json:"spa"`
}

func (f *DeploymentUpload) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Archive, rule.File, rule.Max(hosting.MaxUploadBytes/1024)),
		rule.Field(&f.Revision, rule.Min(0)),
	)
}

var activeUploads = make(chan struct{}, 2)

func (Deployment) Store(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	if _, err := hosting.ConfiguredOrigin(r); err != nil {
		return web.Invalid("archive", "Hosting is unavailable until a site origin is configured.")
	}
	input, err := r.Validate[DeploymentUpload]()
	if err != nil {
		return web.Fail(err)
	}
	if _, err = rate.Attempt(r, "site-upload:"+strconv.FormatInt(project.UserID, 10), rate.PerMinute(8)); err != nil {
		if limited, ok := errors.AsType[*rate.TooManyAttemptsError](err); ok {
			return web.Fail(limited.On("archive", "Too many upload attempts. Try again in a minute."))
		}
		return web.Fail(err)
	}
	select {
	case activeUploads <- struct{}{}:
		defer func() { <-activeUploads }()
	default:
		return web.Invalid("archive", "Hosting is busy. Try the upload again shortly.")
	}
	file, err := sourceArchive(r, input.Archive, input.Repository, input.Branch, input.Folder, false)
	if err != nil {
		return web.Invalid("archive", err.Error())
	}
	bundle, err := hosting.ReadBundle(file, file.Size())
	if err != nil {
		return web.Invalid("archive", err.Error())
	}
	keys, err := hosting.SiteKeys(os.Getenv("STEALTH_SITES_KEYS"))
	if err != nil {
		return web.Invalid("archive", "Hosting addresses are unavailable.")
	}
	err = hosting.Publish(r, project, input.Revision, bundle, input.SPA, keys)
	switch {
	case errors.Is(err, hosting.ErrSiteCapacity):
		return web.Invalid("archive", hosting.ErrSiteCapacity.Error())
	case errors.Is(err, hosting.ErrSiteQuota):
		return web.Invalid("archive", "Your workspace has reached its 64 MiB hosting limit. Unpublish a site to free space.")
	case errors.Is(err, hosting.ErrSiteChanged):
		return web.Invalid("revision", "This site changed. Review the current deployment and try again.")
	case err != nil:
		return web.Fail(err)
	}
	inertia.Flash(r, "notice", "Deployment published.")
	return web.RedirectRoute("projects.show", project.ID)
}

func (Deployment) Destroy(r *web.Request) *web.Response {
	project, response := ownedProject(r)
	if response != nil {
		return response
	}
	input, err := r.Validate[ProjectRemoval]()
	if err != nil {
		return web.Fail(err)
	}
	err = hosting.Unpublish(r, project, input.Revision)
	if errors.Is(err, hosting.ErrSiteChanged) {
		return web.Invalid("revision", "This site changed. Review the current deployment and try again.")
	}
	if err != nil {
		return web.Fail(err)
	}
	inertia.Flash(r, "notice", "Site unpublished.")
	return web.RedirectRoute("projects.show", project.ID)
}
