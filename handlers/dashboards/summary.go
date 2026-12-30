package dashboards

import (
	"context"
	"time"

	"go.laravel.com/db"
)

type ProjectSummary struct {
	UpdatedAt        time.Time  `json:"updatedAt"`
	ID               int64      `json:"id"`
	Name             string     `json:"name"`
	Revision         int64      `json:"revision"`
	ServiceCount     int64      `json:"serviceCount"`
	PublishedAt      *time.Time `json:"publishedAt"`
	BackendProjectID *int64     `json:"backendProjectId"`
}

func ProjectSummaries(userID int64) *db.Query {
	services := db.Table("workspace_services").SelectRaw("count(*)").WhereColumn("workspace_services.workspace_project_id", "=", "projects.id")
	return db.Table("workspace_projects as projects").
		LeftJoin("workspace_sites as sites", "sites.workspace_project_id", "=", "projects.id").
		LeftJoin("workspace_applications as applications", "applications.workspace_project_id", "=", "projects.id").
		Select("projects.id", "projects.name", "projects.revision", "projects.updated_at", "sites.published_at", "applications.workspace_project_id as backend_project_id").
		SelectSub(services, "service_count").WhereEq("projects.user_id", userID)
}

type supportAction struct {
	SupportTicketID int64     `json:"ticketId"`
	Action          string    `json:"action"`
	CreatedAt       time.Time `json:"createdAt"`
}

type totals struct {
	Projects int   `json:"projects"`
	Services int   `json:"services"`
	Sites    int   `json:"sites"`
	Backends int   `json:"backends"`
	Bytes    int64 `json:"bytes"`
}

func workspaceTotals(ctx context.Context, id int64) (totals, error) {
	return db.SelectOne[totals](ctx, `
 SELECT count(*) AS projects, count(s.published_at) AS sites, count(a.workspace_project_id) AS backends,
 (SELECT count(*) FROM workspace_services v JOIN workspace_projects p ON p.id=v.workspace_project_id WHERE p.user_id=?) AS services,
 COALESCE((SELECT size_bytes FROM workspace_storage WHERE user_id=?),0) AS bytes
 FROM workspace_projects p
 LEFT JOIN workspace_sites s ON p.id=s.workspace_project_id
 LEFT JOIN workspace_applications a ON p.id=a.workspace_project_id
 WHERE p.user_id=?`, id, id, id)
}

type day struct {
	Date     string `json:"date"`
	Signups  int    `json:"signups"`
	Projects int    `json:"projects"`
}

func platformWeek(ctx context.Context) ([]day, error) {
	return db.Select[day](ctx, `
 WITH days AS (SELECT (now() AT TIME ZONE 'UTC')::date - n AS d FROM generate_series(0,6) n)
 SELECT to_char(d,'YYYY-MM-DD') AS date,
 (SELECT count(*) FROM users WHERE role='customer' AND created_at>=d AND created_at<d+1) AS signups,
 (SELECT count(*) FROM workspace_projects WHERE created_at>=d AND created_at<d+1) AS projects
 FROM days ORDER BY d`)
}
