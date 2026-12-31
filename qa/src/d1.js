// Worker-safe D1 adapter. Keep SQLite/file-system adapters out of the public Worker graph.
export class D1Adapter {
  constructor(db) { this.db = db; }
  // D1 reports affected rows in meta.changes; repository code reads .changes like SQLite.
  async run(sql, ...params) { const result = await this.db.prepare(sql).bind(...params).run(); return { ...result, changes: Number(result?.meta?.changes || 0) }; }
  async get(sql, ...params) { return (await this.db.prepare(sql).bind(...params).first()) || null; }
  async all(sql, ...params) { return (await this.db.prepare(sql).bind(...params).all()).results; }
  async batch(statements) { return this.db.batch(statements.map(([sql, params]) => this.db.prepare(sql).bind(...params))); }
  async transaction(fn) {
    const statements = [];
    const tx = { run: async (sql, ...params) => { statements.push([sql, params]); return { changes: 1 }; } };
    await fn(tx);
    return this.batch(statements);
  }
}
