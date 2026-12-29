package deployments

import (
	"app/models"
	"archive/zip"
	"bytes"
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLaptopArchiveScope(t *testing.T) {
	root := t.TempDir()
	t.Setenv("STEALTH_APP_ROOT", root)
	if err := os.Mkdir(filepath.Join(root, "7"), 0700); err != nil {
		t.Fatal(err)
	}
	app := bundle(t, files{"api/server.js": []byte("local"), "api/.env": []byte("ignored"), "other/file": []byte("ignored")})
	if err := os.WriteFile(filepath.Join(root, "7", "app.zip"), app, 0600); err != nil {
		t.Fatal(err)
	}
	d := models.LocalDeployment{UserID: 7, Runtime: "Node", Source: "Laptop", Repository: "laptop/app.zip", Directory: "api"}
	f, err := archive(t.Context(), d, "local-zip")
	if err != nil || len(f) != 1 || string(f["server.js"]) != "local" {
		t.Fatal("unexpected files", err)
	}
	d.UserID = 8
	if _, err = archive(t.Context(), d, "local-zip"); err == nil {
		t.Fatal("cross-account read")
	}
	d.Repository = "laptop/../7/app.zip"
	if permitted(d) {
		t.Fatal("invalid path")
	}
}
func TestRuntimeExamples(t *testing.T) {
	if os.Getenv("STEALTH_RUN_APP_TESTS") != "1" {
		t.Skip("Enable local Docker examples")
	}
	for _, runtime := range []string{"Node", "PHP", "Dockerfile", "Static"} {
		t.Run(runtime, func(t *testing.T) {
			d, err := deploy(t.Context(), models.LocalDeployment{State: "Queued", Runtime: runtime, Source: "Example"})
			if err != nil {
				t.Fatal(err)
			}
			defer func() {
				if err := remove(d.Container); err != nil {
					t.Error(err)
				}
			}()
			body, err := read(t.Context(), d.Container)
			stats := sample(t.Context(), d.Container)
			if stats.Health != "Healthy" || !strings.Contains(stats.CPU, "%") || !strings.Contains(stats.Memory, "/") || stats.Processes == "" {
				t.Fatalf("missing Docker sample: %+v", stats)
			}
			if runtime == "Node" {
				if err := remove(d.Container); err != nil {
					t.Fatal(err)
				}
				if got := sample(t.Context(), d.Container); got.Health != "Stopped" {
					t.Fatalf("stopped container: %+v", got)
				}
			}
			if err != nil || !strings.Contains(body, runtime) {
				t.Errorf("unexpected %s response: %v", runtime, err)
			}
		})
	}
}
func TestDeploymentHistory(t *testing.T) {
	d := models.LocalDeployment{Container: "hidden-id", State: "Queued"}
	for i := 1; i <= 40; i++ {
		d.Revision = int64(i)
		if i%2 == 0 {
			d.State = "Ready"
		} else {
			d.State = "Queued"
		}
		record(&d)
		record(&d)
	}
	events := history(&d)
	if len(events) != 30 || events[0].Revision != 40 || events[29].Revision != 11 || strings.Contains(d.History, d.Container) {
		t.Fatal("unexpected history")
	}
}

func bundle(t *testing.T, entries files) []byte {
	var b bytes.Buffer
	writer := zip.NewWriter(&b)
	for name, content := range entries {
		f, err := writer.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = f.Write(content); err != nil {
			t.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}
func TestPrivateSource(t *testing.T) {
	d := models.LocalDeployment{UserID: 17, Source: "Private", Runtime: "Node", Repository: "example/private", Directory: "api", Branch: "main"}
	t.Setenv("STEALTH_TRUSTED_SOURCES", `[{"userId":17,"repository":"example/private","directory":"api","branch":"main","source":"Private","runtime":"Node"}]`)
	old := authenticatedGet
	defer func() { authenticatedGet = old }()
	head := strings.Repeat("a", 40)
	entry := example("Node")["server.js"]
	calls := 0
	authenticatedGet = func(ctx context.Context, path string, limit int64) ([]byte, error) {
		calls++
		switch path {
		case "repos/example/private/commits/main":
			return []byte(`{"sha":"` + head + `"}`), nil
		case "repos/example/private/zipball/" + head:
			return bundle(t, files{"root/api/server.js": entry, "root/api/.env": []byte("omitted"), "root/index.php": []byte("ignored")}), nil
		}
		t.Fatal("unexpected endpoint")
		return nil, nil
	}
	other := d
	other.UserID = 18
	if _, err := latest(t.Context(), other); err == nil || calls != 0 {
		t.Fatal("unapproved user reached GitHub")
	}
	other = d
	other.Branch = "other"
	if _, err := latest(t.Context(), other); err == nil || calls != 0 {
		t.Fatal("unapproved branch")
	}
	commit, err := latest(t.Context(), d)
	if err != nil || commit != head {
		t.Fatal("wrong revision")
	}
	app, err := archive(t.Context(), d, head)
	if err != nil || len(app) != 1 || !bytes.Equal(app["server.js"], entry) {
		t.Fatal("wrong archive selection")
	}
	if _, err = unpack(bundle(t, files{"root/../file": []byte("bad")}), ""); err == nil {
		t.Fatal("accepted invalid archive")
	}
	if os.Getenv("STEALTH_RUN_APP_TESTS") == "1" {
		active, err := deploy(t.Context(), d)
		if err != nil {
			t.Fatal(err)
		}
		defer func() {
			if err := remove(active.Container); err != nil {
				t.Error(err)
			}
		}()
		if active.CommitID != head {
			t.Fatal("source commit mismatch")
		}
		head = strings.Repeat("b", 40)
		entry = []byte("process.exit(1)")
		failed, err := deploy(t.Context(), active)
		if err == nil || failed.Container != active.Container {
			t.Fatal("lost active release on failure")
		}
		body, err := read(t.Context(), active.Container)
		if err != nil || !strings.Contains(body, "Node.js preview") {
			t.Fatal("previous deployment unavailable")
		}
	}
}
func TestDockerfilePolicy(t *testing.T) {
	app := example("Dockerfile")
	app["Dockerfile"] = []byte("FROM node:22-alpine\nRUN echo unsupported\nWORKDIR /app\nCOPY . .\nCMD [\"node\",\"app.js\"]")
	if _, err := dockerfile(app); err == nil {
		t.Fatal("unsupported directive")
	}
	app = example("PHP")
	app["Dockerfile"] = []byte("FROM php:8.4-cli-alpine\nWORKDIR /app\nCOPY . .\nCMD [\"php\",\"-S\",\"0.0.0.0:8080\"]")
	if _, err := dockerfile(app); err != nil {
		t.Fatal(err)
	}
}
