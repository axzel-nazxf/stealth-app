package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createWorkspaceServices(ctx context.Context) error {
	return schema.Create(ctx, "workspace_services", func(t *schema.Blueprint) {
		t.ID()
		t.ForeignID("workspace_project_id").Constrained().CascadeOnDelete()
		t.String("name").Length(48)
		t.String("kind").Length(16)
		t.Timestamps()

		t.Unique("workspace_project_id", "name")
	})
}
