import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, RefreshCw } from 'lucide-react';
import type { Workspace } from '../preview';
import { Modal } from '../Modal';
import { useActivity } from '../observe/journal';
import {
  date,
  money,
  names,
  over,
  pay,
  price,
  quote,
  state,
  tiers,
  today,
  type Choice,
  type Cycle,
  type Invoice,
  type Subscription,
  type Usage,
} from './plans';
import { loadBilling, write, settle } from './store';
import { measure, size } from './usage';
import UsageView from './UsageView';
import './billing.css';

const tabs = ['Subscription', 'Usage', 'Invoices'] as const;
type Action =
  | 'Checkout'
  | 'Schedule change'
  | 'Cancel subscription'
  | 'Undo change'
  | 'Advance preview';
const period = (cycle: Cycle) => (cycle === 'Monthly' ? 'month' : 'year');
const summary = (value: Choice) => value.plan + ' · ' + value.cycle;
function milestones(sub: Subscription, now: number) {
  return [-7, -3, -1, 0, 3, 7, 30]
    .map((days) => sub.end + days)
    .filter((d) => d > now && (sub.scheduled?.plan !== 'Free' || d <= sub.end));
}
export default function Billing({
  scope,
  space,
}: {
  scope: string;
  space: Workspace;
}) {
  const record = useActivity();
  const [sub, setSub] = useState<Subscription>();
  const [usage, setUsage] = useState<Usage>();
  const [tab, setTab] = useState<(typeof tabs)[number]>('Subscription');
  const [action, setAction] = useState<Action>();
  const [choice, setChoice] = useState<Choice>({
    plan: 'Free',
    cycle: 'Monthly',
  });
  const [cycle, setCycle] = useState<Cycle>('Monthly');
  const [coupon, setCoupon] = useState('');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, reload] = useState(0);
  function activity(message: string) {
    record([{ category: 'Billing', message, notice: 'Billing' }]);
  }
  useEffect(() => {
    let active = true;
    Promise.all([loadBilling(scope), measure(scope, space)])
      .then(async ([current, stats]) => {
        if (!active) return;
        const { next, message } = settle(current);
        const saved = message ? await write(scope, next) : current;
        if (!active) return;
        if (message) activity(message);
        setSub(saved);
        setUsage(stats);
        setCycle(saved.cycle);
      })
      .catch(() => {
        if (active)
          setError(
            'Cannot open billing data. Allow browser storage and retry.',
          );
      });
    return () => {
      active = false;
    };
  }, [scope, retry, space]);
  function reset() {
    setError('');
    setStatus('');
    setCode('');
    setCoupon('');
    setAction(undefined);
  }
  function refresh() {
    reset();
    setSub(undefined);
    reload((n) => n + 1);
  }
  if (!sub || !usage)
    return (
      <main className="bl">
        <h1>Billing</h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="sd-border" onClick={refresh}>
              Retry
            </button>
          </>
        ) : (
          <p role="status">Loading workspace usage…</p>
        )}
      </main>
    );
  const current = sub;
  const now = today() + sub.offset;
  const free = sub.plan === 'Free';
  const expired = !free && now >= sub.end;
  const renewing = sub.scheduled ?? sub;
  const planned = !!sub.scheduled;
  const ending = sub.scheduled?.plan === 'Free';
  const dates = milestones(sub, now);
  const exceeded = over(sub.plan, usage);
  const blocked = over(renewing.plan, usage);
  const amount =
    action === 'Checkout' ? quote(sub, choice, now, code) : undefined;
  function open(view: Action, target: Choice = current) {
    reset();
    setChoice(target);
    setAction(view);
  }
  async function change(next: Subscription, message: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = settle(next);
      const saved = await write(scope, result.next);
      setSub(saved);
      setCycle(saved.cycle);
      reset();
      setStatus(result.message || message);
      if (action === 'Advance preview')
        record([{ category: 'Billing', message }]);
      else activity(message);
      if (result.message) activity(result.message);
    } catch {
      setError(
        'Could not save. Close this dialog and refresh billing before trying again.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function download(item: Invoice) {
    setBusy(true);
    setError('');
    try {
      const { downloadInvoice } = await import('./invoice');
      await downloadInvoice(item);
    } catch {
      setError('Could not create the PDF. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  function confirm(data: FormData) {
    if (busy) return;
    if (action === 'Checkout') {
      if (coupon.trim().toUpperCase() !== code)
        return setError('Apply or clear the coupon before continuing.');
      if (data.get('result') === 'fail') {
        setError(
          'Payment simulation failed. Your subscription and invoices are unchanged.',
        );
        activity('Payment simulation failed for ' + choice.plan);
        return;
      }
      void change(
        pay(current, choice, now, code, space.name),
        'Simulated payment · ' + summary(choice) + ' · ' + money(amount!.total),
      );
    } else if (action === 'Advance preview') {
      const next = Number(data.get('date'));
      if (!dates.includes(next)) return setError('Choose a future milestone.');
      void change(
        { ...current, offset: next - today() },
        'Preview date advanced to ' + date(next),
      );
    } else if (action === 'Undo change') {
      void change(
        { ...current, scheduled: undefined },
        'Scheduled change removed',
      );
    } else if (action === 'Cancel subscription') {
      void change(
        { ...current, scheduled: { plan: 'Free', cycle: 'Monthly' } },
        'Cancellation scheduled for ' + date(current.end),
      );
    } else if (action === 'Schedule change') {
      void change(
        { ...current, scheduled: choice },
        summary(choice) + ' scheduled for renewal',
      );
    }
  }
  return (
    <main className="bl">
      <div className="sd-page-heading">
        <div>
          <h1>Billing</h1>
          <p>Manage your plan, usage and invoices.</p>
        </div>
        <button className="sd-border" disabled={busy} onClick={refresh}>
          <RefreshCw />
          Refresh billing
        </button>
      </div>
      <div className="sd-source-line">
        <span className="sd-tag">Simulated billing</span>
        <p>
          Prices are shown in IDR. The preview does not charge a payment method.
        </p>
      </div>
      <div className="bl-tabs">
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              reset();
              setTab(t);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {!action && error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {tab === 'Subscription' && (
        <>
          <section className="bl-current">
            <div className="bl-line">
              <h2>{sub.plan} plan</h2>
              {!free && !ending && (
                <button
                  className="sd-danger"
                  onClick={() => open('Cancel subscription')}
                >
                  Cancel subscription
                </button>
              )}
            </div>
            <dl className="bl-facts">
              <div>
                <dt>Current price</dt>
                <dd>
                  {money(price(sub))} / {period(sub.cycle)}
                </dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{free ? 'No subscription' : state(sub, now)}</dd>
              </div>
              <div>
                <dt>
                  {ending
                    ? 'Access until'
                    : expired
                      ? 'Expired'
                      : 'Renewal date'}
                </dt>
                <dd>{free ? 'No renewal' : date(sub.end)}</dd>
              </div>
              <div>
                <dt>Next payment</dt>
                <dd>{money(price(renewing))}</dd>
              </div>
            </dl>
            {planned && (
              <div className="bl-line">
                <p>
                  {ending
                    ? 'Returns to Free on ' + date(sub.end)
                    : summary(renewing) + ' at next renewal'}
                </p>
                <button
                  className="sd-border"
                  onClick={() => open('Undo change')}
                >
                  {ending ? 'Resume subscription' : 'Undo change'}
                </button>
              </div>
            )}
            {expired && (
              <div className="bl-line">
                <p>
                  Renew to start a new paid period. Restrictions are simulated.
                  Your data stays intact.
                </p>
                <button
                  className="sd-primary"
                  disabled={!!blocked.length}
                  onClick={() => open('Checkout', renewing)}
                >
                  Renew now
                </button>
              </div>
            )}
            {expired && !!blocked.length && (
              <p role="alert">
                To renew, reduce {blocked.join(', ')} or choose a larger plan.
              </p>
            )}
            {!!exceeded.length && (
              <div className="bl-line">
                <p>
                  Above the {sub.plan} allowance · {exceeded.join(', ')}
                </p>
                <button onClick={() => setTab('Usage')}>
                  View usage
                  <ArrowRight />
                </button>
              </div>
            )}
          </section>
          <div className="bl-line">
            <h2>Compare plans</h2>
            <div className="bl-cycle">
              {(['Monthly', 'Annual'] as const).map((c) => (
                <button
                  key={c}
                  aria-pressed={c === cycle}
                  onClick={() => setCycle(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <p>
            {cycle === 'Annual'
              ? 'Annual plans cost 12 times the monthly price, billed once a year.'
              : 'Prices are per workspace, billed monthly.'}
          </p>
          <div className="bl-comparison">
            {names.map((plan) => {
              const tier = tiers[plan],
                limits = tier.limits;
              const target: Choice = {
                plan,
                cycle: plan === 'Free' ? 'Monthly' : cycle,
              };
              const same = plan === sub.plan && (free || cycle === sub.cycle);
              const schedule =
                !free &&
                !expired &&
                (tier.monthly < tiers[sub.plan].monthly || sub.cycle !== cycle);
              const conflicts = over(plan, usage);
              const scheduled =
                planned &&
                plan === renewing.plan &&
                (plan === 'Free' || cycle === renewing.cycle);
              return (
                <div className="bl-plan" key={plan}>
                  <div>
                    <h3>{plan}</h3>
                    <span>
                      {money(price(target))} / {period(target.cycle)}
                    </span>
                  </div>
                  <div>
                    {limits.Projects}{' '}
                    {limits.Projects === 1 ? 'project' : 'projects'} ·{' '}
                    {limits.Services}{' '}
                    {limits.Services === 1 ? 'service' : 'services'}
                    <small>
                      {tier.cpu} vCPU · {size(tier.memory)} RAM ·{' '}
                      {size(limits.Storage)} storage
                    </small>
                  </div>
                  {plan === 'Free' ? (
                    <span>
                      {free
                        ? 'Current plan'
                        : ending
                          ? 'Scheduled'
                          : 'After cancellation'}
                    </span>
                  ) : (
                    <button
                      className={same || scheduled ? '' : 'sd-border'}
                      disabled={
                        (same && !expired) || scheduled || !!conflicts.length
                      }
                      onClick={() =>
                        open(schedule ? 'Schedule change' : 'Checkout', target)
                      }
                    >
                      {same && !expired
                        ? 'Current plan'
                        : scheduled
                          ? 'Scheduled'
                          : conflicts.length
                            ? 'Over limit'
                            : (schedule
                                ? 'Schedule '
                                : expired && same
                                  ? 'Renew '
                                  : 'Choose ') + plan}
                    </button>
                  )}
                  {!!conflicts.length && plan !== 'Free' && (
                    <small>
                      {conflicts
                        .map((key) =>
                          key === 'Storage'
                            ? 'Reduce storage to ' + size(limits.Storage) + '.'
                            : key +
                              ' must drop from ' +
                              usage[key] +
                              ' to ' +
                              limits[key] +
                              '.',
                        )
                        .join(' ')}
                    </small>
                  )}
                </div>
              );
            })}
          </div>
          <details>
            <summary>All plan limits</summary>
            <div className="bl-table">
              <table>
                <thead>
                  <tr>
                    <th>Plan</th>
                    <th>Transfer</th>
                    <th>MySQL</th>
                    <th>Buckets</th>
                    <th>Domains</th>
                    <th>Members</th>
                    <th>Logs</th>
                  </tr>
                </thead>
                <tbody>
                  {names.map((n) => {
                    const t = tiers[n],
                      l = t.limits;
                    return (
                      <tr key={n}>
                        <th>{n}</th>
                        <td>{t.transfer} GB</td>
                        <td>{l.MySQL}</td>
                        <td>{l.Buckets}</td>
                        <td>{l.Domains}</td>
                        <td>{l.Members}</td>
                        <td>
                          {t.logs}
                          {t.logs === 1 ? ' day' : ' days'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
          {!free && (
            <div className="bl-line bl-date">
              <p>Preview date · {date(now)} UTC</p>
              {dates.length > 0 && (
                <button onClick={() => open('Advance preview')}>
                  Advance preview
                </button>
              )}
            </div>
          )}
        </>
      )}
      {tab === 'Usage' && <UsageView usage={usage} plan={sub.plan} />}
      {tab === 'Invoices' && (
        <>
          <h2>Invoice history</h2>
          <p>PDFs reflect simulated payments in this workspace.</p>
          {!sub.invoices.length ? (
            <div className="bl-empty">
              No invoices yet. Complete a preview payment to create one.
            </div>
          ) : (
            sub.invoices.map((item) => (
              <div className="bl-invoice" key={item.id}>
                <div>
                  <b>{item.id}</b>
                  <small>{date(item.issued)}</small>
                </div>
                <div>
                  {summary(item)}
                  <small>{item.kind}</small>
                </div>
                <b>{money(item.total)}</b>
                <button
                  disabled={busy}
                  onClick={() => void download(item)}
                  aria-label={'Download ' + item.id}
                >
                  <Download />
                  PDF
                </button>
              </div>
            ))
          )}
        </>
      )}
      {action && (
        <Modal title={action} close={reset}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              confirm(new FormData(e.currentTarget));
            }}
          >
            {action === 'Checkout' && amount && (
              <>
                <p>
                  {summary(choice)} · {amount.kind}
                </p>
                <p>
                  {date(now)} to {date(amount.end)} UTC
                </p>
                {amount.kind === 'Prorated upgrade' && (
                  <p>
                    Pay the price difference for {sub.end - now} of{' '}
                    {sub.end - sub.start} days left in the current period.
                  </p>
                )}
                {planned && !expired && (
                  <p>This replaces the scheduled change.</p>
                )}
                <div className="bl-line">
                  <span>Subtotal</span>
                  <b>{money(amount.subtotal)}</b>
                </div>
                <label>
                  Coupon code
                  <input
                    maxLength={32}
                    value={coupon}
                    disabled={!!code}
                    onChange={(e) => setCoupon(e.target.value)}
                  />
                </label>
                <div className="bl-line">
                  <small>Try PREVIEW10 once for 10% off.</small>
                  <button
                    className="sd-border"
                    type="button"
                    onClick={() => {
                      setError('');
                      if (code) {
                        setCoupon('');
                        setCode('');
                        return;
                      }
                      try {
                        const result = quote(sub, choice, now, coupon);
                        if (!result.coupon) throw Error('Enter a coupon.');
                        setCode(result.coupon);
                      } catch (e) {
                        setError(
                          e instanceof Error ? e.message : 'Invalid coupon.',
                        );
                      }
                    }}
                  >
                    {code ? 'Remove coupon' : 'Apply coupon'}
                  </button>
                </div>
                {!!amount.discount && (
                  <div className="bl-line">
                    <span>Discount</span>
                    <b>−{money(amount.discount)}</b>
                  </div>
                )}
                <div className="bl-line">
                  <b>Due today</b>
                  <b>{money(amount.total)}</b>
                </div>
                <p>
                  Next full period · {money(price(choice))}. This simulation
                  collects no payment details.
                </p>
                <label>
                  Payment simulation
                  <select name="result">
                    <option value="success">Successful</option>
                    <option value="fail">Failed</option>
                  </select>
                </label>
              </>
            )}
            {action === 'Schedule change' && (
              <>
                <p>
                  Switch to {summary(choice)} at renewal on {date(sub.end)}.
                  Your current period stays intact.
                </p>
                <p>{money(price(choice))} due at renewal. No charge today.</p>
                {planned && <p>This replaces your scheduled change.</p>}
              </>
            )}
            {action === 'Cancel subscription' && (
              <p>
                {expired
                  ? 'Return to Free now.'
                  : 'Keep ' +
                    sub.plan +
                    ' until ' +
                    date(sub.end) +
                    ', then return to Free.'}{' '}
                This replaces any scheduled change. No preview data will be
                deleted.
              </p>
            )}
            {action === 'Undo change' && (
              <p>Keep {summary(sub)} and remove the scheduled change?</p>
            )}
            {action === 'Advance preview' && (
              <>
                <label>
                  Next milestone
                  <select name="date">
                    {dates.map((d) => (
                      <option value={d} key={d}>
                        {date(d)} ·{' '}
                        {d === sub.end
                          ? 'Period end'
                          : Math.abs(d - sub.end) +
                            'd ' +
                            (d < sub.end ? 'before' : 'after') +
                            ' period end'}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  This moves the billing clock forward for this workspace only.
                  You cannot rewind it.
                </p>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <button disabled={busy} className="sd-primary">
              {busy
                ? 'Saving…'
                : action === 'Checkout'
                  ? 'Simulate payment'
                  : action === 'Cancel subscription'
                    ? 'Confirm cancellation'
                    : 'Confirm change'}
            </button>
            <button type="button" disabled={busy} onClick={reset}>
              <ArrowLeft />
              Go back
            </button>
          </form>
        </Modal>
      )}
    </main>
  );
}
