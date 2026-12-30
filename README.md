# Stealth App

A self-hosted dashboard for managing projects, publishing static sites and handling support requests. Customers work in private project spaces. Administrators can review customers, services and tickets across the instance.

![Project view with static hosting, backend hosting and service definitions](docs/screenshots/project.png)

## What works

- Register with email and password, sign in and manage a personal workspace.
- Create, rename and delete projects. Track service definitions for each project.
- Publish, update and unpublish static ZIP bundles through a separately configured site reader. Single-page apps can fall back to `index.html`.
- Deploy Node.js applications, inspect logs and roll back a release when an isolated runner is configured.
- Open, reply to and resolve support tickets. Administrators can reopen tickets.
- Choose a named HTTPS address on an instance with managed subdomains configured.
- Keep files in private workspace storage. Configure the optional MySQL service for private tables, snapshots and scoped TLS client connections.
- Check application availability at `/status` and switch between light and dark themes.

The default installation runs the dashboard. Site publishing and backend execution require additional services. Managed MySQL needs a private socket connection. Social login and payment processing are unavailable. The source edition has its own home page and excludes the hosted site's promotional material.

<details>
<summary>More screenshots from a local installation</summary>

![Project list after creating a project](docs/screenshots/projects.png)
![Support inbox in dark mode](docs/screenshots/support.png)
![Stealth App home page](docs/screenshots/home.png)

</details>

## Stack

Laravel for Go, PostgreSQL, Inertia, React, TypeScript, Tailwind CSS and Vite Plus. Playwright covers browser workflows. Server-side rendering is optional.

## Run locally

Use Go 1.27, Node.js 26 with npm, Git and PostgreSQL 17. The commands below use Docker for a disposable development database. Run them in a POSIX shell on a trusted development machine.

```sh
git clone https://github.com/axzel-nazxf/stealth-app.git
cd stealth-app
cp .env.example .env
go mod download
npm ci
go run . key:generate
```

Start a local database if you do not already have one. This example enables passwordless access on the loopback interface for local development only. Anyone with access to the local port can connect. Use a dedicated authenticated database on shared machines.

```sh
docker run -d --rm --name stealth-dev-db \
  -p 127.0.0.1:55432:5432 -e POSTGRES_DB=stealth \
  -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine
until docker exec stealth-dev-db pg_isready -U postgres -d stealth; do sleep 1; done
```

For an existing PostgreSQL server, create an empty database and set `DATABASE_URL` in `.env` instead. Then run the following commands.

```sh
go run . migrate
npm run build
go run . serve --host 127.0.0.1 --port 8240
```

Open [the dashboard entry page](http://127.0.0.1:8240) and select **Create account**. New accounts receive the customer role. You can check [application health](http://127.0.0.1:8240/up) before registering. Stop the server with Ctrl+C. The example database is disposable and will be removed when its container stops.

## Configuration

The application reads [the example settings](.env.example) from your local `.env` copy. Process environment variables take precedence.

| Setting                                                         | Purpose                                                                                                                                   |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_NAME`, `APP_URL`                                           | Instance label and dashboard origin. Match the URL to the server port.                                                                    |
| `APP_KEY`                                                       | Unique application encryption key. Generate once per installation and keep it private.                                                    |
| `DATABASE_URL`                                                  | PostgreSQL connection for the dashboard.                                                                                                  |
| `SESSION_DRIVER`, `CACHE_STORE`, `QUEUE_CONNECTION`             | File sessions, in-memory cache and synchronous jobs for local use.                                                                        |
| `MAIL_MAILER`                                                   | The local log transport does not deliver email. Keep logs private.                                                                        |
| `INERTIA_SSR`                                                   | Set to true only with a running SSR process. Build with `npm run build:ssr`, then run `npm run ssr` separately.                           |
| `STEALTH_SITES_*`, `STEALTH_RUNNER_*`, `STEALTH_APPLICATIONS_*` | Optional hosting configuration. See [local hosting](docs/hosting.md) and [release operations](docs/implementation/hosting-operations.md). |

For a local admin, supply `ADMIN_EMAIL` and `ADMIN_PASSWORD` privately in your environment and run `go run . db:seed`. Use a fresh address. The seeder also creates a test user and can change an existing account's role without resetting its password. Use it only in a disposable development environment. Remove the seed credentials afterwards.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the development workflow, checks and browser tests. Please follow the [code of conduct](CODE_OF_CONDUCT.md). Report vulnerabilities using [SECURITY.md](SECURITY.md).

## License

Stealth App source is available under the [MIT license](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for dependencies, fonts and icons.
