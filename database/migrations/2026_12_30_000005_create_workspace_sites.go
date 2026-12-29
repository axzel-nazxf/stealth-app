package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createWorkspaceSites(ctx context.Context) error {
	return schema.Create(ctx, "workspace_sites", func(t *schema.Blueprint) {
		t.ID()
		t.ForeignID("workspace_project_id").Constrained().CascadeOnDelete()
		t.String("site_key").Length(36).Unique()
		t.BigInteger("revision")
		t.Integer("file_count")
		t.BigInteger("size_bytes")
		t.Boolean("spa")
		t.Timestamp("published_at").Nullable()
		t.Timestamps()
		t.Unique("workspace_project_id")
	})
}
