package deployments

import (
	"app/handlers/staticsites"
	"app/models"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

var repository = regexp.MustCompile("^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/[a-zA-Z0-9_.-]{1,100}$")
var pathPart = regexp.MustCompile("^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$")
var sha = regexp.MustCompile("^[a-f0-9]{40}$")

func validPath(s string) bool {
	for _, part := range strings.Split(s, "/") {
		if !pathPart.MatchString(part) || strings.Contains(part, "..") {
			return false
		}
	}
	return true
}

var github = &http.Client{Timeout: 12 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func download(ctx context.Context, uri string, limit int64) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", uri, nil)
	if err != nil {
		return nil, errors.New("Invalid source path.")
	}
	req.Header.Set("User-Agent", "Stealth-local-preview")
	res, err := github.Do(req)
	if err != nil {
		return nil, errors.New("Could not reach GitHub.")
	}
	defer res.Body.Close()
	if res.StatusCode == 403 || res.StatusCode == 429 {
		return nil, errors.New("GitHub denied the request or reached its rate limit.")
	}
	if res.StatusCode != 200 {
		return nil, errors.New("Check the public repository, branch and index.html path.")
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil || int64(len(b)) > limit {
		return nil, errors.New("Source exceeds the local size limit or could not be read.")
	}
	return b, nil
}
func latest(ctx context.Context, d models.LocalDeployment) (string, error) {
	path := "repos/" + d.Repository + "/commits/" + url.PathEscape(d.Branch)
	var b []byte
	var err error
	if d.Source == "Private" {
		b, err = privateAPI(ctx, d, path, 2<<20)
	} else {
		b, err = download(ctx, "https://api.github.com/"+path, 2<<20)
	}
	if err != nil {
		return "", err
	}
	var info struct {
		SHA string `json:"sha"`
	}
	if json.Unmarshal(b, &info) != nil || !sha.MatchString(info.SHA) {
		return "", errors.New("Invalid commit response.")
	}
	return info.SHA, nil
}
func source(ctx context.Context, d models.LocalDeployment, commit string) (string, error) {
	if !sha.MatchString(commit) {
		return "", errors.New("Invalid revision.")
	}
	path := "index.html"
	if d.Directory != "" {
		path = d.Directory + "/" + path
	}
	b, err := download(ctx, "https://raw.githubusercontent.com/"+d.Repository+"/"+commit+"/"+path, 524288)
	if err != nil {
		return "", err
	}
	html, ok := staticsites.Document(string(b))
	if !ok {
		return "", errors.New("No supported HTML content in index.html.")
	}
	return html, nil
}
