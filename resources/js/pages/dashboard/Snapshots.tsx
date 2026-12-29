import { useEffect, useState } from 'react';
import {
  linksFor,
  servicesFor,
  type Workspace,
  type Preview,
  type Project,
} from './preview';
import { Modal } from './Modal';
import { isTechnology } from './ServiceTechnology';

type Snapshot = {
  id: number;
  workspace: string;
  projects: string;
  createdAt: string;
};
async function request<T>(method: string, body?: unknown): Promise<T> {
  const token = document.cookie
    .split('; ')
    .find((s) => s.startsWith('XSRF-TOKEN='))
    ?.slice(11);
  const response = await fetch('/dashboard/snapshots', {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': decodeURIComponent(token ?? ''),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok)
    throw new Error(
      response.status === 422
        ? 'Check the workspace name and project limits. Names cannot include =, :, / or @.'
        : 'Could not access local snapshots. Reopen settings and try again.',
    );
  return response.json();
}
export function Snapshots({
  data,
  space,
  save,
}: {
  data: Preview;
  space: Workspace;
  save: (data: Preview) => void;
}) {
  const [items, set] = useState<Snapshot[]>([]);
  const [busy, wait] = useState(true);
  const [error, warn] = useState('');
  const [remove, select] = useState<Snapshot>();
  const [notice, tell] = useState('');
  useEffect(() => {
    let active = true;
    request<Snapshot[]>('GET')
      .then((rows) => {
        if (active) set(rows);
      })
      .catch((e) => {
        if (active) warn(e.message);
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function change() {
    wait(true);
    warn('');
    tell('');
    try {
      if (remove) {
        await request('DELETE', { id: remove.id });
        set(items.filter((i) => i !== remove));
        tell('Snapshot deleted.');
      } else {
        const projects = space.projects.map((p) => ({
          name: p.name,
          source: p.source,
          links: linksFor(p),
          layout: servicesFor(p).map(
            ({ id, kind, x, y, stopped, technology }) => ({
              id,
              kind,
              x,
              y,
              stopped,
              technology:
                kind !== 'MySQL' && isTechnology(technology)
                  ? technology
                  : undefined,
            }),
          ),
        }));
        const item = await request<Snapshot>('POST', {
          workspace: space.name,
          projects,
        });
        set([item, ...items].slice(0, 10));
        tell('Snapshot saved to local PostgreSQL.');
      }
    } catch (e) {
      warn((e as Error).message);
    } finally {
      select(undefined);
      wait(false);
    }
  }
  function restore(item: Snapshot) {
    const projects: Project[] = JSON.parse(item.projects).map(
      (p: Required<Pick<Project, 'name' | 'layout' | 'source' | 'links'>>) => ({
        ...p,
        services: p.layout.map((s) => s.id),
        paused: p.layout.length > 0 && p.layout.every((s) => s.stopped),
        history: ['Restored structure'],
      }),
    );
    let n = 1;
    let name = '';
    do {
      name = item.workspace.slice(0, 26) + ' copy ' + n++;
    } while (
      data.spaces.some((w) => w.name.toLowerCase() === name.toLowerCase())
    );
    save({
      ...data,
      spaces: [
        ...data.spaces,
        { name, id: crypto.randomUUID(), projects, members: [] },
      ],
    });
    warn('');
    tell('Restored as ' + name + '. Open it from Switch workspace.');
  }
  return (
    <section>
      <h2>Project snapshots</h2>
      <div className="st-row">
        <p>
          Save project names, service layouts and connections in local
          PostgreSQL. The latest 10 snapshots are kept across your account.
          Files, data, variables and team access are excluded.
        </p>
        <button
          className="sd-border"
          disabled={busy || !space.projects.length}
          onClick={change}
        >
          Save snapshot
        </button>
      </div>
      {!space.projects.length && <p>Create a project to save a snapshot.</p>}
      {error && <p role="alert">{error}</p>}
      <p role="status">{busy ? 'Updating snapshots…' : notice}</p>
      {!busy && !items.length && !error && <p>No saved snapshots.</p>}
      {items.map((item) => (
        <div className="st-row" key={item.id}>
          <div>
            <b>{item.workspace}</b>
            <p>{new Date(item.createdAt).toLocaleString('en-GB')}</p>
          </div>
          <div className="st-actions">
            <button
              disabled={busy}
              className="sd-border"
              onClick={() => restore(item)}
            >
              Restore as copy
            </button>
            <button
              disabled={busy}
              className="sd-danger"
              onClick={() => select(item)}
            >
              Delete snapshot
            </button>
          </div>
        </div>
      ))}
      {remove && (
        <Modal
          title="Delete snapshot?"
          close={() => {
            if (!busy) select(undefined);
          }}
        >
          <p>
            Remove the saved structure for {remove.workspace}? Existing
            workspaces will stay unchanged.
          </p>
          <button disabled={busy} className="sd-danger" onClick={change}>
            Confirm deletion
          </button>
        </Modal>
      )}
    </section>
  );
}
