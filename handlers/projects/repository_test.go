package projects

import (
	"archive/zip"
	"bytes"
	"context"
	"testing"

	"app/hosting"
	"app/runner"
)

func TestGitHubSelection(t *testing.T) {
	var data bytes.Buffer
	z := zip.NewWriter(&data)
	for name, body := range map[string]string{"index.html": "outside", "dist/index.html": "ready", "dist/.env": "private", "dist/.git/config": "hidden", "dist/code.go": "source", "api/server.cjs": "console.log('ready')", "api/package.json": "{}"} {
		file, err := z.Create("project-main/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = file.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	site, err := selectFolder(data.Bytes(), "dist", false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = hosting.ReadBundle(site, site.Size()); err != nil {
		t.Fatal(err)
	}
	files, err := zip.NewReader(site, site.Size())
	if err != nil || len(files.File) != 1 || files.File[0].Name != "index.html" {
		t.Fatal("wrong site files")
	}
	backend, err := selectFolder(data.Bytes(), "api", true)
	if err != nil {
		t.Fatal(err)
	}
	source, err := runner.ReadSource(backend, backend.Size())
	if err != nil || string(source) != "console.log('ready')" {
		t.Fatal(err)
	}
	if _, err = selectFolder(data.Bytes(), "missing", true); err == nil {
		t.Fatal("missing folder accepted")
	}
}

func TestGitHubSourceValidation(t *testing.T) {
	for _, inputs := range [][3]string{{"https://example.test/user/repo", "main", ""}, {"user/repo", "../main", ""}, {"user/repo", "main", "../dist"}, {"user/repo?token=x", "main", ""}, {"user/repo", "main#test", ""}} {
		if _, err := sourceArchive(context.Background(), nil, inputs[0], inputs[1], inputs[2], false); err == nil {
			t.Fatal("invalid source accepted")
		}
	}
}
