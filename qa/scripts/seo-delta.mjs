import { createArticleQaDb } from '../src/db.js';
import { SeoDeltaReader } from '../src/seo-delta.js';
const db = createArticleQaDb(process.env, { readOnly: true });
try {
  const result = await new SeoDeltaReader({ get: (sql, ...p) => db.get(sql, ...p), all: (sql, ...p) => db.all(sql, ...p) }).read({ cursor: process.argv[2] || '', limit: process.argv[3] || 50 });
  process.stdout.write(`${JSON.stringify(result)}\n`);
} finally { db.close?.(); }
