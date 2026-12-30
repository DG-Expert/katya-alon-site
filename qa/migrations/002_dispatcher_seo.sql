ALTER TABLE notifications ADD COLUMN idempotency_key TEXT;
ALTER TABLE notifications ADD COLUMN last_error TEXT NOT NULL DEFAULT '';
ALTER TABLE notifications ADD COLUMN ambiguous_until TEXT;
UPDATE notifications SET idempotency_key = id WHERE idempotency_key IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS notifications_idempotency ON notifications(idempotency_key);

CREATE TABLE IF NOT EXISTS public_tombstones (
  question_id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL,
  locale TEXT NOT NULL,
  removed_at TEXT NOT NULL,
  reason TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS public_tombstones_delta ON public_tombstones(removed_at, question_id);
