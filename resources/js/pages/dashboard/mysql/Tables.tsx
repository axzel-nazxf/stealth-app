import { useState } from 'react';
import {
  Plus,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowDown,
  ArrowUp,
  Trash2,
  Table2,
} from 'lucide-react';
import { csv, download, schema, type Table, type Row } from './model';
export type Action =
  | 'New database'
  | 'Delete database'
  | 'New table'
  | 'Drop table'
  | 'Insert row'
  | 'Edit row'
  | 'Delete row'
  | 'Import CSV'
  | 'Restore backup'
  | 'Delete backup';
export function Tables({
  tables,
  table,
  choose,
  show,
}: {
  tables: Table[];
  table?: Table;
  choose: (name: string) => void;
  show: (name: Action, row?: Row) => void;
}) {
  return (
    <div className="my-layout">
      <section className="my-tables">
        <button className="sd-border" onClick={() => show('New table')}>
          <Plus />
          New table
        </button>
        {tables.map((t) => (
          <button
            key={t.name}
            aria-current={t === table ? 'true' : undefined}
            onClick={() => choose(t.name)}
          >
            <Table2 />
            <span>{t.name}</span>
            <small>{t.rows.length}</small>
          </button>
        ))}
      </section>
      {table ? (
        <Grid key={table.name} table={table} show={show} />
      ) : (
        <div className="my-empty">
          <h2>No tables yet</h2>
          <p>
            Create a table to define its columns and import your first rows.
          </p>
        </div>
      )}
    </div>
  );
}
function Grid({
  table: t,
  show,
}: {
  table: Table;
  show: (name: Action, row?: Row) => void;
}) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [desc, setDesc] = useState(false);
  const [page, setPage] = useState(0);
  const rows = t.rows
    .filter((row) =>
      row.some((v) => String(v).toLowerCase().includes(query.toLowerCase())),
    )
    .sort((a, b) => {
      const x = a[index],
        y = b[index];
      return (
        (desc ? -1 : 1) *
        (typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y)))
      );
    });
  const start =
    Math.min(page, Math.max(0, Math.ceil(rows.length / 25) - 1)) * 25;
  return (
    <section className="my-grid">
      <div className="my-bar">
        <h2>{t.name}</h2>
        <button className="sd-primary" onClick={() => show('Insert row')}>
          <Plus />
          Insert row
        </button>
        <button onClick={() => show('Import CSV')}>
          <ArrowUpFromLine />
          Import CSV
        </button>
        <button onClick={() => download(t.name + '.csv', csv(t))}>
          <ArrowDownToLine />
          Export CSV
        </button>
      </div>
      <label className="my-search">
        Filter rows
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setPage(0);
            setQuery(e.target.value);
          }}
        />
      </label>
      <div
        className="my-scroll"
        tabIndex={0}
        role="region"
        aria-label="Table data"
      >
        <table>
          <thead>
            <tr>
              <th>Actions</th>
              {t.columns.map((c, i) => (
                <th
                  key={c.name}
                  aria-sort={
                    index === i ? (desc ? 'descending' : 'ascending') : 'none'
                  }
                >
                  <button
                    onClick={() => {
                      setIndex(i);
                      setDesc(i === index && !desc);
                      setPage(0);
                    }}
                  >
                    {c.name}
                    {index === i && (desc ? <ArrowDown /> : <ArrowUp />)}
                  </button>
                  <span>
                    {c.type}
                    {i === 0 ? ' · PK' : ''}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(start, start + 25).map((row) => (
              <tr key={row[0]}>
                <td>
                  <div className="my-bar">
                    <button
                      aria-label={'Edit row ' + row[0]}
                      onClick={() => show('Edit row', row)}
                    >
                      Edit
                    </button>
                    <button
                      className="sd-danger"
                      aria-label={'Delete row ' + row[0]}
                      onClick={() => show('Delete row', row)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </td>
                {row.map((v, i) => (
                  <td key={i}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p>
          {query
            ? 'No matching rows.'
            : 'No rows. Insert a row or import a CSV file.'}
        </p>
      )}
      <div className="my-bar">
        <span>
          {rows.length ? start + 1 : 0}–{Math.min(start + 25, rows.length)} of{' '}
          {rows.length}
        </span>
        <button disabled={!start} onClick={() => setPage(start / 25 - 1)}>
          Previous
        </button>
        <button
          disabled={start + 25 >= rows.length}
          onClick={() => setPage(start / 25 + 1)}
        >
          Next
        </button>
      </div>
      <details>
        <summary>MySQL definition</summary>
        <pre>{schema(t)}</pre>
        <button className="sd-danger" onClick={() => show('Drop table')}>
          Drop table
        </button>
      </details>
    </section>
  );
}
