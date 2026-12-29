package localdata

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"

	"go.laravel.com/web"
)

func (s instance) socket(ctx context.Context) (string, error) {
	volume, err := engine(ctx, "", "inspect", "--format", `{{range .Mounts}}{{if eq .Destination "/run/mysqld"}}{{.Name}}{{end}}{{end}}`, s.ID)
	if err != nil || !dockerID.MatchString(volume) {
		return "", errors.New("A private socket is unavailable. Use a server created with the latest launcher.")
	}
	return volume, nil
}

func socketArgs(volume, name, uid string) []string {
	return []string{"--user=" + uid + ":" + uid, "--env=MYSQL_DATABASE=" + name, "--mount=type=volume,source=" + volume + ",target=/run/mysqld,readonly"}
}

func ApplicationSocket(ctx context.Context, uid int64, workspace string, write bool) ([]string, error) {
	if workspace != "personal" && !uuid.MatchString(workspace) {
		return nil, errors.New("Invalid workspace.")
	}
	servers.RLock()
	defer servers.RUnlock()
	s, err := find(ctx, fmt.Sprintf("%d-%s", uid, workspace))
	if err != nil || s.State != "running" {
		return nil, errors.New("Start MySQL in this workspace before deploying.")
	}
	volume, err := s.socket(ctx)
	if err != nil {
		return nil, err
	}
	user, id := "mysql", "999"
	if write {
		user, id = "daemon", "2"
	}
	return append(socketArgs(volume, s.Name, id), "--env=MYSQL_USER="+user, "--env=MYSQL_UNIX_PORT=/run/mysqld/mysql.sock", "--env=MYSQL_SOCKET=/run/mysqld/mysql.sock"), nil
}

type Queries struct{}
type statement struct {
	Revision string `json:"revision"`
	SQL      string `json:"sql"`
	Confirm  bool   `json:"confirm"`
}

func (q statement) mode() string {
	text := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(q.SQL), ";"))
	if len(text) > 16384 || strings.ContainsAny(text, ";\x00") || text == "" {
		return ""
	}
	switch strings.ToUpper(strings.Fields(text)[0]) {
	case "SELECT":
		return "select"
	case "INSERT", "UPDATE", "DELETE":
		if q.Confirm {
			return "write"
		}
	}
	return ""
}
func (Queries) Store(r *web.Request) *web.Response {
	return mysql(r, func(ctx context.Context, _ string, s instance) *web.Response {
		var q statement
		if json.NewDecoder(r.Body).Decode(&q) != nil || q.mode() == "" {
			return web.Abort(422)
		}
		if q.Revision != s.Revision || s.State != "running" {
			return web.Abort(409)
		}
		image := os.Getenv("STEALTH_DOCKER_IMAGE")
		volume, err := s.socket(ctx)
		if err != nil || !strings.HasPrefix(image, "sha256:") || !dockerID.MatchString(image[7:]) {
			return web.Abort(503)
		}
		uid := "999"
		if q.mode() == "write" {
			uid = "2"
		}
		args := []string{"run", "--pull=never", "--rm", "-i", "--network=none", "--read-only", "--log-driver=none", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--memory=96m", "--cpus=0.5", "--pids-limit=32"}
		args = append(args, socketArgs(volume, s.Name, uid)...)
		out, err := engine(ctx, q.SQL, append(args, image, q.mode())...)
		if err != nil || !json.Valid([]byte(out)) {
			return web.JSON(map[string]any{"error": "Query failed. Check table names, syntax and the five-second limit. Refresh before retrying a write.", "columns": []string{}, "rows": [][]string{}})
		}
		return web.JSON(json.RawMessage(out))
	})
}
