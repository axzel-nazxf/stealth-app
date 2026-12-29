package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createReservedSiteAddresses(ctx context.Context) error {
	return schema.Create(ctx, "reserved_site_addresses", func(t *schema.Blueprint) {
		t.String("site_key").Length(36).Primary()
	})
}
