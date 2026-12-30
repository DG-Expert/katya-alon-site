const MAX_PAGE = 100;
export const SEO_FIELDS = Object.freeze(['id', 'articleId', 'title', 'url', 'locale', 'category', 'question', 'answer', 'publishedAt', 'updatedAt', 'helpfulCount', 'articleQuestionCount', 'cursor']);

export class SeoDeltaReader {
  constructor(readonlyDb) { if (!readonlyDb || typeof readonlyDb.get !== 'function' || typeof readonlyDb.all !== 'function' || typeof readonlyDb.run === 'function') throw new Error('readonly_adapter_required'); this.db = readonlyDb; }
  async read({ cursor = '', limit = 50 } = {}) {
    const size = Math.min(Math.max(Number(limit) || 50, 1), MAX_PAGE); const [rows, removed] = await Promise.all([
      this.db.all("SELECT p.question_id,p.article_id,p.locale,p.first_name,p.question_text,p.answer_text,p.published_at,p.modified_at,p.helpful_count,COUNT(*) OVER (PARTITION BY p.article_id,p.locale) AS article_question_count,ar.title,ar.canonical_url,ar.slug FROM public_questions p JOIN article_registry ar ON ar.article_id=p.article_id AND ar.locale=p.locale WHERE (p.modified_at>? OR (p.modified_at=? AND p.question_id>?)) ORDER BY p.modified_at,p.question_id LIMIT ?", cursorTime(cursor), cursorId(cursor), cursorId(cursor), size),
      this.db.all("SELECT t.question_id,t.article_id,t.locale,t.removed_at FROM public_tombstones t WHERE (t.removed_at>? OR (t.removed_at=? AND t.question_id>?)) ORDER BY t.removed_at,t.question_id LIMIT ?", cursorTime(cursor), cursorId(cursor), cursorId(cursor), size)
    ]);
    const items = rows.map(row => this.item(row)); const removals = removed.map(row => ({ id: row.question_id, articleId: row.article_id, locale: row.locale, removedAt: row.removed_at, cursor: `${row.removed_at}|${row.question_id}` }));
    return { items, removals, nextCursor: [...items, ...removals].map(x => x.cursor).sort().at(-1) || cursor };
  }
  item(row) { return { id: row.question_id, articleId: row.article_id, title: row.title, url: row.canonical_url, locale: row.locale, category: row.slug.split('/')[0] || row.slug, question: row.question_text, answer: row.answer_text, publishedAt: row.published_at, updatedAt: row.modified_at, helpfulCount: Number(row.helpful_count), articleQuestionCount: Number(row.article_question_count), cursor: `${row.modified_at}|${row.question_id}` }; }
}
function cursorTime(cursor) { return typeof cursor === 'string' && cursor.includes('|') ? cursor.slice(0, cursor.lastIndexOf('|')) : ''; }
function cursorId(cursor) { return typeof cursor === 'string' && cursor.includes('|') ? cursor.slice(cursor.lastIndexOf('|') + 1) : ''; }
