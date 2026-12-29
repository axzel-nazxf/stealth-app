//go:build linux

package runner

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"fmt"
	"hash/fnv"
	"io"
	"log"
	"net"
	"net/http"
	"os/exec"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

const containerLabel = "stealth.runtime=node-v1"
const maxSource = 96 << 10

var imageID = regexp.MustCompile(`^sha256:[a-f0-9]{64}$`)
var containerID = regexp.MustCompile(`^[a-f0-9]{64}$`)

func releaseNetwork(key string, number int64) string {
	return fmt.Sprintf("stealth-%s-r%d", key, number)
}

func releaseSubnet(value string) bool {
	var first, second, third, fourth int
	if _, err := fmt.Sscanf(value, "%d.%d.%d.%d/24", &first, &second, &third, &fourth); err != nil {
		return false
	}
	return first == 10 && second == 254 && third >= 1 && third <= 254 && fourth == 0
}

func source(archive []byte) ([]byte, error) {
	z, err := zip.NewReader(bytes.NewReader(archive), int64(len(archive)))
	if err != nil || len(z.File) != 1 {
		return nil, errors.New("Upload a ZIP containing only server.cjs at its root.")
	}
	f := z.File[0]
	if f.Name != "server.cjs" || !f.Mode().IsRegular() || f.UncompressedSize64 > maxSource {
		return nil, errors.New("Include a regular server.cjs file up to 96 KiB.")
	}
	file, err := f.Open()
	if err != nil {
		return nil, errors.New("Could not open server.cjs.")
	}
	defer file.Close()
	code, err := io.ReadAll(io.LimitReader(file, maxSource+1))
	if err != nil || len(code) == 0 || len(code) > maxSource || !utf8.Valid(code) || bytes.IndexByte(code, 0) >= 0 {
		return nil, errors.New("server.cjs is empty, damaged, or too large.")
	}
	return code, nil
}

type cappedOutput struct {
	bytes.Buffer
}

func (b *cappedOutput) Write(p []byte) (int, error) {
	n := min(len(p), (12<<10)-b.Len())
	_, _ = b.Buffer.Write(p[:n])
	return len(p), nil
}

func docker(ctx context.Context, input io.Reader, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, "/usr/bin/docker", append([]string{"--host", "unix:///var/run/docker.sock"}, args...)...)
	cmd.WaitDelay = time.Second
	cmd.Stdin = input
	var output cappedOutput
	cmd.Stdout, cmd.Stderr = &output, &output
	err := cmd.Run()
	return strings.ToValidUTF8(strings.TrimSpace(output.String()), "�"), err
}

func (s *Server) create(ctx context.Context, key string, number int64, code []byte, check bool) (string, string, error) {
	args := []string{"create", "--pull=never", "--label", containerLabel, "--label", "stealth.application=" + key,
		"--runtime=runsc", "--ipc=none", "--read-only", "--user=1000:1000", "--cap-drop=ALL",
		"--security-opt=no-new-privileges", "--pids-limit=32", "--cpus=0.25", "--memory=192m",
		"--memory-swap=192m", "--ulimit=nofile=128:128", "--restart=no",
		"--tmpfs=/tmp:rw,nosuid,nodev,noexec,size=8m,mode=1777",
		"--log-driver=local", "--log-opt=max-size=1m", "--log-opt=max-file=2",
		"--log-opt=mode=non-blocking", "--log-opt=max-buffer-size=256k",
		"--env=PORT=8080", "--env=HOST=0.0.0.0", "--env=NODE_ENV=production",
		"--entrypoint=/usr/local/bin/node"}
	network := ""
	if check {
		args = append(args, "--network=none")
		args = append(args, "-i", s.image, "--check", "-")
	} else {
		var err error
		network, err = s.createNetwork(ctx, key, number)
		if err != nil {
			return "", "", err
		}
		args = append(args, "--network", network)
		args = append(args, s.image, "--eval="+string(code))
	}
	id, err := docker(ctx, nil, args...)
	if err != nil || !containerID.MatchString(id) {
		if network != "" {
			_ = s.removeNetwork(network)
		}
		return "", "", errors.New("Could not create the isolated container.")
	}
	return id, network, nil
}

func (s *Server) createNetwork(ctx context.Context, key string, number int64) (string, error) {
	name := releaseNetwork(key, number)
	hash := fnv.New32a()
	_, _ = hash.Write([]byte(name))
	first := int(hash.Sum32()%254) + 1
	for attempt := range 254 {
		slot := (first-1+attempt)%254 + 1
		subnet := fmt.Sprintf("10.254.%d.0/24", slot)
		out, err := docker(ctx, nil, "network", "create", "--driver=bridge", "--internal", "--subnet", subnet,
			"--label", "stealth.runtime=node-v1", "--label", "stealth.application="+key,
			"--label", fmt.Sprintf("stealth.release=%d", number), name)
		if err == nil && containerID.MatchString(out) {
			return name, nil
		}
		message := strings.ToLower(out)
		if strings.Contains(message, "already exists") {
			current, inspectErr := docker(ctx, nil, "network", "inspect", "-f",
				`{{index .Labels "stealth.runtime"}} {{index .Labels "stealth.application"}} {{index .Labels "stealth.release"}} {{range .IPAM.Config}}{{.Subnet}}{{end}}`, name)
			fields := strings.Fields(current)
			if inspectErr == nil && len(fields) == 4 && fields[0] == "node-v1" && fields[1] == key && fields[2] == fmt.Sprint(number) && releaseSubnet(fields[3]) {
				return name, nil
			}
			return "", errors.New("The isolated application network has unexpected settings.")
		}
		if !strings.Contains(message, "overlap") {
			return "", errors.New("Could not create the isolated application network.")
		}
	}
	return "", errors.New("No isolated application network is available.")
}

func (s *Server) remove(id string) error {
	if id != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
		defer cancel()
		if _, err := docker(ctx, nil, "rm", "-f", id); err != nil {
			if _, inspectErr := docker(ctx, nil, "container", "inspect", id); inspectErr == nil {
				return errors.New("Could not remove the isolated container.")
			}
		}
	}
	return nil
}

func (s *Server) removeNetwork(name string) error {
	if name == "" {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	if _, err := docker(ctx, nil, "network", "rm", name); err != nil {
		if _, inspectErr := docker(ctx, nil, "network", "inspect", name); inspectErr == nil {
			return errors.New("Could not remove the isolated application network.")
		}
	}
	return nil
}

func (s *Server) removeRelease(item release) error {
	if err := s.remove(item.ID); err != nil {
		return err
	}
	return s.removeNetwork(item.Network)
}

func (s *Server) networkOwned(ctx context.Context, name, key string, number int64) bool {
	value, err := docker(ctx, nil, "network", "inspect", "-f",
		`{{index .Labels "stealth.runtime"}} {{index .Labels "stealth.application"}} {{index .Labels "stealth.release"}} {{range .IPAM.Config}}{{.Subnet}}{{end}}`, name)
	fields := strings.Fields(value)
	return err == nil && len(fields) == 4 && fields[0] == "node-v1" && fields[1] == key &&
		fields[2] == fmt.Sprint(number) && releaseSubnet(fields[3])
}

func (s *Server) build(ctx context.Context, key string, code []byte) (string, error) {
	id, _, err := s.create(ctx, key, 0, code, true)
	if err != nil {
		return "", err
	}
	defer func() { _ = s.remove(id) }()
	output, err := docker(ctx, bytes.NewReader(code), "start", "-a", "-i", id)
	exit, inspectErr := docker(ctx, nil, "inspect", "-f", "{{.State.Status}} {{.State.ExitCode}}", id)
	if err != nil || inspectErr != nil || exit != "exited 0" {
		log.Printf("runner build check failed: start_error=%v inspect_error=%v state=%q output_bytes=%d", err, inspectErr, exit, len(output))
		return output, errors.New("The Node.js build check failed.")
	}
	return "", nil
}

func start(ctx context.Context, id, network string) (string, error) {
	if _, err := docker(ctx, nil, "start", id); err != nil {
		return "", errors.New("The application could not start.")
	}
	address, running, err := containerAddress(ctx, id, network)
	if err != nil || !running {
		return "", errors.New("Application network endpoint is unavailable.")
	}
	probe, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	transport := &http.Transport{
		DisableKeepAlives: true,
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			dialer := net.Dialer{Timeout: 2 * time.Second}
			return dialer.DialContext(ctx, "tcp4", net.JoinHostPort(address, "8080"))
		},
	}
	lastError := ""
	lastStatus := 0
	for {
		attempt, stop := context.WithTimeout(probe, time.Second)
		request, _ := http.NewRequestWithContext(attempt, http.MethodGet, "http://application.invalid:8080/healthz", nil)
		response, err := transport.RoundTrip(request)
		healthy := err == nil && response.StatusCode >= 200 && response.StatusCode < 300
		if err == nil {
			lastStatus = response.StatusCode
			_, _ = io.Copy(io.Discard, io.LimitReader(response.Body, 1024))
			_ = response.Body.Close()
		} else {
			lastError = err.Error()
		}
		stop()
		if healthy {
			return address, nil
		}
		select {
		case <-probe.Done():
			log.Printf("runner health check failed: address=%s last_error=%q last_status=%d", address, lastError, lastStatus)
			return "", errors.New("The application did not return HTTP 2xx from /healthz within 10 seconds.")
		case <-time.After(250 * time.Millisecond):
		}
	}
}

func validWorkloadAddress(value string) bool {
	ip := net.ParseIP(value).To4()
	return ip != nil && ip[0] == 10 && ip[1] == 254 && ip[2] >= 1 && ip[2] <= 254 && ip[3] == 2
}

func containerAddress(ctx context.Context, id, network string) (string, bool, error) {
	value, err := docker(ctx, nil, "inspect", "-f",
		`{{.State.Running}} {{.HostConfig.NetworkMode}} {{range $name, $network := .NetworkSettings.Networks}}{{$name}}={{$network.IPAddress}} {{end}}`, id)
	if err != nil {
		return "", false, errors.New("Application container status is unavailable.")
	}
	fields := strings.Fields(value)
	if len(fields) < 2 || fields[1] != network {
		return "", false, errors.New("Application network configuration is unavailable.")
	}
	if fields[0] != "true" {
		return "", false, nil
	}
	address := ""
	for _, field := range fields[2:] {
		name, ip, ok := strings.Cut(field, "=")
		if ok && name == network {
			address = ip
		}
	}
	if !validWorkloadAddress(address) {
		return "", false, errors.New("Application network address is invalid.")
	}
	return address, true, nil
}
