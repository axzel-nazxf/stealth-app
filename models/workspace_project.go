package models

import (
	"context"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/db"
)

type WorkspaceProject struct {
	ID        int64     `json:"id"`
	UserID    int64     `json:"-"`
	Name      string    `json:"name"`
	Revision  int64     `json:"revision"`
	CreatedAt time.Time `json:"-"`
	UpdatedAt time.Time `json:"-"`
}

// RecordChange invalidates stale project edits while the caller holds the project lock.
func (p WorkspaceProject) RecordChange(ctx context.Context) error {
	_, err := db.Table("workspace_projects").WhereEq("id", p.ID).WhereEq("user_id", p.UserID).
		Update(ctx, db.Values{"revision": db.Raw("revision + 1"), "updated_at": date.Now(ctx)})
	return err
}
