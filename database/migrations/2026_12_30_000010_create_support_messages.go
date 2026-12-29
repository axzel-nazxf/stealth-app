package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createSupportMessages(ctx context.Context) error {
	return schema.Create(ctx, "support_messages", func(t *schema.Blueprint) {
		t.ID()
		t.ForeignID("support_ticket_id").Constrained().CascadeOnDelete()
		t.String("role").Length(16)
		t.Text("text")
		t.String("action").Length(16)
		t.Timestamp("created_at")
		t.Index("support_ticket_id", "id")
	})
}
