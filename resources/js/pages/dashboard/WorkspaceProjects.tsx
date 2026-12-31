import { ProjectAddress, type Subdomain } from './ProjectAddress';
import { Form, Link, router, usePage } from '@inertiajs/react';
import {
  LayoutGrid,
  List,
  Clock3,
  ArrowLeft,
  Boxes,
  Pencil,
  Trash2,
  ArrowUpRight,
  Layers3,
  Plus,
  ChevronRight,
  Server,
  Database,
  Globe,
  Code,
  Workflow,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { ResourceStrip, type Usage } from './WorkspaceInsights';
import { Modal } from './Modal';
import {
  ApplicationDeployment,
  type ApplicationHosting,
} from './ApplicationDeployment';
import { SiteDeployment, type Hosting } from './SiteDeployment';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { ProjectGraphic, Filter } from './WorkspaceTools';
import './workspace-projects.css';

type Project = { id: number; name: string; revision: number };
export type ProjectSummary = Project & {
  updatedAt: string;
  serviceCount: number;
  publishedAt: string | null;
  backendProjectId: number | null;
};
export type Service = { id: number; name: string; kind: string };
type Filters = { q: string; sort: string; state: string };
export type Workspace = {
  usage?: Usage;
  filters?: Filters;
  projects?: ProjectSummary[] | null;
  page?: number;
  lastPage?: number;
  project?: Project;
  services?: Service[] | null;
  hosting?: Hosting;
  application?: ApplicationHosting;
  subdomain?: Subdomain | null;
};

const serviceKinds = ['Web app', 'API', 'Worker', 'Static site', 'MySQL'];
const projectPath = (project: Pick<Project, 'id'>) =>
  `/dashboard/projects/${project.id}`;

const serviceIcons: Record<string, typeof Server> = {
  'Web app': Globe,
  API: Code,
  Worker: Workflow,
  'Static site': Globe,
  MySQL: Database,
};

export function ProjectRows({ projects }: { projects: ProjectSummary[] }) {
  return (
    <Table className="sp-project-table" aria-label="Projects">
      <TableHeader>
        <TableRow>
          <TableHead>Project</TableHead>
          <TableHead>Services</TableHead>
          <TableHead>Static site</TableHead>
          <TableHead>Backend</TableHead>
          <TableHead>
            <span className="sr-only">Open</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {projects.map((project) => (
          <TableRow key={project.id}>
            <TableCell>
              <Link
                href={projectPath(project)}
                className="sp-project-link"
                aria-label={project.name}
              >
                <span className="sd-resource-icon">
                  <Boxes aria-hidden="true" />
                </span>
                <span>
                  {project.name}
                  <code>#{project.id}</code>
                </span>
              </Link>
            </TableCell>
            <TableCell>
              <span className="sp-mobile-label">Services</span>
              {project.serviceCount}
            </TableCell>
            <TableCell>
              <span className="sp-mobile-label">Static site</span>
              <span className="sd-state" data-live={!!project.publishedAt}>
                {project.publishedAt ? 'Published' : 'Unpublished'}
              </span>
            </TableCell>
            <TableCell>
              <span className="sp-mobile-label">Backend</span>
              {project.backendProjectId ? 'Configured' : 'None'}
            </TableCell>
            <TableCell>
              <ChevronRight aria-hidden="true" />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function FeaturedProject({
  project,
  services,
}: {
  project: ProjectSummary;
  services: Service[];
}) {
  return (
    <section className="sd-panel sp-featured">
      <div className="sd-panel-head">
        <h2>Latest project</h2>
        <code>#{project.id}</code>
      </div>
      <ProjectGraphic />
      <Link href={projectPath(project)} className="sp-feature-link">
        <Boxes aria-hidden="true" />
        {project.name}
        <ArrowUpRight aria-hidden="true" />
      </Link>
      <div className="sp-map">
        {services.length ? (
          services.map((service) => {
            const Icon = serviceIcons[service.kind] ?? Server;
            return (
              <div key={service.id}>
                <Icon aria-hidden="true" />
                <span>
                  {service.name}
                  <small>{service.kind}</small>
                </span>
              </div>
            );
          })
        ) : (
          <p>No services defined. Open this project to add one.</p>
        )}
      </div>
      <div className="sd-panel-footer">
        <span className="sd-state" data-live={!!project.publishedAt}>
          {project.publishedAt
            ? 'Static site published'
            : 'Static site unpublished'}
        </span>
        <span>
          {project.serviceCount}{' '}
          {project.serviceCount === 1 ? 'service' : 'services'}
        </span>
      </div>
    </section>
  );
}

function NameField({
  service = false,
  value,
  error,
}: {
  service?: boolean;
  value?: string;
  error?: string;
}) {
  const name = service ? 'serviceName' : 'name';
  return (
    <div>
      <label>
        {service ? 'Service name' : 'Project name'}
        <input
          name={name}
          defaultValue={value}
          maxLength={48}
          placeholder={service ? 'web-api' : 'my-project'}
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby={name + '-help'}
          aria-invalid={Boolean(error)}
          data-initial-focus
          required
        />
      </label>
      <p className="sp-field-hint" id={name + '-help'}>
        Use lowercase letters, numbers and single hyphens between words.
      </p>
    </div>
  );
}

function ProjectList({
  projects,
  page,
  lastPage,
  usage,
  filters,
}: {
  projects: ProjectSummary[];
  page: number;
  lastPage: number;
  usage?: Usage;
  filters: Filters;
}) {
  const [create, setCreate] = useState(false);
  const [query, change] = useState(filters.q);
  const [grid, setGrid] = useState(true);
  const [busy, setBusy] = useState(false);
  const first = !usage?.projects && !filters.q && !filters.state && page === 1;
  const search = (update: Partial<Filters>) => {
    const params = { ...filters, q: query, ...update };
    router.get(
      '/dashboard',
      Object.fromEntries(Object.entries(params).filter(([, value]) => value)),
      {
        preserveState: true,
        preserveScroll: true,
        replace: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
      },
    );
  };
  useEffect(() => {
    if (query.trim() === filters.q) return;
    const timer = setTimeout(() => search({ q: query.trim() }), 300);
    return () => clearTimeout(timer);
  }, [query, filters.q, filters.state, filters.sort]);
  const pageURL = (n: number) =>
    '/dashboard?' +
    new URLSearchParams({ ...filters, page: String(n) }).toString();
  useEffect(() => {
    try {
      setGrid(sessionStorage.getItem('stealth:project-view') !== 'list');
    } catch {}
  }, []);
  function switchView(next: boolean) {
    setGrid(next);
    try {
      sessionStorage.setItem('stealth:project-view', next ? 'grid' : 'list');
    } catch {}
  }
  const createButton = (
    <button className="sd-primary" onClick={() => setCreate(true)}>
      <Plus aria-hidden="true" /> New project
    </button>
  );
  return (
    <>
      <div className="sd-page-heading">
        <div>
          <h1>Projects</h1>
          {!first && <p>Open a project to manage hosting and services.</p>}
        </div>
        {!first && createButton}
      </div>
      {!first && <ResourceStrip usage={usage} />}
      <section
        className={first ? 'sd-panel wi-welcome' : 'wi-directory'}
        aria-label="Workspace projects"
      >
        {first ? (
          <div className="sp-start">
            <div>
              <span className="wi-kicker">
                <Layers3 />
                Personal workspace
              </span>
              <h2>Create your first project</h2>
              <p>
                Give your site or backend a home. Each project keeps its
                deployments and services together.
              </p>
              {createButton}
            </div>
            <ProjectGraphic />
          </div>
        ) : (
          <>
            <div className="wi-toolbar">
              <Filter
                query={query}
                change={(s) => change(s.slice(0, 80))}
                label="Search by name or ID"
              />
              <select
                aria-label="Filter projects"
                value={filters.state}
                onChange={(e) => search({ state: e.target.value })}
              >
                <option value="">All projects</option>
                <option value="published">Published sites</option>
                <option value="backend">With backend</option>
                <option value="draft">No hosting</option>
              </select>
              <select
                aria-label="Sort projects"
                value={filters.sort}
                onChange={(e) => search({ sort: e.target.value })}
              >
                <option value="">Newest first</option>
                <option value="updated">Last updated</option>
                <option value="name">Name A–Z</option>
              </select>
              <div className="sd-segment">
                <button
                  aria-label="Grid view"
                  title="Grid view"
                  aria-pressed={grid}
                  onClick={() => switchView(true)}
                >
                  <LayoutGrid />
                </button>
                <button
                  aria-label="List view"
                  title="List view"
                  aria-pressed={!grid}
                  onClick={() => switchView(false)}
                >
                  <List />
                </button>
              </div>
            </div>
            <div aria-busy={busy}>
              {projects.length ? (
                grid ? (
                  <div className="wi-projects">
                    {projects.map((p) => (
                      <Link
                        className="wi-tile"
                        href={projectPath(p)}
                        key={p.id}
                        aria-label={p.name}
                      >
                        <div className="wi-tile-cover" data-shade={p.id % 4}>
                          <ProjectGraphic />
                          <span>#{p.id}</span>
                          <ArrowUpRight />
                        </div>
                        <div className="wi-tile-body">
                          <h2>{p.name}</h2>
                          <div className="wi-flags">
                            <span
                              className="sd-state"
                              data-live={Boolean(p.publishedAt)}
                            >
                              {p.publishedAt ? 'Published' : 'Unpublished'}
                            </span>
                            <span>
                              {p.serviceCount}{' '}
                              {p.serviceCount === 1 ? 'service' : 'services'}
                            </span>
                          </div>
                          <div className="wi-tile-time">
                            <Clock3 />
                            Updated{' '}
                            {new Date(p.updatedAt).toISOString().slice(0, 10)}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="sd-panel">
                    <ProjectRows projects={projects} />
                  </div>
                )
              ) : (
                <div role="status" className="sd-panel sp-empty-projects">
                  <h2>No matching projects</h2>
                  <button
                    className="sd-border"
                    onClick={() => {
                      change('');
                      search({ q: '', state: '', sort: '' });
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          </>
        )}
        {(page > 1 || page < lastPage) && (
          <nav className="sp-pages" aria-label="Project pages">
            {page > 1 && <Link href={pageURL(page - 1)}>Previous</Link>}
            <span>Page {page}</span>
            {page < lastPage && <Link href={pageURL(page + 1)}>Next</Link>}
          </nav>
        )}
      </section>
      {first && (
        <div className="sp-guide">
          <h2>What you can do in a project</h2>
          <ul>
            <li>
              <Globe aria-hidden="true" />
              <div>
                <b>Publish a static site</b>
                <p>
                  Choose a public GitHub branch or upload a built ZIP with
                  index.html.
                </p>
              </div>
            </li>
            <li>
              <Server aria-hidden="true" />
              <div>
                <b>Deploy a backend</b>
                <p>Run an HTTP service with the Node.js standard library.</p>
              </div>
            </li>
            <li>
              <Layers3 aria-hidden="true" />
              <div>
                <b>Organize services</b>
                <p>
                  List the apps, workers and databases that belong together.
                </p>
              </div>
            </li>
          </ul>
        </div>
      )}
      {create && (
        <Modal title="New project" close={() => setCreate(false)}>
          <Form
            action="/dashboard/projects"
            method="post"
            disableWhileProcessing
          >
            {({ errors, processing }) => (
              <>
                <NameField error={errors.name} />
                {errors.name && <p role="alert">{errors.name}</p>}
                <button
                  className="sd-primary"
                  type="submit"
                  disabled={processing}
                >
                  {processing ? 'Creating…' : 'Create project'}
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
    </>
  );
}

function ProjectDetails({
  project,
  services,
  hosting,
  application,
  subdomain,
}: {
  project: Project;
  services: Service[];
  hosting?: Hosting;
  application?: ApplicationHosting;
  subdomain?: Subdomain | null;
}) {
  const [dialog, setDialog] = useState<'rename' | 'delete' | 'service'>();
  const [removal, setRemoval] = useState<Service>();
  const path = projectPath(project);
  const close = () => setDialog(undefined);
  return (
    <>
      <Link className="sp-back" href="/dashboard">
        <ArrowLeft aria-hidden="true" /> All projects
      </Link>
      <div className="sd-page-heading">
        <div>
          <h1>{project.name}</h1>
          <p className="sp-project-id">Project #{project.id}</p>
        </div>
        <button className="sd-border" onClick={() => setDialog('rename')}>
          <Pencil aria-hidden="true" />
          Rename project
        </button>
      </div>
      <div className="sp-hosting-grid">
        {hosting && <SiteDeployment projectPath={path} hosting={hosting} />}
        {application && (
          <ApplicationDeployment projectPath={path} application={application} />
        )}
      </div>
      {subdomain && (
        <ProjectAddress
          address={subdomain}
          projectName={project.name}
          revision={project.revision}
          path={path}
          published={Boolean(hosting?.url)}
          running={Boolean(application?.running)}
          backendEnabled={Boolean(application?.enabled)}
        />
      )}
      <section className="sd-panel" aria-labelledby="sp-services">
        <div className="sd-panel-head">
          <h2 id="sp-services">
            Service definitions{' '}
            <span className="sd-count">{services.length}</span>
          </h2>
          <button className="sd-primary" onClick={() => setDialog('service')}>
            <Plus aria-hidden="true" /> Add service
          </button>
        </div>
        {!services.length && (
          <p className="sp-description">
            Add an app, API, worker, static site or database to document your
            project. Service definitions do not provision resources.
          </p>
        )}
        {services.length > 0 && (
          <ul className="sp-list">
            {services.map((service) => {
              const Icon = serviceIcons[service.kind] ?? Server;
              return (
                <li className="sp-service" key={service.id}>
                  <Icon aria-hidden="true" />
                  <div>
                    <span>{service.name}</span>
                    <small>{service.kind}</small>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRemoval(service)}
                    aria-label={'Remove ' + service.name}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <button
        className="sd-danger sp-delete"
        onClick={() => setDialog('delete')}
      >
        <Trash2 aria-hidden="true" />
        Delete project
      </button>
      {dialog === 'rename' && (
        <Modal title="Rename project" close={close}>
          <Form
            action={path}
            method="patch"
            disableWhileProcessing
            onSuccess={close}
          >
            {({ errors, processing }) => (
              <>
                <input name="revision" type="hidden" value={project.revision} />
                <NameField error={errors.name} value={project.name} />
                {(errors.name || errors.revision) && (
                  <p role="alert">{errors.name ?? errors.revision}</p>
                )}
                <button
                  className="sd-primary"
                  type="submit"
                  disabled={processing || Boolean(errors.revision)}
                >
                  Save name
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
      {dialog === 'delete' && (
        <Modal title="Delete project" close={close}>
          <p>
            Delete {project.name}, its published files, backend releases and
            service definitions? This cannot be undone.
          </p>
          <Form action={path} method="delete" disableWhileProcessing>
            {({ errors, processing }) => (
              <>
                <input name="revision" type="hidden" value={project.revision} />
                {errors.revision && <p role="alert">{errors.revision}</p>}
                <button type="button" data-initial-focus onClick={close}>
                  Cancel
                </button>
                <button
                  className="sd-danger"
                  type="submit"
                  disabled={processing || Boolean(errors.revision)}
                >
                  Confirm project deletion
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
      {dialog === 'service' && (
        <Modal title="Add service" close={close}>
          <Form
            action={path + '/services'}
            method="post"
            disableWhileProcessing
            onSuccess={close}
          >
            {({ errors, processing }) => (
              <>
                <NameField service error={errors.serviceName} />
                <label>
                  Service type
                  <select name="kind" aria-invalid={Boolean(errors.kind)}>
                    {serviceKinds.map((kind) => (
                      <option key={kind}>{kind}</option>
                    ))}
                  </select>
                </label>
                {(errors.serviceName || errors.kind) && (
                  <p role="alert">{errors.serviceName ?? errors.kind}</p>
                )}
                <button
                  className="sd-primary"
                  type="submit"
                  disabled={processing}
                >
                  Add service definition
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
      {removal && (
        <Modal title="Remove service" close={() => setRemoval(undefined)}>
          <p>Remove the service definition for {removal.name}?</p>
          <Form
            action={`${path}/services/${removal.id}`}
            method="delete"
            disableWhileProcessing
            onSuccess={() => setRemoval(undefined)}
          >
            {({ processing }) => (
              <>
                <button
                  type="button"
                  data-initial-focus
                  onClick={() => setRemoval(undefined)}
                >
                  Cancel
                </button>
                <button
                  className="sd-danger"
                  type="submit"
                  disabled={processing}
                >
                  Confirm service removal
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
    </>
  );
}

export function WorkspaceProjects({
  projects,
  usage,
  filters = { q: '', state: '', sort: '' },
  page = 1,
  lastPage = 1,
  project,
  services,
  hosting,
  application,
  subdomain,
}: Workspace) {
  const flash = usePage().flash;
  return (
    <main className="sd-workspace-home" aria-label="Workspace projects">
      {typeof flash?.notice === 'string' && (
        <p className="sp-notice" role="status">
          {flash.notice}
        </p>
      )}
      {project ? (
        <ProjectDetails
          key={project.id}
          project={project}
          services={services ?? []}
          hosting={hosting}
          application={application}
          subdomain={subdomain}
        />
      ) : (
        <ProjectList
          usage={usage}
          filters={filters}
          projects={projects ?? []}
          page={page}
          lastPage={lastPage}
        />
      )}
    </main>
  );
}
