package localdata

import (
	"bytes"
	"encoding/xml"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	ids "github.com/google/uuid"
)

type upload struct {
	Key   string
	ID    string
	Type  string
	Parts map[int]part
}
type part struct {
	Number       int `xml:"PartNumber"`
	ETag         string
	Size         int
	LastModified string
	data         []byte
}

func xmlResult(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/xml")
	_ = xml.NewEncoder(w).Encode(value)
}

func (g *gateway) multipart(w http.ResponseWriter, r *http.Request, bucket, key string, data []byte) (*upload, []byte) {
	q := r.URL.Query()
	if q.Has("uploads") && r.Method == "POST" && !q.Has("uploadId") && !q.Has("partNumber") {
		if len(g.uploads) >= 8 {
			s3Error(w, 503, "SlowDown")
			return nil, nil
		}
		if g.uploads == nil {
			g.uploads = map[string]*upload{}
		}
		u := &upload{Key: key, ID: ids.NewString(), Type: signedType(r), Parts: map[int]part{}}
		g.uploads[u.ID] = u
		xmlResult(w, struct {
			XMLName               xml.Name `xml:"InitiateMultipartUploadResult"`
			Bucket, Key, UploadId string
		}{Bucket: bucket, Key: key, UploadId: u.ID})
		return nil, nil
	}
	u := g.uploads[q.Get("uploadId")]
	if u == nil || key != u.Key || q.Has("uploads") {
		s3Error(w, 404, "NoSuchUpload")
		return nil, nil
	}
	if q.Has("partNumber") && r.Method != "PUT" {
		s3Error(w, 400, "InvalidArgument")
		return nil, nil
	}
	switch r.Method {
	case "DELETE":
		delete(g.uploads, u.ID)
		w.WriteHeader(204)
	case "GET":
		var parts []part
		for _, p := range u.Parts {
			parts = append(parts, p)
		}
		slices.SortFunc(parts, func(a, b part) int { return a.Number - b.Number })
		xmlResult(w, struct {
			XMLName               xml.Name `xml:"ListPartsResult"`
			Bucket, Key, UploadId string
			IsTruncated           bool
			Parts                 []part `xml:"Part"`
		}{Bucket: bucket, Key: key, UploadId: u.ID, Parts: parts})
	case "PUT":
		n, err := strconv.Atoi(q.Get("partNumber"))
		if err != nil || n < 1 || n > 10000 || len(data) == 0 {
			s3Error(w, 400, "InvalidPart")
			return nil, nil
		}
		total := len(data) - u.Parts[n].Size
		for _, item := range g.uploads {
			for _, p := range item.Parts {
				total += p.Size
			}
		}
		if total > 32<<20 {
			s3Error(w, 413, "EntityTooLarge")
			return nil, nil
		}
		p := part{Number: n, ETag: strconv.Quote(ids.NewString()), Size: len(data), LastModified: time.Now().UTC().Format(time.RFC3339), data: data}
		u.Parts[n] = p
		w.Header().Set("ETag", p.ETag)
	case "POST":
		var input struct {
			XMLName xml.Name `xml:"CompleteMultipartUpload"`
			Parts   []part   `xml:"Part"`
		}
		if len(data) > 65536 || xml.Unmarshal(data, &input) != nil || len(input.Parts) == 0 {
			s3Error(w, 400, "MalformedXML")
			return nil, nil
		}
		var body bytes.Buffer
		last := 0
		for i, item := range input.Parts {
			p, ok := u.Parts[item.Number]
			if !ok || strings.Trim(item.ETag, "\"") != strings.Trim(p.ETag, "\"") {
				s3Error(w, 400, "InvalidPart")
				return nil, nil
			}
			if item.Number <= last {
				s3Error(w, 400, "InvalidPartOrder")
				return nil, nil
			}
			if i < len(input.Parts)-1 && p.Size < 5<<20 {
				s3Error(w, 400, "EntityTooSmall")
				return nil, nil
			}
			last = item.Number
			body.Write(p.data)
		}
		return u, body.Bytes()
	default:
		s3Error(w, 405, "MethodNotAllowed")
	}
	return nil, nil
}

func signedType(r *http.Request) string {
	_, tail, _ := strings.Cut(r.Header.Get("Authorization"), "SignedHeaders=")
	fields, _, _ := strings.Cut(tail, ",")
	if slices.Contains(strings.Split(fields, ";"), "content-type") {
		return r.Header.Get("Content-Type")
	}
	return "application/octet-stream"
}
