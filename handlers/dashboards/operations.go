package dashboards

import (
	"context"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/web"

	"app/models"
	"app/runner"
)

type backend struct {
	ProjectID      int64            `json:"projectId"`
	ProjectName    string           `json:"projectName"`
	ApplicationKey string           `json:"-"`
	URL            string           `json:"url,omitempty"`
	Status         *runner.Workload `json:"status"`
}

type runnerSummary struct {
	Capacity  int       `json:"capacity"`
	Used      int       `json:"used"`
	Operation string    `json:"operation"`
	CheckedAt time.Time `json:"checkedAt"`
	Issues    int       `json:"issues"`
}

func adminOverview(r *web.Request, props inertia.Props) error {
	client, _, err := runner.Configured(r)
	if err != nil {
		return nil
	}
	report, err := client.Overview(r)
	if err != nil {
		return nil
	}
	summary := runnerSummary{Capacity: report.Capacity, Used: len(report.Applications), Operation: report.Operation, CheckedAt: report.CheckedAt}
	var affected []string
	for key, status := range report.Applications {
		if status.Failed || (status.Current > 0 && !status.Running) {
			affected = append(affected, key)
		}
	}
	summary.Issues = len(affected)
	props["runnerSummary"] = summary
	if len(affected) == 0 || r.PathValue("section") != "incidents" {
		return nil
	}
	items, err := backendProjects().WhereIn("applications.application_key", affected).OrderBy("projects.id").Get[backend](r)
	if err != nil {
		return err
	}
	for i, item := range items {
		status := report.Applications[item.ApplicationKey]
		items[i].Status = &status
	}
	props["backends"] = items
	return nil
}

func backendProjects() *db.Query {
	return db.Table("workspace_applications as applications").
		Join("workspace_projects as projects", "projects.id", "=", "applications.workspace_project_id").
		Select("projects.id as project_id", "projects.name as project_name", "applications.application_key")
}

func customerBackends(ctx context.Context, userID int64, props inertia.Props) error {
	items, err := backendProjects().WhereEq("projects.user_id", userID).OrderByDesc("projects.updated_at").OrderByDesc("projects.id").Get[backend](ctx)
	if err != nil || len(items) == 0 {
		return err
	}
	props["backends"] = items
	client, origin, err := runner.Configured(ctx)
	if err != nil {
		return nil
	}
	report, err := client.Overview(ctx)
	if err != nil {
		return nil
	}
	props["runnerCheckedAt"] = report.CheckedAt
	for i, item := range items {
		status := report.Applications[item.ApplicationKey]
		items[i].Status = &status
		if status.Running && status.Current > 0 {
			items[i].URL = origin.SiteURL(item.ApplicationKey)
		}
	}
	return nil
}

type workspaceEvent struct {
	ResourceID int64     `json:"resourceId"`
	ProjectID  int64     `json:"projectId"`
	Name       string    `json:"name"`
	Action     string    `json:"action"`
	OccurredAt time.Time `json:"occurredAt"`
}

func workspaceActivity(ctx context.Context, userID int64, notices bool, props inertia.Props) error {
	if notices {
		actions, err := db.Table("support_messages as messages").
			Join("support_tickets as tickets", "tickets.id", "=", "messages.support_ticket_id").
			Select("messages.support_ticket_id", "messages.action", "messages.created_at").
			WhereEq("tickets.user_id", userID).WhereEq("messages.role", models.RoleAdmin).
			OrderByDesc("messages.created_at").OrderByDesc("messages.id").Limit(20).Get[supportAction](ctx)
		if err != nil {
			return err
		}
		props["supportActions"] = actions
		return nil
	}
	events, err := db.Select[workspaceEvent](ctx, `
 SELECT id AS resource_id, id AS project_id, name,
 CASE WHEN revision = 1 THEN 'Project created' ELSE 'Project updated' END AS action, updated_at AS occurred_at
 FROM workspace_projects WHERE user_id = ?
 UNION ALL
 SELECT s.id, p.id, p.name || ' / ' || s.name, 'Service added', s.created_at
 FROM workspace_services s JOIN workspace_projects p ON p.id = s.workspace_project_id WHERE p.user_id = ?
 UNION ALL
 SELECT s.id, p.id, p.name, 'Site published', s.published_at
 FROM workspace_sites s JOIN workspace_projects p ON p.id = s.workspace_project_id WHERE p.user_id = ? AND s.published_at IS NOT NULL
 ORDER BY occurred_at DESC, action, resource_id DESC LIMIT 30`, userID, userID, userID)
	if err != nil {
		return err
	}
	props["workspaceEvents"] = events
	return nil
}
