export async function localData(path: string, method = 'GET', data?: unknown) {
  const token = document.cookie
    .split('; ')
    .find((v) => v.startsWith('XSRF-TOKEN='))
    ?.slice(11);
  const response = await fetch('/dashboard/' + path, {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': decodeURIComponent(token ?? ''),
    },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const messages: Record<number, string> = {
      409: 'Another session changed this resource. Refresh before continuing.',
      413: 'The request is too large. Try a smaller batch.',
      423: 'Disconnect applications using this server before removal.',
      422: path.startsWith('mysql/')
        ? 'Check schema names and column types. Use up to 64 tables and 64 columns per table.'
        : 'Check file names, folder depth and the 64 MB workspace limit.',
      429: 'The local runner is busy or all three MySQL slots are in use.',
      502: 'MySQL could not load the tables. Check column values and available Docker memory.',
      503: 'The local service is unavailable. Check Docker Desktop and the local launcher.',
    };
    throw Error(
      messages[response.status] ??
        'Unable to load local data. Check your session and try again.',
    );
  }
  return response;
}
