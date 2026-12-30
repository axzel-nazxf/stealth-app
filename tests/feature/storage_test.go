package feature_test

import (
	"fmt"
	"net/url"
	"strings"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/webtest"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func TestWorkspaceStorageIsPrivateAndRevisionChecked(t *testing.T) {
	c := tests.New(t)
	owner := c.Create(factories.User)
	other := c.Create(factories.User)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	const path = "/dashboard/storage/catalog"
	c.Get(path).AssertRedirect("/login")
	c.ActingAs(&admin).Get(path).AssertForbidden()
	c.ActingAs(&owner).GetJSON(path).AssertOK().AssertHeaderContains("Cache-Control", "no-store").AssertJSONPath("revision", 0).AssertJSONCount("buckets", 0)
	const bucket = `{"owner":%d,"revision":%d,"buckets":[{"id":"11111111-2222-4444-8888-111111111111","name":"photos","items":[%s]}]}`
	const file = `{"id":"22222222-2222-4444-8888-111111111111","object":"%s","name":"readme.txt","size":0}`
	form := func(owner int64, rev int, items string) url.Values {
		return url.Values{"catalog": {fmt.Sprintf(bucket, owner, rev, items)}}
	}
	upload := webtest.File{Field: "files[]", Name: "file", Content: []byte("private content")}
	first := form(owner.ID, 0, fmt.Sprintf(file, "upload"))
	c.ActingAs(&admin).Upload(path, first, upload).AssertForbidden()
	c.ActingAs(&other).Upload(path, first, upload).AssertStatus(409)
	c.ActingAs(&owner).Upload(path, first, upload).AssertOK().AssertJSONPath("revision", 1).AssertJSONPath("buckets.0.items.0.size", 15)
	key, err := db.Table("workspace_files").WhereEq("user_id", owner.ID).Value[string](c.Context(), "object_key")
	if err != nil {
		t.Fatal(err)
	}
	download := "/dashboard/storage/files/" + key
	c.ActingAs(&owner).Get(download).AssertOK().AssertSee("private content").AssertHeader("Content-Type", "application/octet-stream").AssertHeaderContains("Content-Disposition", "attachment").AssertHeaderContains("Cache-Control", "no-store")
	c.ActingAs(&other).Get(download).AssertNotFound()
	c.ActingAs(&admin).Get(download).AssertForbidden()
	c.ActingAs(&admin).Get("/admin/infrastructure").AssertOK().AssertProp("adminMetrics.storageBytes", 15).AssertPropMissing("buckets")
	c.ActingAs(&other).GetJSON(path).AssertJSONCount("buckets", 0)
	item := fmt.Sprintf(file, key)
	c.ActingAs(&other).Post(path, form(other.ID, 0, item)).AssertStatus(422)
	c.ActingAs(&owner).Post(path, form(owner.ID, 0, "")).AssertStatus(409)
	c.ActingAs(&owner).Post(path, form(owner.ID, 1, item+","+item)).AssertStatus(422)
	cycle := `{"id":"22222222-2222-4444-8888-111111111111","name":"folder","type":"folder","parent":"22222222-2222-4444-8888-111111111111"}`
	c.ActingAs(&owner).Post(path, form(owner.ID, 1, cycle)).AssertStatus(422)
	c.ActingAs(&owner).Post(path, form(owner.ID, 1, item)).AssertOK().AssertJSONPath("buckets.0.items.0.size", 15)
	c.ActingAs(&owner).Post(path, form(owner.ID, 2, "")).AssertOK().AssertJSONPath("revision", 3)
	c.ActingAs(&owner).Get(download).AssertNotFound()
	c.AssertDatabaseMissing("workspace_files", db.Values{"user_id": owner.ID})
}

func TestPrivateStorageCopiesCountTowardTheQuota(t *testing.T) {
	c := tests.New(t)
	owner := c.Create(factories.User)
	const path = "/dashboard/storage/catalog"
	form := func(revision int, items []string) url.Values {
		return url.Values{"catalog": {fmt.Sprintf(`{"owner":%d,"revision":%d,"buckets":[{"id":"11111111-2222-4444-8888-111111111111","name":"files","items":[%s]}]}`, owner.ID, revision, strings.Join(items, ","))}}
	}
	entry := func(key string, i int) string {
		return fmt.Sprintf(`{"id":"22222222-2222-4444-8888-%012d","name":"sample-%d","object":"%s","size":0}`, i, i, key)
	}
	upload := webtest.File{Field: "files[]", Name: "file", Content: make([]byte, 256<<10)}
	c.ActingAs(&owner).Upload(path, form(0, []string{entry("upload", 0)}), upload).AssertOK()
	key, err := db.Table("workspace_files").WhereEq("user_id", owner.ID).Value[string](c.Context(), "object_key")
	if err != nil {
		t.Fatal(err)
	}
	items := make([]string, 257)
	for i := range items {
		items[i] = entry(key, i)
	}
	c.ActingAs(&owner).Post(path, form(1, items)).AssertStatus(422)
	c.ActingAs(&owner).Post(path, form(1, items[:256])).AssertOK()
	c.AssertDatabaseHas("workspace_storage", db.Values{"user_id": owner.ID, "size_bytes": 64 << 20})
	c.AssertDatabaseCount("workspace_files", 1)
	c.ActingAs(&owner).Post(path, form(2, items[1:2])).AssertOK()
	c.ActingAs(&owner).Get("/dashboard/storage/files/" + key).AssertOK()
}
