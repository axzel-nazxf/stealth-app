package deployments

import (
	"app/models"
	"context"
	"encoding/json"
	"go.laravel.com/web"
	"strings"
	"time"
)

type event struct {
	At       time.Time `json:"at"`
	State    string    `json:"state"`
	Message  string    `json:"message"`
	Revision int64     `json:"revision"`
}

func history(d *models.LocalDeployment) []event {
	var entries []event
	if json.Unmarshal([]byte(d.History), &entries) != nil || entries == nil {
		return []event{}
	}
	return entries
}

func record(d *models.LocalDeployment) {
	entries := history(d)
	if len(entries) > 0 && entries[0].State == d.State && entries[0].Message == d.Message {
		return
	}
	entries = append([]event{{time.Now().UTC(), d.State, d.Message, d.Revision}}, entries...)
	data, _ := json.Marshal(entries[:min(30, len(entries))])
	d.History = string(data)
}

type Metrics struct{}

var samples = make(chan struct{}, 4)

func (Metrics) Show(r *web.Request) *web.Response {
	return authorized(r, false, func(d *models.LocalDeployment) *web.Response {
		if d.Container == "" {
			return web.Abort(404)
		}
		if !permitted(*d) {
			return web.Abort(403)
		}
		select {
		case samples <- struct{}{}:
			defer func() { <-samples }()
		default:
			return web.Abort(429)
		}
		ctx, cancel := context.WithTimeout(r, 9*time.Second)
		defer cancel()
		return web.JSON(sample(ctx, d.Container))
	})
}

type reading struct {
	CheckedAt int64  `json:"checkedAt"`
	Elapsed   int64  `json:"elapsed"`
	Health    string `json:"health"`
	CPU       string `json:"cpu"`
	Memory    string `json:"memory"`
	Processes string `json:"processes"`
}

func sample(ctx context.Context, id string) reading {
	unavailable := reading{Health: "Unavailable"}
	if !containerID.MatchString(id) {
		return unavailable
	}
	status, err := docker(ctx, "", "ps", "--no-trunc", "--filter", "label="+runtimeLabel, "--filter", "id="+id, "--format", "{{.ID}}")
	if err != nil {
		return unavailable
	}
	if strings.TrimSpace(status) != id {
		return reading{Health: "Stopped"}
	}
	start := time.Now()
	probe := reading{Health: "Healthy", CheckedAt: start.UnixMilli()}
	if _, err := read(ctx, id); err != nil {
		probe.Health = "HTTP check failed"
	}
	probe.Elapsed = time.Since(start).Milliseconds()
	out, err := docker(ctx, "", "stats", "--no-stream", "--format", "{{.CPUPerc}}|{{.MemUsage}}|{{.PIDs}}", id)
	parts := strings.Split(strings.TrimSpace(out), "|")
	if err != nil || len(parts) != 3 {
		return probe
	}
	probe.CPU, probe.Memory, probe.Processes = parts[0], parts[1], parts[2]
	return probe
}
