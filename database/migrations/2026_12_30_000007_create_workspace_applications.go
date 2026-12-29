package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createWorkspaceApplications(ctx context.Context) error {
	return schema.Create(ctx, "workspace_applications", func(t *schema.Blueprint) {
		t.ForeignID("workspace_project_id").Constrained().CascadeOnDelete()
		t.String("application_key").Length(36).Unique()
		t.Primary("workspace_project_id")
	})
}
