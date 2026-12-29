package sessions

import (
	"errors"
	"net/url"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/inertia"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
)

type Login struct {
	Email    string `json:"email" transform:"lowercase"`
	Password string `json:"password"`
	Remember bool   `json:"remember"`
}

type RedirectSignedIn struct{}

func (RedirectSignedIn) Handle(r *web.Request, next web.Next) *web.Response {
	if user := models.CurrentUser(r); user != nil {
		return web.Redirect(user.HomePath()).WithHeader("Cache-Control", "private, no-store")
	}
	return next(r)
}

func (f *Login) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Email, rule.Required, rule.Email),
		rule.Field(&f.Password, rule.Required),
	)
}

func Create(r *web.Request) *web.Response {
	if user := models.CurrentUser(r); user != nil {
		return web.Redirect(user.HomePath())
	}

	return inertia.Render("auth/Login", inertia.Props{})
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[Login]()
	if err != nil {
		return web.Fail(err)
	}

	if _, err := rate.Attempt(r, "login-ip:"+r.IP(), rate.PerMinute(20)); err != nil {
		if tooMany, ok := errors.AsType[*rate.TooManyAttemptsError](err); ok {
			return web.Fail(tooMany.On("email", "Too many login attempts. Please try again later."))
		}

		return web.Fail(err)
	}

	limit := rate.PerMinute(5)
	key := "login:" + strings.ToLower(form.Email) + "|" + r.IP()

	if _, err := rate.Attempt(r, key, limit); err != nil {
		if tooMany, ok := errors.AsType[*rate.TooManyAttemptsError](err); ok {
			return web.Fail(tooMany.On("email", "Too many login attempts. Please try again later."))
		}

		return web.Fail(err)
	}

	user, err := auth.Validate[models.User](r, form.Email, form.Password)
	if err != nil {
		return web.Fail(err)
	}
	if user == nil {
		return web.Invalid("email", "These credentials do not match our records.")
	}

	if err := auth.Login(r, user, form.Remember); err != nil {
		return web.Fail(err)
	}

	_ = rate.Clear(r, key)

	return AfterLogin(user)
}

// Use only dashboard paths for the signed-in role, never a saved host or a JSON endpoint.
func AfterLogin(user *models.User) *web.Response {
	home := user.HomePath()
	return auth.RedirectIntended(home).Then(func(_ *web.Request, res *web.Response) error {
		target, err := url.Parse(res.Header.Get("Location"))
		location := home
		if err == nil {
			switch {
			case target.Path == "/dashboard/support" || target.Path == "/admin/support":
				location = home + "/support"
			case (target.Path == home || strings.HasPrefix(target.Path, home+"/")) && target.Path != home+"/tickets":
				location = target.RequestURI()
			}
		}
		res.Header.Set("Location", location)
		return nil
	})
}

func Destroy(r *web.Request) *web.Response {
	if err := auth.Logout(r); err != nil {
		return web.Fail(err)
	}

	inertia.ClearHistory(r)

	return web.Redirect("/login")
}
