package hosting

import (
	"archive/zip"
	"errors"
	"io"
	"path"
	"regexp"
	"strings"
)

const (
	MaxUploadBytes = 8 << 20
	maxAssetBytes  = 8 << 20
	maxBundleBytes = 24 << 20
	maxEntries     = 512
)

var errBundleSize = errors.New("Keep each file within 8 MiB and the unpacked site within 24 MiB.")

var pathSegment = regexp.MustCompile(`^[a-zA-Z0-9_@+-][a-zA-Z0-9._@+-]*$`)

var mediaTypes = map[string]string{
	".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
	".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
	".json": "application/json", ".webmanifest": "application/manifest+json",
	".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
	".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
	".svg": "image/svg+xml", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon",
	".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf",
	".wasm": "application/wasm", ".mp3": "audio/mpeg", ".ogg": "audio/ogg",
	".mp4": "video/mp4", ".webm": "video/webm",
}

type asset struct {
	path      string
	mediaType string
	content   []byte
}

type Bundle struct {
	assets []asset
	size   int64
}

func ReadBundle(input io.ReaderAt, size int64) (Bundle, error) {
	if size <= 0 || size > MaxUploadBytes {
		return Bundle{}, errors.New("Choose a ZIP archive up to 8 MiB.")
	}
	archive, err := zip.NewReader(input, size)
	if err != nil {
		return Bundle{}, errors.New("Choose a valid ZIP archive.")
	}
	if len(archive.File) > maxEntries {
		return Bundle{}, errors.New("The ZIP archive can contain up to 512 entries.")
	}
	bundle := Bundle{}
	seen := make(map[string]bool, len(archive.File))
	index := false
	for _, file := range archive.File {
		name := strings.TrimSuffix(file.Name, "/")
		if !validPath(name) {
			return Bundle{}, errors.New("Use relative paths and omit hidden files from the archive.")
		}
		mode := file.Mode()
		if mode.IsDir() {
			continue
		}
		if !mode.IsRegular() || seen[name] {
			return Bundle{}, errors.New("The archive must contain regular files with distinct paths.")
		}
		mediaType := mediaTypes[strings.ToLower(path.Ext(name))]
		if mediaType == "" {
			return Bundle{}, errors.New("The archive contains a file type unsupported by static hosting.")
		}
		remaining := min(maxAssetBytes, maxBundleBytes-bundle.size)
		if file.UncompressedSize64 > uint64(remaining) {
			return Bundle{}, errBundleSize
		}
		content, err := readAsset(file, remaining)
		if err != nil {
			return Bundle{}, err
		}
		bundle.size += int64(len(content))
		bundle.assets = append(bundle.assets, asset{path: name, mediaType: mediaType, content: content})
		seen[name] = true
		index = index || (name == "index.html" && len(content) > 0)
	}
	if !index {
		return Bundle{}, errors.New("Put a non-empty index.html at the root of the ZIP archive.")
	}
	return bundle, nil
}

func readAsset(file *zip.File, limit int64) ([]byte, error) {
	reader, err := file.Open()
	if err != nil {
		return nil, errors.New("An archive entry could not be opened.")
	}
	defer reader.Close()
	content, err := io.ReadAll(io.LimitReader(reader, limit+1))
	if err != nil {
		return nil, errors.New("An archive entry is damaged or uses unsupported compression.")
	}
	if int64(len(content)) > limit {
		return nil, errBundleSize
	}
	return content, nil
}

func validPath(name string) bool {
	if len(name) == 0 || len(name) > 240 {
		return false
	}
	for part := range strings.SplitSeq(name, "/") {
		if !pathSegment.MatchString(part) {
			return false
		}
	}
	return true
}

// SiteAsset restricts repository imports to supported public files in the selected folder.
func SiteAsset(name string) bool {
	return validPath(name) && mediaTypes[strings.ToLower(path.Ext(name))] != ""
}
