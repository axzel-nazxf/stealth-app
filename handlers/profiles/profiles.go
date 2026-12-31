package profiles

import (
	"strings"
	"unicode"

	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
)

type profile struct {
	Name string `json:"name"`
}

func (p *profile) Rules() validation.Rules {
	return validation.For(p, rule.Field(&p.Name, rule.Required, rule.Max(100)))
}

func Update(r *web.Request) *web.Response {
	input, err := r.Validate[profile]()
	if err != nil {
		return web.Fail(err)
	}
	name := strings.TrimSpace(input.Name)
	if name == "" || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		return web.Invalid("name", "Enter a display name on one line.")
	}
	user := models.CurrentUser(r)
	if _, err = db.Table("users").WhereEq("id", user.ID).Update(r, db.Values{"name": name, "updated_at": date.Now(r)}); err != nil {
		return web.Fail(err)
	}
	if user.Role == models.RoleAdmin {
		return web.Redirect("/admin/system-settings")
	}
	return web.Redirect("/dashboard/settings")
}
