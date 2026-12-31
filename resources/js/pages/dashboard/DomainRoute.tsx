import { Form } from '@inertiajs/react';
import { ArrowUpRight, Copy, Route } from 'lucide-react';
import { useState } from 'react';
import type { DomainCheck } from './DomainChecks';
import type { ProjectSummary } from './WorkspaceProjects';

export function DomainRoute({
  item,
  targets,
}: {
  item: DomainCheck;
  targets: ProjectSummary[];
}) {
  const [state, setState] = useState('');
  const [busy, setBusy] = useState(false);
  const options = targets.flatMap((project) => [
    ...(project.publishedAt
      ? [{ project, kind: 'site', label: 'Static site' }]
      : []),
    ...(project.backendProjectId
      ? [{ project, kind: 'backend', label: 'Backend' }]
      : []),
  ]);
  const selected = options.find(
    ({ project, kind }) =>
      project.id === item.projectId && kind === item.target,
  );
  const [choice, setChoice] = useState(
    selected ? selected.project.id + ':' + selected.kind : '',
  );
  const [projectId, target] = choice.split(':');
  const action = '/dashboard/domains/' + item.challenge + '/route';
  const worker = `export default {
  async fetch(request) {
    const incoming = new URL(request.url);
    if (incoming.hostname !== ${JSON.stringify(item.hostname)}) {
      return new Response("Not found", { status: 404 });
    }
    const origin = new URL(${JSON.stringify(item.url)});
    origin.pathname = incoming.pathname;
    origin.search = incoming.search;
    const headers = new Headers(request.headers);
    headers.delete("Host");
    const response = await fetch(origin, {
      method: request.method,
      headers,
      redirect: "manual",
      body: request.body,
      cf: { cacheTtl: 0 },
    });
    const redirect = response.headers.get("Location");
    if (!redirect) return response;
    const location = new URL(redirect, origin);
    if (location.origin !== origin.origin) return response;
    const output = new Response(response.body, response);
    location.protocol = incoming.protocol;
    location.host = incoming.host;
    output.headers.set("Location", location.href);
    return output;
  },
};
`;

  async function check() {
    setBusy(true);
    setState('');
    try {
      const response = await fetch(
        'https://' + item.hostname + '/.well-known/stealth-route',
        {
          cache: 'no-store',
          redirect: 'error',
          credentials: 'omit',
          signal: AbortSignal.timeout(6000),
        },
      );
      if (!response.ok || (await response.text()).trim() !== item.challenge)
        throw Error();
      setState('HTTPS route confirmed.');
    } catch {
      setState(
        'HTTPS check failed. Confirm the Worker is deployed and this hostname is attached as a Custom Domain.',
      );
    } finally {
      setBusy(false);
    }
  }

  const attached = item.projectId > 0;
  const online = Boolean(item.verified && selected && item.url);
  if (!item.verified && !attached) return null;
  return (
    <div className="wi-route">
      <h3>
        <Route aria-hidden="true" /> Route to a project
      </h3>
      {!item.verified ? (
        <p>Verify ownership again to activate the saved route.</p>
      ) : options.length > 0 ? (
        <Form
          method="post"
          action={action}
          options={{ preserveScroll: true }}
          onSuccess={() => setState('')}
        >
          {({ processing, errors }) => (
            <>
              <label>
                Destination
                <select
                  value={choice}
                  onChange={(event) => setChoice(event.target.value)}
                >
                  <option value="">Choose a destination</option>
                  {options.map(({ project, kind, label }) => (
                    <option
                      key={project.id + ':' + kind}
                      value={project.id + ':' + kind}
                    >
                      {project.name} · {label}
                    </option>
                  ))}
                </select>
              </label>
              <input name="projectId" type="hidden" value={projectId ?? ''} />
              <input name="target" type="hidden" value={target ?? ''} />
              <button className="sd-primary" disabled={!choice || processing}>
                {attached ? 'Update route' : 'Connect route'}
              </button>
              {errors.target && <p role="alert">{errors.target}</p>}
            </>
          )}
        </Form>
      ) : (
        <p>
          Publish a static site or deploy a backend in Projects to connect this
          hostname.
        </p>
      )}
      {online && selected && (
        <>
          <p>
            Connected to {selected.project.name} · {selected.label}.
          </p>
          <a href={item.url} target="_blank" rel="noreferrer">
            Open Stealth route <ArrowUpRight aria-hidden="true" />
          </a>
          <details>
            <summary>Set up HTTPS on your domain</summary>
            <ol>
              <li>
                Add your domain to your Cloudflare account and create a Worker.
              </li>
              <li>
                Replace the Worker code with the code below and deploy it.
              </li>
              <li>
                In the Worker’s Domains & Routes settings, add{' '}
                <strong>{item.hostname}</strong> as a Custom Domain. Cloudflare
                issues the certificate.
              </li>
            </ol>
            <pre tabIndex={0}>{worker}</pre>
            <button
              className="sd-border"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(worker);
                  setState('Worker code copied.');
                } catch {
                  setState('Select the Worker code and copy it manually.');
                }
              }}
            >
              <Copy aria-hidden="true" /> Copy Worker code
            </button>
          </details>
        </>
      )}
      {attached && (
        <>
          {!online && item.verified && (
            <p>Route saved. The destination is currently unavailable.</p>
          )}
          <div className="wi-connection-actions">
            {online && (
              <button
                className="sd-border"
                disabled={busy}
                onClick={() => void check()}
              >
                {busy ? 'Checking…' : 'Check HTTPS'}
              </button>
            )}
            <Form
              method="delete"
              action={action}
              options={{ preserveScroll: true }}
              onSuccess={() => setState('')}
            >
              {({ processing }) => (
                <button className="sd-border sd-danger" disabled={processing}>
                  Disconnect route
                </button>
              )}
            </Form>
          </div>
          {state && <p role="status">{state}</p>}
        </>
      )}
    </div>
  );
}
