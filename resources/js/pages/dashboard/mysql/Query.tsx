import { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { localData } from '../localData';
import { quote, type Table } from './model';

type Result = { columns: string[]; rows: string[][]; error?: string };
export default function Query({
  tables,
  table,
  history,
  remember,
  execute,
  server,
}: {
  tables: Table[];
  table?: Table;
  history: string[];
  remember: (sql: string) => void;
  execute?: (sql: string) => Promise<Result>;
  server?: { url: string; revision: string; name: string };
}) {
  const [sql, setSql] = useState(
    table
      ? 'SELECT * FROM ' + quote(table.name) + ' LIMIT 100;'
      : 'SELECT 1 AS result;',
  );
  const [result, setResult] = useState<Result>();
  const [running, setRunning] = useState(false);
  const [pending, ask] = useState('');
  const job = useRef<() => void>(() => {});
  useEffect(() => () => job.current(), []);
  function run(confirmed = false) {
    if (running) return;
    setResult(undefined);
    if (execute) {
      setRunning(true);
      remember(sql);
      void execute(sql)
        .then(setResult)
        .catch((error: unknown) =>
          setResult({
            columns: [],
            rows: [],
            error:
              error instanceof Error ? error.message : 'Unable to run query.',
          }),
        )
        .finally(() => setRunning(false));
      return;
    }
    if (server) {
      const write = /^\s*(insert|update|delete)\s/i.test(sql);
      if (!/^\s*select\s/i.test(sql) && !write) {
        setResult({
          columns: [],
          rows: [],
          error: 'Use SELECT, INSERT, UPDATE or DELETE.',
        });
        return;
      }
      if (write && (!confirmed || pending !== sql)) {
        ask(sql);
        return;
      }
      ask('');
      setRunning(true);
      remember(sql);
      void localData(server.url + '/query', 'POST', {
        sql,
        revision: server.revision,
        confirm: write,
      })
        .then((res) => res.json())
        .then(setResult)
        .catch(() =>
          setResult({
            columns: [],
            rows: [],
            error: 'Check the server and submit one statement at a time.',
          }),
        )
        .finally(() => setRunning(false));
      return;
    }
    const worker = new Worker(new URL('./query.worker.ts', import.meta.url), {
      type: 'module',
    });
    const timeout = setTimeout(
      () =>
        finish({
          error: 'Query stopped after five seconds.',
          columns: [],
          rows: [],
        }),
      5000,
    );
    job.current = () => {
      clearTimeout(timeout);
      worker.terminate();
    };
    function finish(data: Result) {
      job.current();
      setRunning(false);
      setResult(data);
    }
    worker.onmessage = (e) => finish(e.data);
    worker.onerror = () =>
      finish({
        error: 'Query engine unavailable. Reload and try again.',
        columns: [],
        rows: [],
      });
    setRunning(true);
    remember(sql);
    worker.postMessage({ sql, tables });
  }
  return (
    <section className="my-query">
      <label>
        SQL query
        <textarea
          spellCheck={false}
          value={sql}
          maxLength={4096}
          disabled={running}
          onChange={(e) => {
            setSql(e.target.value);
            ask('');
            setResult(undefined);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              run();
            }
          }}
        />
      </label>
      <div className="my-bar">
        <button
          className="sd-primary"
          disabled={!sql.trim() || running}
          onClick={() => run()}
        >
          <Play />
          {running ? 'Running…' : 'Run query'}
        </button>
        <span>Ctrl + Enter</span>
        {history.length > 0 && (
          <label>
            Session history
            <select
              disabled={running}
              value=""
              onChange={(e) => {
                setSql(history[Number(e.target.value)]);
                ask('');
                setResult(undefined);
              }}
            >
              <option value="" disabled>
                Choose query
              </option>
              {history.map((q, i) => (
                <option key={q} value={i}>
                  {q.slice(0, 65)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p>
        {execute
          ? 'MySQL · Read only. Use SELECT with one table, WHERE, ORDER BY and LIMIT. Supports COUNT, SUM, MIN, MAX and AVG. Up to 100 rows or 1 MiB.'
          : server
            ? 'MySQL · ' +
              server.name +
              ' · SELECT, INSERT, UPDATE or DELETE. Results stop at 100 rows or 5 seconds.'
            : 'Read-only SQLite preview. MySQL-specific syntax may differ. Results stop at 100 rows or 5 seconds.'}
      </p>
      {server && pending && (
        <div className="my-bar">
          <p>
            Apply this statement to {server.name}? This changes server data.
          </p>
          <button onClick={() => ask('')}>Cancel</button>
          <button className="sd-danger" onClick={() => run(true)}>
            Confirm write
          </button>
        </div>
      )}
      {result?.error ? (
        <p role="alert">{result.error}</p>
      ) : (
        result && (
          <>
            <h2>
              Results ·{' '}
              {result.rows.length > 100 ? 'First 100' : result.rows.length}
            </h2>
            <div className="my-scroll" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    {result.columns.map((c, i) => (
                      <th key={i}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.slice(0, 100).map((row, i) => (
                    <tr key={i}>
                      {row.map((v, j) => (
                        <td key={j}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      )}
    </section>
  );
}
