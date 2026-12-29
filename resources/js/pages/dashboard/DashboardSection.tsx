import { Link } from '@inertiajs/react';
import { lazy, Suspense } from 'react';
import { ProjectRows } from './WorkspaceProjects';
import {
  ArrowRight,
  ExternalLink,
  Activity,
  Globe,
  Rocket,
  LifeBuoy,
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
  sectionDetail: string;
  recentProjects?: { id: number; name: string }[] | null;
  publishedSites?: PublishedSite[] | null;
  sitePages?: { previous: string; next: string };
  adminMetrics?: {
    customers: number;
    projects: number;
    publishedSites: number;
    backendApplications: number;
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
  recentProjects,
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
  const statusLink = ['incidents', 'monitoring'].includes(section.key);
  const localPage =
    !admin &&
    (['storage', 'databases', 'monitoring', 'notifications'].includes(
      section.key,
    ) ||
      section.key === 'activity-logs');
  const unavailable = !(
    overview ||
    sites ||
    settings ||
    adminOverview ||
    showAdminCustomers ||
    showAdminProjects
  );

  if (localPage)
    return (
      <Suspense
        fallback={
          <main className="sd-workspace-home">
            <p role="status">Opening browser preview…</p>
          </main>
        }
      >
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

  return (
    <main className="sd-workspace-home">
      <div className="sd-page-heading">
        <div>
          <h1>{section.title}</h1>
          {(sites ||
            settings ||
            adminOverview ||
            showAdminCustomers ||
            showAdminProjects) && <p>{sectionDetail}</p>}
        </div>
        {section.status && !unavailable && (
          <span className="sd-page-status">{section.status}</span>
        )}
        {overview && (
          <Link className="sd-primary" href="/dashboard">
            Open projects <ArrowRight aria-hidden="true" />
          </Link>
        )}
      </div>
      {overview ? (
        <>
          <section className="sd-panel" aria-labelledby="sd-recent-projects">
            <div className="sd-panel-head">
              <h2 id="sd-recent-projects">Recent projects</h2>
            </div>
            {recentProjects?.length ? (
              <ProjectRows projects={recentProjects} />
            ) : (
              <p className="sd-panel-empty">
                Create a project to organize your services and publish a site.
              </p>
            )}
          </section>
          <nav className="sd-shortcuts" aria-label="Project tools">
            <Link href="/dashboard/deployments">
              <Rocket />
              Published releases
            </Link>
            <Link href="/dashboard/domains">
              <Globe />
              Hosted domains
            </Link>
            <Link href="/status">
              <Activity />
              Platform status
            </Link>
          </nav>
        </>
      ) : sites ? (
        <section className="sd-panel" aria-labelledby="sd-published-sites">
          <div className="sd-panel-head">
            <h2 id="sd-published-sites">
              {section.key === 'domains'
                ? 'Managed hostnames'
                : 'Published static releases'}
            </h2>
          </div>
          {publishedSites?.length ? (
            <ul className="sd-publications">
              {publishedSites.map((site) => (
                <li key={site.projectId}>
                  <div className="sd-publication">
                    <Link href={`/dashboard/projects/${site.projectId}`}>
                      {site.projectName}
                    </Link>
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
            <div className="sp-empty-projects">
              <Icon aria-hidden="true" />
              <h2>
                {sitePages?.previous
                  ? 'No results on this page'
                  : 'No published sites yet'}
              </h2>
              {!sitePages?.previous && (
                <>
                  <p>
                    Publish a static site from a project to see its{' '}
                    {section.key === 'domains' ? 'hostname' : 'release'} here.
                  </p>
                  <Link className="sd-border" href="/dashboard">
                    Open projects <ArrowRight />
                  </Link>
                </>
              )}
            </div>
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
      ) : settings ? (
        <section className="sd-panel" aria-labelledby="sd-account-details">
          <div className="sd-panel-head">
            <h2 id="sd-account-details">Account details</h2>
            <button className="sd-border" onClick={openPreferences}>
              Appearance
            </button>
          </div>
          <dl className="sd-account-details">
            <div>
              <dt>Name</dt>
              <dd>{auth.name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{auth.email}</dd>
            </div>
            <div>
              <dt>Workspace</dt>
              <dd>Personal workspace</dd>
            </div>
          </dl>
        </section>
      ) : adminOverview ? (
        <>
          <section
            className="sd-admin-metrics"
            aria-label="Current platform totals"
          >
            {(
              [
                ['Customers', adminMetrics?.customers, '/admin/customers'],
                ['Projects', adminMetrics?.projects, '/admin/services'],
                [
                  'Published sites',
                  adminMetrics?.publishedSites,
                  '/admin/services',
                ],
                [
                  'Backend projects',
                  adminMetrics?.backendApplications,
                  '/admin/services',
                ],
              ] as const
            ).map(([label, value, href]) => (
              <Link key={label} href={href}>
                <span>{label}</span>
                <strong>{value ?? '—'}</strong>
                <ArrowRight aria-hidden="true" />
              </Link>
            ))}
          </section>
          <nav className="sd-shortcuts" aria-label="Operations">
            <Link href="/status">
              <Activity />
              Platform status
            </Link>
            <Link href="/admin/support">
              <LifeBuoy />
              Support inbox
            </Link>
          </nav>
        </>
      ) : showAdminCustomers ? (
        <section
          className="sd-panel sd-data-panel"
          aria-label="Customer accounts"
        >
          {adminCustomers?.length ? (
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
                  {adminCustomers.map((customer) => (
                    <tr key={customer.id}>
                      <th scope="row">{customer.name}</th>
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
              {adminPages?.previous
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
          {adminProjects?.length ? (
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
                  {adminProjects.map((project) => (
                    <tr key={project.id}>
                      <th scope="row">{project.name}</th>
                      <td data-label="Customer">
                        {project.customerName}
                        <small>{project.customerEmail}</small>
                      </td>
                      <td data-label="Static hosting">
                        {project.staticPublishedAt
                          ? `Published release ${project.staticRevision}`
                          : 'No published static site'}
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
              {adminPages?.previous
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
        <section
          className="sd-availability"
          aria-labelledby="sd-section-availability"
        >
          <Icon aria-hidden="true" />
          <div>
            <h2 id="sd-section-availability">Unavailable</h2>
            <p>{sectionDetail}</p>
            {statusLink ? (
              <Link className="sd-border" href="/status">
                View platform status <ArrowRight aria-hidden="true" />
              </Link>
            ) : admin ? (
              <Link className="sd-border" href="/admin">
                Back to administration <ArrowRight />
              </Link>
            ) : (
              <Link className="sd-border" href="/dashboard/support">
                Contact support <ArrowRight />
              </Link>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
