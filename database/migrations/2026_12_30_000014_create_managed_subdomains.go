package migrations

import (
	"context"
	"go.laravel.com/db"
)

func createManagedSubdomains(ctx context.Context) error {
	if _, err := db.Exec(ctx, `CREATE TABLE managed_subdomains (
   label varchar(63) PRIMARY KEY,
   workspace_project_id bigint UNIQUE REFERENCES workspace_projects(id) ON DELETE SET NULL,
   target varchar(7) NOT NULL CHECK (target IN ('site','backend'))
 )`); err != nil {
		return err
	}
	_, err := db.Exec(ctx, `CREATE VIEW public.published_managed_subdomains AS
 SELECT m.label,m.target,CASE WHEN m.target='site' THEN s.site_key ELSE a.application_key END AS resource
 FROM managed_subdomains m
 LEFT JOIN workspace_sites s ON s.workspace_project_id=m.workspace_project_id AND s.published_at IS NOT NULL
 LEFT JOIN workspace_applications a ON a.workspace_project_id=m.workspace_project_id
 WHERE (m.target='site' AND s.site_key IS NOT NULL) OR (m.target='backend' AND a.application_key IS NOT NULL)`)
	return err
}
