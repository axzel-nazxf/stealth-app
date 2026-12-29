// The local runtime reads one private response from container loopback.
package main

import (
	"archive/tar"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"time"
)

func install() error {
	root, err := os.OpenRoot("/app")
	if err != nil {
		return err
	}
	defer root.Close()
	tr := tar.NewReader(io.LimitReader(os.Stdin, 24<<20))
	for {
		h, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
		if h.Typeflag != tar.TypeReg || !filepath.IsLocal(h.Name) {
			return os.ErrInvalid
		}
		path := h.Name
		if err = root.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return err
		}
		b, err := io.ReadAll(tr)
		if err != nil {
			return err
		}
		if err = root.WriteFile(path, b, 0400); err != nil {
			return err
		}
	}
	return os.WriteFile("/tmp/ready", nil, 0400)
}

func main() {
	if len(os.Args) == 2 && (os.Args[1] == "report" || os.Args[1] == "select" || os.Args[1] == "write") {
		if database(os.Args[1]) != nil {
			os.Exit(1)
		}
		return
	}
	if len(os.Args) > 2 && os.Args[1] == "run" {
		for i := 0; i < 400; i++ {
			if _, err := os.Stat("/tmp/ready"); err == nil {
				app := exec.Command(os.Args[2], os.Args[3:]...)
				app.Dir = "/app"
				if app.Run() != nil {
					os.Exit(1)
				}
				return
			}
			time.Sleep(100 * time.Millisecond)
		}
		os.Exit(1)
	}
	const file = "/tmp/site.html"
	if len(os.Args) == 2 {
		switch os.Args[1] {
		case "install":
			if install() != nil {
				os.Exit(1)
			}
		case "load":
			b, err := io.ReadAll(io.LimitReader(os.Stdin, 1048577))
			if err != nil || len(b) == 0 || len(b) > 1048576 || os.WriteFile(file, b, 0400) != nil {
				os.Exit(1)
			}
		case "read":
			client := http.Client{Timeout: 3 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
			res, err := client.Get("http://127.0.0.1:8080/")
			if err != nil || res.StatusCode != 200 {
				os.Exit(1)
			}
			defer res.Body.Close()
			if n, err := io.Copy(os.Stdout, io.LimitReader(res.Body, 1048577)); err != nil || n > 1048576 || n == 0 {
				os.Exit(1)
			}
		default:
			os.Exit(1)
		}
		return
	}
	s := http.Server{Addr: "127.0.0.1:8080", ReadHeaderTimeout: time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		data, err := os.ReadFile(file)
		if err != nil {
			w.WriteHeader(503)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(data)
	})}
	if s.ListenAndServe() != nil {
		os.Exit(1)
	}
}
