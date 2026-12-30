package migrations

import (
	"context"
	"go.laravel.com/db"
	"go.laravel.com/schema"
)

func createCustomerConnections(ctx context.Context) error {
	if err := schema.Create(ctx, "mysql_connections", func(t *schema.Blueprint) {
		t.ForeignID("user_id").Constrained().CascadeOnDelete()
		t.String("database_id").Length(36)
		t.String("schema_id").Length(48)
		t.String("fingerprint").Length(64).Unique()
		t.String("address").Length(48)
		t.BigInteger("expires")
		t.Boolean("writable")
		t.Unique("user_id", "database_id")
	}); err != nil {
		return err
	}
	if err := schema.Create(ctx, "domain_routes", func(t *schema.Blueprint) {
		t.ForeignID("domain_check_id").Constrained().CascadeOnDelete()
		t.ForeignID("workspace_project_id").Constrained().CascadeOnDelete()
		t.String("target").Length(16)
		t.Primary("domain_check_id")
	}); err != nil {
		return err
	}
	_, err := db.Exec(ctx, `CREATE VIEW public.published_domain_routes AS
 SELECT c.challenge, c.hostname, r.target,
 CASE WHEN r.target='site' THEN s.site_key ELSE a.application_key END AS resource
 FROM domain_routes r JOIN domain_checks c ON c.id=r.domain_check_id
 JOIN workspace_projects p ON p.id=r.workspace_project_id AND p.user_id=c.user_id
 LEFT JOIN workspace_sites s ON s.workspace_project_id=p.id AND s.published_at IS NOT NULL
 LEFT JOIN workspace_applications a ON a.workspace_project_id=p.id
 WHERE c.verified>0 AND ((r.target='site' AND s.site_key IS NOT NULL) OR (r.target='backend' AND a.application_key IS NOT NULL))`)
	return err
}
