package routes

import (
	"app/handlers/workspacedb"
	laravel "go.laravel.com"
	"go.laravel.com/config"
	"go.laravel.com/routing"
	"go.laravel.com/web"
	"net/http"
)

func API(route *routing.Router, cfg *config.Config) {
	route.Handle("GET /mysql/connect", http.HandlerFunc(workspacedb.Gateway))
	route.Get("/version", version)
}

func version(*web.Request) *web.Response {
	return web.JSON(map[string]string{"laravel": laravel.Version})
}
