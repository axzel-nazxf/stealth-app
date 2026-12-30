package migrations

import (
	"context"
	"go.laravel.com/schema"
)

func createDomainChecks(ctx context.Context) error {
	return schema.Create(ctx, "domain_checks", func(t *schema.Blueprint) {
		t.ID()
		t.ForeignID("user_id").Constrained().CascadeOnDelete()
		t.String("hostname").Length(240)
		t.String("challenge").Length(36).Unique()
		t.BigInteger("verified")
		t.Unique("user_id", "hostname")
	})
}
