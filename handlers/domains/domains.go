package domains

import (
	"context"
	"errors"
	"net"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"
	"golang.org/x/net/publicsuffix"

	"app/models"
)

type Claim struct {
	ProjectID int64  `json:"projectId"`
	Target    string `json:"target"`
	URL       string `json:"url"`
	Hostname  string `json:"hostname"`
	Challenge string `json:"challenge"`
	Verified  int64  `json:"verified"`
}

type input struct {
	Hostname string `json:"hostname"`
}

func (f *input) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Hostname, rule.Required, rule.Max(240)))
}

var label = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`)
var limit = errors.New("domain limit")

func valid(host string) bool {
	if len(host) > 240 || net.ParseIP(host) != nil {
		return false
	}
	for _, part := range strings.Split(host, ".") {
		if !label.MatchString(part) {
			return false
		}
	}
	zone, err := publicsuffix.EffectiveTLDPlusOne(host)
	if err != nil || zone == "nazxf.my.id" || zone == "cherome.my.id" {
		return false
	}
	top := host[strings.LastIndex(host, ".")+1:]
	_, icann := publicsuffix.PublicSuffix(top)
	return icann
}

func Store(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	f, err := r.Validate[input]()
	if err != nil {
		return web.Fail(err)
	}
	name := strings.ToLower(strings.TrimSuffix(f.Hostname, "."))
	if !valid(name) {
		return web.Invalid("hostname", "Enter a public hostname you own without a scheme, port or path.")
	}
	user := models.CurrentUser(r)
	err = db.Transaction(r, func(ctx context.Context) error {
		if _, err := model.Query[models.User]().LockForUpdate().Find(ctx, user.ID); err != nil {
			return err
		}
		n, err := db.SelectOne[int](ctx, "SELECT count(*) FROM domain_checks WHERE user_id = ?", user.ID)
		if err != nil {
			return err
		}
		if n >= 5 {
			return limit
		}
		_, err = db.Exec(ctx, "INSERT INTO domain_checks(user_id,hostname,challenge,verified) VALUES(?,?,?,0)", user.ID, name, uuid.NewString())
		return err
	})
	if errors.Is(err, limit) {
		return web.Invalid("hostname", "Keep up to five hostnames. Remove an old check first.")
	}
	if db.IsUniqueViolation(err) {
		return web.Invalid("hostname", "This hostname is already listed.")
	}
	if err != nil {
		return web.Fail(err)
	}
	return web.Redirect("/dashboard/domains")
}

type Verifications struct{}

func matches(challenge string, records []string) bool {
	return slices.Contains(records, "stealth-verification="+challenge)
}

func (Verifications) Store(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	user := models.CurrentUser(r)
	if _, err := rate.Attempt(r, "verify-domain:"+user.AuthIdentifier(), rate.PerMinute(8)); err != nil {
		return web.Fail(err)
	}
	key := r.PathValue("challenge")
	claims, err := db.Table("domain_checks").Select("hostname", "challenge").WhereEq("user_id", user.ID).WhereEq("challenge", key).Get[Claim](r)
	if err != nil {
		return web.Fail(err)
	}
	if len(claims) != 1 {
		return web.Abort(404)
	}
	match, err := ownership(r, claims[0].Hostname, key)
	if err != nil {
		return web.Invalid("verification", "DNS lookup failed temporarily. Existing verification was kept. Try again shortly.")
	}
	var verified int64
	if match {
		verified = time.Now().UTC().Unix()
	}
	if _, err = db.Exec(r, "UPDATE domain_checks SET verified=? WHERE user_id=? AND challenge=?", verified, user.ID, key); err != nil {
		return web.Fail(err)
	}
	if verified == 0 {
		return web.Invalid("verification", "The expected TXT record was not found. Check its value and allow time for DNS updates.")
	}
	return web.Redirect("/dashboard/domains")
}
func Destroy(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	n, err := db.Table("domain_checks").WhereEq("user_id", models.CurrentUser(r).ID).WhereEq("challenge", r.PathValue("challenge")).Delete(r)
	if err != nil {
		return web.Fail(err)
	}
	if n == 0 {
		return web.Abort(404)
	}
	return web.Redirect("/dashboard/domains")
}
