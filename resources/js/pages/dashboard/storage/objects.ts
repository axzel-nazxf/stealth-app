export type Entry = {
  id: string;
  name: string;
  blob?: string;
};

type Storage = {
  buckets: { name: string; items: Entry[] }[];
};

const unavailable = 'The legacy storage preview is unavailable in this build.';

export function loadStorage(_scope: string): Promise<Storage> {
  return Promise.reject(new Error(unavailable));
}

export function readFile(_scope: string, _item: Entry): Promise<Blob> {
  return Promise.reject(new Error(unavailable));
}

export function objectPath(_items: Entry[], _item: Entry): string {
  throw new Error(unavailable);
}

export function total(_items: Entry[]): number {
  throw new Error(unavailable);
}
