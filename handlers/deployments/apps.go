package deployments

import (
	"archive/tar"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"time"

	"app/handlers/localdata"
	"app/handlers/staticsites"
	"app/models"
)

type recipe struct {
	image string
	args  []string
}

func node(entry string, app files) (recipe, error) {
	if !validPath(entry) || app[entry] == nil || (!strings.HasSuffix(entry, ".js") && !strings.HasSuffix(entry, ".mjs") && !strings.HasSuffix(entry, ".cjs")) {
		return recipe{}, errors.New("Node needs server.js, index.js or an explicit JavaScript entry in CMD.")
	}
	return recipe{os.Getenv("STEALTH_NODE_IMAGE"), []string{"node", entry}}, nil
}
func php(app files) (recipe, error) {
	if app["index.php"] == nil {
		return recipe{}, errors.New("PHP needs index.php in the selected directory.")
	}
	return recipe{os.Getenv("STEALTH_PHP_IMAGE"), []string{"php", "-S", "0.0.0.0:8080"}}, nil
}

// Interpret an allowlisted Dockerfile subset. No untrusted directives reach the host builder.
func dockerfile(app files) (recipe, error) {
	invalid := errors.New("Use FROM node:22-alpine or php:8.4-cli-alpine, WORKDIR /app, COPY . ., optional EXPOSE 8080 and a JSON CMD.")
	data := app["Dockerfile"]
	if len(data) > 8192 {
		return recipe{}, invalid
	}
	var lines []string
	for _, raw := range strings.Split(string(data), "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		lines = append(lines, line)
	}
	if len(lines) == 5 && lines[3] == "EXPOSE 8080" {
		lines = append(lines[:3], lines[4])
	}
	if len(lines) != 4 || lines[1] != "WORKDIR /app" || lines[2] != "COPY . ." || !strings.HasPrefix(lines[3], "CMD ") {
		return recipe{}, invalid
	}
	var cmd []string
	if json.Unmarshal([]byte(lines[3][4:]), &cmd) != nil {
		return recipe{}, invalid
	}
	if lines[0] == "FROM node:22-alpine" && len(cmd) == 2 && cmd[0] == "node" {
		return node(cmd[1], app)
	}
	if lines[0] == "FROM php:8.4-cli-alpine" && len(cmd) == 3 && cmd[0] == "php" && cmd[1] == "-S" && cmd[2] == "0.0.0.0:8080" {
		return php(app)
	}
	return recipe{}, invalid
}

func startRevision(ctx context.Context, d models.LocalDeployment, commit string) (string, error) {
	if (d.Runtime == "Static" || d.Runtime == "") && (d.Source == "Public" || d.Source == "") {
		page, err := source(ctx, d, commit)
		if err != nil {
			return "", err
		}
		return launch(ctx, page)
	}
	app, err := archive(ctx, d, commit)
	if err != nil {
		return "", err
	}
	var spec recipe
	switch d.Runtime {
	case "Static":
		page, ok := staticsites.Document(string(app["index.html"]))
		if !ok || len(app["index.html"]) > 524288 {
			return "", errors.New("Supply a supported index.html up to 512 KB.")
		}
		return launch(ctx, page)
	case "Node":
		entry := "server.js"
		if app[entry] == nil {
			entry = "index.js"
		}
		spec, err = node(entry, app)
	case "PHP":
		spec, err = php(app)
	case "Dockerfile":
		spec, err = dockerfile(app)
	default:
		return "", errDenied
	}
	if err != nil {
		return "", err
	}
	var database []string
	if d.DatabaseWorkspace != "" {
		if d.Source == "Example" && (d.DatabaseWrite || (d.Runtime != "Node" && d.Runtime != "PHP")) {
			return "", errDenied
		}
		database, err = localdata.ApplicationSocket(ctx, d.UserID, d.DatabaseWorkspace, d.DatabaseWrite)
		if err != nil {
			return "", err
		}
		if d.Source != "Example" {
			return launchApp(ctx, app, spec, database)
		}
		if d.Runtime == "Node" {
			app["server.js"] = []byte(`const {execFile}=require('node:child_process');require('node:http').createServer((req,res)=>execFile('/runtime',['report'],(err,data)=>{if(err){res.writeHead(503);res.end();return}res.end('<h1>Node.js preview</h1><p>'+data+'</p>')})).listen(8080)`)
		} else {
			app["index.php"] = []byte(`<?php exec('/runtime report',$lines,$status);if($status){http_response_code(503);exit;} echo '<h1>PHP preview</h1><p>'.htmlspecialchars(implode(' ',$lines)).'</p>';`)
		}
	}
	return launchApp(ctx, app, spec, database)
}

func launchApp(ctx context.Context, app files, spec recipe, database []string) (string, error) {
	if !imageID.MatchString(spec.image) {
		return "", errors.New("Build the Node.js and PHP runtime images first.")
	}
	var payload bytes.Buffer
	writer := tar.NewWriter(&payload)
	for name, data := range app {
		if name == "Dockerfile" {
			continue
		}
		if err := writer.WriteHeader(&tar.Header{Name: name, Typeflag: tar.TypeReg, Size: int64(len(data)), Mode: 0400}); err != nil {
			return "", errors.New("Unsupported file path.")
		}
		if _, err := writer.Write(data); err != nil {
			return "", err
		}
	}
	if err := writer.Close(); err != nil {
		return "", err
	}
	args := []string{"run", "--pull=never", "--detach", "--rm", "--label", runtimeLabel, "--network=none", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--user=65532:65532", "--pids-limit=48", "--memory=192m", "--memory-swap=192m", "--cpus=0.5", "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=8m,mode=1777", "--tmpfs=/app:rw,noexec,nosuid,nodev,size=24m,mode=1777", "--log-driver=none", "--env=PORT=8080", "--env=NODE_ENV=production", "--entrypoint=/runtime", spec.image, "run"}
	if len(database) > 0 {
		args = append(args[:len(args)-2], database...)
		args = append(args, spec.image, "run")
	}
	out, err := docker(ctx, "", append(args, spec.args...)...)
	id := strings.TrimSpace(out)
	if err != nil || !containerID.MatchString(id) {
		return "", errors.New("Could not start the application container.")
	}
	if _, err = docker(ctx, payload.String(), "exec", "-i", id, "/runtime", "install"); err == nil {
		for range 12 {
			if ctx.Err() != nil {
				break
			}
			if _, err := read(ctx, id); err == nil {
				return id, nil
			}
			time.Sleep(300 * time.Millisecond)
		}
	}
	_ = remove(id)
	return "", errors.New("Health check failed. Serve a nonempty HTTP 200 response on port 8080 at / without external dependencies.")
}
