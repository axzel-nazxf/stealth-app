package models

import "time"

type WorkspaceProject struct {
	ID        int64     `json:"id"`
	UserID    int64     `json:"-"`
	Name      string    `json:"name"`
	Revision  int64     `json:"revision"`
	CreatedAt time.Time `json:"-"`
	UpdatedAt time.Time `json:"-"`
}
