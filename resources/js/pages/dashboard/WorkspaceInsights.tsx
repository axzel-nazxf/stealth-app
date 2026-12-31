import { Form, Link } from '@inertiajs/react';
import {
  ArrowUpRight,
  Boxes,
  ChartNoAxesColumn,
  CircleCheck,
  Clock3,
  Globe,
  HardDrive,
  Layers3,
  Pencil,
  Server,
} from 'lucide-react';
import { useState } from 'react';
import { Modal } from './Modal';

export type Usage = {
  projects: number;
  services: number;
  sites: number;
  backends: number;
  bytes: number;
};
export type Week = { date: string; signups: number; projects: number }[];

export function ResourceStrip({ usage }: { usage?: Usage }) {
  if (!usage) return null;
  const size =
    usage.bytes >= 1048576
      ? (usage.bytes / 1048576).toFixed(1) + ' MiB'
      : usage.bytes >= 1024
        ? (usage.bytes / 1024).toFixed(1) + ' KiB'
        : usage.bytes + ' B';
  return (
    <section className="wi-strip" aria-label="Workspace totals">
      {(
        [
          [Boxes, 'Projects', usage.projects, '/dashboard'],
          [Layers3, 'Services', usage.services, '/dashboard?sort=updated'],
          [Globe, 'Published sites', usage.sites, '/dashboard/deployments'],
          [HardDrive, 'Private storage', size, '/dashboard/storage'],
        ] as const
      ).map(([Icon, label, value, href]) => (
        <Link key={label} href={href}>
          <span className="wi-symbol">
            <Icon />
          </span>
          <span>
            {label}
            <strong>{value}</strong>
          </span>
          <ArrowUpRight className="wi-arrow" />
        </Link>
      ))}
    </section>
  );
}

export function Growth({ week }: { week: Week }) {
  const [metric, setMetric] = useState<'signups' | 'projects'>('signups');
  const highest = Math.max(1, ...week.map((day) => day[metric]));
  const total = week.reduce((sum, d) => sum + d[metric], 0);
  const format = (iso: string) =>
    new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(iso));
  return (
    <section className="sd-panel wi-growth">
      <div className="sd-panel-head">
        <h2>
          <ChartNoAxesColumn />
          Last 7 days
        </h2>
        <div className="sd-segment">
          {(['signups', 'projects'] as const).map((m) => (
            <button
              key={m}
              aria-pressed={metric === m}
              onClick={() => setMetric(m)}
            >
              {m === 'signups' ? 'Customers' : 'Projects'}
            </button>
          ))}
        </div>
      </div>
      <div className="wi-chart-summary">
        <strong>{total}</strong>{' '}
        {metric === 'signups'
          ? total === 1
            ? 'new customer account'
            : 'new customer accounts'
          : total === 1
            ? 'current project created'
            : 'current projects created'}{' '}
        · UTC
      </div>
      <div className="wi-chart">
        {week.map((d) => (
          <div key={d.date}>
            <div
              style={{ height: Math.round((100 * d[metric]) / highest) + '%' }}
            >
              <span>{d[metric]}</span>
            </div>
            <time dateTime={d.date}>{format(d.date)}</time>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Capacity({
  used,
  capacity,
}: {
  used: number;
  capacity: number;
}) {
  return (
    <div
      className="wi-slots"
      aria-label={used + ' of ' + capacity + ' backend slots in use'}
    >
      {Array.from({ length: Math.min(capacity, 48) }, (_, i) => (
        <span key={i} data-in-use={i < used} />
      ))}
    </div>
  );
}

export function AccountCard({
  name,
  email,
  admin,
}: {
  name: string;
  email: string;
  admin: boolean;
}) {
  const [show, setShow] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <section className="sd-panel wi-account">
      <div className="sd-panel-head">
        <h2>Account details</h2>
        <button className="sd-border" onClick={() => setShow(true)}>
          <Pencil />
          Edit name
        </button>
      </div>
      <div className="wi-identity">
        <div aria-hidden="true">
          {name
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => Array.from(w)[0])
            .join('')
            .toUpperCase()}
        </div>
        <div>
          <h3>{name}</h3>
          <p>{email}</p>
        </div>
        <span className="sd-tag">
          {admin ? 'Administrator' : 'Personal workspace'}
        </span>
      </div>
      {saved && (
        <p role="status" className="wi-saved">
          <CircleCheck />
          Display name updated.
        </p>
      )}
      {show && (
        <Modal title="Edit name" close={() => setShow(false)}>
          <Form
            action="/account/profile"
            method="patch"
            onSuccess={() => {
              setSaved(true);
              setShow(false);
            }}
            disableWhileProcessing
          >
            {({ processing, errors }) => (
              <>
                <label>
                  Display name
                  <input
                    name="name"
                    data-initial-focus
                    defaultValue={name}
                    required
                    maxLength={100}
                    autoComplete="name"
                  />
                </label>
                {errors.name && <p role="alert">{errors.name}</p>}
                <button className="sd-primary" disabled={processing}>
                  {processing ? 'Saving…' : 'Save name'}
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
    </section>
  );
}

export function RecentChanges({
  events,
}: {
  events: {
    resourceId: number;
    projectId: number;
    action: string;
    name: string;
    occurredAt: string;
  }[];
}) {
  return (
    <section className="sd-panel wi-recent">
      <div className="sd-panel-head">
        <h2>
          <Clock3 />
          Latest activity
        </h2>
        <Link href="/dashboard/activity-logs">
          View all <ArrowUpRight />
        </Link>
      </div>
      {events.length ? (
        events.slice(0, 4).map((event) => {
          const Icon =
            event.action === 'Service added'
              ? Server
              : event.action === 'Site published'
                ? Globe
                : Boxes;
          return (
            <Link
              className="wi-change"
              key={event.action + event.resourceId}
              href={'/dashboard/projects/' + event.projectId}
            >
              <span className="wi-symbol">
                <Icon />
              </span>
              <span>
                {event.name}
                <small>{event.action}</small>
              </span>
              <time dateTime={event.occurredAt}>
                {new Date(event.occurredAt)
                  .toISOString()
                  .slice(5, 16)
                  .replace('T', ' ')}{' '}
                UTC
              </time>
            </Link>
          );
        })
      ) : (
        <p className="sd-panel-empty">
          Project changes and published sites will appear here.
        </p>
      )}
    </section>
  );
}
