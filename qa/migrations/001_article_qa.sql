CREATE TABLE IF NOT EXISTS article_registry (
  article_id TEXT NOT NULL,
  locale TEXT NOT NULL CHECK (locale IN ('he','en','ru')),
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  source_version TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  PRIMARY KEY (article_id, locale), UNIQUE (canonical_url)
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL,
  locale TEXT NOT NULL CHECK (locale IN ('he','en','ru')),
  first_name TEXT NOT NULL,
  email TEXT NOT NULL,
  question_text TEXT NOT NULL,
  consent_version TEXT NOT NULL,
  consented_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','draft','answered','published','unpublished','rejected','spam','erasure_pending','erased')),
  idempotency_key TEXT NOT NULL UNIQUE,
  source_token TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (article_id, locale) REFERENCES article_registry(article_id, locale)
);

CREATE TABLE IF NOT EXISTS answers (
  question_id TEXT PRIMARY KEY REFERENCES questions(id),
  answer_text TEXT NOT NULL,
  answered_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public_questions (
  question_id TEXT PRIMARY KEY REFERENCES questions(id),
  article_id TEXT NOT NULL,
  locale TEXT NOT NULL,
  first_name TEXT NOT NULL,
  question_text TEXT NOT NULL,
  answer_text TEXT NOT NULL,
  received_at TEXT NOT NULL,
  published_at TEXT NOT NULL,
  modified_at TEXT NOT NULL,
  helpful_count INTEGER NOT NULL DEFAULT 0 CHECK (helpful_count >= 0),
  FOREIGN KEY (article_id, locale) REFERENCES article_registry(article_id, locale)
);

CREATE TABLE IF NOT EXISTS moderation_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id TEXT NOT NULL REFERENCES questions(id),
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id),
  recipient TEXT NOT NULL CHECK (recipient IN ('ariel','katya','visitor')),
  kind TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending','processing','sent','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at TEXT NOT NULL,
  claimed_until TEXT,
  sent_at TEXT,
  UNIQUE(question_id, recipient, kind)
);

CREATE TABLE IF NOT EXISTS helpful_votes (
  question_id TEXT NOT NULL REFERENCES public_questions(question_id),
  token_digest TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(question_id, token_digest)
);

CREATE TABLE IF NOT EXISTS deletion_tombstones (
  question_id TEXT PRIMARY KEY,
  deleted_at TEXT NOT NULL,
  reason TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public_rate_limit_buckets (
  bucket_digest TEXT PRIMARY KEY,
  window_started_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0)
);

CREATE INDEX IF NOT EXISTS questions_article_status ON questions(article_id, locale, status, received_at);
CREATE INDEX IF NOT EXISTS public_article_published ON public_questions(article_id, locale, published_at DESC);
CREATE INDEX IF NOT EXISTS notifications_claimable ON notifications(state, available_at);
CREATE INDEX IF NOT EXISTS moderation_question_time ON moderation_events(question_id, created_at);
CREATE INDEX IF NOT EXISTS public_rate_limit_expiry ON public_rate_limit_buckets(expires_at);
