package migrations

import (
	"context"
	"go.laravel.com/schema"
)

func addDeploymentHistory(ctx context.Context) error {
	return schema.Alter(ctx, "local_deployments", func(t *schema.Blueprint) {
		t.Text("history").Default("[]")
	})
}
