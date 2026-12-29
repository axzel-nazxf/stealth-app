package localdata

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/xml"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/aws/signer/v4"
	ids "github.com/google/uuid"
	"go.laravel.com/web"
)

type Sessions struct{}
type gateway struct {
	uploads       map[string]*upload
	dir, id, host string
	expires       time.Time
	credentials   aws.Credentials
	server        *http.Server
}

var sessions = map[string]*gateway{}
var sessionLock sync.Mutex

func (g *gateway) close() {
	sessionLock.Lock()
	defer sessionLock.Unlock()
	key := filepath.Join(g.dir, g.id)
	if sessions[key] == g {
		delete(sessions, key)
	}
	_ = g.server.Close()
}
func (Sessions) Destroy(r *web.Request) *web.Response {
	return storage(r, func(dir string, _ catalog) *web.Response {
		id := r.PathValue("bucket")
		if !uuid.MatchString(id) {
			return web.Abort(404)
		}
		sessionLock.Lock()
		g := sessions[filepath.Join(dir, id)]
		sessionLock.Unlock()
		if g != nil {
			g.uploads = nil
			g.close()
		}
		return web.JSON(true)
	})
}
func (Sessions) Store(r *web.Request) *web.Response {
	return storage(r, func(dir string, c catalog) *web.Response {
		id := r.PathValue("bucket")
		if !slices.ContainsFunc(c.Buckets, func(b bucket) bool { return b.ID == id }) {
			return web.Abort(404)
		}
		sessionLock.Lock()
		defer sessionLock.Unlock()
		key := filepath.Join(dir, id)
		if old := sessions[key]; old != nil {
			old.uploads = nil
			_ = old.server.Close()
			delete(sessions, key)
		}
		if len(sessions) >= 8 {
			return web.Abort(429)
		}
		ln, err := net.Listen("tcp4", "127.0.0.1:0")
		if err != nil {
			return web.Abort(503)
		}
		cred := aws.Credentials{AccessKeyID: rand.Text(), SecretAccessKey: rand.Text() + rand.Text()}
		g := &gateway{dir: dir, id: id, host: ln.Addr().String(), expires: time.Now().Add(15 * time.Minute), credentials: cred}
		g.server = &http.Server{Handler: g, ReadTimeout: 20 * time.Second, WriteTimeout: 25 * time.Second, IdleTimeout: 10 * time.Second, MaxHeaderBytes: 32768}
		sessions[key] = g
		go g.server.Serve(ln)
		time.AfterFunc(15*time.Minute, g.close)
		return web.JSON(map[string]any{"endpoint": "http://" + g.host, "access": cred.AccessKeyID, "secret": cred.SecretAccessKey, "expires": g.expires})
	})
}

func (g *gateway) authorized(r *http.Request, body []byte) bool {
	if r.URL.Query().Has("X-Amz-Signature") {
		return g.validLink(r)
	}
	now := time.Now()
	at, err := time.Parse("20060102T150405Z", r.Header.Get("X-Amz-Date"))
	if err != nil || now.After(g.expires) || now.Sub(at).Abs() > 5*time.Minute || r.Host != g.host {
		return false
	}
	hash := fmt.Sprintf("%x", sha256.Sum256(body))
	if len(body) == 0 && (r.Method == "GET" || r.Method == "HEAD") && r.Header.Get("X-Amz-Content-Sha256") == "UNSIGNED-PAYLOAD" {
		hash = "UNSIGNED-PAYLOAD"
	}
	if r.Header.Get("X-Amz-Content-Sha256") != hash {
		return false
	}
	auth := r.Header.Get("Authorization")
	_, tail, ok := strings.Cut(auth, "SignedHeaders=")
	if !ok {
		return false
	}
	signed, _, _ := strings.Cut(tail, ",")
	headers := strings.Split(signed, ";")
	if !slices.Contains(headers, "x-amz-date") || !slices.Contains(headers, "host") {
		return false
	}
	req := r.Clone(r.Context())
	req.Header = make(http.Header)
	req.ContentLength = 0
	for _, h := range headers {
		if h == "content-length" {
			req.ContentLength = r.ContentLength
			continue
		}
		if h != "host" {
			req.Header[http.CanonicalHeaderKey(h)] = r.Header.Values(h)
		}
	}
	signer := v4.NewSigner(func(o *v4.SignerOptions) { o.DisableURIPathEscaping = true })
	if signer.SignHTTP(r.Context(), g.credentials, req, hash, "s3", "us-east-1", at) != nil {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(auth), []byte(req.Header.Get("Authorization"))) == 1
}
func s3Error(w http.ResponseWriter, status int, code string) {
	w.Header().Set("Content-Type", "application/xml")
	w.WriteHeader(status)
	fmt.Fprintf(w, "<Error><Code>%s</Code><Message>%s</Message></Error>", code, http.StatusText(status))
}

var transfers = make(chan struct{}, 4)

func (g *gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	select {
	case transfers <- struct{}{}:
		defer func() { <-transfers }()
	default:
		s3Error(w, 503, "SlowDown")
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 8<<20))
	if err != nil {
		s3Error(w, 413, "EntityTooLarge")
		return
	}
	if !g.authorized(r, data) {
		s3Error(w, 403, "AccessDenied")
		return
	}
	disk.Lock()
	defer disk.Unlock()
	if g.server != nil {
		sessionLock.Lock()
		active := sessions[filepath.Join(g.dir, g.id)] == g
		sessionLock.Unlock()
		if !active || time.Now().After(g.expires) {
			s3Error(w, 403, "AccessDenied")
			return
		}
	}
	c, err := loadCatalog(g.dir)
	if err != nil {
		s3Error(w, 500, "InternalError")
		return
	}
	name, key, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, "/"), "/")
	q := r.URL.Query()
	multi := q.Has("uploads") || q.Has("uploadId") || q.Has("partNumber")
	for field := range q {
		if field == "x-id" {
			continue
		}
		if key != "" && slices.Contains([]string{"uploads", "uploadId", "partNumber"}, field) {
			continue
		}
		if key != "" || !slices.Contains([]string{"list-type", "delimiter", "prefix", "max-keys", "continuation-token", "start-after", "encoding-type"}, field) {
			s3Error(w, 501, "NotImplemented")
			return
		}
	}
	for i, b := range c.Buckets {
		if b.ID != g.id || b.Name != name {
			continue
		}
		if key == "" {
			if r.Method == "HEAD" {
				return
			}
			if r.Method == "GET" {
				listObjects(w, r, b)
				return
			}
			s3Error(w, 405, "MethodNotAllowed")
			return
		}
		if !validKey(key) || r.Header.Get("X-Amz-Copy-Source") != "" || (r.Method == "PUT" && (r.Header.Get("If-Match") != "" || r.Header.Get("If-None-Match") != "")) {
			s3Error(w, 501, "NotImplemented")
			return
		}
		var completed *upload
		if multi {
			completed, data = g.multipart(w, r, name, key, data)
			if completed == nil {
				return
			}
			r.Method = "PUT"
		}
		next := c
		next.Buckets = slices.Clone(c.Buckets)
		next.Buckets[i].Items = slices.Clone(b.Items)
		target := &next.Buckets[i]
		parent := ""
		segments := strings.Split(key, "/")
		now := time.Now().UnixMilli()
		for index, part := range segments {
			if part == "" || part == "." || part == ".." || invalidName.MatchString(part) {
				s3Error(w, 400, "InvalidArgument")
				return
			}
			pos := slices.IndexFunc(target.Items, func(e entry) bool { return e.Parent == parent && e.Name == part })
			if index < len(segments)-1 {
				if pos < 0 && r.Method == "PUT" {
					folder := entry{ID: ids.NewString(), Name: part, Parent: parent, Updated: now, Type: "folder"}
					target.Items = append(target.Items, folder)
					parent = folder.ID
				} else if pos >= 0 && target.Items[pos].Blob == "" {
					parent = target.Items[pos].ID
				} else {
					if r.Method == "DELETE" {
						w.WriteHeader(204)
						return
					}
					s3Error(w, 404, "NoSuchKey")
					return
				}
				continue
			}
			if pos >= 0 && target.Items[pos].Blob == "" {
				s3Error(w, 409, "InvalidObjectState")
				return
			}
			change := change{Catalog: next}
			switch r.Method {
			case "GET", "HEAD":
				if pos < 0 {
					s3Error(w, 404, "NoSuchKey")
					return
				}
				e := target.Items[pos]
				if !uuid.MatchString(e.Blob) {
					s3Error(w, 500, "InternalError")
					return
				}
				file, err := os.ReadFile(filepath.Join(g.dir, e.Blob))
				if err != nil {
					s3Error(w, 404, "NoSuchKey")
					return
				}
				w.Header().Set("Content-Type", e.Type)
				w.Header().Set("Content-Disposition", "attachment")
				w.Header().Set("ETag", strconv.Quote(e.Blob))
				http.ServeContent(w, r, e.Name, time.UnixMilli(e.Updated), bytes.NewReader(file))
				return
			case "PUT":
				e := entry{ID: ids.NewString(), Blob: ids.NewString(), Name: part, Parent: parent, Type: "application/octet-stream", Updated: now, Size: int64(len(data))}
				e.Type = signedType(r)
				if completed != nil {
					e.Type = completed.Type
				}
				if pos < 0 {
					target.Items = append(target.Items, e)
				} else {
					e.ID = target.Items[pos].ID
					target.Items[pos] = e
				}
				change.Uploads = map[string][]byte{e.Blob: data}
				w.Header().Set("ETag", strconv.Quote(e.Blob))
			case "DELETE":
				if pos < 0 {
					w.WriteHeader(204)
					return
				}
				target.Items = slices.Delete(target.Items, pos, pos+1)
			default:
				s3Error(w, 405, "MethodNotAllowed")
				return
			}
			if _, status := saveCatalog(g.dir, c, change); status != 200 {
				s3Error(w, status, "InvalidRequest")
				return
			}
			if completed != nil {
				delete(g.uploads, completed.ID)
				xmlResult(w, struct {
					XMLName           xml.Name `xml:"CompleteMultipartUploadResult"`
					Bucket, Key, ETag string
				}{Bucket: name, Key: key, ETag: w.Header().Get("ETag")})
			}
			if r.Method == "DELETE" {
				w.WriteHeader(204)
			}
			return
		}
	}
	s3Error(w, 404, "NoSuchBucket")
}

type objectInfo struct {
	Key          string
	LastModified string
	ETag         string
	Size         int64
	StorageClass string
}
type listing struct {
	XMLName               xml.Name `xml:"http://s3.amazonaws.com/doc/2006-03-01/ ListBucketResult"`
	Name                  string
	Prefix                string
	KeyCount              int
	MaxKeys               int
	IsTruncated           bool
	NextContinuationToken string `xml:",omitempty"`
	Contents              []objectInfo
	Delimiter             string `xml:",omitempty"`
	EncodingType          string `xml:",omitempty"`
	CommonPrefixes        []commonPrefix
}
type commonPrefix struct{ Prefix string }

func listObjects(w http.ResponseWriter, r *http.Request, b bucket) {
	query := r.URL.Query()
	result := listing{Name: b.Name, Prefix: query.Get("prefix"), MaxKeys: 1000}
	result.Delimiter = query.Get("delimiter")
	result.EncodingType = query.Get("encoding-type")
	if result.Delimiter != "" && result.Delimiter != "/" || result.EncodingType != "" && result.EncodingType != "url" {
		s3Error(w, 501, "NotImplemented")
		return
	}
	if limit, err := strconv.Atoi(query.Get("max-keys")); err == nil && limit >= 0 && limit < 1000 {
		result.MaxKeys = limit
	}
	folders := map[string]entry{}
	for _, e := range b.Items {
		if e.Blob == "" {
			folders[e.ID] = e
		}
	}
	keys := map[string]objectInfo{}
	for _, e := range b.Items {
		if e.Blob == "" {
			continue
		}
		key := e.Name
		for p := e.Parent; p != ""; p = folders[p].Parent {
			key = folders[p].Name + "/" + key
		}
		relative, ok := strings.CutPrefix(key, result.Prefix)
		if !ok {
			continue
		}
		if first, _, nested := strings.Cut(relative, "/"); nested && result.Delimiter == "/" {
			keys[result.Prefix+first+"/"] = objectInfo{}
		} else {
			keys[key] = objectInfo{key, time.UnixMilli(e.Updated).UTC().Format(time.RFC3339Nano), strconv.Quote(e.Blob), e.Size, "STANDARD"}
		}
	}
	ordered := []string{}
	for key := range keys {
		if key > query.Get("continuation-token") && key > query.Get("start-after") {
			ordered = append(ordered, key)
		}
	}
	slices.Sort(ordered)
	if len(ordered) > result.MaxKeys {
		ordered = ordered[:result.MaxKeys]
		if result.MaxKeys > 0 {
			result.IsTruncated = true
			result.NextContinuationToken = ordered[len(ordered)-1]
		}
	}
	encode := func(value string) string {
		if result.EncodingType == "url" {
			return strings.ReplaceAll(url.QueryEscape(value), "+", "%20")
		}
		return value
	}
	result.Prefix = encode(result.Prefix)
	for _, key := range ordered {
		obj := keys[key]
		if obj.Key == "" {
			result.CommonPrefixes = append(result.CommonPrefixes, commonPrefix{encode(key)})
		} else {
			obj.Key = encode(key)
			result.Contents = append(result.Contents, obj)
		}
	}
	result.KeyCount = len(ordered)
	w.Header().Set("Content-Type", "application/xml")
	_ = xml.NewEncoder(w).Encode(result)
}
