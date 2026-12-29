import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownToLine,
  ChevronRight,
  Copy,
  File,
  Folder,
  FolderPlus,
  HardDrive,
  Image,
  MoveRight,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { zipSync } from 'fflate';
import { Modal } from '../Modal';
import { useActivity } from '../observe/journal';
import {
  loadStorage,
  objectPath,
  saveStorage,
  total,
  validBucketName,
  validEntryName,
  type Bucket,
  type Entry,
  type Storage as Catalog,
} from './objects';
import './storage.css';

type Props = { scope: string };
type Dialog =
  'bucket' | 'folder' | 'rename' | 'move' | 'copy' | 'delete' | 'preview';

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function download(entry: Entry) {
  if (!entry.blob) return;
  const url = URL.createObjectURL(entry.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = entry.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export default function Storage({ scope }: Props) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [bucketId, setBucketId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'name' | 'updated' | 'size'>('name');
  const [chosen, setChosen] = useState<string[]>([]);
  const [destination, setDestination] = useState('');
  const [dialog, setDialog] = useState<Dialog>();
  const [target, setTarget] = useState<Entry>();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const record = useActivity();

  useEffect(() => {
    let active = true;
    loadStorage(scope)
      .then((data) => {
        if (!active) return;
        setCatalog(data);
        setBucketId(data.buckets[0]?.id ?? '');
      })
      .catch(() => {
        if (active) setError('Browser storage could not be opened.');
      });
    return () => {
      active = false;
    };
  }, [scope]);

  const bucket = catalog?.buckets.find((item) => item.id === bucketId);
  const folders = useMemo(() => {
    const result: Entry[] = [];
    let parent = folderId;
    while (parent && bucket) {
      const item = bucket.items.find((entry) => entry.id === parent);
      if (!item) break;
      result.unshift(item);
      parent = item.parent;
    }
    return result;
  }, [bucket, folderId]);
  const rows = useMemo(() => {
    if (!bucket) return [];
    return bucket.items
      .filter((item) => item.parent === folderId)
      .filter((item) => item.name.toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => {
        if (!!a.blob !== !!b.blob) return a.blob ? 1 : -1;
        if (sort === 'updated') return b.updated - a.updated;
        if (sort === 'size') return b.size - a.size;
        return a.name.localeCompare(b.name);
      });
  }, [bucket, folderId, query, sort]);

  async function replace(buckets: Bucket[], message: string) {
    if (!catalog) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const next = await saveStorage(scope, catalog, buckets);
      setCatalog(next);
      setChosen([]);
      setStatus(message);
      record([{ category: 'Storage', message, notice: 'Changes' }]);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Could not save this change.',
      );
    } finally {
      setBusy(false);
      setDialog(undefined);
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catalog) return;
    if (dialog === 'move' || dialog === 'copy') {
      void transferItems(dialog === 'copy');
      return;
    }
    if (dialog === 'bucket') {
      const name = value.trim();
      if (!validBucketName(name))
        return setError('Use 3 to 63 lowercase letters, numbers or hyphens.');
      if (catalog.buckets.some((item) => item.name === name))
        return setError('A bucket already uses this name.');
      const next: Bucket = {
        id: crypto.randomUUID(),
        name,
        created: Date.now(),
        items: [],
      };
      void replace([...catalog.buckets, next], 'Bucket created.');
      setBucketId(next.id);
      setFolderId('');
    }
    if (dialog === 'folder' && bucket) {
      const name = value.trim();
      if (!validEntryName(name)) return setError('Enter a valid folder name.');
      if (
        bucket.items.some(
          (item) => item.parent === folderId && item.name === name,
        )
      )
        return setError('An item with this name already exists here.');
      const entry: Entry = {
        id: crypto.randomUUID(),
        name,
        parent: folderId,
        size: 0,
        type: 'folder',
        updated: Date.now(),
      };
      void replace(
        catalog.buckets.map((item) =>
          item.id === bucket.id
            ? { ...item, items: [...item.items, entry] }
            : item,
        ),
        'Folder created.',
      );
    }
    if (dialog === 'rename' && bucket && target) {
      const name = value.trim();
      if (!validEntryName(name)) return setError('Enter a valid name.');
      if (
        bucket.items.some(
          (item) =>
            item.id !== target.id &&
            item.parent === target.parent &&
            item.name.toLowerCase() === name.toLowerCase(),
        )
      )
        return setError('An item with this name already exists here.');
      void replace(
        catalog.buckets.map((item) =>
          item.id === bucket.id
            ? {
                ...item,
                items: item.items.map((entry) =>
                  entry.id === target.id
                    ? { ...entry, name, updated: Date.now() }
                    : entry,
                ),
              }
            : item,
        ),
        'Item renamed.',
      );
    }
  }

  function descendants(items: Entry[], roots: string[]) {
    const ids = new Set(roots);
    let added = true;
    while (added) {
      added = false;
      for (const item of items) {
        if (ids.has(item.parent) && !ids.has(item.id)) {
          ids.add(item.id);
          added = true;
        }
      }
    }
    return ids;
  }

  async function transferItems(copy: boolean) {
    if (!catalog || !bucket || !chosen.length) return;
    const ids = descendants(bucket.items, chosen);
    if (!copy && ids.has(destination)) {
      setError('Choose a folder outside the selected items.');
      return;
    }
    const selected = bucket.items.filter((item) => ids.has(item.id));
    if (copy) {
      const ordered = [...selected].sort((a, b) => {
        const depth = (item: Entry) =>
          objectPath(bucket.items, item).split('/').length;
        return depth(a) - depth(b);
      });
      const copiedIds = new Map<string, string>();
      const additions: Entry[] = [];
      for (const item of ordered) {
        const parent = chosen.includes(item.id)
          ? destination
          : (copiedIds.get(item.parent) ?? destination);
        const duplicate = [...bucket.items, ...additions].some(
          (existing) =>
            existing.parent === parent && existing.name === item.name,
        );
        if (duplicate) {
          setError(
            `An item named ${item.name} already exists in the destination.`,
          );
          return;
        }
        const id = crypto.randomUUID();
        copiedIds.set(item.id, id);
        additions.push({ ...item, id, parent, updated: Date.now() });
      }
      await replace(
        catalog.buckets.map((item) =>
          item.id === bucket.id
            ? { ...item, items: [...item.items, ...additions] }
            : item,
        ),
        `${chosen.length} ${chosen.length === 1 ? 'item' : 'items'} copied.`,
      );
      return;
    }
    const movedRoots = bucket.items.filter((item) => chosen.includes(item.id));
    if (
      movedRoots.some((item) =>
        bucket.items.some(
          (existing) =>
            existing.id !== item.id &&
            !ids.has(existing.id) &&
            existing.parent === destination &&
            existing.name === item.name,
        ),
      )
    ) {
      setError('An item with this name already exists in the destination.');
      return;
    }
    await replace(
      catalog.buckets.map((item) =>
        item.id === bucket.id
          ? {
              ...item,
              items: item.items.map((entry) =>
                chosen.includes(entry.id)
                  ? { ...entry, parent: destination, updated: Date.now() }
                  : entry,
              ),
            }
          : item,
      ),
      `${chosen.length} ${chosen.length === 1 ? 'item' : 'items'} moved.`,
    );
  }

  async function downloadArchive() {
    if (!bucket || !chosen.length) return;
    const ids = descendants(bucket.items, chosen);
    const files = bucket.items.filter((item) => ids.has(item.id) && item.blob);
    if (!files.length) {
      setError('Select a file or a folder that contains files.');
      return;
    }
    setBusy(true);
    setError('');
    setStatus('Preparing ZIP download…');
    try {
      const archive: Record<string, Uint8Array> = {};
      for (const item of files) {
        archive[objectPath(bucket.items, item)] = new Uint8Array(
          await item.blob!.arrayBuffer(),
        );
      }
      const url = URL.createObjectURL(
        new Blob([zipSync(archive)], { type: 'application/zip' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `${bucket.name}-files.zip`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      setStatus('ZIP download started.');
      record([
        {
          category: 'Storage',
          message: `Downloaded ${files.length} files as ZIP from ${bucket.name}`,
        },
      ]);
    } catch {
      setError('Could not package the selected files for download.');
    } finally {
      setBusy(false);
    }
  }

  function removeItems() {
    if (!catalog || !bucket) return;
    const ids = new Set(chosen.length ? chosen : target ? [target.id] : []);
    let removed = true;
    while (removed) {
      removed = false;
      for (const item of bucket.items) {
        if (ids.has(item.parent) && !ids.has(item.id)) {
          ids.add(item.id);
          removed = true;
        }
      }
    }
    if (target?.type === 'bucket') {
      void replace(
        catalog.buckets.filter((item) => item.id !== bucket.id),
        'Bucket deleted.',
      );
      setBucketId(
        catalog.buckets.find((item) => item.id !== bucket.id)?.id ?? '',
      );
      setFolderId('');
      return;
    }
    void replace(
      catalog.buckets.map((item) =>
        item.id === bucket.id
          ? { ...item, items: item.items.filter((entry) => !ids.has(entry.id)) }
          : item,
      ),
      ids.size > 1 ? 'Items deleted.' : 'Item deleted.',
    );
  }

  async function upload(files: FileList | null) {
    if (!catalog || !bucket || !files?.length) return;
    const additions: Entry[] = [];
    for (const file of Array.from(files)) {
      if (file.size > 32 * 1024 * 1024) {
        setError(`${file.name} exceeds the 32 MB per-file limit.`);
        return;
      }
      const name = file.name;
      if (!validEntryName(name)) {
        setError(`${file.name} is not a supported file name.`);
        return;
      }
      if (
        bucket.items.some(
          (item) => item.parent === folderId && item.name === name,
        ) ||
        additions.some((item) => item.name === name)
      ) {
        setError(`${file.name} already exists in this folder.`);
        return;
      }
      additions.push({
        id: crypto.randomUUID(),
        name,
        parent: folderId,
        size: file.size,
        type: file.type || 'application/octet-stream',
        updated: Date.now(),
        blob: file,
      });
    }
    try {
      const next = await saveStorage(
        scope,
        catalog,
        catalog.buckets.map((item) =>
          item.id === bucket.id
            ? { ...item, items: [...item.items, ...additions] }
            : item,
        ),
      );
      setCatalog(next);
      setError('');
      setStatus(
        `${additions.length} ${additions.length === 1 ? 'file' : 'files'} saved in this browser.`,
      );
      record([
        {
          category: 'Storage',
          message: `${additions.length} ${additions.length === 1 ? 'file' : 'files'} uploaded to ${bucket.name}`,
          notice: 'Changes',
        },
      ]);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Could not save these files.',
      );
    }
  }

  function openDialog(next: Dialog, item?: Entry) {
    setTarget(item);
    setValue(next === 'rename' ? (item?.name ?? '') : '');
    setError('');
    setDialog(next);
  }

  const breadcrumb = [
    { id: '', name: bucket?.name ?? '' },
    ...folders.map((item) => ({ id: item.id, name: item.name })),
  ];

  return (
    <main className="sd-storage">
      <div className="sd-page-heading">
        <div>
          <h1>Storage</h1>
          <p>Organize private files in this browser.</p>
        </div>
        <span className="sd-tag">Browser preview</span>
      </div>
      <div className="sd-source-line">
        <span className="sd-tag">This device</span>
        <p>
          Files are stored in this browser profile. They are not uploaded to
          Stealth or shared with your workspace.
        </p>
      </div>
      {error && (
        <p className="st-alert" role="alert">
          {error}
        </p>
      )}
      {status && (
        <p className="st-status" role="status">
          {status}
        </p>
      )}
      {!catalog ? (
        <p role="status">Opening browser storage…</p>
      ) : (
        <section
          className="sd-panel st-panel"
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('Files'))
              event.preventDefault();
          }}
          onDrop={(event) => {
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            void upload(event.dataTransfer.files);
          }}
        >
          <div className="sd-panel-head st-storage-head">
            <div className="st-bucket-control">
              {catalog.buckets.length ? (
                <label>
                  Bucket
                  <select
                    value={bucketId}
                    onChange={(event) => {
                      setBucketId(event.target.value);
                      setFolderId('');
                      setChosen([]);
                    }}
                  >
                    {catalog.buckets.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div>
                  <h2>Private buckets</h2>
                  <p>Create a bucket to store files on this device.</p>
                </div>
              )}
              <button
                className="sd-primary"
                onClick={() => openDialog('bucket')}
              >
                <Plus aria-hidden="true" /> New bucket
              </button>
            </div>
            {bucket && (
              <div className="st-toolbar">
                <button
                  className="sd-border"
                  onClick={() => openDialog('folder')}
                >
                  <FolderPlus aria-hidden="true" /> New folder
                </button>
                <label className="sd-primary st-upload">
                  <Upload aria-hidden="true" /> Upload files
                  <input
                    type="file"
                    multiple
                    onChange={(event) => {
                      void upload(event.currentTarget.files);
                      event.currentTarget.value = '';
                    }}
                  />
                </label>
                <button
                  className="sd-danger"
                  disabled={!chosen.length || busy}
                  onClick={() => openDialog('delete')}
                >
                  <Trash2 aria-hidden="true" /> Delete selected
                </button>
                <button
                  className="sd-border"
                  disabled={!chosen.length || busy}
                  onClick={() => {
                    setDestination('');
                    openDialog('move');
                  }}
                >
                  <MoveRight aria-hidden="true" /> Move
                </button>
                <button
                  className="sd-border"
                  disabled={!chosen.length || busy}
                  onClick={() => {
                    setDestination('');
                    openDialog('copy');
                  }}
                >
                  <Copy aria-hidden="true" /> Copy
                </button>
                <button
                  className="sd-border"
                  disabled={!chosen.length || busy}
                  onClick={() => void downloadArchive()}
                >
                  <Archive aria-hidden="true" /> Download ZIP
                </button>
              </div>
            )}
          </div>
          {bucket && (
            <>
              <div className="st-file-tools">
                <nav aria-label="Folder path" className="st-breadcrumbs">
                  {breadcrumb.map((item, index) => (
                    <span key={item.id || 'root'}>
                      {index > 0 && <ChevronRight aria-hidden="true" />}
                      <button
                        aria-current={
                          index === breadcrumb.length - 1 ? 'page' : undefined
                        }
                        onClick={() => {
                          setFolderId(item.id);
                          setChosen([]);
                        }}
                      >
                        {item.name}
                      </button>
                    </span>
                  ))}
                </nav>
                <label className="st-search">
                  <Search aria-hidden="true" />
                  <span className="sr-only">Search current folder</span>
                  <input
                    type="search"
                    placeholder="Search this folder"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                <label>
                  <span className="sr-only">Sort files by</span>
                  <select
                    value={sort}
                    onChange={(event) =>
                      setSort(event.target.value as typeof sort)
                    }
                  >
                    <option value="name">Name</option>
                    <option value="updated">Recently updated</option>
                    <option value="size">Largest first</option>
                  </select>
                </label>
              </div>
              <div className="st-storage-summary">
                <span>
                  {rows.length} {rows.length === 1 ? 'item' : 'items'}
                </span>
                <span>
                  {size(total(bucket.items))} used · 64 MB local limit
                </span>
                <button
                  className="sd-danger"
                  onClick={() =>
                    openDialog('delete', {
                      id: bucket.id,
                      name: bucket.name,
                      parent: '',
                      size: 0,
                      type: 'bucket',
                      updated: bucket.created,
                    })
                  }
                >
                  Delete bucket
                </button>
              </div>
              {rows.length ? (
                <div
                  className="st-table-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Files in this folder"
                >
                  <table className="st-file-table">
                    <thead>
                      <tr>
                        <th scope="col">
                          <span className="sr-only">Select</span>
                        </th>
                        <th scope="col">Name</th>
                        <th scope="col">Size</th>
                        <th scope="col">Updated</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Select ${item.name}`}
                              checked={chosen.includes(item.id)}
                              onChange={(event) =>
                                setChosen(
                                  event.target.checked
                                    ? [...chosen, item.id]
                                    : chosen.filter((id) => id !== item.id),
                                )
                              }
                            />
                          </td>
                          <th scope="row">
                            {item.blob ? (
                              item.type.startsWith('image/') ? (
                                <Image aria-hidden="true" />
                              ) : (
                                <File aria-hidden="true" />
                              )
                            ) : (
                              <Folder aria-hidden="true" />
                            )}
                            {item.blob ? (
                              <button
                                className="st-name"
                                onClick={() => openDialog('preview', item)}
                              >
                                {item.name}
                              </button>
                            ) : (
                              <button
                                className="st-name"
                                onClick={() => {
                                  setFolderId(item.id);
                                  setChosen([]);
                                }}
                              >
                                {item.name}
                              </button>
                            )}
                          </th>
                          <td>{item.blob ? size(item.size) : 'Folder'}</td>
                          <td>
                            <time
                              dateTime={new Date(item.updated).toISOString()}
                            >
                              {new Date(item.updated).toLocaleDateString('en', {
                                dateStyle: 'medium',
                              })}
                            </time>
                          </td>
                          <td className="st-row-actions">
                            {item.blob && (
                              <button
                                aria-label={`Download ${item.name}`}
                                onClick={() => download(item)}
                              >
                                <ArrowDownToLine aria-hidden="true" />
                              </button>
                            )}
                            <button
                              aria-label={`Rename ${item.name}`}
                              onClick={() => openDialog('rename', item)}
                            >
                              Rename
                            </button>
                            <button
                              className="sd-danger"
                              aria-label={`Delete ${item.name}`}
                              onClick={() => openDialog('delete', item)}
                            >
                              <Trash2 aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="st-empty">
                  <HardDrive aria-hidden="true" />
                  <h2>
                    {query ? 'No matching files' : 'This folder is empty'}
                  </h2>
                  <p>
                    {query
                      ? 'Try a different search.'
                      : 'Upload files, drop them here or create a folder to get started.'}
                  </p>
                </div>
              )}
            </>
          )}
        </section>
      )}
      {dialog && dialog !== 'preview' && (
        <Modal
          title={
            dialog === 'bucket'
              ? 'Create bucket'
              : dialog === 'folder'
                ? 'Create folder'
                : dialog === 'rename'
                  ? 'Rename item'
                  : dialog === 'move'
                    ? 'Move items'
                    : dialog === 'copy'
                      ? 'Copy items'
                      : target?.type === 'bucket'
                        ? 'Delete bucket?'
                        : 'Delete items?'
          }
          close={() => setDialog(undefined)}
        >
          {dialog === 'delete' ? (
            <>
              <p>
                {target?.type === 'bucket'
                  ? `Delete ${bucket?.name} and all files in it from this browser?`
                  : 'Delete the selected files and folders from this browser?'}{' '}
                This cannot be undone.
              </p>
              <button
                className="sd-danger"
                disabled={busy}
                onClick={removeItems}
              >
                Confirm deletion
              </button>
            </>
          ) : dialog === 'move' || dialog === 'copy' ? (
            <form onSubmit={submit}>
              <label>
                Destination folder
                <select
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                >
                  <option value="">Bucket root</option>
                  {bucket?.items
                    .filter((item) => !item.blob)
                    .filter((item) => {
                      const ids = descendants(bucket.items, chosen);
                      return !ids.has(item.id);
                    })
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {objectPath(bucket.items, item)}
                      </option>
                    ))}
                </select>
              </label>
              {error && <p role="alert">{error}</p>}
              <button className="sd-primary" disabled={busy}>
                {busy
                  ? 'Saving…'
                  : dialog === 'move'
                    ? 'Move items'
                    : 'Copy items'}
              </button>
            </form>
          ) : (
            <form onSubmit={submit}>
              <label>
                {dialog === 'bucket'
                  ? 'Bucket name'
                  : dialog === 'folder'
                    ? 'Folder name'
                    : 'New name'}
                <input
                  autoFocus
                  required
                  maxLength={dialog === 'bucket' ? 63 : 255}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                />
              </label>
              {error && <p role="alert">{error}</p>}
              <button className="sd-primary" disabled={busy}>
                {busy
                  ? 'Saving…'
                  : dialog === 'rename'
                    ? 'Save name'
                    : 'Create'}
              </button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
      {dialog === 'preview' && target?.blob && (
        <Modal title={target.name} close={() => setDialog(undefined)}>
          {target.type.startsWith('image/') ? (
            <ImagePreview item={target} />
          ) : /^(text\/|application\/json)/.test(target.type) ||
            /\.(txt|md|csv|json|html?)$/i.test(target.name) ? (
            <TextPreview item={target} />
          ) : (
            <p>
              This file type can be downloaded but does not have an in-browser
              preview.
            </p>
          )}
          <button className="sd-border" onClick={() => download(target)}>
            Download file
          </button>
        </Modal>
      )}
    </main>
  );
}

function ImagePreview({ item }: { item: Entry }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!item.blob) return;
    const next = URL.createObjectURL(item.blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [item]);
  return url ? (
    <img className="st-preview-image" src={url} alt={item.name} />
  ) : null;
}

function TextPreview({ item }: { item: Entry }) {
  const [text, setText] = useState('Loading file…');
  useEffect(() => {
    let active = true;
    void item.blob?.text().then((contents) => {
      if (active) setText(contents.slice(0, 100000));
    });
    return () => {
      active = false;
    };
  }, [item]);
  return <pre className="st-preview-text">{text}</pre>;
}
