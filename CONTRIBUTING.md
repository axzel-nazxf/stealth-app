# Contributing to Stealth App

Start with the [local setup](README.md#run-locally). For an existing checkout, update dependencies with `go mod download` and `npm ci` after pulling lockfile changes.

## Make a change

1. Check existing issues. Describe the problem before starting a large change.
2. Create a focused branch from `main`. Keep application code and its regression tests together.
3. Follow the surrounding Go and Inertia patterns. Keep authorization on the server and UI copy in English.
4. Format touched Go files with `gofmt -w` and frontend or documentation files with `npx prettier --write` followed by their paths.
5. Open a pull request explaining the behavior, tests and any configuration changes. Include anonymized screenshots for UI changes.

## Checks

Run the checks from the root. Go feature tests use a dedicated test database created alongside the configured one. Use a disposable local PostgreSQL account with permission to create databases.

```sh
go mod verify
go vet ./...
go test ./...
go build ./...
npm run check
npm run test:js
npm run build:ssr
```

For a browser smoke test, run the local application on the README port, install Chromium with `npx playwright install chromium`, then use its executable.

```sh
export STEALTH_TEST_URL=http://127.0.0.1:8240
export STEALTH_TEST_BROWSER_PATH="$(node -p "require('playwright').chromium.executablePath()")"
npx playwright test tests/browser --workers=1 --grep 'workspace projects|landing links'
```

The full suite creates accounts and projects. Run it only against a disposable loopback installation with [static publishing](docs/hosting.md) configured. Admin tests require `STEALTH_TEST_ADMIN_EMAIL` and `STEALTH_TEST_ADMIN_PASSWORD` matching local seed credentials. Runner tests need separate infrastructure and are opt-in.

## Submission hygiene

Never commit local configuration, credentials, session files, uploaded data or production captures. Preserve license notices and document the origin and redistribution terms of new assets. Contributions are submitted under the project's [MIT license](LICENSE). Report security issues [privately](SECURITY.md).
