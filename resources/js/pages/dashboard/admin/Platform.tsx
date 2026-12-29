import { useState } from 'react';
import { motion } from 'motion/react';
import { Management } from './Management';
import {
  Activity,
  ChevronRight,
  CircleCheck,
  Layers,
  Server,
} from 'lucide-react';
import { StatusIcon } from '@/components/beui/status-icon';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { examples } from '../preview';
import { Modal } from '../Modal';
import './platform.css';

const projects = examples.map((p) => p.name);
const services = examples.flatMap((p) =>
  p.services.map((name) => ({
    name,
    project: p.name,
    id: p.name + ' / ' + name,
    paused: p.paused,
  })),
);
type Issue = {
  id: string;
  service: string;
  stage: 'Open' | 'Investigating' | 'Resolved';
  cause: string;
};
const initial: Issue[] = services
  .filter((s) => s.paused)
  .map((s, i) => ({
    id: 'INC-' + (101 + i),
    service: s.id,
    stage: 'Open',
    cause: 'Health check failed',
  }));
type Entry = { at: number; action: string };
const descriptions: Record<string, string> = {
  Overview: 'Review interruptions and build progress for the local platform.',
  Incidents: 'Review service interruptions and their recorded outcomes.',
  Services: 'Find a service and inspect its current state.',
  'Build queue': 'Watch processing order and resolve queued work.',
  Customers: 'Review sample customer access, workspaces and activity.',
  Infrastructure: 'Inspect local service capacity and project allocation.',
  Finance: 'Review sample invoices and account billing state.',
  'System settings': 'Manage the behavior of the local admin preview.',
  'Admin activity': 'Inspect changes made in this admin session.',
};

export default function Platform({
  page,
  navigate,
}: {
  page: string;
  navigate: (page: string) => void;
}) {
  const [issues, setIssues] = useState(initial);
  const [queue, setQueue] = useState(projects);
  const [paused, pause] = useState(false);
  const [history, log] = useState<Entry[]>([]);
  const [target, inspect] = useState('');
  const [query, search] = useState('');
  const [status, filter] = useState('All');
  const [incidentFilter, filterIncidents] = useState('All');
  const [reason, choose] = useState('Maintenance');
  const [completed, finish] = useState<{ name: string; outcome: string }[]>([]);
  const active = issues.filter((i) => i.stage !== 'Resolved');
  const issue = active.find((i) => i.service === target);
  const incidentActivity = issue
    ? history.filter((entry) => entry.action.endsWith(' · ' + issue.id))
    : [];
  const overview = page === 'Overview';
  const incidentRows = overview
    ? active
    : [...active, ...issues.filter((i) => i.stage === 'Resolved')].filter(
        (i) =>
          incidentFilter === 'All' ||
          (i.stage === 'Resolved') === (incidentFilter === 'Resolved'),
      );
  const listed = services.filter((s) => {
    const down = active.some((i) => i.service === s.id);
    return (
      s.id.toLowerCase().includes(query.trim().toLowerCase()) &&
      (status === 'All' || (status === 'Interrupted') === down)
    );
  });
  function record(action: string) {
    log((prev) => [{ at: Date.now(), action }, ...prev].slice(0, 100));
  }
  function update(i: Issue, stage: Issue['stage']) {
    setIssues(issues.map((other) => (other === i ? { ...i, stage } : other)));
    record(
      (stage === 'Resolved' ? 'Restored ' : 'Investigating ') +
        i.service +
        ' · ' +
        i.id,
    );
    inspect('');
  }
  function stop() {
    const id = 'INC-' + (101 + issues.length);
    setIssues([
      { id, service: target, stage: 'Open', cause: reason },
      ...issues,
    ]);
    record('Stopped ' + target + ' · ' + reason + ' · ' + id);
    inspect('');
  }
  function build(name: string, outcome: string) {
    setQueue(queue.filter((p) => p !== name));
    finish([{ name, outcome }, ...completed.filter((p) => p.name !== name)]);
    record(outcome + ' build for ' + name);
  }
  const recent = overview ? history.slice(0, 4) : history;
  return (
    <main
      className="sd-platform"
      data-overview={overview}
      hidden={page === 'Support'}
    >
      <div className="sd-page-heading">
        <div>
          {overview && <span className="sd-kicker">Platform operations</span>}
          <h1>{page}</h1>
          <p>{descriptions[page]}</p>
        </div>
        <span className="sd-tag" title="Sample changes reset on reload">
          Sample data
        </span>
      </div>
      {overview && (
        <dl className="sd-summary pa-metrics">
          <div>
            <dt>
              <Layers aria-hidden="true" /> Running services
            </dt>
            <dd>
              {services.length - active.length} / {services.length}
            </dd>
          </div>
          <div data-attention={active.length > 0}>
            <dt>
              <StatusIcon
                decorative
                size={14}
                className="sd-status-icon"
                status={
                  active.some((item) => item.stage === 'Open')
                    ? 'error'
                    : active.length
                      ? 'warning'
                      : 'success'
                }
              />
              Active incidents
            </dt>
            <dd>{active.length}</dd>
          </div>
          <div>
            <dt>
              <Server aria-hidden="true" /> Pending builds
            </dt>
            <dd>{queue.length}</dd>
          </div>
        </dl>
      )}
      <div
        className={overview ? 'sd-overview-grid pa-overview-grid' : undefined}
      >
        {(overview || page === 'Incidents') && (
          <section className="sd-panel pa-incidents">
            <div className="sd-panel-head">
              <h2>{overview ? 'Needs attention' : 'Incident history'}</h2>
              <button
                onClick={() => navigate(overview ? 'Incidents' : 'Services')}
              >
                {overview ? 'All incidents' : 'View services'}
                <ChevronRight />
              </button>
            </div>
            {!overview && (
              <div className="pa-filter">
                <label>
                  Incident status
                  <select
                    value={incidentFilter}
                    onChange={(e) => filterIncidents(e.target.value)}
                  >
                    <option>All</option>
                    <option>Active</option>
                    <option>Resolved</option>
                  </select>
                </label>
              </div>
            )}
            {incidentRows.map((i) => (
              <div
                className={overview ? 'pa-row pa-incident-feature' : 'pa-row'}
                key={i.id}
              >
                <code>{i.id}</code>
                <div>
                  <b>{i.service}</b>
                  <p>{i.cause}</p>
                </div>
                <span data-phase={i.stage}>{i.stage}</span>
                {i.stage !== 'Resolved' && (
                  <Button
                    variant={overview ? 'default' : 'outline'}
                    className={overview ? 'sd-primary' : 'sd-border'}
                    onClick={() => inspect(i.service)}
                  >
                    {overview ? 'Review incident' : 'Review'}
                  </Button>
                )}
              </div>
            ))}
            {!incidentRows.length &&
              (overview ? (
                <div className="pa-healthy">
                  <CircleCheck aria-hidden="true" />
                  <div>
                    <b>All sample services are running</b>
                    <p>No active incidents in this session.</p>
                  </div>
                </div>
              ) : (
                <p className="pa-empty">No matching incidents.</p>
              ))}
          </section>
        )}
        {page === 'Services' && (
          <section className="sd-panel pa-inventory">
            <div className="sd-panel-head">
              <h2>Service inventory</h2>
              <span className="sd-tag">{listed.length} services</span>
            </div>
            <div className="pa-tools">
              <label>
                Search services
                <input
                  type="search"
                  placeholder="Project or service"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <label>
                Service status
                <select value={status} onChange={(e) => filter(e.target.value)}>
                  <option>All</option>
                  <option>Running</option>
                  <option>Interrupted</option>
                </select>
              </label>
            </div>
            {listed.map((s) => {
              const down = active.find((i) => i.service === s.id);
              return (
                <button
                  key={s.id}
                  className="pa-service"
                  onClick={() => {
                    choose('Maintenance');
                    inspect(s.id);
                  }}
                >
                  <b>
                    {s.project} / {s.name}
                  </b>
                  <span data-phase={down ? 'Interrupted' : 'Running'}>
                    {down ? 'Interrupted' : 'Running'}
                  </span>
                  <ChevronRight />
                </button>
              );
            })}
            {!listed.length && (
              <p className="pa-empty">No matching services.</p>
            )}
          </section>
        )}
        {(overview || page === 'Build queue') && (
          <section className="sd-panel pa-queue">
            <div className="sd-panel-head">
              <h2>
                {overview
                  ? 'Build queue'
                  : paused
                    ? 'Queue paused'
                    : 'Build order'}
              </h2>
              {overview ? (
                <button onClick={() => navigate('Build queue')}>
                  Manage builds
                  <ChevronRight />
                </button>
              ) : (
                <button
                  className="sd-border"
                  onClick={() => {
                    pause(!paused);
                    record(
                      paused ? 'Resumed build queue' : 'Paused build queue',
                    );
                  }}
                >
                  {paused ? 'Resume queue' : 'Pause queue'}
                </button>
              )}
            </div>
            {!!queue.length && (
              <Table
                className="sd-data-table pa-build-table"
                aria-label="Build queue"
              >
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Order</TableHead>
                    <TableHead scope="col">Project</TableHead>
                    <TableHead scope="col">Status</TableHead>
                    {!overview && (
                      <TableHead scope="col">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {queue.map((name, i) => {
                    const running = !paused && i === 0;
                    const state = paused
                      ? 'Paused'
                      : running
                        ? 'Building'
                        : 'Queued';
                    return (
                      <motion.tr
                        className="pa-row"
                        data-slot="table-row"
                        key={name}
                        layout="position"
                        transition={{ duration: 0.18 }}
                        data-running={running}
                      >
                        <TableCell>
                          <code>{String(i + 1).padStart(2, '0')}</code>
                        </TableCell>
                        <TableCell>
                          <b>{name}</b>
                        </TableCell>
                        <TableCell>
                          <span data-phase={state}>{state}</span>
                        </TableCell>
                        {!overview && (
                          <TableCell>
                            <Button
                              variant="outline"
                              className="sd-border"
                              onClick={() =>
                                build(name, running ? 'Finished' : 'Cancelled')
                              }
                            >
                              {running ? 'Finish build' : 'Cancel'}
                            </Button>
                          </TableCell>
                        )}
                      </motion.tr>
                    );
                  })}
                </TableBody>
              </Table>
            )}
            {!queue.length && <p className="pa-empty">No builds waiting.</p>}
            {completed.length > 0 && !overview && (
              <>
                <h2 className="pa-history">Latest results</h2>
                {completed.map((result) => (
                  <div className="pa-result" key={result.name}>
                    <b>{result.name}</b>
                    <span>{result.outcome}</span>
                    <button
                      className="sd-border"
                      onClick={() => {
                        setQueue([...queue, result.name]);
                        finish(completed.filter((p) => p !== result));
                        record('Queued another build for ' + result.name);
                      }}
                    >
                      Rebuild
                    </button>
                  </div>
                ))}
              </>
            )}
          </section>
        )}
      </div>
      <Management
        page={page}
        record={record}
        down={active.map((i) => i.service)}
        paused={paused}
        toggleQueue={() => {
          pause(!paused);
          record(paused ? 'Resumed build queue' : 'Paused build queue');
        }}
        navigate={navigate}
      />
      {(overview || page === 'Admin activity') && (
        <section className="sd-panel pa-activity">
          <div className="sd-panel-head">
            <h2>{overview ? 'Recent activity' : 'This session'}</h2>
            {overview && (
              <button onClick={() => navigate('Admin activity')}>
                View activity
                <ChevronRight />
              </button>
            )}
          </div>
          {!recent.length && (
            <div className="pa-activity-empty">
              <Activity aria-hidden="true" />
              <p>No admin actions in this session.</p>
            </div>
          )}
          {recent.map((entry, i) => (
            <div className="pa-event" key={history.length - i}>
              <time>{new Date(entry.at).toLocaleTimeString('en-GB')}</time>
              {entry.action}
            </div>
          ))}
        </section>
      )}
      {target && (
        <Modal title={target} close={() => inspect('')} variant="drawer">
          {issue ? (
            <>
              <div className="sd-line">
                <code>{issue.id}</code>
                <span data-phase={issue.stage}>{issue.stage}</span>
              </div>
              <h2>{issue.cause}</h2>
              <p>Restore the sample service to resolve this incident.</p>
              <section className="sd-panel">
                <div className="sd-panel-head">
                  <h2>Incident activity</h2>
                </div>
                {incidentActivity.length ? (
                  incidentActivity.map((entry, index) => (
                    <div className="pa-event" key={index}>
                      <time dateTime={new Date(entry.at).toISOString()}>
                        {new Date(entry.at).toLocaleTimeString('en-GB')}
                      </time>
                      {entry.action}
                    </div>
                  ))
                ) : (
                  <p className="sd-panel-empty">
                    No changes recorded for this incident in this session.
                  </p>
                )}
              </section>
              {issue.stage === 'Open' && (
                <button
                  className="sd-border"
                  onClick={() => update(issue, 'Investigating')}
                >
                  Acknowledge incident
                </button>
              )}
              <button
                className="sd-primary"
                onClick={() => update(issue, 'Resolved')}
              >
                Restore service
              </button>
            </>
          ) : (
            <>
              <p>
                Stopping this sample service opens a new incident. Other
                services keep running.
              </p>
              <label>
                Reason
                <select value={reason} onChange={(e) => choose(e.target.value)}>
                  <option>Maintenance</option>
                  <option>Deployment issue</option>
                  <option>Resource limit</option>
                </select>
              </label>
              <button className="sd-border sd-danger" onClick={stop}>
                Stop sample service
              </button>
            </>
          )}
        </Modal>
      )}
    </main>
  );
}
