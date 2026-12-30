package projects

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"path"
	"regexp"
	"strings"
	"time"

	"go.laravel.com/web"

	"app/hosting"
)

var gitRepository = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,99}$`)
var gitPath = regexp.MustCompile(`^[a-zA-Z0-9_][a-zA-Z0-9_.-]*(/[a-zA-Z0-9_][a-zA-Z0-9_.-]*)*$`)
var downloads = make(chan struct{}, 2)
var gitHTTP = &http.Client{Timeout: 18 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func sourceArchive(ctx context.Context, upload *web.Upload, repo, branch, folder string, backend bool) (*bytes.Reader, error) {
	if upload != nil {
		if repo != "" {
			return nil, errors.New("Choose either a ZIP or a public repository.")
		}
		f, err := upload.Open()
		if err != nil {
			return nil, errors.New("Could not open the uploaded file.")
		}
		defer f.Close()
		data, err := io.ReadAll(io.LimitReader(f, hosting.MaxUploadBytes+1))
		if err != nil || int64(len(data)) != upload.Size {
			return nil, errors.New("Could not read the uploaded file.")
		}
		return bytes.NewReader(data), nil
	}
	repo = strings.TrimSuffix(strings.TrimPrefix(repo, "https://github.com/"), ".git")
	if !gitRepository.MatchString(repo) || !gitPath.MatchString(branch) || len(branch) > 120 || strings.Contains(branch, "..") || len(folder) > 180 || folder != "" && !gitPath.MatchString(folder) {
		return nil, errors.New("Choose a ZIP or enter a public owner/repository, branch and optional relative folder.")
	}
	select {
	case downloads <- struct{}{}:
		defer func() { <-downloads }()
	default:
		return nil, errors.New("GitHub imports are busy. Try again shortly.")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://codeload.github.com/"+repo+"/zip/refs/heads/"+branch, nil)
	if err != nil {
		return nil, errors.New("Check the repository and branch.")
	}
	req.Header.Set("Accept-Encoding", "identity")
	response, err := gitHTTP.Do(req)
	if err != nil {
		return nil, errors.New("Could not reach GitHub. Retry or upload a ZIP.")
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, errors.New("GitHub could not provide the branch. Check the public repository and branch name.")
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, hosting.MaxUploadBytes+1))
	if err != nil || len(data) > hosting.MaxUploadBytes {
		return nil, errors.New("Use a repository ZIP up to 8 MiB or upload just your build folder.")
	}
	return selectFolder(data, folder, backend)
}

// Strip GitHub's generated outer directory and keep only files the target can serve.
func selectFolder(data []byte, folder string, backend bool) (*bytes.Reader, error) {
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(archive.File) == 0 || len(archive.File) > 4096 {
		return nil, errors.New("Use a valid repository archive with at most 4,096 entries.")
	}
	prefix, _, ok := strings.Cut(archive.File[0].Name, "/")
	if !ok || prefix == "" {
		return nil, errors.New("Expected a GitHub branch archive.")
	}
	prefix += "/"
	if folder != "" {
		prefix += folder + "/"
	}
	var buf bytes.Buffer
	out := zip.NewWriter(&buf)
	count := 0
	for _, file := range archive.File {
		name, match := strings.CutPrefix(file.Name, prefix)
		if !match || file.FileInfo().IsDir() {
			continue
		}
		if backend && name != "server.cjs" || !backend && !hosting.SiteAsset(name) {
			continue
		}
		if !file.Mode().IsRegular() || path.Clean(name) != name || count >= 512 {
			return nil, errors.New("Choose a build folder with at most 512 regular files.")
		}
		// No extraction to disk. The normal deployment checks validate contents and sizes.
		clone := *file
		clone.Name = name
		if err = out.Copy(&clone); err != nil {
			return nil, errors.New("Unable to read the repository archive.")
		}
		count++
		if buf.Len() > hosting.MaxUploadBytes {
			return nil, errors.New("Choose a smaller build folder.")
		}
	}
	if err = out.Close(); err != nil || count == 0 {
		return nil, errors.New("No deployable files found. Check the folder and required entry file.")
	}
	return bytes.NewReader(buf.Bytes()), nil
}
