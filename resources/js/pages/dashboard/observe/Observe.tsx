import { lazy, Suspense, useState } from 'react';
import {
  ArrowLeft,
  Activity,
  Bell,
  ScrollText,
  ChevronRight,
  Download,
  SlidersHorizontal,
} from 'lucide-react';
import {
  servicesFor,
  releasesFor,
  releaseState,
  type Project,
} from '../preview';
import { ResourceStart } from '../WorkspaceTools';
import { Modal } from '../Modal';
import { percent } from './usage';
import { categories, type Recorded, type Notice } from './events';
import type { Journal } from './journal';
import './observe.css';
import '../service.css';
import { ServiceLogs } from '../ServiceLogs';
const Metrics = lazy(() => import('../Metrics'));
type Props = {
  page: string;
  journal: Journal;
  projects: Project[];
  selection?: string;
  selectService: (id?: string) => void;
  navigate: (dest: string, id?: string) => void;
  loadSamples?: () => void;
  clearSamples?: () => void;
};
const services = (projects: Project[]) =>
  projects.flatMap((p) =>
    servicesFor(p).map((s) => ({
      project: p.name,
      service: s,
      id: JSON.stringify([p.name, s.id]),
    })),
  );
const timestamp = (at: number) =>
  new Date(at).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
const noticeCopy: Record<Notice, string> = {
  Billing: 'Subscription changes, renewal reminders and preview payments',
  Incidents: 'Stopped services, failed deployments and usage alerts',
  Recoveries: 'Services back online, successful retries and usage recovery',
  Deployments: 'Successful deployments',
  Changes: 'Project, service, storage, database and network changes',
};
function download(events: Recorded[]) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          events.map(({ at, category, message, project, service }) => ({
            time: new Date(at).toISOString(),
            category,
            message,
            project,
            service,
          })),
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    ),
  );
  link.download = 'stealth-activity.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
function Preferences({
  journal,
  close,
  monitor,
}: {
  journal: Journal;
  close: () => void;
  monitor: boolean;
}) {
  const [rule, setRule] = useState(journal.data.rule);
  const [preferences, setPreferences] = useState(journal.data.preferences);
  return (
    <Modal
      title={monitor ? 'Usage alert' : 'Notification preferences'}
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (monitor)
            journal.patch((current) => ({
              ...current,
              rule,
              active:
                rule.enabled &&
                current.rule.metric === rule.metric &&
                current.rule.limit === rule.limit
                  ? current.active
                  : [],
            }));
          else journal.patch((current) => ({ ...current, preferences }));
          journal.record([
            {
              category: 'Workspace',
              message: monitor
                ? 'Usage alert updated'
                : 'Notification preferences updated',
            },
          ]);
          close();
        }}
      >
        {monitor ? (
          <>
            <label className="ob-check">
              <input
                type="checkbox"
                checked={rule.enabled}
                onChange={(e) =>
                  setRule({ ...rule, enabled: e.target.checked })
                }
              />
              Enable usage alert
            </label>
            <label>
              Metric
              <select
                value={rule.metric}
                onChange={(e) =>
                  setRule({
                    ...rule,
                    metric: e.target.value as 'CPU' | 'Memory',
                  })
                }
              >
                <option>Memory</option>
                <option>CPU</option>
              </select>
            </label>
            <label>
              Threshold (% of service limit)
              <input
                type="number"
                value={rule.limit || ''}
                min="1"
                max="100"
                required
                onChange={(e) =>
                  setRule({ ...rule, limit: Number(e.target.value) })
                }
              />
            </label>
            <p>
              Checks all running services every 15 seconds while this workspace
              is open. Samples are simulated. Alerts appear at or above the
              threshold and clear below it.
            </p>
            {!preferences.Incidents && (
              <p>
                Incidents are muted in Notifications. Activity Logs still
                records them.
              </p>
            )}
          </>
        ) : (
          <>
            <p>
              Choose which new events reach this browser’s inbox. No emails are
              sent.
            </p>
            {(Object.keys(noticeCopy) as Notice[]).map((key) => (
              <label key={key} className="ob-check">
                <input
                  type="checkbox"
                  checked={preferences[key]}
                  onChange={(e) =>
                    setPreferences({ ...preferences, [key]: e.target.checked })
                  }
                />
                <span>
                  <b>{key}</b>
                  <small>{noticeCopy[key]}</small>
                </span>
              </label>
            ))}
          </>
        )}
        <button className="sd-primary">Save changes</button>
      </form>
    </Modal>
  );
}
function Monitoring({
  journal,
  projects,
  selection,
  selectService,
  navigate,
  loadSamples,
}: Props) {
  const list = services(projects);
  const [project, setProject] = useState('');
  const [filter, setFilter] = useState(false);
  const active = list.find((x) => x.id === selection);
  const { rule } = journal.data;
  const rows = list
    .filter((r) => !project || r.project === project)
    .map((row) => {
      const s = row.service;
      const phase = releaseState(releasesFor(s)[0], journal.now);
      const high =
        rule.enabled && percent(s, rule.metric, journal.now) >= rule.limit;
      const state = s.stopped
        ? 'Stopped'
        : phase === 'Failed'
          ? 'Deploy failed'
          : high
            ? 'High ' + rule.metric.toLowerCase()
            : phase === 'Ready'
              ? 'Online'
              : phase;
      return { ...row, state, issue: s.stopped || phase === 'Failed' || high };
    })
    .filter((r) => !filter || r.issue)
    .sort((a, b) => Number(b.issue) - Number(a.issue));
  if (!list.length)
    return (
      <section className="sd-panel">
        <ResourceStart
          icon={Activity}
          title="Explore service metrics"
          action={
            <button className="sd-primary" onClick={loadSamples}>
              Load sample services
            </button>
          }
        >
          Load simulated services to inspect CPU and memory charts and try usage
          alerts.
        </ResourceStart>
      </section>
    );
  if (active)
    return (
      <div className="ob-detail">
        <div className="ob-bar">
          <button className="sd-border" onClick={() => selectService()}>
            <ArrowLeft />
            All services
          </button>
          <h2>
            {active.project} / {active.service.id}
          </h2>
          <button onClick={() => navigate('Activity Logs', active.id)}>
            Service activity
            <ChevronRight />
          </button>
        </div>
        <div className="ob-charts">
          <Suspense fallback={<p role="status">Loading charts…</p>}>
            <Metrics key={active.id} service={active.service} />
          </Suspense>
        </div>
      </div>
    );
  return (
    <>
      <div className="ob-bar">
        <label>
          Project
          <select value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.name}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="ob-check">
          <input
            type="checkbox"
            checked={filter}
            onChange={(e) => setFilter(e.target.checked)}
          />
          Needs attention
        </label>
        <span>
          {rule.enabled
            ? rule.metric + ' alert ≥ ' + rule.limit + '%'
            : 'Usage alert off'}
        </span>
      </div>
      <div className="ob-columns">
        <span>Service</span>
        <span>Status</span>
        <span>CPU</span>
        <span>Memory</span>
      </div>
      {rows.map(({ project, service: s, state, issue, id }) => (
        <button
          className="ob-columns ob-service"
          key={id}
          aria-label={'Inspect ' + project + ' / ' + s.id}
          onClick={() => selectService(id)}
        >
          <span>
            <b>{s.id}</b>
            <small>{project}</small>
          </span>
          <span data-issue={issue}>{state}</span>
          {(['CPU', 'Memory'] as const).map((metric) => {
            const value = percent(s, metric, journal.now);
            return (
              <span key={metric} className="ob-meter">
                <span>{metric} </span>
                <meter min={0} max={100} value={value} aria-label={metric} />
                {value}%
              </span>
            );
          })}
          <ChevronRight />
        </button>
      ))}
      {!rows.length && <p>No services match these filters.</p>}
      <p>
        Simulated usage as a percentage of each service limit. Updated{' '}
        {timestamp(journal.now)}.
      </p>
    </>
  );
}

function Feed({
  journal,
  page,
  selection,
  selectService,
  navigate,
  projects,
}: Props) {
  const [logs, setLogs] = useState<{
    target: ReturnType<typeof services>[number];
    version: number;
  }>();
  const inbox = page === 'Notifications';
  const [mode, setMode] = useState('Inbox');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [period, setPeriod] = useState(0);
  const resource = inbox ? undefined : selection;
  const [count, setCount] = useState(30);
  const list = services(projects);
  const items = journal.events.filter((e) => {
    if (
      inbox &&
      (!e.inbox ||
        e.archived !== (mode === 'Archived') ||
        (mode === 'Unread' && e.read))
    )
      return false;
    if (period && e.at < journal.now - period * 3600000) return false;
    if (category && category !== e.category) return false;
    if (resource && JSON.stringify([e.project, e.service]) !== resource)
      return false;
    return [e.project, e.service, e.message, e.category]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  });
  function mark(ids: string[], patch: Partial<Recorded>) {
    journal.patch((d) => ({
      ...d,
      events: d.events.map((e) =>
        ids.includes(e.id) ? { ...e, ...patch } : e,
      ),
    }));
  }
  const unread = items.filter((e) => !e.read);
  return (
    <>
      {inbox && (
        <div className="ob-modes">
          {['Inbox', 'Unread', 'Archived'].map((label) => (
            <button
              key={label}
              aria-pressed={mode === label}
              onClick={() => {
                setMode(label);
                setCount(30);
              }}
            >
              {label}
              {label === 'Unread' ? ' (' + journal.unread + ')' : ''}
            </button>
          ))}
        </div>
      )}
      <div className="ob-bar">
        <label>
          Search
          <input
            type="search"
            placeholder="Service or event"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          Category
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {!inbox && (
          <label>
            Time range
            <select
              value={period}
              onChange={(e) => setPeriod(Number(e.target.value))}
            >
              <option value={0}>All time</option>
              <option value={1}>Last hour</option>
              <option value={24}>Last 24 hours</option>
              <option value={168}>Last 7 days</option>
            </select>
          </label>
        )}
        {inbox ? (
          <button
            disabled={!unread.length}
            onClick={() =>
              mark(
                unread.map((e) => e.id),
                { read: true },
              )
            }
          >
            Mark filtered as read
          </button>
        ) : (
          <button
            disabled={!items.length}
            className="sd-border"
            onClick={() => download(items)}
          >
            <Download />
            Export JSON
          </button>
        )}
      </div>
      {resource && (
        <div className="ob-bar">
          <b>{list.find((l) => l.id === resource)?.service.id} activity</b>
          <button onClick={() => selectService()}>Show all services</button>
        </div>
      )}
      {!items.length && (
        <section className="sd-panel">
          <ResourceStart
            icon={inbox ? Bell : ScrollText}
            title={
              query || category || period || resource
                ? 'No matching events'
                : inbox
                  ? mode === 'Archived'
                    ? 'Nothing archived'
                    : mode === 'Unread'
                      ? 'All caught up'
                      : 'No notifications yet'
                  : 'No activity yet'
            }
            action={
              query || category || period || resource ? (
                <button
                  className="sd-border"
                  onClick={() => {
                    setQuery('');
                    setCategory('');
                    setPeriod(0);
                    selectService();
                  }}
                >
                  Clear filters
                </button>
              ) : undefined
            }
          >
            {query || category || period || resource
              ? 'Try a broader search or filter.'
              : inbox
                ? mode === 'Archived'
                  ? 'Move notifications here from the inbox.'
                  : 'New alerts from your browser preview will appear here.'
                : 'Use Storage, Databases or Monitoring to record local activity.'}
          </ResourceStart>
        </section>
      )}
      {items.slice(0, count).map((e) => {
        const target = list.find(
          (t) => t.project === e.project && t.service.id === e.service,
        );
        const release =
          target && e.category === 'Deployments'
            ? target.service.releases?.find((r) => r.at + r.duration === e.at)
            : undefined;
        return (
          <div className="ob-event" key={e.id} data-unread={inbox && !e.read}>
            <time dateTime={new Date(e.at).toISOString()}>
              {timestamp(e.at)}
            </time>
            <div>
              <b data-issue={e.notice === 'Incidents'}>{e.message}</b>
              <small>
                {[e.category, e.project, e.service].filter(Boolean).join(' / ')}
              </small>
            </div>
            <div className="ob-actions">
              {release && target && (
                <button
                  onClick={() => {
                    if (inbox) mark([e.id], { read: true });
                    setLogs({ target, version: release.version });
                  }}
                >
                  Deploy logs
                </button>
              )}
              {target && (
                <button
                  onClick={() => {
                    if (inbox) mark([e.id], { read: true });
                    navigate('Monitoring', target.id);
                  }}
                >
                  Metrics
                  <ChevronRight />
                </button>
              )}
              {inbox && (
                <>
                  {!e.archived && (
                    <button onClick={() => mark([e.id], { read: !e.read })}>
                      {e.read ? 'Mark unread' : 'Mark read'}
                    </button>
                  )}
                  <button
                    onClick={() =>
                      mark([e.id], { archived: !e.archived, read: true })
                    }
                  >
                    {e.archived ? 'Restore' : 'Archive'}
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
      {logs && (
        <Modal
          className="ob-log"
          title={logs.target.project + ' / ' + logs.target.service.id}
          close={() => setLogs(undefined)}
        >
          <div className="ob-charts">
            <p>Simulated service logs</p>
            <ServiceLogs
              service={logs.target.service}
              initial="Deploy"
              version={logs.version}
              select={(version) => setLogs({ ...logs, version })}
            />
          </div>
        </Modal>
      )}
      {items.length > count && (
        <button className="sd-border" onClick={() => setCount(count + 30)}>
          Load more
        </button>
      )}
    </>
  );
}
export default function Observe(props: Props) {
  const { page, journal } = props;
  const [editing, setEditing] = useState(false);
  const monitor = page === 'Monitoring',
    inbox = page === 'Notifications';
  return (
    <section className="ob">
      <div className="sd-page-heading">
        <div>
          <h2>{page} preview</h2>
        </div>
        {(monitor || inbox) && (
          <button className="sd-border" onClick={() => setEditing(true)}>
            <SlidersHorizontal />
            {monitor ? 'Usage alert' : 'Notification preferences'}
          </button>
        )}
        {monitor && props.projects.length > 0 && props.clearSamples && (
          <button className="sd-border" onClick={props.clearSamples}>
            Clear sample services
          </button>
        )}
      </div>
      <div className="sd-source-line">
        <span className="sd-tag">
          {monitor ? 'Simulated metrics' : 'Browser activity'}
        </span>
        <p>
          {monitor
            ? 'Sample readings refresh every 15 seconds.'
            : inbox
              ? 'Notifications stay in this browser. No emails or push notifications are sent.'
              : 'The latest 300 local events, shown in your time zone.'}
        </p>
      </div>
      {journal.warning() && (
        <p role="alert">
          Browser storage unavailable. Activity changes may only last in this
          tab.
        </p>
      )}
      {monitor ? <Monitoring {...props} /> : <Feed {...props} />}
      {editing && (
        <Preferences
          journal={journal}
          close={() => setEditing(false)}
          monitor={monitor}
        />
      )}
    </section>
  );
}
