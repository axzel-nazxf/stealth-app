import { ResourceStart } from '../WorkspaceTools';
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
  isFile,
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
import {
  contents,
  loadPrivateStorage,
  savePrivateStorage,
} from './privateFiles';
import './storage.css';

type Props = { scope: string };
type Dialog =
  | 'bucket'
  | 'folder'
  | 'rename'
  | 'move'
  | 'copy'
  | 'delete'
  | 'deleteBucket'
  | 'preview';

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

async function download(entry: Entry) {
  const url = URL.createObjectURL(await contents(entry));
  const link = document.createElement('a');
  link.href = url;
  link.download = entry.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export default function Storage({ scope }: Props) {
  const [cloud, setCloud] = useState(true);
  return (
    <FileManager
      key={cloud ? 'cloud' : 'browser'}
      scope={scope}
      cloud={cloud}
      switchMode={() => setCloud(!cloud)}
    />
  );
}

function FileManager({
  scope,
  cloud,
  switchMode,
}: Props & { cloud: boolean; switchMode: () => void }) {
  const location = cloud ? 'private storage' : 'this browser';
  const save = (current: Catalog, buckets: Bucket[]) =>
    cloud
      ? savePrivateStorage(current, buckets)
      : saveStorage(scope, current, buckets);
  function downloadFile(entry: Entry) {
    void download(entry).catch(() =>
      setError('Could not download this file. Reload and try again.'),
    );
  }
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
    (cloud ? loadPrivateStorage() : loadStorage(scope))
      .then((data) => {
        if (!active) return;
        setCatalog(data);
        setBucketId(data.buckets[0]?.id ?? '');
      })
      .catch((reason) => {
        if (active)
          setError(
            cloud && reason instanceof Error
              ? reason.message
              : 'Browser storage could not be opened.',
          );
      });
    return () => {
      active = false;
    };
  }, [scope, cloud]);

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
        if (isFile(a) !== isFile(b)) return isFile(a) ? 1 : -1;
        if (sort === 'updated') return b.updated - a.updated;
        if (sort === 'size') return b.size - a.size;
        return a.name.localeCompare(b.name);
      });
  }, [bucket, folderId, query, sort]);

  function browse(bucket: string, folder = '') {
    setBucketId(bucket);
    setFolderId(folder);
    setQuery('');
    setChosen([]);
  }

  async function replace(
    buckets: Bucket[],
    message: string,
    nextBucket?: string,
  ) {
    if (!catalog) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const next = await save(catalog, buckets);
      setCatalog(next);
      if (nextBucket !== undefined) browse(nextBucket);
      else setChosen([]);
      setStatus(message);
      if (!cloud) record([{ category: 'Storage', message, notice: 'Changes' }]);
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
      void replace([...catalog.buckets, next], 'Bucket created.', next.id);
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
            item.name === name,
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
    const files = bucket.items.filter(
      (item) => ids.has(item.id) && isFile(item),
    );
    if (!files.length) {
      setError('Select a file or a folder that contains files.');
      return;
    }
    setBusy(true);
    setError('');
    setStatus('Preparing ZIP download…');
    try {
      const archive: Record<string, Uint8Array> = Object.create(null);
      for (const item of files) {
        archive[objectPath(bucket.items, item)] = new Uint8Array(
          await (await contents(item)).arrayBuffer(),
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
      if (!cloud)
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
    if (dialog === 'deleteBucket') {
      const remaining = catalog.buckets.filter((item) => item.id !== bucket.id);
      void replace(remaining, 'Bucket deleted.', remaining[0]?.id ?? '');
      return;
    }
    const ids = descendants(bucket.items, target ? [target.id] : chosen);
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
    if (busy || !catalog || !bucket || !files?.length) return;
    if (
      cloud &&
      (files.length > 50 ||
        Array.from(files).reduce((size, file) => size + file.size, 0) >
          8 * 1024 * 1024)
    )
      return setError('Upload up to 50 files and 8 MiB at a time.');
    const additions: Entry[] = [];
    for (const file of Array.from(files)) {
      if (file.size > 32 * 1024 * 1024) {
        setError(`${file.name} exceeds the 32 MiB per-file limit.`);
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
    setBusy(true);
    try {
      const next = await save(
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
        `${additions.length} ${additions.length === 1 ? 'file' : 'files'} saved in ${location}.`,
      );
      if (!cloud)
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
    } finally {
      setBusy(false);
    }
  }

  function openDialog(next: Dialog, item?: Entry) {
    setStatus('');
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
        </div>
        {catalog && !bucket && (
          <button className="sd-primary" onClick={() => openDialog('bucket')}>
            <Plus aria-hidden="true" />
            New bucket
          </button>
        )}
      </div>
      <div className="sd-source-line">
        <div className="st-source" role="group" aria-label="Storage location">
          <button
            className="min-h-11 enabled:hover:underline"
            disabled={busy}
            aria-pressed={cloud}
            onClick={() => {
              if (!cloud) switchMode();
            }}
          >
            Private storage
          </button>
          <button
            className="min-h-11 enabled:hover:underline"
            disabled={busy}
            aria-pressed={!cloud}
            onClick={() => {
              if (cloud) switchMode();
            }}
          >
            Browser preview
          </button>
        </div>
        <p>
          {cloud
            ? 'Files are stored on Stealth and only accessible to your account. Upload up to 8 MiB at a time.'
            : 'Files stay in this browser on this device. Stealth does not receive a copy.'}
        </p>
      </div>
      {cloud && catalog && <Usage catalog={catalog} />}
      {error && !dialog && (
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
        !error && <p role="status">Opening storage…</p>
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
          {!bucket ? (
            <ResourceStart icon={HardDrive} title="Create a private bucket">
              A bucket holds your files and folders. You can store up to 64 MiB
              across buckets in {location}.
            </ResourceStart>
          ) : (
            <>
              <div className="sd-panel-head st-storage-head">
                <div className="st-bucket-control">
                  <label>
                    Bucket
                    <select
                      value={bucketId}
                      onChange={(event) => {
                        browse(event.target.value);
                      }}
                    >
                      {catalog.buckets.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="sd-primary"
                    onClick={() => openDialog('bucket')}
                  >
                    <Plus aria-hidden="true" /> New bucket
                  </button>
                </div>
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
                  {!!chosen.length && (
                    <>
                      <span>{chosen.length} selected</span>
                      <button
                        className="sd-danger"
                        disabled={busy}
                        onClick={() => openDialog('delete')}
                      >
                        <Trash2 aria-hidden="true" /> Delete selected
                      </button>
                      <button
                        className="sd-border"
                        disabled={busy}
                        onClick={() => {
                          setDestination('');
                          openDialog('move');
                        }}
                      >
                        <MoveRight aria-hidden="true" /> Move
                      </button>
                      <button
                        className="sd-border"
                        disabled={busy}
                        onClick={() => {
                          setDestination('');
                          openDialog('copy');
                        }}
                      >
                        <Copy aria-hidden="true" /> Copy
                      </button>
                      <button
                        className="sd-border"
                        disabled={busy}
                        onClick={() => void downloadArchive()}
                      >
                        <Archive aria-hidden="true" /> Download ZIP
                      </button>
                    </>
                  )}
                </div>
              </div>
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
                          browse(bucket.id, item.id);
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
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setChosen([]);
                    }}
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
                <span>{size(total(bucket.items))} in this bucket</span>
                <button
                  className="sd-danger"
                  onClick={() => openDialog('deleteBucket')}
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
                            {isFile(item) ? (
                              item.type.startsWith('image/') ? (
                                <Image aria-hidden="true" />
                              ) : (
                                <File aria-hidden="true" />
                              )
                            ) : (
                              <Folder aria-hidden="true" />
                            )}
                            {isFile(item) ? (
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
                                  browse(bucket.id, item.id);
                                }}
                              >
                                {item.name}
                              </button>
                            )}
                          </th>
                          <td>{isFile(item) ? size(item.size) : 'Folder'}</td>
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
                            {isFile(item) && (
                              <button
                                aria-label={`Download ${item.name}`}
                                onClick={() => downloadFile(item)}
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
                      : dialog === 'deleteBucket'
                        ? 'Delete bucket?'
                        : 'Delete items?'
          }
          close={() => setDialog(undefined)}
        >
          {dialog === 'delete' || dialog === 'deleteBucket' ? (
            <>
              <p>
                {dialog === 'deleteBucket'
                  ? `Delete ${bucket?.name} and all files in it from ${location}?`
                  : target
                    ? `Delete “${target.name}”${isFile(target) ? '' : ' and all its contents'} from ${location}?`
                    : `Delete ${chosen.length} selected ${chosen.length === 1 ? 'item' : 'items'} and any contents from ${location}?`}{' '}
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
                    .filter((item) => !isFile(item))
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
      {dialog === 'preview' && target && isFile(target) && (
        <Modal title={target.name} close={() => setDialog(undefined)}>
          {/^image\/(png|jpeg|gif|webp|bmp)$/.test(target.type) ||
          (!cloud && target.type.startsWith('image/')) ? (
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
          {error && <p role="alert">{error}</p>}
          <button className="sd-border" onClick={() => downloadFile(target)}>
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
    let active = true;
    let next = '';
    void contents(item)
      .then((blob) => {
        if (!active) return;
        next = URL.createObjectURL(blob);
        setUrl(next);
      })
      .catch(() => {
        if (active) setUrl('error');
      });
    return () => {
      active = false;
      if (next) URL.revokeObjectURL(next);
    };
  }, [item]);
  if (url === 'error') return <p role="alert">Image unavailable.</p>;
  return url ? (
    <img
      className="st-preview-image"
      src={url}
      alt={item.name}
      onError={() => setUrl('error')}
    />
  ) : null;
}

function TextPreview({ item }: { item: Entry }) {
  const [text, setText] = useState('Loading file…');
  useEffect(() => {
    let active = true;
    void contents(item)
      .then((blob) => blob.slice(0, 100000).text())
      .then((text) => {
        if (active) setText(text);
      })
      .catch(() => {
        if (active) setText('Preview unavailable.');
      });
    return () => {
      active = false;
    };
  }, [item]);
  return <pre className="st-preview-text">{text}</pre>;
}

function Usage({ catalog }: { catalog: Catalog }) {
  const bytes = catalog.buckets.reduce((n, b) => n + total(b.items), 0);
  const limit = 64 * 1024 * 1024;
  const percent = (100 * bytes) / limit;
  const items = catalog.buckets.reduce((n, b) => n + b.items.length, 0);
  return (
    <div className="wi-limits">
      <div>
        <span>Storage used</span>
        <strong>
          {size(bytes)} <small>of 64 MiB</small>
        </strong>
        <meter
          className="accent-current"
          aria-label="Private storage usage"
          value={bytes}
          max={limit}
          low={limit * 0.8}
          high={limit * 0.9}
          optimum={0}
        />
      </div>
      <div>
        <span>Buckets</span>
        <strong>
          {catalog.buckets.length} <small>of 20</small>
        </strong>
        <meter aria-label="Buckets" value={catalog.buckets.length} max={20} />
      </div>
      <div>
        <span>Stored items</span>
        <strong>
          {items} <small>of 500</small>
        </strong>
        <meter aria-label="Stored items" value={items} max={500} />
      </div>
      {percent >= 80 && (
        <p role="status">
          {percent >= 100
            ? 'Storage full. Remove files to upload more.'
            : percent >= 90
              ? '10% or less of storage remains.'
              : 'At least 80% of storage is in use.'}
        </p>
      )}
    </div>
  );
}
