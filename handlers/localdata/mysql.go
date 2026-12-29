package localdata

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"go.laravel.com/web"
)

const serverScript = `set -e
if [ ! -d /var/lib/mysql/mysql ]; then
mysqld --initialize-insecure --skip-log-bin
fi
echo "ALTER USER 'root'@'localhost' IDENTIFIED WITH auth_socket;" >/tmp/socket.sql
exec mysqld --skip-networking --mysqlx=OFF --skip-log-bin --local-infile=OFF --secure-file-priv=NULL --plugin-load-add=auth_socket.so --init-file=/tmp/socket.sql --innodb-buffer-pool-size=64M --performance-schema=OFF --max-connections=8 --socket=/run/mysqld/mysql.sock --pid-file=/tmp/mysql.pid`
const label = "stealth.mysql.workspace"

var identifier = regexp.MustCompile("^[a-zA-Z_][a-zA-Z0-9_]{0,63}$")
var dockerID = regexp.MustCompile("^[a-f0-9]{64}$")
var servers sync.RWMutex

type MySQL struct{}
type Rows struct{}

func (Rows) Index(r *web.Request) *web.Response {
	return mysql(r, func(ctx context.Context, _ string, s instance) *web.Response {
		table := r.PathValue("table")
		if s.State != "running" || !identifier.MatchString(table) {
			return web.Abort(404)
		}
		sql := "SELECT * FROM " + quoted(s.Name) + "." + quoted(table) + " ORDER BY id LIMIT 25;"
		out, err := engine(ctx, sql, "exec", "-i", "--user=root", s.ID, "mysql", "--socket=/run/mysqld/mysql.sock", "-uroot", "--xml", "--binary-mode", "--default-character-set=utf8mb4")
		if err != nil {
			return web.Abort(404)
		}
		var result struct {
			Rows []struct {
				Fields []struct {
					Name  string `xml:"name,attr" json:"name"`
					Value string `xml:",chardata" json:"value"`
				} `xml:"field" json:"fields"`
			} `xml:"row" json:"rows"`
		}
		if xml.Unmarshal([]byte(out), &result) != nil {
			return web.Abort(502)
		}
		return web.JSON(result)
	})
}

type column struct {
	Name string `json:"name"`
	Type string `json:"type"`
}
type table struct {
	Name    string   `json:"name"`
	Columns []column `json:"columns"`
	Rows    [][]any  `json:"rows"`
}
type schema struct {
	Name   string  `json:"name"`
	Tables []table `json:"tables"`
}

func quoted(s string) string { return "\x60" + s + "\x60" }
func (s schema) script() string {
	return s.generate(false)
}
func (s schema) generate(restore bool) string {
	if !identifier.MatchString(s.Name) || len(s.Tables) > 64 {
		return ""
	}
	switch strings.ToLower(s.Name) {
	case "mysql", "information_schema", "performance_schema", "sys":
		return ""
	}
	var sql strings.Builder
	if restore {
		fmt.Fprintf(&sql, "USE %s; START TRANSACTION;\n", quoted(s.Name))
	} else {
		fmt.Fprintf(&sql, "CREATE DATABASE %s CHARACTER SET utf8mb4; USE %s;\n", quoted(s.Name), quoted(s.Name))
	}
	for _, t := range s.Tables {
		if !identifier.MatchString(t.Name) || len(t.Columns) == 0 || len(t.Columns) > 64 || len(t.Rows) > 5000 {
			return ""
		}
		var fields []string
		for i, c := range t.Columns {
			if !identifier.MatchString(c.Name) {
				return ""
			}
			switch c.Type {
			case "INT", "VARCHAR(255)", "BOOLEAN", "DATE", "TEXT":
			default:
				return ""
			}
			field := quoted(c.Name) + " " + c.Type + " NOT NULL"
			if i == 0 {
				if c.Name != "id" || c.Type != "INT" {
					return ""
				}
				field += " AUTO_INCREMENT PRIMARY KEY"
			}
			fields = append(fields, field)
		}
		if restore {
			fmt.Fprintf(&sql, "DELETE FROM %s;\n", quoted(t.Name))
		} else {
			fmt.Fprintf(&sql, "CREATE TABLE %s (%s);\n", quoted(t.Name), strings.Join(fields, ","))
		}
		for _, row := range t.Rows {
			if len(row) != len(fields) {
				return ""
			}
			var values []string
			for i, v := range row {
				kind := t.Columns[i].Type
				switch n := v.(type) {
				case float64:
					if (kind != "INT" && kind != "BOOLEAN") || n != float64(int32(n)) || (i == 0 && n < 1) || (kind == "BOOLEAN" && n != 0 && n != 1) {
						return ""
					}
					values = append(values, strconv.Itoa(int(n)))
				case string:
					if kind == "INT" || kind == "BOOLEAN" || len(n) > 65535 {
						return ""
					}
					values = append(values, "CONVERT(X'"+hex.EncodeToString([]byte(n))+"' USING utf8mb4)")
				default:
					return ""
				}
			}
			fmt.Fprintf(&sql, "INSERT INTO %s VALUES (%s);\n", quoted(t.Name), strings.Join(values, ","))
		}
	}
	if restore {
		sql.WriteString("COMMIT;\n")
	}
	return sql.String()
}

func engine(ctx context.Context, input string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, "docker", append([]string{"--context", "desktop-linux"}, args...)...)
	cmd.Stdin = strings.NewReader(input)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return "", err
	}
	if err = cmd.Start(); err != nil {
		return "", err
	}
	data, err := io.ReadAll(io.LimitReader(stdout, (20<<20)+1))
	if err != nil || len(data) > 20<<20 {
		_ = stdout.Close()
		_ = cmd.Wait()
		return "", errors.New("Docker output exceeded the local limit.")
	}
	err = cmd.Wait()
	return strings.TrimSpace(string(data)), err
}

type instance struct {
	Revision string         `json:"revision"`
	ID       string         `json:"-"`
	Name     string         `json:"name"`
	State    string         `json:"state"`
	Version  string         `json:"version"`
	Tables   map[string]int `json:"tables"`
}

func find(ctx context.Context, key string) (instance, error) {
	out, err := engine(ctx, "", "ps", "-a", "--no-trunc", "--filter", "label="+label+"="+key, "--format", `{{.ID}}|{{.Label "stealth.mysql.schema"}}|{{.State}}`)
	if err != nil || out == "" {
		return instance{State: "Absent"}, err
	}
	cols := strings.Split(out, "|")
	if len(cols) != 3 || !dockerID.MatchString(cols[0]) || !identifier.MatchString(cols[1]) {
		return instance{}, errors.New("invalid container")
	}
	return instance{ID: cols[0], Revision: cols[0][:12], Name: cols[1], State: cols[2]}, nil
}
func (s instance) query(ctx context.Context, sql string) (string, error) {
	return engine(ctx, sql, "exec", "-i", "--user=root", s.ID, "mysql", "--socket=/run/mysqld/mysql.sock", "-uroot", "--binary-mode", "--batch", "--skip-column-names", "--default-character-set=utf8mb4")
}
func (s *instance) inspect(ctx context.Context) bool {
	out, err := s.query(ctx, "SELECT VERSION(); SHOW TABLES FROM "+quoted(s.Name)+";")
	if err != nil {
		return false
	}
	lines := strings.Split(out, "\n")
	s.Version = strings.TrimSpace(lines[0])
	var counts strings.Builder
	tables := map[string]int{}
	for _, line := range lines[1:] {
		name := strings.TrimSpace(line)
		if !identifier.MatchString(name) {
			return false
		}
		fmt.Fprintf(&counts, "SELECT '%s',COUNT(*) FROM %s.%s;\n", name, quoted(s.Name), quoted(name))
	}
	if counts.Len() > 0 {
		out, err = s.query(ctx, counts.String())
		if err != nil {
			return false
		}
		for _, line := range strings.Split(out, "\n") {
			name, count, ok := strings.Cut(strings.TrimSpace(line), "\t")
			n, err := strconv.Atoi(count)
			if !ok || err != nil {
				return false
			}
			tables[name] = n
		}
	}
	s.Tables = tables
	s.State = "Ready"
	return true
}

func mysql(r *web.Request, fn func(context.Context, string, instance) *web.Response) *web.Response {
	return customer(r, func(key string) *web.Response {
		if r.Method == "GET" {
			servers.RLock()
			defer servers.RUnlock()
		} else {
			servers.Lock()
			defer servers.Unlock()
		}
		if r.Err() != nil {
			return web.Abort(408)
		}
		ctx, cancel := context.WithTimeout(r, 50*time.Second)
		defer cancel()
		s, err := find(ctx, key)
		if err != nil {
			return web.Abort(503)
		}
		return fn(ctx, key, s)
	})
}
func (MySQL) Show(r *web.Request) *web.Response {
	return mysql(r, func(ctx context.Context, _ string, s instance) *web.Response {
		if s.State == "running" && !s.inspect(ctx) {
			s.State = "Starting"
		}
		return web.JSON(s)
	})
}
func (MySQL) Store(r *web.Request) *web.Response {
	return mysql(r, func(ctx context.Context, key string, s instance) *web.Response {
		if s.ID != "" {
			return web.Abort(409)
		}
		image := os.Getenv("STEALTH_MYSQL_IMAGE")
		if !strings.HasPrefix(image, "sha256:") || !dockerID.MatchString(strings.TrimPrefix(image, "sha256:")) {
			return web.Abort(503)
		}
		var body schema
		if json.NewDecoder(r.Body).Decode(&body) != nil {
			return web.Abort(422)
		}
		sql := body.script()
		if sql == "" {
			return web.Abort(422)
		}
		all, err := engine(ctx, "", "ps", "-aq", "--filter", "label="+label)
		if err != nil {
			return web.Abort(503)
		}
		if len(strings.Fields(all)) >= 3 {
			return web.Abort(429)
		}
		sql += "CREATE USER 'mysql'@'localhost' IDENTIFIED WITH auth_socket; CREATE USER 'daemon'@'localhost' IDENTIFIED WITH auth_socket; GRANT SELECT ON " + quoted(body.Name) + ".* TO 'mysql'@'localhost'; GRANT SELECT, INSERT, UPDATE, DELETE ON " + quoted(body.Name) + ".* TO 'daemon'@'localhost';"
		id, err := engine(ctx, "", "run", "--pull=never", "-d", "--mount=type=volume,destination=/run/mysqld", "--name=stealth-mysql-"+key, "--label="+label+"="+key, "--label=stealth.mysql.schema="+body.Name, "--network=none", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--user=mysql", "--memory=512m", "--memory-swap=512m", "--cpus=1", "--pids-limit=128", "--log-driver=none", "--entrypoint=sh", image, "-c", serverScript)
		if err != nil || !dockerID.MatchString(id) {
			return web.Abort(503)
		}
		s = instance{ID: id, Revision: id[:12], Name: body.Name}
		for range 48 {
			if ctx.Err() != nil {
				break
			}
			if _, err = s.query(ctx, "SELECT 1;"); err == nil {
				if _, err = s.query(ctx, sql); err == nil && s.inspect(ctx) {
					return web.JSON(s)
				}
				break
			}
			time.Sleep(500 * time.Millisecond)
		}
		cleanup, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = engine(cleanup, "", "rm", "-fv", id)
		return web.Abort(502)
	})
}

type operation struct {
	Revision string `json:"revision"`
	Name     string `json:"name"`
	Action   string `json:"action"`
}

func (MySQL) Update(r *web.Request) *web.Response {
	return mysql(r, func(ctx context.Context, _ string, s instance) *web.Response {
		var input operation
		if json.NewDecoder(r.Body).Decode(&input) != nil || input.Name != s.Name || s.ID == "" || input.Revision != s.Revision {
			return web.Abort(409)
		}
		var err error
		switch input.Action {
		case "Start":
			_, err = engine(ctx, "", "start", s.ID)
			s.State = "Starting"
		case "Stop":
			_, err = engine(ctx, "", "stop", "--time=20", s.ID)
			s.State = "exited"
		case "Remove":
			if volume, err := s.socket(ctx); err == nil {
				attached, err := engine(ctx, "", "ps", "-aq", "--filter", "volume="+volume)
				if err != nil || len(strings.Fields(attached)) > 1 {
					return web.Abort(423)
				}
			}
			if s.State == "running" {
				if _, err = engine(ctx, "", "stop", "--time=20", s.ID); err != nil {
					return web.Abort(503)
				}
			}
			_, err = engine(ctx, "", "rm", "-v", s.ID)
			s = instance{State: "Absent"}
		default:
			return web.Abort(422)
		}
		if err != nil {
			return web.Abort(503)
		}
		return web.JSON(s)
	})
}
