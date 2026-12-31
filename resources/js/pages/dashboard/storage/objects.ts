import { openDB } from 'idb';

export type Entry = {
  id: string;
  name: string;
  parent: string;
  size: number;
  type: string;
  updated: number;
  blob?: Blob;
  object?: string;
};

export type Bucket = {
  id: string;
  name: string;
  created: number;
  items: Entry[];
};

export type Storage = { owner?: number; revision: number; buckets: Bucket[] };

const store = 'workspaces';
const limit = 64 * 1024 * 1024;

function open() {
  return openDB('stealth-browser-storage', 1, {
    upgrade(database) {
      database.createObjectStore(store);
    },
  });
}

export async function loadStorage(scope: string): Promise<Storage> {
  const database = await open();
  try {
    return (await database.get(store, scope)) ?? { revision: 0, buckets: [] };
  } finally {
    database.close();
  }
}

export async function saveStorage(
  scope: string,
  current: Storage,
  buckets: Bucket[],
) {
  const bytes = buckets.reduce((sum, bucket) => sum + total(bucket.items), 0);
  if (bytes > limit) throw Error('Browser storage is limited to 64 MB.');
  const database = await open();
  try {
    const transaction = database.transaction(store, 'readwrite');
    const previous = await transaction.store.get(scope);
    if ((previous?.revision ?? 0) !== current.revision)
      throw Error('Another tab changed this storage. Reload and try again.');
    const next = { revision: current.revision + 1, buckets };
    await Promise.all([transaction.store.put(next, scope), transaction.done]);
    return next;
  } finally {
    database.close();
  }
}

export async function readFile(_scope: string, item: Entry): Promise<Blob> {
  if (!item.blob)
    throw Error('This file is no longer available in this browser.');
  return item.blob;
}

export function objectPath(items: Entry[], item: Entry): string {
  const names = [item.name];
  let parent = item.parent;
  while (parent) {
    const folder = items.find((entry) => entry.id === parent);
    if (!folder || isFile(folder)) break;
    names.unshift(folder.name);
    parent = folder.parent;
  }
  return names.join('/');
}

export function isFile(item: Entry) {
  return Boolean(item.blob || item.object);
}

export function total(items: Entry[]): number {
  return items.reduce((sum, item) => sum + (isFile(item) ? item.size : 0), 0);
}

export function validBucketName(name: string) {
  return /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/.test(name);
}

export function validEntryName(name: string) {
  return (
    name.trim().length > 0 &&
    name.length <= 255 &&
    !/[\\/:*?"<>|]/.test(name) &&
    !Array.from(name).some((character) => character.charCodeAt(0) < 32) &&
    !name.endsWith('.')
  );
}
