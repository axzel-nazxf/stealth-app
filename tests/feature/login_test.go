package feature_test

import (
	"fmt"
	"net/url"
	"testing"

	"app/database/factories"
	"app/tests"
)

func TestTheLoginPageRenders(t *testing.T) {
	client := tests.New(t)

	client.Get("/login").AssertOK().AssertInertia("auth/Login")
}

func TestUsersCanLogIn(t *testing.T) {
	client := tests.New(t)
	user := client.Create(factories.User)

	client.Post("/login", url.Values{
		"email":    {user.Email},
		"password": {"password"},
		"remember": {"true"},
	}).AssertRedirect("/dashboard").AssertAuthenticatedAs(&user).AssertCookiePresent("remember_web")

	client.Get("/login").AssertRedirect("/dashboard")
}

func TestUsersCanLogOut(t *testing.T) {
	client := tests.New(t)
	user := client.Create(factories.User)

	client.ActingAs(&user).Post("/logout", url.Values{}).AssertRedirect("/login").AssertGuest()
}

func TestLoginFailsWithWrongPassword(t *testing.T) {
	client := tests.New(t)
	user := client.Create(factories.User)

	client.From("/login").Post("/login", url.Values{
		"email":    {user.Email},
		"password": {"wrong-password"},
	}).AssertRedirectBackWithErrors("email").AssertGuest()
}

func TestLoginThrottlesPerEmailAndAddress(t *testing.T) {
	client := tests.New(t)
	user := client.Create(factories.User)

	for range 5 {
		client.From("/login").Post("/login", url.Values{
			"email":    {user.Email},
			"password": {"wrong-password"},
		}).AssertRedirectBackWithErrors("email")
	}

	client.From("/login").Post("/login", url.Values{
		"email":    {user.Email},
		"password": {"password"},
	}).AssertRedirectBackWithErrors("email").AssertGuest()
}

func TestLoginThrottlesSprayedEmailsPerAddress(t *testing.T) {
	client := tests.New(t)
	user := client.Create(factories.User)

	for i := range 20 {
		client.From("/login").Post("/login", url.Values{
			"email":    {fmt.Sprintf("wrong%d@example.com", i)},
			"password": {"wrong-password"},
		}).AssertRedirectBackWithErrors("email")
	}

	client.From("/login").Post("/login", url.Values{
		"email":    {user.Email},
		"password": {"password"},
	}).AssertRedirectBackWithErrors("email").AssertGuest()
}

func TestLoginRestoresTheRequestedDashboardPage(t *testing.T) {
	for path, want := range map[string]string{
		"/dashboard/support":         "/dashboard/support",
		"/dashboard/projects?page=2": "/dashboard/projects?page=2",
		"/admin/services":            "/dashboard",
		"/dashboard/tickets":         "/dashboard",
	} {
		t.Run(path, func(t *testing.T) {
			c := tests.New(t)
			user := c.Create(factories.User)
			c.Get(path).AssertRedirect("/login")
			c.Post("/login", url.Values{"email": {user.Email}, "password": {"password"}}).AssertRedirect(want)
		})
	}
}
