import { Form, Link, usePage } from '@inertiajs/react';
import {
  ArrowLeft,
  Boxes,
  Plus,
  ChevronRight,
  Server,
  Database,
  Globe,
  Code,
  Workflow,
} from 'lucide-react';
import { useState } from 'react';
import { Modal } from './Modal';
import {
  ApplicationDeployment,
  type ApplicationHosting,
} from './ApplicationDeployment';
import { SiteDeployment, type Hosting } from './SiteDeployment';
import './workspace-projects.css';

type Project = { id: number; name: string; revision: number };
type Service = { id: number; name: string; kind: string };
export type Workspace = {
  projects?: Project[] | null;
  page?: number;
  lastPage?: number;
  project?: Project;
  services?: Service[] | null;
  hosting?: Hosting;
  application?: ApplicationHosting;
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

export function ProjectRows({
  projects,
}: {
  projects: Pick<Project, 'id' | 'name'>[];
}) {
  return (
    <ul className="sp-list">
      {projects.map((project) => (
        <li key={project.id}>
          <Link
            href={projectPath(project)}
            className="sp-project-link"
            aria-label={project.name}
          >
            <Boxes aria-hidden="true" />
            <span>{project.name}</span>
            <code>#{project.id}</code>
            <ChevronRight aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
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
}: {
  projects: Project[];
  page: number;
  lastPage: number;
}) {
  const [create, setCreate] = useState(false);
  return (
    <>
      <div className="sd-page-heading">
        <div>
          <h1>Projects</h1>
          <p>Manage projects in your personal workspace.</p>
        </div>
        <button className="sd-primary" onClick={() => setCreate(true)}>
          <Plus aria-hidden="true" /> New project
        </button>
      </div>
      <section className="sd-panel" aria-label="Workspace projects">
        {projects.length ? (
          <ProjectRows projects={projects} />
        ) : (
          <div className="sp-empty-projects">
            <Boxes aria-hidden="true" />
            <h2>
              {page === 1 ? 'Your first project' : 'No projects on this page'}
            </h2>
            {page === 1 ? (
              <p>
                Choose New project to publish a site or define your services.
              </p>
            ) : (
              <Link href="/dashboard">Back to the first page</Link>
            )}
          </div>
        )}
        {(page > 1 || page < lastPage) && (
          <nav className="sp-pages" aria-label="Project pages">
            {page > 1 && (
              <Link href={`/dashboard?page=${page - 1}`}>Previous</Link>
            )}
            <span>Page {page}</span>
            {page < lastPage && (
              <Link href={`/dashboard?page=${page + 1}`}>Next</Link>
            )}
          </nav>
        )}
      </section>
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
}: {
  project: Project;
  services: Service[];
  hosting?: Hosting;
  application?: ApplicationHosting;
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
          Rename project
        </button>
      </div>
      {hosting && <SiteDeployment projectPath={path} hosting={hosting} />}
      {application && (
        <ApplicationDeployment projectPath={path} application={application} />
      )}
      <section className="sd-panel" aria-labelledby="sp-services">
        <div className="sd-panel-head">
          <h2 id="sp-services">Service definitions</h2>
          <button className="sd-primary" onClick={() => setDialog('service')}>
            <Plus aria-hidden="true" /> Add service
          </button>
        </div>
        <p className="sp-description">
          Keep track of the services that belong to this project.
        </p>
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
                  disabled={processing}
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
                  disabled={processing}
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
  page = 1,
  lastPage = 1,
  project,
  services,
  hosting,
  application,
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
        />
      ) : (
        <ProjectList
          projects={projects ?? []}
          page={page}
          lastPage={lastPage}
        />
      )}
    </main>
  );
}
