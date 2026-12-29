package deployments

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os"
	"os/exec"
	"path"
	"slices"
	"strings"

	"app/models"
)

var errDenied = errors.New("This repository and runtime need approval on the local runner.")

func validRuntime(runtime, source string) bool {
	return slices.Contains([]string{"Static", "Node", "PHP", "Dockerfile"}, runtime) && slices.Contains([]string{"Public", "Private", "Example", "Laptop"}, source)
}

type approval struct {
	DatabaseWorkspace string `json:"databaseWorkspace"`
	DatabaseWrite     bool   `json:"databaseWrite"`
	UserID            int64  `json:"userId"`
	Repository        string `json:"repository"`
	Branch            string `json:"branch"`
	Directory         string `json:"directory"`
	Runtime           string `json:"runtime"`
	Source            string `json:"source"`
}

func permitted(d models.LocalDeployment) bool {
	if d.Source == "" && d.Runtime == "" {
		return true
	}
	if !validRuntime(d.Runtime, d.Source) {
		return false
	}
	if d.Source == "Laptop" {
		return strings.HasPrefix(d.Repository, "laptop/") && archiveName.MatchString(strings.TrimPrefix(d.Repository, "laptop/"))
	}
	if d.Source == "Example" || (d.Source == "Public" && d.Runtime == "Static") {
		return true
	}
	var approvals []approval
	if json.Unmarshal([]byte(os.Getenv("STEALTH_TRUSTED_SOURCES")), &approvals) != nil {
		return false
	}
	return slices.Contains(approvals, approval{UserID: d.UserID, Repository: d.Repository, Branch: d.Branch, Directory: d.Directory, Runtime: d.Runtime, Source: d.Source, DatabaseWorkspace: d.DatabaseWorkspace, DatabaseWrite: d.DatabaseWrite})
}

// gh obtains credentials from its local login. Only response bytes enter this process.
func privateAPI(ctx context.Context, d models.LocalDeployment, endpoint string, limit int64) ([]byte, error) {
	if d.Source != "Private" || !permitted(d) || !strings.HasPrefix(endpoint, "repos/"+d.Repository+"/") {
		return nil, errDenied
	}
	return authenticatedGet(ctx, endpoint, limit)
}

var authenticatedGet = func(ctx context.Context, endpoint string, limit int64) ([]byte, error) {
	cmd := exec.CommandContext(ctx, "gh", "api", "--hostname", "github.com", "--method", "GET", endpoint)
	cmd.Env = append(os.Environ(), "GH_PROMPT_DISABLED=1", "GH_DEBUG=", "GH_PAGER=cat")
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, errDenied
	}
	if cmd.Start() != nil {
		return nil, errors.New("GitHub CLI is unavailable.")
	}
	b, err := io.ReadAll(io.LimitReader(out, limit+1))
	if err != nil || int64(len(b)) > limit {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		return nil, errors.New("GitHub response exceeds the local limit.")
	}
	if cmd.Wait() != nil {
		return nil, errors.New("GitHub CLI could not read the approved private repository. Check its login and repository access.")
	}
	return b, nil
}

type files map[string][]byte

func archive(ctx context.Context, d models.LocalDeployment, commit string) (files, error) {
	if !permitted(d) {
		return nil, errDenied
	}
	if d.Source == "Example" {
		return example(d.Runtime), nil
	}
	if d.Source == "Laptop" {
		return localArchive(d)
	}
	if !sha.MatchString(commit) {
		return nil, errors.New("Invalid revision.")
	}
	var data []byte
	var err error
	if d.Source == "Private" {
		data, err = privateAPI(ctx, d, "repos/"+d.Repository+"/zipball/"+commit, 8<<20)
	} else {
		data, err = download(ctx, "https://codeload.github.com/"+d.Repository+"/zip/"+commit, 8<<20)
	}
	if err != nil {
		return nil, err
	}
	return unpack(data, d.Directory)
}

func unpack(data []byte, dir string) (files, error) {
	return unpackArchive(data, dir, true)
}
func unpackArchive(data []byte, dir string, githubRoot bool) (files, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(z.File) > 4096 {
		return nil, errors.New("Invalid or oversized ZIP archive.")
	}
	out := files{}
	remaining := int64(12 << 20)
	for _, item := range z.File {
		if item.FileInfo().IsDir() {
			continue
		}
		name := item.Name
		var ok bool
		if githubRoot {
			_, name, ok = strings.Cut(item.Name, "/")
			if !ok {
				continue
			}
		}
		if dir != "" {
			name, ok = strings.CutPrefix(name, dir+"/")
			if !ok {
				continue
			}
		}
		if !item.Mode().IsRegular() || name == "" || name == "." || len(name) > 200 || path.Clean(name) != name || strings.ContainsAny(name, "\\:\x00") || strings.HasPrefix(name, "/") || strings.HasPrefix(name, "../") || name == ".." {
			return nil, errors.New("Archive contains an unsupported path or link.")
		}
		lower := strings.ToLower(name)
		if strings.HasPrefix(lower, ".") || strings.Contains(lower, "/.") || strings.HasSuffix(lower, ".key") || strings.HasSuffix(lower, ".pem") || strings.HasSuffix(lower, ".p12") {
			continue
		}
		if _, exists := out[name]; exists || len(out) >= 1024 || item.UncompressedSize64 > uint64(remaining) {
			return nil, errors.New("Duplicate file or app exceeds 1024 files or 12 MB.")
		}
		reader, err := item.Open()
		if err != nil {
			return nil, errors.New("Cannot open an archive member.")
		}
		b, err := io.ReadAll(io.LimitReader(reader, remaining+1))
		reader.Close()
		remaining -= int64(len(b))
		if err != nil || remaining < 0 {
			return nil, errors.New("Invalid or oversized app files.")
		}
		out[name] = b
	}
	if len(out) == 0 {
		return nil, errors.New("The selected directory has no supported files.")
	}
	return out, nil
}

func example(runtime string) files {
	switch runtime {
	case "Static":
		return files{"index.html": []byte("<h1>Static preview</h1>")}
	case "PHP":
		return files{"index.php": []byte(`<?php echo "<h1>PHP preview</h1><p>PHP ".PHP_VERSION."</p>";`)}
	case "Dockerfile":
		return files{"Dockerfile": []byte("FROM node:22-alpine\nWORKDIR /app\nCOPY . .\nEXPOSE 8080\nCMD [\"node\",\"app.js\"]"), "app.js": []byte(`require('node:http').createServer((req,res)=>res.end('<h1>Dockerfile preview</h1>')).listen(8080)`)}
	default:
		return files{"server.js": []byte(`require('node:http').createServer((req,res)=>res.end('<h1>Node.js preview</h1><p>'+process.version+'</p>')).listen(Number(process.env.PORT))`)}
	}
}
