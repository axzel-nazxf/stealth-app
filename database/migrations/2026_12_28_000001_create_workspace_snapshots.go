package migrations

import (
	"context"
	"go.laravel.com/schema"
)

func createWorkspaceSnapshots(ctx context.Context) error {
	return schema.Create(ctx, "workspace_snapshots", func(t *schema.Blueprint) {
		t.ID()
		t.ForeignID("user_id").Constrained().CascadeOnDelete()
		t.String("workspace")
		t.Text("projects")
		t.Timestamps()
	})
}
