import { useEffect, useState } from 'react';
import {
  loadStorage,
  objectPath,
  readFile,
  type Entry,
} from './storage/objects';

type Revision = { version: number; at: string };
export async function siteRequest(
  id: string,
  method = 'GET',
  body?: unknown,
): Promise<Revision[]> {
  if (!/^[a-z0-9-]{36}$/.test(id)) throw new Error('Invalid site identifier.');
  const token = document.cookie
    .split('; ')
    .find((v) => v.startsWith('XSRF-TOKEN='))
    ?.slice(11);
  const response = await fetch('/dashboard/sites/' + id, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': decodeURIComponent(token ?? ''),
    },
    cache: 'no-store',
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 409)
      throw new Error(
        'Another session changed this site. Reopen Static site before continuing.',
      );
    if (response.status === 422)
      throw new Error(
        'Choose HTML with a supported element such as a paragraph or heading.',
      );
    throw new Error(
      'Could not update the local site. Check the file and your session.',
    );
  }
  return response.json();
}
export default function StaticSite({
  id,
  scope,
  release,
  back,
}: {
  id: string;
  scope: string;
  release: (label: string) => void;
  back: () => void;
}) {
  const [items, set] = useState<Revision[]>([]);
  const [files, catalog] = useState<
    { item: Entry; path: string; store: string }[]
  >([]);
  const [selected, select] = useState('');
  const [confirm, ask] = useState(false);
  const [busy, wait] = useState(true);
  const [error, warn] = useState('');
  const version = items[0]?.version ?? 0;
  useEffect(() => {
    let active = true;
    const disk = 'disk:' + scope.split(':').at(-1);
    Promise.all([siteRequest(id), loadStorage(scope), loadStorage(disk)])
      .then(([result, data, laptop]) => {
        if (!active) return;
        set(result);
        catalog(
          [data, laptop].flatMap((source) =>
            source.buckets.flatMap((b) =>
              b.items
                .filter((item) => item.blob && /\.html?$/i.test(item.name))
                .map((item) => ({
                  item,
                  store: source === data ? scope : disk,
                  path:
                    (source === data ? '' : 'Laptop · ') +
                    b.name +
                    '/' +
                    objectPath(b.items, item),
                })),
            ),
          ),
        );
      })
      .catch(() => {
        if (active)
          warn(
            'Could not load site or storage. Reopen this panel to try again.',
          );
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [id, scope]);
  const [file, upload] = useState<File>();
  async function change(method: string, target?: number) {
    wait(true);
    warn('');
    try {
      let content: string | undefined;
      if (method === 'POST') {
        const blob = selected
          ? await readFile(
              files[Number(selected)].store,
              files[Number(selected)].item,
            )
          : file;
        if (!blob || blob.size > 524288)
          throw new Error('Choose an HTML file up to 512 KB.');
        content = await blob.text();
      }
      const next = await siteRequest(id, method, { version, content, target });
      set(next);
      release(
        method === 'DELETE'
          ? 'Unpublished static site'
          : method === 'PATCH'
            ? 'Restored static revision ' + target
            : 'Published static revision ' + next[0].version,
      );
      ask(false);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <p>
        Private HTML preview for this account. Inline styles and basic text
        layouts only. Scripts, links and external assets are blocked. Use files
        without secrets.
      </p>
      {busy && <p role="status">Updating site…</p>}
      {error && <p role="alert">{error}</p>}
      {confirm ? (
        <>
          <p>Remove the preview and its revisions from this server?</p>
          <button
            className="sd-danger"
            disabled={busy}
            onClick={() => change('DELETE')}
          >
            Confirm unpublish
          </button>
          <button disabled={busy} onClick={() => ask(false)}>
            Keep site
          </button>
        </>
      ) : (
        <>
          <label>
            HTML source
            <select
              disabled={busy}
              value={selected}
              onChange={(e) => {
                select(e.target.value);
                upload(undefined);
              }}
            >
              <option value="">This device</option>
              {files.map((f, i) => (
                <option key={f.item.id} value={i}>
                  {f.path}
                </option>
              ))}
            </select>
          </label>
          {!selected && (
            <label>
              HTML file
              <input
                disabled={busy}
                type="file"
                accept=".html,.htm"
                onChange={(e) => upload(e.target.files?.[0])}
              />
            </label>
          )}
          <button
            className="sd-primary"
            disabled={busy}
            onClick={() => change('POST')}
          >
            Publish private preview
          </button>
          <p>
            The server keeps the last three revisions in memory until restart.
            Simulated service controls are separate.
          </p>
          {version > 0 ? (
            <>
              <a
                className="sd-border"
                target="_blank"
                rel="noopener noreferrer"
                href={'/dashboard/sites/' + id + '/preview'}
              >
                Open private preview
              </a>
              {items.map((item, i) => (
                <div className="sd-line" key={item.version}>
                  <code>v{item.version}</code>
                  <p>{new Date(item.at).toLocaleString('en-GB')}</p>
                  {i === 0 ? (
                    <b>Active</b>
                  ) : (
                    <button
                      disabled={busy}
                      className="sd-border"
                      onClick={() => change('PATCH', item.version)}
                    >
                      Restore v{item.version}
                    </button>
                  )}
                </div>
              ))}
              <button
                disabled={busy}
                className="sd-danger"
                onClick={() => ask(true)}
              >
                Unpublish
              </button>
            </>
          ) : (
            !busy && <p>No published revisions.</p>
          )}
          <button disabled={busy} onClick={back}>
            Back to project settings
          </button>
        </>
      )}
    </>
  );
}
