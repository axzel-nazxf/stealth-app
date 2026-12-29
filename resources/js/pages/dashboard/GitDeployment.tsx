import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import './gitDeployment.css';
import { localData } from './localData';

type Release = {
  databaseWrite?: boolean;
  databaseWorkspace?: string;
  events?: { at: string; state: string; message: string; revision: number }[];
  source: string;
  runtime: string;
  project: string;
  repository: string;
  branch: string;
  directory: string;
  commit: string;
  previous: string;
  message: string;
  state: string;
  due: number;
  revision: number;
  automatic: boolean;
  updatedAt: string;
};
async function request<T>(
  path: string,
  method: string,
  body?: unknown,
): Promise<T> {
  const token = document.cookie
    .split('; ')
    .find((x) => x.startsWith('XSRF-TOKEN='))
    ?.slice(11);
  const res = await fetch('/dashboard/deployments' + path, {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': decodeURIComponent(token ?? ''),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errors: Record<number, string> = {
      403: 'This account, repository, branch, directory and runtime combination needs local approval.',
      409: 'This deployment changed. Refresh and try again.',
      422: 'Check the repository, branch and directory. Use simple names without spaces.',
      429: 'All four local deployment slots are occupied.',
      503: 'The Docker runner is not enabled.',
    };
    throw new Error(
      errors[res.status] ??
        'Unable to reach the deployment service. Check your session.',
    );
  }
  return res.json();
}
export function deployment(id: string, method = 'GET', body?: unknown) {
  if (!/^[a-z0-9-]{36}$/.test(id)) throw new Error('Invalid deployment ID.');
  return request<Release>('/' + id, method, body);
}

type Sample = {
  checkedAt?: number;
  elapsed?: number;
  health: string;
  cpu: string;
  memory: string;
  processes: string;
};

function RuntimeStatus({ id, release }: { id: string; release: Release }) {
  const [reading, set] = useState<Sample>();
  const [log, append] = useState<Sample[]>([]);
  useEffect(() => {
    let active = true;
    let timer: number;
    async function refresh() {
      if (!document.hidden) {
        const result = await request<Sample>(
          '/' + id + '/metrics',
          'GET',
        ).catch(() => undefined);
        if (active && result?.checkedAt)
          append((previous) => [result, ...previous].slice(0, 20));
        if (active)
          set(
            result ?? {
              health: 'Unavailable',
              cpu: '',
              memory: '',
              processes: '',
            },
          );
      }
      if (active) timer = window.setTimeout(refresh, 10000);
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, release.revision]);
  const stopped = reading?.health === 'Stopped';
  return (
    <>
      <div className="gd-runtime">
        <div className="sd-line">
          <b>Container</b>
          <span role="status">{reading?.health ?? 'Checking…'}</span>
        </div>
        {reading?.cpu && (
          <>
            <div className="sd-line">
              <span>CPU</span>
              <code>{reading.cpu}</code>
            </div>
            <div className="sd-line">
              <span>Memory</span>
              <code>{reading.memory}</code>
            </div>
            <div className="sd-line">
              <span>Processes</span>
              <code>{reading.processes}</code>
            </div>
          </>
        )}
        {stopped && <p>Redeploy to start a new container.</p>}
        {reading?.health === 'Unavailable' && (
          <p>Check Docker Desktop. Retrying automatically.</p>
        )}
      </div>
      {!!log.length && (
        <details>
          <summary>HTTP check log</summary>
          <ol className="gd-events">
            {log.map((line) => (
              <li key={line.checkedAt}>
                <code>
                  {new Date(line.checkedAt!).toLocaleTimeString('en-GB')} GET /
                  · {line.health === 'Healthy' ? '200' : line.health} ·{' '}
                  {line.elapsed} ms
                </code>
              </li>
            ))}
          </ol>
        </details>
      )}
      {!stopped && (
        <a
          className="sd-border"
          href={'/dashboard/deployments/' + id + '/preview'}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open Docker preview
        </a>
      )}
    </>
  );
}

export default function GitDeployment({
  id,
  workspace,
  open,
}: {
  id?: string;
  workspace?: string;
  open?: (id: string) => void;
}) {
  const [list, set] = useState<Release[]>();
  const [repo, type] = useState('');
  const [source, setSource] = useState('Example');
  const [runtime, setRuntime] = useState('Static');
  const [connect, link] = useState('none');
  const laptop = source === 'Laptop';
  const [archives, setArchives] = useState<{
    account: number;
    files: string[];
  }>();
  const [zip, pick] = useState('');
  const canConnect =
    runtime !== 'Static' &&
    (source !== 'Example' || runtime !== 'Dockerfile') &&
    workspace;
  const local = source === 'Example';
  const [branch, track] = useState('main');
  const [directory, root] = useState('');
  const [error, warn] = useState('');
  const [busy, wait] = useState(false);
  const [attempt, retry] = useState(0);
  const [confirm, ask] = useState('');
  const d = list?.[0];
  useEffect(() => {
    if (!laptop) return;
    let active = true;
    localData('local-archives')
      .then((res) => res.json())
      .then((data) => {
        if (active) setArchives(data);
      })
      .catch(() => {
        if (active) warn('Could not read the local application folder.');
      });
    return () => {
      active = false;
    };
  }, [laptop, attempt]);
  const pending = ['Queued', 'Rollback', 'Removing'].includes(d?.state ?? '');
  useEffect(() => {
    if (busy) return;
    let active = true;
    let timer: number;
    async function load() {
      try {
        const result = id
          ? [await deployment(id)]
          : await request<Release[]>('', 'GET');
        if (!active) return;
        set(result);
        const changing = result.some((v) =>
          ['Queued', 'Rollback', 'Removing'].includes(v.state),
        );
        if (!id || result[0]?.repository)
          timer = window.setTimeout(load, changing ? 1800 : 15000);
      } catch (e) {
        if (active) warn((e as Error).message);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, attempt, busy]);
  async function change(action: string) {
    if (!id || busy) return;
    const repository = repo
      .trim()
      .replace(/^https:\/\/github\.com\//i, '')
      .replace(/\/$/, '')
      .replace(/\.git$/, '');
    if (
      action === 'Connect' &&
      !local &&
      !laptop &&
      (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !branch.trim())
    )
      return warn('Enter an owner/repository and a branch.');
    wait(true);
    warn('');
    try {
      const next =
        action === 'Connect'
          ? await deployment(id, 'POST', {
              source,
              runtime,
              databaseWorkspace:
                canConnect && connect !== 'none' ? workspace : '',
              databaseWrite: !!canConnect && connect === 'write',
              repository: laptop ? zip : local ? '' : repository,
              branch: local ? '' : branch.trim(),
              directory: local ? '' : directory.trim(),
            })
          : await deployment(id, 'PATCH', { revision: d?.revision, action });
      set([next]);
      ask('');
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const feedback = error ? (
    <div>
      <p role="alert">{error}</p>
      <button
        disabled={busy}
        onClick={() => {
          warn('');
          retry(attempt + 1);
        }}
      >
        Refresh deployment
      </button>
    </div>
  ) : null;
  if (!list) return feedback ?? <p role="status">Loading deployments…</p>;
  if (!id)
    return (
      <section className="gd">
        <h2>Docker deployments</h2>
        <p>
          Manage previews across your account. Connect a repository or run an
          example in Project settings.
        </p>
        {feedback}
        {!list.length && <p>No Docker deployments.</p>}
        {list.map((item) => (
          <button
            className="gd-item"
            key={item.project}
            onClick={() => open?.(item.project)}
          >
            <span>
              <b>{item.repository}</b>
              <code>
                {item.branch} · {item.project.slice(0, 8)}
              </code>
            </span>
            <span>{item.state}</span>
            <ChevronRight />
          </button>
        ))}
      </section>
    );
  if (!d?.repository)
    return (
      <div className="gd">
        <label>
          Deployment source
          <select
            value={source}
            disabled={busy}
            onChange={(e) => {
              setSource(e.target.value);
              link('none');
              warn('');
            }}
          >
            <option value="Example">Local example</option>
            <option value="Laptop">Local ZIP</option>
            <option value="Public">Public GitHub</option>
            <option value="Private">Private GitHub</option>
          </select>
        </label>
        <label>
          Runtime
          <select
            value={runtime}
            disabled={busy}
            onChange={(e) => {
              setRuntime(e.target.value);
              warn('');
            }}
          >
            <option value="Static">Static HTML</option>
            <option value="Node">Node.js 22</option>
            <option value="PHP">PHP 8.4</option>
            <option>Dockerfile</option>
          </select>
        </label>
        {canConnect && (
          <label>
            Database
            <select
              value={connect}
              onChange={(e) => link(e.target.value)}
              disabled={busy}
            >
              <option value="none">None</option>
              <option value="mysql">Workspace MySQL · Read only</option>
              {!local && (
                <option value="write">Workspace MySQL · Read and write</option>
              )}
            </select>
          </label>
        )}
        {canConnect && connect !== 'none' && !local && (
          <p>
            Use MYSQL_SOCKET, MYSQL_USER and MYSQL_DATABASE.{' '}
            {connect === 'write'
              ? 'This code can change and delete rows.'
              : 'Queries can read all tables in this workspace database.'}
          </p>
        )}
        {laptop && (
          <>
            {archives ? (
              <>
                <p>
                  Place a trusted ZIP up to 8 MB in the folder below, then
                  refresh. Include the entry point at the ZIP root or specify
                  its directory.
                </p>
                <code>
                  {'%LOCALAPPDATA%\\Stealth\\apps\\' + archives.account}
                </code>
                <label>
                  Application ZIP
                  <select value={zip} onChange={(e) => pick(e.target.value)}>
                    <option value="">Choose a ZIP</option>
                    {archives.files.map((file) => (
                      <option key={file}>{file}</option>
                    ))}
                  </select>
                </label>
                <button
                  className="sd-border"
                  disabled={busy}
                  onClick={() => {
                    pick('');
                    retry(attempt + 1);
                  }}
                >
                  Refresh files
                </button>
                <label>
                  Directory (optional)
                  <input
                    value={directory}
                    onChange={(e) => root(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <p>Checking local archives…</p>
            )}
          </>
        )}
        {!local && !laptop && (
          <>
            <label>
              {source === 'Private'
                ? 'Private repository'
                : 'Public repository'}
              <input
                value={repo}
                placeholder="owner/repository"
                maxLength={160}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <label>
              Branch
              <input
                value={branch}
                maxLength={100}
                onChange={(e) => track(e.target.value)}
              />
            </label>
            <label>
              Directory (optional)
              <input
                value={directory}
                placeholder="Repository root"
                maxLength={140}
                onChange={(e) => root(e.target.value)}
              />
            </label>
            <p>
              Checks the branch every five minutes.{' '}
              {source === 'Private'
                ? 'Requires an approved source and a local GitHub CLI login. Never paste a token.'
                : runtime === 'Static'
                  ? ''
                  : 'Application code requires local approval.'}
            </p>
          </>
        )}
        {local ? (
          <p>Runs a bundled example in Docker without contacting GitHub.</p>
        ) : (
          <p>
            {runtime === 'Static'
              ? 'Reads index.html with basic text and inline styles.'
              : runtime === 'Node'
                ? 'Serve / on port 8080 from server.js or index.js. Include dependencies in the repository.'
                : runtime === 'PHP'
                  ? 'PHP serves index.php on port 8080. Include dependencies in the repository.'
                  : 'Supported recipe only. Use a Node or PHP base, WORKDIR /app, COPY . ., optional EXPOSE 8080 and a JSON CMD. RUN is disabled.'}
          </p>
        )}
        {runtime === 'Dockerfile' && (
          <details>
            <summary>Supported Dockerfile example</summary>
            <pre>
              {
                'FROM node:22-alpine\nWORKDIR /app\nCOPY . .\nEXPOSE 8080\nCMD ["node", "app.js"]'
              }
            </pre>
          </details>
        )}
        {feedback}
        <button
          disabled={busy || (laptop && !zip)}
          className="sd-primary"
          onClick={() => change('Connect')}
        >
          {laptop ? 'Deploy ZIP' : local ? 'Run example' : 'Connect and deploy'}
        </button>
      </div>
    );
  return (
    <div className="gd">
      <div>
        <b>{d.repository}</b>
        <code>
          {d.runtime === 'Node' ? 'Node.js' : d.runtime} · {d.branch}
          {d.directory ? ' / ' + d.directory : ''}
        </code>
      </div>
      {d.databaseWorkspace && (
        <p>
          Workspace MySQL · {d.databaseWrite ? 'Read and write' : 'Read only'}
        </p>
      )}
      <div className="gd-state" role="status">
        <b>{d.state === 'Ready' ? 'Last deployment · Ready' : d.state}</b>
        <p>{d.message}</p>
      </div>
      {d.commit && (
        <>
          <div className="sd-line">
            <span>
              {['Laptop', 'Example'].includes(d.source)
                ? 'Active source'
                : 'Active commit'}
            </span>
            <code>
              {d.source === 'Example' ? d.commit : d.commit.slice(0, 12)}
            </code>
          </div>
          <RuntimeStatus key={id} id={id} release={d} />
        </>
      )}
      {!!d.events?.length && (
        <details>
          <summary>Deployment history ({d.events.length})</summary>
          <ol className="gd-events">
            {d.events.map((event) => (
              <li key={event.revision}>
                <div className="sd-line">
                  <b>{event.state}</b>
                  <code>
                    <time dateTime={event.at}>
                      {new Date(event.at).toLocaleString('en-GB')}
                    </time>
                  </code>
                </div>
                <p>{event.message}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
      <p>
        {d.source === 'Example'
          ? 'Local example. No GitHub connection.'
          : d.source === 'Laptop'
            ? 'Redeploy after replacing the ZIP.'
            : d.automatic
              ? pending
                ? 'Automatic checks enabled'
                : 'Next check at ' +
                  new Date(d.due * 1000).toLocaleTimeString('en-GB')
              : 'Automatic checks paused'}
      </p>
      {feedback}
      {confirm ? (
        <>
          <p>
            {confirm === 'Rollback'
              ? 'Restore ' +
                d.previous.slice(0, 12) +
                ' and pause automatic checks?'
              : d.source === 'Example'
                ? 'Remove this example container?'
                : d.source === 'Laptop'
                  ? 'Remove this container? The local ZIP stays on disk.'
                  : 'Remove this container and stop watching the branch? Your GitHub repository stays unchanged.'}
          </p>
          <button className="sd-border" disabled={busy} onClick={() => ask('')}>
            Cancel
          </button>
          <button
            className="sd-primary"
            disabled={busy}
            onClick={() => change(confirm)}
          >
            Confirm {confirm.toLowerCase()}
          </button>
        </>
      ) : (
        d.state !== 'Removing' && (
          <>
            {!pending && (
              <button
                disabled={busy}
                className="sd-primary"
                onClick={() => change('Deploy')}
              >
                Redeploy latest
              </button>
            )}
            {!['Example', 'Laptop'].includes(d.source) &&
              (!pending || d.automatic) && (
                <button
                  disabled={busy}
                  className="sd-border"
                  onClick={() => change(d.automatic ? 'Pause' : 'Resume')}
                >
                  {d.automatic
                    ? 'Pause automatic checks'
                    : 'Resume automatic checks'}
                </button>
              )}
            {d.previous && !pending && (
              <button
                disabled={busy}
                className="sd-border"
                onClick={() => ask('Rollback')}
              >
                Roll back
              </button>
            )}
            <button
              disabled={busy}
              className="sd-danger"
              onClick={() => ask('Disconnect')}
            >
              {d.source === 'Example'
                ? 'Remove example'
                : d.source === 'Laptop'
                  ? 'Disconnect ZIP'
                  : 'Disconnect repository'}
            </button>
          </>
        )
      )}
    </div>
  );
}
