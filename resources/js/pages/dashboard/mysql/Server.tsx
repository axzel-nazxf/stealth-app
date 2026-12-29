import { useEffect, useState } from 'react';
import { localData } from '../localData';
import type { Instance } from './model';

type ServerState = {
  revision: string;
  name: string;
  state: string;
  tables: Record<string, number> | null;
  version: string;
};

export function Server({
  workspace,
  db,
}: {
  workspace: string;
  db?: Instance;
}) {
  const [server, set] = useState<ServerState>();
  const [error, warn] = useState('');
  const [busy, wait] = useState('');
  const [confirm, ask] = useState(false);
  const [name, type] = useState('');
  const [view, show] = useState<{
    table: string;
    rows: { fields: { name: string; value: string }[] }[];
  }>();
  const url = 'mysql/' + workspace;
  async function change(action: string) {
    if (busy) return;
    wait(action);
    warn('');
    show(undefined);
    try {
      const create = action === 'Provision';
      const method = create ? 'POST' : action === 'Refresh' ? 'GET' : 'PATCH';
      const result = await localData(
        url,
        method,
        create
          ? { name: db?.name, tables: db?.tables }
          : method === 'PATCH'
            ? { action, name: server?.name, revision: server?.revision }
            : undefined,
      );
      set(await result.json());
      ask(false);
      type('');
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait('');
    }
  }
  useEffect(() => {
    void change('Refresh');
  }, [url]);
  useEffect(() => {
    if (server?.state !== 'Starting' || busy || error) return;
    const timer = window.setTimeout(() => void change('Refresh'), 2500);
    return () => clearTimeout(timer);
  }, [busy, error, server]);
  const absent = server?.state === 'Absent';
  if (!db && absent) return null;
  return (
    <section className="my-server" aria-label="Local MySQL server">
      <div className="my-bar">
        <h2>
          {server?.name || 'MySQL 8.4'}{' '}
          {server?.version && '· ' + server.version}
        </h2>
        <button
          className="sd-border"
          disabled={!!busy}
          onClick={() => void change('Refresh')}
        >
          Refresh server
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {busy && (
        <p role="status">
          {busy === 'Provision'
            ? 'Creating the database and copying tables…'
            : busy === 'Refresh'
              ? 'Checking MySQL…'
              : 'Waiting for Docker…'}
        </p>
      )}
      {absent && db && (
        <>
          <p>
            Copy the current tables to a private MySQL server in Docker Desktop.
            Later edits stay in the browser. One server per workspace.
          </p>
          <button
            disabled={!!busy}
            className="sd-primary"
            onClick={() => void change('Provision')}
          >
            Provision MySQL
          </button>
        </>
      )}
      {server && !absent && (
        <>
          <p>
            Docker Desktop · Private socket ·{' '}
            {server.state === 'exited' ? 'Stopped' : server.state}
          </p>
          {server.tables && (
            <div>
              {Object.entries(server.tables).map(([table, n]) => (
                <div className="sd-line" key={table}>
                  <button
                    disabled={!!busy}
                    className="sd-border"
                    onClick={async () => {
                      warn('');
                      wait('Read');
                      try {
                        const result = await localData(
                          url + '/tables/' + table,
                        );
                        const data = await result.json();
                        show({ table, rows: data.rows ?? [] });
                      } catch (e) {
                        warn((e as Error).message);
                      } finally {
                        wait('');
                      }
                    }}
                  >
                    View {table}
                  </button>
                  <span>
                    {n} {n === 1 ? 'row' : 'rows'}
                  </span>
                </div>
              ))}
              {!Object.keys(server.tables).length && (
                <p>No tables on this server.</p>
              )}
            </div>
          )}
          {view && (
            <div
              className="my-results"
              role="region"
              tabIndex={0}
              aria-label="Server rows"
            >
              <p>
                {view.table} ·{' '}
                {view.rows.length ? 'First 25 rows by ID' : 'No rows'}
              </p>
              {view.rows.length > 0 && (
                <table>
                  <thead>
                    <tr>
                      {view.rows[0].fields.map((f) => (
                        <th key={f.name}>{f.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {view.rows.map((row) => (
                      <tr key={row.fields[0].value}>
                        {row.fields.map((field) => (
                          <td key={field.name}>{field.value}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          <p>
            Choose MySQL server in SQL editor or Backups to work with this copy.
          </p>
          {confirm ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (name === server.name) void change('Remove');
              }}
            >
              <label>
                Type {server.name} to permanently delete its Docker volume
                <input value={name} onChange={(e) => type(e.target.value)} />
              </label>
              <div className="my-bar">
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => {
                    ask(false);
                    type('');
                  }}
                >
                  Cancel
                </button>
                <button
                  className="sd-danger"
                  disabled={!!busy || name !== server.name}
                >
                  Confirm removal
                </button>
              </div>
            </form>
          ) : (
            <div className="my-bar">
              <button
                className="sd-border"
                disabled={!!busy}
                onClick={() =>
                  void change(server.state === 'exited' ? 'Start' : 'Stop')
                }
              >
                {server.state === 'exited' ? 'Start MySQL' : 'Stop MySQL'}
              </button>
              <button
                className="sd-danger"
                disabled={!!busy}
                onClick={() => ask(true)}
              >
                Remove server
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
