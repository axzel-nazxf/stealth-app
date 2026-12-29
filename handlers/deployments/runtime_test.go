package deployments

import (
	"app/models"
	"context"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestLocalRunner(t *testing.T) {
	if os.Getenv("STEALTH_RUN_DOCKER_TESTS") != "1" || !enabled() {
		t.Skip("Requires the local preview image")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 90*time.Second)
	defer cancel()
	d := models.LocalDeployment{Repository: "octocat/Spoon-Knife", Branch: "main", State: "Queued"}
	active, err := deploy(ctx, d)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := remove(active.Container); err != nil {
			t.Error(err)
		}
	}()
	if active.CommitID == "" || active.Container == "" {
		t.Fatal("missing active release")
	}
	t.Log("GitHub commit", active.CommitID)
	for field, expected := range map[string]string{
		"{{.HostConfig.NetworkMode}}": "none", "{{.HostConfig.ReadonlyRootfs}}": "true", "{{.Config.User}}": "65532:65532",
		"{{.HostConfig.Memory}}": "67108864", "{{.HostConfig.PidsLimit}}": "32", "{{.HostConfig.NanoCpus}}": "250000000",
		"{{.HostConfig.Privileged}}": "false", "{{len .HostConfig.Binds}}": "0",
	} {
		v, err := docker(ctx, "", "inspect", "--format", field, active.Container)
		if err != nil {
			t.Fatal(err)
		}
		if strings.TrimSpace(v) != expected {
			t.Errorf("%s expected %s, got %s", field, expected, v)
		}
	}
	old := github
	defer func() { github = old }()
	head := active.CommitID
	content := "<h1>New release</h1>"
	github = &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		response := content
		if r.URL.Host == "api.github.com" {
			response = `{"sha":"` + head + `"}`
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(response))}, nil
	})}
	same, err := deploy(ctx, active)
	if err != nil || same.Container != active.Container {
		t.Fatal("duplicate release")
	}
	head = strings.Repeat("a", 40)
	changed, err := deploy(ctx, same)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := remove(changed.Container); err != nil {
			t.Error(err)
		}
	}()
	if changed.Previous != active.CommitID || changed.Container == active.Container || changed.CommitID != head {
		t.Fatal("missing cutover")
	}
	head = strings.Repeat("b", 40)
	content = ""
	failed, err := deploy(ctx, changed)
	if err == nil || failed.Container != changed.Container {
		t.Fatal("lost last good release")
	}
	html, err := read(ctx, failed.Container)
	if err != nil || !strings.Contains(html, "New release") {
		t.Fatal("active revision unavailable")
	}
	changed.State = "Rollback"
	github = old
	restored, err := deploy(ctx, changed)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := remove(restored.Container); err != nil {
			t.Error(err)
		}
	}()
	if restored.CommitID != active.CommitID {
		t.Fatal("wrong rollback commit")
	}
}
