package localdata

import (
	"crypto/sha256"
	"encoding/xml"
	"fmt"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/aws/signer/v4"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestMultipartAndLinks(t *testing.T) {
	g := gateway{dir: t.TempDir(), host: "127.0.0.1:1234", id: "dc12c418-48ad-4104-b372-5e4e20e80430", expires: time.Now().Add(time.Minute), credentials: aws.Credentials{AccessKeyID: "local", SecretAccessKey: "sample"}}
	if _, status := saveCatalog(g.dir, catalog{}, change{Catalog: catalog{Buckets: []bucket{{ID: g.id, Name: "first", Items: []entry{}}}}}); status != 200 {
		t.Fatal(status)
	}
	path := "http://" + g.host + "/first/large.bin"
	do := func(method, uri, body string, signed bool, status int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, uri, strings.NewReader(body))
		if signed {
			hash := fmt.Sprintf("%x", sha256.Sum256([]byte(body)))
			r.Header.Set("X-Amz-Content-Sha256", hash)
			if err := v4.NewSigner(func(o *v4.SignerOptions) { o.DisableURIPathEscaping = true }).SignHTTP(t.Context(), g.credentials, r, hash, "s3", "us-east-1", time.Now()); err != nil {
				t.Fatal(err)
			}
		}
		w := httptest.NewRecorder()
		g.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("%s got %d expected %d", method, w.Code, status)
		}
		return w
	}
	start := func() string {
		w := do("POST", path+"?uploads=", "", true, 200)
		var response struct{ UploadId string }
		if xml.Unmarshal(w.Body.Bytes(), &response) != nil || response.UploadId == "" {
			t.Fatal("missing upload ID")
		}
		return path + "?uploadId=" + response.UploadId
	}
	abort := start()
	do("DELETE", abort, "", true, 204)
	do("GET", abort, "", true, 404)
	uri := start()
	first := strings.Repeat("a", 5<<20)
	second := strings.Repeat("b", 4<<20)
	etag := func(n string, data string) string {
		return do("PUT", uri+"&partNumber="+n, data, true, 200).Header().Get("ETag")
	}
	b := etag("2", second)
	a := etag("1", first)
	do("GET", path, "", true, 404)
	do("GET", uri, "", true, 200)
	body := "<CompleteMultipartUpload><Part><PartNumber>1</PartNumber><ETag>" + a + "</ETag></Part><Part><PartNumber>2</PartNumber><ETag>" + b + "</ETag></Part></CompleteMultipartUpload>"
	do("POST", uri, strings.Replace(body, b, "wrong", 1), true, 400)
	do("POST", uri, body, true, 200)
	do("GET", uri, "", true, 404)
	sign := func(method string, at time.Time) string {
		req, _ := http.NewRequest(method, path+"?X-Amz-Expires=30", nil)
		link, err := g.presign(req, at)
		if err != nil {
			t.Fatal(err)
		}
		return link
	}
	link := sign("GET", time.Now())
	if do("GET", link, "", false, 200).Body.String() != first+second {
		t.Fatal("wrong assembled content")
	}
	do("GET", strings.Replace(link, "large.bin", "other.bin", 1), "", false, 403)
	do("PUT", link, "replacement", false, 403)
	do("GET", sign("GET", time.Now().Add(-time.Minute)), "", false, 403)
	do("PUT", sign("PUT", time.Now()), "replacement", false, 200)
	if do("GET", path, "", true, 200).Body.String() != "replacement" {
		t.Fatal("write failed")
	}
}
