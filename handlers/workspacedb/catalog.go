package workspacedb

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

const maxBytes = 4 << 20
const maxDatabases = 64

var (
	identifier = regexp.MustCompile("^[a-zA-Z_][a-zA-Z0-9_]{0,63}$")
	schemaName = regexp.MustCompile("^stealthdb[a-f0-9]{32}$")
	invalid    = errors.New("Check table names, field types, unique IDs and row values.")
	full       = errors.New("Use up to 2 databases, 12 tables, 5,000 rows and 4 MiB per workspace including snapshots.")
	conflict   = errors.New("The database changed in another session. Reload before editing.")
	capacity   = errors.New("The shared MySQL server has reached its database limit.")
)

type catalog struct {
	Owner     string     `json:"owner"`
	Revision  int64      `json:"revision"`
	Version   string     `json:"version"`
	Databases []database `json:"databases"`
}
type database struct {
	ID      string     `json:"id"`
	Name    string     `json:"name"`
	Mode    string     `json:"mode"`
	Tables  []table    `json:"tables"`
	Backups []snapshot `json:"backups"`
}
type snapshot struct {
	At     int64   `json:"at"`
	Tables []table `json:"tables"`
}
type table struct {
	Name    string   `json:"name"`
	Columns []column `json:"columns"`
	Rows    [][]any  `json:"rows"`
	Next    int64    `json:"next"`
}
type column struct {
	Name string `json:"name"`
	Type string `json:"type"`
}

// Only server-side metadata maps a customer's logical IDs to physical MySQL schemas.
type manifest struct {
	Schemas   map[string]string
	Databases []database
}

func unique(names map[string]bool, name string) bool {
	key := strings.ToLower(name)
	if !identifier.MatchString(name) || names[key] {
		return false
	}
	names[key] = true
	return true
}
func (c catalog) validate() error {
	if c.Databases == nil {
		return invalid
	}
	if len(c.Databases) > 2 {
		return full
	}
	tables, rows := 0, 0
	ids, names := map[string]bool{}, map[string]bool{}
	for _, d := range c.Databases {
		if len(d.ID) != 36 || uuid.Validate(d.ID) != nil || ids[d.ID] || !unique(names, d.Name) || d.Mode != "Shared" || d.Backups == nil || len(d.Backups) > 5 {
			return invalid
		}
		ids[d.ID] = true
		check := func(list []table) error {
			if list == nil {
				return invalid
			}
			taken := map[string]bool{}
			for _, t := range list {
				tables++
				rows += len(t.Rows)
				if tables > 12 || rows > 5000 {
					return full
				}
				if !unique(taken, t.Name) || !t.valid() {
					return invalid
				}
			}
			return nil
		}
		if err := check(d.Tables); err != nil {
			return err
		}
		times := map[int64]bool{}
		for _, b := range d.Backups {
			if b.At < 1 || b.At > 8640000000000000 || times[b.At] {
				return invalid
			}
			times[b.At] = true
			if err := check(b.Tables); err != nil {
				return err
			}
		}
	}
	return nil
}

func (t table) valid() bool {
	if len(t.Columns) < 1 || len(t.Columns) > 21 || t.Columns[0] != (column{"id", "INT"}) || t.Rows == nil || t.Next < 1 || t.Next > 2147483648 {
		return false
	}
	names := map[string]bool{}
	for _, c := range t.Columns {
		if !unique(names, c.Name) {
			return false
		}
		switch c.Type {
		case "VARCHAR(255)", "TEXT", "DATE", "BOOLEAN", "INT":
		default:
			return false
		}
	}
	ids := map[int64]bool{}
	for _, row := range t.Rows {
		if len(row) != len(t.Columns) {
			return false
		}
		for i, v := range row {
			switch t.Columns[i].Type {
			case "INT", "BOOLEAN":
				n, ok := v.(float64)
				if !ok || float64(int32(n)) != n || t.Columns[i].Type == "BOOLEAN" && n != 0 && n != 1 {
					return false
				}
				if i == 0 {
					id := int64(n)
					if id < 1 || ids[id] || id >= t.Next {
						return false
					}
					ids[id] = true
				}
			default:
				s, ok := v.(string)
				if !ok || strings.ContainsRune(s, 0) || len(s) > 65535 {
					return false
				}
				if t.Columns[i].Type == "VARCHAR(255)" && utf8.RuneCountInString(s) > 255 {
					return false
				}
				if t.Columns[i].Type == "DATE" {
					day, err := time.Parse("2006-01-02", s)
					if err != nil || day.Year() < 1000 {
						return false
					}
				}
			}
		}
	}
	return true
}

func quoted(name string) string { return "\x60" + name + "\x60" }

func (d database) create(ctx context.Context, conn *sql.Conn, schema string) error {
	if _, err := conn.ExecContext(ctx, "CREATE DATABASE "+quoted(schema)+" CHARACTER SET utf8mb4"); err != nil {
		return err
	}
	for _, t := range d.Tables {
		fields := []string{"id INT NOT NULL AUTO_INCREMENT PRIMARY KEY"}
		for _, c := range t.Columns[1:] {
			fields = append(fields, quoted(c.Name)+" "+c.Type+" NOT NULL")
		}
		stmt := fmt.Sprintf("CREATE TABLE %s.%s (%s) ENGINE=InnoDB AUTO_INCREMENT=%d", quoted(schema), quoted(t.Name), strings.Join(fields, ","), t.Next)
		if _, err := conn.ExecContext(ctx, stmt); err != nil {
			return err
		}
	}
	return nil
}

func (t table) write(ctx context.Context, tx *sql.Tx, schema string) error {
	name := quoted(schema) + "." + quoted(t.Name)
	if _, err := tx.ExecContext(ctx, "DELETE FROM "+name); err != nil {
		return err
	}
	placeholders := "(" + strings.Repeat("?,", len(t.Columns)-1) + "?)"
	for start := 0; start < len(t.Rows); start += 200 {
		batch := t.Rows[start:min(len(t.Rows), start+200)]
		args := make([]any, 0, len(batch)*len(t.Columns))
		for _, row := range batch {
			args = append(args, row...)
		}
		stmt := "INSERT INTO " + name + " VALUES " + strings.TrimSuffix(strings.Repeat(placeholders+",", len(batch)), ",")
		if _, err := tx.ExecContext(ctx, stmt, args...); err != nil {
			return err
		}
	}
	return nil
}

func (t *table) read(ctx context.Context, conn *sql.Conn, schema string) error {
	rows, err := conn.QueryContext(ctx, "SELECT * FROM "+quoted(schema)+"."+quoted(t.Name)+" ORDER BY id LIMIT 5001")
	if err != nil {
		return err
	}
	defer rows.Close()
	t.Rows = [][]any{}
	for rows.Next() {
		values := make([]any, len(t.Columns))
		refs := make([]any, len(values))
		for i := range values {
			refs[i] = &values[i]
		}
		if err := rows.Scan(refs...); err != nil {
			return err
		}
		for i, v := range values {
			switch n := v.(type) {
			case []byte:
				if t.Columns[i].Type == "INT" || t.Columns[i].Type == "BOOLEAN" {
					var number float64
					if err := json.Unmarshal(n, &number); err != nil {
						return err
					}
					values[i] = number
				} else {
					values[i] = string(n)
				}
			case int64:
				values[i] = float64(n)
			}
		}
		t.Rows = append(t.Rows, values)
	}
	return rows.Err()
}
