//go:build linux

package runner

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"golang.org/x/sys/unix"
)

const maxApplications = 8

type release struct {
	ID      string `json:"id"`
	Number  int64  `json:"number"`
	Source  string `json:"source"`
	Network string `json:"network,omitempty"`
	Address string `json:"address,omitempty"`
}

type application struct {
	Revision int64   `json:"revision"`
	Current  release `json:"current"`
	Previous release `json:"previous"`
	Failure  string  `json:"failure,omitempty"`
	BuildLog string  `json:"buildLog,omitempty"`
}

type Server struct {
	image       string
	dir         string
	token       string
	update      sync.Mutex
	mu          sync.RWMutex
	apps        map[string]application
	traffic     map[string]traffic
	operation   string
	inventoryMu sync.Mutex
	inventoryAt time.Time
	runningIDs  map[string]bool
	publicSlots chan struct{}
	lock        *os.File
}

func Open(ctx context.Context, dir, image, token string) (*Server, error) {
	if !imageID.MatchString(image) || len(token) < 32 {
		return nil, errors.New("Configure a pinned local Node.js image ID and a management token of at least 32 bytes.")
	}
	runtimes, err := docker(ctx, nil, "info", "--format", "{{range $name, $runtime := .Runtimes}}{{$name}} {{end}}")
	if err != nil || !hasRuntime(runtimes, "runsc") {
		return nil, errors.New("Configure the runsc gVisor Docker runtime before starting the application runner.")
	}
	if _, err := docker(ctx, nil, "image", "inspect", image); err != nil {
		return nil, errors.New("The pinned Node.js image is unavailable on the local engine.")
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	lock, err := os.OpenFile("/run/lock/stealth-runner-engine.lock", os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err := unix.Flock(int(lock.Fd()), unix.LOCK_EX|unix.LOCK_NB); err != nil {
		_ = lock.Close()
		return nil, errors.New("Another runner already manages the local Docker engine.")
	}
	s := &Server{image: image, dir: dir, token: token, apps: map[string]application{}, lock: lock,
		traffic: map[string]traffic{}, publicSlots: make(chan struct{}, 32)}
	if err := s.recover(ctx); err != nil {
		s.Close()
		return nil, err
	}
	return s, nil
}

func hasRuntime(runtimes, wanted string) bool {
	for _, runtime := range strings.Fields(runtimes) {
		if runtime == wanted {
			return true
		}
	}
	return false
}

func (s *Server) Close() { _ = s.lock.Close() }

func (s *Server) recover(ctx context.Context) error {
	data, err := os.ReadFile(filepath.Join(s.dir, "applications.json"))
	if err == nil {
		if err = json.Unmarshal(data, &s.apps); err != nil || s.apps == nil {
			return errors.New("The runner application state is invalid.")
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	known := map[string]bool{}
	knownNetworks := map[string]bool{}
	for key, app := range s.apps {
		if !applicationKey.MatchString(key) || (app.Current.ID != "" && !containerID.MatchString(app.Current.ID)) ||
			(app.Previous.ID != "" && !containerID.MatchString(app.Previous.ID)) {
			return errors.New("The runner contains an invalid application or release ID.")
		}
		changed := false
		for _, item := range []*release{&app.Current, &app.Previous} {
			if item.ID == "" {
				continue
			}
			expected := releaseNetwork(key, item.Number)
			if item.Number < 1 {
				return errors.New("The runner contains an invalid release number.")
			}
			_, _, containerErr := containerAddress(ctx, item.ID, item.Network)
			if item.Network != expected || !s.networkOwned(ctx, expected, key, item.Number) || containerErr != nil {
				if item.Source == "" {
					return errors.New("The runner cannot restore a release without its saved source.")
				}
				_ = s.remove(item.ID)
				id, network, err := s.create(ctx, key, item.Number, []byte(item.Source), false)
				if err != nil {
					return err
				}
				item.ID, item.Network, item.Address = id, network, ""
				changed = true
			}
			known[item.ID] = true
			knownNetworks[item.Network] = true
		}
		if app.Current.ID != "" {
			address, err := start(ctx, app.Current.ID, app.Current.Network)
			if err != nil {
				app.Current.Address = ""
				app.Failure = err.Error()
				app.BuildLog = s.logs(app.Current.ID)
			} else {
				app.Current.Address = address
			}
			changed = true
		}
		if app.Previous.ID != "" {
			s.stop(app.Previous.ID)
			app.Previous.Address = ""
			changed = true
		}
		if changed {
			s.apps[key] = app
			if err := s.save(key, app); err != nil {
				return err
			}
		}
	}
	ids, err := docker(ctx, nil, "ps", "-a", "--no-trunc", "--filter", "label="+containerLabel, "--format", "{{.ID}}")
	if err != nil {
		return errors.New("Could not inventory runner containers.")
	}
	for id := range strings.FieldsSeq(ids) {
		if containerID.MatchString(id) && !known[id] {
			if err := s.remove(id); err != nil {
				return err
			}
		}
	}
	networks, err := docker(ctx, nil, "network", "ls", "--no-trunc", "--filter", "label="+containerLabel, "--format", "{{.Name}}")
	if err != nil {
		return errors.New("Could not inventory runner networks.")
	}
	for name := range strings.FieldsSeq(networks) {
		if !knownNetworks[name] {
			if err := s.removeNetwork(name); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *Server) get(key string) application {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.apps[key]
}

func (s *Server) save(key string, app application) error {
	// A cached container list from before cutover would mark the new release as stopped.
	s.inventoryMu.Lock()
	defer s.inventoryMu.Unlock()
	s.inventoryAt = time.Time{}
	s.mu.Lock()
	defer s.mu.Unlock()
	// Rename is the cutover point for both persisted state and subsequent HTTP requests.
	next := make(map[string]application, len(s.apps)+1)
	for k, previous := range s.apps {
		next[k] = previous
	}
	if app == (application{}) {
		delete(next, key)
	} else {
		next[key] = app
	}
	data, err := json.Marshal(next)
	if err != nil {
		return err
	}
	file, err := os.CreateTemp(s.dir, ".applications-")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, err = file.Write(data)
	if err == nil {
		err = file.Sync()
	}
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err := os.Rename(file.Name(), filepath.Join(s.dir, "applications.json")); err != nil {
		return err
	}
	s.apps = next
	if app == (application{}) {
		delete(s.traffic, key)
	}
	return nil
}

func (s *Server) stop(id string) {
	if id != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
		defer cancel()
		_, _ = docker(ctx, nil, "stop", "--time=1", id)
	}
}

func (s *Server) logs(id string) string {
	if id == "" {
		return ""
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	out, err := docker(ctx, nil, "logs", "--tail=80", id)
	if err != nil {
		return ""
	}
	return out
}

func (s *Server) cleanup(key string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	defer cancel()
	ids, err := docker(ctx, nil, "ps", "-a", "--no-trunc", "--filter", "label="+containerLabel,
		"--filter", "label=stealth.application="+key, "--format", "{{.ID}}")
	if err != nil {
		return errors.New("Could not inventory application containers.")
	}
	for id := range strings.FieldsSeq(ids) {
		if !containerID.MatchString(id) {
			return errors.New("The engine returned an invalid release ID.")
		}
		if err := s.remove(id); err != nil {
			return err
		}
	}
	networks, err := docker(ctx, nil, "network", "ls", "--no-trunc", "--filter", "label="+containerLabel,
		"--filter", "label=stealth.application="+key, "--format", "{{.Name}}")
	if err != nil {
		return errors.New("Could not inventory application networks.")
	}
	for name := range strings.FieldsSeq(networks) {
		if err := s.removeNetwork(name); err != nil {
			return err
		}
	}
	return nil
}
