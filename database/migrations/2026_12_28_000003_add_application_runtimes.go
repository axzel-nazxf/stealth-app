package migrations

import (
	"context"
	"go.laravel.com/schema"
)

func addApplicationRuntimes(ctx context.Context) error {
	return schema.Alter(ctx, "local_deployments", func(t *schema.Blueprint) {
		t.String("runtime").Default("Static")
		t.String("source").Default("Public")
		t.BigInteger("next_check").Default(0)
	})
}
