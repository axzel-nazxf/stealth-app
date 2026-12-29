package models

import "time"

type WorkspaceSnapshot struct {
	ID        int64     `json:"id"`
	UserID    int64     `json:"-"`
	Workspace string    `json:"workspace"`
	Projects  string    `json:"projects"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"-"`
}
