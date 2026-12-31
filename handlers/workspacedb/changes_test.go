package workspacedb

import "testing"

func TestDirectWritesPreserveExistingCatalog(t *testing.T) {
	productDB := products()
	current := catalog{Databases: []database{productDB}}
	next, count, id, err := mutate(current, productDB.ID, "INSERT INTO products (name, stock) VALUES ('Ben''s, pen', 5)")
	if err != nil || count != 1 || id != 3 {
		t.Fatalf("insert returned %d, %d, %v", count, id, err)
	}
	if len(current.Databases[0].Tables[0].Rows) != 2 || next.Databases[0].Tables[0].Rows[2][1] != "Ben's, pen" {
		t.Fatal("insert changed the prior revision")
	}
	if _, _, _, err = mutate(next, productDB.ID, "UPDATE products SET stock=7 WHERE id=3"); err != nil {
		t.Fatal(err)
	}
	for _, query := range []string{"DELETE FROM products", "DELETE FROM products WHERE id=1 OR id=2", "INSERT INTO another.products (name, stock) VALUES ('Pen', 5)", "UPDATE products SET id=4 WHERE id=1", "INSERT INTO products (name, stock) VALUES ('Pen', 1.2)"} {
		if _, _, _, err = mutate(current, productDB.ID, query); err == nil {
			t.Fatalf("accepted %q", query)
		}
	}
}
