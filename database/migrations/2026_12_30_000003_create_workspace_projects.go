package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createWorkspaceProjects(ctx context.Context) error {
	return schema.Create(ctx, "workspace_projects", func(t *schema.Blueprint) {
		t.ID()
		t.ForeignID("user_id").Constrained().CascadeOnDelete()
		t.String("name").Length(48)
		t.BigInteger("revision")
		t.Timestamps()

		t.Unique("user_id", "name")
		t.Index("user_id", "id")
	})
}
