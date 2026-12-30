import type { Catalog, Instance } from './model';

async function request<T>(
  method: 'catalog' | 'query',
  data?: object,
): Promise<T> {
  const token = document.cookie
    .split('; ')
    .find((c) => c.startsWith('XSRF-TOKEN='))
    ?.slice(11);
  const response = await fetch('/dashboard/databases/' + method, {
    method: data ? 'POST' : 'GET',
    headers: {
      Accept: 'application/json',
      ...(data
        ? {
            'X-XSRF-TOKEN': decodeURIComponent(token ?? ''),
            'Content-Type': 'application/json',
          }
        : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
  });
  if (response.redirected || response.status === 401 || response.status === 419)
    throw Error('Sign in again and reload your databases.');
  if (response.status === 409)
    throw Error(
      'Another session changed this workspace. Reload before editing.',
    );
  if (response.status === 413)
    throw Error('The database exceeds the workspace limit.');
  if (response.status === 429)
    throw Error('Too many requests. Wait a minute and try again.');
  if (response.status === 422) {
    const details = await response.json().catch(() => null);
    throw Error(details?.message ?? 'Check the query or table values.');
  }
  if (!response.ok) throw Error('MySQL is unavailable. Reload and try again.');
  return response.json();
}

export const readDatabases = () => request<Catalog>('catalog');

export function saveDatabases(current: Catalog, databases: Instance[]) {
  return request<Catalog>('catalog', {
    catalog: JSON.stringify({
      owner: current.owner,
      revision: current.revision,
      databases,
    }),
  });
}

export function select(current: Catalog, id: string, sql: string) {
  return request<{ columns: string[]; rows: string[][] }>('query', {
    id,
    owner: current.owner,
    revision: current.revision,
    sql,
  });
}
