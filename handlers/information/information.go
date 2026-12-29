package information

import (
	"go.laravel.com/inertia"
	"go.laravel.com/web"
)

func Status(_ *web.Request) *web.Response {
	return inertia.Render("Information", inertia.Props{})
}
