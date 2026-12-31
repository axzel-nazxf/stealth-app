package feature_test

import (
	"net/url"
	"testing"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func TestDashboardAccess(t *testing.T) {
	client := tests.New(t)
	client.Get("/dashboard").AssertRedirect("/login")
	client.Get("/admin").AssertRedirect("/login")
	customer := client.Create(factories.User)
	client.ActingAs(&customer).Get("/dashboard").AssertOK().AssertInertia("dashboard/Overview")
	client.ActingAs(&customer).Get("/admin").AssertForbidden()
}

func TestAdminLoginAndDashboard(t *testing.T) {
	client := tests.New(t)
	admin := client.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	client.Post("/login", url.Values{"email": {admin.Email}, "password": {"password"}}).AssertRedirect("/admin")
	client.Get("/admin").AssertOK().AssertInertia("dashboard/Overview")
	client.Get("/dashboard").AssertForbidden()
	for _, path := range []string{"/login", "/sign-up", "/forgot-password", "/reset-password/unused"} {
		client.Get(path).AssertRedirect("/admin").AssertHeaderContains("Cache-Control", "no-store")
	}
	client.Post("/login", url.Values{}).AssertRedirect("/admin")
}

func TestDashboardSectionsRespectRolesAndAvailability(t *testing.T) {
	client := tests.New(t)
	customer := client.Create(factories.User)
	admin := client.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })

	client.Get("/admin/incidents").AssertRedirect("/login")
	client.Get("/dashboard/storage").AssertRedirect("/login")
	client.ActingAs(&customer).Get("/dashboard/storage").AssertOK().AssertInertia("dashboard/Overview").
		AssertPropMissing("section.status").AssertPropCount("navigation", 4).
		AssertPropMissing("publishedSites").AssertHeaderContains("Cache-Control", "no-store")
	client.ActingAs(&customer).Get("/dashboard/databases").AssertOK().AssertPropMissing("section.status")
	for _, path := range []string{
		"/dashboard/monitoring",
		"/dashboard/notifications",
		"/dashboard/activity-logs",
	} {
		client.ActingAs(&customer).Get(path).AssertOK().AssertInertia("dashboard/Overview").
			AssertPropMissing("section.status").AssertPropCount("navigation", 4)
	}
	client.ActingAs(&customer).Get("/dashboard/billing").AssertOK().AssertInertia("dashboard/Overview").
		AssertProp("section.status", "Unavailable")
	client.ActingAs(&customer).Get("/admin/customers").AssertForbidden()
	client.ActingAs(&admin).Get("/admin/customers").AssertOK().AssertInertia("dashboard/Overview").
		AssertPropMissing("section.status").AssertPropCount("navigation", 3).AssertPropCount("adminCustomers", 1)
	client.ActingAs(&admin).Get("/admin").AssertOK().AssertInertia("dashboard/Overview").
		AssertProp("adminMetrics.customers", 1).AssertProp("adminMetrics.projects", 0)
	client.ActingAs(&admin).Get("/admin/services").AssertOK().AssertInertia("dashboard/Overview").
		AssertPropCount("adminProjects", 0)
	client.ActingAs(&admin).Get("/dashboard/domains").AssertForbidden()
	client.ActingAs(&admin).Get("/admin/unknown").AssertNotFound()
}

func TestPreviewRoutesAreUnavailable(t *testing.T) {
	client := tests.New(t)
	client.Post("/login/demo", url.Values{}).AssertNotFound()
	customer := client.Create(factories.User)
	for _, path := range []string{"/dashboard/snapshots", "/dashboard/objects/personal", "/dashboard/mysql/personal", "/dashboard/deployments/history"} {
		client.ActingAs(&customer).Get(path).AssertNotFound()
	}
}
