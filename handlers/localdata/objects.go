package localdata

import (
	"app/models"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/web"
)

var uuid = regexp.MustCompile("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")
var bucketName = regexp.MustCompile("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$")
var invalidName = regexp.MustCompile(`[\x00-\x1f\\/:*?"<>|]`)
var disk sync.Mutex

func customer(r *web.Request, fn func(string) *web.Response) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	workspace := r.PathValue("workspace")
	if workspace != "personal" && !uuid.MatchString(workspace) {
		return web.Abort(404)
	}
	key := fmt.Sprintf("%d-%s", models.CurrentUser(r).ID, workspace)
	return fn(key).WithHeader("Cache-Control", "no-store")
}

type entry struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Parent  string `json:"parent"`
	Updated int64  `json:"updated"`
	Size    int64  `json:"size"`
	Type    string `json:"type"`
	Blob    string `json:"blob,omitempty"`
}
type bucket struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Public  bool    `json:"public"`
	Created int64   `json:"created"`
	Items   []entry `json:"items"`
}
type link struct {
	ID      string `json:"id"`
	Bucket  string `json:"bucket"`
	File    string `json:"file"`
	Expires int64  `json:"expires"`
}
type catalog struct {
	Revision int64    `json:"revision"`
	Buckets  []bucket `json:"buckets"`
	Links    []link   `json:"links"`
}
type change struct {
	Catalog catalog           `json:"catalog"`
	Uploads map[string][]byte `json:"uploads"`
}

func (c catalog) blobs() map[string]int64 {
	result := map[string]int64{}
	for _, b := range c.Buckets {
		for _, e := range b.Items {
			if e.Blob != "" {
				result[e.Blob] = e.Size
			}
		}
	}
	return result
}
func (c *catalog) valid(old catalog, uploads map[string][]byte) bool {
	if len(c.Buckets) > 32 || len(c.Links) > 500 || c.Buckets == nil {
		return false
	}
	known := old.blobs()
	names := map[string]bool{}
	ids := map[string]bool{}
	files := map[string]string{}
	var size int64
	for _, b := range c.Buckets {
		if !uuid.MatchString(b.ID) || ids[b.ID] || !bucketName.MatchString(b.Name) || names[b.Name] || b.Items == nil {
			return false
		}
		names[b.Name] = true
		ids[b.ID] = true
		paths := map[string]bool{}
		folders := map[string]string{}
		for _, e := range b.Items {
			path := e.Parent + "/" + e.Name
			if len(ids) >= 2500 || ids[e.ID] || !uuid.MatchString(e.ID) || paths[path] || strings.TrimSpace(e.Name) == "" || len(e.Name) > 1020 || strings.HasSuffix(e.Name, ".") || invalidName.MatchString(e.Name) || len(e.Type) > 255 {
				return false
			}
			ids[e.ID] = true
			paths[path] = true
			if e.Blob == "" {
				if e.Size != 0 || e.Type != "folder" {
					return false
				}
				folders[e.ID] = e.Parent
				continue
			}
			if !uuid.MatchString(e.Blob) || e.Size < 0 || e.Size > 32<<20 {
				return false
			}
			size += e.Size
			if size > 64<<20 {
				return false
			}
			if n, exists := known[e.Blob]; exists {
				if n != e.Size {
					return false
				}
			} else {
				data, ok := uploads[e.Blob]
				if !ok || int64(len(data)) != e.Size {
					return false
				}
				known[e.Blob] = e.Size
			}
			files[e.ID] = b.ID
		}
		for _, e := range b.Items {
			parent := e.Parent
			for depth := 0; parent != ""; depth++ {
				next, ok := folders[parent]
				if !ok || depth >= 64 {
					return false
				}
				parent = next
			}
		}
	}
	before := old.blobs()
	for id := range uploads {
		if _, ok := before[id]; ok {
			return false
		}
		if _, ok := known[id]; !ok {
			return false
		}
	}
	links := []link{}
	for _, l := range c.Links {
		if uuid.MatchString(l.ID) && l.Bucket != "" && files[l.File] == l.Bucket && l.Expires > time.Now().UnixMilli() {
			links = append(links, l)
		}
	}
	c.Links = links
	return true
}

type Objects struct{}

func storage(r *web.Request, fn func(string, catalog) *web.Response) *web.Response {
	return customer(r, func(key string) *web.Response {
		root := os.Getenv("STEALTH_OBJECT_ROOT")
		if !filepath.IsAbs(root) {
			return web.Abort(503)
		}
		disk.Lock()
		defer disk.Unlock()
		dir := filepath.Join(root, key)
		c, err := loadCatalog(dir)
		if err != nil {
			return web.Abort(500)
		}
		return fn(dir, c)
	})
}
func loadCatalog(dir string) (catalog, error) {
	data, err := os.ReadFile(filepath.Join(dir, "catalog.json"))
	c := catalog{Buckets: []bucket{}, Links: []link{}}
	if err == nil {
		err = json.Unmarshal(data, &c)
	} else if !errors.Is(err, os.ErrNotExist) {
		return c, err
	} else {
		err = nil
	}
	return c, err
}
func (Objects) Index(r *web.Request) *web.Response {
	return storage(r, func(_ string, c catalog) *web.Response { return web.JSON(c) })
}
func (Objects) Show(r *web.Request) *web.Response {
	return storage(r, func(dir string, c catalog) *web.Response {
		id := r.PathValue("blob")
		if _, ok := c.blobs()[id]; !ok || !uuid.MatchString(id) {
			return web.Abort(404)
		}
		data, err := os.ReadFile(filepath.Join(dir, id))
		if err != nil {
			return web.Abort(404)
		}
		return web.Stream(func(w io.Writer) error { _, err := w.Write(data); return err }).WithHeader("Content-Type", "application/octet-stream").WithHeader("Content-Disposition", "attachment").WithHeader("X-Content-Type-Options", "nosniff")
	})
}

func (Objects) Store(r *web.Request) *web.Response {
	return storage(r, func(dir string, old catalog) *web.Response {
		var body change
		if json.NewDecoder(io.LimitReader(r.Body, 13<<20)).Decode(&body) != nil {
			return web.Abort(422)
		}
		c, status := saveCatalog(dir, old, body)
		if status != 200 {
			return web.Abort(status)
		}
		return web.JSON(c)
	})
}
func saveCatalog(dir string, old catalog, body change) (catalog, int) {
	c := body.Catalog
	if c.Revision != old.Revision {
		return old, 409
	}
	if !c.valid(old, body.Uploads) {
		return old, 422
	}
	c.Revision++
	data, err := json.Marshal(c)
	if err != nil || len(data) > 2<<20 {
		return old, 413
	}
	if os.MkdirAll(dir, 0700) != nil {
		return old, 500
	}
	var created []string
	defer func() {
		for _, file := range created {
			_ = os.Remove(file)
		}
	}()
	for id, bytes := range body.Uploads {
		file := filepath.Join(dir, id)
		created = append(created, file)
		if os.WriteFile(file, bytes, 0600) != nil {
			return old, 500
		}
	}
	tmp := filepath.Join(dir, "catalog.tmp")
	if os.WriteFile(tmp, data, 0600) != nil || os.Rename(tmp, filepath.Join(dir, "catalog.json")) != nil {
		return old, 500
	}
	created = nil
	live := c.blobs()
	for id := range old.blobs() {
		if _, ok := live[id]; !ok && uuid.MatchString(id) {
			_ = os.Remove(filepath.Join(dir, id))
		}
	}
	return c, 200
}
