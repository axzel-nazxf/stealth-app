import type { Bucket, Entry, Storage } from './objects';

const endpoint = '/dashboard/storage/catalog';

async function request(path: string, body?: FormData) {
  const token = document.cookie
    .split('; ')
    .find((value) => value.startsWith('XSRF-TOKEN='))
    ?.slice(11);
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Accept: 'application/json',
      ...(body ? { 'X-XSRF-TOKEN': decodeURIComponent(token ?? '') } : {}),
    },
    cache: 'no-store',
    body,
  });
  if (response.ok && !response.redirected) return response;
  if (response.status === 409)
    throw Error(
      'Another tab changed your storage or session. Reload and try again.',
    );
  if (response.status === 422) {
    const data = await response.json().catch(() => null);
    throw Error(data?.message ?? 'Check the selected files and try again.');
  }
  if (response.status === 413) throw Error('Upload up to 8 MiB at a time.');
  if (response.status === 429)
    throw Error('Too many file requests. Wait a minute and try again.');
  if (response.status === 401 || response.status === 419 || response.redirected)
    throw Error('Your session expired. Sign in again.');
  if (response.status === 404)
    throw Error('This file is no longer available. Reload your storage.');
  throw Error('Private storage is unavailable. Try again shortly.');
}

export async function loadPrivateStorage(): Promise<Storage> {
  return (await request(endpoint)).json();
}

export async function savePrivateStorage(
  current: Storage,
  buckets: Bucket[],
): Promise<Storage> {
  const form = new FormData();
  const changes = buckets.map((bucket) => ({
    ...bucket,
    items: bucket.items.map(({ blob, ...item }) => {
      if (!blob) return item;
      form.append('files[]', blob, 'file');
      return { ...item, object: 'upload' };
    }),
  }));
  form.append(
    'catalog',
    JSON.stringify({
      owner: current.owner,
      revision: current.revision,
      buckets: changes,
    }),
  );
  return (await request(endpoint, form)).json();
}

export async function contents(item: Entry) {
  if (item.blob) return item.blob;
  if (!item.object) throw Error('No file selected.');
  const response = await request(
    '/dashboard/storage/files/' + encodeURIComponent(item.object),
  );
  if (response.headers.get('Content-Type') !== 'application/octet-stream')
    throw Error('Unable to download this file.');
  return response.blob();
}
