package workspacefiles

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/web"
)

const MaxUpload = 8 << 20
const quota = 64 << 20
const ServerQuota = 4 << 30

var errConflict = errors.New("Another tab changed this storage. Reload and try again.")
var errInvalid = errors.New("Invalid files or folders. Check for duplicate names and reload your storage.")
var errQuota = errors.New("Private storage allows 64 MiB, 20 buckets and 500 files or folders per workspace.")
var errFull = errors.New("The storage server is full. Remove files or contact support.")
var bucketName = regexp.MustCompile("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$")
var invalidName = regexp.MustCompile(`[[:cntrl:]\\/:*?"<>|]`)

type catalog struct {
	Owner    int64    `json:"owner"`
	Revision int64    `json:"revision"`
	Buckets  []bucket `json:"buckets"`
}

type bucket struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Created int64   `json:"created"`
	Items   []entry `json:"items"`
}

type entry struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Parent  string `json:"parent"`
	Updated int64  `json:"updated"`
	Type    string `json:"type"`
	Size    int64  `json:"size"`
	Object  string `json:"object,omitempty"`
}

func readCatalog(ctx context.Context, owner int64) (catalog, error) {
	data, err := db.Table("workspace_storage").Select("revision", "buckets").WhereEq("user_id", owner).Get[struct {
		Revision int64
		Buckets  string
	}](ctx)
	result := catalog{Owner: owner, Buckets: []bucket{}}
	if err != nil || len(data) == 0 {
		return result, err
	}
	result.Revision = data[0].Revision
	err = json.Unmarshal([]byte(data[0].Buckets), &result.Buckets)
	return result, err
}

func validID(value string) bool { return len(value) == 36 && uuid.Validate(value) == nil }

func validName(name string) bool {
	return strings.TrimSpace(name) != "" && utf8.RuneCountInString(name) <= 255 && !invalidName.MatchString(name) && !strings.HasSuffix(name, ".")
}

func (c catalog) validateTree() error {
	if c.Buckets == nil {
		return errInvalid
	}
	if len(c.Buckets) > 20 {
		return errQuota
	}
	ids := map[string]bool{}
	names := map[string]bool{}
	count := 0
	for _, b := range c.Buckets {
		if !validID(b.ID) || ids[b.ID] || names[b.Name] || !bucketName.MatchString(b.Name) || b.Items == nil {
			return errInvalid
		}
		ids[b.ID], names[b.Name] = true, true
		count += len(b.Items)
		if count > 500 {
			return errQuota
		}
		paths := map[string]bool{}
		folders := map[string]string{}
		for _, item := range b.Items {
			path := item.Parent + "/" + item.Name
			if !validID(item.ID) || ids[item.ID] || paths[path] || !validName(item.Name) {
				return errInvalid
			}
			ids[item.ID], paths[path] = true, true
			if item.Object == "" {
				if item.Type != "folder" || item.Size != 0 {
					return errInvalid
				}
				folders[item.ID] = item.Parent
			}
		}
		for _, item := range b.Items {
			parent := item.Parent
			for depth := 0; parent != ""; depth++ {
				next, ok := folders[parent]
				if !ok || depth >= 32 {
					return errInvalid
				}
				parent = next
			}
		}
	}
	return nil
}

func insertFile(ctx context.Context, owner int64, item *entry, file *web.Upload) error {
	if file == nil || file.Size > MaxUpload {
		return errInvalid
	}
	stream, err := file.Open()
	if err != nil {
		return err
	}
	defer stream.Close()
	data, err := io.ReadAll(io.LimitReader(stream, MaxUpload+1))
	if err != nil {
		return err
	}
	if int64(len(data)) != file.Size {
		return errInvalid
	}
	item.Type = http.DetectContentType(data)
	item.Size = file.Size
	item.Object = uuid.NewString()
	_, err = db.Exec(ctx, "INSERT INTO workspace_files (user_id,object_key,content) VALUES (?,?,?)", owner, item.Object, data)
	return err
}

// Copies share immutable file bytes until the final reference is removed.
func (c *catalog) save(ctx context.Context, uploads []*web.Upload) error {
	if err := c.validateTree(); err != nil {
		return err
	}
	return db.Transaction(ctx, func(ctx context.Context) error {
		// Serialize storage writes across app instances so the VPS-wide quota is atomic.
		if _, err := db.Exec(ctx, "LOCK TABLE workspace_storage IN SHARE ROW EXCLUSIVE MODE"); err != nil {
			return err
		}
		current, err := readCatalog(ctx, c.Owner)
		if err != nil {
			return err
		}
		if current.Revision != c.Revision {
			return errConflict
		}
		size, keep, err := c.resolveFiles(ctx, current, uploads)
		if err != nil {
			return err
		}
		total, err := db.SelectOne[int64](ctx, "SELECT COALESCE(SUM(size_bytes),0)::bigint FROM workspace_storage WHERE user_id <> ?", c.Owner)
		if err != nil {
			return err
		}
		if total+size > ServerQuota {
			return errFull
		}
		if _, err := db.Table("workspace_files").WhereEq("user_id", c.Owner).WhereNotIn("object_key", keep).Delete(ctx); err != nil {
			return err
		}
		data, err := json.Marshal(c.Buckets)
		if err != nil {
			return err
		}
		c.Revision++
		_, err = db.Exec(ctx, `INSERT INTO workspace_storage (user_id,revision,size_bytes,buckets) VALUES (?,?,?,?)
 ON CONFLICT (user_id) DO UPDATE SET revision=EXCLUDED.revision, size_bytes=EXCLUDED.size_bytes,buckets=EXCLUDED.buckets`, c.Owner, c.Revision, size, string(data))
		return err
	})
}

func (c *catalog) resolveFiles(ctx context.Context, current catalog, uploads []*web.Upload) (size int64, keep []string, err error) {
	now := date.Now(ctx).UnixMilli()
	objects := map[string]entry{}
	previous := map[string]entry{}
	created := map[string]int64{}
	for _, b := range current.Buckets {
		created[b.ID] = b.Created
		for _, item := range b.Items {
			previous[item.ID] = item
			if item.Object != "" {
				objects[item.Object] = item
			}
		}
	}

	for i := range c.Buckets {
		b := &c.Buckets[i]
		b.Created = created[b.ID]
		if b.Created == 0 {
			b.Created = now
		}
		for j := range b.Items {
			item := &b.Items[j]
			switch item.Object {
			case "":
			case "upload":
				if len(uploads) == 0 {
					return 0, nil, errInvalid
				}
				if err := insertFile(ctx, c.Owner, item, uploads[0]); err != nil {
					return 0, nil, err
				}
				uploads = uploads[1:]
			default:
				source, ok := objects[item.Object]
				if !ok {
					return 0, nil, errInvalid
				}
				item.Type, item.Size = source.Type, source.Size
			}
			old := previous[item.ID]
			item.Updated = old.Updated
			if old != *item {
				item.Updated = now
			}
			if item.Object != "" {
				keep = append(keep, item.Object)
				size += item.Size
				if size > quota {
					return 0, nil, errQuota
				}
			}
		}
	}
	if len(uploads) != 0 {
		return 0, nil, errInvalid
	}

	return size, keep, nil
}
