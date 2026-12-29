import init from 'sql.js';
import wasm from 'sql.js/dist/sql-wasm-browser.wasm?url';
import type { Table } from './model';
self.onmessage = async ({
  data,
}: {
  data: { tables: Table[]; sql: string };
}) => {
  try {
    const sql = data.sql.trim().replace(/;$/, '');
    if (
      sql.length > 4096 ||
      !/^select\b/i.test(sql) ||
      sql.includes(';') ||
      /\b(randomblob|zeroblob|printf|format|load_extension|readfile|writefile)\s*\(/i.test(
        sql,
      )
    )
      throw Error('Run one SELECT query up to 4,096 characters.');
    const SQL = await init({ locateFile: () => wasm });
    const db = new SQL.Database();
    for (const t of data.tables) {
      const cols = t.columns.map(
        (c) =>
          '`' +
          c.name +
          '` ' +
          (c.type === 'INT' || c.type === 'BOOLEAN' ? 'INTEGER' : 'TEXT'),
      );
      db.run('CREATE TABLE `' + t.name + '` (' + cols.join(',') + ')');
      const insert = db.prepare(
        'INSERT INTO `' +
          t.name +
          '` VALUES (' +
          cols.map(() => '?').join(',') +
          ')',
      );
      for (const row of t.rows) insert.run(row);
      insert.free();
    }
    db.run('PRAGMA query_only=ON');
    const stmt = db.prepare(sql);
    const columns = stmt.getColumnNames();
    const rows = [];
    let length = 0;
    while (rows.length < 101 && stmt.step()) {
      const row = stmt.get().map((v) => (v === null ? 'NULL' : String(v)));
      length += row.join('').length;
      if (length > 1000000)
        throw Error('Result too large. Select fewer columns or rows.');
      rows.push(row);
    }
    self.postMessage({ columns, rows });
  } catch (e) {
    self.postMessage({
      error: e instanceof Error ? e.message : 'Unable to run query.',
    });
  }
};
