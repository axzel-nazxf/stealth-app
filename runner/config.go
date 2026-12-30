package runner

import (
	"context"
	"os"

	"go.laravel.com/config"

	"app/hosting"
)

func Configured(ctx context.Context) (Client, hosting.Origin, error) {
	dashboard := config.From(ctx).App.URL
	client, err := Connect(os.Getenv("STEALTH_RUNNER_URL"), os.Getenv("STEALTH_RUNNER_TOKEN"), dashboard, os.Getenv("STEALTH_RUNNER_CA_FILE"))
	if err != nil {
		return client, hosting.Origin{}, err
	}
	origin, err := hosting.ParsePrefixedOrigin(os.Getenv("STEALTH_APPLICATIONS_URL"), dashboard, os.Getenv("STEALTH_APPLICATIONS_HOST_PREFIX"))
	return client, origin, err
}
