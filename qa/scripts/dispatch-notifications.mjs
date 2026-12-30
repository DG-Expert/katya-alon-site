import { createArticleQaDb } from '../src/db.js';
import { createTransports, NotificationDispatcher, publicReadVerifier } from '../src/notifications.js';
const transports = process.env.AQA_DISPATCHER_ENABLED === 'true' ? createTransports(process.env) : null;
if (!transports) {
  process.stdout.write(JSON.stringify({ processed: 0, disabled: true }) + '\n');
} else {
  const db = createArticleQaDb(process.env);
  try {
    const result = await new NotificationDispatcher(db, {
      transports,
      recipients: transports.recipients,
      publicVerifier: job => publicReadVerifier(job, { baseUrl: process.env.AQA_PUBLIC_BASE_URL || '' }),
      baseUrl: process.env.AQA_PUBLIC_BASE_URL || '',
      ownerDashboardBaseUrl: process.env.AQA_OWNER_DASHBOARD_BASE_URL || 'http://127.0.0.1:18787'
    }).dispatchAvailable(Number(process.env.AQA_DISPATCH_LIMIT || 10));
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } finally { db.close?.(); }
}
