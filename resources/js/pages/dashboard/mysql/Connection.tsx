import { Download, KeyRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Modal } from '../Modal';

type Access = {
  databaseId: string;
  address: string;
  expires: number;
  writable: boolean;
  token?: string;
  schemaChanged?: boolean;
};

const path = '/dashboard/databases/connections';

async function request<T>(url: string, method = 'GET', data?: object) {
  const token = document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith('XSRF-TOKEN='))
    ?.slice(11);
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(method !== 'GET' && {
        'X-XSRF-TOKEN': decodeURIComponent(token ?? ''),
        'Content-Type': 'application/json',
      }),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (response.redirected || response.status === 419)
    throw Error('Sign in again to manage this connection.');
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw Error(body?.message ?? 'Could not update the connection. Try again.');
  }
  return (await response.json()) as T;
}

export function Connection({
  id,
  name,
  refresh,
}: {
  id: string;
  name: string;
  refresh: () => void;
}) {
  const [access, setAccess] = useState<Access>();
  const [mode, setMode] = useState('read');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [show, setShow] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    request<Access[]>(path)
      .then((items) => {
        if (!active) return;
        setAccess(items?.find((item) => item.databaseId === id));
        setReady(true);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id]);

  async function change(revoke: boolean) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (revoke) {
        await request(path + '/' + id, 'DELETE');
        setAccess(undefined);
        setShow(false);
        setMessage('Connection key revoked.');
      } else {
        setAccess(await request<Access>(path, 'POST', { id, mode }));
        setShow(true);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function hideKey() {
    setShow(false);
    setAccess((key) => key && { ...key, token: undefined });
  }

  const expiry = access && new Date(access.expires * 1000);
  const unexpired = expiry && expiry.getTime() > Date.now();
  const active = unexpired && !access?.schemaChanged;

  return (
    <section className="sd-panel wi-connection">
      <div className="sd-panel-head">
        <h2>
          <KeyRound aria-hidden="true" /> MySQL client connection
        </h2>
        <span className="sd-state" data-live={Boolean(active)}>
          {!ready && !error
            ? 'Checking key…'
            : error && !ready
              ? 'Status unavailable'
              : active
                ? 'Key active'
                : 'Key inactive'}
        </span>
      </div>
      <div className="wi-connection-content">
        <p>
          Connect a MySQL client through a TLS tunnel. Each key grants access to{' '}
          {name} for one hour from the public IP address that created it.
        </p>
        <div className="wi-connection-actions">
          <label>
            Permission
            <select
              value={mode}
              disabled={busy}
              onChange={(e) => setMode(e.target.value)}
            >
              <option value="read">Read only</option>
              <option value="write">Read and write</option>
            </select>
          </label>
          <button
            className="sd-primary"
            disabled={!ready || busy}
            onClick={() => void change(false)}
          >
            {active ? 'Replace key' : 'Generate key'}
          </button>
          {unexpired && (
            <button
              className="sd-border sd-danger"
              disabled={busy}
              onClick={() => void change(true)}
            >
              Revoke key
            </button>
          )}
        </div>
        {active && access && expiry && (
          <p>
            <code>{access.address}</code> ·{' '}
            {access.writable ? 'Read and write' : 'Read only'} · Expires{' '}
            <time dateTime={expiry.toISOString()}>
              {expiry.toLocaleTimeString('en-GB', { timeZone: 'UTC' })} UTC
            </time>
          </p>
        )}
        {unexpired && access?.schemaChanged && (
          <p role="status">
            The database schema changed. Generate a new key to reconnect.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <details>
          <summary>Connect from your computer</summary>
          <ol>
            <li>
              <a href="/downloads/stealth-mysql.mjs">
                <Download aria-hidden="true" /> Download the connector
              </a>
              . Run <code>node stealth-mysql.mjs</code> with Node.js 22.4 or
              later.
            </li>
            <li>
              Paste the connection key into the connector and leave the terminal
              open.
            </li>
            <li>
              Open a second terminal and run the command below. Enter the same
              key when prompted.
            </li>
          </ol>
          <pre>
            {'mysql --ssl-mode=DISABLED -h 127.0.0.1 -P 13306 -u stealth -p ' +
              name}
          </pre>
          <p>
            Local clients connect to loopback. The connector encrypts the
            connection to Stealth. The database supports SELECT and single-row
            INSERT, UPDATE and DELETE when enabled. Use Tables for schema
            changes and reload it after external edits.
          </p>
          <button className="sd-border" onClick={refresh}>
            Reload database catalog
          </button>
        </details>
      </div>
      {show && access?.token && (
        <Modal title="Connection key" close={hideKey}>
          <p>Copy this key now. You can replace or revoke it from this tab.</p>
          <input
            aria-label="Connection key"
            data-initial-focus
            readOnly
            value={access.token}
            onFocus={(e) => e.target.select()}
          />
          <button
            className="sd-primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(access.token!);
                hideKey();
                setMessage('Connection key copied.');
              } catch {
                setMessage('Select the key and copy it manually.');
              }
            }}
          >
            Copy key
          </button>
          {message && <p role="status">{message}</p>}
        </Modal>
      )}
    </section>
  );
}
