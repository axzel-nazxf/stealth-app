package hosting

import (
	"context"
	"errors"
	"net"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"

	"go.laravel.com/config"
	"golang.org/x/net/publicsuffix"
)

func ConfiguredOrigin(ctx context.Context) (Origin, error) {
	return ParsePrefixedOrigin(os.Getenv("STEALTH_SITES_URL"), config.From(ctx).App.URL, os.Getenv("STEALTH_SITES_HOST_PREFIX"))
}

var siteKey = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)
var dnsLabel = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`)

type Origin struct {
	scheme string
	domain string
	port   string
	prefix string
}

func ParseOrigin(siteURL, appURL string) (Origin, error) {
	return ParsePrefixedOrigin(siteURL, appURL, "")
}

func ParsePrefixedOrigin(siteURL, appURL, prefix string) (Origin, error) {
	if prefix != "" && (len(prefix) > 20 || !strings.HasSuffix(prefix, "-") || !dnsLabel.MatchString(strings.TrimSuffix(prefix, "-"))) {
		return Origin{}, errors.New("the hosting label prefix must use lowercase DNS characters followed by a hyphen")
	}
	site, err := url.Parse(siteURL)
	if err != nil || site.User != nil || site.Host == "" || site.RawQuery != "" || site.ForceQuery || site.Fragment != "" || (site.Path != "" && site.Path != "/") {
		return Origin{}, errors.New("set STEALTH_SITES_URL to a site origin")
	}
	app, err := url.Parse(appURL)
	if err != nil || app.Hostname() == "" {
		return Origin{}, errors.New("set APP_URL to the dashboard origin")
	}
	domain := strings.ToLower(site.Hostname())
	if port := site.Port(); port != "" {
		number, err := strconv.Atoi(port)
		if err != nil || number < 1 || number > 65535 {
			return Origin{}, errors.New("the site origin has an invalid port")
		}
	}
	if domain == "localhost" {
		if address := net.ParseIP(app.Hostname()); address == nil || !address.IsLoopback() || (site.Scheme != "http" && site.Scheme != "https") {
			return Origin{}, errors.New("localhost sites require a dashboard on a loopback IP address")
		}
		return Origin{scheme: site.Scheme, domain: domain, port: site.Port(), prefix: prefix}, nil
	}
	if len(domain)+len(prefix) > 216 || site.Scheme != "https" || net.ParseIP(domain) != nil {
		return Origin{}, errors.New("the site origin requires a separate HTTPS domain")
	}
	for part := range strings.SplitSeq(domain, ".") {
		if !dnsLabel.MatchString(part) {
			return Origin{}, errors.New("the site origin hostname is invalid")
		}
	}
	siteDomain, siteErr := publicsuffix.EffectiveTLDPlusOne(domain)
	appHost := strings.ToLower(app.Hostname())
	appDomain, appErr := publicsuffix.EffectiveTLDPlusOne(appHost)
	appIP := net.ParseIP(appHost)
	localDashboard := os.Getenv("APP_ENV") == "local" && (appHost == "localhost" || (appIP != nil && appIP.IsLoopback()))
	if siteErr != nil || (!localDashboard && (appErr != nil || siteDomain == appDomain)) {
		return Origin{}, errors.New("the dashboard and published sites need separate registrable domains")
	}
	return Origin{scheme: site.Scheme, domain: domain, port: site.Port(), prefix: prefix}, nil
}

func (o Origin) SiteURL(key string) string {
	host := o.prefix + key + "." + o.domain
	if o.port != "" {
		host = net.JoinHostPort(host, o.port)
	}
	return (&url.URL{Scheme: o.scheme, Host: host, Path: "/"}).String()
}

func (o Origin) KeyForHost(host string) string {
	key, found := strings.CutSuffix(host, "."+o.domain)
	key, prefixed := strings.CutPrefix(key, o.prefix)
	if found && prefixed && siteKey.MatchString(key) {
		return key
	}
	return ""
}

func SiteKeys(value string) ([]string, error) {
	if value == "" {
		return nil, nil
	}
	keys := strings.Split(value, ",")
	for _, key := range keys {
		if !siteKey.MatchString(key) {
			return nil, errors.New("a provisioned site key is invalid")
		}
	}
	return keys, nil
}

func (o Origin) RouteURL(challenge string) string {
	o.prefix = "route-"
	return o.SiteURL(challenge)
}
