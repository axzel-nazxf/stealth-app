package runner

import (
	"context"
	"crypto/x509"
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
	client, err := Connect(server.URL, strings.Repeat("t", 32), "https://dashboard.example.org", caFile)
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
	if _, err := Connect("https://runner.example.test", strings.Repeat("t", 32), "https://dashboard.example.org", caFile); err != ErrUnavailable {
		t.Fatalf("Connect error = %v, want %v", err, ErrUnavailable)
	}
}
