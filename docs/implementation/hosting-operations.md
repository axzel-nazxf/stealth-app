# Hosting operations

## Control plane and static reader

Keep the dashboard, PostgreSQL and Redis on the control-plane VPS. Bind Traefik to loopback when Cloudflare Tunnel is the only public ingress. Keep the existing Compose project name on an established installation so Compose continues to use its original volumes. Before a release, inventory containers, volumes, PostgreSQL databases and pending migrations. Back up the database to an approved off-site destination, then use `STEALTH_DEPLOY_STATIC=1 ./scripts/deploy.sh`.

The deploy script migrates before updating the application, starts the separate static reader and checks it over the Compose network. The reader starts with a dedicated PostgreSQL role. Its DSN goes into `deploy/site-reader.env` with mode 0600. Only the reader receives it. The reader accepts public GET and HEAD requests and accesses published assets through a single view.

For the first release before the DNS cutover, set `PUBLIC_URL=http://nazxf.my.id` and `PUBLIC_VERIFY_RESOLVE=nazxf.my.id:80:127.0.0.1` to verify the canonical host through local Traefik. After the cutover, check the public HTTPS origin and deploy a temporary project to verify the customer hostname.

Configure these settings in the control plane's private Compose environment.

| Setting                     | Value                                                       |
| --------------------------- | ----------------------------------------------------------- |
| `APP_URL`                   | Dashboard HTTPS origin                                      |
| `STEALTH_EDGE_BIND`         | `127.0.0.1` when using a same-host Tunnel                   |
| `STEALTH_SITES_URL`         | HTTPS origin on a separate registrable domain               |
| `STEALTH_SITES_HOST_PREFIX` | Optional label prefix ending with a hyphen                  |
| `STEALTH_SITES_ROUTER_RULE` | Traefik rule for the exact customer hostname pattern        |
| `STEALTH_SITES_KEYS`        | Optional comma-separated UUIDs with DNS already provisioned |

For a domain with an existing wildcard route, use exact proxied CNAME records for the prefixed UUIDs. Point those records to the Stealth Tunnel and verify TLS before adding their keys to the pool. First-level site names can use the existing Universal SSL certificate. [Cloudflare Universal SSL coverage](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/)

The application reserves each address permanently when it publishes a site for the first time. Unpublishing preserves that project's address. Deletion retires the address so its origin can never serve another account. Append pre-provisioned keys to extend the initial capacity. A dedicated wildcard domain can omit the pool once wildcard DNS and TLS are verified.

Before enabling password recovery email, configure a production mailer such as Resend with an approved sender and provider credential. The dashboard keeps signup and sign-in available while the log-only mailer displays an unavailable error for recovery requests.

## Named project addresses

Project address settings let a customer reserve a name under `cherome.my.id` for a static site or Node.js backend. The name uses the existing wildcard tunnel and certificate. The `stealth-named` Traefik router forwards first-level hosts to the site reader. Its priority leaves higher priority routes available for the registered applications and generated sites. The `published_managed_subdomains` view includes only routes with a published site or a registered backend. The runner checks that the backend release is available.

Reserve additional infrastructure names in `STEALTH_RESERVED_SUBDOMAINS` before assigning them in DNS. Existing named URLs remain reserved after the project is deleted, the address is removed or the owner chooses another name.

## Customer domains and HTTPS

In Domains, the customer creates a DNS TXT ownership record and connects a verified hostname to a published site or a backend project. Stealth assigns an HTTPS target under `route-<key>.cherome.my.id`. The wildcard tunnel must forward that host to Traefik. The static reader accepts it through the `stealth-routes` router and uses the read-only `published_domain_routes` view. The view requires the hostname and destination to belong to the same account. Unpublishing a static site or deleting its project disables the route.

The Domains page generates a Cloudflare Worker for the customer to deploy in the account that manages their domain. The customer adds their hostname to that Worker as a Custom Domain, which requests and renews its TLS certificate. The Worker forwards paths to the fixed Stealth target and preserves the customer hostname in same-origin redirects. Use **Check HTTPS** to verify the complete path. For a different TLS provider, use an HTTPS reverse proxy with the Stealth target as its upstream and preserve the upstream host.

The platform zones currently have no Cloudflare for SaaS entitlement. Automatic issuance on customer domains through the platform account requires enabling that service and supplying the billing information requested by Cloudflare. The customer-managed Worker flow is available independently. [Cloudflare Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

## MySQL client connections

The Connection tab in a private database creates a one-hour key for that database and the public IP address of the issuing browser. Read-only is the initial permission. Replacing or revoking a key invalidates it. The database gateway checks the key, address, owner and physical schema before each data command. A schema replacement requires a fresh key. The dashboard stores the key fingerprint and shows the key once.

The downloadable Node.js connector listens on `127.0.0.1:13306` on the customer's computer and carries MySQL messages over WebSocket TLS to `nazxf.my.id`. MySQL itself stays on its private Unix socket. The gateway supports text SELECT queries and single-row INSERT, UPDATE and DELETE when the key permits writing. Dashboard quotas and change tracking apply. Schema changes and snapshots remain in the dashboard. The hosted Node.js runner keeps its existing isolated network.

## Node.js execution

The production runner runs as a systemd service on the VPS. Install the signed gVisor `runsc` package and configure Docker's `runsc` runtime with the `systrap` platform. The runner refuses to start if that runtime is missing. Install `deploy/runner-workload-firewall.nft` and `deploy/runner-workload-firewall.service` before Docker starts, then enable that service. Install `deploy/stealth-runner.service`; the runner does not receive `CAP_SYS_ADMIN`. Keep the VPS, gVisor package and pinned Node.js 26 image patched. The runner service alone can access the host Docker Engine. Customer containers never receive the engine socket, host mounts or control-plane credentials.

Build `go build -trimpath -o stealth-runner ./cmd/runner` and install the binary under `/usr/local/bin`. The service reads a mode-0600 environment file, management token and TLS private key. It binds its management API and public ingress to `172.30.0.1`, the private `stealth-edge` Docker bridge. Management uses HTTPS with a local CA certificate mounted read-only into the app container. Traefik forwards `app-<project-uuid>.cherome.my.id` to the runner's public listener. The hostname uses the same customer origin domain as static sites and remains separate from the dashboard's registrable domain.

Each customer workload uses gVisor, UID 1000, all capabilities dropped, no privilege escalation, a read-only root, an 8 MiB temporary filesystem, 192 MiB RAM, one-quarter CPU, 32 processes and bounded log retention. The runner allows eight applications on this VPS. Build checks use `network=none`. Each production release receives a separate `--internal` bridge from `10.254.0.0/16`, with no default route or connection to another release. The host nftables service drops new inbound packets from that address range while allowing established replies. The proxy connects directly to the selected release's private address. Its management API and public ingress stay bound to `172.30.0.1` on `stealth-edge`. The host-shared design keeps the trusted runner service and Docker daemon in this VPS.

Upload a ZIP up to 256 KiB with one UTF-8 `server.cjs` entry up to 96 KiB. Use the Node.js standard library, listen on `0.0.0.0:8080` and return a 2xx from `GET /healthz`. Package installation, outbound connections, persistent application disks, WebSockets and live streaming are unavailable. One mutation runs at a time. A failed check preserves the active release. Rollback rechecks the previous release before switching traffic. The previous container stops after cutover, and releases beyond the newest two are removed. A stopped production process is shown in the dashboard and is not restarted in a loop. Deleting a project removes its containers and private network.

## Public GitHub imports and domain checks

The static and Node deployment dialogs accept a public GitHub repository, branch and optional folder. Each manual deployment fetches a fresh ZIP from `codeload.github.com`. The app rejects redirects, limits the download to 8 MiB and checks the resulting archive with the same validators as a file upload. Point static imports at a ready-to-publish directory with `index.html`. Supported files including JSON and text become public. Node imports take only `server.cjs`. There is no dependency installation, branch watcher or GitHub token.

A customer may add up to five hostname checks under Domains. The dashboard generates a unique TXT value for each check. Verification looks for that exact value at `_stealth.<hostname>` and records the time of a match. Another check clears that timestamp if verification fails. Treat this as a point-in-time DNS check only. Customers still use the managed hostnames. Routing and certificate issuance for external domains remain disabled.

## Private MySQL

Compose starts the pinned MySQL 8.4 image with networking disabled, a 512 MiB memory limit, one CPU and persistent volume `mysql-data`. The app mounts the separate socket volume read-only at `/run/private-mysql`. The private client password rotates at server startup. Only the trusted application connects to the workspace data. Customer workloads, the site reader and SSR do not mount the socket. Never attach this socket to customer code or expose the service on port 3306.

Check `docker compose --env-file deploy/.env ps mysql` and Admin → Infrastructure. The `stealth.workspaces` catalog maps owner IDs and creation times to logical IDs, random physical schemas, revisions and snapshots. Each workspace allows two databases, with up to 12 tables, 5,000 rows and 4 MiB of logical content in total including snapshots. The server limit is 64 databases. These are initial server limits independent of draft subscription pricing. SQL reads use a restricted SELECT grammar with bound filter values. Writes go through typed tables or CSV import. Schema changes create replacement databases before updating the manifest. Investigate any logged schema cleanup warning against the current manifest before removing orphaned schemas.

## Backup and recovery

Run `scripts/backup-hosting.sh database RECIPIENTS /mounted/offsite/stealth-YYYYMMDD.age`, `scripts/backup-hosting.sh mysql RECIPIENTS /mounted/offsite/mysql-YYYYMMDD.age` and `scripts/backup-hosting.sh runner RECIPIENTS /mounted/offsite/runner-YYYYMMDD.age` on the VPS. The recipient list contains public age recipients. Keep decryption identities separately. Use an approved off-site mount and schedule encrypted backups to meet the agreed recovery objectives. Monitor job success and retain more than one generation. Database backups include users, workspace metadata and published static assets. Runner backups contain application state and source for active and prior releases. Back up the application key, environment files, TLS private keys and Tunnel credential through the infrastructure secret store.

For a restore drill, create a new empty PostgreSQL database. Pipe `age -d -i IDENTITY backup.age` to `pg_restore --single-transaction --exit-on-error --no-owner --no-acl --dbname RESTORE_DB`. Recreate the reader grant if testing against the restored database. Verify application auth, projects, site view access and public smoke tests before changing traffic. Replace the old allocation pool with fresh keys after a point-in-time restore so addresses allocated after the backup can't be assigned again. Published sites in the restored snapshot keep their original addresses.

Restore the matching `mysql.age` into a fresh, isolated MySQL instance initialized with `scripts/start-mysql.sh`. Use `age -d -i IDENTITY mysql.age | docker exec -i -u root RESTORE_CONTAINER mysql -uroot --socket=/run/mysqld/mysql.sock --binary-mode` with pipeline failure handling enabled. The dump contains the catalog and explicit customer schemas. It excludes server accounts and credentials. Compare the catalog to the restored PostgreSQL users and verify example rows with the dashboard before connecting traffic. The three components are separate snapshots taken in sequence.

Restore an encrypted runner snapshot as `applications.json` with mode 0600 in the state directory of a stopped runner. Install the approved gVisor runtime and Node.js image first. The runner recreates missing containers from the backed-up sources and preserves application keys, active release numbers and rollback history. Confirm the previous release and production health before reconnecting traffic.

## Private workspace files

The dashboard stores private file bytes in PostgreSQL `workspace_files`. The `workspace_storage` row holds the owner's current catalog and revision. Both tables are separate from the public site reader view. One transaction checks the revision and quotas, updates the catalog and removes unreferenced bytes. Copies share bytes and count separately against the quota. Each personal workspace has an initial allowance of 64 MiB, 500 entries and 20 buckets. Each upload accepts up to 50 files totaling 8 MiB. The shared application limit is 4 GiB of logical file data. Allow additional disk space for PostgreSQL overhead, WAL and backups. Admin Infrastructure displays the total allocation.

Downloads require a customer session and a matching owner. Responses are private attachments. Preview files stay in the browser unless the customer explicitly selects files for upload to private storage. No public bucket endpoint, S3 key or public sharing feature is enabled.

## Daily encrypted snapshots

The VPS uses `stealth-backup.timer` to run the backup service at 19:15 UTC each day. Its local destination is `/var/backups/stealth/daily`. The MySQL, PostgreSQL and runner parts of each successful run appear together in a UTC timestamped directory. Seven completed sets are retained. The timer catches up after downtime. Check `systemctl list-timers stealth-backup.timer`, `systemctl show stealth-backup.service -p Result` and `journalctl -u stealth-backup.service` after installation or host maintenance.

The service uses the existing public recipients file at `/root/.stealth-secrets/backup-recipients`. It reads PostgreSQL and MySQL from their named containers and the runner state from the host. It does not need the recovery identity. To install updates on this host, run the following commands from the release tree.

```sh
install -d -m 700 /usr/local/lib/stealth-backup/scripts /var/backups/stealth
install -m 700 scripts/backup-hosting.sh scripts/backup-rotation.sh /usr/local/lib/stealth-backup/scripts/
install -m 644 scripts/stealth-backup.service scripts/stealth-backup.timer /etc/systemd/system/
systemctl daemon-reload
systemctl start stealth-backup.service
systemctl enable --now stealth-backup.timer
```

The rotation script refuses to start with less than 10 GiB available. Confirm both `STEALTH_BACKUP_POSTGRES_CONTAINER` and `STEALTH_BACKUP_MYSQL_CONTAINER` (default `stealth-mysql-1`) after any Compose project change. For a mounted off-site destination set `STEALTH_BACKUP_DIR` in a service override, grant that directory through `ReadWritePaths` and use `RequiresMountsFor` with the approved mount. Confirm the mount is present before writing. Keep an independent copy of the recovery identity under the owner's control. A local backup alone cannot recover from loss of this VPS.
