import {
  AccountCard,
  ResourceStrip,
  RecentChanges,
  type Usage,
  type Week,
} from './WorkspaceInsights';
import { DomainChecks, type DomainCheck } from './DomainChecks';
import { AccountPassword } from './AccountPassword';
import { Link } from '@inertiajs/react';
import { lazy, Suspense, useState, useEffect } from 'react';
import {
  FeaturedProject,
  ProjectRows,
  type Service,
  type ProjectSummary,
} from './WorkspaceProjects';
import {
  BackendPanel,
  WorkspaceUpdates,
  type Backend,
  type RunnerSummary,
} from './Runtime';
import { AdminOperations, CostEstimate } from './Operations';
import { Filter, ResourceStart } from './WorkspaceTools';
import {
  ArrowRight,
  ExternalLink,
  Activity,
  Globe,
  Rocket,
  ChevronRight,
  Monitor,
  Database,
  Boxes,
  type LucideIcon,
} from 'lucide-react';

const LocalTools = lazy(() => import('./LocalTools'));

export type Section = {
  key: string;
  title: string;
  url: string;
  status?: string;
};

type PublishedSite = {
  projectId: number;
  projectName: string;
  revision: number;
  publishedAt: string;
  url: string;
};

export type SectionData = {
  section: Section;
  usage?: Usage;
  platformWeek?: Week;
  openTickets?: number;
  sectionDetail: string;
  recentProjects?: ProjectSummary[] | null;
  featuredServices?: Service[] | null;
  supportActions?:
    { ticketId: number; action: string; createdAt: string }[] | null;
  backends?: Backend[];
  runnerCheckedAt?: string;
  runnerSummary?: RunnerSummary;
  workspaceEvents?:
    | {
        resourceId: number;
        projectId: number;
        name: string;
        action: string;
        occurredAt: string;
      }[]
    | null;
  domainTargets?: ProjectSummary[] | null;
  domainChecks?: DomainCheck[] | null;
  publishedSites?: PublishedSite[] | null;
  sitePages?: { previous: string; next: string };
  adminMetrics?: {
    customers: number;
    projects: number;
    publishedSites: number;
    backendApplications: number;
    mysql: {
      version: string;
      databases: number;
      capacity: number;
      bytes: number;
    } | null;
    storageBytes: number;
    storageLimit: number;
  };
  adminCustomers?: {
    id: number;
    name: string;
    email: string;
    projects: number;
    createdAt: string;
  }[];
  adminProjects?: {
    id: number;
    name: string;
    customerName: string;
    customerEmail: string;
    staticRevision: number | null;
    staticPublishedAt: string | null;
    backendProjectId: number | null;
  }[];
  adminPages?: { previous: string; next: string; total?: number };
};

const date = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

export function DashboardSection({
  section,
  sectionDetail,
  usage,
  platformWeek,
  openTickets,
  recentProjects,
  featuredServices,
  supportActions,
  backends,
  runnerCheckedAt,
  runnerSummary,
  workspaceEvents,
  domainChecks,
  domainTargets,
  publishedSites,
  sitePages,
  adminMetrics,
  adminCustomers,
  adminProjects,
  adminPages,
  auth,
  openPreferences,
  Icon,
}: SectionData & {
  auth: { name: string; email: string; role: 'admin' | 'customer' };
  openPreferences: () => void;
  Icon: LucideIcon;
}) {
  const admin = auth.role === 'admin';
  const overview = section.key === 'overview' && !admin;
  const sites = !admin && ['deployments', 'domains'].includes(section.key);
  const settings = section.key === 'settings';
  const adminOverview = admin && section.key === 'overview';
  const showAdminCustomers = admin && section.key === 'customers';
  const showAdminProjects = admin && section.key === 'services';
  const [query, change] = useState('');
  const match = (...values: string[]) =>
    values.join(' ').toLowerCase().includes(query.trim().toLowerCase());
  const customers = adminCustomers?.filter((item) =>
    match(item.name, item.email),
  );
  const projects = adminProjects?.filter((item) =>
    match(item.name, item.customerName, item.customerEmail),
  );
  const publications = publishedSites?.filter((item) =>
    match(item.projectName, item.url),
  );
  const filterLabel =
    sitePages?.previous ||
    sitePages?.next ||
    adminPages?.previous ||
    adminPages?.next
      ? 'Filter this page'
      : sites
        ? 'Search hosting'
        : showAdminCustomers
          ? 'Search customers'
          : 'Search projects';
  const filter = <Filter label={filterLabel} query={query} change={change} />;
  const localPage =
    !admin &&
    (['storage', 'databases', 'monitoring', 'notifications'].includes(
      section.key,
    ) ||
      section.key === 'activity-logs');
  const [preview, setPreview] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    setPreview(!!window.location.hash);
  }, [section.key]);
  if (localPage) {
    const loading = <p role="status">Opening workspace…</p>;
    const tools = !mounted ? (
      loading
    ) : (
      <Suspense fallback={loading}>
        <LocalTools
          page={
            section.key as
              | 'storage'
              | 'databases'
              | 'monitoring'
              | 'notifications'
              | 'activity-logs'
          }
          email={auth.email}
        />
      </Suspense>
    );
    if (section.key === 'storage' || section.key === 'databases') return tools;
    return (
      <main className="sd-workspace-home">
        <div className="sd-page-heading">
          <h1>{section.title}</h1>
        </div>
        {section.key === 'monitoring' && <ResourceStrip usage={usage} />}
        <WorkspaceUpdates
          section={section}
          backends={backends}
          runnerCheckedAt={runnerCheckedAt}
          workspaceEvents={workspaceEvents}
          supportActions={supportActions}
        />
        <details
          className="sd-preview-tools"
          open={preview}
          onToggle={(e) => setPreview(e.currentTarget.open)}
        >
          <summary>Browser preview · Simulated services</summary>
          {preview && tools}
        </details>
      </main>
    );
  }

  return (
    <main className="sd-workspace-home">
      <div className="sd-page-heading">
        <div>
          <h1>{section.title}</h1>
          {(sites || showAdminCustomers || showAdminProjects) && (
            <p>{sectionDetail}</p>
          )}
          {sites &&
            Boolean(publishedSites?.length || backends?.length) &&
            filter}
          {overview && (
            <p>Projects, usage and recent changes in your workspace.</p>
          )}
          {adminOverview && (
            <p>Check platform health and review hosting records.</p>
          )}
        </div>
        {overview && Boolean(recentProjects?.length) && (
          <Link className="sd-primary" href="/dashboard">
            Open projects <ArrowRight aria-hidden="true" />
          </Link>
        )}
      </div>
      {overview ? (
        <>
          <ResourceStrip usage={usage} />
          <div className="sd-overview-grid">
            {recentProjects?.length ? (
              <FeaturedProject
                project={recentProjects[0]}
                services={featuredServices ?? []}
              />
            ) : (
              <section className="sd-panel wi-intro">
                <ResourceStart
                  icon={Boxes}
                  title="Start with a project"
                  action={
                    <Link className="sd-border" href="/dashboard">
                      Get started
                      <ArrowRight aria-hidden="true" />
                    </Link>
                  }
                >
                  Create a project to publish a site or deploy your backend.
                </ResourceStart>
              </section>
            )}
            <section className="sd-panel sd-feeds">
              <div className="sd-panel-head">
                <h2>Workspace tools</h2>
              </div>
              <Link href="/dashboard/deployments">
                <Rocket aria-hidden="true" />
                Published releases
                <ChevronRight aria-hidden="true" />
              </Link>
              <Link href="/dashboard/domains">
                <Globe aria-hidden="true" />
                Hosted domains
                <ChevronRight aria-hidden="true" />
              </Link>
              <Link href="/dashboard/databases">
                <Database />
                Private MySQL
                <ChevronRight />
              </Link>
              <Link href="/status">
                <Activity aria-hidden="true" />
                Platform status
                <ChevronRight aria-hidden="true" />
              </Link>
            </section>
          </div>
          <RecentChanges events={workspaceEvents ?? []} />
          {recentProjects && recentProjects.length > 1 && (
            <section className="sd-panel">
              <div className="sd-panel-head">
                <h2>Other recent projects</h2>
              </div>
              <ProjectRows projects={recentProjects.slice(1)} />
            </section>
          )}
        </>
      ) : sites ? (
        <>
          {section.key === 'domains' && (
            <DomainChecks
              items={domainChecks ?? []}
              targets={domainTargets ?? []}
            />
          )}
          <BackendPanel
            items={backends}
            checkedAt={runnerCheckedAt}
            mode={section.key}
            query={query}
          />
          <section className="sd-panel" aria-labelledby="sd-published-sites">
            <div className="sd-panel-head">
              <h2 id="sd-published-sites">
                {section.key === 'domains'
                  ? 'Static hostnames'
                  : 'Published static releases'}
              </h2>
            </div>
            {publications?.length ? (
              <ul className="sd-publications">
                {publications.map((site) => (
                  <li key={site.projectId}>
                    <span className="sd-resource-icon">
                      <Icon aria-hidden="true" />
                    </span>
                    <div className="sd-publication">
                      <Link href={`/dashboard/projects/${site.projectId}`}>
                        {site.projectName}
                      </Link>
                      {section.key === 'domains' && <p>Managed hostname</p>}
                      {section.key === 'deployments' && (
                        <p>
                          Release {site.revision} ·{' '}
                          <time dateTime={site.publishedAt}>
                            {date.format(new Date(site.publishedAt))} UTC
                          </time>
                        </p>
                      )}
                    </div>
                    {site.url ? (
                      <a href={site.url} target="_blank" rel="noreferrer">
                        {section.key === 'domains'
                          ? new URL(site.url).host
                          : 'Open site'}
                        <ExternalLink aria-hidden="true" />
                      </a>
                    ) : (
                      <p>Hosting origin unavailable</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <ResourceStart
                icon={Icon}
                title={
                  query
                    ? 'No matching sites'
                    : sitePages?.previous
                      ? 'No more sites'
                      : section.key === 'domains'
                        ? 'No static domains yet'
                        : 'No static releases yet'
                }
                action={
                  query ? (
                    <button className="sd-border" onClick={() => change('')}>
                      Clear search
                    </button>
                  ) : (
                    <Link className="sd-border" href="/dashboard">
                      Open projects
                      <ArrowRight aria-hidden="true" />
                    </Link>
                  )
                }
              >
                {query
                  ? 'Try another project name or hostname.'
                  : section.key === 'domains'
                    ? 'Publish a static site to get a managed hostname.'
                    : 'Deploy a ZIP or a public GitHub branch from your project.'}
              </ResourceStart>
            )}
            {(sitePages?.previous || sitePages?.next) && (
              <nav className="sp-pages" aria-label="Published site pages">
                {sitePages.previous && (
                  <Link href={sitePages.previous}>Previous</Link>
                )}
                {sitePages.next && <Link href={sitePages.next}>Next</Link>}
              </nav>
            )}
          </section>
        </>
      ) : settings ? (
        <>
          <AccountCard {...auth} admin={admin} />
          <AccountPassword />
          <section className="sd-panel">
            <div className="sd-fact">
              <div>
                <h2>Appearance</h2>
                <p>Choose a light or dark theme, or match your system.</p>
              </div>
              <button className="sd-border" onClick={openPreferences}>
                <Monitor aria-hidden="true" />
                Change theme
              </button>
            </div>
          </section>
        </>
      ) : section.key === 'billing' || section.key === 'finance' ? (
        <>
          <ResourceStrip usage={usage} />
          <CostEstimate admin={admin} />
        </>
      ) : showAdminCustomers ? (
        <section
          className="sd-panel sd-data-panel"
          aria-label="Customer accounts"
        >
          <div className="sd-panel-head">
            <h2>Customer directory</h2>
            {Boolean(adminCustomers?.length) && filter}
          </div>
          {customers?.length ? (
            <div className="sd-data-scroll" tabIndex={0}>
              <table className="sd-data-table">
                <thead>
                  <tr>
                    <th scope="col">Customer</th>
                    <th scope="col">Email</th>
                    <th scope="col">Projects</th>
                    <th scope="col">Registered</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id}>
                      <th scope="row">
                        <div className="sd-customer">
                          <i aria-hidden="true">
                            {Array.from(customer.name)[0]?.toUpperCase()}
                          </i>
                          {customer.name}
                        </div>
                      </th>
                      <td data-label="Email">{customer.email}</td>
                      <td data-label="Projects">{customer.projects}</td>
                      <td data-label="Registered">
                        <time dateTime={customer.createdAt}>
                          {date.format(new Date(customer.createdAt))} UTC
                        </time>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="sd-panel-empty">
              {query
                ? 'No matches on this page.'
                : adminPages?.previous
                  ? 'No customers on this page.'
                  : 'No customer accounts have registered.'}
            </p>
          )}
          <nav className="sp-pages" aria-label="Customer pages">
            {adminPages?.previous && (
              <Link href={adminPages.previous}>Previous</Link>
            )}
            <span>
              {adminPages?.total}{' '}
              {adminPages?.total === 1 ? 'customer' : 'customers'}
            </span>
            {adminPages?.next && <Link href={adminPages.next}>Next</Link>}
          </nav>
        </section>
      ) : showAdminProjects ? (
        <section
          className="sd-panel sd-data-panel"
          aria-label="Project inventory"
        >
          <div className="sd-panel-head">
            <h2>Project inventory</h2>
            {Boolean(adminProjects?.length) && filter}
          </div>
          {projects?.length ? (
            <div className="sd-data-scroll" tabIndex={0}>
              <table className="sd-data-table">
                <thead>
                  <tr>
                    <th scope="col">Project</th>
                    <th scope="col">Customer</th>
                    <th scope="col">Static hosting</th>
                    <th scope="col">Backend</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((project) => (
                    <tr key={project.id}>
                      <th scope="row">{project.name}</th>
                      <td data-label="Customer">
                        {project.customerName}
                        <small>{project.customerEmail}</small>
                      </td>
                      <td data-label="Static hosting">
                        <span
                          className="sd-state"
                          data-live={Boolean(project.staticPublishedAt)}
                        >
                          {project.staticPublishedAt
                            ? `Published · v${project.staticRevision}`
                            : 'Unpublished'}
                        </span>
                      </td>
                      <td data-label="Backend">
                        {project.backendProjectId
                          ? 'Workload recorded'
                          : 'No backend workload'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="sd-panel-empty">
              {query
                ? 'No matches on this page.'
                : adminPages?.previous
                  ? 'No projects on this page.'
                  : 'No projects have been created.'}
            </p>
          )}
          {(adminPages?.previous || adminPages?.next) && (
            <nav className="sp-pages" aria-label="Project pages">
              {adminPages.previous && (
                <Link href={adminPages.previous}>Previous</Link>
              )}
              {adminPages.next && <Link href={adminPages.next}>Next</Link>}
            </nav>
          )}
        </section>
      ) : (
        <AdminOperations
          auth={auth}
          platformWeek={platformWeek}
          openTickets={openTickets}
          section={section}
          runnerSummary={runnerSummary}
          backends={backends}
          adminMetrics={adminMetrics}
          supportActions={supportActions}
          openPreferences={openPreferences}
        />
      )}
    </main>
  );
}
