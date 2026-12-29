package localdata

import (
	"crypto/subtle"
	"net/http"
	"net/url"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws/signer/v4"
	"go.laravel.com/web"
)

type Presigned struct{}
type signRequest struct {
	Method  string `json:"method"`
	Key     string `json:"key"`
	Seconds int    `json:"seconds"`
}

func validKey(key string) bool {
	if key == "" || len(key) > 1024 {
		return false
	}
	for _, segment := range strings.Split(key, "/") {
		if strings.TrimSpace(segment) == "" || strings.HasSuffix(segment, ".") || invalidName.MatchString(segment) {
			return false
		}
	}
	return true
}
func (Presigned) Store(r *web.Request) *web.Response {
	return storage(r, func(dir string, c catalog) *web.Response {
		f, err := r.Bind[signRequest]()
		if err != nil {
			return web.Fail(err)
		}
		if (f.Method != "GET" && f.Method != "PUT") || !validKey(f.Key) || f.Seconds < 1 || f.Seconds > 900 {
			return web.Abort(422)
		}
		for _, b := range c.Buckets {
			if b.ID != r.PathValue("bucket") {
				continue
			}
			sessionLock.Lock()
			g := sessions[filepath.Join(dir, b.ID)]
			sessionLock.Unlock()
			if g == nil {
				return web.Abort(409)
			}
			now := time.Now().UTC().Truncate(time.Second)
			seconds := min(f.Seconds, int(g.expires.Sub(now)/time.Second))
			if seconds < 1 {
				return web.Abort(409)
			}
			u := url.URL{Scheme: "http", Host: g.host, Path: "/" + b.Name + "/" + f.Key, RawQuery: "X-Amz-Expires=" + strconv.Itoa(seconds)}
			req, err := http.NewRequestWithContext(r, f.Method, u.String(), nil)
			if err != nil {
				return web.Abort(422)
			}
			link, err := g.presign(req, now)
			if err != nil {
				return web.Abort(500)
			}
			return web.JSON(map[string]any{"url": link, "expires": now.Add(time.Duration(seconds) * time.Second)})
		}
		return web.Abort(404)
	})
}
func (g *gateway) presign(req *http.Request, at time.Time) (string, error) {
	signer := v4.NewSigner(func(o *v4.SignerOptions) { o.DisableURIPathEscaping = true })
	uri, _, err := signer.PresignHTTP(req.Context(), g.credentials, req, "UNSIGNED-PAYLOAD", "s3", "us-east-1", at)
	return uri, err
}

func (g *gateway) validLink(r *http.Request) bool {
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || r.Host != g.host || r.Header.Get("Authorization") != "" || q.Get("X-Amz-SignedHeaders") != "host" || (r.Method != "GET" && r.Method != "PUT") {
		return false
	}
	for _, v := range q {
		if len(v) != 1 {
			return false
		}
	}
	now := time.Now()
	at, err := time.Parse("20060102T150405Z", q.Get("X-Amz-Date"))
	if err != nil || at.After(now) || !now.Before(g.expires) {
		return false
	}
	ttl, err := strconv.Atoi(q.Get("X-Amz-Expires"))
	if err != nil || ttl < 1 || ttl > 900 || !now.Before(at.Add(time.Duration(ttl)*time.Second)) {
		return false
	}
	supplied := q.Encode()
	for _, name := range []string{"X-Amz-Algorithm", "X-Amz-Credential", "X-Amz-Date", "X-Amz-SignedHeaders", "X-Amz-Signature"} {
		q.Del(name)
	}
	req := r.Clone(r.Context())
	req.URL.Host = g.host
	req.URL.Scheme = "http"
	req.URL.RawQuery = q.Encode()
	req.Header = make(http.Header)
	req.ContentLength = 0
	signed, err := g.presign(req, at)
	if err != nil {
		return false
	}
	expected, err := url.Parse(signed)
	if err != nil || subtle.ConstantTimeCompare([]byte(supplied), []byte(expected.Query().Encode())) != 1 {
		return false
	}
	q.Del("X-Amz-Expires")
	r.URL.RawQuery = q.Encode()
	return true
}
