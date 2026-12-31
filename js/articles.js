function toggleArticleMenu() {
  const menu = document.getElementById('mobile-nav');
  const button = document.getElementById('mobile-menu-button');
  if (!menu || !button) return;
  const willOpen = menu.hidden;
  menu.hidden = !willOpen;
  button.setAttribute('aria-expanded', String(willOpen));
}

document.addEventListener('click', event => {
  if (event.target.closest('#mobile-nav a')) {
    const menu = document.getElementById('mobile-nav');
    const button = document.getElementById('mobile-menu-button');
    if (menu) menu.hidden = true;
    if (button) button.setAttribute('aria-expanded', 'false');
  }
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const menu = document.getElementById('mobile-nav');
  const button = document.getElementById('mobile-menu-button');
  if (menu) menu.hidden = true;
  if (button) button.setAttribute('aria-expanded', 'false');
});

document.querySelectorAll('[data-current-year]').forEach(element => {
  element.textContent = String(new Date().getFullYear());
});

// Google Analytics events of the Q&A section. Only the article and its language are sent: no names, emails, texts, or ids.
const trackQa = (root, name) => window.gtag?.('event', `article_qa_${name}`, { article_slug: root.dataset.articleId.split(':')[0], article_language: document.documentElement.lang });
const QA_SUBMIT_ERROR = { he: 'לא הצלחנו לשלוח כרגע. נסו שוב בעוד רגע.', en: 'We could not send this right now. Please try again.', ru: 'Не удалось отправить вопрос. Попробуйте ещё раз чуть позже.' };

document.querySelectorAll('[data-qa-form]').forEach(form => {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const root = form.closest('[data-article-qa]'); const status = root.querySelector('[data-qa-status]');
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form)); data.consent = form.elements.consent.checked; data.articleId = root.dataset.articleId; data.locale = document.documentElement.lang; data.idempotencyKey = crypto.randomUUID().replaceAll('-', ''); data.consentVersion = '2026-12-v1';
    status.textContent = '…'; form.querySelector('button').disabled = true;
    try { const response = await fetch(`/api/article-qa/${encodeURIComponent(root.dataset.articleId)}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); if (!response.ok) throw new Error('submit'); status.textContent = root.querySelector('template[data-qa-success]').content.textContent; form.reset(); trackQa(root, 'submit'); } catch { status.textContent = QA_SUBMIT_ERROR[document.documentElement.lang] || QA_SUBMIT_ERROR.en; } finally { form.querySelector('button').disabled = false; }
  });
});

const VOTE_COPY = {
  he: { saved: 'תודה על המשוב.', removed: 'הדירוג בוטל.', error: 'לא הצלחנו לשמור את המשוב כרגע.', limited: 'יותר מדי לחיצות. נסו שוב בעוד דקה.' },
  en: { saved: 'Thanks for the feedback.', removed: 'Your rating was removed.', error: 'We could not save your feedback right now.', limited: 'Too many clicks. Please try again in a minute.' },
  ru: { saved: 'Спасибо за отзыв.', removed: 'Оценка отменена.', error: 'Не удалось сохранить отзыв.', limited: 'Слишком много нажатий. Попробуйте через минуту.' }
};
// Random per-browser id; the server stores only a salted digest of it per answer.
const VOTE_TOKEN_KEY = 'article-qa-vote-token';

document.querySelectorAll('[data-article-qa]').forEach(root => {
  if ('IntersectionObserver' in window) {
    const seen = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      seen.disconnect();
      trackQa(root, 'view');
    });
    seen.observe(root);
  }
  root.addEventListener('click', event => {
    if (event.target.closest('.article-qa-link')) trackQa(root, 'permalink_click');
    if (event.target.closest('a[href^="https://wa.me/"]')) trackQa(root, 'cta_click');
  });
  const groups = [...root.querySelectorAll('[data-qa-votes]')];
  if (!groups.length) return;
  const lang = document.documentElement.lang;
  const copy = VOTE_COPY[lang] || VOTE_COPY.he;
  const api = `/api/article-qa/${encodeURIComponent(root.dataset.articleId)}`;
  const clicks = new WeakMap();
  const post = async (path, body) => {
    const response = await fetch(api + path, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) throw Object.assign(new Error('vote'), { status: response.status });
    return response.json();
  };
  const show = (group, data) => group.querySelectorAll('[data-qa-vote]').forEach(button => {
    button.setAttribute('aria-pressed', String(data.vote === button.dataset.qaVote));
    button.querySelector('[data-qa-vote-count]').textContent = String(button.dataset.qaVote === 'up' ? data.helpfulCount : data.unhelpfulCount);
  });

  groups.forEach(group => group.addEventListener('click', async event => {
    const button = event.target.closest('[data-qa-vote]');
    if (!button || group.getAttribute('aria-busy') === 'true') return;
    const status = group.parentElement.querySelector('[data-qa-vote-status]');
    const vote = button.getAttribute('aria-pressed') === 'true' ? 'none' : button.dataset.qaVote;
    group.setAttribute('aria-busy', 'true');
    clicks.set(group, (clicks.get(group) || 0) + 1);
    try {
      let token = localStorage.getItem(VOTE_TOKEN_KEY);
      if (!token) { token = crypto.randomUUID().replaceAll('-', ''); localStorage.setItem(VOTE_TOKEN_KEY, token); }
      show(group, await post(`/vote/${encodeURIComponent(group.dataset.questionId)}`, { token, vote }));
      trackQa(root, vote === 'none' ? 'vote_remove' : `vote_${vote}`);
      status.textContent = vote === 'none' ? copy.removed : copy.saved;
    } catch (error) {
      status.textContent = error.status === 429 ? copy.limited : copy.error;
    } finally { group.removeAttribute('aria-busy'); }
  }));

  // Restore this browser's selection. A click made while this is in flight is newer and wins.
  const restore = async () => {
    try {
      const token = localStorage.getItem(VOTE_TOKEN_KEY);
      if (!token) return;
      const before = groups.map(group => clicks.get(group) || 0);
      const { items } = await post(`/votes?locale=${encodeURIComponent(lang)}`, { token });
      groups.forEach((group, index) => {
        const item = items.find(entry => entry.id === group.dataset.questionId);
        if (item && (clicks.get(group) || 0) === before[index]) show(group, item);
      });
    } catch { /* the server-rendered counts stay; voting still works */ }
  };
  restore();
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
});
