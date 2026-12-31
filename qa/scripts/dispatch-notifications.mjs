import { createArticleQaDb } from '../src/db.js';
import { createTransports, NotificationDispatcher, publicReadVerifier } from '../src/notifications.js';

const out = value => process.stdout.write(`${JSON.stringify(value)}\n`);
// --preflight sends nothing and changes no job; it works while the dispatcher is still disabled.
const preflight = process.argv.includes('--preflight');
const transports = preflight || process.env.AQA_DISPATCHER_ENABLED === 'true' ? createTransports(process.env) : null;
if (!transports) {
  out({ processed: 0, disabled: true });
  if (preflight) process.exitCode = 1;
} else {
  const baseUrl = process.env.AQA_PUBLIC_BASE_URL || '';
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(baseUrl)) throw new Error('public_base_url_required');
  const db = createArticleQaDb(process.env);
  try {
    if (preflight) {
      const provider = process.env.AQA_MAIL_PROVIDER;
      const jobs = await db.all('SELECT recipient,state,last_error,COUNT(*) AS count,MIN(available_at) AS oldest FROM notifications GROUP BY recipient,state,last_error ORDER BY recipient,state');
      let quota; let blocked;
      try { quota = (await transports.ariel.check?.())?.remaining; } catch (error) { blocked = error.code; process.exitCode = 1; }
      out({ preflight: true, provider, ...(blocked ? { blocked } : {}), ...(quota === undefined ? {} : { remainingQuota: quota }), jobs });
    } else {
      const result = await new NotificationDispatcher(db, {
        transports,
        recipients: transports.recipients,
        publicVerifier: job => publicReadVerifier(job, { baseUrl }),
        baseUrl,
        ownerDashboardBaseUrl: process.env.AQA_OWNER_DASHBOARD_BASE_URL || 'http://127.0.0.1:18787'
      }).dispatchAvailable(Number(process.env.AQA_DISPATCH_LIMIT || 10));
      out(result);
      if (result.blocked) process.exitCode = 1;
    }
  } finally { db.close?.(); }
}
