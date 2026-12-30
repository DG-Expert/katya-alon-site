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

document.querySelectorAll('[data-qa-form]').forEach(form => {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const root = form.closest('[data-article-qa]'); const status = root.querySelector('[data-qa-status]');
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form)); data.consent = form.elements.consent.checked; data.articleId = root.dataset.articleId; data.locale = document.documentElement.lang; data.idempotencyKey = crypto.randomUUID().replaceAll('-', ''); data.consentVersion = '2026-12-v1';
    status.textContent = '…'; form.querySelector('button').disabled = true;
    try { const response = await fetch(`/api/article-qa/${encodeURIComponent(root.dataset.articleId)}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); if (!response.ok) throw new Error('submit'); status.textContent = root.querySelector('template[data-qa-success]').content.textContent; form.reset(); } catch { status.textContent = document.documentElement.lang === 'he' ? 'לא הצלחנו לשלוח כרגע. נסו שוב בעוד רגע.' : 'We could not send this right now. Please try again.'; } finally { form.querySelector('button').disabled = false; }
  });
});

document.querySelectorAll('[data-qa-helpful]').forEach(button => {
  button.addEventListener('click', async () => {
    const root = button.closest('[data-article-qa]'); const status = root.querySelector(`[id="helpful-${button.dataset.questionId}"]`); button.disabled = true;
    try { const key = 'article-qa-vote-token'; let token = localStorage.getItem(key); if (!token) { token = crypto.randomUUID().replaceAll('-', ''); localStorage.setItem(key, token); } const response = await fetch(`/api/article-qa/${encodeURIComponent(root.dataset.articleId)}/vote/${encodeURIComponent(button.dataset.questionId)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || 'vote'); button.querySelector('[data-qa-helpful-count]').textContent = String(data.helpfulCount); status.textContent = data.counted ? (document.documentElement.lang === 'he' ? 'תודה על המשוב.' : 'Thanks for the feedback.') : (document.documentElement.lang === 'he' ? 'כבר סימנתם את התשובה הזו.' : 'You already marked this answer.'); } catch { status.textContent = document.documentElement.lang === 'he' ? 'לא הצלחנו לשמור את המשוב כרגע.' : 'We could not save your feedback right now.'; } finally { button.disabled = false; }
  });
});
