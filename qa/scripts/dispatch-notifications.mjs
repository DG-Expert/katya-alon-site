import { openSqlite } from '../src/db.js';
import { createTransports, NotificationDispatcher, publicReadVerifier } from '../src/notifications.js';
const db = openSqlite(process.env.AQA_DB_PATH || ':memory:');
try {
  const transports = createTransports(process.env);
  const result = await new NotificationDispatcher(db, { transports, publicVerifier: job => publicReadVerifier(job), baseUrl: process.env.AQA_PUBLIC_BASE_URL || '' }).dispatchAvailable(Number(process.env.AQA_DISPATCH_LIMIT || 10));
  process.stdout.write(`${JSON.stringify(result)}\n`);
} finally { db.close(); }
