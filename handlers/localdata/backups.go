package localdata

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"go.laravel.com/web"
)

type Backups struct{}
type backup struct {
	Automatic bool      `json:"automatic"`
	ID        string    `json:"id"`
	At        time.Time `json:"at"`
	Bytes     int64     `json:"bytes"`
}

func backupDir(key string, s instance) string {
	return filepath.Join(os.Getenv("STEALTH_OBJECT_ROOT"), "mysql-backups", key, s.Name)
}
func listBackups(dir string) []backup {
	items := []backup{}
	files, _ := os.ReadDir(dir)
	for _, file := range files {
		id, ok := strings.CutSuffix(file.Name(), ".json")
		auto := !ok
		if auto {
			id, ok = strings.CutSuffix(file.Name(), ".auto")
		}
		info, err := file.Info()
		if ok && uuid.MatchString(id) && err == nil && info.Mode().IsRegular() {
			items = append(items, backup{auto, id, info.ModTime(), info.Size()})
		}
	}
	slices.SortFunc(items, func(a, b backup) int { return b.At.Compare(a.At) })
	return items
}

func snapshot(ctx context.Context, s instance, read bool) (schema, bool) {
	result := schema{Name: s.Name}
	if !s.inspect(ctx) {
		return result, false
	}
	var sql strings.Builder
	sql.WriteString("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY;\n")
	names := []string{}
	for name := range s.Tables {
		names = append(names, name)
	}
	slices.Sort(names)
	for _, name := range names {
		path := quoted(s.Name) + "." + quoted(name)
		desc, err := s.query(ctx, "DESCRIBE "+path+";")
		if err != nil {
			return result, false
		}
		t := table{Name: name}
		fields := []string{}
		for _, line := range strings.Split(desc, "\n") {
			parts := strings.Split(line, "\t")
			if len(parts) < 2 || !identifier.MatchString(parts[0]) {
				return result, false
			}
			kind := strings.ToUpper(parts[1])
			if kind == "TINYINT(1)" {
				kind = "BOOLEAN"
			}
			fields = append(fields, quoted(parts[0]))
			t.Columns = append(t.Columns, column{parts[0], kind})
		}
		if read {
			sql.WriteString("SELECT " + strconv.Itoa(len(result.Tables)) + ",HEX(JSON_ARRAY(" + strings.Join(fields, ",") + ")) FROM " + path + " ORDER BY id LIMIT 5001;\n")
		}
		result.Tables = append(result.Tables, t)
	}
	if read {
		sql.WriteString("COMMIT;")
		rows, err := s.query(ctx, sql.String())
		if err != nil || len(rows) > 20<<20 {
			return result, false
		}
		if rows != "" {
			for _, line := range strings.Split(rows, "\n") {
				field, encoded, ok := strings.Cut(strings.TrimSpace(line), "\t")
				index, err := strconv.Atoi(field)
				if !ok || err != nil || index < 0 || index >= len(result.Tables) {
					return result, false
				}
				data, err := hex.DecodeString(encoded)
				var row []any
				if err != nil || json.Unmarshal(data, &row) != nil {
					return result, false
				}
				result.Tables[index].Rows = append(result.Tables[index].Rows, row)
			}
		}
	}
	return result, result.generate(true) != ""
}

func (Backups) Index(r *web.Request) *web.Response {
	return mysql(r, func(_ context.Context, key string, s instance) *web.Response {
		if s.ID == "" || !filepath.IsAbs(os.Getenv("STEALTH_OBJECT_ROOT")) {
			return web.Abort(404)
		}
		return web.JSON(listBackups(backupDir(key, s)))
	})
}

type backupAction struct {
	Revision string `json:"revision"`
	ID       string `json:"id"`
	Name     string `json:"name"`
	Action   string `json:"action"`
}

func backupPath(dir, id string) string {
	path := filepath.Join(dir, id+".auto")
	if _, err := os.Stat(path); err == nil {
		return path
	}
	return filepath.Join(dir, id+".json")
}
func (Backups) Show(r *web.Request) *web.Response {
	return mysql(r, func(_ context.Context, key string, s instance) *web.Response {
		id := r.PathValue("backup")
		if s.ID == "" || !uuid.MatchString(id) || !filepath.IsAbs(os.Getenv("STEALTH_OBJECT_ROOT")) {
			return web.Abort(404)
		}
		var dump schema
		data, err := os.ReadFile(backupPath(backupDir(key, s), id))
		if err != nil || json.Unmarshal(data, &dump) != nil || dump.Name != s.Name {
			return web.Abort(404)
		}
		sql := dump.script()
		if sql == "" {
			return web.Abort(422)
		}
		return web.Text(sql).WithHeader("Content-Disposition", "attachment; filename="+s.Name+"-"+id+".sql").WithHeader("X-Content-Type-Options", "nosniff")
	})
}

func (Backups) Store(r *web.Request) *web.Response  { return backupChange(r, true) }
func (Backups) Update(r *web.Request) *web.Response { return backupChange(r, false) }
func backupChange(r *web.Request, create bool) *web.Response {
	return mysql(r, func(ctx context.Context, key string, s instance) *web.Response {
		input, err := r.Bind[backupAction]()
		if err != nil {
			return web.Fail(err)
		}
		if s.State != "running" || input.Revision != s.Revision || !filepath.IsAbs(os.Getenv("STEALTH_OBJECT_ROOT")) {
			return web.Abort(409)
		}
		dir := backupDir(key, s)
		if create {
			if len(slices.DeleteFunc(listBackups(dir), func(b backup) bool { return b.Automatic })) >= 5 {
				return web.Abort(409)
			}
			if saveSnapshot(ctx, dir, s, false) != nil {
				return web.Abort(502)
			}
		} else {
			if !uuid.MatchString(input.ID) || input.Name != s.Name {
				return web.Abort(422)
			}
			path := backupPath(dir, input.ID)
			switch input.Action {
			case "Delete":
				if os.Remove(path) != nil {
					return web.Abort(404)
				}
			case "Restore":
				var dump schema
				data, err := os.ReadFile(path)
				current, ok := snapshot(ctx, s, false)
				if err != nil || !ok || json.Unmarshal(data, &dump) != nil || dump.Name != s.Name || len(current.Tables) != len(dump.Tables) {
					return web.Abort(409)
				}
				for i, t := range current.Tables {
					if t.Name != dump.Tables[i].Name || !slices.Equal(t.Columns, dump.Tables[i].Columns) {
						return web.Abort(409)
					}
				}
				sql := dump.generate(true)
				if sql == "" {
					return web.Abort(422)
				}
				if _, err = s.query(ctx, sql); err != nil {
					return web.Abort(502)
				}
			default:
				return web.Abort(422)
			}
		}
		return web.JSON(listBackups(dir))
	})
}
