# Optional hosting services

## Static publishing on loopback

Start with the disposable database and migrations in the [README](../README.md). Keep the dashboard at `http://127.0.0.1:8240`. Set `STEALTH_SITES_URL=http://localhost:8143` in the dashboard's `.env` and restart the dashboard. The dashboard and uploaded site code must have separate origins.

Create a dedicated database role once in the local container.

```sh
docker exec stealth-dev-db psql -U postgres -d stealth -v ON_ERROR_STOP=1 \
  -c 'CREATE ROLE site_reader LOGIN; GRANT SELECT ON published_site_assets, published_domain_routes, published_managed_subdomains TO site_reader;'
```

In a second terminal, run the reader from the repository root. The reader takes process environment variables directly.

```sh
APP_URL=http://127.0.0.1:8240 \
STEALTH_SITES_URL=http://localhost:8143 \
STEALTH_SITE_DATABASE_URL='postgres://site_reader@127.0.0.1:55432/stealth?sslmode=disable' \
go run ./cmd/site-server
```

Open a project, select **Deploy site** and choose a ZIP containing a built site with `index.html` at its root. Use **Open site** in a browser that resolves subdomains of localhost. The reader checks its database grants at startup. Keep other application tables inaccessible to this role.

## Backend applications

The optional [runner](../cmd/runner/main.go) executes uploaded workloads. Leave its settings empty for dashboard-only development. The runner needs a dedicated isolated host, a compatible Docker engine and gVisor, restricted workload networking, separate management and public ingress listeners, a pinned Node image and persistent runner state.

The dashboard uses `STEALTH_APPLICATIONS_URL` for the public workload origin and `STEALTH_RUNNER_URL` for the private management endpoint. Provision the shared secret out of band for `STEALTH_RUNNER_TOKEN` on the dashboard and `STEALTH_RUNNER_TOKEN_FILE` on the runner. Configure TLS with the runner's certificate and private key and give only the CA certificate to the dashboard via `STEALTH_RUNNER_CA_FILE`.

Keep the management interface private. Do not give workloads dashboard credentials or the Docker socket. Use separate registrable domains for the dashboard and untrusted hosted content in production. The local database and loopback instructions are for development only.
