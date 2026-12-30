package passwords

import (
	"errors"
	"log/slog"

	"go.laravel.com/auth"
	"go.laravel.com/hash"
	"go.laravel.com/inertia"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
)

type ChangePassword struct {
	CurrentPassword string `json:"current_password"`
	Password        string `json:"password"`
}

func (f *ChangePassword) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.CurrentPassword, rule.Required, auth.CurrentPassword),
		rule.Field(&f.Password, rule.Required, rule.Min(8), hash.Password, rule.Confirmed),
	)
}

func Update(r *web.Request) *web.Response {
	user := models.CurrentUser(r)
	key := "password-change:" + user.AuthIdentifier()
	if _, err := rate.Attempt(r, key, rate.PerMinute(5)); err != nil {
		if limited, ok := errors.AsType[*rate.TooManyAttemptsError](err); ok {
			return web.Fail(limited.On("current_password", "Too many attempts. Try again in a minute."))
		}
		return web.Fail(err)
	}
	input, err := r.Validate[ChangePassword]()
	if err != nil {
		return web.Fail(err)
	}
	if input.Password == input.CurrentPassword {
		return web.Invalid("password", "Choose a different password.")
	}
	if err := auth.UpdatePassword(r, input.Password); err != nil {
		return web.Fail(err)
	}
	slog.InfoContext(r, "Account password changed", "user_id", user.ID)
	inertia.ClearHistory(r)
	if user.Role == models.RoleAdmin {
		return web.Redirect("/admin/system-settings")
	}
	return web.Redirect("/dashboard/settings")
}
