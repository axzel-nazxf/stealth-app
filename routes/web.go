package routes

import (
	"net/http"

	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/routing"
	"go.laravel.com/web"

	"app/handlers/dashboards"
	"app/handlers/information"
	"app/handlers/passwords"
	"app/handlers/projects"
	"app/handlers/sessions"
	"app/handlers/signups"
	"app/handlers/tickets"
	"app/handlers/welcome"
	"app/hosting"
	"app/models"
	"app/runner"
)

func Web(route *routing.Router, _ *config.Config) {
	route.Get("/", welcome.Show)
	route.Get("/status", information.Status)

	route.Middleware(sessions.RedirectSignedIn{}).Group(func(route *routing.Router) {
		route.Get("/login", sessions.Create).Name("login")
		route.Get("/sign-up", signups.Create).Name("signup")
		route.Post("/login", sessions.Store)
		route.Post("/sign-up", signups.Store)
		route.Get("/forgot-password", passwords.ShowForgotPassword)
		route.Post("/forgot-password", passwords.SendResetLink)
		route.Get("/reset-password/{token}", passwords.ShowResetPassword).Name("password.reset")
		route.Post("/reset-password", passwords.ResetPassword)
	})

	route.Middleware(auth.Authenticate{}).Group(func(route *routing.Router) {
		customerTickets := tickets.Desk{Role: models.RoleCustomer}
		adminTickets := tickets.Desk{Role: models.RoleAdmin}
		route.Post("/logout", sessions.Destroy).Name("logout")
		route.Get("/dashboard", projects.Index).Name("dashboard")
		route.Get("/admin", dashboards.Admin).Name("admin")
		route.Get("/dashboard/tickets", customerTickets.Index)
		route.Post("/dashboard/tickets", customerTickets.Store).Limits(web.Limits{Body: 8 << 10})
		route.Patch("/dashboard/tickets/{ticket}", customerTickets.Update).Limits(web.Limits{Body: 8 << 10})
		route.Get("/admin/tickets", adminTickets.Index)
		route.Patch("/admin/tickets/{ticket}", adminTickets.Update).Limits(web.Limits{Body: 8 << 10})
		route.Get("/dashboard/{section}", dashboards.Customer)
		route.Get("/admin/{section}", dashboards.Admin)

		route.Get("/dashboard/projects", projects.Index)
		route.Post("/dashboard/projects", projects.Store).Limits(web.Limits{Body: 8 << 10})
		const project = "/dashboard/projects/{project}"
		route.Get(project, projects.Show).Name("projects.show")
		route.Patch(project, projects.Update).Limits(web.Limits{Body: 8 << 10})
		route.Delete(project, projects.Destroy).Limits(web.Limits{Body: 8 << 10})
		route.Post(project+"/services", projects.Services{}.Store).Limits(web.Limits{Body: 8 << 10})
		route.Delete(project+"/services/{service}", projects.Services{}.Destroy)
		route.Post(project+"/deployment", projects.Deployment{}.Store).Limits(web.Limits{Uploads: hosting.MaxUploadBytes, Body: hosting.MaxUploadBytes + (64 << 10)})
		route.Delete(project+"/deployment", projects.Deployment{}.Destroy).Limits(web.Limits{Body: 8 << 10})
		route.Post(project+"/application", projects.Application{}.Store).Limits(web.Limits{Uploads: runner.MaxArchive, Body: runner.MaxArchive + (16 << 10)})
		route.Post(project+"/application/rollback", projects.ApplicationRollback{}.Store).Limits(web.Limits{Body: 8 << 10})
	})

	route.Fallback(func(*web.Request) *web.Response {
		return web.Abort(http.StatusNotFound)
	})
}
