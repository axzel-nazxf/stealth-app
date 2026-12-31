package runner

import (
	"context"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestConnectTrustsConfiguredRunnerCA(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"revision":3,"current":3,"previous":2,"running":true}`))
	}))
	defer server.Close()

	certificate, err := x509.ParseCertificate(server.TLS.Certificates[0].Certificate[0])
	if err != nil {
		t.Fatal(err)
	}
	caFile := filepath.Join(t.TempDir(), "runner-ca.crt")
	if err := os.WriteFile(caFile, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: certificate.Raw}), 0600); err != nil {
		t.Fatal(err)
	}
	client, err := Connect(server.URL, strings.Repeat("t", 32), "https://nazxf.my.id", caFile)
	if err != nil {
		t.Fatal(err)
	}
	status, err := client.Show(context.Background(), "00000000-0000-4000-8000-000000000000")
	if err != nil {
		t.Fatal(err)
	}
	if status.Current != 3 || !status.Running {
		t.Fatalf("unexpected runner status: %+v", status)
	}
}

func TestConnectRejectsInvalidRunnerCA(t *testing.T) {
	caFile := filepath.Join(t.TempDir(), "runner-ca.crt")
	if err := os.WriteFile(caFile, []byte("not a certificate"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := Connect("https://runner.example.test", strings.Repeat("t", 32), "https://nazxf.my.id", caFile); err != ErrUnavailable {
		t.Fatalf("Connect error = %v, want %v", err, ErrUnavailable)
	}
}

func TestApplicationStatusWithEscapedBuildAndRuntimeLogs(t *testing.T) {
	log := strings.Repeat("<div>&</div>", 1024)
	want := Status{Revision: 2, Current: 1, Running: true, Logs: log, BuildLog: log}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if err := json.NewEncoder(w).Encode(want); err != nil {
			t.Error(err)
		}
	}))
	defer server.Close()
	client, err := Connect(server.URL, strings.Repeat("t", 32), "http://127.0.0.1:8178", "")
	if err != nil {
		t.Fatal(err)
	}
	got, err := client.Show(t.Context(), "00000000-0000-4000-8000-000000000000")
	if err != nil || got != want {
		t.Fatalf("missing status or truncated logs, error %v", err)
	}
}
