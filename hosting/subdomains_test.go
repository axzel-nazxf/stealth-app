package hosting

import "testing"

func TestManagedSubdomainNames(t *testing.T) {
	t.Setenv("STEALTH_RESERVED_SUBDOMAINS", "future-edge, other-service")
	origin, err := ParsePrefixedOrigin("https://example.net", "https://example.org", "site-")
	if err != nil {
		t.Fatal(err)
	}
	for _, host := range []string{"ai.example.net", "future-edge.example.net", "site-foobar.example.net", "app-foo.example.net", "route-foo.example.net", "foo.bar.example.net", "foo.example.net.invalid", "-shop.example.net", "shop-.example.net"} {
		if label := origin.NameForHost(host); label != "" {
			t.Errorf("%q unexpectedly mapped to %q", host, label)
		}
	}
	if label := origin.NameForHost("Toko-Andi.Example.NET"); label != "toko-andi" {
		t.Fatalf("unexpected label %q", label)
	}
	if address := origin.SubdomainURL("toko-andi"); address != "https://toko-andi.example.net/" {
		t.Fatalf("unexpected address %q", address)
	}
}
