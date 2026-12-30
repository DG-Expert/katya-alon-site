import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function openSqlite(filename = ':memory:') {
  const db = new DatabaseSync(filename);
  for (const migration of ['001_article_qa.sql', '002_dispatcher_seo.sql']) db.exec(readFileSync(new URL(`../migrations/${migration}`, import.meta.url), 'utf8'));
  return new SqliteAdapter(db);
}

export class SqliteAdapter {
  constructor(db) { this.db = db; }
  run(sql, ...params) { return this.db.prepare(sql).run(...params); }
  get(sql, ...params) { return this.db.prepare(sql).get(...params) ?? null; }
  all(sql, ...params) { return this.db.prepare(sql).all(...params); }
  async transaction(fn) { this.db.exec('BEGIN IMMEDIATE'); try { const result = await fn(this); this.db.exec('COMMIT'); return result; } catch (error) { this.db.exec('ROLLBACK'); throw error; } }
  close() { this.db.close(); }
}

// Adapter for Cloudflare D1. SQL is always selected by repository code and values are bound.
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

// Dashboard-only outbound adapter. It accepts a narrow provider interface, never a browser SQL string.
export class OutboundD1Adapter {
  constructor(provider, allowlistedOperations) { this.provider = provider; this.allowlistedOperations = new Set(allowlistedOperations); }
  async query(operation, params = []) {
    if (!this.allowlistedOperations.has(operation)) throw new Error('operation_not_allowed');
    return this.provider.query(operation, params);
  }
}
