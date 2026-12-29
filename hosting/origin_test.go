package hosting

import "testing"

func TestLocalDashboardCanUseSeparatePublicSiteOrigin(t *testing.T) {
	t.Setenv("APP_ENV", "local")
	if _, err := ParseOrigin("https://sites.example.net", "http://127.0.0.1:8128"); err != nil {
		t.Fatal(err)
	}

	t.Setenv("APP_ENV", "production")
	if _, err := ParseOrigin("https://sites.example.net", "http://127.0.0.1:8128"); err == nil {
		t.Fatal("a non-local dashboard accepted a loopback origin")
	}
}

func TestSitesRequireSeparateOrigins(t *testing.T) {
	for _, example := range []struct{ sites, app string }{
		{"https://sites.example.com", "https://dashboard.example.com"},
		{"http://localhost:8143", "http://localhost:8142"},
		{"http://sites.example.net", "https://dashboard.example.com"},
		{"https://sites.example.net/uploads", "https://dashboard.example.com"},
	} {
		if _, err := ParseOrigin(example.sites, example.app); err == nil {
			t.Errorf("accepted %s for dashboard %s", example.sites, example.app)
		}
	}
	origin, err := ParseOrigin("http://localhost:8143", "http://127.0.0.1:8142")
	if err != nil {
		t.Fatal(err)
	}
	const key = "a1c01b1e-b321-4c10-8161-f68401c60121"
	if got := origin.SiteURL(key); got != "http://"+key+".localhost:8143/" {
		t.Errorf("unexpected site URL %q", got)
	}
	if got := origin.KeyForHost(key + ".localhost"); got != key {
		t.Errorf("unexpected site key %q", got)
	}
	if got := origin.KeyForHost(key + ".localhost.example.net"); got != "" {
		t.Errorf("accepted unrelated host %q", got)
	}
}
