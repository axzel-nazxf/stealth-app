import { useEffect, useState, type ReactNode } from 'react';
import type { Instance } from './model';
import Query from './Query';
import { localData } from '../localData';

type Target = { url: string; revision: string; name: string };
type Backup = { id: string; at: string; bytes: number; automatic: boolean };
type Schedule = { hours: number; next: string; message: string };

export function LiveTools({
  workspace,
  db,
  mode,
  children,
}: {
  workspace: string;
  db: Instance;
  mode: 'query' | 'backup';
  children: ReactNode;
}) {
  const [target, set] = useState<Target>();
  const [queries, remember] = useState<string[]>([]);
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  async function connect() {
    warn('');
    wait(true);
    try {
      const url = 'mysql/' + workspace;
      const server = await (await localData(url)).json();
      if (server.state !== 'Ready' || server.name !== db.name)
        throw Error('Start a matching MySQL server in Connection.');
      set({ url, name: server.name, revision: server.revision });
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="my-bar my-target" role="group" aria-label="Data source">
        <button
          className="sd-border"
          aria-pressed={!target}
          disabled={busy}
          onClick={() => {
            set(undefined);
            warn('');
          }}
        >
          Browser preview
        </button>
        <button
          className="sd-border"
          aria-pressed={!!target}
          disabled={busy}
          onClick={() => void connect()}
        >
          MySQL server
        </button>
        {busy && <span>Checking server…</span>}
      </div>
      {error && <p role="alert">{error}</p>}
      {!target ? (
        children
      ) : mode === 'query' ? (
        <Query
          key={target.revision}
          tables={[]}
          table={db.tables[0]}
          history={queries}
          remember={(sql) =>
            remember((old) =>
              [sql, ...old.filter((q) => q !== sql)].slice(0, 20),
            )
          }
          server={target}
        />
      ) : (
        <ServerBackups key={target.revision} server={target} />
      )}
    </>
  );
}

function ServerBackups({ server }: { server: Target }) {
  const [list, set] = useState<Backup[]>([]);
  const [schedule, plan] = useState<Schedule>();
  const [hours, choose] = useState(0);
  async function configure(save: boolean) {
    wait(true);
    warn('');
    notify('');
    try {
      const response = await localData(
        server.url + '/schedule',
        save ? 'PATCH' : 'GET',
        save ? { hours, revision: server.revision } : undefined,
      );
      const state: Schedule = await response.json();
      plan(state);
      choose(state.hours);
      if (save) {
        notify(
          state.hours
            ? 'Schedule enabled. The first backup is due now.'
            : 'Schedule disabled.',
        );
      } else {
        set(await (await localData(server.url + '/backups')).json());
      }
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const [message, notify] = useState('');
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const [pending, ask] = useState<{ action: string; backup: Backup }>();
  const [name, type] = useState('');
  async function change(action: string) {
    wait(true);
    warn('');
    notify('');
    try {
      const response = await localData(
        server.url + '/backups',
        action === 'Create' ? 'POST' : 'PATCH',
        {
          revision: server.revision,
          name: server.name,
          action,
          id: pending?.backup.id,
        },
      );
      set(await response.json());
      ask(undefined);
      type('');
      notify(
        action === 'Restore'
          ? 'Server rows restored.'
          : action === 'Delete'
            ? 'Backup deleted.'
            : 'Server backup created.',
      );
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void configure(false);
  }, []);
  useEffect(() => {
    if (!schedule?.hours || busy || pending || error) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const state = await (await localData(server.url + '/schedule')).json();
        const data = await (await localData(server.url + '/backups')).json();
        if (active) {
          plan(state);
          set(data);
        }
      } catch (e) {
        if (active) warn((e as Error).message);
      }
    }, 10000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [schedule, busy, pending, error, server.url]);
  return (
    <section className="my-sub">
      <div className="my-bar">
        <h2>{server.name}</h2>
        <button
          disabled={
            busy || list.filter((b) => !b.automatic).length >= 5 || !!pending
          }
          className="sd-primary"
          onClick={() => void change('Create')}
        >
          Back up server
        </button>
      </div>
      <p>
        Keep five manual and five automatic copies on this laptop. Restore
        replaces all rows and requires matching tables and columns.
      </p>
      <div className="my-bar">
        <label>
          Automatic backups
          <select
            value={hours}
            disabled={busy || !!pending}
            onChange={(e) => choose(Number(e.target.value))}
          >
            <option value={0}>Off</option>
            <option value={1}>Hourly</option>
            <option value={24}>Daily</option>
          </select>
        </label>
        <button
          className="sd-border"
          disabled={busy || !!pending || hours === schedule?.hours}
          onClick={() => void configure(true)}
        >
          Save schedule
        </button>
      </div>
      {!!schedule?.hours && (
        <p>
          {schedule.message ||
            'Next backup · ' +
              new Date(schedule.next).toLocaleString('en-GB')}{' '}
          Keep Stealth and MySQL running.
        </p>
      )}
      {busy && <p role="status">Working on server backups…</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!busy && !list.length && !error && <p>No server backups yet.</p>}
      {list.map((b) => (
        <div className="my-bar" key={b.id}>
          <b>{new Date(b.at).toLocaleString('en-GB')}</b>
          <span>{b.automatic ? 'Automatic' : 'Manual'}</span>
          <span>{b.bytes} bytes</span>
          <a
            className="sd-border"
            href={'/dashboard/' + server.url + '/backups/' + b.id}
            download
          >
            Download SQL
          </a>
          {['Restore', 'Delete'].map((action) => (
            <button
              key={action}
              disabled={busy || !!pending}
              className={action === 'Delete' ? 'sd-danger' : 'sd-border'}
              onClick={() => ask({ action, backup: b })}
            >
              {action}
            </button>
          ))}
        </div>
      ))}
      {pending && (
        <div>
          <p>
            {pending.action} backup from{' '}
            {new Date(pending.backup.at).toLocaleString('en-GB')}?
          </p>
          <label>
            Type {server.name} to confirm
            <input value={name} onChange={(e) => type(e.target.value)} />
          </label>
          <div className="my-bar">
            <button
              disabled={busy}
              onClick={() => {
                ask(undefined);
                type('');
              }}
            >
              Cancel
            </button>
            <button
              className="sd-danger"
              disabled={name !== server.name || busy}
              onClick={() => void change(pending.action)}
            >
              Confirm {pending.action.toLowerCase()}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
