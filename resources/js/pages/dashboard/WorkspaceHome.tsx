import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Blocks,
  ChevronRight,
  FolderGit2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { linksFor, servicesFor, type Project } from './preview';
import type { Recorded } from './observe/events';
import { ServiceIcon, technologyName } from './ServiceTechnology';

export function ProjectStatus({ project }: { project: Project }) {
  const services = servicesFor(project);
  const running = services.filter((service) => !service.stopped).length;
  const status = !services.length
    ? 'Empty'
    : running === 0
      ? 'Stopped'
      : running < services.length
        ? 'Partial'
        : 'Online';
  return (
    <span className="sd-state" data-status={status}>
      {status}
    </span>
  );
}

export function Topology({ project }: { project: Project }) {
  const services = servicesFor(project);
  const shown = services.slice(0, 3);
  const links = linksFor(project).filter(
    (link) =>
      shown.some((service) => service.id === link.source) &&
      shown.some((service) => service.id === link.target),
  );
  return (
    <span className="sd-topology">
      <span className="sd-topology-nodes">
        {shown.map((service, index) => {
          const next = shown[index + 1];
          const linked = links.some(
            (link) => link.source === service.id && link.target === next?.id,
          );
          const technology = technologyName(service.technology);
          const detail =
            technology ??
            (service.kind === 'MySQL' ? 'Database' : service.kind);
          return (
            <span
              className="sd-topology-node"
              key={service.id}
              data-linked={linked}
            >
              <span className="sd-resource-icon">
                <ServiceIcon
                  kind={service.kind}
                  technology={service.technology}
                />
              </span>
              <span>
                <b>{service.id}</b>
                {detail !== service.id && <span>{detail}</span>}
              </span>
            </span>
          );
        })}
        {services.length === 0 && <span>No services added</span>}
      </span>
      {(links.length > 0 || shown.length < services.length) && (
        <span className="sd-topology-links">
          {links.map(({ source, target }) => (
            <span key={JSON.stringify([source, target])}>
              {source} <ArrowRight aria-hidden="true" /> {target}
            </span>
          ))}
          {shown.length < services.length && (
            <span>+{services.length - shown.length} services</span>
          )}
        </span>
      )}
    </span>
  );
}

export type PreviewRelease = {
  project: Project;
  message: string;
  version: number;
};

function ReleaseRows({
  projects,
  latest,
  inspect,
}: {
  projects: Project[];
  latest?: boolean;
  inspect: (release: PreviewRelease) => void;
}) {
  const rows = projects.flatMap((project) =>
    (latest ? project.history.slice(0, 1) : project.history).map(
      (message, index) => ({
        project,
        message,
        version: project.history.length - index,
      }),
    ),
  );
  return rows.length ? (
    <Table
      className="sd-data-table sd-release-list"
      aria-label="Preview deployments"
    >
      <TableHeader>
        <TableRow>
          <TableHead scope="col">Release</TableHead>
          <TableHead className="sd-cell-version" scope="col">
            Version
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {(latest ? rows.slice(0, 3) : rows).map(
          ({ project, message, version }) => (
            <TableRow key={JSON.stringify([project.name, version])}>
              <TableCell>
                <Button
                  variant="ghost"
                  size="nav"
                  className="sd-row sd-table-link"
                  onClick={() => inspect({ project, message, version })}
                >
                  <span className="sd-resource-icon">
                    <FolderGit2 aria-hidden="true" />
                  </span>
                  <span className="sd-release-name">
                    <strong>{project.name}</strong>
                    <span>{message}</span>
                  </span>
                  <ChevronRight aria-hidden="true" />
                </Button>
              </TableCell>
              <TableCell className="sd-cell-version">
                <code>v{version}</code>
              </TableCell>
            </TableRow>
          ),
        )}
      </TableBody>
    </Table>
  ) : (
    <p className="sd-panel-empty">No preview deployments yet.</p>
  );
}

export function PreviewDeployments({
  projects,
  inspect,
}: {
  projects: Project[];
  inspect: (release: PreviewRelease) => void;
}) {
  return (
    <section className="sd-panel">
      <div className="sd-panel-head">
        <h2>Browser deployment history</h2>
        <span className="sd-tag">Simulated</span>
      </div>
      <ReleaseRows projects={projects} inspect={inspect} />
    </section>
  );
}

export function ProjectDirectory({
  projects,
  inspect,
}: {
  projects: Project[];
  inspect: (project: Project) => void;
}) {
  const [query, setQuery] = useState('');
  const shown = projects.filter((project) =>
    (project.name + ' ' + project.source)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="sd-panel">
      <div className="sd-panel-head sd-directory-head">
        <h2>
          All projects <span className="sd-count">{projects.length}</span>
        </h2>
        <label>
          Search projects
          <input
            type="search"
            placeholder="Project or source"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </label>
      </div>
      {shown.length ? (
        <Table className="sd-data-table" aria-label="Projects">
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Project</TableHead>
              <TableHead scope="col" className="sd-directory-services">
                Services
              </TableHead>
              <TableHead scope="col">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((project) => (
              <TableRow key={project.name}>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="nav"
                    className="sd-row sd-table-link"
                    onClick={() => inspect(project)}
                  >
                    <span className="sd-resource-icon">
                      <Blocks aria-hidden="true" />
                    </span>
                    <span className="sd-release-name">
                      <strong>{project.name}</strong>
                      <span>{project.source}</span>
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </TableCell>
                <TableCell className="sd-directory-services">
                  {servicesFor(project).length}
                </TableCell>
                <TableCell>
                  <ProjectStatus project={project} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="sd-panel-empty">No matching projects.</p>
      )}
    </section>
  );
}

export function WorkspaceHome({
  projects,
  recent,
  events,
  inspect,
  inspectRelease,
  navigate,
}: {
  projects: Project[];
  recent?: string;
  events: Recorded[];
  inspect: (project: Project) => void;
  inspectRelease: (release: PreviewRelease) => void;
  navigate: (page: string) => void;
}) {
  const resumed = projects.find((project) => project.name === recent);
  const featured = resumed ?? projects[0];
  const serviceCount = servicesFor(featured).length;
  const stopped = projects.flatMap((project) =>
    servicesFor(project)
      .filter((service) => service.stopped)
      .map((service) => ({ project, service })),
  );
  return (
    <div className="sd-overview-grid">
      <div className="sd-overview-work">
        <section className="sd-panel sd-featured">
          <div className="sd-panel-head">
            <h2>{resumed ? 'Continue working' : 'Featured project'}</h2>
            <Button
              variant="ghost"
              size="nav"
              onClick={() => navigate('Projects')}
            >
              View all <ChevronRight aria-hidden="true" />
            </Button>
          </div>
          <button
            className="sd-project sd-featured-project"
            onClick={() => inspect(featured)}
          >
            <span className="sd-line">
              <span className="sd-featured-name">
                <span className="sd-resource-icon">
                  <Blocks aria-hidden="true" />
                </span>
                <span>
                  <strong>{featured.name}</strong>
                  <span>
                    {serviceCount} {serviceCount === 1 ? 'service' : 'services'}{' '}
                    · {featured.source}
                  </span>
                </span>
              </span>
              <ProjectStatus project={featured} />
            </span>
            <Topology project={featured} />
            <span className="sd-featured-action">
              <span>Open architecture</span>
              <ArrowRight aria-hidden="true" />
            </span>
          </button>
        </section>
        <section className="sd-panel">
          <div className="sd-panel-head">
            <h2>Latest project releases</h2>
            <Button
              variant="ghost"
              size="nav"
              onClick={() => navigate('Deployments')}
            >
              History <ChevronRight aria-hidden="true" />
            </Button>
          </div>
          <ReleaseRows projects={projects} latest inspect={inspectRelease} />
        </section>
      </div>
      <section className="sd-panel sd-workspace-activity">
        <div className="sd-panel-head">
          <h2>Workspace activity</h2>
          <Activity aria-hidden="true" />
        </div>
        {stopped.slice(0, 2).map(({ project, service }) => (
          <button
            className="sd-workspace-event"
            key={JSON.stringify([project.name, service.id])}
            onClick={() => inspect(project)}
          >
            <span className="sd-state" data-status="Stopped">
              Service stopped
            </span>
            <strong>
              {project.name} / {service.id}
            </strong>
            <span>
              Open project <ChevronRight aria-hidden="true" />
            </span>
          </button>
        ))}
        {events.slice(0, 3).map((event) => (
          <div className="sd-workspace-event" key={event.id}>
            <span>{event.category}</span>
            <strong>{event.message}</strong>
            {event.project && (
              <span>
                {event.project}
                {event.service && ' / ' + event.service}
              </span>
            )}
          </div>
        ))}
        {!stopped.length && !events.length && (
          <p className="sd-panel-empty">
            Project and service changes appear here.
          </p>
        )}
        <div className="sd-panel-footer">
          <button onClick={() => navigate('Activity Logs')}>
            View activity log <ChevronRight aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
}
