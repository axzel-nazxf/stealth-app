import { useState } from 'react';
import { Modal } from '../Modal';
import { money, tiers } from '../billing/plans';
import type { Customer } from './Management';

export function Finance({
  customers,
  expenses,
  save,
  refund,
}: {
  customers: Customer[];
  expenses: number;
  save: (n: number) => void;
  refund: (c: Customer) => void;
}) {
  const [selected, select] = useState<Customer>();
  const [editing, edit] = useState(false);
  const [draft, set] = useState('');
  const [error, warn] = useState('');
  const paid = customers.filter((c) => tiers[c.plan].monthly > 0);
  const monthly = paid.reduce((n, c) => n + tiers[c.plan].monthly, 0);
  const returned = paid.reduce(
    (n, c) => n + (c.refunded ? tiers[c.plan].monthly : 0),
    0,
  );
  return (
    <>
      <dl className="sd-summary cm-money pa-metrics">
        <div>
          <dt>Monthly subscriptions</dt>
          <dd>{money(monthly)}</dd>
        </div>
        <div>
          <dt>Refunds</dt>
          <dd>{money(returned)}</dd>
        </div>
        <div>
          <dt>After expenses</dt>
          <dd>{money(monthly - returned - expenses)}</dd>
        </div>
      </dl>
      <section className="sd-panel">
        <div className="sd-panel-head">
          <h2>Sample invoices</h2>
          <button
            className="sd-border"
            onClick={() => {
              edit(true);
              set(String(expenses));
              warn('');
            }}
          >
            Edit expenses
          </button>
        </div>
        <p className="sd-panel-empty">
          This month · {money(expenses)} in expenses. Refunds preserve the paid
          period and renewal price.
        </p>
        {paid.map((c) => (
          <div className="pa-row" key={c.id}>
            <code>INV-{c.id.slice(4)}</code>
            <div>
              <b>{c.name}</b>
              <p>
                {c.plan} · {c.project.name}
              </p>
            </div>
            <span>{money(tiers[c.plan].monthly)}</span>
            {c.refunded ? (
              <span>Refunded</span>
            ) : (
              <button className="sd-border" onClick={() => select(c)}>
                Refund
              </button>
            )}
          </div>
        ))}
      </section>
      {editing && (
        <Modal title="Monthly expenses" close={() => edit(false)}>
          <label>
            Expenses in IDR
            <input
              inputMode="numeric"
              value={draft}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button
            className="sd-primary"
            onClick={() => {
              if (!/^\d{1,12}$/.test(draft))
                return warn('Enter a whole amount from 0 to 999999999999.');
              save(Number(draft));
              edit(false);
            }}
          >
            Save expenses
          </button>
        </Modal>
      )}
      {selected && (
        <Modal title="Refund sample invoice?" close={() => select(undefined)}>
          <p>
            {selected.name} · {money(tiers[selected.plan].monthly)}. This
            adjusts the local totals only. No money will move.
          </p>
          <button
            className="sd-border"
            onClick={() => {
              refund(selected);
              select(undefined);
            }}
          >
            Confirm refund
          </button>
        </Modal>
      )}
    </>
  );
}

export function Infrastructure({
  customers,
  down,
  capacity,
  snapshot,
  save,
  navigate,
}: {
  customers: Customer[];
  down: string[];
  capacity: number;
  snapshot: { at: number; down: string[] } | null;
  save: () => void;
  navigate: (dest: string) => void;
}) {
  const services = customers.flatMap((c) =>
    c.project.services.map((s) => c.project.name + ' / ' + s),
  );
  const [open, show] = useState(false);
  return (
    <>
      <section className="cm-pool sd-panel">
        <div className="sd-panel-head">
          <h2>Local service pool</h2>
          <button
            className="sd-border"
            onClick={() => navigate('System settings')}
          >
            Adjust capacity
          </button>
        </div>
        <div className="cm-slots" aria-hidden="true">
          {Array.from({ length: capacity }, (_, i) => (
            <span
              key={i}
              data-state={
                !services[i]
                  ? 'free'
                  : down.includes(services[i])
                    ? 'down'
                    : 'up'
              }
            />
          ))}
        </div>
        <p className="sd-panel-empty">
          {services.length - down.length} running · {down.length} interrupted ·{' '}
          {capacity - services.length} free slots
        </p>
      </section>
      <section className="sd-panel">
        <div className="sd-panel-head">
          <h2>Project allocation</h2>
          <button onClick={() => navigate('Services')}>Manage services</button>
        </div>
        {customers.map(({ project: p, name }) => {
          const count = p.services.filter((s) =>
            down.includes(p.name + ' / ' + s),
          ).length;
          return (
            <div className="pa-result" key={p.name}>
              <div>
                <b>{p.name}</b>
                <p>{name}</p>
              </div>
              <span>{p.services.length} slots</span>
              <span data-phase={count ? 'Interrupted' : 'Running'}>
                {count ? 'Interrupted' : 'Running'}
              </span>
            </div>
          );
        })}
      </section>
      <section className="sd-panel cm-snapshot">
        <div className="sd-panel-head">
          <h2>Inventory snapshot</h2>
        </div>
        <p>
          Capture service names and states for this session. Files and databases
          are excluded.
        </p>
        <div className="sd-line cm-line">
          <button className="sd-border" onClick={save}>
            {snapshot ? 'Update snapshot' : 'Capture inventory'}
          </button>
          {snapshot && (
            <button onClick={() => show(true)}>View snapshot</button>
          )}
        </div>
        {snapshot && (
          <p role="status">
            Captured at {new Date(snapshot.at).toLocaleTimeString('en-GB')}
          </p>
        )}
      </section>
      {open && snapshot && (
        <Modal title="Service inventory" close={() => show(false)}>
          {services.map((s) => (
            <div className="sd-line" key={s}>
              <b>{s}</b>
              <p>{snapshot.down.includes(s) ? 'Interrupted' : 'Running'}</p>
            </div>
          ))}
        </Modal>
      )}
    </>
  );
}
