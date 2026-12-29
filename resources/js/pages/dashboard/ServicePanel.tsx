import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ChevronRight, Maximize2, Minimize2, RotateCw, X } from 'lucide-react';
import {
  recordAction,
  deployService,
  releasesFor,
  releaseState,
  type Service,
  type Project,
  type Release,
} from './preview';
import { Variables } from './Variables';
import { ServiceLogs, type Stream } from './ServiceLogs';
import { useDialogFocus } from './Modal';
import {
  isTechnology,
  ServiceIcon,
  technologyName,
  TechnologyPicker,
} from './ServiceTechnology';
import './service.css';

const Metrics = lazy(() => import('./Metrics'));
const Networking = lazy(() => import('./network/Networking'));
const tabs = [
  'Overview',
  'Deployments',
  'Logs',
  'Variables',
  'Metrics',
  'Networking',
  'Settings',
] as const;
type Tab = (typeof tabs)[number];
type Props = {
  projects: Project[];
  project: Project;
  update: (next: Project) => void;
  service: Service;
  close: () => void;
  children: ReactNode;
  save: (s: Service, message?: string) => void;
  variables: Map<string, Map<string, string>>;
  database?: string;
};
export function ServicePanel({
  projects,
  project,
  update,
  service,
  children,
  save,
  variables,
  close,
  database,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [wide, setWide] = useState(false);
  const [tab, setTab] = useState<Tab>('Overview');
  const [now, setNow] = useState(Date.now);
  const [version, setVersion] = useState<number>();
  const [stream, setStream] = useState<Stream>('Runtime');
  const [rollback, setRollback] = useState<number>();
  const [feedback, setFeedback] = useState('');
  const releases = releasesFor(service);
  const latest = releases[0];
  const state = releaseState(latest, now);
  const busy = state === 'Building' || state === 'Deploying';
  const active = releases.find((r) => releaseState(r, now) === 'Ready');
  const limits = service.limits ?? {
    cpu: 1,
    memory: 512,
    policy: 'On failure',
  };
  const technology = technologyName(service.technology);
  useDialogFocus(ref);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => setNow(Date.now()), 300);
    return () => clearInterval(timer);
  }, [busy]);
  function navigate(next: Tab) {
    setFeedback('');
    setRollback(undefined);
    setTab(next);
    ref.current?.scrollTo(0, 0);
  }
  function logs(release: Release, source: Stream) {
    setStream(source);
    setVersion(release.version);
    navigate('Logs');
  }
  function deploy(action: string, failed = false) {
    const time = Date.now();
    const next = deployService(service, action, failed, time);
    save(next, service.id + ' · ' + action);
    setNow(time);
    setVersion(next.releases![0].version);
    setStream('Build');
    setRollback(undefined);
    setFeedback('');
  }
  function action(type: 'Start' | 'Stop' | 'Restart') {
    const time = Date.now();
    save(recordAction(service, type, time));
    setNow(time);
    setFeedback(
      type === 'Restart'
        ? 'Service restarted.'
        : type === 'Start'
          ? 'Service started.'
          : 'Service stopped.',
    );
  }
  return (
    <dialog
      ref={ref}
      className="sc-drawer sv"
      data-wide={wide}
      aria-label={service.id}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sv-shell">
        <div className="sv-heading">
          <div className="sd-line">
            <div className="sv-service-title">
              <span className="sd-service-mark">
                <ServiceIcon
                  kind={service.kind}
                  technology={service.technology}
                />
              </span>
              <div>
                <h2>{service.id}</h2>
                <p>
                  {service.kind} · {technology && technology + ' · '}
                  Browser preview
                </p>
              </div>
            </div>
            <div className="sv-actions">
              <button
                className="sv-size"
                aria-label={wide ? 'Restore panel' : 'Expand panel'}
                onClick={() => setWide(!wide)}
              >
                {wide ? <Minimize2 /> : <Maximize2 />}
              </button>
              <button
                aria-label="Close service panel"
                data-initial-focus
                onClick={close}
              >
                <X />
              </button>
            </div>
          </div>
        </div>
        <div className="sv-tabs" aria-label="Service views">
          {tabs.map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                if (t === 'Logs') {
                  setVersion(latest.version);
                  setStream(busy ? 'Build' : 'Runtime');
                }
                navigate(t);
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="sv-content">
          <div className="sd-line sv-status">
            <span className="sd-state" data-live={!service.stopped}>
              {service.stopped ? 'Stopped' : 'Online'}
              {active ? ' · v' + active.version : ''}
            </span>
            <span role="status" data-phase={state}>
              v{latest.version} · {state}
            </span>
          </div>
          {tab === 'Overview' && (
            <>
              <div className="sv-actions">
                <button
                  className="sd-border"
                  disabled={busy}
                  onClick={() => action(service.stopped ? 'Start' : 'Stop')}
                >
                  {service.stopped ? 'Start' : 'Stop'}
                </button>
                <button
                  className="sd-border"
                  disabled={busy || service.stopped}
                  onClick={() => action('Restart')}
                >
                  <RotateCw />
                  Restart
                </button>
                <button
                  className="sd-primary"
                  disabled={busy}
                  onClick={() => deploy('Manual redeploy')}
                >
                  Redeploy preview
                </button>
              </div>
              {feedback && <p role="status">{feedback}</p>}
              <h3>Latest deployment</h3>
              <button
                className="sv-release"
                onClick={() => logs(latest, busy ? 'Build' : 'Deploy')}
              >
                <strong>{latest.action}</strong>
                <span>View logs</span>
                <ChevronRight />
              </button>
              {state === 'Failed' && (
                <p role="alert">
                  The health check failed. The previous release is unchanged.
                </p>
              )}
              {children}
            </>
          )}
          {tab === 'Deployments' && (
            <>
              <div className="sv-actions">
                <button
                  className="sd-primary"
                  disabled={busy}
                  onClick={() => deploy('Manual redeploy')}
                >
                  Redeploy preview
                </button>
                <button
                  className="sd-border"
                  disabled={busy}
                  onClick={() => deploy('Failed health check', true)}
                >
                  Simulate failure
                </button>
              </div>
              {rollback !== undefined && (
                <div className="sv-confirm">
                  <p>
                    Deploy a copy of v{rollback}? Database contents and
                    variables stay unchanged.
                  </p>
                  <div className="sv-actions">
                    <button
                      className="sd-primary"
                      onClick={() => deploy('Rollback to v' + rollback)}
                    >
                      Confirm rollback
                    </button>
                    <button onClick={() => setRollback(undefined)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              <div>
                {releases.map((r) => (
                  <div key={r.version} className="sv-release-row">
                    <button
                      className="sv-release"
                      onClick={() => logs(r, 'Deploy')}
                    >
                      <strong>
                        v{r.version} · {r.action}
                      </strong>
                      <span data-phase={releaseState(r, now)}>
                        {r === active ? 'Active' : releaseState(r, now)}
                      </span>
                      <ChevronRight />
                    </button>
                    <div className="sd-line">
                      <p>
                        {r.at
                          ? new Date(r.at).toLocaleString('en-GB')
                          : 'Preview baseline'}
                      </p>
                      {r !== active && releaseState(r, now) === 'Ready' && (
                        <button
                          disabled={busy}
                          onClick={() => setRollback(r.version)}
                        >
                          Roll back
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {tab === 'Logs' && (
            <ServiceLogs
              service={service}
              initial={stream}
              version={version ?? latest.version}
              select={setVersion}
            />
          )}
          {tab === 'Variables' && (
            <Variables
              project={project.name}
              service={service.id}
              store={variables}
              database={database}
            />
          )}
          {tab === 'Metrics' && (
            <Suspense fallback={<p role="status">Loading charts…</p>}>
              <Metrics service={service} />
            </Suspense>
          )}
          {tab === 'Networking' && (
            <Suspense fallback={<p role="status">Loading network…</p>}>
              <Networking
                service={service}
                project={project}
                projects={projects}
                update={update}
              />
            </Suspense>
          )}
          {tab === 'Settings' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const policy = data.get('policy');
                const selected = data.get('technology');
                if (typeof policy !== 'string') return;
                const technology =
                  service.kind !== 'MySQL' && isTechnology(selected)
                    ? selected
                    : undefined;
                save({
                  ...service,
                  technology,
                  limits: {
                    cpu: Number(data.get('cpu')),
                    memory: Number(data.get('memory')),
                    policy,
                  },
                });
                setFeedback(
                  technology === service.technology
                    ? 'Preview limits saved.'
                    : 'Preview settings saved.',
                );
              }}
            >
              {service.kind !== 'MySQL' && (
                <TechnologyPicker value={service.technology} />
              )}
              <h3>Resource limits</h3>
              <label>
                CPU (vCPU)
                <select name="cpu" defaultValue={limits.cpu}>
                  {[0.25, 0.5, 1, 2].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Memory (MB)
                <select name="memory" defaultValue={limits.memory}>
                  {[128, 256, 512, 1024, 2048].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Restart policy
                <select name="policy" defaultValue={limits.policy}>
                  <option>On failure</option>
                  <option>Always</option>
                  <option>Never</option>
                </select>
              </label>
              <p>
                Limits shape the simulated metrics. Restart policy is a preview
                preference only.
              </p>
              <button className="sd-primary" type="submit">
                Save settings
              </button>
              {feedback && <p role="status">{feedback}</p>}
            </form>
          )}
        </div>
      </div>
    </dialog>
  );
}
