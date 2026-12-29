package migrations

import (
	"context"
	"go.laravel.com/schema"
)

func applicationAccess(ctx context.Context) error {
	return schema.Alter(ctx, "local_deployments", func(t *schema.Blueprint) { t.Boolean("database_write").Default(false) })
}
