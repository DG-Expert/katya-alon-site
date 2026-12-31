-- Additive: every existing row is a legacy "helpful" vote, so it becomes an up vote (1).
ALTER TABLE helpful_votes ADD COLUMN vote INTEGER NOT NULL DEFAULT 1 CHECK (vote IN (1,-1));
-- Votes stored while the Worker failed to increment the counter are recovered from their rows.
UPDATE public_questions SET helpful_count=(SELECT COUNT(*) FROM helpful_votes v WHERE v.question_id=public_questions.question_id)
  WHERE helpful_count<(SELECT COUNT(*) FROM helpful_votes v WHERE v.question_id=public_questions.question_id);
