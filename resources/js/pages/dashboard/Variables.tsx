import { useState } from 'react';
import { useActivity } from './observe/journal';
import { Copy, Eye, EyeOff, Pencil, Trash2 } from 'lucide-react';

type Props = {
  project: string;
  service: string;
  store: Map<string, Map<string, string>>;
  database?: string;
};
const valid = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
export function Variables({ service, store, database, project }: Props) {
  const record = useActivity();
  const [shared, setShared] = useState(false);
  const scope = shared ? '*' : service;
  const values = store.get(scope) ?? new Map<string, string>();
  const [mode, setMode] = useState<'edit' | 'bulk' | 'remove'>();
  const [original, setOriginal] = useState('');
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [visible, setVisible] = useState('');
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const [, refresh] = useState(0);
  function reset() {
    setOriginal('');
    setValue('');
    setName('');
    setVisible('');
    setMessage('');
    setProblem('');
    setMode(undefined);
  }
  function save(next: Map<string, string>) {
    store.set(scope, next);
    record([
      {
        category: 'Services',
        message: shared
          ? 'Shared variables updated'
          : 'Service variables updated',
        notice: 'Changes',
        project,
        service: shared ? undefined : service,
      },
    ]);
    refresh((n) => n + 1);
    reset();
    setMessage('Updated in tab memory.');
  }
  function submit() {
    const next = new Map(values);
    if (mode === 'edit') {
      const key = name.trim();
      if (!valid.test(key))
        return setProblem(
          'Use letters, digits and underscores. Start with a letter or underscore.',
        );
      if (key !== original && next.has(key))
        return setProblem('This name already exists in the current scope.');
      if (original) next.delete(original);
      next.set(key, value);
    } else {
      const seen = new Set<string>();
      const lines = value.split(/\r?\n/);
      for (const [index, line] of lines.entries()) {
        if (!line.trim() || line.trim().startsWith('#')) continue;
        const eq = line.indexOf('=');
        const key = line.slice(0, eq).trim();
        if (eq < 1 || !valid.test(key) || seen.has(key))
          return setProblem(
            'Invalid or duplicate key on line ' + (index + 1) + '.',
          );
        let val = line.slice(eq + 1).trim();
        if (val[0] === '"' || val[0] === "'") {
          if (val.length < 2 || val.at(-1) !== val[0])
            return setProblem('Unclosed quote on line ' + (index + 1) + '.');
          val = val.slice(1, -1);
        }
        seen.add(key);
        next.set(key, val);
      }
      if (!seen.size) return setProblem('Enter at least one KEY=value line.');
    }
    save(next);
  }
  const inherited = Array.from(store.get('*')?.keys() ?? []).filter(
    (k) => !values.has(k),
  );
  return (
    <>
      <p>
        Sample values only. Do not enter real secrets. Values stay in memory
        until you reload or sign out.
      </p>
      {mode === 'remove' ? (
        <>
          <p>
            Remove {original} from{' '}
            {shared ? 'all services in this project' : service}?
          </p>
          <div className="sv-actions">
            <button
              className="sd-danger"
              onClick={() => {
                const next = new Map(values);
                next.delete(original);
                save(next);
              }}
            >
              Confirm removal
            </button>
            <button onClick={reset}>Cancel</button>
          </div>
        </>
      ) : mode ? (
        <form
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {mode === 'bulk' ? (
            <>
              <label>
                Import .env
                <input
                  type="file"
                  accept=".env,.txt,text/plain"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 65536)
                      return setProblem('Choose a sample file under 64 KB.');
                    try {
                      setValue(await file.text());
                      setProblem('');
                    } catch {
                      setProblem('Could not read this file.');
                    }
                  }}
                />
              </label>
              <label>
                KEY=value per line
                <textarea
                  rows={8}
                  maxLength={65536}
                  spellCheck={false}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
              <p>Matching keys will be replaced. Other keys stay unchanged.</p>
            </>
          ) : (
            <>
              <label>
                Variable name
                <input
                  value={name}
                  required
                  spellCheck={false}
                  placeholder="APP_ENV"
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Variable value
                <input
                  type={visible ? 'text' : 'password'}
                  value={value}
                  autoComplete="new-password"
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
              <button
                type="button"
                onClick={() => setVisible(visible ? '' : 'editing')}
              >
                {visible ? 'Hide value' : 'Show value'}
              </button>
            </>
          )}
          {problem && <p role="alert">{problem}</p>}
          <div className="sv-actions">
            <button className="sd-primary" type="submit">
              {mode === 'bulk' ? 'Apply variables' : 'Save variable'}
            </button>
            <button type="button" onClick={reset}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="sv-actions">
            <button
              aria-pressed={!shared}
              onClick={() => {
                reset();
                setShared(false);
              }}
            >
              Service
            </button>
            <button
              aria-pressed={shared}
              onClick={() => {
                reset();
                setShared(true);
              }}
            >
              Shared
            </button>
          </div>
          <div className="sv-actions">
            <button
              className="sd-primary"
              onClick={() => {
                reset();
                setMode('edit');
              }}
            >
              Add variable
            </button>
            <button
              className="sd-border"
              onClick={() => {
                reset();
                setMode('bulk');
              }}
            >
              Bulk import
            </button>
          </div>
          <p>
            {shared
              ? 'Shared across this project. Service values override matching keys.'
              : 'These values apply only to ' + service + '.'}
          </p>
          {values.size === 0 && <p>No variables in this scope.</p>}
          {Array.from(values, ([key, val]) => (
            <div className="sv-variable" key={key}>
              <div>
                <code>{key}</code>
                <p>{visible === key ? val || '(empty)' : '••••••••'}</p>
              </div>
              <button
                aria-label={(visible === key ? 'Hide ' : 'Reveal ') + key}
                onClick={() => setVisible(visible === key ? '' : key)}
              >
                {visible === key ? <EyeOff /> : <Eye />}
              </button>
              <button
                aria-label={'Copy ' + key}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(val);
                    setMessage('Value copied.');
                  } catch {
                    setMessage('Clipboard unavailable.');
                  }
                }}
              >
                <Copy />
              </button>
              <button
                aria-label={'Edit ' + key}
                onClick={() => {
                  reset();
                  setMode('edit');
                  setOriginal(key);
                  setName(key);
                  setValue(val);
                }}
              >
                <Pencil />
              </button>
              <button
                aria-label={'Remove ' + key}
                onClick={() => {
                  reset();
                  setOriginal(key);
                  setMode('remove');
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          {!shared && inherited.length > 0 && (
            <p>Inherited from project · {inherited.join(', ')}</p>
          )}
          {!shared && database && !values.has('DATABASE_URL') && (
            <button
              className="sd-border"
              onClick={() => {
                reset();
                setMode('edit');
                setName('DATABASE_URL');
                setValue('$' + '{' + database + '.MYSQL_URL}');
              }}
            >
              Reference {database} connection
            </button>
          )}
          {message && <p role="status">{message}</p>}
        </>
      )}
    </>
  );
}
