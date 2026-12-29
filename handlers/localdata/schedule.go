package localdata

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	ids "github.com/google/uuid"
	"go.laravel.com/config"
	"go.laravel.com/web"
)

type Schedules struct{}
type schedule struct {
	Revision string    `json:"revision"`
	Hours    int       `json:"hours"`
	Next     time.Time `json:"next"`
	Last     time.Time `json:"last"`
	Message  string    `json:"message"`
}

func saveSnapshot(ctx context.Context, dir string, s instance, auto bool) error {
	dump, ok := snapshot(ctx, s, true)
	if !ok {
		return errors.New("Could not snapshot this server.")
	}
	data, err := json.Marshal(dump)
	if err != nil {
		return err
	}
	if err = os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	suffix := ".json"
	if auto {
		suffix = ".auto"
	}
	dest := filepath.Join(dir, ids.NewString()+suffix)
	if err = atomicFile(dest, data); err != nil {
		return err
	}
	if auto {
		return pruneAutomatic(dir)
	}
	return nil
}
func pruneAutomatic(dir string) error {
	n := 0
	for _, b := range listBackups(dir) {
		if b.Automatic {
			n++
			if n > 5 {
				if err := os.Remove(filepath.Join(dir, b.ID+".auto")); err != nil {
					return err
				}
			}
		}
	}
	return nil
}
func atomicFile(dest string, data []byte) error {
	tmp := dest + ".tmp"
	defer os.Remove(tmp)
	if err := os.WriteFile(tmp, data, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, dest)
}
func scheduleDir() string { return filepath.Join(os.Getenv("STEALTH_OBJECT_ROOT"), "mysql-schedules") }
func loadSchedule(key string) (schedule, error) {
	var plan schedule
	data, err := os.ReadFile(filepath.Join(scheduleDir(), key+".json"))
	if errors.Is(err, os.ErrNotExist) {
		return plan, nil
	}
	if err != nil {
		return plan, err
	}
	err = json.Unmarshal(data, &plan)
	return plan, err
}
func storeSchedule(key string, plan schedule) error {
	if plan.Hours == 0 {
		err := os.Remove(filepath.Join(scheduleDir(), key+".json"))
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	data, err := json.Marshal(plan)
	if err != nil {
		return err
	}
	if err = os.MkdirAll(scheduleDir(), 0700); err != nil {
		return err
	}
	return atomicFile(filepath.Join(scheduleDir(), key+".json"), data)
}

func (Schedules) Show(r *web.Request) *web.Response {
	return mysql(r, func(_ context.Context, key string, s instance) *web.Response {
		if s.ID == "" || !filepath.IsAbs(os.Getenv("STEALTH_OBJECT_ROOT")) {
			return web.Abort(404)
		}
		plan, err := loadSchedule(key)
		if err != nil {
			return web.Abort(500)
		}
		if plan.Revision != s.Revision {
			plan = schedule{Revision: s.Revision}
		}
		return web.JSON(plan)
	})
}
func (Schedules) Update(r *web.Request) *web.Response {
	return mysql(r, func(_ context.Context, key string, s instance) *web.Response {
		input, err := r.Bind[schedule]()
		if err != nil {
			return web.Fail(err)
		}
		if s.ID == "" || input.Revision != s.Revision || !filepath.IsAbs(os.Getenv("STEALTH_OBJECT_ROOT")) {
			return web.Abort(409)
		}
		if input.Hours != 0 && input.Hours != 1 && input.Hours != 24 {
			return web.Abort(422)
		}
		plan := schedule{Revision: s.Revision, Hours: input.Hours}
		if plan.Hours > 0 {
			plan.Next = time.Now().UTC()
		}
		if storeSchedule(key, plan) != nil {
			return web.Abort(500)
		}
		return web.JSON(plan)
	})
}

var ownership = regexp.MustCompile("^[0-9]+-(personal|[a-f0-9-]{36})$")

func BackupTick(ctx context.Context) error {
	if config.From(ctx).App.Env != config.Local || !filepath.IsAbs(os.Getenv("STEALTH_OBJECT_ROOT")) {
		return nil
	}
	items, err := os.ReadDir(scheduleDir())
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var failures []error
	for _, item := range items {
		key, ok := strings.CutSuffix(item.Name(), ".json")
		if !ok || !ownership.MatchString(key) {
			continue
		}
		if err := runSchedule(ctx, key, time.Now().UTC()); err != nil {
			failures = append(failures, err)
		}
	}
	return errors.Join(failures...)
}
func runSchedule(ctx context.Context, key string, now time.Time) error {
	servers.Lock()
	defer servers.Unlock()
	plan, err := loadSchedule(key)
	if err != nil || plan.Hours == 0 || now.Before(plan.Next) {
		return err
	}
	limited, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	s, err := find(limited, key)
	plan.Next = now.Add(5 * time.Minute)
	switch {
	case err != nil:
		plan.Message = "Docker unavailable. Retrying in five minutes."
	case s.Revision != plan.Revision:
		plan.Hours = 0
		plan.Message = "Server changed. Schedule disabled."
	case s.State != "running":
		plan.Message = "Waiting for MySQL. Retrying in five minutes."
	case saveSnapshot(limited, backupDir(key, s), s, true) != nil:
		plan.Message = "Backup failed. Check table limits and disk space."
	default:
		plan.Last = now
		plan.Next = now.Add(time.Duration(plan.Hours) * time.Hour)
		plan.Message = ""
	}
	return storeSchedule(key, plan)
}
