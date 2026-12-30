package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createWorkspaceStorage(ctx context.Context) error {
	if err := schema.Create(ctx, "workspace_storage", func(t *schema.Blueprint) {
		t.ForeignID("user_id").Constrained().CascadeOnDelete()
		t.Primary("user_id")
		t.BigInteger("revision")
		t.BigInteger("size_bytes")
		t.Text("buckets")
	}); err != nil {
		return err
	}
	return schema.Create(ctx, "workspace_files", func(t *schema.Blueprint) {
		t.ForeignID("user_id").Constrained().CascadeOnDelete()
		t.String("object_key").Length(36)
		t.Binary("content")
		t.Primary("user_id", "object_key")
	})
}
