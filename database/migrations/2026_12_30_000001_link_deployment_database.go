package migrations

import (
	"context"
	"go.laravel.com/schema"
)

func linkDeploymentDatabase(ctx context.Context) error {
	return schema.Alter(ctx, "local_deployments", func(t *schema.Blueprint) {
		t.String("database_workspace").Default("")
	})
}
