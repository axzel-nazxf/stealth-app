package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createWorkspaceArchitectures(ctx context.Context) error {
	return schema.Create(ctx, "workspace_architectures", func(t *schema.Blueprint) {
		t.ForeignID("workspace_project_id").Constrained().CascadeOnDelete()
		t.Unique("workspace_project_id")
		t.Text("layout")
	})
}
