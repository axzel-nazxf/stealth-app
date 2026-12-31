package workspacedb

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
)

type submission struct {
	Catalog string `json:"catalog"`
}

func (f *submission) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Catalog, rule.Required, rule.Max(maxBytes+4096)))
}

type statement struct {
	ID       string `json:"id"`
	SQL      string `json:"sql"`
	Owner    string `json:"owner"`
	Revision int64  `json:"revision"`
}

func (f *statement) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.SQL, rule.Required, rule.Max(4096)), rule.Field(&f.ID, rule.Required, rule.Max(36)))
}

type Queries struct{}

var slots = make(chan struct{}, 4)

func handle(r *web.Request, action string) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	user := models.CurrentUser(r)
	if _, err := rate.Attempt(r, "mysql:"+user.AuthIdentifier(), rate.PerMinute(60)); err != nil {
		return web.Fail(err)
	}
	owner := fmt.Sprintf("%dx%d", user.ID, user.CreatedAt.UnixMicro())
	var next catalog
	var q statement
	if action == "save" {
		form, err := r.Validate[submission]()
		if err != nil {
			return web.Fail(err)
		}
		if json.Unmarshal([]byte(form.Catalog), &next) != nil {
			return web.Abort(422)
		}
		if next.Owner != owner {
			return web.Abort(409)
		}
	}
	if action == "query" {
		input, err := r.Validate[statement]()
		if err != nil {
			return web.Fail(err)
		}
		q = input
		if q.Owner != owner {
			return web.Abort(409)
		}
	}
	select {
	case slots <- struct{}{}:
		defer func() { <-slots }()
	default:
		return web.Abort(503)
	}
	ctx, cancel := context.WithTimeout(r, 8*time.Second)
	defer cancel()
	db, err := connect()
	if err != nil {
		return web.Abort(503)
	}
	defer db.Close()
	conn, err := db.Conn(ctx)
	if err != nil {
		return web.Abort(503)
	}
	defer conn.Close()
	w, err := open(ctx, conn, owner)
	if err != nil {
		return web.Abort(503)
	}
	var data any
	switch action {
	case "save":
		err = w.save(ctx, next)
		if err == nil {
			slog.InfoContext(r, "MySQL workspace updated", "user_id", user.ID, "revision", w.data.Revision, "databases", len(next.Databases))
		}
		data = w.data
	case "query":
		if q.Revision != w.data.Revision {
			return web.Abort(409)
		}
		data, err = w.query(ctx, q.ID, q.SQL)
	default:
		data = w.data
	}
	switch {
	case errors.Is(err, conflict):
		return web.Abort(409)
	case errors.Is(err, full), errors.Is(err, capacity), errors.Is(err, invalid), errors.Is(err, badQuery), errors.Is(err, tooLarge):
		return web.JSON(map[string]string{"message": err.Error()}).WithStatus(422)
	case err != nil:
		return web.Abort(503)
	}
	return web.JSON(data).WithHeader("Cache-Control", "private, no-store")
}

func Index(r *web.Request) *web.Response           { return handle(r, "load") }
func Store(r *web.Request) *web.Response           { return handle(r, "save") }
func (Queries) Store(r *web.Request) *web.Response { return handle(r, "query") }
