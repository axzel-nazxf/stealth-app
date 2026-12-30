package domains

import "testing"

func TestDomainProof(t *testing.T) {
	if !valid("app.example.com") || !valid("shop.example.co.uk") {
		t.Fatal("valid public name rejected")
	}
	for _, name := range []string{"127.0.0.1", "localhost", "internal.invalid", "*.example.org", "http://example.com", "co.uk", "site.cherome.my.id", "nazxf.my.id"} {
		if valid(name) {
			t.Fatalf("accepted %s", name)
		}
	}
	if matches("abc", []string{"stealth-verification=abcd", "abc"}) || !matches("abc", []string{"other", "stealth-verification=abc"}) {
		t.Fatal("incorrect TXT verification")
	}
}
