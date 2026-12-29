package localdata

import (
	ids "github.com/google/uuid"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestAutomaticRetention(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("STEALTH_OBJECT_ROOT", dir)
	for i := range 8 {
		suffix := ".auto"
		if i < 2 {
			suffix = ".json"
		}
		path := filepath.Join(dir, ids.NewString()+suffix)
		if err := os.WriteFile(path, []byte("{}"), 0600); err != nil {
			t.Fatal(err)
		}
		stamp := time.Unix(int64(i+1), 0)
		if err := os.Chtimes(path, stamp, stamp); err != nil {
			t.Fatal(err)
		}
	}
	if err := pruneAutomatic(dir); err != nil {
		t.Fatal(err)
	}
	backups := listBackups(dir)
	if len(backups) != 7 || backups[4].At.Unix() != 4 || backups[5].Automatic || backups[6].Automatic {
		t.Fatal("incorrect rotation")
	}
	key := "1-personal"
	plan := schedule{Hours: 24, Revision: "fixture", Next: time.Now().Add(time.Hour)}
	if err := storeSchedule(key, plan); err != nil {
		t.Fatal(err)
	}
	if err := runSchedule(t.Context(), key, time.Now()); err != nil {
		t.Fatal(err)
	}
	current, err := loadSchedule(key)
	if err != nil || current.Hours != 24 || !current.Next.Equal(plan.Next) {
		t.Fatal("future schedule changed")
	}
	for range 2 {
		if err := storeSchedule(key, schedule{}); err != nil {
			t.Fatal(err)
		}
	}
	if current, err := loadSchedule(key); err != nil || current.Hours != 0 || !current.Next.IsZero() {
		t.Fatal("disabled schedule was still active")
	}
}
