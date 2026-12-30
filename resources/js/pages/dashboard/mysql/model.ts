import { openDB } from 'idb';
import Papa from 'papaparse';

export const types = [
  'VARCHAR(255)',
  'INT',
  'TEXT',
  'DATE',
  'BOOLEAN',
] as const;
export type Column = { name: string; type: (typeof types)[number] };
export type Row = (string | number)[];
export type Table = {
  name: string;
  columns: Column[];
  rows: Row[];
  next: number;
};
export type Instance = {
  id: string;
  name: string;
  mode: string;
  tables: Table[];
  backups: { at: number; tables: Table[] }[];
};
export type Catalog = {
  owner?: string;
  version?: string;
  revision: number;
  databases: Instance[];
};
export const quote = (name: string) => '`' + name + '`';
export const idColumn: Column = { name: 'id', type: 'INT' };
export function identifier(value: string, existing: string[]) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(value))
    throw Error(
      'Use up to 64 letters, digits or underscores. Start with a letter or underscore.',
    );
  if (existing.some((n) => n.toLowerCase() === value.toLowerCase()))
    throw Error('Name already in use: ' + value);
  return value;
}
export function makeTable(
  name: string,
  columns: Column[],
  tables: Table[],
): Table {
  identifier(
    name,
    tables.map((t) => t.name),
  );
  const fields = [idColumn, ...columns];
  fields.forEach((c, i) =>
    identifier(
      c.name,
      fields.slice(0, i).map((f) => f.name),
    ),
  );
  return { name, columns: fields, rows: [], next: 1 };
}
export function parse(c: Column, value: string) {
  const invalid = () => {
    throw Error('Invalid ' + c.type + ' value for ' + c.name + '.');
  };
  if (c.type === 'INT') {
    const n = Number(value);
    if (!/^-?\d+$/.test(value) || n < -2147483648 || n > 2147483647) invalid();
    return n;
  }
  if (c.type === 'BOOLEAN') {
    if (!/^(1|0|true|false)$/i.test(value)) invalid();
    return Number(/^(1|true)$/i.test(value));
  }
  if (
    c.type === 'DATE' &&
    (!/^\d{4}-\d\d-\d\d$/.test(value) ||
      Number(value.slice(0, 4)) < 1000 ||
      !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value)
  )
    invalid();
  if (
    value.includes('\0') ||
    (c.type === 'VARCHAR(255)'
      ? Array.from(value).length > 255
      : new TextEncoder().encode(value).length > 65535)
  )
    invalid();
  return value;
}
export function fromCsv(table: Table, text: string) {
  const { data, errors } = Papa.parse<string[]>(text, {
    skipEmptyLines: true,
    delimiter: ',',
  });
  if (errors.length || data.length < 2)
    throw Error('Choose a valid CSV with headers and at least one data row.');
  const header = data[0];
  const hasId = header[0] === 'id';
  const fields = table.columns.slice(hasId ? 0 : 1);
  if (
    fields.length !== header.length ||
    fields.some((c, i) => c.name !== header[i])
  )
    throw Error(
      'Headers must match the table in order. The id column is optional.',
    );
  const ids = new Set(table.rows.map((r) => r[0]));
  let next = table.next;
  const rows = data.slice(1).map((line, index) => {
    if (line.length !== fields.length)
      throw Error('Check CSV row ' + (index + 2) + '.');
    const row = fields.map((c, i) => parse(c, line[i]));
    if (!hasId) row.unshift(next);
    const id = Number(row[0]);
    if (id < 1 || id > 2147483647 || ids.has(id))
      throw Error('Invalid or duplicate id on CSV row ' + (index + 2) + '.');
    ids.add(id);
    next = Math.max(next, id + 1);
    return row;
  });
  return { ...table, next, rows: [...table.rows, ...rows] };
}
export function csv(t: Table) {
  return Papa.unparse(
    { fields: t.columns.map((c) => c.name), data: t.rows },
    { escapeFormulae: true },
  );
}
export function sample() {
  const t = makeTable(
    'products',
    [
      { name: 'name', type: 'VARCHAR(255)' },
      { name: 'stock', type: 'INT' },
      { name: 'available', type: 'BOOLEAN' },
    ],
    [],
  );
  return fromCsv(
    t,
    'name,stock,available\nNotebook,48,1\nPencil,0,0\nCanvas bag,12,1',
  );
}
export function schema(t: Table) {
  return (
    'CREATE TABLE ' +
    quote(t.name) +
    ' (\n  ' +
    t.columns
      .map(
        (c, i) =>
          quote(c.name) +
          ' ' +
          c.type +
          ' NOT NULL' +
          (i ? '' : ' AUTO_INCREMENT PRIMARY KEY'),
      )
      .join(',\n  ') +
    '\n) ENGINE=InnoDB AUTO_INCREMENT=' +
    t.next +
    ' DEFAULT CHARSET=utf8mb4;'
  );
}
export function dump(db: Instance) {
  const literal = (v: string | number) =>
    typeof v === 'number'
      ? String(v)
      : "CONVERT(X'" +
        Array.from(new TextEncoder().encode(v), (b) =>
          b.toString(16).padStart(2, '0'),
        ).join('') +
        "' USING utf8mb4)";
  return db.tables
    .map((t) =>
      [
        schema(t),
        ...t.rows.map(
          (row) =>
            'INSERT INTO ' +
            quote(t.name) +
            ' VALUES (' +
            row.map(literal).join(', ') +
            ');',
        ),
      ].join('\n'),
    )
    .join('\n\n');
}
export function download(name: string, content: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([content], { type: 'text/plain;charset=utf-8' }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const store = 'workspaces';
function open() {
  return openDB('stealth-mysql-preview', 1, {
    upgrade(db) {
      db.createObjectStore(store);
    },
  });
}
export async function load(scope: string): Promise<Catalog> {
  const db = await open();
  try {
    return (await db.get(store, scope)) ?? { revision: 0, databases: [] };
  } finally {
    db.close();
  }
}
export async function commit(
  scope: string,
  current: Catalog,
  databases: Instance[],
) {
  if (
    databases.some((d) => d.tables.some((t) => t.rows.length > 5000)) ||
    new Blob([JSON.stringify(databases)]).size > 8 * 1024 * 1024
  )
    throw Error(
      'Preview limit reached. Use up to 5,000 rows per table and 8 MB per workspace including backups.',
    );
  const db = await open();
  try {
    const tx = db.transaction(store, 'readwrite');
    const previous = await tx.store.get(scope);
    if ((previous?.revision ?? 0) !== current.revision)
      throw Error('Another tab changed this workspace. Reload before editing.');
    const next = { revision: current.revision + 1, databases };
    await Promise.all([tx.store.put(next, scope), tx.done]);
    return next;
  } finally {
    db.close();
  }
}
