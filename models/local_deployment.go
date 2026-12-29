package models

import "time"

type LocalDeployment struct {
	DatabaseWrite     bool      `json:"databaseWrite"`
	DatabaseWorkspace string    `json:"databaseWorkspace"`
	ID                int64     `json:"-"`
	UserID            int64     `json:"-"`
	Project           string    `json:"project"`
	Repository        string    `json:"repository"`
	Branch            string    `json:"branch"`
	Directory         string    `json:"directory"`
	State             string    `json:"state"`
	CommitID          string    `json:"commit"`
	Previous          string    `json:"previous"`
	Container         string    `json:"-"`
	Message           string    `json:"message"`
	History           string    `json:"-"`
	Runtime           string    `json:"runtime"`
	Source            string    `json:"source"`
	Due               int64     `json:"-"`
	NextCheck         int64     `json:"due"`
	Revision          int64     `json:"revision"`
	Automatic         bool      `json:"automatic"`
	CreatedAt         time.Time `json:"-"`
	UpdatedAt         time.Time `json:"updatedAt"`
}
