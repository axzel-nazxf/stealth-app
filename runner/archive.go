package runner

import (
	"archive/zip"
	"bytes"
	"errors"
	"io"
	"unicode/utf8"
)

const maxSource = 96 << 10

// ReadSource checks the archive before reserving hosting capacity and again at the runner.
func ReadSource(archive io.ReaderAt, size int64) ([]byte, error) {
	z, err := zip.NewReader(archive, size)
	if err != nil || len(z.File) != 1 {
		return nil, errors.New("Upload a ZIP containing only server.cjs at its root.")
	}
	f := z.File[0]
	if f.Name != "server.cjs" || !f.Mode().IsRegular() || f.UncompressedSize64 > maxSource {
		return nil, errors.New("Include a regular server.cjs file up to 96 KiB.")
	}
	file, err := f.Open()
	if err != nil {
		return nil, errors.New("Could not open server.cjs.")
	}
	defer file.Close()
	code, err := io.ReadAll(io.LimitReader(file, maxSource+1))
	if err != nil || len(code) == 0 || len(code) > maxSource || !utf8.Valid(code) || bytes.IndexByte(code, 0) >= 0 {
		return nil, errors.New("server.cjs is empty, damaged, or too large.")
	}
	return code, nil
}
