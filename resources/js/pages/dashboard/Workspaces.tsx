import { useState } from 'react';
import { Check, UserRound, Users, Trash2 } from 'lucide-react';
import type { Member, Preview, Workspace } from './preview';

export function Workspaces({
  account,
  data,
  space,
  owner,
  save,
  switchTo,
}: {
  account: string;
  data: Preview;
  space: Workspace;
  owner: string;
  save: (data: Preview) => void;
  switchTo: (data: Preview) => void;
}) {
  const [mode, setMode] = useState<'switch' | 'create' | 'rename' | 'delete'>(
    'switch',
  );
  const [error, setError] = useState('');
  const [value, setValue] = useState('');
  const [role, setRole] = useState<Member['role']>('Member');
  function edit(changes: Partial<Workspace>) {
    save({
      ...data,
      spaces: data.spaces.map((w) => (w === space ? { ...w, ...changes } : w)),
    });
  }
  function change(next: typeof mode) {
    setValue(next === 'rename' ? space.name : '');
    setMode(next);
    setError('');
  }
  const team = space.id !== 'personal';
  const name = value.trim();
  if (mode === 'delete')
    return (
      <>
        <p>Remove {space.name} and its sample team from this browser?</p>
        <button
          className="sd-danger"
          onClick={async () => {
            try {
              const { loadStorage } = await import('./storage/objects');
              const { loadBilling, write, settle } =
                await import('./billing/store');
              const scope = account + ':' + space.id;
              const billing = await loadBilling(scope);
              if (settle(billing).next.plan !== 'Free')
                return setError(
                  'End this workspace’s subscription in Billing before removing it.',
                );
              const { load } = await import('./mysql/model');
              if ((await load(account + ':' + space.id)).databases.length)
                return setError(
                  'Remove the databases in this workspace first.',
                );
              const data = await loadStorage(account + ':' + space.id);
              if (
                data.buckets.length ||
                (await loadStorage('disk:' + space.id)).buckets.length
              )
                return setError(
                  'Delete this workspace’s storage buckets before removing the workspace.',
                );
              const { localData } = await import('./localData');
              if ((await (await localData('mysql/' + space.id)).json()).name)
                return setError(
                  'Remove the MySQL server before deleting this workspace.',
                );
              if (billing.revision) await write(scope, billing, true);
            } catch {
              return setError('Could not check local storage. Try again.');
            }
            switchTo({
              ...data,
              active: 'personal',
              spaces: data.spaces.filter((w) => w !== space),
            });
          }}
        >
          Confirm workspace deletion
        </button>
        {error && <p role="alert">{error}</p>}
        <button onClick={() => change('switch')}>Cancel</button>
      </>
    );
  if (mode !== 'switch')
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name) return setError('Enter a workspace name.');
          if (
            data.spaces.some(
              (w) =>
                (mode === 'create' || w !== space) &&
                w.name.toLowerCase() === name.toLowerCase(),
            )
          )
            return setError('This workspace name is already in use.');
          if (mode === 'rename') {
            edit({ name });
            change('switch');
            return;
          }
          const id = crypto.randomUUID();
          switchTo({
            ...data,
            active: id,
            spaces: [...data.spaces, { id, name, projects: [], members: [] }],
          });
        }}
      >
        <label>
          Workspace name
          <input
            required
            maxLength={42}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Studio name"
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="sd-primary" type="submit">
          {mode === 'rename' ? 'Save name' : 'Create workspace'}
        </button>
        <button type="button" onClick={() => change('switch')}>
          Cancel
        </button>
      </form>
    );
  return (
    <>
      <div>
        {data.spaces.map((w) => (
          <button
            className="sd-space"
            key={w.id}
            onClick={() => switchTo({ ...data, active: w.id })}
          >
            {w.id === 'personal' ? <UserRound /> : <Users />}
            <span>{w.name}</span>
            {space === w && <Check />}
          </button>
        ))}
      </div>
      <button className="sd-border" onClick={() => change('create')}>
        New workspace
      </button>
      <div className="sd-line">
        <h2>{space.name}</h2>
        {team && <button onClick={() => change('rename')}>Rename</button>}
      </div>
      <div className="sd-line">
        <strong>{owner}</strong>
        <p>Owner</p>
      </div>
      {team ? (
        <>
          <p>
            Local team preview. Adding a name sends no invitation and grants no
            access.
          </p>
          {space.members.map((member) => (
            <div className="sd-member" key={member.name}>
              <strong>{member.name}</strong>
              <select
                aria-label={'Role for ' + member.name}
                value={member.role}
                onChange={(e) =>
                  edit({
                    members: space.members.map((m) =>
                      m === member
                        ? {
                            ...m,
                            role:
                              e.target.value === 'Viewer' ? 'Viewer' : 'Member',
                          }
                        : m,
                    ),
                  })
                }
              >
                <option>Member</option>
                <option>Viewer</option>
              </select>
              <button
                aria-label={'Remove ' + member.name}
                onClick={() =>
                  edit({ members: space.members.filter((m) => m !== member) })
                }
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (
                !name ||
                [owner, ...space.members.map((m) => m.name)].some(
                  (n) => n.toLowerCase() === name.toLowerCase(),
                )
              )
                return setError('Enter a unique display name.');
              edit({ members: [...space.members, { name, role }] });
              change('switch');
            }}
          >
            <div className="sd-member">
              <input
                required
                maxLength={32}
                value={value}
                aria-label="Display name"
                placeholder="Display name"
                onChange={(e) => setValue(e.target.value)}
              />
              <select
                aria-label="Team role"
                value={role}
                onChange={(e) =>
                  setRole(e.target.value === 'Viewer' ? 'Viewer' : 'Member')
                }
              >
                <option>Member</option>
                <option>Viewer</option>
              </select>
              <button type="submit" className="sd-primary">
                Add
              </button>
            </div>
            {error && <p role="alert">{error}</p>}
          </form>
          {space.projects.length ? (
            <p>Delete all projects before removing this workspace.</p>
          ) : (
            <button className="sd-danger" onClick={() => change('delete')}>
              Delete workspace
            </button>
          )}
        </>
      ) : (
        <p>Create a team workspace to manage sample members.</p>
      )}
    </>
  );
}
