# Implementation progress

## Hosting and domain regression fixes — 2026-12-31

The project address form carries the revision captured when the dialog opened. The server rejects stale edits and removals, and changing the address advances the project revision. A stale project removal therefore also preserves a newly assigned hostname.

An explicitly rejected deployment frees its reservation when the runner confirms the application is empty. The reservation survives ambiguous transport failures and preserved runner state. The DNS verifier distinguishes a failed lookup from a successful check that did not find ownership. A temporary lookup error preserves verification and the existing route. Users can disconnect an attached route while its destination is unpublished.

Connection status compares the key's recorded MySQL schema to the current manifest. After a schema change, the dashboard marks the old key inactive and offers a replacement. The key's scope, IP check and expiration still apply.

Go tests and vet, TypeScript, JavaScript tests, client and SSR builds, standalone lint and Prettier passed. Targeted browser and MySQL 8.4 probes confirmed that the new subdomain survives a stale confirmation, a disconnected domain stays offline after republishing and a replaced schema invalidates the old key in both the client and dashboard. Go tests simulated a busy runner and a temporary DNS failure. Fourteen browser scenarios passed on the first run and the public GitHub import scenario passed in a separate run after the signup rate limit reset. The isolated Node.js lifecycle scenario was skipped.

The application and SSR release completed at 01:42 UTC. Production returned HTTP 200, the public browser smoke checks found no errors and served assets matched the build. The runner remained reachable with one workload assigned. Vite Plus could not start its formatter on this host. Its compatibility run reported formatting differences, and Prettier and standalone lint passed.

## Named project addresses — 2026-12-30

Customers can open a project, choose **Project address**, and select a unique first-level subdomain under `cherome.my.id`. The address can be reserved while a project is in draft. It begins serving the selected static site or Node.js backend when the release is live. The existing DNS wildcard and certificate provide HTTPS. The dashboard offers a public link and a copy action, plus controls to edit or remove the address.

PostgreSQL enforces uniqueness across accounts. Only the project owner can make changes. A collision rolls back the save and preserves the prior address. Renaming the address, removing it or deleting the project permanently retires the old name. The site reader has read access to the public route view and continues serving the generated project addresses. The reserved list includes the existing infrastructure hostnames, and reserved prefixes protect generated addresses.

Go tests, vet, TypeScript, both frontend builds, JavaScript tests, Prettier and standalone lint passed. The native Vite Plus formatter could not start. The compatibility run reported its formatting differences. Three Playwright scenarios passed, including the named address lifecycle, eight width and theme combinations, external domain verification and public navigation.

The production migration and deployment finished at 22:22 UTC. The Projects stylesheet changed from `WorkspaceProjects-CZZH81PT.css` to `WorkspaceProjects-Do6jfd72.css` and its public bytes matched the tested build. Browser smoke checks returned no errors. A temporary named HTTPS address served a static site and then handled a POST with a query string on a live Node.js backend. The generated site address still served the static release. Renaming and retirement each returned HTTP 404 on the previous address. The temporary account, project and workload were removed.

## Customer domain routes and MySQL connections — 2026-12-30

Stealth links each DNS-verified hostname to a static site or backend in the same customer's workspace. Customers can view the HTTPS target, copy the generated Cloudflare Worker, check the custom hostname's HTTPS path and disconnect the route. Cloudflare for SaaS rejected requests for both platform zones because no quota was allocated. The customer-managed Worker covers TLS when the customer can manage their domain through Cloudflare.

The MySQL Connection tab issues a revocable one-hour key tied to the database and issuing IP address. The download opens a local port for MySQL clients and encrypts the connection to Stealth. Text SELECT and optional single-row INSERT, UPDATE and DELETE use the existing validation, quotas and revision checks. Hosted Node.js releases still run on their isolated networks.

- Verified read-only denial, single-row writes, scoped reads and revocation using the actual MySQL 8.4 command-line client on the isolated stack.
- Verified keyboard controls, key issuance and revocation, Worker setup, staged HTTPS checks and 16 combinations of widths and themes. Three existing Playwright scenarios and Go tests, vet, TypeScript, both frontend builds, JavaScript tests and Prettier passed. Standalone lint reported zero diagnostics. The Vite Plus formatter hit the existing compatibility issue and listed formatting differences through its compatibility run.
- Deployed the application, SSR and published-site reader after applying the customer connections migration. The public site and health endpoint returned HTTP 200. Browser smoke checks found no errors. The dashboard stylesheet changed from `Overview-t8ZPKLvn.css` to `Overview-BnLP8sXL.css`.
- On production, the official MySQL client read a temporary private table through the TLS connector, and the revoked key failed on the next connection. An HTTPS address under `cherome.my.id` served a temporary site with trusted TLS, returned its expected route proof and returned HTTP 404 after disconnect. The temporary account, route and database were removed. The customer hostname flow still requires a hostname attached to a Worker in the account that controls its DNS.

- A separate production smoke test sent a POST request with a query string through the HTTPS alias to a temporary Node.js backend. The response and route proof matched. Disconnect returned HTTP 404, and project deletion removed the workload.

## Dashboard workflows and visual review — 2026-12-30

The workspace uses the original Stealth mark, a responsive project directory and a shared resource summary. Project name and ID searches, hosting filters and sort order run before pagination. Grid and table preferences last for the browser session. The overview links each recent change to its project. Account settings let customers and administrators change their own display name. The update accepts no role or email changes.

MySQL and Storage show capacity against their limits. Domains has individual TXT copy actions with a selection fallback. Activity Logs filters the latest 30 workspace changes and exports the matching rows to CSV. Monitoring checks the browser’s connection to the platform health endpoint every 15 seconds while visible, with a pause control and a rolling 20-check history in memory. Hosted backend traffic is reported separately. The admin console shows the open ticket count, runner capacity and seven UTC days of customer registrations and surviving projects created per day.

### Verification

- The browser review covered 33 public, customer, admin and access states at 320, 390, 768, 1280, 1440 and 1920 pixels in light and dark mode. The 396 combinations had no horizontal page overflow or unexpected console errors. The two cross-role checks returned 403. The missing page returned 404. Additional captures covered new accounts and the overview before a first project.
- Go tests and vet, TypeScript, both builds, seven JavaScript tests and Prettier passed. Native `vp check` could not start its formatter on this VPS. The compatibility run listed 136 formatting differences. Standalone lint found no diagnostics across 100 files.
- Fourteen browser scenarios passed, including the project directory, keyboard page selection, name persistence, event filtering and download, a failed platform sample, TXT copy, real MySQL restore, storage conflict handling, public GitHub publishing and keyboard and touch navigation on the landing page. The optional live Node.js deployment scenario was skipped because the production service holds the runner engine lock.
- After resolving competing styles for the MySQL and Storage meters, a second pass checked 96 layouts across eight customer screens, including grid column counts and clipping. Three targeted browser flows for private files, MySQL and dashboard interactions also passed again.
- The local encrypted three-part backup completed at 13:04 UTC. `./scripts/deploy.sh` completed with no pending migrations. The public check retried twice during the switch, then returned HTTP 200. All 22 CSS, JavaScript and font files matched the tested build byte for byte. Dashboard CSS changed from `Overview-eJgIViZl.css` to `Overview-t8ZPKLvn.css`. Shared CSS remained `app-CmzbIyA8.css`. MySQL and the application were healthy, the runner reported eight slots and the public browser checks returned no errors.

The dashboard does not enable customer workload access to MySQL, private repositories, automatic GitHub builds, custom-domain routing, mail delivery or payments. Off-site backup storage remains deferred.

## MySQL and GitHub release — 2026-12-30

[Stealth](https://nazxf.my.id) serves the private MySQL, GitHub import and domain checks release. The first deployment applied `2026_12_30_000012_create_domain_checks` and stopped during SSR recreation. The previous SSR service was restarted, then `./scripts/deploy.sh` completed with no pending migrations. Two initial public probes returned 404 during the switch. The retry, landing page and health checks returned 200. The shared stylesheet stayed at `app-CmzbIyA8.css`. The page stylesheets changed from `Databases-4G6ChUHx.css` to `Databases-wXR-WQYI.css` and from `Overview-DNpXWoJ0.css` to `Overview-eJgIViZl.css`. All 22 checked production assets matched local output. Chromium confirmed public pages and signed-out redirects with no browser errors. An unauthenticated catalog request redirected and the app UID connected successfully through the read-only socket mount. MySQL networking is disabled.

The customer Databases page defaults to shared MySQL 8.4.13 with actual InnoDB tables, CSV import and export, SQL export, a restricted read-only SELECT editor and manual snapshots. The browser preview is separate. Each personal workspace starts with two private databases, 12 tables, 5,000 rows and 4 MiB including snapshots. The server supports up to 64 databases. Only the dashboard connects. Admin Infrastructure shows the version, count and aggregate usage. See [hosting operations](hosting-operations.md#private-mysql) for server and restore details.

Project deployment dialogs now accept public GitHub branches and folders in addition to ZIP files. Static deployments need built files. The Node importer selects only `server.cjs`. Customers can generate and check a DNS TXT record in Domains. Successful verification records a timestamp. Customer-domain traffic routing and certificate issuance remain separate work.

### Release verification

- Go tests, vet, TypeScript, both frontend builds and seven JavaScript tests passed. Native `vp check` could not start the formatter on this VPS. Its compatibility run reported 134 formatting differences. Prettier passed and standalone lint reported no diagnostics across 99 files.
- Thirteen Playwright scenarios passed, including keyboard controls, the existing browser preview, real MySQL workflows, domain check creation and removal, and deployment from a public GitHub branch to the isolated site reader. The optional Node workload scenario was skipped because the production runner owns the engine. Static publishing and unpublishing were tested locally. A unit test checked Node archive selection. The TXT test covered exact matches and mismatches with fixture records. No customer DNS changes were made.
- Eighteen page and access states at 320, 390, 768, 1280, 1440 and 1920 pixels in both themes passed 216 layout checks. Cross-role access returned 403. Four isolated accounts using identical database and table names received the correct results for all 40 owner queries. The server rejected 40 foreign database IDs. The local 95th percentile was 62 ms in this short query test.
- An encrypted test dump restored into a fresh MySQL server without networking. The catalog, total stock, text, DATE and BOOLEAN values matched. Stale updates were rejected. The production job created a full encrypted MySQL, PostgreSQL and runner set at 12:45 UTC. Both databases restored into separate temporary containers and the runner snapshot parsed with zero workloads. No customer MySQL databases were present at the time of that production check. A failure simulation preserved the preceding sets. Successful rotation retained seven sets and a separate manual archive. Evidence is in `stealth-mysql-20261230.zip`.

Dedicated instances, database connections from hosted workloads, private GitHub access, automatic builds and webhooks, custom-domain routing, outbound mail, verified billing and sustained production capacity tests remain open. The owner deferred a second backup location. The following sections are historical release checkpoints.

## Storage and local backups — 2026-12-30

[Stealth](https://nazxf.my.id) now serves private file storage for each customer’s personal workspace. Files are available across sign-ins. The separate browser preview keeps its data on the current device. The initial limits are 64 MiB, 20 buckets and 500 entries per workspace, 8 MiB and 50 files per upload, and 4 GiB of logical data across workspaces. Admin Infrastructure reports aggregate usage. Downloads require the owning customer session. See [hosting operations](hosting-operations.md#private-workspace-files) for storage and recovery procedures.

The deployment applied `2026_12_30_000011_create_workspace_storage`. Two public checks returned 404 during container replacement. The retry and health check returned 200. The stylesheet changed from `app-8kaGuS9b.css` to `app-CmzbIyA8.css`. Nineteen production assets matched the local build byte for byte. Chromium loaded the landing page, authentication pages and status, refreshed status and confirmed both signed-out dashboard redirects without browser errors. The private runner reported eight free slots.

### Verification and recovery

- Go tests, vet, TypeScript, the client and SSR builds and seven JavaScript tests passed. Native `vp check` could not start formatting on the VPS. The compatibility run reported 132 formatting differences. Standalone lint reported no diagnostics across 97 files. The project uses Prettier for formatting.
- Ten local Playwright scenarios passed, including keyboard controls, cross-browser file access, preview separation and session invalidation. The optional live Node deployment scenario was skipped because production owns the runner. Fourteen page and access states passed layout checks in two themes at widths of 320, 390, 768, 1280, 1440 and 1920 pixels. Both cross-role page requests returned 403.
- The local read test completed 156 requests at concurrency 1, 4 and 8. A separate run used four accounts with identical file names and distinct 256 KiB contents. All 192 checks passed, including 48 byte comparisons for owners and 48 cross-account requests that correctly returned 404. These short loopback runs do not establish production capacity.
- The active timer schedules encrypted PostgreSQL and runner snapshots daily at 19:15 UTC (02:15 Jakarta time), retaining seven complete pairs on this VPS. A simulated failure preserved the prior pairs. Both pre- and post-migration database snapshots restored in isolated containers. The latest restore included the two new tables. Runner snapshots decrypted and parsed with zero workloads. A separate test database restore preserved file contents.

Evidence is in `stealth-storage-20261230.zip`. Earlier checkpoints below describe their respective release dates. The private beta still needs independent off-site backup and key custody, billing, sustained workload tests and a release review. Managed MySQL, repository deployment, custom domain verification and external mail delivery remain open. Public sharing and an S3 API are outside this private file release.

## Backend operations release — 2026-12-30

[Stealth](https://nazxf.my.id) serves the [backend operations and account security release](#2026-12-30--backend-operations-and-account-security). The production runner was updated while no customer workloads were present. Its private HTTPS endpoint reported eight available application slots to the new app container. The deployment found no pending migrations. Two initial public checks returned 404 during the switch. The retry returned 200, and the shared stylesheet changed from `app-BU2vIo8m.css` to `app-8kaGuS9b.css`.

Public health returned 200. Seventeen served CSS, JavaScript and font files matched the local build byte for byte. Chromium checked the landing page, login, signup, password recovery page, public status and signed-out dashboard redirects without browser errors. Authenticated checks ran locally with isolated test accounts. The final pass repeated 120 layout checks on ten changed pages and exercised keyboard refresh, search, preview disclosure and password dialogs. Evidence is in `stealth-verifikasi-20261230.zip`.

## Production checkpoint — 2026-12-29

Production is live at [nazxf.my.id](https://nazxf.my.id). The 2026-12-29 customer preview deploy completed with no pending migrations; app and SSR are running, and the worker restarted. Public HTTPS checks returned 200 for `/`, `/login`, `/status`, `/up`, and the page stylesheets `Storage-BBkJnydV.css`, `Databases-CixT2kbf.css` and `Observe-DcG_5uDn.css`. The shared `app-xZSeEAyv.css` hash stayed the same because these preview styles are page scoped. The original landing page and authentication shell remain in place. No demo records are seeded into production. MFA remains off per the owner's release instruction.

### Available

- Customers can register with email and password, sign in, create and manage projects, and publish static ZIP deployments. Static hosting uses the read-only site reader at `https://cherome.my.id`; the active customer hostname pattern is `site-<uuid>.cherome.my.id`. Existing browser tests passed publish, update, unpublish, client-side routing and asset delivery. The current production database has no published customer sites, so an unassigned site hostname correctly returns 404.
- Node.js backend hosting runs on this same VPS through gVisor `runsc`. A real Node.js app passed deployment, public HTTPS access, logs, update, syntax and health failures, rollback, project deletion and cross-account denial in the isolated browser acceptance run. Workloads use separate internal Docker networks with no default route, run as UID 1000, have a read-only root, resource limits and no host mounts, Docker socket or control-plane credentials. The host firewall blocks new workload-to-host connections. The runner and firewall services are active and enabled.
- Admin login redirects, role-specific routes and server-side role checks were browser and feature tested. Admin data is read from PostgreSQL. Social sign-in and SSO buttons are now disabled with an explicit message because no providers are configured; email and password remain available.

### Not ready

- Password recovery returns an unavailable message until a mail provider is configured.
- `najo.id` is not present in the Cloudflare account available to this VPS token. Customer sites continue to use the active `cherome.my.id` zone. Moving them to `najo.id` requires adding and delegating that zone first.
- The encrypted PostgreSQL backup at `/var/backups/stealth/before-runsc-20261229T131507Z.age` was restored successfully into a disposable database, but backups are still local to the VPS. An approved off-site destination and independent recovery-key custody are not configured.
- Production Billing, managed databases and storage, custom-domain verification, and telemetry integrations remain unavailable. The customer Storage and Databases destinations below are browser-local previews only.

### Customer browser-preview pages — 2026-12-29

Finished the customer Storage, Databases, Monitoring, Notifications and Activity Logs destinations as browser-local previews. Navigation labels these five pages `Browser preview`; their status text explains the local scope. Storage supports bucket and folder creation, file upload and download, previews, search, rename, copy, move and delete. Databases supports a local table browser, CSV transfers, snapshots and read-only SQL queries in a browser worker. Monitoring offers explicitly opt-in sample services, local charts and alert controls. Notifications supports local preferences, read and archive actions, and Activity Logs records preview actions and exports filtered entries.

Preview records stay in the current browser profile and are scoped to the signed-in account and personal preview. These pages do not provision storage, MySQL or telemetry, contact external services, or store credentials. Clearing browser site data removes the preview. Billing remains unavailable and was left unchanged.

Deployed with `./scripts/deploy.sh`; app and worker became healthy with no pending migrations. The script verified HTTP 200 and `app-xZSeEAyv.css`. Follow-up public checks also returned HTTP 200 for the three page-specific CSS assets listed above and the landing, login, status and health routes.

Chromium exercised the five routes, storage persistence and file actions, database creation and SELECT queries, sample monitoring, notification preferences and activity exports. The responsive/theme pass covered widths 320, 390, 768, 1280, 1440 and 1920 px in light and dark themes with no overflow. Keyboard checks covered the mobile menu with Enter and Escape. Landing, login and status smoke checks passed. Screenshots from the local run are in `/tmp/stealth-local-tools-evidence`.

TypeScript, seven JavaScript tests, Go tests and vet, changed-file lint through the installed Oxlint binary, Prettier, and client and SSR builds passed. `npx vp check` could not start its native formatter or linter on this host. Two browser workflows passed, and the customer navigation route check passed. The broader browser file's static-hosting workflow could not find its required `Deploy site` control because the isolated test instance has no static-hosting fixture configured; that workflow is outside these five preview pages.

### Verification

After deployment, Chromium loaded the landing page, sign-in, registration, password recovery, an invalid reset link, status and health pages over public HTTPS. All returned 200 with no browser errors. All six frontend pages loaded the updated stylesheet. The health probe does not use the frontend. During the switch, the deployment script retried two HTTP 404 responses before reaching HTTP 200.

The latest audit used isolated accounts for authenticated tests. The earlier isolated Node.js lifecycle and sign-up accessibility checks remain historical results. See the production page audit below for this run's coverage and limitations.

## Production admin inventory and support

The Admin Overview reads current customer, project, published static site and backend project totals from PostgreSQL. Customers shows registered customer rows with project counts. Services lists each real project, its owner, published static release state and whether a backend workload record exists. Access remains restricted server-side to the Admin role. Admin pages do not require MFA under the owner's release instruction.

Customer and Admin Support now use persisted PostgreSQL tickets and messages. Customers can create and resolve their own tickets. Admins can review, reply, resolve and reopen all tickets. Every customer query is constrained by the signed-in user, admin actions use the Admin role, updates lock the ticket row and reject stale versions, ticket creation is rate limited, and secret-like strings are rejected. Ticket ownership and messages survive app and worker restarts. No browser preview or demo records feed these pages.

An encrypted PostgreSQL backup was created before applying the support migration. All Go tests and `go vet ./...` passed against an isolated PostgreSQL container. TypeScript, the frontend build and Prettier passed. Local Chromium passed the support lifecycle and private-account flow, plus both role navigation passes with both themes at the five required widths. The broader browser file's static publish scenario could not run on the isolated app because that test instance had no configured static hosting origin. Existing live static hosting evidence remains in the VPS hosting section below. Vite Plus check still exits 132 before analysis starts.

Deployed to [nazxf.my.id](https://nazxf.my.id) with `./scripts/deploy.sh`. The two additive Support migrations applied and the app and worker became healthy. The public root returned HTTP 200 and the dashboard stylesheet changed from `WorkspaceProjects--GLSQNMa.css` to `WorkspaceProjects-CBCZJtWY.css`.

Read-only Chromium verification signed in with each production role, checked all 10 Admin and 12 Customer destinations, role-specific redirects, and HTTP 403 on the opposite role. It opened Admin Overview, Customers and Services and both Support inboxes. There were no page errors, MFA prompts or demo controls. Customer Support returned the persisted empty state. Support creation and the reply, resolve and cross-account denial flow passed against the isolated PostgreSQL browser instance.

## Admin pages without MFA gate

Deployed the change to https://nazxf.my.id with `./scripts/deploy.sh`; the app and worker became healthy, migrations had nothing pending, and the public page returned HTTP 200. Updated AGENTS.md so every application change is deployed to the live site without waiting for another request.

Admin destinations now open for signed-in administrators without an MFA requirement label. The pages keep their server-side role check and still show what production integration each operational area is awaiting. The dashboard header no longer displays an `MFA required` status, and the availability panel is labeled `Availability` for both roles. Feature and browser test expectations were updated to match.

## Production dashboard navigation

Signed-in visitors to the login, registration and password recovery entry points return to the dashboard assigned to their role. An administrator opening the login page in a second tab now returns to `/admin`. Customer and Admin pages enforce their roles on the server and mark protected responses private and non-cacheable.

Restored all 12 Customer and 10 Admin navigation destinations documented in the [dashboard audit](../design/dashboard-redesign-audit.md). Customer Overview lists recent projects, Projects retains its existing management and hosting controls, Deployments and Domains show the signed-in customer's current static publications, and Settings shows the current account and appearance control. Other Customer sections show their availability and prerequisites. Admin destinations use server-side role checks and show real production records or their concrete integration prerequisite. The release neither seeds demo accounts nor loads browser preview data into these pages.

Local Chromium passed all 22 destinations, keyboard navigation, both themes at 390, 768, 1280, 1440 and 1920 px, public and authentication smoke checks, project management and static publish, update and unpublish. Go tests verify the redirects, both role boundaries and the ownership of the published site lists. Go vet, seven JavaScript tests, TypeScript, Prettier for changed files, and the client and SSR builds passed. Vite Plus check exited with status 132 before analysis. The runtime-specific Node.js browser scenario requires a local runner and was skipped in this pass.

The VPS release applied with no pending migrations after an encrypted pre-release PostgreSQL backup. The browser checked the 22 destinations with the production accounts, role-specific login redirects, HTTP 403 across roles and the existing project. The dashboard stylesheet changed from `WorkspaceProjects-CX50_JMe.css` to `WorkspaceProjects--GLSQNMa.css`. Home, login, signup, password recovery, status, health and the dashboard stylesheet returned HTTP 200 over public HTTPS.

## VPS hosting release

Audited the working-tree snapshot, Docker host and Cloudflare account before starting the release. The host had no existing Stealth containers or volumes. The previous public dashboard returned HTTP 530 with Cloudflare Tunnel error 1033. The release uses a dedicated Tunnel and exact customer-site DNS records on `cherome.my.id`. Existing wildcard records and other named services retain their routes.

The Compose static reader uses a read-only container and a dedicated PostgreSQL login. Static projects use permanent address reservations when operating with a limited DNS pool. The address is retired when a project is deleted. Backend hosting adds a Node.js ZIP workflow for an isolated Linux runner. It performs syntax and HTTP health checks, keeps the current release live during failed updates, retains one rollback release, exposes owner-only logs and removes containers on project deletion. The dashboard marks backend hosting unavailable whenever the runner is disabled.

The browser tests on this VPS used an isolated PostgreSQL database and loopback-only listeners. Chromium checked the public and authentication pages, signup, project ownership, keyboard controls and light and dark layouts at 390, 768, 1280, 1440 and 1920 px. A React/Vite build was uploaded, updated and unpublished. A real Node.js HTTP application was deployed, updated, rejected for syntax and health check failures, rolled back and removed. At this earlier checkpoint the production runner was still pending.

The Node.js isolation test at this earlier checkpoint confirmed UID 1000, a private workload network, a read-only root, and no engine socket or dashboard credentials. The encrypted runner restore recreated both releases after their containers were removed, served the restored active release at the same URL, rolled back successfully and removed both containers.

The public release is live at [nazxf.my.id](https://nazxf.my.id). The VPS first applied 16 migrations, and this release added two, for 18 total. The public landing, login, signup, password recovery page, status, health and compiled stylesheet returned HTTP 200 over HTTPS. HTTP redirected to HTTPS. The stylesheet was `app-DdRKtLRV.css`. Chromium signed up, created a project, published HTML and CSS to an exact `site-<uuid>.cherome.my.id` hostname, published an update at the same URL, unpublished and confirmed HTTP 404. It also checked project deletion, cookie separation and zero uncaught page errors. The smoke test retired one site address. Sixteen addresses remained in the initial pool.

An encrypted PostgreSQL backup was restored into a disposable database. All 17 application tables and the published-assets view were present. The reader role could select from the publication view and had no access to the users table. The backup currently resides on the VPS. An approved off-site destination and independent recovery-key custody are still needed.

Go tests and vet, seven JavaScript tests, TypeScript, changed-file Prettier, Compose validation and both frontend builds passed at this checkpoint. Vite Plus check and lint exited with status 132 before reporting any results on this host. Password recovery requests show an unavailable message until a real mail provider is configured. The owner has opted to release without MFA. The runner was later enabled on this same VPS; see the current status at the top of this file.

See [hosting operations](hosting-operations.md) for deployment settings, address capacity, isolation and backup recovery.

## Static app hosting

Customers can create a project, publish a ZIP of a built static app, open the live URL, deploy an update or unpublish. The publication module validates the archive before replacing any files. PostgreSQL replaces the published assets in one transaction. Owners get a stable site address, and stale submissions cannot overwrite a newer deployment. Deleting the project also removes its published files.

The site server runs separately from the dashboard. Each published site has its own hostname. On the laptop, the dashboard uses `127.0.0.1:8142` and sites use individual `*.localhost:8143` addresses. The reader runs in a read-only container and its database role can select published assets from the view. Access to user records and writes to asset tables were denied. Set up the reader using [the local hosting instructions](local-laptop.md#publish-a-static-app).

The two new migrations ran on the laptop. A repeat migration run reported no pending changes. Web, SSR and site-server Docker images built successfully. Edge passed both browser scenarios, including signup, creating a project, publishing a real Vite build of a React app, loading its CSS and using its interactive counter. Client-side routing, invalid uploads, updates at the same URL, unauthenticated reading and unpublishing also passed. The same URL returned HTTP 200 before and after a site-server restart. Both themes fit the hosting layout at 390, 768, 1280, 1440 and 1920 px. The landing page, sign-in, status and health endpoints returned HTTP 200.

Go tests and vet, JavaScript tests, TypeScript, scoped lint and Prettier passed locally. This release serves static assets. Server-side builds and application processes remain pending. No VPS deployment was run.

## Workspace application

Stealth uses the same dashboard routes in local and server environments. The customer dashboard lists, creates, renames and deletes projects and adds or removes service definitions. PostgreSQL stores both. Each request is scoped to the signed-in customer, unique names are enforced per owner or project, and revision checks reject stale project edits. Admin overview, customer and project inventory, and support now use live records. Unsupported runtime, payment, telemetry and external delivery operations remain clearly unavailable.

The previous demo sign-in, browser-preview dashboard routes and preview background workers have been removed from the running application. Existing preview data was kept separate. The historical sections below describe the earlier preview. For the current launcher, see [Run Stealth on a laptop](local-laptop.md).

The Docker web and SSR images built on the laptop. An isolated PostgreSQL database applied all 12 migrations, and a second run reported no pending migrations. The web and queue containers started with the SSR and Redis containers. The home, sign-in, status, health route and compiled stylesheet returned HTTP 200 at `http://127.0.0.1:8142`.

Edge passed signup, project and service changes, reload persistence, cross-customer denial, keyboard navigation and sign-out. Both themes passed layout checks at 390, 768, 1280, 1440 and 1920 px. The landing page also passed server-rendered hydration with reduced motion. Go tests and vet, TypeScript, JavaScript tests, scoped lint, Prettier for changed files and the Compose and shell syntax checks passed. Vite Plus still reports repository-wide formatting differences. Verification ran entirely on the laptop.

Customer code execution, managed storage and databases, billing and operational admin access still need their server-side integrations. The application supports project and service planning today.

## Historical local preview

Grill closed with 133 decisions. The current slice covers documentation, the initial design system, role routing, dashboard shells and selected project and admin interactions. The [phase list](phases.md) describes the full scope, including outstanding work.

## Running locally

The current build uses http://127.0.0.1:8132/login and the PostgreSQL database stealth_ui_preview in stealth-local-pg. Earlier processes on ports 8127 through 8131 lack the application runner. Browser storage is separate per origin. Existing browser projects on earlier ports remain there. Sign out through Account. Use separate browser profiles for simultaneous admin and customer sessions.

If the server has stopped, start the PostgreSQL container and run the following in PowerShell from the project root. This assumes the existing local database URL and an initialized preview database.

```powershell
$db = [UriBuilder]((Get-Content .env | Where-Object { $_ -match '^DATABASE_URL=' }) -replace '^DATABASE_URL=', '').Trim('"')
if (-not $db.Uri.IsLoopback) { throw 'Expected a local database' }
$db.Path = 'stealth_ui_preview'
$env:DATABASE_URL = $db.Uri.AbsoluteUri
npm.cmd run build
go run . migrate
./scripts/build-local-runtime.ps1
$env:STEALTH_TRUSTED_SOURCES = '[]'
go run . serve --host 127.0.0.1 --port 8132
```

## Verified behavior

- Login and signup redirect customers to /dashboard. Admin login opens /admin. Guest access redirects to login and the opposite role gets HTTP 403. The public page remains reachable.
- Playwright in Edge exercised both roles at 390, 768, 1280, 1440 and 1920 px with light, dark and system preferences. No console errors or document overflow in these flows.
- Customer loaded examples, opened all projects, rejected duplicate names, created an empty project, added an app, stopped and restarted it, redeployed, refreshed, searched with Ctrl+K, deleted the preview and opened deployment details.
- Admin opened a sample customer, moved them to the waitlist, restored approval, finished one build and cancelled another.
- Both roles collapsed and expanded navigation, opened and closed search, changed appearance, used mobile navigation and signed out.
- No changes to the public page or auth components. At 1280 px, login screenshots matched exactly. Landing captures differed slightly in the animated hero and progress area.
- Go tests and vet, JavaScript tests, TypeScript, changed-file lint, client and SSR builds passed. Vite Plus reports formatting differences against the project's preferred Prettier style.

## Workspace and architecture preview

Use the workspace switcher in the header to create a team, rename it or move between workspaces. The personal workspace imports the original project list on first use. Local team entries model Member and Viewer roles without inviting anyone or granting access. Only an empty team can be deleted.

Open a project to edit its service graph. Use New service, drag between ports, or select a service and choose Connect. Right-click opens the same service actions. Project settings operate on the entire project. Individual service actions update the mock deployment history and running count. The URL fragment identifies the current workspace and project on this browser. Desktop and small screens have independent node coordinates.

Browser coverage includes team isolation, role selection, renaming, service drag and reload, connecting by dragging and via the panel, removing connections, adding and removing a worker, list navigation, zoom, fit, auto arrangement and minimap. Light and dark layouts are checked across the five viewport widths above.

## Local service panel

Open a node or use Service list. The panel can expand across the screen. Start, stop and restart affect the local timeline. Settings persist simulated CPU and memory limits. The restart policy is recorded without running an actual supervisor.

Deployment history belongs to each service. A preview redeploy builds and checks readiness over four seconds. Simulate failure preserves the previous active version. Rollback adds a new preview version referring to an earlier successful release. No code or database is changed.

Build and deploy logs follow a selected release. Runtime displays a synthetic health stream and service events. Search and severity filters apply to copy and download. Timestamps use local time. Follow and Pause are independent.

Variables use tab memory only. Add, edit, remove, mask, copy or import simple KEY=value lines using dummy values. Project keys are inherited unless overridden. A linked MySQL service offers a placeholder reference. Reload or sign out to clear values. Avoid real credentials.

Metrics uses a separate Apache ECharts bundle. CPU, memory, traffic and disk charts use simulated samples. HTTP services also show request rate, latency and errors. Sampled uptime and restarts reflect the local timeline. Time ranges cover 15 minutes through 30 days. Refresh can run manually or every 5, 15, 30 or 60 seconds.

Browser tests cover successful redeployment, a failed readiness check with v2 remaining active, a rollback to v1 as v4 and reload persistence. The test also checks start, stop, restart, memory limits, paused logs, severity filters, release selection, copy and download, variable import and validation, shared scope, masking, service isolation, clearing values on reload, refresh options, graph dimensions, zoomed chart layout and panel expansion. Screens are exercised at five widths in both themes.

## Object storage and file manager

Open Storage in a customer workspace. Create a private bucket, then upload or drop files. The file manager supports folders, list and grid views, sorting, search within a folder, multi-select, rename, copy, move, delete and ZIP download. Select a file to preview it, copy its path or create a temporary local link. HTML opens as text.

IndexedDB stores files and metadata by account and workspace in the current browser profile. Removing site data deletes these files. A revision check rejects stale writes from another tab. Copies share bytes until the last reference is removed. Local links expire and can be revoked. Public preview changes a local label only. No external access or storage credentials are created.

The Edge test in `tests/browser/storage.spec.ts` checks bucket validation, duplicate rejection, folder navigation after reload, file previews, link revocation, workspace isolation and deletion. It compares the original text and image bytes with the ZIP contents and downloads the original after removing the copy. The layout checks cover light and dark themes at 390, 768, 1280, 1440 and 1920 px.

## MySQL explorer and SQL editor

Open Databases in the customer dashboard, or choose Open database explorer from the Overview of a MySQL canvas node. The node can reference a workspace database without a network connection. Shared and Dedicated describe the intended configuration. Neither choice provisions a service. The preview uses IndexedDB scoped to the current account and workspace. Use sample data only. Clearing site data removes tables and snapshots.

Create an empty database or start with sample products. New tables get an integer primary key. Use the grid to filter, sort, insert, edit, delete and transfer rows. Imports append CSV rows in column order, with an optional leading id. The preview accepts a 1 MB CSV, 5,000 rows per table, five manual snapshots per database and 8 MB per workspace. Drop table is under MySQL definition. Database removal is under Connection. Confirm the name before dropping a table, deleting a database or restoring a backup.

The SQL editor runs a single SELECT on an in-memory SQLite copy in a worker. It limits output to 100 rows and cancels after five seconds. The last 20 queries per database stay in memory while the explorer is open. MySQL-specific functions may differ. Export MySQL downloads schema and rows for an empty MySQL database. The Connection example contains no credentials.

The Edge flow in `tests/browser/mysql.spec.ts` covers the canvas reference, invalid input, CSV and SQL downloads, row edits, Ctrl+Enter, query limits on writes, backup and restore, workspace isolation, Escape and both themes at five widths. A network-isolated MySQL 8.4.13 container imported the downloaded SQL. Five product rows totaled 83 units, matching the editor. The apostrophe, UTF-8 text and date survived import. The temporary container was removed.

## Domains and networking

Open Domains to find a service by project, hostname or service name. The same controls appear in the Networking tab of each service panel. Settings live in the existing account and workspace preview. The service selection in Domains can be bookmarked. A fresh workspace needs a project with a service.

For an HTTP service, generate a hostname under `stealth.test` or add a custom domain. Custom names must be unique in the workspace. Compare the local A or CNAME and TXT fields with the expected records, or choose Use expected values and Check records. All values are examples. Never publish them. Choose a primary domain to redirect other ready domains. Test route simulates HTTP to HTTPS, canonical redirects, the service port, pending DNS and stopped services without sending a request.

Copy a project-scoped address or edit connections to update the canvas. Workers have no inbound HTTP route. MySQL remains private on port 3306. The preview does not bind ports, change DNS, configure a proxy, open a public TCP endpoint or issue certificates.

The Edge flow in `tests/browser/network.spec.ts` covers invalid and duplicate names, clipboard, search, DNS mismatch and correction, redirects with query parameters, port validation, removal confirmation, private connections, service restart, keyboard interaction and both themes at 390, 768, 1280, 1440 and 1920 px.

## Monitoring, Notifications and Activity Logs

Open Monitoring in a customer workspace. Filter by project or Needs attention, then select a service to inspect its charts. The workspace and service panel share simulated CPU and memory samples. Usage is shown as a percentage of the configured service limit. Choose a live preset or apply a fixed historical interval of up to 30 days. HTTP charts appear only for HTTP services.

Usage alert checks one CPU or memory threshold across running services while the workspace is open. It samples every 15 seconds and records threshold crossings and recoveries. Notifications has configurable incident, recovery, deployment and change categories. Changes are muted by default. Read state, archive, preferences and history are local to this account and workspace. Deployment results link to the corresponding retained release logs. No email, webhook or operating system notification is sent.

Activity Logs keeps up to 300 recent events in browser storage. Search by service, project or action, filter by category and time, and export the matching entries as JSON. The preview records only action summaries for variable, file and database changes. It is not a tamper-resistant audit service. Clearing site data removes the local history.

The Edge test in `tests/browser/observe.spec.ts` exercises stop and start, a failed deployment, navigation from an alert to diagnostics, read and archive actions, filtering, threshold persistence after reload, workspace isolation, keyboard dismissal and JSON export. The test verifies that neither the test variable name nor its value appears in the export. Both themes are exercised at 390, 768, 1280, 1440 and 1920 px.

The combined run passed all seven browser tests, including deletion of the last MySQL database. TypeScript, dashboard and browser lint, Go tests and vet, JavaScript tests, Prettier and client and SSR builds passed. Vite Plus still reports its formatting differences. Login matched the baseline screenshot exactly. Landing and login both returned HTTP 200 with no page errors. The animated landing capture varied from the baseline.

## Billing and subscription management

Customer workspaces start on Free. Open Billing to compare the four provisional plans from the [product requirements](../product/requirements.md), review usage or download a preview PDF. Monthly prices are in IDR. Annual billing uses twelve monthly prices with no automatic discount. PREVIEW10 is a one-use local example coupon per workspace. The payment simulator does not collect payment details, contact Midtrans or move money.

An immediate upgrade within the same cycle charges the remaining price difference, rounded to whole rupiah using UTC calendar days. Downgrades and cycle changes are scheduled for the next renewal. Cancellation keeps the current period, then returns the workspace to Free without deleting its contents. Renewal requires a successful simulated payment. Failed attempts do not change plans, consume coupons or create invoices.

Advance preview moves only the workspace billing clock forward. Use the seven, three and one day milestones to test reminders. The model shows payment due at expiry, simulated suspension after three days, restricted status after seven days and manual review after thirty days. No actual service suspension, data deletion or account lockout occurs. Notifications and Activity Logs record billing events. Reminder checks run on workspace entry, periodically while the dashboard is open, and when Billing loads or changes.

The usage view counts projects, services, logical file sizes, databases, buckets, domains and members. Linked MySQL nodes count once with their database. Usage warnings start at 80%, 90% and 100%. Plan changes check these counts. CPU, RAM and transfer remain allowances. Provisioning caps and production metering are future work. Subscription and invoice history live in local IndexedDB scoped to account and workspace. Clearing site data removes both.

Calendar, proration, limits and coupon cases are in `tests/js/billing.test.mjs`. The Edge workflow in `tests/browser/billing.spec.ts` exercises checkout, failure and retry, cancellation and resumption, scheduling, expiry and renewal, workspace separation, reminder deduplication, invoice downloads, keyboard dismissal and both themes at five viewport widths.

The combined run passed eight Edge workflows and seven JavaScript tests. Muting billing notifications preserved activity records. The payment retry produced one invoice and one coupon redemption. The PDF opened as a single page with the matching invoice ID. Go tests and vet, TypeScript, scoped lint, Prettier and both builds passed. Vite Plus reported its formatting differences. Both public routes returned HTTP 200 without browser errors. The login screenshot matched the baseline and the animated landing capture varied.

## Phase 18. Customer settings

Open Settings from the customer sidebar or search. The local name and start page follow the customer across workspace switches. A direct resource link takes precedence. Appearance follows the existing browser theme. The new project source belongs to the workspace and its changes appear in Activity Logs. Login identity and server permissions stay unchanged.

Edge passed the eight existing scenarios. The settings scenario passed after targeting the source combobox by accessible role. Go tests, vet, seven JavaScript tests, TypeScript, scoped lint, Prettier and client and SSR builds passed. Vite Plus flagged 101 formatting differences against Prettier. Login and home returned 200 without page errors. Login matched the baseline pixel for pixel. The animated homepage varied. No public or auth source changed.

### Antislop During delivery gate

Design read. A customer checks personal defaults and configures a specific workspace. A short vertical list keeps the two scopes visible. ENERGY 1 / RHYTHM 2 / MOTION 1.

- PASS R-02. English labels and sentences use no em dash.
- PASS R-03. No document overflow at 390, 768, 1280, 1440 or 1920 px.
- PASS R-17. The member total uses the owner and actual local members.
- PASS R-18. No endorsements.
- PASS R-23. Original StealthMark and approved settings destination.
- PASS R-24. Settings opens the active workspace and survives reload.
- PASS R-25. Muted text uses #626262 on white and #aaa on #0f0f0f, both above 4.5 to 1.
- PASS R-26. Save name updates the sidebar, Use account name restores it, Start page opens Projects on a fresh visit and Appearance changes the theme.
- PASS R-27. Lazy loading has status text, blank names show an alert and unavailable storage has a warning.
- N/A R-28. No FAQ.
- PASS R-32. Enter opens Settings and saves the name. Escape discards edits. Native fields inherit visible keyboard focus.
- PASS R-33. Direct source edits and scoped CSS.
- PASS R-34. Edge captured both themes at all five widths and returned to System.
- PASS R-35. Manage workspace opened workspace creation. Default project source selected Upload files in New project. A second workspace retained GitHub repository. Open notifications reached the workspace inbox. No browser errors.
- PASS R-36. Local preview copy describes persistence limits.
- PASS R-37. The design system supplied explicit direction.
- PASS R-38. Account and workspace rows use current state.
- PASS R-39. Native labeled fields, pointer states, disabled save and inherited reduced motion.
- PASS R-40. No added media or third-party scripts. Loading occupies the main area.

Purpose checks

- PASS R-01. Flat surfaces preserve contrast.
- PASS R-04. A gear identifies settings in the existing icon rail.
- PASS R-06. Geist matches the dashboard reading size.
- PASS R-07. Plain backgrounds keep field boundaries visible.
- PASS R-08. Text actions need no decorative arrows.
- PASS R-09. Plain preview copy replaces any need for a badge.
- PASS R-10. Opaque rows keep labels readable.
- PASS R-12. Rules separate rows without elevation.
- PASS R-13. Focus uses outlines without glow.
- PASS R-14. Fields and navigation have distinct widths.
- PASS R-19. Only existing short interaction feedback.
- PASS R-22. No illustration competes with inputs.

Liveliness checks

- PASS Dials. The design read records 1 / 2 / 1.
- PASS Consistency. Quiet surfaces and varied row heights.
- PASS Focus. Display name is the first editable field.
- PASS Spacing. Larger gaps mark changes of scope.
- PASS Accent. Blue identifies keyboard focus.
- PASS Identity. Original mark and repeated dashboard rules.
- PASS Direction. Account and workspace grouping was chosen before implementation.

Craftsmanship checks

- PASS C-1. Field alignment makes defaults easy to compare.
- PASS C-2. The settings scenario exercised each action.
- PASS C-3. Every row changes a value or opens a related workflow.
- PASS C-4. Controls stack at narrow widths.
- PASS C-5. No external delivery claims.
- PASS R-05. Account and workspace tasks determine order.
- PASS R-11. Standard dashboard field corners and straight separators.
- PASS R-15. Buttons name their action.
- PASS R-16. Copy explains effects directly.
- PASS R-20. The source picker reuses Stealth's six project choices.
- PASS R-21. System, Light and Dark are available.
- PASS R-29. Existing neutrals and blue with red for validation.
- PASS R-30. Reuses Stealth's workspace switcher and inbox.
- PASS R-31. Narrow controls keep labels close to values on wide screens.

## Phase 19. Support and ticket management

The current build runs at http://127.0.0.1:8128/login while the earlier process remains on 8127. Use the same preview accounts in separate browser profiles. Set SUPPORT_URL to http://127.0.0.1:8128 for the support browser test during this session. After a normal restart using the original instructions above, all tests default to port 8127.

Customer and admin both open Support. Customers see their own tickets across workspaces. The workspace name is context supplied by the customer. It grants no access to workspace data. Admins see all local requests. Refresh retrieves new messages. A customer reply returns the ticket to Open, an admin reply requests a customer response and either participant can resolve or reopen. A version check rejects stale updates.

Local and test environments alone register these routes. The queue lives in server memory for up to 200 tickets with 100 events each. Restarting clears all messages. Browser tests create local conversations with subjects beginning with Domain verification. There is no email, external delivery, attachment storage or impersonation. Use test data only. The server rejects common credential patterns but cannot recognize every secret.

### Antislop During delivery gate

Design read. Customers need to follow one issue while admins triage a queue. Give subject and status priority in the index and keep the conversation in a narrower reading column. ENERGY 1 / RHYTHM 2 / MOTION 1.

- PASS R-02. English UI copy has no em dash.
- PASS R-03. Thread and list fit 390, 768, 1280, 1440 and 1920 px.
- PASS R-17. Ticket times and IDs come from the server.
- PASS R-18. No testimonials.
- PASS R-23. Existing Stealth mark and requested Support destination.
- PASS R-24. Both sidebar entries open the role's inbox. Reload returns to the list.
- PASS R-25. Body and muted dashboard tokens exceed 4.5 to 1 on the two surfaces.
- PASS R-26. New ticket opens the editor. Topic and subject appear on creation. Send reply updates both sessions after Refresh. Resolve and Reopen change the available actions.
- PASS R-27. Blank subject and message checks, updating state, empty and filtered states and conflict feedback.
- N/A R-28. No FAQ.
- PASS R-32. Enter opens Support. Native fields and a focusable conversation use the inherited outline.
- PASS R-33. Source and scoped CSS edited directly.
- PASS R-34. Edge captured light and dark threads at all five widths.
- PASS R-35. All tickets returns to search. Search narrows the list, status switches between empty and resolved, sorting changes the order selector and ticket rows reopen the conversation.
- PASS R-36. Preview notice explains the lifetime of tickets.
- PASS R-37. Project design direction supplied before implementation.
- PASS R-38. The message history comes from authenticated sessions.
- PASS R-39. Named buttons, visible labels, pointer states and disabled controls during writes.
- PASS R-40. No new external scripts or media. The list toolbar stays visible during refresh.

Purpose checks

- PASS R-01. Flat surfaces separate status from content.
- PASS R-04. Lifebuoy for support, circular arrow for refresh.
- PASS R-06. Monospace distinguishes ticket references.
- PASS R-07. No decorative grid behind text.
- PASS R-08. Back arrow returns to the queue.
- PASS R-09. Plain status text pairs with a dot.
- PASS R-10. Opaque surfaces protect reading contrast.
- PASS R-12. Rules separate messages without shadows.
- PASS R-13. Focus uses the dashboard outline.
- PASS R-14. Queue rows switch to a single reading column.
- PASS R-19. No animated entrance or looping decoration.
- PASS R-22. Empty states use direct instructions.

Liveliness checks

- PASS Dials. 1 / 2 / 1 per design system.
- PASS Consistency. Compact rows and a quieter thread.
- PASS Focus. Subject anchors each thread.
- PASS Spacing. Toolbar gaps separate navigation from actions.
- PASS Accent. Blue for focus and open tickets.
- PASS Identity. Stealth rail, short references and thin rules.
- PASS Direction. The queue and conversation were defined before coding.

Craftsmanship checks

- PASS C-1. Search fields reflect the displayed ticket metadata.
- PASS C-2. Two separate browser sessions exchanged replies.
- PASS C-3. No summary cards or invented response metrics.
- PASS C-4. The history scrolls within its own bounds.
- PASS C-5. No service level claims.
- PASS R-05. Composition follows triage and reply workflows.
- PASS R-11. Standard fields and square queue rows.
- PASS R-15. Buttons specify the change to the ticket.
- PASS R-16. Copy explains local behavior.
- PASS R-20. Workspace context and hosting topics identify the workflow.
- PASS R-21. Both inherited themes work.
- PASS R-29. Neutral surfaces with semantic status and validation colors.
- PASS R-30. Uses the existing dashboard shell.
- PASS R-31. The 740 px reading width keeps messages easy to scan.

The combined Edge run passed 10 scenarios. Show more tickets expanded a browser-only fixture from 20 to 21 rows. Support ran on 8128 and existing regression scenarios on 8127. Login matched its baseline screenshot and the animated homepage varied. Both routes returned 200 without page errors. The protected source files were unchanged. Go tests and vet, seven JS tests, TypeScript, scoped lint, Prettier and both builds passed. Vite Plus flagged 104 formatting differences against Prettier.

## Phase 20. Admin dashboard and platform management

Use the admin preview account on port 8128. Overview leads with interrupted services, then pending builds, then recent actions. The sample platform stays in memory while switching pages, including Support. A reload restores the six sample services, one initial interruption and three builds. Customer data and servers are unaffected. The local support queue retains its separate server lifetime.

Services lets an operator inspect a project and service, choose a reason and stop a sample service. This creates an incident. Acknowledgement moves it to Investigating. Restoring the service resolves it. Build queue models one build at a time. Pausing holds all builds. Rebuilding adds a project to the end. Admin activity shows the last 100 actions in this session, including sample beta approvals. This is a preview history. Operational access, MFA and durable audit storage remain future work.

### Antislop During delivery gate

Design read. Operators check interruptions before queue throughput. A single column keeps affected services, build order and recent actions aligned. ENERGY 1 / RHYTHM 2 / MOTION 1.

- PASS R-02. English UI has no em dash.
- PASS R-03. Overview fit 390, 768, 1280, 1440 and 1920 px without horizontal scrolling.
- PASS R-17. Counts derive from sample services, outstanding incidents and pending builds.
- PASS R-18. No testimonials.
- PASS R-23. Reused the login mark and the approved platform navigation.
- PASS R-24. Overview, Incidents, Services, Build queue, Customers, Admin activity and Support open working views.
- PASS R-25. Existing dark and light dashboard text tokens exceed 4.5 to 1 against panel surfaces.
- PASS R-26. Review opens service details. Acknowledge changes state. Restore closes the incident. The reason selector sets the next interruption cause. Stop updates service counts.
- PASS R-27. Loading fallback, empty queues, empty activity and no-match service feedback. Operations are local state changes with fixed reason choices.
- N/A R-28. No FAQ.
- PASS R-32. Enter opens Review, Escape closes service details and Ctrl K finds Services.
- PASS R-33. Direct edits to the dashboard and scoped stylesheet.
- PASS R-34. Light and dark captures at five widths. Existing shell tests also checked system mode.
- PASS R-35. All incidents and View services navigate to their lists. Search and status filters narrow services. Manage builds opens the queue. Pause and Resume change dispatch. Cancel removes a queued project. Rebuild appends it. Finish advances the queue to empty. View activity shows restoration. Customer approval and waitlist controls update beta access.
- PASS R-36. The preview note describes sample data and reload behavior.
- PASS R-37. Admin priorities and visual direction came from project docs.
- PASS R-38. All service and project labels come from the dashboard examples.
- PASS R-39. Labeled filters, native buttons, focusable dialogs, active states and shared reduced motion rules.
- PASS R-40. No new media or third-party scripts. The lazy fallback uses the main content area.

Purpose checks

- PASS R-01. Flat surfaces keep rows easy to compare.
- PASS R-04. Incident warning, service layers and history icons distinguish rail destinations.
- PASS R-06. Code type marks incident IDs and queue positions.
- PASS R-07. Plain row backgrounds preserve scanning.
- PASS R-08. Chevrons lead to details.
- PASS R-09. Status text and dots replace badges.
- PASS R-10. Opaque panels preserve text contrast.
- PASS R-12. Rules separate items. Elevation stays with dialogs.
- PASS R-13. Flat focus outlines.
- PASS R-14. Summary figures share a rule and incidents get a separate review action.
- PASS R-19. No motion beyond short interaction feedback.
- PASS R-22. Empty states explain the operational condition.

Liveliness checks

- PASS Dials. The design read records 1 / 2 / 1.
- PASS Consistency. Compact rows alternate with spaced headings.
- PASS Focus. The interrupted service leads the action list.
- PASS Spacing. Section gaps distinguish incidents from builds.
- PASS Accent. Blue identifies active work and focus.
- PASS Identity. Stealth rail and repeated short operational IDs.
- PASS Direction. The initial design read prioritized service restoration.

Craftsmanship checks

- PASS C-1. Action order follows operator priorities.
- PASS C-2. The browser scenario exercised the full incident and queue cycles.
- PASS C-3. Summary figures change with actions.
- PASS C-4. The narrow layout moves actions beneath status.
- PASS C-5. Sample scope remains visible.
- PASS R-05. Operational lists determine the composition.
- PASS R-11. Straight row separators and rounded controls.
- PASS R-15. Actions identify what happens to the service or build.
- PASS R-16. No promotional copy.
- PASS R-20. The same Stealth projects appear in queue and service records.
- PASS R-21. Theme follows the existing preference.
- PASS R-29. Blue for active work, red and green for semantic states.
- PASS R-30. Existing Stealth shell with project-specific workflows.
- PASS R-31. Aligned status columns make it easier to compare neighboring rows.

All 11 Edge scenarios passed. Platform and Support ran on port 8128. Existing regressions ran on 8127. Restoring services changed the running count from five to six. The paused queue survived a visit to Support. Reload restored the initial state. Public routes returned 200 without browser errors. Login matched its baseline screenshot. The animated home capture varied and protected sources remained untouched. TypeScript, scoped lint, client and SSR builds, Prettier, seven JS tests, Go tests and vet passed. Vite Plus reported 107 formatting differences from Prettier.

## Phases 21 to 27. Local management and public information

Use Customers for name, ID and project search, plan and access filters, ordering, private beta approval, waitlisting, reasoned suspension and restoration. Details show project services and current interruptions. Changes appear in the sample record and Admin activity. Beta changes do not grant or revoke access to real accounts.

Infrastructure shows allocated slots, stopped services and a point-in-time inventory. System settings adjusts capacity, pauses builds and gates new approvals. Finance uses the plan catalog for sample subscription totals, validates monthly expenses and subtracts a refund once while retaining the subscription. These admin controls are linked in memory. Reload resets the simulation. The inventory snapshot is a service list only.

Visit /pricing and /status directly. Pricing derives the four provisional tiers from Billing, with annual prices at twelve monthly payments. Status checks the local /up endpoint. Both pages use separate routes and styles. Neither page changes the homepage or login.

## Partial backend work for phases 28 to 33 and 43

The migration 2026_12_28_000001_create_workspace_snapshots ran against stealth_ui_preview. In customer Settings, save a populated workspace under Project snapshots. The database keeps ten structural snapshots per account. Restore as copy adds a workspace without changing existing projects. Open the copy through Switch workspace. Snapshot data includes service names, types, positions, connections and stopped states. Data, team permissions, attached resources, environment variables, credentials and revision history are excluded. Deleting a snapshot requires confirmation.

In a project, open Project settings and Static site. Choose an HTML file from this device or an existing workspace bucket. Publish private preview serves a restricted page from the local server to the customer who published it. The preview accepts basic HTML and inline styles up to 512 KB. Do not include secrets. Only allowed elements and attributes are retained. The response has sandbox and restrictive content security headers. Up to three revisions are available per site during the process lifetime. Restoring a revision publishes another copy. Unpublish removes all revisions. This private preview works independently of simulated service state.

The current local test suite uses SUPPORT_URL set to http://127.0.0.1:8130 and the existing test account environment variables. All 14 Edge tests passed on this origin, as did seven JavaScript tests, Go tests, vet, TypeScript, scoped lint and client and SSR builds. The snapshot tests cover cross-account denial, field exclusion, invalid edges, deletion and per-account retention. Private preview tests cover account boundaries, stale writes, script removal, rollback and unpublishing. A local smoke check completed 24 requests at concurrency four across /up, /pricing, /status and /login with HTTP 200. This is not a production capacity benchmark. Login screenshots matched exactly. The animated homepage capture varied. Protected source files were unchanged. Vite Plus flagged 116 formatting differences against Prettier.

### Antislop During delivery gate

Design read. Admins locate a customer before making a decision. Use a searchable directory, details with explicit consequences, and narrower lists for money and capacity. Customer recovery and publishing stay near the workspace and project they affect. ENERGY 1 / RHYTHM 2 / MOTION 1.

- PASS R-02. English interface copy uses sentence punctuation without em dashes.
- PASS R-03. Directory, modal and expanded pricing fit 390, 768, 1280, 1440 and 1920 px. Secondary admin screens passed the mobile overflow check.
- PASS R-17. Counts and prices come from sample records and the billing catalog. Status makes a live local request.
- PASS R-18. No endorsements.
- PASS R-23. Existing StealthMark and documented navigation.
- PASS R-24. Admin destinations open their views. Pricing, Status, Sign in and the brand link reached their routes.
- PASS R-25. Existing neutral and semantic text colors. Status dots supplement text.
- PASS R-26. Search, access and plan selection, clearing and name ordering change the rows. Return to waitlist, approval, Keep access, confirmation and restoration change or preserve the expected state.
- PASS R-27. Empty filters, invalid expenses, missing HTML, pending requests, server failures and saved states have feedback.
- N/A R-28. No FAQ.
- PASS R-32. Enter opens customer details. Escape dismisses them. Native summaries and select controls use focus outlines.
- PASS R-33. Direct edits with scoped styles.
- PASS R-34. Edge exercised the directory and expanded pricing in both themes at five widths.
- PASS R-35. Pause and resume controls, slot changes, inventory capture, update and inspection, service links, expense changes, invoice refund, annual prices and status recheck were exercised. Customer tests saved, restored and deleted a snapshot, published from device and bucket, opened both revisions, reversed an update and unpublished after testing cancellation.
- PASS R-36. Simulation copy and retention limits are visible.
- PASS R-37. Project design direction guided the views.
- PASS R-38. The directory uses existing labeled sample identities.
- PASS R-39. Labeled fields, native controls, busy states and reduced motion. Public information pages have a title, header and main.
- PASS R-40. Original SVG has dimensions. No new external assets or blocking scripts.

Purpose checks

- PASS R-01. Flat backgrounds distinguish data rows.
- PASS R-04. Storage, finance and settings glyphs identify their destinations.
- PASS R-06. Monospace identifies customer and invoice references.
- PASS R-07. Slots represent configured capacity.
- PASS R-08. Chevrons open customer details.
- PASS R-09. Access state uses plain text.
- PASS R-10. Opaque panels keep totals readable.
- PASS R-12. Dialogs are the only overlays.
- PASS R-13. Focus uses outlines.
- PASS R-14. The directory, allocation strip and expense ledger have distinct reading patterns.
- PASS R-19. Motion is limited to inherited feedback.
- PASS R-22. Empty results explain the active filters.

Liveliness checks

- PASS Dials. 1 / 2 / 1 from the design system.
- PASS Consistency. Short toolbars and rows precede deeper views.
- PASS Focus. Directory search anchors customer management.
- PASS Spacing. Rules separate accounts and financial actions.
- PASS Accent. Blue focus with semantic states.
- PASS Identity. Stealth typography and short references recur.
- PASS Direction. The initial design read prioritized access decisions and local isolation.

Craftsmanship checks

- PASS C-1. Customer detail groups plan, access and interruptions.
- PASS C-2. Browser tests verified connected state across pages.
- PASS C-3. Each view serves a defined operation.
- PASS C-4. Narrow screens reorganize filters and rows.
- PASS C-5. No unsupported uptime or financial claims.
- PASS R-05. Task-specific lists drive layout.
- PASS R-11. Straight separators and rounded fields.
- PASS R-15. Explicit actions include Confirm suspension and Restore as copy.
- PASS R-16. Plain operational language.
- PASS R-20. Linked Stealth resources provide project context.
- PASS R-21. Theme follows the existing browser setting.
- PASS R-29. Neutrals with blue focus and semantic status colors.
- PASS R-30. The original dashboard shell remains in place.
- PASS R-31. Wider search, compact filters and a dedicated detail dialog support quick review.

## Local GitHub and Docker backend. Phases 33 through 35

Use Docker Desktop with the desktop-linux context on this Windows x86-64 laptop. The build script compiles the Stealth runtime for Linux and creates a scratch image using only that binary and a fixed Dockerfile. Run the server in the same PowerShell session so it inherits STEALTH_DOCKER_IMAGE. Use a single worker-enabled server against the preview database. The deployment routes are registered in local and testing environments. The worker runs only on the local server with a pinned image.

1. Sign in as a customer. Create a project or load sample projects. Open Project settings and choose GitHub deployment.
2. Enter a public owner/repository or GitHub URL, a branch and an optional directory containing index.html. The example used for verification was octocat/Spoon-Knife on main.
3. Choose Connect and deploy. Stealth records the desired state in PostgreSQL. The server checks the queue every three seconds, one deployment at a time. Automatic checks run every five minutes without requiring the page to stay open. There are four local slots in total. GitHub API limits or downtime can delay updates.
4. Open Docker preview after Ready. The dashboard checks ownership before reading the page from the container. Use Deployments for all connections on this account. The short reference identifies the project even after clearing local browser state.
5. Pause stops automatic checks while retaining the active revision. Resume queues a check. Redeploy latest forces a new container. Roll back fetches the previous commit again and pauses automatic checks. Disconnect repository removes the container and the connection. Disconnect before deleting a project.

The branch is resolved to a commit before downloading the HTML file, capped at 512 KB. Stealth filters markup and serves supported text elements and inline styles. The worker runs its own HTTP server inside Docker, compares the returned page with the expected document before switching, and removes the old container after the database update. Candidate failure preserves the active pointer. Interrupted jobs can be picked up on the next tick. Unexpected termination between container startup and state storage can leave an untracked container. Inspect the Docker label stealth.local.preview=github-static-v1 when diagnosing interrupted runs.

This slice excludes repository scripts, arbitrary Dockerfiles, Node and PHP builds, linked assets, private repositories, credentials, public ingress and webhooks. It uses polling. No isolated tenant execution host is configured. Existing canvas lifecycle controls remain simulated and do not control this runner.

The live Docker test used public commit d0dd1f61b33d64e29d8bc1372a94ef6a2fee76a9. It verified non-root user 65532, read-only root, network none, no bind mounts, unprivileged mode, 0.25 CPU, 64 MiB memory and 32 processes. A simulated branch response exercised unchanged, changed and failed updates. Actual containers served each successful revision and the rollback reloaded the original public commit. No remote push was made. Customer isolation, admin denial and stale actions have HTTP feature tests. Set STEALTH_RUN_DOCKER_TESTS to 1 with the image environment variable to include the external Go integration test. Use SUPPORT_URL set to http://127.0.0.1:8131 for browser checks.

### Antislop During delivery gate

Design read. Keep source selection inside project settings and provide an account deployment list for returning users. Use the existing dialog and an active commit reference. ENERGY 1 / RHYTHM 2 / MOTION 1.

- PASS R-02, R-15, R-16. English controls name the action without promotional text or em dashes.
- PASS R-03, R-34. Edge verified dialog and page width in both themes at 390, 768, 1280, 1440 and 1920 px.
- PASS R-17, R-18, R-23, R-36, R-38. The live check returned the displayed hash. The panel states supported file types and execution limits. No new branding or testimonials.
- PASS R-24, R-26. Connect and deploy created the connection. Open Docker preview opened the private page. Pause, resume and redeploy returned the expected states. Cancel kept the connection. Confirm disconnect removed it. A separate browser fixture exercised Roll back and Confirm rollback and verified automatic checks paused.
- PASS R-25, R-39. Existing text and focus tokens, native labeled inputs and busy controls. No new animated elements.
- PASS R-27, R-32. Missing repository validation, refresh, loading and empty states. Escape closed the dialog. Enter reopened the deployment row.
- PASS R-33, R-35, R-40. Direct component and scoped CSS edits. The lazy module has a loading fallback. Client and SSR builds and 15 Edge scenarios passed. No media added.
- PASS Purpose, liveliness and craft. Source form, compact status and monospace commit reference reuse dashboard hierarchy. The preview link and deployment controls are distinct. No decorative surfaces. FAQ checks are inapplicable.

Go tests and vet, seven JavaScript tests, TypeScript and scoped lint passed. Vite Plus flagged 119 formatting differences against Prettier. Home and login returned 200 without browser errors. Login matched the screenshot baseline. The animated home capture differed. Protected sources were unchanged.

## Local application runtimes and private source adapters

This extends the earlier static runner. Migration 2026_12_28_000003_add_application_runtimes adds source, runtime and scheduling metadata. The build script prepares static, Node.js 22 Alpine and PHP 8.4 CLI Alpine images and passes their local image IDs through the current PowerShell session.

Use a customer account, open a project, select Project settings, GitHub deployment, Local example, then a runtime. Run example starts an actual Docker container with bundled code. Open Docker preview reads the HTTP response at / through the authenticated dashboard. Remove example and confirm to free the slot. The examples have no upstream branch.

The server processes private sources through the operator's locally authenticated GitHub CLI. The dashboard accepts no credentials. Private sources and all executable repositories require an exact entry in STEALTH_TRUSTED_SOURCES. The active session uses an empty array. Only enable repositories whose code and future branch changes the operator trusts. A sample entry for a fictional account is shown below.

```json
[
  {
    "userId": 17,
    "repository": "example/private",
    "branch": "main",
    "directory": "api",
    "runtime": "Node",
    "source": "Private"
  }
]
```

Runtime values are Static, Node, PHP and Dockerfile. GitHub source values are Private and Public. Use an empty directory string for repository root. Approval also applies when checking commits, reading archives and opening previews. The local CLI login is shared by the operator. This requires a per-tenant GitHub App before any public rollout. Do not commit secrets in app files. The worker downloads a ZIP at the selected commit, filters to the approved directory and excludes hidden files and several key extensions. Archive limits are 8 MiB compressed, 12 MiB selected data, 4096 entries and 1024 selected files.

Node starts server.js or index.js with PORT=8080. PHP serves index.php. Runtime dependencies must already be present. Only the nonempty HTTP 200 response at / is previewed. The response is filtered for basic HTML and displayed with scripts and network access blocked. No unrestricted reverse proxy, interactive site, external database or outbound network access is available.

Dockerfile mode interprets the following restricted recipe using the prepared runtime. It does not submit arbitrary build directives to Docker. The EXPOSE line is optional. The Node entry must be an included .js, .mjs or .cjs file. The PHP equivalent uses FROM php:8.4-cli-alpine and CMD ["php", "-S", "0.0.0.0:8080"].

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY . .
EXPOSE 8080
CMD ["node", "app.js"]
```

Application files are loaded into container tmpfs. The application profile uses 192 MiB RAM, 0.5 CPU, 48 processes, no network, no host mounts, read-only root and user 65532. A failed candidate leaves the previous container active. Local examples and manual releases may need a redeploy after Docker restarts. This shared laptop is unsuitable for untrusted applications.

### Antislop During and verification

Design read. Keep the existing project dialog and show fields only for the selected source. ENERGY 1 / RHYTHM 2 / MOTION 1.

- PASS R-02, R-15, R-16, R-36, R-38. Source-specific instructions describe supported files, approval and runtime limits without marketing claims.
- PASS R-03, R-25, R-34. Edge checked dialog width in light and dark at 390, 768, 1280, 1440 and 1920 px using dashboard colors.
- PASS R-24, R-26, R-27. Source selection toggled repository fields. The Dockerfile disclosure showed the recipe. Each example reached Ready, opened a working preview and was removed through confirmation. Unsupported build steps failed validation.
- PASS R-32, R-39. Native labeled selectors and disclosure. Enter started an example and Escape closed the panel. Existing focus and reduced motion rules apply.
- PASS R-33, R-35, R-40. Direct source edits, scoped styles, no added media. The existing loading and error states cover deployment changes. Both builds passed.
- PASS Purpose, liveliness and craft. A single conditional form avoids irrelevant credentials and extra navigation. Existing status and preview controls retain their meaning across runtimes. No new brand assets, metrics or endorsements.

Set SUPPORT_URL to http://127.0.0.1:8132 and STEALTH_RUN_APP_TESTS to 1 for the local suite. Leave STEALTH_RUN_DOCKER_TESTS unset to skip the live public repository tests. Simulated private responses tested account and branch denial, directory filtering, Node startup and preservation of a working release after deliberately failed startup. No private repository was read. A real private repository fetch remains unverified.

The local run passed 15 Edge scenarios with one external GitHub scenario skipped. Go tests, vet, TypeScript, scoped lint, client and SSR builds and seven JS tests passed. Vite Plus reported 120 formatting differences against Prettier. The login screenshot matched exactly. Both public routes returned 200 without browser errors. The animated homepage varied while its sources remained unchanged. No example rows or containers remained after cleanup.

## Docker monitoring and deployment history

Applied the history migration to stealth_ui_preview. A customer can open Project settings → GitHub deployment to check the active container independently of the last release result. The panel samples Docker CPU, memory, process count and HTTP health while visible, with a ten-second delay between samples. The endpoint limits concurrent checks to four. Health probes request the application root. Each deployment keeps up to 30 distinct consecutive state and message changes in PostgreSQL until disconnect. No application stdout or response bodies are stored in history.

During review, ENERGY 1 / RHYTHM 2 / MOTION 1. Reused the dialog and aligned values for comparison. The history disclosure keeps the actions accessible on mobile. R-02, R-15, R-16, R-36 and R-38 passed for specific status copy. R-03, R-25 and R-34 passed for light and dark layouts. R-24, R-26, R-27, R-32 and R-39 passed for keyboard operation, visible focus and reduced motion. R-33, R-35 and R-40 passed for scoped styles, loading and retry feedback. No new media or animation. Corrected the clipped local-example identifier after reviewing the 390 px capture.

Go tests with local Docker examples and vet passed, including stopped-container detection, history retention and cross-account denial. Edge passed 15 scenarios with the external GitHub test skipped. Rebuilt and reran the four examples with a Node redeploy, four history entries, full example label and cleanup. Captures are under %TEMP%/stealth-monitor-final. Source form checked at 390, 768, 1280, 1440 and 1920 px, metrics at 390 and 1280 px. Home and login returned 200 in Edge with unchanged sources. No test deployments or preview containers remained. TypeScript, scoped lint, seven JS tests and both builds passed. Vite Plus reported 120 formatting differences against Prettier.

## Laptop object storage, MySQL and runtime checks

See [local startup and usage](local-laptop.md). The launcher started the server on 127.0.0.1:8132 twice with local PostgreSQL, pinned Docker images and a private object directory. Windows itself was not restarted. The existing browser catalog stays separate. Server storage checks account and workspace, catalog revisions, object references, folder ancestry and size before replacing the catalog. Static sites can select HTML from either store. Workspace removal checks both stores and MySQL.

MySQL 8.4.13 runs with a Docker volume, a private Unix socket and socket authentication. The server generates schema and row inserts from typed data. The web client can provision a copy, inspect counts and rows, stop, start and explicitly remove it. After a browser reload and MySQL restart the sample table still contained three rows and Canvas bag. The initial test exposed a false busy response on concurrent reads. Shared read locking fixed it. A separate operation revision prevents stale removal after reprovisioning.

Deployment now opens on Local example. The HTTP check log displays recent live probe results, including Docker exec overhead. It excludes response bytes, secrets and application stdout. Retain the existing per-deployment history separately.

During review, ENERGY 1 / RHYTHM 2 / MOTION 1. R-02, R-15, R-16, R-36, R-38 passed for distinct labels and explicit copy semantics. R-03, R-25, R-34 passed in both themes at 390, 768, 1280, 1440 and 1920 px. The table scrolls inside the server panel. R-24, R-26, R-27, R-32, R-39 passed for keyboard activation, file download, live reads, stop, restart and removal confirmation. R-33, R-35, R-40 passed for scoped changes, busy and retry feedback. Existing branding and public sources remain unchanged. Evidence is in %TEMP%/stealth-data-final. The home and login pages returned 200 in Edge. No live repositories or VPS were used.

Edge passed 16 scenarios with one external GitHub scenario skipped. Go tests including local Docker integration, vet, TypeScript, dashboard and browser lint, seven JS tests, client and SSR builds passed. Vite Plus reported 123 formatting differences against Prettier. No MySQL test servers, deployment containers or uploaded test files remained. Empty workspace catalogs retain their revisions.

## Local application connections, queries, recovery and S3

The local deployment queue now stores a workspace reference for linked Node.js and PHP examples. The MySQL server and application share only a read-only socket mount. The application account can read tables, and a separate editor identity can make confirmed row changes. The new server image configuration uses /run/mysqld directly after a test exposed an inaccessible symlink in /tmp. No TCP port, password or Docker management socket is shared. Rebuilt the three local runtime images and applied the database workspace migration.

The live SQL editor runs individual SELECT, INSERT, UPDATE and DELETE statements with a bounded client. Snapshots read the running server and store validated rows and column definitions outside the Docker volume. The dashboard generates SQL downloads and restores matching tables transactionally. Tested a live aggregate and version, confirmed writes, checked four rows from both running application examples, downloaded an export with three original inserts and restored the original three rows including Notebook. Stopped and restarted the server before removing it.

The S3 endpoint binds to a temporary loopback port for one existing laptop bucket. Independent curl SigV4 requests uploaded, listed, downloaded and deleted a nested file. Edge opened the uploaded content through Storage. Revocation closed the endpoint. Go tests covered expired and missing signatures, bucket separation, nested prefixes, overwrite, HEAD and unsupported ACL changes. The keys are transient and never included in test screenshots. See [local usage and supported operations](local-laptop.md).

During review, ENERGY 1 / RHYTHM 2 / MOTION 1. R-02, R-15, R-16, R-36 and R-38 passed for explicit source, write confirmation, private scope and expiry text. R-03, R-25 and R-34 passed on light and dark screens at 390, 768, 1280, 1440 and 1920 px. R-24, R-26, R-27, R-32 and R-39 passed for actual controls, Ctrl+Enter, keyboard activation, reduced motion and confirmation. R-33, R-35 and R-40 passed with scoped styling and loading feedback. Edge evidence is in %TEMP%/stealth-integration-final. Both public routes returned HTTP 200 and protected source paths remained untouched. No VPS or GitHub repository access.

The final local run passed 16 Edge scenarios with one external test skipped. All Go tests, vet, seven JS tests, TypeScript, scoped lint and both frontend builds passed. Vite Plus reported 125 formatting differences against Prettier. Test deployments, MySQL servers, backups and uploaded objects were removed.

## Local ZIP applications, multipart transfers and backup schedules

Project settings now lists ZIP files placed in the signed-in customer's local application directory. Supported applications can connect to workspace MySQL over the private socket. Access defaults to disconnected and the operator chooses read-only or read and write. The same Node.js ZIP tried to update a product in both modes. Its preview returned stock 12 with read-only access and 21 with writes enabled. The local launcher keeps GitHub approvals empty.

S3 clients can initiate, upload, list, complete and abort multipart transfers. Tests cover a 9 MiB object with parts uploaded out of order, invalid ETags and cancellation. Storage can create temporary GET and PUT links for a single key. Browser tests use real loopback requests. See [local setup and limits](local-laptop.md) for session expiry, part sizes and supported client options.

The MySQL Backups panel saves an hourly or daily schedule. A local worker checks for due work every 15 seconds and makes a consistent snapshot. It retains the newest five automatic copies separately from manual backups. Missed intervals result in one catch-up copy when Stealth and MySQL are available. These local files are unencrypted. The test created a real automatic copy and reopened the panel to verify the interval. Saving a schedule now uses the response directly without a second backup list request.

During review, ENERGY 1 / RHYTHM 2 / MOTION 1. The deployment form shows the local folder and access level alongside the selected application. S3 actions remain scoped to the selected bucket. The backup interval and next run appear beside the server controls. Edge checks cover light and dark themes at 390, 768, 1280, 1440 and 1920 px, reduced motion, Enter and Ctrl+Enter. Public styling, landing and authentication sources remain untouched.

Edge passed 16 scenarios in 3.7 minutes with the external GitHub scenario skipped. Evidence is under %TEMP%/stealth-zip-recheck. Enabling and disabling the schedule returned HTTP 200. Manual restore, automatic backup creation and deletion, MySQL stop and restart, and removal all passed. No deployment rows, ZIP fixtures, test backup files or MySQL containers remained. The public home and sign-in pages returned HTTP 200 with no browser errors. Go tests, vet, TypeScript, seven JS tests, scoped lint, both builds and Prettier passed. Vite Plus reported 125 formatting differences against the project Prettier rules. Windows restart was not tested.

## Remaining

The local preview covers the principal dashboard workflows. Full backend phases 28 through 46 remain incomplete. Operational accounts require MFA, server-backed team permissions and durable audit records. General builds, per-tenant GitHub integration, dedicated execution hosts, DNS and certificates, schema migrations in the live editor, encrypted off-site backups, platform-wide telemetry, verified payments, capacity testing and the beta rollout are outstanding. S3 compatibility is limited to the documented operations. Public deployment remains paused.

## Dashboard design audit and visual concept

Reviewed 10 admin and 12 customer navigation destinations in an isolated local instance, with light and dark at 390, 768, 1280, 1440 and 1920 px. No document-level overflow or uncaught page errors appeared during the navigation pass. Both cross-role requests returned 403. Home, sign-in, sign-up, password recovery, pricing and status returned 200. The keyboard review found incorrect initial focus in Search and missing focus restoration after closing Search or the mobile menu.

See [the audit and redesign plan](../design/dashboard-redesign-audit.md). Captures and the interactive Overview concept are in the task's local visualization folder, with baseline.json recording responsive and keyboard checks. The concept passed theme, size, keyboard drawer, source selection and reduced motion checks in Edge. This step produced a design proposal and evidence. Application implementation and full workflow retesting remain pending.

## Dashboard redesign implementation

Applied the redesigned shell across 22 protected navigation destinations. Both roles have grouped navigation, desktop collapse, a keyboard accessible mobile drawer, stable screen addresses, and separate light and dark tokens. The original Stealth mark is reused. Search now focuses the input and restores focus on dismissal. Admin Overview separates incident triage, build order and session activity. Customer Overview links to the last opened project, its saved service relationships, and scoped release details. Projects use a searchable directory. Mobile architecture opens on the service list and keeps the graph available.

Storage, MySQL, domains, monitoring, support, settings and billing use the new dashboard surfaces and task-specific data labels. The dashboard shell and platform queue use Motion for layout changes, with reduced motion respected. The public beUI MCP catalog and Animated Sidebar documentation informed the navigation pattern. No new frontend dependency was required.

Edge verified light and dark at 390, 768, 1280, 1440 and 1920 px on both roles, for 220 page/theme/width combinations without document overflow. Verified initial Search focus, focus return from Search and the mobile menu, the incident drawer animation, and the customer release drawer and mobile service list. Cross-role access returned 403 in both directions. Home, sign-in, sign-up, forgot/reset password, pricing and public status returned 200 without uncaught JavaScript errors. Public font files returned 200 from the existing laptop instance.

The Edge regression suite passed 16 scenarios, including local Docker examples, laptop storage, S3 multipart, MySQL, and support. The external GitHub scenario was skipped. Go tests, seven JS tests, TypeScript, scoped Vite Plus lint, Prettier, and client and SSR builds passed. Captures and browser-evidence.json are under redesign in the task's local visualization folder. Verification used an isolated laptop database. The existing laptop app remains available on port 8132. Production deployment is paused.

## Dashboard design aligned with the landing page

Reviewed the local landing page in the browser, especially its header, section navigation, and Run workflow. The dashboard now uses the same Slate palette and Timeless Sans, the original mark, monochrome primary actions, a thin moving navigation marker, and a header and workspace frame that share their dividers. Cloud blue is reserved for focus and data such as service links. The admin overview has a compact incident and queue area. Customer overview connects the project architecture, release list and workspace activity with shared rules.

Installed the shadcn/ui table from the configured registry and used it for Projects, preview releases and Build queue. Reused the existing button component for dashboard actions. Imported beUI Status Icon through its public MCP, retained its MIT license, and connected it to actual preview incident status. Checked that opening, acknowledging and restoring a sample incident updates the icon from error to warning to success. Motion and drawer transitions respect reduced motion.

Edge measured the exact same surface and ink colors as the landing page in both themes and confirmed Timeless Sans loaded for admin and customer. Checked 22 navigation destinations at five widths in both themes, for 220 layout checks without document overflow. Verified keyboard focus restoration, the incident drawer, role denials and seven public and authentication routes. The full browser run passed 16 scenarios, skipping external GitHub. After visual checks corrected a wrapped queue status and adjusted the mobile action alignment, the final three dashboard regression scenarios and the full visual matrix passed again.

TypeScript, scoped Vite Plus lint, Prettier, Go, seven JavaScript tests and both builds passed. Captures and evidence.json are in the task's landing-style visualization directory. The updated dashboard assets returned 200 from the demo instance on port 8137. The demo accounts remain available locally.

## Unslop design pass

- Stealth gives workspace owners a place to manage projects and gives platform operators a place to triage incidents and builds.
- The interface is quiet, precise and legible at a glance.
- Graphite surfaces and the original Stealth mark carry the look of an operations console.
- The service topology and the incident and build queue panels are the visual priorities on their respective overviews.
- A slim blue marker shows the current destination. The same blue identifies focus and service connections.

The initial review found that the nav, canvas and panel surfaces blended together in dark mode. Navigation groups and table headings used tightly tracked uppercase labels, the overview sections shared one large outline, and empty storage screens devoted more space to decoration than to their message. Pricing hid common limits behind individual disclosures. The error page used a light-only layout.

The dashboard now has a 240 px rail, clearer surface levels and more consistent spacing between controls, tables and panels. The customer overview has a responsive topology with visible connections on wide layouts and a text list of links below. Admin overview keeps incidents, the queue and session activity easy to scan. Resource pages and drawers inherit the new panel styling. Pricing exposes three limits for each plan and keeps the remaining limits in keyboard-operable disclosures. Status groups the health result, its source and the time of the last check. The error page follows the active theme and links back to the landing page. Interactive movement is limited to action feedback, navigation, and drawers, with reduced motion supported.

The design pass used [Unslop by Damir Sokolovsky](https://heydamir.design/unslop), licensed under CC BY 4.0.

Edge checked all 22 dashboard destinations in both themes at 390, 768, 1280, 1440 and 1920 px. The 220 dashboard and 86 public and error layout checks passed without document overflow or uncaught page errors. Pricing, Status and the error page also passed at 320 px. The mobile menu and Search returned focus after Escape. Keyboard input changed the billing cycle, opened plan details and refreshed the health check in both themes. Cross-role access returned 403 in both directions. All 20 landing and authentication screenshots matched their baseline captures.

The local workflow suite passed 16 scenarios, including Docker examples, laptop storage, MySQL, and support. The external GitHub scenario was skipped. The final five dashboard and public-page regression tests passed after the spacing and error-message refinements. Go tests, vet, seven JavaScript tests, TypeScript, scoped lint, Prettier for changed files, and the client and SSR builds passed. The repository-wide Prettier check flags 13 files in the installed Unslop skill. Vite Plus also reports formatting differences against Prettier.

Captures and `browser-evidence.json` are under `%TEMP%/stealth-unslop-evidence/after`. Before captures are in the adjacent `before` directory. All verification ran on the laptop with isolated preview data. Production deployment remains paused.

## Architecture attribution

The Architecture canvas hides the corner credit through [React Flow's attribution option](https://reactflow.dev/api-reference/types/pro-options). Edge verified the diagram in light and dark modes at 390, 768, 1280, 1440 and 1920 px. The service nodes, connections, keyboard-operated Fit view, minimap, and service list passed. Six public routes rendered successfully. TypeScript, scoped lint, Prettier, and both frontend builds passed.

The updated demo is available on port 8138 with the existing demo accounts. Captures are in `%TEMP%/stealth-attribution-evidence`.

## Service technology logos

Architecture, the service list, the service panel, and the Overview topology now show the logo and name of the technology chosen for a service. The six choices are Laravel, Python, React, Node.js, Go, and Next.js. New Service and Settings use keyboard-operable choices with a clear option to remove the label. The technology is display metadata in the browser preview. The labeled examples put React and Laravel in atlas-store and Go and Python in relay-api. The snapshot endpoint accepts the known technology IDs and preserves them when restoring a copy.

Laravel and Next.js reuse the project's existing assets. The other logos are served from local copies of project artwork. [Python Software Foundation](https://www.python.org/community/logos/), [React](https://github.com/reactjs/react.dev/blob/main/public/images/brand/logo_dark.svg), [Node.js](https://nodejs.org/en/about/branding), [Go](https://go.dev/blog/go-brand/Go-Logo/SVG/).

Edge verified the canvas and chooser at 390, 768, 1280, 1440 and 1920 px in both themes. All logos rendered, the chooser stayed within the viewport, and the keyboard could select, save and edit a label. Labels survived a reload and a snapshot restore. Seven public and authentication routes rendered. Captures are in `%TEMP%/stealth-tech-evidence`.

Four Edge regression scenarios passed for both dashboard roles, project backups, and service controls. Go tests and vet, seven JavaScript tests, TypeScript, scoped lint, Prettier, and the client and SSR builds passed. The refreshed demo on port 8138 accepts both existing demo accounts.

## Local demo sign-in

The login page puts Admin demo and Customer demo in the upper-left corner when the isolated demo opts in. The sign-in handler accepts one of the two roles, verifies the password of its fixed demo account on the server, checks the stored role, and opens a standard session. The launch process provides the passwords through `STEALTH_DEMO_ADMIN_PASSWORD` and `STEALTH_DEMO_CUSTOMER_PASSWORD` in memory. The `STEALTH_DEMO_LOGIN=1` opt-in also requires the local environment, a direct loopback connection and an origin matching `APP_URL`. Cross-origin POST requests are rejected.

Edge passed both sign-ins, cross-role denials, sign-out, keyboard activation, and 12 responsive checks across both themes at 320, 390, 768, 1280, 1440 and 1920 px. Seven public and authentication paths rendered with the demo disabled. Standard login screenshots in both themes matched the previous captures. Go tests and vet, TypeScript, seven JavaScript tests, scoped lint, Prettier, and both frontend builds passed. The demo is running at `http://127.0.0.1:8138/login`. Captures are under `%TEMP%/stealth-quick-demo-evidence`.

## 2026-12-29 · Production page audit

The landing page keeps the saved appearance, renders the original Cloud accent, and shares menu data between desktop and mobile. The menu closes on navigation, Escape and breakpoint changes. The selected hero tab owns its progress indicator. Compute pricing links reach the calculator. Support, sales and abuse links lead to the existing private inbox, including after sign-in. Dashboard redirects are scoped to the signed-in role. The auth forms associate each validation error with its input.

The compact dashboard rail keeps its links visible. Project lists and naming controls share components. Mobile inventory rows show all fields with labels. The admin totals link to the underlying directories. Unconnected sections describe their availability and offer a working next step. Ticket history and customer names load in batches for the scoped inbox. Reopening a ticket preserves a draft after a concurrent resolution.

Chromium used an isolated loopback app with SSR, a separate PostgreSQL container and local static hosting. The evidence archive contains 140 full-page captures of 35 route and permission states at 390 and 1440 px in both themes. Checks at 320, 390, 768, 1280, 1440 and 1920 px found no page overflow. The screenshots include valid and expired reset links, a published project, both dashboard roles, the two dashboard aliases, access denials and a missing page. The local report records expected 403 and 404 document responses separately. No unexpected console errors or asset failures were observed on those pages.

Five Playwright scenarios passed, covering keyboard and mobile menus, theme retention, role navigation, project isolation, static hosting and support. The optional Node.js lifecycle test was skipped because the production runner owns the engine lock. No customer backend was launched for testing. Go tests and vet, seven JavaScript tests, TypeScript, standalone Oxlint and the client and SSR builds passed. The native lint tools required local CPU emulation. Vite Plus reported formatting differences from Prettier. The Prettier ignore list now covers generated Playwright output and the installed Unslop package alongside its earlier name.

## 2026-12-30 · Workspace UI and page audit

The release exposed 12 customer destinations and 10 admin destinations. The audit included the project detail page, dashboard aliases, access denials, the home page, authentication and password reset states, public status and the missing page.

- The old rail pushed account controls below the fold on short laptops. The rail now scrolls independently of its footer. Search pages supports Ctrl+K or Command+K, Enter and Escape and only lists the current role's destinations.
- Projects previously opened to a short instruction pointing at a distant button. The first project action now sits beside an isometric illustration using the original mark. The project directory shows saved service counts and hosting state, with labeled mobile rows. Overview shows up to three services from the latest project. The data model has no production service connections, so the view draws no inferred links.
- Project details separate static and backend publishing from service definitions. Release, domain, project and customer directories filter the current page. Account settings group profile details and theme access.
- Storage now exposes batch actions on selection and keeps file actions in the mobile row. The database preview exposes its existing confirmed deletion flow. Monitoring opens the selected service's activity. Local tools load after hydration to keep browser data out of server rendering. Empty inboxes and filtered views distinguish missing data from a search with no matches.
- Billing and Finance share the public compute pricing inputs. The estimate changes locally. Payments, invoices and revenue reporting remain disconnected.
- Administration shows application health and inventory. Incidents distinguishes application reachability from incident reporting. Build queue and Infrastructure label the missing runner and capacity feeds. System settings exposes browser appearance. Admin activity lists the last 20 administrator ticket actions without message bodies. This is limited to support history. No platform-wide audit feed was added.
- Public styles and authentication screens retain their appearance. The landing calculator and public status check share their existing logic with the workspace. The design pass used [Unslop by Damir Sokolovsky](https://heydamir.design/unslop), CC BY 4.0.

Chromium checked 35 route and permission states in light and dark themes at 320, 390, 768, 1280, 1440 and 1920 px on a loopback SSR app with isolated PostgreSQL and local static hosting. All 420 layout checks fit the viewport. The final pass reported no unexpected browser errors. The two cross-role requests returned 403 and the missing page returned 404. Captures and reports are in the stealth-ui-audit-20261230.zip evidence archive. Additional mobile checks covered a file upload and selection, sample MySQL rows, monitoring after reload and activity filters.

Six Playwright scenarios passed, including keyboard navigation, compute estimates, theme and mobile controls, workspace isolation, static publishing and support. The optional live Node.js runner scenario was skipped. Go tests and vet, seven JavaScript tests, TypeScript, Oxlint and client and SSR builds passed. Vite Plus required CPU emulation and reported formatter differences against Prettier.

## 2026-12-30 · Sidebar redesign

Local snapshot `f741601` preserves the release before the sidebar work. The customer and admin dashboards now share a graphite sidebar and mobile menu. A solid blue row and side marker identify the current page. Groups fold independently, and the compact desktop view keeps every destination accessible even when a group was folded. It remembers the width for the current tab. The account and preferences controls stay visible as the navigation scrolls.

Chromium checked 44 combinations of customer and admin sessions, light and dark themes, and drawer, full or compact navigation at 320, 390, 768, 901, 1280, 1440 and 1920 px. Each view had one current destination, the expected role links and a visible footer, with no horizontal overflow or browser errors. At 390 × 844 all 12 customer links fit without scrolling and keep 44 px touch targets. Smaller screens scroll inside the menu. The before and after screenshots and measurements are in `stealth-sidebar-20261230.zip`.

Go tests and vet, seven JavaScript tests, TypeScript, standalone Oxlint and the client and SSR builds passed. Vite Plus needed CPU emulation and reported formatting differences against Prettier in 128 files.

Six Playwright scenarios passed. They cover keyboard group toggles, compact labels and reloads, switching from a mobile drawer to desktop, route focus, cross-role denials, theme retention, public menus, search, static publishing and support. The optional Node.js backend runner test was skipped. A separate browser pass checked home, login, sign-up, password recovery, public status and signed-out redirects on the loopback SSR app.

## 2026-12-30 · Application bug audit

The audit started from local commit `063d766`. It covered registered routes, customer and admin access, project and publishing operations, support, browser previews, public pages and the runner client. The baseline Go suite passed with 39.8% statement coverage across all packages, including legacy packages outside the current web routes.

- A project deletion based on an old revision could remove newly added services or releases. Service additions and removals, publishing and unpublishing, successful backend deployments and rollbacks now update the parent revision and modification time under the project lock. An old confirmation is rejected and the user must review the updated project. The Overview order now reflects this work.
- In Storage, checking one file and deleting a different row removed the checked file. Row deletion now names and removes its own target. Bulk actions use the current selection. Filtering clears selection and folder navigation clears the old search. A failed write in a second tab leaves the original bucket open. File names follow the same case-sensitive comparison on upload, transfer and rename.
- Activity Logs previously restored a cleared service filter after a reload. Monitoring and Activity Logs now keep the selected service in the URL and clear it when returning to the full list. Opening a preview no longer writes the fallback state over previously stored data.
- Scrolling outside an open dashboard dialog moved the underlying page by 250 px at 390 × 575. Repeating the wheel input after the change left the page in place. Closing the dialog restores scrolling.
- The runner output buffer accepted a 24 KiB stream in full through a promoted reader method. The new buffer drains the stream and retains 12 KiB. The dashboard can now decode the bounded JSON response when both logs expand through escaping.

Verification used a disposable PostgreSQL database, loopback app, SSR and a read-only static-site server. Eight Playwright scenarios passed, including a two-tab project conflict, file and bulk deletion, failed storage writes, a SELECT query and a database backup restore after deletion. The optional backend lifecycle scenario stayed disabled because the production runner owns the engine lock. The Go feature suite exercised backend calls with a local HTTP fixture.

The browser checked 34 route and permission states across both themes and six widths from 320 to 1920 px. All 408 layout checks fit. Both cross-role requests returned 403 and the missing page returned 404. There were no unexpected browser errors. Another 25 checks used long file, bucket and database names. Captures, layout results and test summaries are in `stealth-bug-audit-20261230.zip`.

Go tests, go vet, seven JavaScript tests, TypeScript, standalone Oxlint, Prettier and client and SSR builds passed. Vite Plus required local CPU emulation and reported formatting differences against Prettier in 128 files.

## 2026-12-30 · Follow-up audit of failed requests and stale views

The follow-up started from local commit `4634943`. Four defects were reproduced.

- Two invalid uploads in separate projects could exhaust both backend slots. The app and runner now use the same ZIP reader to check for a single valid server.cjs up to 96 KiB. The first check precedes slot reservation. A feature test verifies that wrong, empty and oversized entries neither create reservations nor reach the runner. Existing reservations are untouched because they can identify workloads after a lost response. Site and backend forms also reject empty or oversized files before submission.
- The sixth ticket within one minute showed a credentials warning. Support now returns HTTP 429 with Retry-After. The form displays the wait in seconds and keeps the draft. A feature test checks the real limit and a browser test checks retry after a simulated 429.
- A tab with an outdated unpublish dialog allowed a second confirmation after a conflict. The affected site, backend and rename dialogs now require reopening after a revision conflict. Backend HTTP 409 responses identify the revision field. Two tabs reproduced the site conflict and verified that the original confirmation stays disabled.
- Following a bookmark to an empty database while editing a row in another database could leave a blank page. Switching databases now clears the editor, row and snapshot. The browser regression test checks that the target opens without an exception.

Eight Playwright scenarios passed with a disposable PostgreSQL database and loopback servers. The optional Node.js lifecycle scenario stayed disabled because the production runner holds the engine lock. Go feature tests used an HTTP fixture for runner calls. The browser checked keyboard navigation, both dashboard roles and public pages. All 408 layout checks across 34 route states, two themes and six widths from 320 to 1920 px fit without unexpected browser errors. The two cross-role requests returned 403 and the missing page returned 404.

Go tests, go vet, seven JavaScript tests, TypeScript, standalone Oxlint and client and SSR builds passed. Vite Plus required CPU emulation and reported formatting differences against Prettier in 129 files. The captures, route report and verification summaries are in `stealth-audit-followup-20261230.zip`.

## 2026-12-30 · Backend operations and account security

The customer dashboard now shows backend releases and hostnames alongside static hosting. Monitoring shows accepted requests during the current minute and requests in flight. A failed update can coexist with a running release. The dashboard distinguishes a stopped backend, a reservation without a release and an unavailable runner. Notifications shows current backend issues and recent support responses. Activity Logs reads the latest changes from existing project, service and published site records. It cannot reconstruct deleted records or earlier revisions. Simulated tools remain in a separate browser preview.

Administrators can review stopped backends, failed deployments, the current runner operation and slot utilization. The runner has one mutation slot and rejects concurrent changes, so there is no waiting list to report. Its private overview omits application source, logs, failure text and container details. The dashboard selects projects by owner before displaying customer data.

Both roles can change their own password from Settings. The server requires the current password, limits attempts and records a successful change by user ID. A two-browser test verified that the initiating browser stayed signed in and the second session returned to login.

The loopback app used an isolated PostgreSQL instance, SSR, a read-only site server and a runner fixture. Chromium checked 34 route states at six widths from 320 through 1920 px in both themes. The 408 checks found no horizontal overflow or unexpected browser errors. Cross-role requests returned 403. Nine Playwright tests passed, including static publishing, keyboard navigation, support and the password change. The optional Node.js lifecycle test stayed disabled while the production runner owned the engine lock. An encrypted dump of the test database restored into an empty database with matching counts for users, projects, backend records, support messages and published site assets. That test contained no published assets.

Go tests, vet, seven JavaScript tests, TypeScript, Prettier, standalone Oxlint and the client and SSR builds passed. Vite Plus required local CPU emulation and reported formatting differences against Prettier in 131 files.

Hosted object storage, managed MySQL, GitHub deployment, outbound recovery mail, verified payments, off-site recovery and load testing remain open. The new request counts and application slots do not measure historical resource usage or host capacity. The private beta readiness criteria are still open.

## 2026-12-31 · Project architecture canvas

Project details open with an interactive map of the customer's service definitions. Nodes show their type, and the sidebar contains the same services and their directed connections. Customers can drag nodes, move a focused node with the keyboard, fit or zoom the map, arrange nodes automatically and create connections with either the ports or the labeled selectors. The list is the default on narrow screens. Static and backend deployment controls and the project address follow the architecture panel.

A new PostgreSQL migration stores the diagram per project. The save checks the customer role, project ownership, service membership and project revision in a transaction. Removing a service removes its entries from the displayed diagram. The map documents dependencies. Deployment and network settings are managed through their existing workflows.

Playwright verified node dragging and keyboard movement, port and selector connections, zoom, fit, saving, reloading, removing a link and a conflict between two tabs. Light and dark layouts fit at 320, 390, 768, 1280, 1440 and 1920 px. The mobile check confirms that the Add service action sits above the view controls. Workspace privacy, role navigation and landing keyboard and touch checks passed in the same isolated environment. The captures are `stealth-architecture-light.png`, `stealth-architecture-dark.png` and `stealth-architecture-mobile.png`.

Go tests and vet, TypeScript, seven JavaScript tests, standalone Oxlint, Prettier and both frontend builds passed. Vite Plus could not start its native formatter on the VPS CPU. The compatible run reported its formatting differences against the repository's Prettier style.

Deployed to [nazxf.my.id](https://nazxf.my.id) at 02:40 UTC. The architecture migration completed and the public health endpoint returned HTTP 200. The public project stylesheet changed to `WorkspaceProjects-CizPHIPC.css` and the new architecture assets matched the verified build. The landing, sign-in, sign-up, password recovery and public status pages loaded without browser errors. Unauthenticated dashboard and admin visits reached sign-in.
