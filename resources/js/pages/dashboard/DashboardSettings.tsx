import { useState } from 'react';
import { useTheme } from 'next-themes';
import { sources, startPages, type Preview, type Workspace } from './preview';
import './settings.css';
import { Snapshots } from './Snapshots';

type Props = {
  snapshots: boolean;
  data: Preview;
  space: Workspace;
  name: string;
  save: (next: Preview) => void;
  warning: string;
  manage: () => void;
  notifications: () => void;
};

export default function DashboardSettings({
  snapshots,
  data,
  space,
  name,
  save,
  warning,
  manage,
  notifications,
}: Props) {
  const { theme, setTheme } = useTheme();
  const current = data.nickname || name;
  const [draft, setDraft] = useState(current);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  function updateName(value: string) {
    const next = value.trim();
    setMessage('');
    if (!next) return setError('Enter a display name.');
    if (
      data.spaces.some((w) =>
        w.members.some((m) => m.name.toLowerCase() === next.toLowerCase()),
      )
    )
      return setError('A workspace member already uses this name.');
    save({ ...data, nickname: next === name ? undefined : next });
    setDraft(next);
    setError('');
    setMessage('Display name updated.');
  }
  return (
    <main className="sd-settings">
      <div className="sd-page-heading">
        <div>
          <h1>Settings</h1>
          <p>Manage your profile and defaults for {space.name}.</p>
        </div>
        <span className="sd-tag">Browser preview</span>
      </div>
      {warning && <p role="alert">{warning}</p>}
      <section className="sd-panel">
        <div className="sd-panel-head">
          <h2>Account</h2>
        </div>
        <div className="st-row">
          <div>
            <label htmlFor="st-name">Display name</label>
            <p>Signed in as {name}. Your login stays the same.</p>
          </div>
          <div>
            <input
              id="st-name"
              maxLength={42}
              autoComplete="off"
              value={draft}
              aria-invalid={!!error}
              aria-describedby="st-feedback"
              onChange={(e) => {
                setDraft(e.target.value);
                setError('');
                setMessage('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing)
                  updateName(draft);
                if (e.key === 'Escape') {
                  setDraft(current);
                  setMessage('');
                  setError('');
                }
              }}
            />
            <div className="st-actions">
              <button
                className="sd-primary"
                disabled={draft === current}
                onClick={() => updateName(draft)}
              >
                Save name
              </button>
              {current !== name && (
                <button onClick={() => updateName(name)}>
                  Use account name
                </button>
              )}
            </div>
            <div id="st-feedback">
              {error ? (
                <p role="alert">{error}</p>
              ) : (
                <p role="status">{message}</p>
              )}
            </div>
          </div>
        </div>
        <div className="st-row">
          <div>
            <label htmlFor="st-start">Start page</label>
            <p>Direct links still open their destination.</p>
          </div>
          <select
            id="st-start"
            value={data.startPage || startPages[0]}
            onChange={(e) =>
              save({ ...data, startPage: startPages[e.target.selectedIndex] })
            }
          >
            {startPages.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
        <div className="st-row">
          <div>
            <label htmlFor="st-theme">Appearance</label>
            <p>Applies to this browser across accounts.</p>
          </div>
          <select
            id="st-theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
      </section>
      <section className="sd-panel">
        <div className="sd-panel-head">
          <h2>Workspace</h2>
        </div>
        <div className="st-row">
          <div>
            <b>{space.name}</b>
            <p>
              {space.id === 'personal'
                ? 'Personal workspace'
                : space.members.length +
                  1 +
                  ' ' +
                  (space.members.length ? 'members' : 'member') +
                  ' including you'}
            </p>
          </div>
          <button className="sd-border" onClick={manage}>
            Manage workspace
          </button>
        </div>
        <div className="st-row">
          <div>
            <label htmlFor="st-source">Default project source</label>
            <p>You can choose a different source for each new project.</p>
          </div>
          <select
            id="st-source"
            value={space.defaultSource || sources[0]}
            onChange={(e) => {
              const defaultSource = sources[e.target.selectedIndex];
              save({
                ...data,
                spaces: data.spaces.map((w) =>
                  w === space ? { ...w, defaultSource } : w,
                ),
              });
            }}
          >
            {sources.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="st-row">
          <div>
            <b>Notifications</b>
            <p>Choose which events reach this workspace’s inbox.</p>
          </div>
          <button className="sd-border" onClick={notifications}>
            Open notifications
          </button>
        </div>
      </section>
      {snapshots && <Snapshots data={data} space={space} save={save} />}
    </main>
  );
}
