package deployments

import (
	"bytes"
	"context"
	"errors"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"time"
)

var imageID = regexp.MustCompile("^sha256:[0-9a-f]{64}$")
var containerID = regexp.MustCompile("^[0-9a-f]{64}$")

const runtimeLabel = "stealth.local.preview=github-static-v1"

func enabled() bool { return imageID.MatchString(os.Getenv("STEALTH_DOCKER_IMAGE")) }
func docker(ctx context.Context, stdin string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, "docker", append([]string{"--context", "desktop-linux"}, args...)...)
	cmd.Stdin = strings.NewReader(stdin)
	var out bytes.Buffer
	cmd.Stdout = &out
	if err := cmd.Run(); err != nil {
		return "", errors.New("Docker Desktop did not complete the operation.")
	}
	return out.String(), nil
}
func read(ctx context.Context, id string) (string, error) {
	if !containerID.MatchString(id) {
		return "", errors.New("No active container.")
	}
	return docker(ctx, "", "exec", id, "/runtime", "read")
}
func remove(id string) error {
	if id == "" {
		return nil
	}
	if !containerID.MatchString(id) {
		return errors.New("Invalid container reference.")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	found, err := docker(ctx, "", "ps", "-aq", "--no-trunc", "--filter", "id="+id, "--filter", "label="+runtimeLabel)
	if err != nil {
		return err
	}
	if strings.TrimSpace(found) != id {
		return nil
	}
	_, err = docker(ctx, "", "rm", "-f", id)
	return err
}
func launch(ctx context.Context, html string) (string, error) {
	if !enabled() {
		return "", errors.New("Build and enable the local runtime first.")
	}
	out, err := docker(ctx, "", "run", "--pull=never", "--detach", "--rm", "--label", runtimeLabel, "--network=none", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--user=65532:65532", "--pids-limit=32", "--memory=64m", "--memory-swap=64m", "--cpus=0.25", "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=2m,mode=1777", "--log-driver=none", os.Getenv("STEALTH_DOCKER_IMAGE"))
	id := strings.TrimSpace(out)
	if err != nil || !containerID.MatchString(id) {
		return "", errors.New("Could not start the local Docker runtime.")
	}
	if _, err = docker(ctx, html, "exec", "-i", id, "/runtime", "load"); err == nil {
		if rendered, err := read(ctx, id); err == nil && rendered == html {
			return id, nil
		}
	}
	_ = remove(id)
	return "", errors.New("The new container failed its HTTP health check.")
}
