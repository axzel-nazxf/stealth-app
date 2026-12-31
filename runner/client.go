package runner

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const MaxArchive = 256 << 10

const maxLogBytes = 12 << 10

// A status contains two logs. JSON can expand one byte into a six-byte escape.
const maxStatusBytes = 2*6*maxLogBytes + (4 << 10)

var applicationKey = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)

type Status struct {
	Revision int64  `json:"revision"`
	Current  int64  `json:"current"`
	Previous int64  `json:"previous"`
	Running  bool   `json:"running"`
	Failure  string `json:"failure"`
	BuildLog string `json:"buildLog"`
	Logs     string `json:"logs"`
}

type Client struct {
	url   string
	token string
	http  *http.Client
}

var ErrUnavailable = errors.New("The application runner is unavailable. Try again shortly.")

var managementHTTP = &http.Client{
	Timeout:       43 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	Transport: &http.Transport{
		DialContext:         (&net.Dialer{Timeout: 2 * time.Second}).DialContext,
		TLSHandshakeTimeout: 3 * time.Second, IdleConnTimeout: 30 * time.Second,
	},
}

func Connect(endpoint, token, dashboard, caFile string) (Client, error) {
	u, err := url.Parse(endpoint)
	if err != nil || u.Hostname() == "" || u.User != nil || (u.Path != "" && u.Path != "/") ||
		u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || len(token) < 32 {
		return Client{}, ErrUnavailable
	}
	d, err := url.Parse(dashboard)
	if err != nil || (u.Scheme != "https" && (u.Scheme != "http" || !loopback(u.Hostname()) || !loopback(d.Hostname()))) {
		return Client{}, ErrUnavailable
	}
	client := managementHTTP
	if caFile != "" {
		certificate, err := os.ReadFile(caFile)
		if err != nil {
			return Client{}, ErrUnavailable
		}
		roots, err := x509.SystemCertPool()
		if err != nil || roots == nil {
			roots = x509.NewCertPool()
		}
		if !roots.AppendCertsFromPEM(certificate) {
			return Client{}, ErrUnavailable
		}
		client = &http.Client{
			Timeout:       managementHTTP.Timeout,
			CheckRedirect: managementHTTP.CheckRedirect,
			Transport: &http.Transport{
				DialContext:         (&net.Dialer{Timeout: 2 * time.Second}).DialContext,
				TLSHandshakeTimeout: 3 * time.Second,
				IdleConnTimeout:     30 * time.Second,
				TLSClientConfig:     &tls.Config{MinVersion: tls.VersionTLS12, RootCAs: roots},
			},
		}
	}
	return Client{url: strings.TrimSuffix(endpoint, "/"), token: token, http: client}, nil
}

func loopback(host string) bool {
	address := net.ParseIP(host)
	return address != nil && address.IsLoopback()
}

type Rejected struct {
	Status  int
	Message string
}

func (e *Rejected) Error() string { return e.Message }

func (c Client) call(ctx context.Context, method, key, suffix string, revision int64, body io.Reader) (*http.Response, error) {
	if !applicationKey.MatchString(key) {
		return nil, ErrUnavailable
	}
	return c.request(ctx, method, "/applications/"+key+suffix, revision, body)
}

func (c Client) request(ctx context.Context, method, path string, revision int64, body io.Reader) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, method, c.url+path, body)
	if err != nil {
		return nil, ErrUnavailable
	}
	request.Header.Set("Authorization", "Bearer "+c.token)
	request.Header.Set("If-Match", strconv.FormatInt(revision, 10))
	client := c.http
	if client == nil {
		client = managementHTTP
	}
	res, err := client.Do(request)
	if err != nil {
		return nil, ErrUnavailable
	}
	if res.StatusCode >= 200 && res.StatusCode < 300 {
		return res, nil
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case 400, 409, 422, 503:
		if !strings.HasPrefix(res.Header.Get("Content-Type"), "text/plain") {
			return nil, ErrUnavailable
		}
		text, err := io.ReadAll(io.LimitReader(res.Body, 512))
		if err == nil && len(text) > 0 {
			return nil, &Rejected{Status: res.StatusCode, Message: strings.TrimSpace(string(text))}
		}
	}
	return nil, ErrUnavailable
}

func (c Client) Show(ctx context.Context, key string) (Status, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var status Status
	res, err := c.call(ctx, http.MethodGet, key, "", 0, nil)
	if err != nil {
		return status, err
	}
	defer res.Body.Close()
	if err := json.NewDecoder(io.LimitReader(res.Body, maxStatusBytes)).Decode(&status); err != nil {
		return status, ErrUnavailable
	}
	return status, nil
}

func (c Client) Deploy(ctx context.Context, key string, revision int64, archive io.Reader) error {
	return c.change(ctx, http.MethodPut, key, "", revision, archive)
}

func (c Client) Rollback(ctx context.Context, key string, revision int64) error {
	return c.change(ctx, http.MethodPost, key, "/rollback", revision, nil)
}

func (c Client) Delete(ctx context.Context, key string) error {
	return c.change(ctx, http.MethodDelete, key, "", 0, nil)
}

func (c Client) change(ctx context.Context, method, key, suffix string, revision int64, body io.Reader) error {
	res, err := c.call(ctx, method, key, suffix, revision, body)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusNoContent {
		return ErrUnavailable
	}
	return nil
}

// Overview excludes source, logs, failure text and internal container details.
type Overview struct {
	Capacity     int                 `json:"capacity"`
	Operation    string              `json:"operation"`
	CheckedAt    time.Time           `json:"checkedAt"`
	Applications map[string]Workload `json:"applications"`
}

type Workload struct {
	Current  int64 `json:"current"`
	Running  bool  `json:"running"`
	Failed   bool  `json:"failed"`
	Requests int   `json:"requests"`
	Active   int   `json:"active"`
}

func (c Client) Overview(ctx context.Context) (Overview, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	res, err := c.request(ctx, http.MethodGet, "/overview", 0, nil)
	if err != nil {
		return Overview{}, err
	}
	defer res.Body.Close()
	var result Overview
	if err := json.NewDecoder(io.LimitReader(res.Body, 16<<10)).Decode(&result); err != nil || result.Capacity < 1 || result.Applications == nil || result.CheckedAt.IsZero() {
		return Overview{}, ErrUnavailable
	}
	return result, nil
}
