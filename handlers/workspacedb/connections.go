package workspacedb

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"os"
	"time"

	"app/models"
	"github.com/google/uuid"
	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"
)

type Connections struct{}
type accessRequest struct {
	ID   string `json:"id"`
	Mode string `json:"mode"`
}

func (f *accessRequest) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.ID, rule.Required, rule.Max(36)), rule.Field(&f.Mode, rule.Required, rule.Max(10)))
}

type grant struct {
	UserID        int64     `json:"-"`
	DatabaseID    string    `json:"databaseId"`
	SchemaID      string    `json:"-"`
	SchemaChanged bool      `json:"schemaChanged,omitempty"`
	Address       string    `json:"address"`
	Expires       int64     `json:"expires"`
	Writable      bool      `json:"writable"`
	CreatedAt     time.Time `json:"-"`
}

func fingerprint(key string) string {
	sum := sha256.Sum256([]byte(key))
	return hex.EncodeToString(sum[:])
}

func sourceAddress(req *http.Request) string {
	host, _, err := net.SplitHostPort(req.RemoteAddr)
	if err != nil {
		return ""
	}
	peer, err := netip.ParseAddr(host)
	if err != nil {
		return ""
	}
	if os.Getenv("APP_ENV") != "production" && peer.IsLoopback() {
		return peer.String()
	}
	// The production dashboard accepts traffic only through the local tunnel and Traefik.
	if !netip.MustParsePrefix("172.30.0.0/24").Contains(peer) {
		return ""
	}
	ip, err := netip.ParseAddr(req.Header.Get("CF-Connecting-IP"))
	if err != nil || !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.Zone() != "" {
		return ""
	}
	return ip.Unmap().String()
}

func (Connections) Index(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	user := models.CurrentUser(r)
	items, err := db.Select[grant](r, "SELECT database_id,schema_id,address,expires,writable FROM mysql_connections WHERE user_id=? AND expires>?", user.ID, time.Now().Unix())
	if err != nil {
		return web.Fail(err)
	}
	if len(items) > 0 {
		ctx, cancel := context.WithTimeout(r, 3*time.Second)
		defer cancel()
		pool, err := connect()
		if err != nil {
			return web.Abort(503)
		}
		defer pool.Close()
		var raw []byte
		var catalog manifest
		err = pool.QueryRowContext(ctx, "SELECT manifest FROM workspaces WHERE owner=?", fmt.Sprintf("%dx%d", user.ID, user.CreatedAt.UnixMicro())).Scan(&raw)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return web.Abort(503)
		}
		if err == nil && json.Unmarshal(raw, &catalog) != nil {
			return web.Abort(503)
		}
		for i := range items {
			items[i].SchemaChanged = catalog.Schemas[items[i].DatabaseID] != items[i].SchemaID
		}
	}
	return web.JSON(items).WithHeader("Cache-Control", "private, no-store")
}

func (Connections) Store(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	input, err := r.Validate[accessRequest]()
	if err != nil {
		return web.Fail(err)
	}
	if uuid.Validate(input.ID) != nil || (input.Mode != "read" && input.Mode != "write") {
		return web.Abort(422)
	}
	user := models.CurrentUser(r)
	if _, err = rate.Attempt(r, "mysql-issue:"+user.AuthIdentifier(), rate.PerMinute(6)); err != nil {
		return web.Fail(err)
	}
	ip := sourceAddress(r.Request)
	if ip == "" {
		return web.JSON(map[string]string{"message": "Your connection address could not be verified."}).WithStatus(422)
	}
	ctx, cancel := context.WithTimeout(r, 6*time.Second)
	defer cancel()
	pool, err := connect()
	if err != nil {
		return web.Abort(503)
	}
	defer pool.Close()
	conn, err := pool.Conn(ctx)
	if err != nil {
		return web.Abort(503)
	}
	defer conn.Close()
	w, err := open(ctx, conn, fmt.Sprintf("%dx%d", user.ID, user.CreatedAt.UnixMicro()))
	if err != nil {
		return web.Abort(503)
	}
	name, ok := w.schemas[input.ID]
	if !ok {
		return web.Abort(404)
	}
	token := rand.Text() + rand.Text()
	expires := time.Now().Add(time.Hour).Unix()
	if _, err := db.Exec(ctx, "DELETE FROM mysql_connections WHERE user_id=? AND expires<=?", user.ID, time.Now().Unix()); err != nil {
		return web.Fail(err)
	}
	_, err = db.Exec(ctx, `INSERT INTO mysql_connections(user_id,database_id,schema_id,address,fingerprint,expires,writable)
 VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id,database_id) DO UPDATE SET schema_id=excluded.schema_id,address=excluded.address,fingerprint=excluded.fingerprint,expires=excluded.expires,writable=excluded.writable`, user.ID, input.ID, name, ip, fingerprint(token), expires, input.Mode == "write")
	if err != nil {
		return web.Fail(err)
	}
	slog.InfoContext(r, "MySQL connection issued", "user_id", user.ID, "mode", input.Mode)
	return web.JSON(map[string]any{"token": token, "expires": expires, "address": ip, "databaseId": input.ID, "writable": input.Mode == "write"}).WithHeader("Cache-Control", "private, no-store")
}

func (Connections) Destroy(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	uid := models.CurrentUser(r).ID
	_, err := db.Exec(r, "DELETE FROM mysql_connections WHERE user_id=? AND database_id=?", uid, r.PathValue("id"))
	if err != nil {
		return web.Fail(err)
	}
	slog.InfoContext(r, "MySQL connection revoked", "user_id", uid)
	return web.JSON(map[string]bool{"revoked": true}).WithHeader("Cache-Control", "private, no-store")
}

func lookup(ctx context.Context, hash, ip string) (grant, error) {
	return db.SelectOne[grant](ctx, `SELECT c.user_id,c.database_id,c.schema_id,c.address,c.expires,c.writable,u.created_at
 FROM mysql_connections c JOIN users u ON u.id=c.user_id
 WHERE c.fingerprint=? AND c.address=? AND c.expires>? AND u.role='customer'`, hash, ip, time.Now().Unix())
}
