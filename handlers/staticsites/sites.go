package staticsites

import (
	"app/models"
	"html"
	"regexp"
	"strings"
	"sync"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"
	parser "golang.org/x/net/html"
)

type key struct {
	user int64
	site string
}
type release struct {
	Version int       `json:"version"`
	At      time.Time `json:"at"`
	content string
}
type Sites struct {
	mu      sync.Mutex
	history map[key][]release
}

func New() *Sites { return &Sites{history: make(map[key][]release)} }

type Upload struct {
	Content string `json:"content"`
	Version int    `json:"version"`
}

func (f *Upload) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Content, rule.Required, rule.Max(524288)))
}

type Revision struct {
	Version int `json:"version"`
	Target  int `json:"target"`
}

func (f *Revision) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Version, rule.Required))
}

var identifier = regexp.MustCompile("^[a-zA-Z0-9-]{1,64}$")

func (s *Sites) access(r *web.Request, handle func(key, []release) *web.Response) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	k := key{models.CurrentUser(r).ID, r.PathValue("site")}
	if !identifier.MatchString(k.site) {
		return web.Abort(404)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return handle(k, s.history[k]).WithHeader("Cache-Control", "no-store")
}

func (s *Sites) Show(r *web.Request) *web.Response {
	return s.access(r, func(_ key, history []release) *web.Response {
		if history == nil {
			history = []release{}
		}
		return web.JSON(history)
	})
}

func (s *Sites) Store(r *web.Request) *web.Response {
	return s.access(r, func(k key, h []release) *web.Response {
		f, err := r.Validate[Upload]()
		if err != nil {
			return web.Fail(err)
		}
		if len(f.Content) > 524288 {
			return web.Abort(413)
		}
		if len(h) == 0 && len(s.history) >= 50 {
			return web.Abort(429)
		}
		if (len(h) == 0 && f.Version != 0) || (len(h) > 0 && h[0].Version != f.Version) {
			return web.Abort(409)
		}
		content, ok := Document(f.Content)
		if !ok {
			return web.Abort(422)
		}
		s.history[k] = append([]release{{Version: f.Version + 1, At: time.Now().UTC(), content: content}}, h[:min(2, len(h))]...)
		return web.JSON(s.history[k])
	})
}

func (s *Sites) Update(r *web.Request) *web.Response {
	return s.access(r, func(k key, h []release) *web.Response {
		f, err := r.Validate[Revision]()
		if err != nil {
			return web.Fail(err)
		}
		if len(h) == 0 || h[0].Version != f.Version {
			return web.Abort(409)
		}
		for i, item := range h {
			if i > 0 && item.Version == f.Target {
				next := release{Version: f.Version + 1, At: time.Now().UTC(), content: item.content}
				s.history[k] = append([]release{next}, h[:min(2, len(h))]...)
				return web.JSON(s.history[k])
			}
		}
		return web.Abort(404)
	})
}

func (s *Sites) Destroy(r *web.Request) *web.Response {
	return s.access(r, func(k key, h []release) *web.Response {
		f, err := r.Validate[Revision]()
		if err != nil {
			return web.Fail(err)
		}
		if len(h) == 0 || h[0].Version != f.Version {
			return web.Abort(409)
		}
		delete(s.history, k)
		return web.JSON([]release{})
	})
}

func (s *Sites) Preview(r *web.Request) *web.Response {
	return s.access(r, func(_ key, h []release) *web.Response {
		if len(h) == 0 {
			return web.Abort(404)
		}
		return web.Text(h[0].content).WithHeader("Content-Type", "text/html; charset=utf-8").WithHeader("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'").WithHeader("Referrer-Policy", "no-referrer").WithHeader("X-Content-Type-Options", "nosniff")
	})
}

var allowed = regexp.MustCompile("^(main|article|header|footer|section|aside|nav|div|span|h[1-6]|p|ul|ol|li|em|strong|b|i|pre|code|br|hr|blockquote|table|tr|th|td|thead|tbody|small|figure|figcaption|style|title)$")

func Document(input string) (string, bool) {
	var out strings.Builder
	out.WriteString(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`)
	z := parser.NewTokenizer(strings.NewReader(input))
	visible := false
	raw := ""
	for {
		kind := z.Next()
		if kind == parser.ErrorToken {
			break
		}
		t := z.Token()
		switch kind {
		case parser.StartTagToken, parser.SelfClosingTagToken:
			if t.Data == "script" || t.Data == "style" {
				raw = t.Data
			}
			if !allowed.MatchString(t.Data) {
				continue
			}
			if t.Data != "style" && t.Data != "title" {
				visible = true
			}
			out.WriteString("<" + t.Data)
			for _, a := range t.Attr {
				if a.Key == "style" || a.Key == "class" || a.Key == "id" {
					out.WriteString(" " + a.Key + "=\"" + html.EscapeString(a.Val) + "\"")
				}
			}
			out.WriteString(">")
		case parser.EndTagToken:
			raw = ""
			if allowed.MatchString(t.Data) {
				out.WriteString("</" + t.Data + ">")
			}
		case parser.TextToken:
			if raw == "script" {
				continue
			}
			if raw == "style" {
				out.WriteString(strings.ReplaceAll(t.Data, "<", "\\3c "))
			} else {
				out.WriteString(html.EscapeString(t.Data))
			}
		}
		if out.Len() > 1048576 {
			return "", false
		}
	}
	return out.String(), visible
}
