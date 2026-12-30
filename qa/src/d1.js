// Worker-safe D1 adapter. Keep SQLite/file-system adapters out of the public Worker graph.
export class D1Adapter {
  constructor(db) { this.db = db; }
  async run(sql, ...params) { return this.db.prepare(sql).bind(...params).run(); }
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
