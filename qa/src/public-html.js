import { escapeHtml } from './domain.js';

const COPY = {
  he: { title: 'יש לכם שאלה לקטיה?', intro: 'קראתם את המאמר ונשארתם עם שאלה? כתבו לי ואשמח לענות לכם באופן אישי.', name: 'שם פרטי', email: 'אימייל פרטי', question: 'השאלה שלכם', consent: 'אני מסכים/ה לפרסום השם הפרטי והשאלה לאחר אישור ועריכה.', submit: 'שליחת שאלה', privacy: 'אל תכתבו סודות אישיים או עסקיים.', community: 'שאלות ותשובות מהקהילה', empty: 'עדיין אין שאלות שפורסמו. אפשר להיות הראשונים לשאול.', helpful: 'התשובה עזרה לי', unhelpful: 'התשובה לא עזרה לי', feedback: 'משוב על התשובה', permalink: 'קישור קבוע לתשובה', success: 'תודה! השאלה שלכם התקבלה בהצלחה. לאחר שקטיה תענה עליה והיא תפורסם באתר, תקבלו עדכון ישירות למייל.' },
  en: { title: 'Do you have a question for Katya?', intro: 'Read the article and still have a question? Write to me and I’ll be happy to answer personally.', name: 'First name', email: 'Private email', question: 'Your question', consent: 'I agree to publish my first name and question after moderation.', submit: 'Send question', privacy: 'Please do not share personal or business secrets.', community: 'Questions and answers from the community', empty: 'No questions have been published yet. You can be the first to ask.', helpful: 'This answer helped me', unhelpful: 'This answer did not help me', feedback: 'Rate this answer', permalink: 'Permanent link to this answer', success: 'Thank you! Your question was received. After Katya answers and it is published, you will receive an update by email.' },
  ru: { title: 'Есть вопрос к Кате?', intro: 'Прочитали статью и остался вопрос? Напишите мне — я с радостью отвечу лично.', name: 'Имя', email: 'Личный email', question: 'Ваш вопрос', consent: 'Я согласен(на) опубликовать имя и вопрос после модерации.', submit: 'Отправить вопрос', privacy: 'Не указывайте личные или деловые секреты.', community: 'Вопросы и ответы сообщества', empty: 'Опубликованных вопросов пока нет. Задайте первый вопрос.', helpful: 'Ответ помог мне', unhelpful: 'Ответ мне не помог', feedback: 'Оцените ответ', permalink: 'Постоянная ссылка на ответ', success: 'Спасибо! Ваш вопрос получен. После ответа Кати и публикации вы получите уведомление на email.' }
};

const date = (value, lang) => new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB', { dateStyle: 'medium' }).format(new Date(value));
const inline = value => escapeHtml(value).replace(/\*([^*]+)\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\((\/(?:[a-zA-Z0-9_/?=&.#%-]+))\)/g, '<a href="$2">$1</a>');
// A blank line starts a paragraph; consecutive "- " lines form a list, also directly under a line of text.
// The dashboard preview (qa/dashboard/public/app.js) has the same rules.
export const formatAnswer = value => String(value || '').split(/\n{2,}/).map(block => {
  const groups = [];
  for (const line of block.split('\n')) {
    const list = line.startsWith('- ');
    if (groups.at(-1)?.list !== list) groups.push({ list, lines: [] });
    groups.at(-1).lines.push(list ? line.slice(2) : line);
  }
  return groups.map(({ list, lines }) => list ? `<ul>${lines.map(line => `<li>${inline(line)}</li>`).join('')}</ul>` : `<p>${lines.map(inline).join('<br>')}</p>`).join('');
}).join('');

const icon = path => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${path}</svg>`;
const THUMB_UP = icon('<path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm0 0 4-7a2.5 2.5 0 0 1 2.5 2.5V9h5.6a2 2 0 0 1 2 2.3l-1.2 8a2 2 0 0 1-2 1.7H7"/>');
const THUMB_DOWN = icon('<path d="M17 14V3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1zm0 0-4 7a2.5 2.5 0 0 1-2.5-2.5V15H4.9a2 2 0 0 1-2-2.3l1.2-8a2 2 0 0 1 2-1.7H17"/>');
const LINK = icon('<path d="M10 14a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 10a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>');
const voteButton = (type, label, svg, count) => `<button type="button" class="article-qa-vote" data-qa-vote="${type}" aria-pressed="false" title="${label}">${svg}<span class="article-qa-sr">${label}</span><span data-qa-vote-count>${Number(count) || 0}</span></button>`;

export function renderQaSection({ articleId, locale = 'he', items = [], cta = '' }) {
  const copy = COPY[locale] || COPY.he;
  const records = items.map(item => `<article class="article-qa-item" id="question-${escapeHtml(item.id)}"><header><p class="article-qa-meta"><span>${escapeHtml(item.firstName)}</span><time datetime="${escapeHtml(item.publishedAt)}">${date(item.publishedAt, locale)}</time></p><h3>${escapeHtml(item.question)}</h3></header><div class="article-qa-answer"><p class="article-qa-answer-byline">Katya Alon · ${locale === 'he' ? 'תשובה' : locale === 'ru' ? 'Ответ' : 'Answer'} <time datetime="${escapeHtml(item.modifiedAt || item.publishedAt)}">${date(item.modifiedAt || item.publishedAt, locale)}</time></p>${formatAnswer(item.answer)}<div class="article-qa-actions"><div class="article-qa-votes" role="group" aria-label="${copy.feedback}" data-qa-votes data-question-id="${escapeHtml(item.id)}">${voteButton('up', copy.helpful, THUMB_UP, item.helpfulCount)}${voteButton('down', copy.unhelpful, THUMB_DOWN, item.unhelpfulCount)}</div><a class="article-qa-link" href="#question-${escapeHtml(item.id)}" aria-label="${copy.permalink}" title="${copy.permalink}">${LINK}</a><span class="article-qa-status" data-qa-vote-status role="status" aria-live="polite"></span></div></div></article>`).join('');
  const list = records || '';
  return `<section class="article-qa" data-article-qa data-article-id="${escapeHtml(articleId)}" aria-labelledby="article-qa-title"><div class="article-qa-intro"><h2 id="article-qa-title">${copy.title}</h2><p>${copy.intro}</p></div><form class="article-qa-form" data-qa-form><label>${copy.name}<input name="firstName" required maxlength="100" autocomplete="given-name"></label><label>${copy.email}<input name="email" type="email" required maxlength="254" autocomplete="email"></label><label>${copy.question}<textarea name="question" required maxlength="4000" rows="5"></textarea></label><label class="article-qa-consent"><input name="consent" type="checkbox" required><span>${copy.consent}</span></label><input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="qa-honeypot"><p class="article-qa-note">${copy.privacy}</p><button type="submit">${copy.submit}</button><p class="article-qa-status" data-qa-status role="status" aria-live="polite"></p></form><div class="article-qa-community"><h2>${copy.community} <span data-qa-count>(${items.length})</span></h2><div data-qa-list>${list || `<p class="article-qa-empty">${copy.empty}</p>`}</div>${items.length && cta ? cta : ''}</div><template data-qa-success>${copy.success}</template></section>`;
}
