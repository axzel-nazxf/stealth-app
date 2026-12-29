package migrations

import (
	"context"
	"go.laravel.com/schema"
)

func createLocalDeployments(ctx context.Context) error {
	return schema.Create(ctx, "local_deployments", func(t *schema.Blueprint) {
		t.ID()
		t.ForeignID("user_id").Constrained().CascadeOnDelete()
		for _, col := range []string{"project", "repository", "branch", "directory", "state", "commit_id", "previous", "container", "message"} {
			t.String(col)
		}
		t.BigInteger("due")
		t.BigInteger("revision")
		t.Boolean("automatic")
		t.Timestamps()
		t.Unique("user_id", "project")
	})
}
