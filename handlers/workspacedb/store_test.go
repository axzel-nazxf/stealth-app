package workspacedb

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func products() database {
	return database{
		ID: uuid.NewString(), Name: "sales", Mode: "Shared", Backups: []snapshot{},
		Tables: []table{{Name: "products", Columns: []column{{"id", "INT"}, {"name", "VARCHAR(255)"}, {"stock", "INT"}}, Next: 3, Rows: [][]any{{float64(1), "Ann's shop", float64(5)}, {float64(2), "Paper", float64(1)}}}},
	}
}

func TestQueryScope(t *testing.T) {
	db := products()
	schema := "stealthdb" + strings.Repeat("a", 32)
	for _, q := range []string{"SELECT * FROM another", "SELECT * FROM sys.users", "SELECT * FROM products; SELECT 1", "SELECT * FROM products INTO OUTFILE 'x'", "DELETE FROM products", "SELECT SLEEP(1) FROM products", "SELECT * FROM products WHERE id=1 OR id=2", "SELECT * FROM products ORDER BY missing"} {
		if _, _, err := compile(db, schema, q); err == nil {
			t.Fatal(q)
		}
	}
	text, args, err := compile(db, schema, "SELECT name FROM products WHERE name = 'Ann''s shop' ORDER BY id DESC LIMIT 200")
	if err != nil || strings.Contains(text, "Ann") || len(args) != 1 || args[0] != "Ann's shop" || !strings.HasSuffix(text, "LIMIT 101") {
		t.Fatal(text, args, err)
	}
}

func TestInvalidCatalog(t *testing.T) {
	for _, change := range []func(*table){
		func(t *table) { t.Name = "bad.name" },
		func(t *table) { t.Columns[1].Type = "DOUBLE" },
		func(t *table) { t.Rows[0][1] = nil },
		func(t *table) { t.Rows[0][0] = float64(2) },
		func(t *table) { t.Rows[0][2] = float64(4.5) },
		func(t *table) { t.Next = 1 },
	} {
		data := catalog{Databases: []database{products()}}
		change(&data.Databases[0].Tables[0])
		if data.validate() == nil {
			t.Fatal("accepted invalid table")
		}
	}
}

func TestPrivateMySQL(t *testing.T) {
	dir := os.Getenv("STEALTH_TEST_MYSQL_DIR")
	if dir == "" {
		t.Skip("Use an isolated MySQL test socket")
	}
	t.Setenv("STEALTH_MYSQL_DIR", dir)
	ctx := context.Background()
	db, err := connect()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	conn, err := db.Conn(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	owner := uuid.NewString()
	w, err := open(ctx, conn, owner)
	if err != nil {
		t.Fatal(err)
	}
	d := products()
	next := catalog{Owner: owner, Databases: []database{d}}
	if err = w.save(ctx, next); err != nil {
		t.Fatal(err)
	}
	if !errors.Is(w.save(ctx, next), conflict) {
		t.Fatal("stale save")
	}
	check := func(q, want string) {
		t.Helper()
		r, err := w.query(ctx, d.ID, q)
		if err != nil || len(r.Rows) != 1 || r.Rows[0][0] != want {
			t.Fatal(q, r, err)
		}
	}
	check("SELECT count(*) AS products FROM products;", "2")
	check("SELECT name FROM products WHERE stock=5", "Ann's shop")
	check("SELECT SUM(stock) FROM products", "6")
	check("SELECT database()", "sales")
	w, err = open(ctx, conn, owner)
	if err != nil {
		t.Fatal(err)
	}
	next = w.data
	next.Databases = []database{products()}
	next.Databases[0].ID = d.ID
	next.Databases[0].Tables[0].Rows = next.Databases[0].Tables[0].Rows[1:]
	if err = w.save(ctx, next); err != nil {
		t.Fatal(err)
	}
	check("SELECT count(*) FROM products", "1")
	other, err := open(ctx, conn, uuid.NewString())
	if err != nil {
		t.Fatal(err)
	}
	if _, err = other.query(ctx, d.ID, "SELECT * FROM products"); !errors.Is(err, badQuery) {
		t.Fatal("read foreign database")
	}
	next = w.data
	next.Databases = []database{}
	if err = w.save(ctx, next); err != nil {
		t.Fatal(err)
	}
}
