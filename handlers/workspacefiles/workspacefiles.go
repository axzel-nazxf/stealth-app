package workspacefiles

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
)

type change struct {
	Catalog string        `json:"catalog"`
	Files   []*web.Upload `json:"files"`
}

func (f *change) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Catalog, rule.Required, rule.Max(1<<20)))
}

func Index(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	data, err := readCatalog(r, models.CurrentUser(r).ID)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(data).WithHeader("Cache-Control", "private, no-store")
}

var writes = make(chan struct{}, 2)

func Store(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	user := models.CurrentUser(r)
	if _, err := rate.Attempt(r, "storage-write:"+user.AuthIdentifier(), rate.PerMinute(40)); err != nil {
		return web.Fail(err)
	}
	select {
	case writes <- struct{}{}:
		defer func() { <-writes }()
	default:
		return web.Abort(http.StatusServiceUnavailable)
	}
	form, err := r.Validate[change]()
	if err != nil {
		return web.Fail(err)
	}
	var next catalog
	if json.Unmarshal([]byte(form.Catalog), &next) != nil || len(form.Files) > 50 {
		return web.Abort(422)
	}
	if next.Owner != user.ID {
		return web.Abort(409)
	}
	var bytes int64
	for _, file := range form.Files {
		if file == nil {
			return web.Abort(422)
		}
		bytes += file.Size
	}
	if bytes > MaxUpload {
		return web.Abort(413)
	}
	err = next.save(r, form.Files)
	switch {
	case errors.Is(err, errConflict):
		return web.Abort(409)
	case errors.Is(err, errQuota), errors.Is(err, errFull), errors.Is(err, errInvalid):
		return web.JSON(map[string]string{"message": err.Error()}).WithStatus(422)
	case err != nil:
		return web.Fail(err)
	}
	slog.InfoContext(r, "Private storage updated", "user_id", user.ID, "revision", next.Revision, "uploads", len(form.Files), "bytes", bytes)
	return web.JSON(next).WithHeader("Cache-Control", "private, no-store")
}

func Show(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	key := r.PathValue("object")
	if !validID(key) {
		return web.Abort(404)
	}
	user := models.CurrentUser(r)
	if _, err := rate.Attempt(r, "storage-read:"+user.AuthIdentifier(), rate.PerMinute(600)); err != nil {
		return web.Fail(err)
	}
	files, err := db.Table("workspace_files").WhereEq("user_id", user.ID).WhereEq("object_key", key).Select("content").Get[struct{ Content []byte }](r)
	if err != nil {
		return web.Fail(err)
	}
	if len(files) == 0 {
		return web.Abort(404)
	}
	return web.StreamDownload("file", func(w io.Writer) error { _, err := w.Write(files[0].Content); return err }).
		WithHeader("Content-Type", "application/octet-stream").
		WithHeader("X-Content-Type-Options", "nosniff").
		WithHeader("Content-Security-Policy", "default-src 'none'; sandbox").
		WithHeader("Cache-Control", "private, no-store")
}
