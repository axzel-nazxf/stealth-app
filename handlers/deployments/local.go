package deployments

import (
	"app/models"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/web"
)

type LocalArchives struct{}

var archiveName = regexp.MustCompile("^[A-Za-z0-9_][A-Za-z0-9_-]{0,79}[.]zip$")

func archiveRoot(uid int64) (*os.Root, error) {
	dir := os.Getenv("STEALTH_APP_ROOT")
	if !filepath.IsAbs(dir) {
		return nil, errDenied
	}
	parent, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	defer parent.Close()
	return parent.OpenRoot(strconv.FormatInt(uid, 10))
}
func (LocalArchives) Index(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	uid := models.CurrentUser(r).ID
	if dir := os.Getenv("STEALTH_APP_ROOT"); filepath.IsAbs(dir) {
		if err := os.MkdirAll(filepath.Join(dir, strconv.FormatInt(uid, 10)), 0700); err != nil {
			return web.Abort(503)
		}
	}
	names := []string{}
	if root, err := archiveRoot(uid); err == nil {
		defer root.Close()
		if dir, err := root.Open("."); err == nil {
			defer dir.Close()
			entries, _ := dir.ReadDir(256)
			for _, item := range entries {
				if item.Type().IsRegular() && archiveName.MatchString(item.Name()) {
					names = append(names, item.Name())
				}
			}
		}
	}
	return web.JSON(map[string]any{"account": uid, "files": names}).WithHeader("Cache-Control", "no-store")
}
func localArchive(d models.LocalDeployment) (files, error) {
	name := strings.TrimPrefix(d.Repository, "laptop/")
	if !archiveName.MatchString(name) {
		return nil, errDenied
	}
	root, err := archiveRoot(d.UserID)
	if err != nil {
		return nil, errDenied
	}
	defer root.Close()
	info, err := root.Lstat(name)
	if err != nil || !info.Mode().IsRegular() || info.Size() > 8<<20 {
		return nil, errors.New("Choose an available ZIP up to 8 MB.")
	}
	f, err := root.Open(name)
	if err != nil {
		return nil, errDenied
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, (8<<20)+1))
	if err != nil || len(data) > 8<<20 {
		return nil, errors.New("Could not read the application ZIP.")
	}
	return unpackArchive(data, d.Directory, false)
}
