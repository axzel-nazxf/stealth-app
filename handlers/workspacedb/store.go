package workspacedb

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
	"github.com/google/uuid"
)

func connect() (*sql.DB, error) {
	directory := os.Getenv("STEALTH_MYSQL_DIR")
	if !filepath.IsAbs(directory) {
		return nil, os.ErrNotExist
	}
	password, err := os.ReadFile(filepath.Join(directory, "client"))
	if err != nil || len(password) != 64 {
		return nil, os.ErrPermission
	}
	config := mysql.NewConfig()
	config.User = "stealth"
	config.Passwd = string(password)
	config.Net = "unix"
	config.Addr = filepath.Join(directory, "mysql.sock")
	config.DBName = "stealth"
	config.Timeout = 2 * time.Second
	config.ReadTimeout = 6 * time.Second
	config.WriteTimeout = 4 * time.Second
	connector, err := mysql.NewConnector(config)
	if err != nil {
		return nil, err
	}
	db := sql.OpenDB(connector)
	db.SetMaxOpenConns(1)
	return db, nil
}

type workspace struct {
	conn    *sql.Conn
	data    catalog
	schemas map[string]string
}

func open(ctx context.Context, conn *sql.Conn, owner string) (*workspace, error) {
	w := &workspace{conn: conn, data: catalog{Owner: owner, Databases: []database{}}, schemas: map[string]string{}}
	// A single lock also keeps the dump and the capacity check consistent during schema swaps.
	var locked int
	if err := conn.QueryRowContext(ctx, "SELECT GET_LOCK('stealth.catalog', 2),VERSION()").Scan(&locked, &w.data.Version); err != nil {
		return nil, err
	}
	if locked != 1 {
		return nil, errors.New("database busy")
	}
	var buf []byte
	err := conn.QueryRowContext(ctx, "SELECT revision,manifest FROM workspaces WHERE owner=?", owner).Scan(&w.data.Revision, &buf)
	if errors.Is(err, sql.ErrNoRows) {
		return w, nil
	}
	if err != nil {
		return nil, err
	}
	var m manifest
	if err = json.Unmarshal(buf, &m); err != nil {
		return nil, err
	}
	w.schemas = m.Schemas
	w.data.Databases = m.Databases
	for _, d := range w.data.Databases {
		schema := w.schemas[d.ID]
		if !schemaName.MatchString(schema) {
			return nil, invalid
		}
		for i := range d.Tables {
			if err = d.Tables[i].read(ctx, conn, schema); err != nil {
				return nil, err
			}
		}
	}
	return w, nil
}

func sameSchema(previous, next []table) bool {
	return slices.EqualFunc(previous, next, func(a, b table) bool { return a.Name == b.Name && slices.Equal(a.Columns, b.Columns) })
}

func (w *workspace) save(ctx context.Context, next catalog) error {
	if next.Owner != w.data.Owner || next.Revision != w.data.Revision {
		return conflict
	}
	if err := next.validate(); err != nil {
		return err
	}
	buf, err := json.Marshal(next.Databases)
	if err != nil || len(buf) > maxBytes {
		return full
	}
	var count int
	if err = w.conn.QueryRowContext(ctx, "SELECT COALESCE(SUM(db_count),0) FROM workspaces WHERE owner <> ?", next.Owner).Scan(&count); err != nil {
		return err
	}
	if count+len(next.Databases) > maxDatabases {
		return capacity
	}
	previous := map[string]database{}
	for _, d := range w.data.Databases {
		previous[d.ID] = d
	}
	m := manifest{Schemas: map[string]string{}, Databases: []database{}}
	// MySQL DDL commits implicitly. Build changed schemas separately and publish only on commit.
	pending := []string{}
	defer func() {
		for _, name := range pending {
			w.drop(name)
		}
	}()
	for _, d := range next.Databases {
		old, ok := previous[d.ID]
		name := w.schemas[d.ID]
		if !ok || !sameSchema(old.Tables, d.Tables) {
			name = "stealthdb" + strings.ReplaceAll(uuid.NewString(), "-", "")
			pending = append(pending, name)
			if err = d.create(ctx, w.conn, name); err != nil {
				return err
			}
		}
		m.Schemas[d.ID] = name
		d.Tables = append([]table{}, d.Tables...)
		for i := range d.Tables {
			d.Tables[i].Rows = nil
		}
		m.Databases = append(m.Databases, d)
	}
	payload, err := json.Marshal(m)
	if err != nil {
		return err
	}
	tx, err := w.conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, d := range next.Databases {
		for i, t := range d.Tables {
			if w.schemas[d.ID] == m.Schemas[d.ID] && reflect.DeepEqual(previous[d.ID].Tables[i].Rows, t.Rows) {
				continue
			}
			if err = t.write(ctx, tx, m.Schemas[d.ID]); err != nil {
				return err
			}
		}
	}
	next.Revision++
	next.Version = w.data.Version
	_, err = tx.ExecContext(ctx, `INSERT INTO workspaces(owner,revision,manifest,bytes_used,db_count) VALUES(?,?,?,?,?) AS incoming
 ON DUPLICATE KEY UPDATE revision=incoming.revision,manifest=incoming.manifest,bytes_used=incoming.bytes_used,db_count=incoming.db_count`, next.Owner, next.Revision, payload, len(buf), len(next.Databases))
	if err != nil {
		return err
	}
	// An interrupted COMMIT has an unknown outcome. Never remove its new schemas.
	pending = nil
	if err = tx.Commit(); err != nil {
		return err
	}
	for id, name := range w.schemas {
		if m.Schemas[id] != name {
			w.drop(name)
		}
	}
	w.data = next
	w.schemas = m.Schemas
	return nil
}

func (w *workspace) drop(name string) {
	if !schemaName.MatchString(name) {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if _, err := w.conn.ExecContext(ctx, "DROP DATABASE IF EXISTS "+quoted(name)); err != nil {
		slog.Warn("MySQL schema cleanup required", "schema", name)
	}
}

type Metrics struct {
	Version   string `json:"version"`
	Databases int    `json:"databases"`
	Capacity  int    `json:"capacity"`
	Bytes     int64  `json:"bytes"`
}

func Summary(ctx context.Context) *Metrics {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	db, err := connect()
	if err != nil {
		return nil
	}
	defer db.Close()
	info := Metrics{Capacity: maxDatabases}
	if err = db.QueryRowContext(ctx, "SELECT VERSION(),COALESCE(SUM(db_count),0),COALESCE(SUM(bytes_used),0) FROM workspaces").Scan(&info.Version, &info.Databases, &info.Bytes); err != nil {
		return nil
	}
	return &info
}
