import { useState, useEffect } from 'react';
import { ChevronRight, ArrowLeft } from 'lucide-react';
import { servicesFor, type Project } from '../preview';
import { network, state, isHttp, privateHost } from './routes';
import Networking from './Networking';

type Props = {
  workspace: string;
  projects: Project[];
  update: (project: Project) => void;
  openProjects: () => void;
  warning: string;
};

export default function Domains({
  workspace,
  projects,
  update,
  openProjects,
  warning,
}: Props) {
  const [target, setTarget] = useState<{ name: string; id: string }>();
  const base = '#domains/' + workspace + '/';
  function browse(name = '', id = '') {
    setTarget(name ? { name, id } : undefined);
    history.replaceState(
      history.state,
      '',
      base + encodeURIComponent(name) + '/' + encodeURIComponent(id),
    );
  }
  useEffect(() => {
    function restore() {
      if (!location.hash.startsWith(base)) return;
      const [name, id] = location.hash.slice(base.length).split('/');
      const p = projects.find((item) => encodeURIComponent(item.name) === name);
      const s =
        p && servicesFor(p).find((item) => encodeURIComponent(item.id) === id);
      setTarget(p && s ? { name: p.name, id: s.id } : undefined);
    }
    restore();
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, [base, projects]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All services');
  const project = projects.find((p) => p.name === target?.name);
  const service =
    project && servicesFor(project).find((s) => s.id === target?.id);
  const all = projects.flatMap((p) => servicesFor(p).map((s) => ({ p, s })));
  const rows = all.filter(({ p, s }) => {
    const domains = network(s).domains;
    if (filter === 'Needs DNS' && !domains.some((d) => state(d) !== 'Ready'))
      return false;
    if (filter === 'Private only' && domains.length) return false;
    return [p.name, s.id, privateHost(s), ...domains.map((d) => d.host)].some(
      (value) => value.toLowerCase().includes(search.trim().toLowerCase()),
    );
  });
  return (
    <main className="net-directory">
      {warning && <p role="alert">{warning}</p>}
      {project && service ? (
        <>
          <button className="net-back" onClick={() => browse()}>
            <ArrowLeft />
            All services
          </button>
          <h1>
            {project.name} / {service.id}
          </h1>
          <p>
            {service.kind} · Browser preview ·{' '}
            {service.stopped ? 'Stopped' : 'Online'}
          </p>
          <Networking
            key={JSON.stringify(target)}
            projects={projects}
            project={project}
            service={service}
            update={update}
          />
        </>
      ) : (
        <>
          <div className="sd-page-heading">
            <div>
              <h1>Domains</h1>
              <p>Find the service that owns a domain or private route.</p>
            </div>
            <span className="sd-tag">Browser preview</span>
          </div>
          {!all.length ? (
            <section className="net-empty sd-panel">
              <h2>No services in this workspace</h2>
              <p>Create a project with an HTTP service to add a domain.</p>
              <button className="sd-primary" onClick={openProjects}>
                View projects
              </button>
            </section>
          ) : (
            <>
              <div className="net-tools">
                <label>
                  Find a domain or service
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <label>
                  Routing
                  <select
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    {['All services', 'Needs DNS', 'Private only'].map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
              </div>
              {rows.map(({ p, s }) => {
                const net = network(s);
                return (
                  <button
                    key={JSON.stringify([p.name, s.id])}
                    className="net-row"
                    aria-label={'Manage ' + p.name + ' / ' + s.id}
                    onClick={() => browse(p.name, s.id)}
                  >
                    <span>
                      <b>{s.id}</b>
                      <small>{p.name}</small>
                    </span>
                    <span>
                      {net.domains.length ? (
                        net.domains.map((d) => (
                          <span className="net-host" key={d.host}>
                            <code>{d.host}</code>
                            <span data-route={state(d)}>{state(d)}</span>
                          </span>
                        ))
                      ) : (
                        <span className="net-host">
                          <code>
                            {s.kind === 'Worker'
                              ? 'Outbound only'
                              : privateHost(s)}
                          </code>
                          <span>
                            {isHttp(s) ? 'No domain' : 'Private only'}
                          </span>
                        </span>
                      )}
                    </span>
                    <ChevronRight />
                  </button>
                );
              })}
              {!rows.length && (
                <p>No matching services. Change the filter or search term.</p>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
