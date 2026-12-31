import { AccountCard, Growth, Capacity, type Week } from './WorkspaceInsights';
import { AccountPassword } from './AccountPassword';
import { Link } from '@inertiajs/react';
import {
  Activity,
  ArrowRight,
  Calculator,
  CircleAlert,
  Globe,
  LifeBuoy,
  ListOrdered,
  Monitor,
  RefreshCw,
  Server,
  ShieldCheck,
  UsersRound,
  Boxes,
} from 'lucide-react';
import { useState } from 'react';
import { useHealth } from '@/lib/useHealth';
import { flexCost, PRO_SIZES, FLEX_HOURS_CAP } from '@/lib/computePricing';
import { RunnerPanel } from './Runtime';
import type { SectionData } from './DashboardSection';

export function HealthCheck() {
  const { result, checkedAt, refresh } = useHealth();
  return (
    <section className="sd-panel sd-health">
      <div className="sd-panel-head">
        <h2>
          <Activity aria-hidden="true" />
          Application health
        </h2>
        <button onClick={refresh} disabled={result === 'Checking…'}>
          <RefreshCw aria-hidden="true" />
          Check again
        </button>
      </div>
      <div className="sd-fact">
        <div>
          Stealth application
          <p>
            <code>GET /up</code>
            {checkedAt && (
              <>
                {' '}
                · Checked at{' '}
                <time dateTime={checkedAt.toISOString()}>
                  {checkedAt.toLocaleTimeString('en-GB')}
                </time>
              </>
            )}
          </p>
        </div>
        <span
          role="status"
          className="sd-state"
          data-live={result === 'Available'}
        >
          {result}
        </span>
      </div>
    </section>
  );
}

export function SupportLink({ admin }: { admin: boolean }) {
  return (
    <Link
      className="sd-support-link"
      href={admin ? '/admin/support' : '/dashboard/support'}
    >
      <LifeBuoy aria-hidden="true" />
      {admin ? 'Open support inbox' : 'Contact support'}
      <ArrowRight aria-hidden="true" />
    </Link>
  );
}

export function CostEstimate({ admin }: { admin: boolean }) {
  const [flex, setFlex] = useState(true);
  const [hours, setHours] = useState(120);
  const [size, setSize] = useState(0);
  const cost = flex ? flexCost(hours) : PRO_SIZES[size].price;
  return (
    <>
      <section className="sd-panel">
        <div className="sd-panel-head">
          <h2>
            <Calculator aria-hidden="true" />
            Compute estimate
          </h2>
          <span className="sd-tag">Estimate only</span>
        </div>
        <div className="sd-calc">
          <div>
            <div className="sd-segment">
              {['Flex', 'Pro'].map((mode) => (
                <button
                  key={mode}
                  aria-pressed={flex === (mode === 'Flex')}
                  onClick={() => setFlex(mode === 'Flex')}
                >
                  {mode}
                </button>
              ))}
            </div>
            {flex ? (
              <label>
                Awake hours per month <b>{hours} h</b>
                <input
                  type="range"
                  min="0"
                  max="744"
                  step="1"
                  value={hours}
                  onChange={(e) => setHours(e.target.valueAsNumber)}
                />
                <span>
                  Scales to zero. Pricing caps at {FLEX_HOURS_CAP} hours.
                </span>
              </label>
            ) : (
              <label>
                Always-on compute
                <select
                  value={size}
                  onChange={(e) => setSize(Number(e.target.value))}
                >
                  {PRO_SIZES.map((s, i) => (
                    <option value={i} key={s.ram}>
                      {s.ram} · {s.vcpu} vCPU
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="sd-estimate">
            Starting from
            <output>
              {'$'}
              {cost.toFixed(2)} <span>USD / month</span>
            </output>
            <p>
              One {flex ? 'Flex' : 'Pro'} instance, excluding other resources.
            </p>
          </div>
        </div>
      </section>
      <section className="sd-panel">
        <div className="sd-fact">
          <div>
            <h2>{admin ? 'Financial reporting' : 'Payments and invoices'}</h2>
            <p>
              {admin
                ? 'Revenue and payment records are unavailable until a billing provider is connected.'
                : 'Payments are not connected. For invoice or subscription questions, open a private ticket.'}
            </p>
          </div>
          <SupportLink admin={admin} />
        </div>
      </section>
    </>
  );
}

type Metrics = SectionData['adminMetrics'];
export function Inventory({ metrics }: { metrics: Metrics }) {
  return (
    <section className="sd-admin-metrics" aria-label="Current platform totals">
      {(
        [
          ['Customers', metrics?.customers, '/admin/customers', UsersRound],
          ['Projects', metrics?.projects, '/admin/services', Boxes],
          [
            'Published sites',
            metrics?.publishedSites,
            '/admin/services',
            Globe,
          ],
          [
            'Backend projects',
            metrics?.backendApplications,
            '/admin/services',
            Server,
          ],
        ] as const
      ).map(([label, value, href, Icon]) => (
        <Link key={label} href={href}>
          <span>
            <Icon aria-hidden="true" />
            {label}
          </span>
          <strong>{value ?? '—'}</strong>
          <ArrowRight aria-hidden="true" />
        </Link>
      ))}
    </section>
  );
}

export function AdminOperations({
  auth,
  platformWeek,
  openTickets,
  section,
  adminMetrics,
  runnerSummary,
  backends,
  supportActions,
  openPreferences,
}: Pick<
  SectionData,
  'section' | 'adminMetrics' | 'supportActions' | 'backends' | 'runnerSummary'
> & {
  openPreferences: () => void;
  auth: { name: string; email: string };
  platformWeek?: Week;
  openTickets?: number;
}) {
  switch (section.key) {
    case 'overview':
      return (
        <>
          <div className="sd-overview-grid">
            <HealthCheck />
            <section className="sd-panel sd-feeds">
              <Link href="/admin/incidents">
                <CircleAlert aria-hidden="true" />
                Backend incidents
                <span>
                  {runnerSummary ? runnerSummary.issues : 'Unavailable'}
                </span>
                <ArrowRight aria-hidden="true" />
              </Link>
              <Link href="/admin/support">
                <LifeBuoy />
                Open tickets<span>{openTickets ?? '—'}</span>
                <ArrowRight />
              </Link>
              <Link href="/admin/build-queue">
                <ListOrdered aria-hidden="true" />
                Build queue
                <span>
                  {runnerSummary
                    ? runnerSummary.operation || 'Idle'
                    : 'Unavailable'}
                </span>
                <ArrowRight aria-hidden="true" />
              </Link>
            </section>
          </div>
          <h2 className="sd-subheading">Platform inventory</h2>
          <Inventory metrics={adminMetrics} />
          <div className="wi-analytics">
            <Growth week={platformWeek ?? []} />
            <section className="sd-panel wi-capacity">
              <div className="sd-panel-head">
                <h2>
                  <Server />
                  Backend slots
                </h2>
                <Link href="/admin/infrastructure">
                  Inspect <ArrowRight />
                </Link>
              </div>
              {runnerSummary ? (
                <div>
                  <strong>{runnerSummary.capacity - runnerSummary.used}</strong>{' '}
                  slots free
                  <Capacity
                    used={runnerSummary.used}
                    capacity={runnerSummary.capacity}
                  />
                  <p>
                    {runnerSummary.used} of {runnerSummary.capacity} in use
                  </p>
                </div>
              ) : (
                <p className="sd-panel-empty">
                  Runner capacity unavailable. Check Infrastructure for a fresh
                  reading.
                </p>
              )}
            </section>
          </div>
          <nav className="sd-shortcuts" aria-label="Operations">
            <Link href="/status">
              <Activity aria-hidden="true" />
              Platform status
            </Link>
            <SupportLink admin />
          </nav>
        </>
      );
    case 'incidents':
      return (
        <>
          <RunnerPanel
            section={section}
            runnerSummary={runnerSummary}
            backends={backends}
          />
          <HealthCheck />
          <SupportLink admin />
        </>
      );
    case 'infrastructure':
    case 'build-queue':
      return (
        <>
          <RunnerPanel section={section} runnerSummary={runnerSummary} />
          {section.key === 'infrastructure' && adminMetrics && (
            <section className="sd-panel sd-runtime">
              <div className="sd-panel-head">
                <h2>Private storage</h2>
              </div>
              <div className="sd-fact">
                <div className="tabular-nums">
                  {adminMetrics.storageBytes < 1024
                    ? adminMetrics.storageBytes + ' B'
                    : adminMetrics.storageBytes < 1048576
                      ? (adminMetrics.storageBytes / 1024).toFixed(1) + ' KiB'
                      : (adminMetrics.storageBytes / 1048576).toFixed(1) +
                        ' MiB'}{' '}
                  of {adminMetrics.storageLimit / 1073741824} GiB allocated
                  <p>
                    Workspace usage includes copies. This limit applies to
                    private files across all accounts.
                  </p>
                </div>
                <meter
                  className="accent-current"
                  aria-label="Private storage allocated"
                  value={adminMetrics.storageBytes}
                  max={adminMetrics.storageLimit}
                />
              </div>
            </section>
          )}
          {section.key === 'infrastructure' && adminMetrics && (
            <section className="sd-panel sd-runtime">
              <div className="sd-panel-head">
                <h2>Shared MySQL</h2>
              </div>
              <div className="sd-fact">
                {adminMetrics.mysql ? (
                  <>
                    <div className="tabular-nums">
                      MySQL {adminMetrics.mysql.version} ·{' '}
                      {adminMetrics.mysql.databases} of{' '}
                      {adminMetrics.mysql.capacity} databases
                      <p>
                        {(adminMetrics.mysql.bytes / 1048576).toFixed(2)} MiB of
                        logical data including snapshots. Private socket access
                        only.
                      </p>
                    </div>
                    <meter
                      aria-label="MySQL database allocation"
                      value={adminMetrics.mysql.databases}
                      max={adminMetrics.mysql.capacity}
                    />
                  </>
                ) : (
                  <p>MySQL status unavailable.</p>
                )}
              </div>
            </section>
          )}
          <h2 className="sd-subheading">Platform inventory</h2>
          <Inventory metrics={adminMetrics} />
        </>
      );
    case 'system-settings':
      return (
        <>
          <AccountCard {...auth} admin />
          <section className="sd-panel">
            <div className="sd-panel-head">
              <h2>
                <ShieldCheck aria-hidden="true" />
                Platform access
              </h2>
            </div>
            <div className="sd-fact">
              <div>
                Administration
                <p>
                  Only administrators can access this console. Platform
                  configuration is read-only here.
                </p>
              </div>
              <span className="sd-tag">Administrator</span>
            </div>
            <div className="sd-fact">
              <div>
                Console appearance<p>Choose a theme for this browser.</p>
              </div>
              <button className="sd-border" onClick={openPreferences}>
                <Monitor aria-hidden="true" />
                Appearance
              </button>
            </div>
          </section>
          <AccountPassword />
          <HealthCheck />
        </>
      );
    case 'admin-activity':
      return (
        <section className="sd-panel">
          <div className="sd-panel-head">
            <h2>Recent support actions</h2>
            <SupportLink admin />
          </div>
          {supportActions?.length ? (
            supportActions.map((item, index) => (
              <div className="sd-fact" key={index}>
                <div>
                  <code>SUP-{String(item.ticketId).padStart(3, '0')}</code> ·{' '}
                  {item.action === 'Reply'
                    ? 'Replied'
                    : item.action === 'Resolve'
                      ? 'Resolved'
                      : 'Reopened'}
                </div>
                <time dateTime={item.createdAt}>
                  {new Date(item.createdAt)
                    .toISOString()
                    .slice(0, 16)
                    .replace('T', ' ')}{' '}
                  UTC
                </time>
              </div>
            ))
          ) : (
            <p className="sd-panel-empty">
              No administrator replies or ticket status changes yet.
            </p>
          )}
          <p className="sd-panel-footer">
            Up to 20 actions from the support inbox. A platform-wide audit log
            is unavailable.
          </p>
        </section>
      );
  }
}
