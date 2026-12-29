package migrations

import (
	"context"

	"go.laravel.com/db"
	"go.laravel.com/schema"
)

func createWorkspaceSiteAssets(ctx context.Context) error {
	if err := schema.Create(ctx, "workspace_site_assets", func(t *schema.Blueprint) {
		t.ForeignID("workspace_site_id").Constrained().CascadeOnDelete()
		t.String("path").Length(240)
		t.String("media_type").Length(80)
		t.Binary("content")
		t.Primary("workspace_site_id", "path")
	}); err != nil {
		return err
	}
	_, err := db.Exec(ctx, `CREATE VIEW published_site_assets AS
SELECT sites.site_key, assets.path, assets.media_type, assets.content, sites.revision, sites.spa
FROM workspace_site_assets AS assets
JOIN workspace_sites AS sites ON sites.id = assets.workspace_site_id
WHERE sites.published_at IS NOT NULL`)
	return err
}
