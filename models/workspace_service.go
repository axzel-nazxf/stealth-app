package models

import "time"

type WorkspaceService struct {
	ID                 int64     `json:"id"`
	WorkspaceProjectID int64     `json:"-"`
	Name               string    `json:"name"`
	Kind               string    `json:"kind"`
	CreatedAt          time.Time `json:"-"`
	UpdatedAt          time.Time `json:"-"`
}
