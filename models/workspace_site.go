package models

import "time"

type WorkspaceSite struct {
	ID                 int64      `json:"-"`
	WorkspaceProjectID int64      `json:"-"`
	SiteKey            string     `json:"-"`
	Revision           int64      `json:"revision"`
	FileCount          int        `json:"fileCount"`
	SizeBytes          int64      `json:"sizeBytes"`
	SPA                bool       `json:"spa" db:"spa"`
	PublishedAt        *time.Time `json:"publishedAt"`
	CreatedAt          time.Time  `json:"-"`
	UpdatedAt          time.Time  `json:"-"`
}
