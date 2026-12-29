package localdata

import (
	"crypto/sha256"
	"fmt"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/aws/signer/v4"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestBucketSession(t *testing.T) {
	g := gateway{dir: t.TempDir(), host: "127.0.0.1:1234", id: "dc12c418-48ad-4104-b372-5e4e20e80430", expires: time.Now().Add(time.Minute), credentials: aws.Credentials{AccessKeyID: "local", SecretAccessKey: "sample"}}
	if _, status := saveCatalog(g.dir, catalog{}, change{Catalog: catalog{Buckets: []bucket{{ID: g.id, Name: "first", Items: []entry{}}, {ID: "dc12c418-48ad-4104-b372-5e4e20e80431", Name: "second", Items: []entry{}}}}}); status != 200 {
		t.Fatal(status)
	}
	call := func(method, path, body string, sign bool, want int) string {
		t.Helper()
		r := httptest.NewRequest(method, "http://"+g.host+path, strings.NewReader(body))
		if sign {
			hash := fmt.Sprintf("%x", sha256.Sum256([]byte(body)))
			r.Header.Set("X-Amz-Content-Sha256", hash)
			if err := v4.NewSigner(func(o *v4.SignerOptions) { o.DisableURIPathEscaping = true }).SignHTTP(t.Context(), g.credentials, r, hash, "s3", "us-east-1", time.Now()); err != nil {
				t.Fatal(err)
			}
		}
		w := httptest.NewRecorder()
		g.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s: got %d, expected %d", method, path, w.Code, want)
		}
		return w.Body.String()
	}
	call("GET", "/first/", "", false, 403)
	call("PUT", "/second/a", "hi", true, 404)
	call("PUT", "/first/folder/a%20b", "one", true, 200)
	call("HEAD", "/first/folder/a%20b", "", true, 200)
	if !strings.Contains(call("GET", "/first?list-type=2&delimiter=%2F", "", true, 200), "<Prefix>folder/</Prefix>") {
		t.Fatal("missing folder")
	}
	call("PUT", "/first/folder/a%20b?acl", "", true, 501)
	call("PUT", "/first/folder/a%20b", "two", true, 200)
	if call("GET", "/first/folder/a%20b", "", true, 200) != "two" {
		t.Fatal("unexpected object")
	}
	if !strings.Contains(call("GET", "/first?list-type=2&prefix=folder", "", true, 200), "folder/a b") {
		t.Fatal("missing key")
	}
	call("DELETE", "/first/folder/a%20b", "", true, 204)
	call("GET", "/first/folder/a%20b", "", true, 404)
	g.expires = time.Now().Add(-time.Minute)
	call(http.MethodGet, "/first/", "", true, 403)
}
func TestQueryModes(t *testing.T) {
	for _, q := range []statement{{SQL: "DELETE FROM items"}, {SQL: "SELECT 1; SELECT 2"}, {SQL: "DROP TABLE items", Confirm: true}, {SQL: "UPDATE items SET x=1"}} {
		if q.mode() != "" {
			t.Fatal(q.SQL)
		}
	}
	if (statement{SQL: "UPDATE items SET x=1", Confirm: true}).mode() != "write" {
		t.Fatal("confirmed update rejected")
	}
}
