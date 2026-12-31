import { useEffect, useState, useRef } from 'react';
import { ArrowLeft, RefreshCw, Inbox, Plus } from 'lucide-react';
import './support.css';
import { ResourceStart } from '../WorkspaceTools';

type Ticket = {
  key: string;
  id: number;
  customer: string;
  workspace: string;
  subject: string;
  topic: string;
  status: 'Open' | 'Awaiting customer' | 'Resolved';
  version: number;
  updatedAt: string;
  history: { role: string; action: string; text: string; at: string }[];
};
const topics = [
  'Deployments',
  'Networking',
  'Databases',
  'Storage',
  'Billing',
  'Account',
  'Other',
];
const date = (value: string) =>
  new Date(value).toLocaleString('en', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
const last = (t: Ticket) => t.updatedAt;
const ref = (t: Ticket) => 'SUP-' + String(t.id).padStart(3, '0');
const hint = 'Keep passwords, tokens and private keys out of tickets.';

async function request<T>(
  url: string,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const token = document.cookie
    .split('; ')
    .find((v) => v.startsWith('XSRF-TOKEN='))
    ?.slice(11);
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': decodeURIComponent(token ?? ''),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const wait = Number(response.headers.get('Retry-After'));
    const reasons: Record<number, string> = {
      401: 'Sign in again to continue.',
      403: 'Check your session and reload the dashboard.',
      404: 'Ticket unavailable. Refresh the list.',
      409: 'This conversation changed. Refresh before replying.',
      413: 'This message is too large. Try a shorter message.',
      422: 'Check the fields and remove any credentials.',
      429:
        Number.isSafeInteger(wait) && wait > 0
          ? `Too many support requests. Try again in ${wait} ${wait === 1 ? 'second' : 'seconds'}.`
          : 'Too many support requests. Try again in a minute.',
    };
    throw new Error(
      reasons[response.status] ?? 'Support unavailable. Try again.',
    );
  }
  return response.json();
}

export default function Support({
  admin,
  workspace,
}: {
  admin: boolean;
  workspace: string;
}) {
  const url = admin ? '/admin/tickets' : '/dashboard/tickets';
  const [items, setItems] = useState<Ticket[]>([]);
  const [selected, select] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [query, search] = useState('');
  const [status, filter] = useState('');
  const [sort, order] = useState('Recent');
  const [subject, title] = useState('');
  const [topic, category] = useState(topics[0]);
  const [message, write] = useState('');
  const [limit, show] = useState(20);
  const current = items.find((t) => t.key === selected);
  const creating = selected === 'new';
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [current]);
  const resolved = current?.status === 'Resolved';
  function open(key = '') {
    select(key);
    setError('');
    write('');
    title('');
    category(topics[0]);
  }
  async function refresh() {
    setBusy(true);
    setError('');
    try {
      const next = await request<Ticket[]>(url);
      setItems(next);
      if (selected && !next.some((t) => t.key === selected)) {
        open();
        setError('This ticket is no longer available.');
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [url]);
  async function submit(action: string) {
    if (busy) return;
    if (creating && !subject.trim()) return setError('Enter a subject.');
    if ((creating || action === 'Reply') && !message.trim())
      return setError('Enter a message.');
    setBusy(true);
    setError('');
    try {
      const ticket = await request<Ticket>(
        creating ? url : `${url}/${current?.id}`,
        creating ? 'POST' : 'PATCH',
        creating
          ? { subject, topic, workspace, message }
          : {
              id: current?.id,
              key: current?.key,
              version: current?.version,
              action,
              message: action === 'Reply' ? message : '',
            },
      );
      setItems((prev) => [ticket, ...prev.filter((t) => t.key !== ticket.key)]);
      if (action === 'Reopen') select(ticket.key);
      else open(ticket.key);
      filter('');
      search('');
      show(20);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const results = items
    .filter(
      (t) =>
        (!status || status === t.status) &&
        [t.subject, t.workspace, t.topic, t.customer, ref(t)]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        (Date.parse(last(b)) - Date.parse(last(a))) *
        (sort === 'Recent' ? 1 : -1),
    );
  return (
    <main className="sd-support">
      <div className="sp-bar">
        {selected ? (
          <button disabled={busy} onClick={() => open()}>
            <ArrowLeft />
            All tickets
          </button>
        ) : (
          <h1>Support</h1>
        )}
        {!creating && (
          <button className="sd-border" disabled={busy} onClick={refresh}>
            <RefreshCw />
            Refresh
          </button>
        )}
        {!admin && !selected && (
          <button
            className="sd-primary"
            disabled={busy}
            onClick={() => open('new')}
          >
            <Plus aria-hidden="true" />
            New ticket
          </button>
        )}
      </div>
      {!selected && (
        <p className="sp-privacy">
          {admin
            ? 'Only the customer and support team can read each conversation.'
            : 'Your tickets are private to you and the support team.'}
          {items.length >= 100 &&
            ' Showing the 100 most recently updated tickets.'}
        </p>
      )}
      {busy && <p role="status">Updating tickets…</p>}
      {error && <p role="alert">{error}</p>}
      {!selected ? (
        <section className="sd-panel sp-inbox" aria-label="Ticket inbox">
          {items.length > 0 && (
            <div className="sp-tools">
              <label>
                Search tickets
                <input
                  type="search"
                  value={query}
                  placeholder="Subject, ID, workspace"
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <label>
                Status
                <select value={status} onChange={(e) => filter(e.target.value)}>
                  <option value="">All statuses</option>
                  <option>Open</option>
                  <option>Awaiting customer</option>
                  <option>Resolved</option>
                </select>
              </label>
              <label>
                Sort by
                <select value={sort} onChange={(e) => order(e.target.value)}>
                  <option value="Recent">Newest first</option>
                  <option>Oldest first</option>
                </select>
              </label>
            </div>
          )}
          {!results.length && !busy && !error && (
            <ResourceStart
              icon={Inbox}
              title={items.length ? 'No matching tickets' : 'No tickets yet'}
              action={
                items.length ? (
                  <button
                    className="sd-border"
                    onClick={() => {
                      filter('');
                      search('');
                    }}
                  >
                    Clear filters
                  </button>
                ) : undefined
              }
            >
              {items.length
                ? 'Try a different subject or status.'
                : admin
                  ? 'New customer requests will appear here.'
                  : 'Open a ticket for help with a deployment, billing or another workspace issue.'}
            </ResourceStart>
          )}
          {results.slice(0, limit).map((t) => (
            <button
              className="sp-ticket"
              key={t.key}
              disabled={busy}
              onClick={() => open(t.key)}
            >
              <code>{ref(t)}</code>
              <span>
                <b>{t.subject}</b>
                <span className="sp-meta">
                  {admin ? t.customer + ' · ' : ''}
                  {t.workspace} · {t.topic}
                </span>
              </span>
              <span data-status={t.status}>{t.status}</span>
              <time>{date(last(t))}</time>
            </button>
          ))}
          {results.length > limit && (
            <button className="sd-border" onClick={() => show(limit + 20)}>
              Show more tickets
            </button>
          )}
        </section>
      ) : (
        <form
          className="sp-thread"
          onSubmit={(event) => {
            event.preventDefault();
            if (!resolved) void submit(creating ? 'Create' : 'Reply');
          }}
        >
          {creating ? (
            <>
              <h1>New ticket</h1>
              <p>Workspace · {workspace}</p>
              <label>
                Topic
                <select
                  value={topic}
                  disabled={busy}
                  onChange={(e) => category(e.target.value)}
                >
                  {topics.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                Subject
                <input
                  value={subject}
                  disabled={busy}
                  maxLength={100}
                  onChange={(e) => title(e.target.value)}
                />
              </label>
            </>
          ) : (
            current && (
              <>
                <div>
                  <p>
                    <code>{ref(current)}</code> · {current.workspace} ·{' '}
                    {current.topic}
                  </p>
                  <h1>{current.subject}</h1>
                </div>
                <div className="sp-bar">
                  <span data-status={current.status}>{current.status}</span>
                  <button
                    className="sd-border"
                    type="button"
                    disabled={busy || (!resolved && !!message.trim())}
                    onClick={() => submit(resolved ? 'Reopen' : 'Resolve')}
                  >
                    {resolved ? 'Reopen ticket' : 'Resolve ticket'}
                  </button>
                </div>
                <div
                  className="sp-log"
                  tabIndex={0}
                  aria-label="Conversation"
                  role="region"
                  ref={log}
                >
                  {current.history.map((m, i) => (
                    <article key={i}>
                      <div>
                        <b>
                          {m.role === 'admin'
                            ? 'Support team'
                            : current.customer}
                        </b>{' '}
                        <time>{date(m.at)}</time>
                      </div>
                      {m.text ? (
                        <div className="sp-text">{m.text}</div>
                      ) : (
                        <p>
                          {m.action === 'Resolve'
                            ? 'Resolved the ticket'
                            : 'Reopened the ticket'}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              </>
            )
          )}
          {resolved && message && (
            <p role="status">
              This ticket was resolved. Reopen it to continue your draft.
            </p>
          )}
          {!resolved && (
            <>
              <label>
                {creating ? 'Message' : 'Reply'}
                <textarea
                  rows={creating ? 6 : 3}
                  maxLength={2000}
                  value={message}
                  disabled={busy}
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              <div className="sp-bar">
                <p>{hint}</p>
                <button className="sd-primary" disabled={busy} type="submit">
                  {creating ? 'Create ticket' : 'Send reply'}
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </main>
  );
}
