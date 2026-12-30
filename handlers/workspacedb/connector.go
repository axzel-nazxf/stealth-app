package workspacedb

import (
	_ "embed"
	"go.laravel.com/web"
)

//go:embed stealth-mysql.mjs
var connector string

func Connector(*web.Request) *web.Response {
	return web.Text(connector).WithHeader("Content-Type", "text/plain; charset=utf-8").WithHeader("X-Content-Type-Options", "nosniff").WithHeader("Content-Disposition", "attachment; filename=stealth-mysql.mjs")
}
