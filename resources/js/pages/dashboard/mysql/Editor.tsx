import { useState } from 'react';
import { Modal } from '../Modal';
import {
  types,
  type Column,
  type Instance,
  type Table,
  type Row,
} from './model';
import type { Action } from './Tables';

export function Editor({
  managed = false,
  action,
  close,
  save,
  db,
  table,
  row,
  busy,
  error,
}: {
  managed?: boolean;
  action: Action;
  close: () => void;
  save: (data: FormData, fields: Column[]) => void;
  db?: Instance;
  table?: Table;
  row?: Row;
  busy: boolean;
  error: string;
}) {
  const [fields, setFields] = useState<Column[]>([
    { name: '', type: 'VARCHAR(255)' },
  ]);
  function change(i: number, patch: Partial<Column>) {
    setFields(fields.map((c, j) => (i === j ? { ...c, ...patch } : c)));
  }
  const destructive = /^(Delete|Drop|Restore)/.test(action);
  return (
    <Modal title={action} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(new FormData(e.currentTarget), fields);
        }}
      >
        {action === 'New database' && (
          <>
            <label>
              Database name
              <input
                name="name"
                required
                maxLength={64}
                placeholder="storefront"
              />
            </label>
            {managed ? (
              <p>
                Private database on shared MySQL. It starts empty and is
                accessible from this dashboard.
              </p>
            ) : (
              <>
                <label>
                  MySQL preview
                  <select name="mode">
                    <option>Shared</option>
                    <option>Dedicated</option>
                  </select>
                </label>
                <label>
                  Initial data
                  <select name="initial">
                    <option>Empty database</option>
                    <option>Sample products</option>
                  </select>
                </label>
                <p>
                  Both modes use this browser only. Use sample data and keep
                  credentials out of the preview.
                </p>
              </>
            )}
          </>
        )}
        {action === 'New table' && (
          <>
            <label>
              Table name
              <input name="name" required maxLength={64} />
            </label>
            <p>id · INT · Primary key, auto-increment</p>
            {fields.map((c, i) => (
              <div className="my-fields" key={i}>
                <label>
                  Column {i + 1}
                  <input
                    required
                    maxLength={64}
                    value={c.name}
                    onChange={(e) => change(i, { name: e.target.value })}
                  />
                </label>
                <label>
                  Type {i + 1}
                  <select
                    value={c.type}
                    onChange={(e) =>
                      change(i, { type: e.target.value as Column['type'] })
                    }
                  >
                    {types.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                {fields.length > 1 && (
                  <button
                    type="button"
                    aria-label={'Remove column ' + (i + 1)}
                    onClick={() => setFields(fields.filter((_, j) => i !== j))}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              className="sd-border"
              disabled={fields.length >= 20}
              onClick={() =>
                setFields([...fields, { name: '', type: 'VARCHAR(255)' }])
              }
            >
              Add column
            </button>
          </>
        )}
        {(action === 'Insert row' || action === 'Edit row') && (
          <>
            <p>
              {table!.name} · id {row?.[0] ?? table!.next}
            </p>
            {table!.columns.slice(1).map((c, i) => {
              const props = { name: 'cell' + i, defaultValue: row?.[i + 1] };
              return (
                <label key={c.name}>
                  {c.name} · {c.type}
                  {c.type === 'BOOLEAN' ? (
                    <select {...props}>
                      <option value="0">False</option>
                      <option value="1">True</option>
                    </select>
                  ) : c.type === 'TEXT' ? (
                    <textarea {...props} />
                  ) : (
                    <input
                      {...props}
                      type={c.type === 'DATE' ? 'date' : 'text'}
                    />
                  )}
                </label>
              );
            })}
          </>
        )}
        {action === 'Import CSV' && (
          <>
            <p>
              Append up to 1 MB. Include headers in this order. You can omit id.
            </p>
            <code>{table!.columns.map((c) => c.name).join(', ')}</code>
            <label>
              CSV file
              <input name="file" required type="file" accept=".csv,text/csv" />
            </label>
          </>
        )}
        {action === 'Delete row' && (
          <p>
            Delete row {row![0]} from {table!.name}?
          </p>
        )}
        {action === 'Drop table' && (
          <p>
            Drop {table!.name} and all {table!.rows.length} rows?
          </p>
        )}
        {action === 'Delete database' && (
          <p>
            {managed
              ? 'This permanently removes the database, its tables and its private snapshots.'
              : 'All tables and local backups will be removed. Linked services will lose this reference.'}
          </p>
        )}
        {action === 'Delete backup' && <p>Remove this snapshot permanently?</p>}
        {action === 'Restore backup' && (
          <p>
            Replace all current tables and rows with this snapshot? Later edits
            will be lost.
          </p>
        )}
        {(action === 'Drop table' ||
          action === 'Delete database' ||
          action === 'Restore backup') && (
          <label>
            Type {action === 'Drop table' ? table!.name : db!.name} to confirm
            <input required name="confirm" />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          className={destructive ? 'sd-danger sd-border' : 'sd-primary'}
          disabled={busy}
        >
          {busy
            ? 'Saving…'
            : destructive
              ? 'Confirm ' + action.toLowerCase()
              : action === 'New database'
                ? 'Create database'
                : action === 'New table'
                  ? 'Create table'
                  : action === 'Edit row'
                    ? 'Save changes'
                    : action}
        </button>
      </form>
    </Modal>
  );
}
