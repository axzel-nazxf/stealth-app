import { Link, router } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { Filter } from './WorkspaceTools';
import {
  Activity,
  Download,
  ExternalLink,
  Pause,
  Play,
  RefreshCw,
  Server,
  Inbox,
  Clock3,
} from 'lucide-react';
import { StatusIcon } from '@/components/beui/status-icon';
import type { SectionData } from './DashboardSection';

export type Backend = {
  projectId: number;
  projectName: string;
  url?: string;
  status: null | {
    current: number;
    running: boolean;
    failed: boolean;
    requests: number;
    active: number;
  };
};

export type RunnerSummary = {
  checkedAt: string;
  capacity: number;
  used: number;
  operation: string;
  issues: number;
};

function Timestamp({ value }: { value: string }) {
  return (
    <time className="tabular-nums whitespace-nowrap" dateTime={value}>
      {new Date(value).toISOString().slice(0, 19).replace('T', ' ')} UTC
    </time>
  );
}

function Refresh() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="sd-border"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        router.reload({ onFinish: () => setBusy(false) });
      }}
    >
      <RefreshCw aria-hidden="true" />
      {busy ? 'Refreshing…' : 'Refresh'}
    </button>
  );
}

function condition({ status }: Backend) {
  if (!status) return 'Status unavailable';
  if (status.running) return 'Running';
  if (status.current) return 'Stopped';
  return status.failed ? 'Deployment failed' : 'No release';
}

function issue({ status }: Backend) {
  return !status || status.failed || (status.current > 0 && !status.running);
}

export function BackendPanel({
  items = [],
  checkedAt,
  mode,
  query = '',
}: {
  items?: Backend[];
  checkedAt?: string;
  mode: string;
  query?: string;
}) {
  const alerts = mode === 'notifications';
  const monitoring = mode === 'monitoring';
  const matches = items.filter(
    (item) =>
      (!alerts || issue(item)) &&
      [item.projectName, item.url, condition(item)]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (!items.length && !monitoring && !alerts) return null;
  return (
    <section className="sd-panel sd-runtime">
      <div className="sd-panel-head">
        <h2>
          <Server aria-hidden="true" />
          {alerts
            ? 'Backend alerts'
            : monitoring
              ? 'Backend traffic'
              : mode === 'domains'
                ? 'Backend hostnames'
                : 'Backend releases'}
        </h2>
        <Refresh />
      </div>
      {matches.length ? (
        matches.map((item) => {
          const { projectName, projectId, url, status } = item;
          return (
            <div className="sd-fact" key={projectId}>
              <div>
                <Link href={`/dashboard/projects/${projectId}`}>
                  {projectName}
                </Link>
                <p>
                  {status?.current ? `Release ${status.current}` : 'Node.js'}
                  {status?.failed &&
                    status.current > 0 &&
                    ' · Latest change failed'}
                </p>
                {monitoring && status && (
                  <p>
                    {status.requests}{' '}
                    {status.requests === 1 ? 'request' : 'requests'} this minute
                    · {status.active} in progress
                  </p>
                )}
              </div>
              <span
                className="sd-state"
                data-live={status?.running}
                data-issue={issue(item)}
              >
                {condition(item)}
              </span>
              {url && !alerts && (
                <a href={url} target="_blank" rel="noreferrer">
                  {mode === 'domains' ? new URL(url).host : 'Open app'}{' '}
                  <ExternalLink aria-hidden="true" />
                </a>
              )}
            </div>
          );
        })
      ) : (
        <p className="sd-panel-empty">
          {alerts ? (
            'No current backend alerts.'
          ) : query ? (
            'No matching backends.'
          ) : (
            <>
              Deploy a Node.js backend from{' '}
              <Link href="/dashboard">Projects</Link> to see its traffic here.
            </>
          )}
        </p>
      )}
      {checkedAt && (
        <div role="status" className="sd-panel-footer">
          Checked <Timestamp value={checkedAt} />
        </div>
      )}
    </section>
  );
}

type Sample = { at: number; ms: number | null };

function ResponseTime() {
  const [samples, setSamples] = useState<Sample[]>([]);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const controller = new AbortController();
    let pending = false;
    async function check() {
      if (document.hidden || pending) return;
      pending = true;
      const start = performance.now();
      let ms = null;
      try {
        const result = await fetch('/up', {
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(8000),
          ]),
        });
        if (result.ok) ms = Math.round(performance.now() - start);
      } catch {
        /* A timeout or network failure is a failed sample. */
      }
      pending = false;
      if (controller.signal.aborted) return;
      const sample = { at: Date.now(), ms };
      setSamples((previous) => [...previous.slice(-19), sample]);
    }
    void check();
    const timer = setInterval(check, 15000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      controller.abort();
      document.removeEventListener('visibilitychange', check);
    };
  }, [paused]);
  const last = samples.at(-1);
  const highest = Math.max(1, ...samples.map((s) => s.ms ?? 0));
  return (
    <section className="sd-panel wi-pulse">
      <div className="sd-panel-head">
        <h2>
          <Activity />
          Platform response
        </h2>
        <button className="sd-border" onClick={() => setPaused(!paused)}>
          {paused ? <Play /> : <Pause />}
          {paused ? 'Resume' : 'Pause'}
        </button>
      </div>
      <div className="wi-samples">
        <div>
          <strong role="status">
            {!last ? '—' : last.ms === null ? 'Failed' : last.ms + ' ms'}
          </strong>
          <p>
            From this browser to Stealth <code>/up</code>
          </p>
          <small>
            {last ? (
              <Timestamp value={new Date(last.at).toISOString()} />
            ) : paused ? (
              'Paused'
            ) : (
              'Checking…'
            )}
          </small>
        </div>
        <div>
          <div className="wi-bars" aria-label="Recent platform checks">
            {Array.from({ length: 20 }, (_, i) => {
              const sample = samples[i + samples.length - 20];
              const label = sample
                ? new Date(sample.at).toISOString().slice(11, 19) +
                  ' UTC · ' +
                  (sample.ms === null ? 'Failed' : sample.ms + ' ms')
                : undefined;
              return (
                <div title={label} key={i}>
                  {sample && (
                    <span
                      data-failed={sample.ms === null}
                      style={{
                        height:
                          (sample.ms === null
                            ? 100
                            : Math.max(5, (100 * sample.ms) / highest)) + '%',
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
          <small>
            {samples.filter((s) => s.ms !== null).length} of {samples.length}{' '}
            checks passed · {paused ? 'Paused' : 'Every 15s while visible'}
          </small>
        </div>
      </div>
    </section>
  );
}

async function exportChanges(
  entries: NonNullable<SectionData['workspaceEvents']>,
) {
  const { default: Papa } = await import('papaparse');
  const csv = Papa.unparse(
    entries.map((e) => ({
      'Project ID': e.projectId,
      Name: e.name,
      Action: e.action,
      'Time (UTC)': new Date(e.occurredAt).toISOString(),
    })),
    { escapeFormulae: true },
  );
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
  );
  link.download = 'workspace-activity.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

export function WorkspaceUpdates({
  workspaceEvents,
  supportActions,
  section,
  backends,
  runnerCheckedAt,
}: Pick<
  SectionData,
  | 'section'
  | 'backends'
  | 'runnerCheckedAt'
  | 'workspaceEvents'
  | 'supportActions'
>) {
  const [query, change] = useState('');
  const matches = (workspaceEvents ?? []).filter((e) =>
    [e.action, e.name, '#' + e.projectId]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  if (section.key === 'monitoring')
    return (
      <>
        <ResponseTime />
        <BackendPanel
          mode={section.key}
          items={backends}
          checkedAt={runnerCheckedAt}
        />
      </>
    );
  if (section.key === 'notifications')
    return (
      <>
        <BackendPanel
          mode={section.key}
          items={backends}
          checkedAt={runnerCheckedAt}
        />
        <section className="sd-panel sd-runtime">
          <div className="sd-panel-head">
            <h2>
              <Inbox />
              Support updates
            </h2>
            <Link href="/dashboard/support">Open inbox</Link>
          </div>
          {supportActions?.length ? (
            supportActions.map((item, i) => (
              <div key={i} className="sd-fact">
                <div>
                  SUP-{String(item.ticketId).padStart(3, '0')} ·{' '}
                  {item.action === 'Reply'
                    ? 'New reply'
                    : item.action === 'Resolve'
                      ? 'Resolved'
                      : 'Reopened'}
                </div>
                <Timestamp value={item.createdAt} />
              </div>
            ))
          ) : (
            <p className="sd-panel-empty">
              No replies or status changes from support yet.
            </p>
          )}
        </section>
      </>
    );
  return (
    <section className="sd-panel sd-runtime">
      <div className="sd-panel-head">
        <h2>
          <Clock3 />
          Recent workspace changes
        </h2>
        <Refresh />
      </div>
      {!!workspaceEvents?.length && (
        <div className="wi-toolbar wi-log">
          <Filter
            query={query}
            change={change}
            label="Find an event or project"
          />
          <button
            className="sd-border"
            disabled={!matches.length}
            onClick={() => void exportChanges(matches)}
          >
            <Download />
            Export CSV
          </button>
        </div>
      )}
      {matches.length ? (
        matches.map((item) => (
          <div className="sd-fact" key={item.action + item.resourceId}>
            <div>
              <Link href={`/dashboard/projects/${item.projectId}`}>
                {item.name}
              </Link>
              <p>{item.action}</p>
            </div>
            <Timestamp value={item.occurredAt} />
          </div>
        ))
      ) : (
        <p className="sd-panel-empty">
          {query ? 'No matching changes.' : 'No project changes yet.'}
        </p>
      )}
      <p className="sd-panel-footer">
        Up to 30 entries from current projects, service definitions and
        published sites. Each project and site shows its latest change.
      </p>
    </section>
  );
}

export function RunnerPanel({
  runnerSummary: summary,
  section,
  backends = [],
}: Pick<SectionData, 'section' | 'runnerSummary' | 'backends'>) {
  const incidents = section.key === 'incidents';
  const capacity = section.key === 'infrastructure';
  return (
    <section className="sd-panel sd-runtime">
      <div className="sd-panel-head">
        <h2>
          <Server aria-hidden="true" />
          {incidents
            ? 'Backend incidents'
            : capacity
              ? 'Backend capacity'
              : 'Deployment runner'}
        </h2>
        <Refresh />
      </div>
      {!summary ? (
        <p role="status" className="sd-panel-empty">
          Runner status unavailable. Refresh to retry.
        </p>
      ) : (
        <>
          {incidents ? (
            <>
              {backends.map((item) => (
                <div className="sd-fact" key={item.projectId}>
                  <StatusIcon
                    status={item.status?.running ? 'warning' : 'error'}
                    decorative
                  />
                  <div>
                    {item.projectName} <code>#{item.projectId}</code>
                    <p>
                      {condition(item)}
                      {item.status?.current
                        ? ` · Release ${item.status.current}`
                        : ''}
                      {item.status?.failed &&
                        item.status.current > 0 &&
                        ' · Latest change failed'}
                    </p>
                  </div>
                </div>
              ))}
              {summary.issues === 0 && (
                <div className="sd-fact">
                  <StatusIcon status="success" decorative />
                  <div>No stopped backends or failed releases.</div>
                </div>
              )}
              {summary.issues > backends.length && (
                <p className="sd-panel-empty">
                  Additional runner issues without a matching project:{' '}
                  {summary.issues - backends.length}
                </p>
              )}
            </>
          ) : capacity ? (
            <div className="sd-fact">
              <div>
                {summary.used} of {summary.capacity} slots in use
                <p>
                  Each backend uses one slot, including stopped applications and
                  failed first releases.
                </p>
              </div>
              <meter
                className="accent-current"
                min={0}
                max={summary.capacity}
                value={summary.used}
                aria-label="Backend slots in use"
              />
            </div>
          ) : (
            <div className="sd-fact">
              <div>
                Current operation
                <p>
                  The runner processes one change at a time. Additional requests
                  must retry while it is busy.
                </p>
              </div>
              <span className="sd-state" data-live={!summary.operation}>
                {summary.operation || 'Idle'}
              </span>
            </div>
          )}
          <div role="status" className="sd-panel-footer">
            Checked <Timestamp value={summary.checkedAt} />
          </div>
        </>
      )}
    </section>
  );
}
