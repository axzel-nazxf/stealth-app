//go:build linux

package main

import (
	"context"
	"crypto/tls"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"app/hosting"
	"app/runner"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	origin, err := hosting.ParsePrefixedOrigin(os.Getenv("STEALTH_APPLICATIONS_URL"), os.Getenv("APP_URL"), os.Getenv("STEALTH_APPLICATIONS_HOST_PREFIX"))
	if err != nil {
		return err
	}
	key, err := os.ReadFile(os.Getenv("STEALTH_RUNNER_TOKEN_FILE"))
	if err != nil {
		return errors.New("Could not read the runner token file.")
	}
	management := os.Getenv("STEALTH_RUNNER_MANAGEMENT_LISTEN")
	if management == "" {
		management = "127.0.0.1:8145"
	}
	ingress := os.Getenv("STEALTH_RUNNER_PUBLIC_LISTEN")
	if ingress == "" {
		ingress = "127.0.0.1:8144"
	}
	certificate, privateKey := os.Getenv("STEALTH_RUNNER_TLS_CERT"), os.Getenv("STEALTH_RUNNER_TLS_KEY")
	bindIP, _, err := net.SplitHostPort(management)
	ip := net.ParseIP(bindIP)
	ingressIP, _, ingressErr := net.SplitHostPort(ingress)
	publicIP := net.ParseIP(ingressIP)
	if err != nil || ip == nil || ingressErr != nil || publicIP == nil || (!publicIP.IsLoopback() && !publicIP.IsPrivate()) {
		return errors.New("Bind management to an explicit IP address and ingress to loopback or a private Docker bridge.")
	}
	if (certificate == "") != (privateKey == "") || (certificate == "" && !ip.IsLoopback()) {
		return errors.New("Non-loopback management requires a TLS certificate and private key.")
	}
	dir := os.Getenv("STEALTH_RUNNER_STATE")
	if dir == "" {
		dir = "/var/lib/stealth-runner"
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	setup, cancel := context.WithTimeout(ctx, 3*time.Minute)
	engine, err := runner.Open(setup, dir, os.Getenv("STEALTH_RUNNER_NODE_IMAGE"), strings.TrimSpace(string(key)))
	cancel()
	if err != nil {
		return err
	}
	defer engine.Close()
	admin := server(management, engine.Management(), 45*time.Second)
	public := server(ingress, engine.Public(origin), 17*time.Second)
	failures := make(chan error, 2)
	go func() {
		if certificate != "" {
			failures <- admin.ListenAndServeTLS(certificate, privateKey)
		} else {
			failures <- admin.ListenAndServe()
		}
	}()
	go func() { failures <- public.ListenAndServe() }()
	var failure error
	select {
	case <-ctx.Done():
	case failure = <-failures:
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	_ = public.Shutdown(shutdown)
	_ = admin.Shutdown(shutdown)
	return failure
}

func server(address string, handler http.Handler, write time.Duration) *http.Server {
	return &http.Server{Addr: address, Handler: handler, ReadHeaderTimeout: 4 * time.Second, ReadTimeout: 8 * time.Second,
		WriteTimeout: write, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16 << 10,
		TLSConfig: &tls.Config{MinVersion: tls.VersionTLS12}}
}
