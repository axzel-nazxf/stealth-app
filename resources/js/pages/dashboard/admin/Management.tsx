import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Modal } from '../Modal';
import { examples } from '../preview';
import { tiers, money, names, type Plan } from '../billing/plans';
import { Finance, Infrastructure } from './Resources';
import './management.css';

type Access = 'Approved' | 'Waitlist' | 'Suspended';
export type Customer = {
  id: string;
  name: string;
  plan: Plan;
  access: Access;
  project: (typeof examples)[number];
  events: string[];
  refunded: boolean;
};
const samples: Customer[] = ['June Park', 'Sam Lee', 'Alex Morgan'].map(
  (name, i) => ({
    id: 'CUS-' + (101 + i),
    name,
    plan: (['Pro', 'Starter', 'Free'] as const)[i],
    project: examples[i],
    access: i ? 'Waitlist' : 'Approved',
    events: [],
    refunded: false,
  }),
);
type Props = {
  page: string;
  record: (action: string) => void;
  down: string[];
  paused: boolean;
  toggleQueue: () => void;
  navigate: (dest: string) => void;
};
export function Management({
  page,
  record,
  down,
  paused,
  toggleQueue,
  navigate,
}: Props) {
  const [customers, setCustomers] = useState(samples);
  const [id, select] = useState('');
  const [query, search] = useState('');
  const [access, filter] = useState('');
  const [plan, tier] = useState('');
  const [sort, order] = useState('Customer ID');
  const [confirm, setConfirm] = useState(false);
  const [reason, choose] = useState('Abuse report');
  const [freeze, setFreeze] = useState(false);
  const [capacity, resize] = useState(8);
  const [expenses, budget] = useState(0);
  const [snapshot, backup] = useState<{ at: number; down: string[] } | null>(
    null,
  );
  function update(
    person: Customer,
    changes: Partial<Pick<Customer, 'access' | 'refunded'>>,
    event: string,
  ) {
    record(person.id + ' · ' + person.name + ' · ' + event);
    setCustomers((prev) =>
      prev.map((c) =>
        c.id === person.id
          ? { ...c, ...changes, events: [event, ...c.events].slice(0, 25) }
          : c,
      ),
    );
    setConfirm(false);
  }
  function close() {
    select('');
    setConfirm(false);
    choose('Abuse report');
  }
  const person = customers.find((c) => c.id === id);
  const results = customers
    .filter(
      (c) =>
        (!access || c.access === access) &&
        (!plan || c.plan === plan) &&
        [c.id, c.name, c.project.name]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === 'Name'
        ? a.name.localeCompare(b.name)
        : sort === 'Monthly price'
          ? tiers[b.plan].monthly - tiers[a.plan].monthly
          : a.id.localeCompare(b.id),
    );
  if (page === 'Finance')
    return (
      <Finance
        customers={customers}
        expenses={expenses}
        save={(n) => {
          budget(n);
          record('Set monthly expenses to ' + money(n));
        }}
        refund={(c) => update(c, { refunded: true }, 'Refunded sample invoice')}
      />
    );
  if (page === 'Infrastructure')
    return (
      <Infrastructure
        down={down}
        customers={customers}
        capacity={capacity}
        snapshot={snapshot}
        save={() => {
          backup({ at: Date.now(), down: [...down] });
          record('Captured service inventory');
        }}
        navigate={navigate}
      />
    );
  if (page === 'System settings')
    return (
      <section className="cm-system sd-panel">
        <div className="sd-panel-head">
          <h2>Platform controls</h2>
          <span className="sd-tag">Sample session</span>
        </div>
        <div>
          <div>
            <b>Build queue</b>
            <p>
              {paused
                ? 'New and pending builds are on hold.'
                : 'One sample build can run at a time.'}
            </p>
          </div>
          <button className="sd-border" onClick={toggleQueue}>
            {paused ? 'Resume queue' : 'Pause queue'}
          </button>
        </div>
        <div>
          <div>
            <b>Beta approvals</b>
            <p>
              {freeze
                ? 'Waitlisted customers cannot be approved.'
                : 'Admins can approve waitlisted customers.'}
            </p>
          </div>
          <button
            className="sd-border"
            onClick={() => {
              setFreeze(!freeze);
              record(
                freeze ? 'Resumed beta approvals' : 'Paused beta approvals',
              );
            }}
          >
            {freeze ? 'Resume approvals' : 'Pause approvals'}
          </button>
        </div>
        <div>
          <div>
            <label htmlFor="cm-slots">Service capacity</label>
            <p>Number of service slots in the sample pool.</p>
          </div>
          <select
            id="cm-slots"
            value={capacity}
            onChange={(e) => {
              resize(Number(e.target.value));
              record('Set service capacity to ' + e.target.value);
            }}
          >
            {[6, 8, 12, 16].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </div>
      </section>
    );
  if (page !== 'Customers') return null;
  return (
    <section className="cm-directory sd-panel">
      <div className="sd-panel-head">
        <h2>Customer directory</h2>
      </div>
      <div className="cm-tools">
        <label>
          Search customers
          <input
            type="search"
            placeholder="Name, ID or project"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <label>
          Access
          <select value={access} onChange={(e) => filter(e.target.value)}>
            <option value="">All access</option>
            <option>Approved</option>
            <option>Waitlist</option>
            <option>Suspended</option>
          </select>
        </label>
        <label>
          Plan
          <select value={plan} onChange={(e) => tier(e.target.value)}>
            <option value="">All plans</option>
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Sort by
          <select value={sort} onChange={(e) => order(e.target.value)}>
            <option>Customer ID</option>
            <option>Name</option>
            <option>Monthly price</option>
          </select>
        </label>
      </div>
      <div className="sd-line">
        <h2>
          {results.length} {results.length === 1 ? 'customer' : 'customers'}
        </h2>
        {(query || access || plan) && (
          <button
            onClick={() => {
              search('');
              filter('');
              tier('');
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      {freeze && <p>Beta approvals are paused in System settings.</p>}
      {!results.length && (
        <p className="pa-empty">No customers match these filters.</p>
      )}
      {results.map((c) => (
        <button
          key={c.id}
          className="sd-row cm-row"
          onClick={() => select(c.id)}
        >
          <span>
            <b>{c.name}</b>
            <code>{c.id}</code>
          </span>
          <span>{c.project.name}</span>
          <span>{c.plan}</span>
          <span
            data-phase={
              c.access === 'Approved'
                ? 'Running'
                : c.access === 'Suspended'
                  ? 'Interrupted'
                  : 'Waiting'
            }
          >
            {c.access}
          </span>
          <ChevronRight />
        </button>
      ))}
      {person && (
        <Modal
          title={person.name}
          close={close}
          className="cm-detail"
          variant="drawer"
        >
          <div className="sd-line">
            <code>{person.id}</code>
            <p role="status">Private beta · {person.access}</p>
          </div>
          {confirm ? (
            <>
              <h2>Suspend sample access?</h2>
              <p>
                The paid period and running services stay unchanged. You can
                restore access from this record.
              </p>
              <label>
                Suspension reason
                <select value={reason} onChange={(e) => choose(e.target.value)}>
                  <option>Abuse report</option>
                  <option>Account review</option>
                  <option>Payment dispute</option>
                </select>
              </label>
              <div className="sd-line">
                <button onClick={() => setConfirm(false)}>Keep access</button>
                <button
                  className="sd-border sd-danger"
                  onClick={() =>
                    update(
                      person,
                      { access: 'Suspended' },
                      'Suspended access · ' + reason,
                    )
                  }
                >
                  Confirm suspension
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <h2>{person.project.name}</h2>
                <p>{person.project.source}</p>
              </div>
              <div>
                {person.project.services.map((s) => {
                  const interrupted = down.includes(
                    person.project.name + ' / ' + s,
                  );
                  return (
                    <div className="sd-line cm-line" key={s}>
                      {s}
                      <span
                        data-phase={interrupted ? 'Interrupted' : 'Running'}
                      >
                        {interrupted ? 'Interrupted' : 'Running'}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="sd-line">
                <b>{person.plan}</b>
                <p>{money(tiers[person.plan].monthly)} / month</p>
              </div>
              {person.refunded && (
                <p>
                  Sample invoice refunded. The current period remains available.
                </p>
              )}
              {person.access === 'Approved' ? (
                <div className="sd-line">
                  <button
                    className="sd-border"
                    onClick={() =>
                      update(
                        person,
                        { access: 'Waitlist' },
                        'Returned to waitlist',
                      )
                    }
                  >
                    Return to waitlist
                  </button>
                  <button
                    className="sd-danger"
                    onClick={() => setConfirm(true)}
                  >
                    Suspend access
                  </button>
                </div>
              ) : person.access === 'Suspended' ? (
                <button
                  className="sd-primary"
                  onClick={() =>
                    update(person, { access: 'Approved' }, 'Restored access')
                  }
                >
                  Restore access
                </button>
              ) : freeze ? (
                <p>
                  Resume approvals in System settings to approve this customer.
                </p>
              ) : (
                <button
                  className="sd-primary"
                  onClick={() =>
                    update(
                      person,
                      { access: 'Approved' },
                      'Approved beta access',
                    )
                  }
                >
                  Approve beta access
                </button>
              )}
              <div>
                <h2>Recent changes</h2>
                {person.events.length ? (
                  person.events
                    .slice(0, 5)
                    .map((event, i) => <p key={i}>{event}</p>)
                ) : (
                  <p>No changes this session.</p>
                )}
              </div>
            </>
          )}
        </Modal>
      )}
    </section>
  );
}
