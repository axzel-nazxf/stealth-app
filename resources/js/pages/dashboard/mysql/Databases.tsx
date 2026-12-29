import { useEffect, useState } from 'react';
import { ChevronRight, Database, Plus } from 'lucide-react';
import {
  commit,
  download,
  dump,
  fromCsv,
  identifier,
  load,
  makeTable,
  parse,
  sample,
  type Catalog,
  type Column,
  type Instance,
  type Row,
  type Table,
} from './model';
import { Tables, type Action } from './Tables';
import Query from './Query';
import { Editor } from './Editor';
import './mysql.css';
import { Server } from './Server';
import { LiveTools } from './LiveTools';
import { useActivity } from '../observe/journal';

type Props = {
  scope: string;
  workspace: string;
  localOnly?: boolean;
  origin?: { label: string; id?: string };
  link: (id: string) => void;
  unlink: (id: string) => void;
};
const tabs = ['Tables', 'SQL editor', 'Backups', 'Connection'] as const;
export default function Databases({
  scope,
  workspace,
  localOnly = false,
  origin,
  link,
  unlink,
}: Props) {
  const base = '#mysql/' + workspace + '/';
  const record = useActivity();
  const [catalog, setCatalog] = useState<Catalog>();
  const [id, setId] = useState('');
  const [tableName, choose] = useState('');
  const [tab, setTab] = useState<(typeof tabs)[number]>('Tables');
  const [action, setAction] = useState<Action>();
  const [row, setRow] = useState<Row>();
  const [snapshot, setSnapshot] = useState(0);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [queries, setQueries] = useState<Record<string, string[]>>({});
  const list = catalog?.databases ?? [];
  const visibleTabs = localOnly ? tabs.slice(0, 3) : tabs;
  const db = list.find((d) => d.id === id);
  const table = db?.tables.find((t) => t.name === tableName) ?? db?.tables[0];
  function browse(next = '') {
    setId(next);
    choose('');
    setTab('Tables');
    setStatus('');
    setError('');
    history.replaceState(history.state, '', base + next);
  }
  useEffect(() => {
    let active = true;
    load(scope)
      .then((data) => {
        if (!active) return;
        setCatalog(data);
        const target =
          origin?.id ??
          (location.hash.startsWith(base)
            ? location.hash.slice(base.length)
            : '');
        browse(data.databases.find((d) => d.id === target)?.id);
      })
      .catch(() => {
        if (active)
          setError(
            'Cannot open local databases. Allow browser storage and reload.',
          );
      });
    return () => {
      active = false;
    };
  }, [scope]);
  useEffect(() => {
    function openBookmark() {
      if (catalog && location.hash.startsWith(base)) {
        const target = location.hash.slice(base.length);
        browse(catalog.databases.find((d) => d.id === target)?.id);
      }
    }
    window.addEventListener('hashchange', openBookmark);
    return () => window.removeEventListener('hashchange', openBookmark);
  }, [catalog, base]);
  function show(a: Action, record?: Row) {
    setError('');
    setStatus('');
    setRow(record);
    setAction(a);
  }
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setStatus('');
    setError('');
    try {
      await work();
      setAction(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this change.');
    } finally {
      setBusy(false);
    }
  }
  async function replace(next: Instance, message: string) {
    setCatalog(
      await commit(
        scope,
        catalog!,
        list.map((d) => (d === db ? next : d)),
      ),
    );
    setStatus(message);
    record([{ category: 'Databases', message, notice: 'Changes' }]);
  }
  function save(data: FormData, fields: Column[]) {
    void run(async () => {
      const value = (key: string) => {
        const field = data.get(key);
        return typeof field === 'string' ? field : '';
      };
      const name = value('name').trim();
      if (action === 'New database') {
        identifier(
          name,
          list.map((d) => d.name),
        );
        const next: Instance = {
          id: crypto.randomUUID(),
          name,
          mode: value('mode'),
          tables: value('initial') === 'Sample products' ? [sample()] : [],
          backups: [],
        };
        setCatalog(await commit(scope, catalog!, [...list, next]));
        record([
          {
            category: 'Databases',
            message: 'Database created',
            notice: 'Changes',
          },
        ]);
        if (origin && !origin.id) link(next.id);
        browse(next.id);
        return;
      }
      if (!db) return;
      if (
        data.has('confirm') &&
        value('confirm') !== (action === 'Drop table' ? table?.name : db.name)
      )
        throw Error('The name does not match.');
      if (action === 'Delete database') {
        setCatalog(
          await commit(
            scope,
            catalog!,
            list.filter((d) => d !== db),
          ),
        );
        unlink(db.id);
        record([
          {
            category: 'Databases',
            message: 'Database deleted',
            notice: 'Changes',
          },
        ]);
        setQueries((previous) => ({ ...previous, [db.id]: [] }));
        browse();
        return;
      }
      if (action === 'Delete backup' || action === 'Restore backup') {
        const backup = db.backups.find((b) => b.at === snapshot)!;
        await replace(
          action === 'Delete backup'
            ? { ...db, backups: db.backups.filter((b) => b !== backup) }
            : { ...db, tables: backup.tables },
          action === 'Delete backup' ? 'Backup deleted.' : 'Backup restored.',
        );
        choose('');
        return;
      }
      if (action === 'New table') {
        const next = makeTable(name, fields, db.tables);
        await replace(
          { ...db, tables: [...db.tables, next] },
          'Table created.',
        );
        choose(name);
        return;
      }
      if (!table) return;
      if (action === 'Drop table') {
        await replace(
          { ...db, tables: db.tables.filter((t) => t !== table) },
          'Table dropped.',
        );
        choose('');
        return;
      }
      let next: Table;
      if (action === 'Import CSV') {
        const file = data.get('file') as File;
        if (file.size > 1048576) throw Error('Select a CSV file up to 1 MB.');
        next = fromCsv(table, await file.text());
      } else if (action === 'Delete row') {
        next = { ...table, rows: table.rows.filter((r) => r !== row) };
      } else {
        const record = [
          row?.[0] ?? parse(table.columns[0], String(table.next)),
          ...table.columns.slice(1).map((c, i) => parse(c, value('cell' + i))),
        ];
        next = row
          ? { ...table, rows: table.rows.map((r) => (r === row ? record : r)) }
          : { ...table, rows: [...table.rows, record], next: table.next + 1 };
      }
      await replace(
        { ...db, tables: db.tables.map((t) => (t === table ? next : t)) },
        action === 'Import CSV'
          ? 'CSV imported.'
          : action === 'Delete row'
            ? 'Row deleted.'
            : 'Row saved.',
      );
    });
  }
  const example = db
    ? 'mysql --host=127.0.0.1 --port=3306 --user=YOUR_USER --password ' +
      db.name
    : '';
  return (
    <main className="my">
      <div className="my-bar">
        {db ? (
          <>
            <button aria-label="All databases" onClick={() => browse()}>
              Databases
            </button>
            <ChevronRight />
            <h1>{db.name}</h1>
            <button
              className="sd-border"
              disabled={!db.tables.length}
              onClick={() => download(db.name + '.sql', dump(db))}
            >
              Export MySQL
            </button>
          </>
        ) : (
          <>
            <h1>Databases</h1>
            <button
              className="sd-primary"
              disabled={!catalog}
              onClick={() => show('New database')}
            >
              <Plus />
              New database
            </button>
          </>
        )}
      </div>
      <div className="sd-source-line">
        <span className="sd-tag">Browser preview</span>
        <p>
          {localOnly
            ? 'Tables, read-only queries and snapshots stay in this browser. No hosted MySQL service or connection credentials are used.'
            : db
              ? 'Tables and SQL exports use the browser copy. Choose MySQL server in SQL editor or Backups for live data.'
              : 'Browser databases and laptop MySQL servers are stored separately.'}
        </p>
      </div>
      {!localOnly && !db && <Server workspace={workspace} />}
      {origin && !origin.id && (
        <p>Choose or create a database to link to {origin.label}.</p>
      )}
      {!action && error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {!catalog && !error && <p role="status">Opening local databases…</p>}
      {catalog &&
        !db &&
        (list.length ? (
          <section className="my-list">
            {list.map((d) => (
              <button
                key={d.id}
                onClick={() => {
                  if (origin && !origin.id) link(d.id);
                  browse(d.id);
                }}
              >
                <Database />
                <b>{d.name}</b>
                <span>MySQL · {d.mode}</span>
                <span>Tables {d.tables.length}</span>
                <span>
                  Rows {d.tables.reduce((n, t) => n + t.rows.length, 0)}
                </span>
                <ChevronRight />
              </button>
            ))}
          </section>
        ) : (
          <section className="my-empty">
            <Database />
            <h2>No MySQL databases</h2>
            <p>Start with an empty schema or try the sample products table.</p>
          </section>
        ))}
      {db && (
        <>
          <div className="my-tabs">
            {visibleTabs.map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => {
                  setStatus('');
                  setError('');
                  setTab(t);
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === 'Tables' && (
            <Tables
              tables={db.tables}
              table={table}
              choose={(name) => {
                choose(name);
                setStatus('');
              }}
              show={show}
            />
          )}
          {tab === 'SQL editor' &&
            (localOnly ? (
              <Query
                tables={db.tables}
                table={table}
                history={queries[id] ?? []}
                remember={(sql) =>
                  setQueries((previous) => ({
                    ...previous,
                    [id]: [
                      sql,
                      ...(previous[id] ?? []).filter((q) => q !== sql),
                    ].slice(0, 20),
                  }))
                }
              />
            ) : (
              <LiveTools workspace={workspace} db={db} mode="query">
                <Query
                  tables={db.tables}
                  table={table}
                  history={queries[id] ?? []}
                  remember={(sql) =>
                    setQueries((previous) => ({
                      ...previous,
                      [id]: [
                        sql,
                        ...(previous[id] ?? []).filter((q) => q !== sql),
                      ].slice(0, 20),
                    }))
                  }
                />
              </LiveTools>
            ))}
          {tab === 'Backups' &&
            (localOnly ? (
              <section className="my-sub">
                <div className="my-bar">
                  <h2>Local snapshots</h2>
                  <button
                    className="sd-primary"
                    disabled={busy || db.backups.length >= 5}
                    onClick={() =>
                      void run(() =>
                        replace(
                          {
                            ...db,
                            backups: [
                              { at: Date.now(), tables: db.tables },
                              ...db.backups,
                            ],
                          },
                          'Backup created.',
                        ),
                      )
                    }
                  >
                    Create backup
                  </button>
                </div>
                <p>
                  Keep up to five snapshots here. Export MySQL for a separate
                  copy.
                </p>
                {!db.backups.length && <p>No backups yet.</p>}
                {db.backups.map((b) => (
                  <div className="my-bar" key={b.at}>
                    <b>{new Date(b.at).toLocaleString('en-GB')}</b>
                    <span>Tables {b.tables.length}</span>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setSnapshot(b.at);
                        show('Restore backup');
                      }}
                    >
                      Restore
                    </button>
                    <button
                      disabled={busy}
                      className="sd-danger"
                      onClick={() => {
                        setSnapshot(b.at);
                        show('Delete backup');
                      }}
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </section>
            ) : (
              <LiveTools workspace={workspace} db={db} mode="backup">
                <section className="my-sub">
                  <div className="my-bar">
                    <h2>Local snapshots</h2>
                    <button
                      className="sd-primary"
                      disabled={busy || db.backups.length >= 5}
                      onClick={() =>
                        void run(() =>
                          replace(
                            {
                              ...db,
                              backups: [
                                { at: Date.now(), tables: db.tables },
                                ...db.backups,
                              ],
                            },
                            'Backup created.',
                          ),
                        )
                      }
                    >
                      Create backup
                    </button>
                  </div>
                  <p>
                    Keep up to five snapshots here. Export MySQL for a separate
                    copy.
                  </p>
                  {!db.backups.length && <p>No backups yet.</p>}
                  {db.backups.map((b) => (
                    <div className="my-bar" key={b.at}>
                      <b>{new Date(b.at).toLocaleString('en-GB')}</b>
                      <span>Tables {b.tables.length}</span>
                      <button
                        disabled={busy}
                        onClick={() => {
                          setSnapshot(b.at);
                          show('Restore backup');
                        }}
                      >
                        Restore
                      </button>
                      <button
                        disabled={busy}
                        className="sd-danger"
                        onClick={() => {
                          setSnapshot(b.at);
                          show('Delete backup');
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </section>
              </LiveTools>
            ))}
          {tab === 'Connection' && !localOnly && (
            <section className="my-sub">
              <Server workspace={workspace} db={db} />
              <h2>MySQL client example</h2>
              <p>
                For a separate MySQL server with TCP enabled, create the
                database first and replace YOUR_USER.
              </p>
              <pre>{example}</pre>
              <button
                className="sd-border"
                onClick={() =>
                  void run(async () => {
                    await navigator.clipboard.writeText(example);
                    setStatus('Example copied.');
                  })
                }
              >
                Copy command
              </button>
              <p>
                In the MySQL client, use SOURCE with the path to your exported
                SQL file.
              </p>
              <button
                className="sd-danger"
                onClick={() => show('Delete database')}
              >
                Delete database
              </button>
            </section>
          )}
        </>
      )}
      {action &&
        (action === 'New database' || db) &&
        (action !== 'Drop table' || table) && (
          <Editor
            action={action}
            close={() => {
              setAction(undefined);
              setError('');
            }}
            save={save}
            db={db}
            table={table}
            row={row}
            busy={busy}
            error={error}
          />
        )}
    </main>
  );
}
