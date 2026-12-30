import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function openSqlite(filename = ':memory:') {
  const db = new DatabaseSync(filename);
  db.exec('CREATE TABLE IF NOT EXISTS article_qa_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set(db.prepare('SELECT name FROM article_qa_migrations').all().map(row => row.name));
  if (!applied.has('001_article_qa.sql')) {
    db.exec(readFileSync(new URL('../migrations/001_article_qa.sql', import.meta.url), 'utf8'));
    db.prepare("INSERT INTO article_qa_migrations(name, applied_at) VALUES(?, datetime('now'))").run('001_article_qa.sql');
  }
  if (!applied.has('002_dispatcher_seo.sql')) {
    const has002 = db.prepare("SELECT 1 FROM pragma_table_info('notifications') WHERE name = 'idempotency_key'").get() && db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'public_tombstones'").get();
    if (!has002) db.exec(readFileSync(new URL('../migrations/002_dispatcher_seo.sql', import.meta.url), 'utf8'));
    db.prepare("INSERT INTO article_qa_migrations(name, applied_at) VALUES(?, datetime('now'))").run('002_dispatcher_seo.sql');
  }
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
  // D1 batch() is the atomic transaction primitive. Callers must do reads
  // before entering the batch and only queue writes here.
  async transaction(fn) {
    const statements = [];
    const tx = { run: async (sql, ...params) => { statements.push([sql, params]); return { changes: 1 }; } };
    await fn(tx);
    return statements.length ? this.batch(statements) : { success: true };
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

// Dashboard-only Cloudflare REST adapter. The token stays in this process and
// the browser can never select SQL or see provider response metadata.
export class CloudflareD1RestAdapter {
  constructor({ accountId, databaseId, apiToken, fetchImpl = fetch, endpoint, timeoutMs = 10_000 } = {}) {
    if (!/^[a-f0-9]{32}$/i.test(accountId || '') || !/^[a-f0-9-]{3,64}$/i.test(databaseId || '') || !apiToken) throw new Error('d1_configuration_required');
    this.endpoint = endpoint || `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
    this.apiToken = apiToken; this.fetchImpl = fetchImpl; this.timeoutMs = timeoutMs;
  }
  async request(payload) {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(this.endpoint, { method: 'POST', headers: { Authorization: `Bearer ${this.apiToken}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload), signal: controller.signal });
      if (!response.ok) throw new Error(`d1_http_${response.status}`);
      const body = await response.json();
      if (!body.success || !Array.isArray(body.result)) throw new Error('d1_query_failed');
      return body.result;
    } finally { clearTimeout(timer); }
  }
  async run(sql, ...params) { const [result] = await this.request({ sql, params }); return { changes: Number(result?.meta?.changes || 0), ...result?.meta }; }
  async get(sql, ...params) { const [result] = await this.request({ sql, params }); return result?.results?.[0] || null; }
  async all(sql, ...params) { const [result] = await this.request({ sql, params }); return result?.results || []; }
  async batch(statements) {
    const [result] = await this.request({ batch: statements.map(([sql, params]) => ({ sql, params })) });
    return result;
  }
  async transaction(fn) {
    const statements = [];
    await fn({ run: async (sql, ...params) => { statements.push([sql, params]); return { changes: 1 }; } });
    return statements.length ? this.batch(statements) : { success: true };
  }
}

function configuredValues(env, prefix) {
  return [env[`${prefix}_ACCOUNT_ID`], env[`${prefix}_DATABASE_ID`], env[`${prefix}_API_TOKEN`]];
}

// Scheduled processes must choose one explicit source. A partial D1 setup is
// an error, never a reason to silently write to a local SQLite file.
export function createArticleQaDb(env = process.env, { readOnly = false } = {}) {
  const prefix = readOnly ? 'AQA_SEO_D1' : 'AQA_D1';
  const values = configuredValues(env, prefix);
  const hasAnyD1 = values.some(Boolean);
  if (hasAnyD1 && values.some(value => !value)) throw new Error(`${prefix.toLowerCase()}_configuration_incomplete`);
  if (values.every(Boolean)) {
    const adapter = new CloudflareD1RestAdapter({ accountId: values[0], databaseId: values[1], apiToken: values[2] });
    if (readOnly) return { get: adapter.get.bind(adapter), all: adapter.all.bind(adapter), close: () => {} };
    return adapter;
  }
  if (readOnly && configuredValues(env, 'AQA_D1').some(Boolean)) throw new Error('seo_readonly_configuration_required');
  if (!env.AQA_DB_PATH) throw new Error('database_configuration_required');
  const adapter = openSqlite(env.AQA_DB_PATH);
  return readOnly ? { get: adapter.get.bind(adapter), all: adapter.all.bind(adapter), close: adapter.close.bind(adapter) } : adapter;
}
