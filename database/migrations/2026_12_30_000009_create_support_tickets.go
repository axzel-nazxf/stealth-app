package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createSupportTickets(ctx context.Context) error {
	return schema.Create(ctx, "support_tickets", func(t *schema.Blueprint) {
		t.ID()
		t.String("key").Unique()
		t.ForeignID("user_id").Constrained().CascadeOnDelete()
		t.String("subject").Length(100)
		t.String("topic").Length(32)
		t.String("workspace").Length(60)
		t.String("status").Length(24)
		t.Integer("version")
		t.Timestamps()
		t.Index("user_id", "updated_at")
		t.Index("status", "updated_at")
	})
}
