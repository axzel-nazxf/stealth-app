package workspacedb

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/coder/websocket"
	"github.com/go-mysql-org/go-mysql/mysql"
	"github.com/go-mysql-org/go-mysql/server"
	"golang.org/x/time/rate"
)

var (
	wire        = newWireServer()
	handshakes  = make(chan struct{}, 16)
	sockets     = make(chan struct{}, 32)
	denied      = errors.New("Connection expired, revoked or database changed")
	unsupported = errors.New("Unsupported statement. Use a text query on the selected database")
)

func newWireServer() *server.Server {
	s := server.NewServer("8.4.0-Stealth", mysql.DEFAULT_COLLATION_ID, mysql.AUTH_NATIVE_PASSWORD, nil, nil)
	s.MaxAllowedPacket = 65536
	return s
}

// The loopback connector uses WebSocket TLS for transport and presents a short-lived
// bearer key before the MySQL handshake. Never accept credentials in the URL.
func Gateway(w http.ResponseWriter, r *http.Request) {
	ip := sourceAddress(r)
	if ip == "" || r.Header.Get("Origin") != "" || r.URL.RawQuery != "" {
		http.Error(w, "Direct connector required", 403)
		return
	}
	select {
	case handshakes <- struct{}{}:
	default:
		http.Error(w, "Busy", 503)
		return
	}
	socket, err := websocket.Accept(w, r, nil)
	if err != nil {
		<-handshakes
		return
	}
	defer socket.CloseNow()
	socket.SetReadLimit(256)
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	kind, token, err := socket.Read(ctx)
	secret := string(token)
	hash := fingerprint(secret)
	clear(token)
	var access grant
	if err == nil && kind == websocket.MessageText && len(token) >= 52 {
		access, err = lookup(ctx, hash, ip)
	}
	cancel()
	<-handshakes
	if err != nil || access.UserID == 0 {
		socket.Close(websocket.StatusPolicyViolation, "Invalid key or address")
		return
	}
	select {
	case sockets <- struct{}{}:
		defer func() { <-sockets }()
	default:
		return
	}
	ctx, stop := context.WithDeadline(r.Context(), time.Unix(access.Expires, 0))
	defer stop()
	conn := websocket.NetConn(ctx, socket, websocket.MessageBinary)
	socket.SetReadLimit(65536)
	handler := &clientSession{ctx: ctx, hash: hash, ip: ip, requests: rate.NewLimiter(2, 10)}
	_ = conn.SetDeadline(time.Now().Add(8 * time.Second))
	// The local password is ephemeral and independent of the database credentials.
	credentials := server.NewInMemoryAuthenticationHandler(mysql.AUTH_NATIVE_PASSWORD)
	if err := credentials.AddUser("stealth", secret); err != nil {
		return
	}
	client, err := wire.NewCustomizedConn(conn, credentials, handler)
	if err != nil {
		return
	}
	for {
		_ = conn.SetDeadline(time.Now().Add(3 * time.Minute))
		if err := client.HandleCommand(); err != nil || client.Conn == nil {
			return
		}
	}
}

type clientSession struct {
	ctx      context.Context
	hash, ip string
	requests *rate.Limiter
}

func (s *clientSession) UseDB(name string) error {
	_, err := s.run(func(_ context.Context, _ *workspace, d database, _ bool) (*mysql.Result, error) {
		if name != d.Name {
			return nil, errors.New("Choose the database linked to this key")
		}
		return nil, nil
	})
	return err
}

func (s *clientSession) run(fn func(context.Context, *workspace, database, bool) (*mysql.Result, error)) (*mysql.Result, error) {
	if !s.requests.Allow() {
		return nil, errors.New("Slow down and retry")
	}
	select {
	case slots <- struct{}{}:
		defer func() { <-slots }()
	default:
		return nil, errors.New("Server busy")
	}
	ctx, cancel := context.WithTimeout(s.ctx, 7*time.Second)
	defer cancel()
	access, err := lookup(ctx, s.hash, s.ip)
	if err != nil || access.UserID == 0 {
		return nil, denied
	}
	pool, err := connect()
	if err != nil {
		return nil, denied
	}
	defer pool.Close()
	conn, err := pool.Conn(ctx)
	if err != nil {
		return nil, denied
	}
	defer conn.Close()
	item, err := open(ctx, conn, fmt.Sprintf("%dx%d", access.UserID, access.CreatedAt.UnixMicro()))
	if err != nil || item.schemas[access.DatabaseID] != access.SchemaID {
		return nil, denied
	}
	for _, d := range item.data.Databases {
		if d.ID == access.DatabaseID {
			return fn(ctx, item, d, access.Writable)
		}
	}
	return nil, denied
}

func (s *clientSession) HandleQuery(q string) (*mysql.Result, error) {
	q = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(q), ";"))
	if len(q) > 4096 {
		return nil, unsupported
	}
	return s.run(func(ctx context.Context, w *workspace, d database, writable bool) (*mysql.Result, error) {
		switch strings.ToLower(q) {
		case "show databases":
			return records([]string{"Database"}, [][]any{{d.Name}})
		case "show tables":
			var rows [][]any
			for _, t := range d.Tables {
				rows = append(rows, []any{t.Name})
			}
			return records([]string{"Tables_in_" + d.Name}, rows)
		case "set names utf8mb4", "set names 'utf8mb4'", "set autocommit=1":
			return &mysql.Result{}, nil
		case "select @@version_comment limit 1":
			return records([]string{"@@version_comment"}, [][]any{{"Stealth MySQL"}})
		}
		if strings.HasPrefix(strings.ToLower(q), "select") {
			out, err := w.query(ctx, d.ID, q)
			if err != nil {
				return nil, badQuery
			}
			rows := make([][]any, len(out.Rows))
			for i, row := range out.Rows {
				for _, cell := range row {
					rows[i] = append(rows[i], cell)
				}
			}
			return records(out.Columns, rows)
		}
		if !writable {
			return nil, errors.New("Read-only key")
		}
		next, affected, id, err := mutate(w.data, d.ID, q)
		if err != nil {
			return nil, err
		}
		if affected > 0 && w.save(ctx, next) != nil {
			return nil, errors.New("Write failed. Check data types and available space")
		}
		return &mysql.Result{AffectedRows: affected, InsertId: id}, nil
	})
}

func records(names []string, rows [][]any) (*mysql.Result, error) {
	set, err := mysql.BuildSimpleResultset(names, rows, false)
	if err != nil {
		return nil, unsupported
	}
	return mysql.NewResult(set), nil
}

func (*clientSession) HandleFieldList(string, string) ([]*mysql.Field, error) {
	return nil, unsupported
}
func (*clientSession) HandleStmtPrepare(string) (int, int, any, error) { return 0, 0, nil, unsupported }
func (*clientSession) HandleStmtExecute(any, string, []any) (*mysql.Result, error) {
	return nil, unsupported
}
func (*clientSession) HandleStmtClose(any) error             { return nil }
func (*clientSession) HandleOtherCommand(byte, []byte) error { return unsupported }
