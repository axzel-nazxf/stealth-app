package hosting

import (
	"net/url"
	"os"
	"slices"
	"strings"
)

func ValidSubdomain(label string) bool {
	if !dnsLabel.MatchString(label) {
		return false
	}
	for _, prefix := range []string{"site-", "app-", "route-", "xn--"} {
		if strings.HasPrefix(label, prefix) {
			return false
		}
	}
	// Exact production DNS records and common infrastructure names.
	if slices.Contains([]string{
		"admin", "ai", "api", "assets", "auth", "cdn", "code", "codex", "dashboard", "demo", "dsh", "files",
		"kasir", "learn", "mail", "nafi", "ns1", "ns2", "reel", "s3", "smp", "status", "www", "zcode",
	}, label) {
		return false
	}
	for reserved := range strings.SplitSeq(os.Getenv("STEALTH_RESERVED_SUBDOMAINS"), ",") {
		if strings.EqualFold(strings.TrimSpace(reserved), label) {
			return false
		}
	}
	return true
}

func (o Origin) NameForHost(host string) string {
	label, found := strings.CutSuffix(strings.ToLower(host), "."+o.domain)
	if !found || !ValidSubdomain(label) {
		return ""
	}
	return label
}

func (o Origin) SubdomainURL(label string) string {
	o.prefix = ""
	return o.SiteURL(label)
}

func (o Origin) SubdomainSuffix() string {
	u, _ := url.Parse(o.SubdomainURL("example"))
	return strings.TrimPrefix(u.Host, "example")
}
