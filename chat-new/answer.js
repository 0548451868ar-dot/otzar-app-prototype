import { t, isEn } from './i18n.js'; // first: the chat is drawn in the program's language (Hebrew, or English left-to-right)
import { sampleAnswer } from './sample-answer.js';
import { askChat, chatMode, newConversation, getConversation, setConversation, bookInfo, cleanModelText } from './chat-api.js';
import { ico } from './icons.js';
import { initSettings, getSettings, setSetting } from './settings.js';
import { LEVELS, DEFAULT_LEVEL, SAMPLE_BALANCE, SAMPLE_QUOTA } from './levels.js';

// Remaining diamonds. Placeholder until the chat server returns the real balance; `?balance=N` in the URL is for trying the states.
const balanceParam = new URLSearchParams(location.search).get('balance');
let balance = balanceParam !== null && Number.isFinite(Number(balanceParam)) ? Number(balanceParam)
  : (() => { try { const v = sessionStorage.getItem('otzar-demo-balance'); return v !== null ? Number(v) : SAMPLE_BALANCE; } catch { return SAMPLE_BALANCE; } })(); // the demo switch below keeps its choice for the tab
// Diamond thresholds (advanced settings): ask before a question that costs more than this, warn when the balance is this low or lower.
// no price is shown per question (the store's rule), so there is no "this costs N, send?" either
const confirmAbove = () => Infinity;

// the month's diamonds (`?quota=N` to try the states): "used 80% / 95%" is measured against it
const quotaParam = new URLSearchParams(location.search).get('quota');
let quota = quotaParam !== null && Number(quotaParam) > 0 ? Number(quotaParam) : SAMPLE_QUOTA;
// what the person has: 'active' (a package) · 'free' (new: a few free diamonds, no package yet) · 'ended' (the package ended)
// lostTopup: the top-up diamonds that were lost when the package ended (0 = none). The server sends these; the demo switch below sets them.
let plan = 'active', lostTopup = 0;
// used up: not even the cheapest depth can be paid for (10 left when 50 sources cost ~45 is "used up", not "pick another depth")
const usedUp = () => balance < Math.min(...LEVELS.map(l => l.diamonds));
// a few credits are left, but not enough for one more question (e.g. 10 when the cheapest depth is ~45)
const leftover = () => balance > 0 && usedUp();
// the package is valid until (the server sends it; the demo: 29 days from today, "a month from the day of payment")
const mkUntil = n => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
let daysLeft = 29; // days until the package ends (the server sends the date)
let until = mkUntil(daysLeft);
const fmtDate = d => [d.getDate(), d.getMonth() + 1].map(x => String(x).padStart(2, '0')).join('.') + '.' + d.getFullYear(); // 30.12.2026
// the store button's words follow the person's state: buy credits (a package) · buy a package (free) · renew it (ended)
const storeLabel = () => (plan === 'free' ? 'לרכישת מנוי' : plan === 'ended' ? 'לחידוש המנוי' : leftover() ? 'להרחבת המנוי' : 'לרכישת קרדיטים');
// "3 קרדיטים" / "קרדיט אחד"
const creditsText = n => (n === 1 ? 'קרדיט אחד' : `${n.toLocaleString('en-US')} קרדיטים`);
try { const d = JSON.parse(sessionStorage.getItem('otzar-demo-plan') || 'null'); if (d && balanceParam === null) ({ plan, lostTopup } = d), quota = d.quota ?? quota, daysLeft = d.days ?? 29, until = mkUntil(daysLeft); } catch {}
const usedPct = () => Math.round(100 * (1 - balance / quota));
let sendBlocked = false; // not enough diamonds for the chosen level

const $ = (sel, root = document) => root.querySelector(sel);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// Renders "**bold**" segments as <strong>, "*mention*" (a name of a work, a phrase) as <em class="answer-mention"> (semibold, not slanted: Hebrew has no italics), everything else as text.
function richText(node, text) {
  text.split(/(\*\*[^*]+\*\*|\*[^*\s](?:[^*]*[^*\s])?\*)/).forEach(part => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) node.append(el('strong', null, part.slice(2, -2)));
    else if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) node.append(el('em', 'answer-mention', part.slice(1, -1)));
    else if (part) node.append(part);
  });
  return node;
}

// Like richText, but wraps the text taken from the cited book (⟦…⟧, or the whole
// block when unmarked) in .cited-span so only that part is highlighted on hover.
function citedText(node, text) {
  const marked = text.includes('⟦') ? text : `⟦${text}⟧`;
  marked.split(/(⟦[^⟧]*⟧)/).forEach(part => {
    if (part.startsWith('⟦')) node.append(richText(el('span', 'cited-span'), part.slice(1, -1)));
    else if (part) richText(node, part);
  });
  return node;
}

// data.db may be briefly locked by the Otzar program, so retry a few times.
async function fetchBooks(ids, attempts = 2) {
  // books the chat API named itself need no lookup; the rest come from data.db (it may be locked by the Otzar program: retry, then show them as "ספר #id")
  const known = new Map(ids.filter(id => bookInfo.has(id)).map(id => [id, bookInfo.get(id)]));
  const rest = ids.filter(id => !known.has(id));
  if (!rest.length) return known;
  for (let i = 1; ; i++) {
    const res = await fetch(`/api/books?ids=${rest.join(',')}`).catch(() => null);
    if (res?.ok) return new Map([...known, ...(await res.json()).map(b => [b.id, b])]);
    if (i >= attempts) return new Map([...known, ...rest.map(id => [id, { id, missing: true }])]);
    await new Promise(r => setTimeout(r, 1000 * i));
  }
}

function bookTitle(book) {
  if (!book || book.missing) return `ספר #${book?.id ?? '?'}`;
  return book.volume ? `${book.name} ${book.volume}` : book.name;
}

// a source is "cited" when the answer's text points to it; the others were only found by the search (answers saved earlier have no flag: all cited)
const isCited = s => s.cited !== false;
const usedCounts = answer => { const used = (answer?.sources ?? []).filter(isCited); return { quotes: used.reduce((n, s) => n + s.quotes.length, 0), books: used.length }; };

function renderSummary(answer) {
  const { quotes, books: usedBooks } = usedCounts(answer);
  const usedIds = answer.sources.filter(isCited).map(x => x.bookId);
  const summary = $('.sources-summary');
  summary.replaceChildren(
    'בתשובה זו נעשה שימוש ב-', document.createElement('br'), el('strong', null, String(quotes)),
    ' ציטוטים מ-', el('strong', null, String(usedBooks)), ' הספרים הבאים:',
  );
  // hand-off: show these books in the program's own books list
  $('.sources-show').onclick = () => {
    document.dispatchEvent(new CustomEvent('otzar:show-books', { detail: { bookIds: usedIds } }));
    showToast(`מציג ${usedIds.length} ספרים ברשימת הספרים`);
  };
}

// ⟪…⟫ inside a quote marks the search words that were found in it: bold brown, as in the program's search results
function quoteParts(raw) { return raw.split(/(⟪[^⟫]*⟫)/).filter(Boolean).map(p => p.startsWith('⟪') ? { t: p.slice(1, -1), hit: true } : { t: p, hit: false }); }
const quotePlain = raw => raw.replace(/[⟪⟫]/g, '');
function fillQuote(target, parts, limit = Infinity) {
  target.replaceChildren();
  let left = limit;
  for (const p of parts) {
    if (left <= 0) break;
    const t = p.t.slice(0, left);
    left -= t.length;
    if (!t) continue;
    if (p.hit) { const m = document.createElement('mark'); m.className = 'hit'; m.textContent = t; target.append(m); } else target.append(t);
  }
}

// A passage from a book is shown up to QUOTE_LINES lines, no more: it is cut at a word and ends with "…". The rest is not in the page at all,
// so it cannot be selected or copied. Measured when the passage is on screen; before that (a closed book) it is cut at a fixed length.
const QUOTE_LINES = 5;
const UNMEASURED_CAP = 320;
function fitQuote(host, content, parts, lines = QUOTE_LINES) {
  const plain = parts.map(p => p.t).join('');
  const wordEnd = n => { const i = plain.lastIndexOf(' ', n); return i > 0 ? i : n; };
  const cut = n => { fillQuote(content, parts, n); content.append('…'); };
  fillQuote(content, parts);
  if (!host.isConnected || !host.getClientRects().length) { if (plain.length > UNMEASURED_CAP) cut(wordEnd(UNMEASURED_CAP)); return; }
  const maxH = lines * (parseFloat(getComputedStyle(host).lineHeight) || 24) + 1;
  if (host.scrollHeight <= maxH) return;
  let lo = 0, hi = plain.length;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; cut(mid); if (host.scrollHeight <= maxH) lo = mid; else hi = mid; }
  cut(wordEnd(lo));
}

function renderBookItem(source, book) {
  const li = el('li', 'book-item');
  li.id = `book-${source.bookId}`;

  const header = el('button', 'book-item__header');
  header.type = 'button';
  header.setAttribute('aria-expanded', 'false');
  const bookInfo = el('span', 'book-item__book');
  bookInfo.append(
    el('span', 'book-item__title ui-title-m', bookTitle(book)),
    el('span', 'book-item__author ui-body-m', book?.authors ?? ''),
  );
  header.append(bookInfo);

  const quotes = el('ul', 'book-item__quotes');
  const toggleSlot = el('span', 'book-item__view'); // text / clip toggle of this book, shown beside the count while it is open
  toggleSlot.addEventListener('click', e => e.stopPropagation());
  // the text / clip toggle of this book floats at the top-left corner of its quotes (no extra height)
  const renderQuotes = () => {
    quotes.replaceChildren();
    toggleSlot.replaceChildren(bookToggle(source.bookId));
    const mode = viewOf(source.bookId);
    const fits = []; // cutting to the lines needs the rows to be in the page
    for (const q of source.quotes) {
      const row = el('li', 'quote');
      // the ציון (e.g. "חלק ב") is preferred over the page number when the book has one
      const label = quoteLabel(q);
      const pageBtn = el('button', 'quote__page ui-caption-strong', label);
      pageBtn.type = 'button';
      pageBtn.dataset.tip = quoteTip(q);
      pageBtn.setAttribute('aria-label', `פתיחת הספר ${quoteWhere(q)}`);
      pageBtn.addEventListener('click', () => openBook(source.bookId, q.page));
      // no open icon and no copy button: the row itself answers to the pointer (double click opens the book), the text is not meant to be copied out
      const body = el('div', 'quote__body');
      if (mode === 'clip') {
        // clip view: the page crop with its ציון (top) and page (bottom) badges on it — as in the program
        const clip = clipView(q, book, 'quote__clip');
        clip.addEventListener('click', () => openBook(source.bookId, q.page));
        body.append(clip);
      } else {
        const text = el('p', 'quote__text ui-body-m');
        body.append(text);
        // [ציון chip] passage … [עוד ⌄] — the chip is inline at the start
        const parts = quoteParts(q.text);
        const content = el('span', 'quote__content');
        text.append(pageBtn, content);
        fits.push(() => fitQuote(text, content, parts));
        text.title = 'לחיצה כפולה לפתיחת הספר';
        text.addEventListener('dblclick', e => { if (e.target.closest('button')) return; getSelection().removeAllRanges(); openBook(source.bookId, q.page); });
      }
      // clip view: the icons sit on the image, bottom-left (as in the hover preview); text view: a column at the row's end
      row.append(body);
      quotes.append(row);
    }
    fits.forEach(f => f());
  };
  li._render = renderQuotes;
  renderQuotes();
  // the panel can be resized (the program's side panel is flexible): re-cut the clamped passages to the new width
  let lastWidth = 0;
  new ResizeObserver(entries => {
    const w = Math.round(entries[0].contentRect.width);
    if (w && lastWidth && w !== lastWidth && li.classList.contains('is-open')) li._render();
    if (w) lastWidth = w;
  }).observe(quotes);

  // open the book (first cited page) — always available, independent of expanding the row
  // row = [header (title + author)] [open — hover only] [count]. The count sits outside the header so
  // the hover button appears to its right and never pushes it. A click anywhere on the row toggles it.
  const counter = el('span', 'book-item__counter');
  counter.append(el('span', 'book-item__count ui-caption', String(source.quotes.length)), toggleSlot);
  const row = el('div', 'book-item__row');
  row.append(
    header,
    counter,
  );
  row.addEventListener('click', e => {
    setOpen(li, !li.classList.contains('is-open'));
    if (e.detail > 0) document.activeElement?.blur?.(); // real mouse click: no lingering focus ring / controls
  });

  li.append(row, quotes);
  return li;
}

// Clip (גזיר) = image cut from the book page + two badges on it (design: Program file 13331:169106):
// one chip (ציון, else page) on the image, top right. clip-sample.png stands in for the crop.
function clipView(q, book, cls) {
  const wrap = el('div', 'clip ' + cls);
  const img = el('img', 'clip__img');
  img.src = q?.clip ?? 'clip-sample.png';
  img.alt = `גזיר מתוך ${bookTitle(book)}${q ? `, ${q.ref ?? `עמוד ${q.page}`}` : ''}`;
  wrap.append(img);
  // one badge, like the chip in the text view: the ציון when there is one, otherwise the page
  const badges = el('div', 'clip__badges');
  badges.append(el('span', 'clip__badge clip__badge--page', q ? quoteLabel(q) : ''));
  wrap.append(badges);
  return wrap;
}

// ---- Text / clip (גזיר) view, shared by the open books and the hover preview ----
let defaultView = getSettings().quoteView === 'clip' ? 'clip' : 'text'; // 'text' | 'clip' — the default for all books, from the settings
const bookView = new Map(); // bookId → 'text' | 'clip': a specific choice for that one book
const viewOf = bookId => bookView.get(bookId) ?? defaultView;
function quoteLabel(q) { return q.ref ?? (q.page != null ? String(q.page) : ''); } // never the word "undefined"
function quoteWhere(q) { return q.ref ? `ב${q.ref}` : `בעמוד ${q.page}`; }
function quoteTip(q) { return `פתיחה ${quoteWhere(q)}`; }
// one book: its own toggle (or the one in its hover preview)
function setBookView(bookId, mode) {
  if (viewOf(bookId) === mode) return;
  bookView.set(bookId, mode);
  document.getElementById('book-' + bookId)?._render?.();
  if (!preview.hidden && previewTarget?.bookId === bookId) fillPreview(previewTarget.bookId, previewTarget.page);
}
// all books: the default in the settings (clears the per-book choices)
function setDefaultView(mode) {
  defaultView = mode;
  bookView.clear();
  document.querySelectorAll('.book-item').forEach(li => li._render?.());
  if (!preview.hidden && previewTarget) fillPreview(previewTarget.bookId, previewTarget.page);
}
// Figma 114:5498 — left to right: text, clip. The active one is raised (white + soft shadow)
function bookToggle(bookId) {
  const box = el('div', 'seg-toggle book-toggle');
  box.setAttribute('role', 'group');
  const now = viewOf(bookId);
  for (const mode of ['text', 'clip']) {
    const btn = iconButton('seg-toggle__btn' + (now === mode ? ' is-active' : ''), mode, mode === 'clip' ? 'גזיר' : 'טקסט', () => setBookView(bookId, mode));
    btn.setAttribute('aria-pressed', String(now === mode));
    box.append(btn);
  }
  return box;
}

function setOpen(item, open) {
  if (open) requestAnimationFrame(() => item._render?.()); // re-fit clamped passages now that they have a size
  item.classList.toggle('is-open', open);
  $('.book-item__header', item).setAttribute('aria-expanded', String(open));
}

// same "open in new window" icon as in the preview window — one icon per action
const ARROW_SVG = ico('open-window', 24);
let current = { answer: null, books: new Map() };

// ---- Open the book on screen (arrow) ----
// In the real program this hands off to the reader; here it fires an event and shows a toast.
let toastTimer;
function showToast(text) {
  const toast = $('.toast');
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
}
function openBook(bookId, page = findQuote(bookId)?.page) {
  document.dispatchEvent(new CustomEvent('otzar:open-book', { detail: { bookId, page } }));
  const q = page ? findQuote(bookId, page) : null;
  showToast(`פותח את ${bookTitle((viewTurn ?? current).books.get(bookId))}${page ? `, ${q?.ref ?? `עמוד ${page}`}` : ''}`);
}

// ---- Answer actions: copy / share / print / PDF / Word / edit ----
// Exports use the answer as it is on screen (including edits); cites become "(book name)".
function answerForExport() {
  const clone = $('.answer').cloneNode(true);
  clone.removeAttribute('contenteditable');
  clone.querySelectorAll('.cite').forEach(c => c.replaceWith(` (${c.querySelector('.cite__badge').textContent})`));
  clone.querySelectorAll('.source-row').forEach(r => { const p = document.createElement('p'); p.textContent = r.textContent.trim(); r.replaceWith(p); });
  clone.querySelectorAll('.cited-span').forEach(s => s.replaceWith(...s.childNodes));
  return clone;
}
function sourcesForExport() {
  return current.answer.sources.map(s => {
    const b = current.books.get(s.bookId);
    return { title: bookTitle(b), authors: b?.authors ?? '', pages: s.quotes.map(q => q.ref ?? q.page).join(', ') };
  });
}
const AI_NOTICE_TITLE = 'תשובה זו נוצרה על ידי בינה מלאכותית (AI) ועלולה לטעות';
const AI_NOTICE_BODY = 'יש לבדוק אותה היטב מול המקורות. אין להסתמך עליה להלכה - לשאלות הלכה יש לפנות לרב.';
function answerPlainText() {
  const body = [...answerForExport().children].map(n => n.matches('.answer-table')
    ? [...n.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent.trim()).join(' | ')).join('\n') // a table: one line per row
    : n.textContent.trim()).filter(Boolean).join('\n\n');
  const sources = sourcesForExport().map(s => `• ${s.title}${s.authors ? ` - ${s.authors}` : ''} (עמ' ${s.pages})`).join('\n');
  return `${current.answer.topic}\n\n${AI_NOTICE_TITLE}. ${AI_NOTICE_BODY}\n\n${body}\n\n${t('מקורות')}:\n${sources}`;
}
function esc(t) { return String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function answerDocument() {
  const sources = sourcesForExport().map(s => `<li><b>${esc(s.title)}</b>${s.authors ? ` - ${esc(s.authors)}` : ''} <span class="pg">(עמ' ${esc(s.pages)})</span></li>`).join('');
  return `<!doctype html><html dir="${isEn ? 'ltr' : 'rtl'}" lang="${isEn ? 'en' : 'he'}"><head><meta charset="utf-8"><title>${esc(current.answer.topic)}</title>
<style>
  body { direction: rtl; font-family: 'Frank Ruhl Libre', 'David', 'Times New Roman', serif; font-size: 13pt; line-height: 1.6; color: #212121; margin: 2cm; }
  h1, h2, h3, .meta { font-family: 'Noto Sans Hebrew', Arial, sans-serif; }
  h1 { font-size: 18pt; margin: 0 0 4pt; }
  .meta { color: #626262; font-size: 10pt; margin: 0 0 14pt; }
  blockquote { margin: 0 0 10pt; font-weight: 600; }
  table { border-collapse: collapse; width: 100%; margin: 0 0 10pt; font-size: 11pt; }
  th, td { border: 1px solid #ccc; padding: 4pt 6pt; vertical-align: top; text-align: right; }
  th { background: #f5f5f5; font-weight: 700; }
  .sources { font-family: 'Noto Sans Hebrew', Arial, sans-serif; font-size: 10pt; border-top: 1px solid #ccc; margin-top: 18pt; padding-top: 8pt; }
  .pg { color: #626262; }
  .ai { font-family: 'Noto Sans Hebrew', Arial, sans-serif; font-size: 10.5pt; border: 1px solid #9E6604; background: #fbf3e4; padding: 6pt 8pt; margin: 0 0 14pt; }
</style></head><body>
<h1>${esc(current.answer.topic)}</h1>
<p class="meta">שאלה: ${esc(current.answer.question)}</p>
<p class="ai"><b>${AI_NOTICE_TITLE}.</b> ${AI_NOTICE_BODY}</p>
${answerForExport().innerHTML}
<div class="sources"><b>מקורות</b><ul>${sources}</ul></div>
</body></html>`;
}
function printAnswer() {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;';
  frame.srcdoc = answerDocument();
  frame.onload = () => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1000);
  };
  document.body.append(frame);
}
function downloadWord() {
  const blob = new Blob(['﻿', answerDocument()], { type: 'application/msword' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${current.answer.topic}.doc`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Edit mode: the answer becomes an editable white sheet; the action row is replaced by a
// save / cancel bar. Esc cancels, Ctrl/Cmd+Enter saves. Citations stay intact (not editable).
let editSnapshot = null;
function startEdit() {
  const article = $('.answer');
  if (editSnapshot) return;
  editSnapshot = [...article.childNodes];                       // the live nodes, kept for cancel
  article.replaceChildren(...editSnapshot.map(n => n.cloneNode(true)));
  article.querySelectorAll('.cite').forEach(c => {
    c.contentEditable = 'false';
    // while editing, a source can be removed from the text: a red trash appears on it when it is hovered
    const rm = el('button', 'cite__remove');
    rm.type = 'button';
    rm.innerHTML = ico('trash', 24);
    rm.setAttribute('aria-label', 'הסרת המקור מהטקסט');
    rm.addEventListener('mousedown', e => e.preventDefault()); // keeps the caret where it was
    rm.addEventListener('click', () => { c.remove(); $('.edit-bar__save').disabled = false; });
    c.querySelector('.cite__badge').append(rm);
  });
  article.contentEditable = 'true';
  article.spellcheck = false; // no red squiggles under Hebrew / quoted words while editing
  $('.chat-panel').classList.add('is-editing');
  $('.edit-bar__save').disabled = true; // enabled once something changes
  preview.hidden = true; clearCited();
  article.focus();
  const sel = getSelection(); sel.selectAllChildren(article); sel.collapseToEnd();
}
function endEdit(save) {
  const article = $('.answer');
  if (!editSnapshot) return;
  article.contentEditable = 'false';
  if (save) { article.querySelectorAll('.cite__remove').forEach(b => b.remove()); article.querySelectorAll('.cite').forEach(bindCite); }
  else article.replaceChildren(...editSnapshot);
  editSnapshot = null;
  $('.chat-panel').classList.remove('is-editing');
  if (save) showToast('השינויים נשמרו');
}
function toggleEdit() { editSnapshot ? endEdit(true) : startEdit(); }
document.querySelector('.edit-bar__save').addEventListener('click', () => endEdit(true));
document.querySelector('.edit-bar__cancel').addEventListener('click', () => endEdit(false));
$('.answer').addEventListener('input', () => { if (editSnapshot) $('.edit-bar__save').disabled = false; });
$('.answer').addEventListener('keydown', e => {
  if (!editSnapshot) return;
  if (e.key === 'Escape') { e.preventDefault(); endEdit(false); }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); endEdit(true); }
});
// "refresh the answer": the same question is asked again and the new answer replaces this one (it is not added above it). It costs like any question
// (the confirmation for an expensive one applies) and the history keeps only the new answer for that turn.
let replaceNext = false; // the next send replaces the current answer instead of following it
let replaceTurn = false; // the answer being made replaces the last turn of the conversation in the history
function regenerate() {
  const q = current.answer?.question;
  if (!q || sendBlocked || panelBody.classList.contains('is-thinking')) return;
  replaceNext = true;
  if (currentLevel().diamonds > confirmAbove() && !pendingAsk) { pendingAsk = q; updateNotice(); return; }
  sendQuestion(q);
}
function expandMore() {
  const a = current.answer;
  if (!a || sendBlocked || panelBody.classList.contains('is-thinking')) return;
  const q = t('הרחב עוד בנושא: ') + (a.topic || a.question);
  if (currentLevel().diamonds > confirmAbove() && !pendingAsk) { pendingAsk = q; updateNotice(); return; }
  sendQuestion(q);
}
document.addEventListener('click', e => { if (e.target.closest('.answer-more') && !e.target.closest('.past')) expandMore(); }); // on the document: this code runs before panelBody is defined
const actions = {
  copy: async btn => { await navigator.clipboard.writeText(answerPlainText()); flashCopied(btn); },
  share: async () => {
    if (navigator.share) { try { await navigator.share({ title: current.answer.topic, text: answerPlainText() }); } catch { /* cancelled */ } }
    else { await navigator.clipboard.writeText(answerPlainText()); showToast('התשובה הועתקה לשיתוף'); }
  },
  print: () => printAnswer(),
  pdf: () => { showToast('בחלון ההדפסה בחרו "שמירה כ-PDF"'); printAnswer(); },
  word: () => { downloadWord(); showToast('קובץ Word ירד למחשב'); },
};
document.querySelectorAll('.answer-actions [data-action]').forEach(btn => btn.addEventListener('click', () => {
  const name = btn.dataset.action;
  if (name === 'edit') toggleEdit(btn);
  else Promise.resolve().then(() => actions[name]?.(btn)).catch(err => { console.error(err); showToast('הפעולה לא הצליחה'); });
}));

// ---- Hover preview of a cited book ----
const preview = $('.cite-preview');
let previewTimer;
let previewTarget = null; // {bookId, page} of the card on screen
let viewTurn = null; // the turn (answer + books) of the source being hovered, when it belongs to an earlier answer of the thread; null = the latest

function findQuote(bookId, page) {
  const source = (viewTurn ?? current).answer.sources.find(s => s.bookId === bookId);
  return source?.quotes.find(q => q.page === page) ?? source?.quotes[0];
}

// Preview of ONE cited passage — design: pogram-vr-25, "Section 1" (46:1893).
// Text mode = the quoted passage; clip mode (גזיר) = an image cut from the book page
// (clip-sample.png stands in until the program supplies the real crop per quote).
// Hovering the content shows open-in-new-window + copy at its bottom (46:1892).
const ICONS = {
  text: ico('view-text', 24),
  clip: ico('view-clip', 24),
  close: ico('close', 24),
  open: ico('open-window', 24),
  copy: ico('copy', 24),
};
// After copying, swap the button's icon for a check mark for ~2s
const CHECK_SVG = ico('check', 24);
function flashCopied(btn) {
  if (btn.classList.contains('is-copied')) return;
  const original = btn.innerHTML;
  btn.classList.add('is-copied');
  btn.innerHTML = CHECK_SVG;
  setTimeout(() => { btn.innerHTML = original; btn.classList.remove('is-copied'); }, 2000);
}
function iconButton(cls, icon, label, onClick) {
  const b = el('button', cls);
  b.type = 'button';
  b.dataset.tip = label;
  b.setAttribute('aria-label', label);
  b.innerHTML = ICONS[icon];
  b.addEventListener('click', onClick);
  return b;
}
const PREVIEW_ARROW_HTML = '<svg viewBox="0 0 19 14" aria-hidden="true"><path class="fill" d="M8.65 0.71C8.85 0.43 9.27 0.43 9.47 0.71L17.52 11.99C17.76 12.32 17.52 12.78 17.12 12.78H1C0.6 12.78 0.36 12.32 0.59 11.99L8.65 0.71Z"/><path class="edge" d="M0.4 13.2L8.65 0.71C8.85 0.43 9.27 0.43 9.47 0.71L17.7 13.2"/></svg>';
let previewFit = null;
function fillPreview(bookId, page) {
  previewTarget = { bookId, page };
  previewFit = null;
  const book = (viewTurn ?? current).books.get(bookId);
  const q = findQuote(bookId, page);

  const head = el('div', 'cite-preview__head');
  const who = book && !book.missing ? (book.authors ?? '') : '';
  const titles = el('span', 'cite-preview__titles');
  titles.append(el('span', 'cite-preview__title', bookTitle(book)));
  if (who) titles.append(el('span', 'cite-preview__author', who));
  head.append(titles);
  head.append(bookToggle(bookId)); // the same text / clip toggle as in the books list
  head.append(el('span', 'cite-preview__sep')); // a thin divider between the toggle and the X
  const closeX = iconButton('icon-btn preview-close', 'close', 'סגירה', e => { e.stopPropagation(); closePreview(); });
  head.append(closeX);

  const details = el('div', 'cite-preview__details');
  if (viewOf(bookId) === 'clip') {
    details.append(clipView(q, book, 'cite-preview__clip'));
  } else {
    // same typography as a quote in the list: the ציון chip first, the passage in the answer face, found words bold brown
    const p = el('p', 'cite-preview__text');
    if (q && quoteLabel(q)) p.append(el('span', 'quote__page ui-caption-strong', quoteLabel(q)));
    const content = el('span', 'quote__content');
    p.append(content);
    details.append(p);
    const parts = quoteParts(q?.text ?? '');
    fitQuote(p, content, parts); // not on screen yet: cut at a fixed length; cut to the lines when it is shown (previewFit)
    previewFit = () => fitQuote(p, content, parts);
    p.title = 'לחיצה כפולה לפתיחת הספר';
    p.addEventListener('dblclick', () => { getSelection().removeAllRanges(); openBook(bookId, q?.page); });
  }
  const bar = el('div', 'cite-preview__hoverbar');
  bar.append(
    iconButton('hover-btn', 'open', 'פתיחה בחלון חדש', () => openBook(bookId, q?.page)),
  );
  details.append(bar);

  const card = el('div', 'cite-preview__card');
  card.append(head, details);
  const arrow = el('span', 'cite-preview__arrow');
  // fill = whole triangle; stroke = only the two slanted sides (no line along the base)
  arrow.innerHTML = PREVIEW_ARROW_HTML;
  preview.replaceChildren(arrow, card);
  if (!preview.hidden) previewFit?.();
}
let previewScrolling = false; // the answer is being scrolled by the card itself: that must not close the card
function showPreview(bookId, page, anchor) {
  clearTimeout(previewTimer);
  fillPreview(bookId, page);
  preview.hidden = false;
  previewFit?.();
  // Position inside the panel, in design px (the stage is zoomed). The card sits under the
  // cite with its arrow pointing at it; if there's no room below it flips above.
  const panel = $('.chat-panel');
  const zoom = parseFloat($('.stage').style.zoom) || 1;
  // The arrow of the card belongs to the text it quotes: if the badge is hidden behind the question box (or the header), the answer
  // scrolls a little first, so the badge is in view and the card opens next to it.
  const bodyEl = $('.panel-body'), bodyBox = bodyEl.getBoundingClientRect();
  let anchorBox = anchor.getBoundingClientRect();
  if (anchorBox.bottom > bodyBox.bottom - 6 || anchorBox.top < bodyBox.top + 6) {
    previewScrolling = true;
    bodyEl.scrollTop += anchorBox.top - (bodyBox.top + bodyBox.height * 0.4);
    setTimeout(() => { previewScrolling = false; }, 80);
  }
  // placed now and once more on the next frame: the card's final height (fonts, scrollbar) is known only after the first layout
  const place = () => {
    const p = panel.getBoundingClientRect(), a = anchor.getBoundingClientRect();
    const ax = (a.left - p.left) / zoom, ay = (a.top - p.top) / zoom, ah = a.height / zoom, aw = a.width / zoom;
    // The card opens below the cite, and is as tall as the room there (the text inside it scrolls). Only when there is clearly
    // more room above (the cite is near the bottom of the panel) does it open above.
    // also limited by the window itself: the card must not run below the visible part of the page
    // the room is the visible part of the answer (the scroll area), not the whole panel: the card never slides under the question box
    // at the bottom or over the header. It opens below the cite when there is room, otherwise above.
    const body = $('.panel-body').getBoundingClientRect();
    const roomBottom = Math.min(body.bottom, window.innerHeight), roomTop = Math.max(body.top, 0);
    const spaceBelow = (roomBottom - a.bottom) / zoom - 10, spaceAbove = (a.top - roomTop) / zoom - 10;
    const flip = spaceBelow < 220 && spaceAbove > spaceBelow;
    // if the badge still is under the question box (the answer cannot scroll any further), the card sits above the visible area's bottom edge
    const ayView = Math.min(ay, (roomBottom - p.top) / zoom - ah - 4);
    preview.style.setProperty('--preview-max', `${Math.max(160, Math.min(flip ? spaceAbove : spaceBelow, 520))}px`);
    const w = preview.offsetWidth, h = preview.offsetHeight;
    const center = ax + aw / 2;
    const left = Math.min(Math.max(8, center - w / 2), panel.offsetWidth - w - 8);
    const below = ayView + ah + 2;
    preview.classList.toggle('is-above', flip);
    preview.style.left = `${left}px`;
    preview.style.top = `${flip ? ayView - h - 2 : below}px`;
    preview.style.setProperty('--arrow-x', `${Math.min(Math.max(16, center - left), w - 16)}px`);
  };
  place();
  requestAnimationFrame(place);
}
let previewPinned = null; // the cite badge whose card is pinned open
function closePreview() {
  previewPinned = null;
  clearTimeout(previewTimer);
  preview.hidden = true;
  clearCited();
}
function hidePreviewSoon() {
  if (previewPinned) return; // pinned: only X, Esc or a click outside closes it
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => { preview.hidden = true; clearCited(); }, 150);
}
preview.addEventListener('mouseenter', () => clearTimeout(previewTimer));
preview.addEventListener('mouseleave', hidePreviewSoon);
$('.panel-body').addEventListener('scroll', () => {
  if (previewScrolling) return;
  if (previewPinned && previewTarget) { showPreview(previewTarget.bookId, previewTarget.page, previewPinned); return; } // follow the cite while scrolling
  preview.hidden = true; clearCited();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && previewPinned) closePreview(); });
document.addEventListener('mousedown', e => { if (previewPinned && !e.target.closest('.cite-preview') && !e.target.closest('.cite__badge')) closePreview(); });

// The answer passage that was taken from this book: the block holding the cite,
// or (for a cite on its own line between blocks) the block just before it.
function citedPassage(node) {
  return node.closest('.answer > p, .answer > blockquote, .answer > ul > li, .answer > ol > li') ?? node.closest('.answer > *')?.previousElementSibling;
}
function clearCited() {
  document.querySelectorAll('.cited-span.is-cited').forEach(n => n.classList.remove('is-cited'));
}
function setCited(node) {
  clearCited();
  citedPassage(node)?.querySelectorAll('.cited-span').forEach(n => n.classList.add('is-cited'));
}

function withPreview(node, bookId, page, turn = null) {
  const show = () => { if (previewPinned && previewPinned !== node) previewPinned = null; viewTurn = turn; setCited(node); showPreview(bookId, page, node); };
  node.addEventListener('mouseenter', show);
  node.addEventListener('mouseleave', hidePreviewSoon);
  node.addEventListener('click', () => { show(); previewPinned = node; }); // click = pin the card open
  node.addEventListener('focus', show);
  node.addEventListener('blur', hidePreviewSoon);
  return node;
}

const CITE_ARROW = '<svg class="cite-arrow" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M13 13L5 5M5 5V11M5 5H11"/></svg>'; // a small arrow up and to the left (the usual "open" arrow, mirrored for right-to-left), at the left end of the badge
// Inline source: the book's name in a badge. Hovering it opens the full card (the passage); a click pins the card.
// The open arrow appears inside the badge only on hover or focus, over a soft fade that hides the end of the name a little.
function cite({ bookId, page }) {
  const wrap = el('span', 'cite');
  wrap.dataset.book = bookId;
  if (page) wrap.dataset.page = page;
  wrap.contentEditable = 'false'; // a citation is one unit — it can't be typed into while editing
  const badge = el('span', 'cite__badge');
  badge.tabIndex = 0;
  badge.append(el('span', 'cite__label', current.books.get(bookId)?.name ?? `ספר #${bookId}`));
  const open = el('button', 'cite__open');
  open.type = 'button';
  open.setAttribute('aria-label', 'פתיחת הספר');
  // no data-tip here: the tooltip would show a label ("פתיחת הספר") instead of just the arrow
  open.innerHTML = CITE_ARROW; // a plain diagonal arrow (up and to the left: the start of the line in RTL), like the sources in Claude's own chat
  badge.append(open);
  wrap.append(badge);
  return bindCite(wrap);
}
// (Re)attach a citation's behaviour — also used on cloned cites after editing
function bindCite(wrap, turn = null) { // turn: the data of an earlier answer of the thread (its copy is static, so its sources are bound again here)
  const bookId = Number(wrap.dataset.book), page = wrap.dataset.page ? Number(wrap.dataset.page) : undefined;
  const badge = wrap.querySelector('.cite__badge');
  withPreview(badge, bookId, page, turn);
  wrap.querySelector('.cite__open').addEventListener('click', e => { e.stopPropagation(); viewTurn = turn; openBook(bookId, page); viewTurn = null; });
  return wrap;
}

// A source badge never wraps onto a line of its own: the last word of the text and the badge(s) after it are kept together
// (nowrap), so when the line breaks, that word goes down with the badge.
function glueCites(block) {
  const kids = [...block.childNodes];
  let k = kids.length;
  while (k > 0 && (kids[k - 1].classList?.contains('cite') || (kids[k - 1].nodeType === 3 && !kids[k - 1].textContent.trim()))) k--;
  const cites = kids.slice(k).filter(n => n.classList?.contains('cite'));
  if (!cites.length || !k) return;
  const walker = document.createTreeWalker(kids[k - 1], NodeFilter.SHOW_TEXT);
  let t = kids[k - 1].nodeType === 3 && kids[k - 1].textContent.trim() ? kids[k - 1] : null;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.textContent.trim()) t = n;
  if (!t) return;
  const m = /(\S+)(\s*)$/.exec(t.textContent);
  if (!m) return;
  const tail = document.createElement('span');
  tail.className = 'cite-tail';
  const word = t.parentElement === block ? document.createTextNode(m[1]) : t.parentElement.cloneNode(false);
  if (word.nodeType === 1) word.textContent = m[1];
  t.textContent = t.textContent.slice(0, m.index) + (m[2] ? '' : '');
  tail.append(word);
  const host = t.parentElement === block ? t : t.parentElement;
  host.after(tail);
  tail.append(...cites);
}
function renderBody(answer) {
  const article = $('.answer');
  const blocks = [];
  let list = null;      // the open list (consecutive list items share one <ul> / <ol>)
  const lastLi = [];    // the last list item at each depth (0, 1, 2): a deeper item is listed inside the one above it
  let lastText = null;  // the last paragraph / quote / list item: a source after it goes at its end
  // "א. ..." / "2. ..." is a list item, never a heading: also for answers that were saved with it as a heading
  const ENUM = /^[\u200e\u200f\s*_]*([א-ת]|\d{1,3})[.)]\*{0,2}\s+(.+)$/;
  const QUOTE_MARKS = /^["״“]/;
  for (const block of answer.body) {
    if (typeof block.text === 'string') block.text = block.text.replace(/\s*[—–―]\s*/g, ' - ').replace(/[«»]/g, '"').trim(); // short hyphen only, and the quotation mark " (never « »), also in answers saved earlier
    if (/^(title|heading|heading3)$/.test(block.type)) { const e = String(block.text).match(ENUM); if (e) { block.type = 'li'; block.ordered = true; block.marker = e[1]; block.strong = true; block.text = e[2].replace(/\*+$/, '').trim(); } }
    if (block.type !== 'li' && block.type !== 'source') { list = null; lastLi.length = 0; }
    if (block.type === 'p' && /^(-{3,}|\*{3,}|_{3,})$/.test(block.text ?? '')) block.type = 'hr'; // answers saved before dividers were supported
    if (block.type === 'hr') { blocks.push(el('hr', 'answer-divider')); lastText = null; continue; }
    switch (block.type) {
      case 'title': blocks.push(el('h2', 'answer-title', block.text)); lastText = null; break;
      case 'heading': blocks.push(el('h3', 'answer-heading', block.text)); lastText = null; break;
      case 'heading3': blocks.push(el('h4', 'answer-heading3', block.text)); lastText = null; break;
      case 'lead': blocks.push(el('h3', 'answer-lead', block.text)); lastText = null; break;
      case 'table': {
        // a markdown table: a header row and body rows, each cell a short text with its own sources; it scrolls sideways inside the panel when wide
        const clean = t => String(t ?? '').replace(/\s*[—–―]\s*/g, ' - ').replace(/[«»]/g, '"').trim();
        const fill = (tag, c) => {
          const cellNode = citedText(el(tag), clean(c.text) || ' ');
          (c.ids ?? []).forEach(bookId => cellNode.append(cite({ bookId, page: findQuote(bookId)?.page })));
          return cellNode;
        };
        const table = el('table');
        const head = el('tr'); head.append(...block.head.map(c => fill('th', c)));
        const thead = el('thead'); thead.append(head);
        const tbody = el('tbody');
        for (const row of block.rows) { const tr = el('tr'); tr.append(...row.map((c, i) => { const td = fill('td', c); td.dataset.label = clean(block.head[i]?.text); return td; })); tbody.append(tr); }
        table.append(thead, tbody);
        const n = block.head.length;
        const wrap = el('div', 'answer-table' + (n === 2 ? ' answer-table--cols2' : '') + (n >= 3 ? ' answer-table--cards' : '') + (n >= 4 ? ' answer-table--cols4' : '') + (n >= 5 ? ' answer-table--cols5' : '') + (n >= 6 ? ' answer-table--cols6' : '')); // 3+ columns: cards on a narrow panel, the more columns the wider the panel that still shows cards (CSS)
        wrap.append(table);
        blocks.push(wrap);
        lastText = null;
        break;
      }
      case 'source': {
        // a source given after a block is shown inline, at the end of that block
        const ref = { bookId: block.bookId, page: findQuote(block.bookId)?.page };
        if (lastText) lastText.append(cite(ref));
        else { const row = el('div', 'source-row'); row.append(cite(ref)); blocks.push(row); }
        break;
      }
      case 'li': {
        const ordered = !!block.ordered;
        const depth = block.strong ? 0 : (block.level || 0);
        const parentLi = depth ? lastLi[depth - 1] : null;
        const nested = !!parentLi; // a sub-item of the closest item above it that is one level up
        if (!nested && (!list || list.tagName !== (ordered ? 'OL' : 'UL'))) { list = el(ordered ? 'ol' : 'ul', 'answer-list'); blocks.push(list); }
        const li = citedText(el('li', 'answer-li' + (block.strong ? ' answer-li--strong answer-li--' + (block.kind || 'heading') : '')), block.text);
        if (block.marker) li.dataset.marker = block.marker; // the marker is the real number / letter of the text, so a list cut by other text keeps its numbering
        if (block.cite) li.append(cite(block.cite));
        if (block.strong) list.classList.add('answer-list--sections'); // a list of section headings (א. ב. ...), not a plain list
        if (nested) {
          let sub = [...parentLi.children].find(n => n.matches?.('.answer-list'));
          if (!sub || sub.tagName !== (ordered ? 'OL' : 'UL')) { sub = el(ordered ? 'ol' : 'ul', 'answer-list answer-list--sub'); parentLi.append(sub); }
          sub.append(li);
        } else { list.append(li); }
        lastLi[depth] = li; lastLi.length = depth + 1;
        lastText = li;
        break;
      }
      default: {
        // a quote always stays between quotation marks
        const node = block.type === 'quote'
          ? citedText(el('blockquote', 'answer-quote'), QUOTE_MARKS.test(block.text) ? block.text : '"' + block.text + '"')
          : citedText(el('p', 'answer-body'), block.text);
        if (block.cite) node.append(cite(block.cite));
        blocks.push(node);
        lastText = node;
      }
    }
  }
  blocks.forEach(b => { if (b.matches?.('p, blockquote')) glueCites(b); else if (b.matches?.('ul, ol')) b.querySelectorAll('li').forEach(glueCites); else if (b.matches?.('.answer-table')) b.querySelectorAll('th, td').forEach(glueCites); });
  article.replaceChildren(...blocks);
}

// nothing in the books: one plain message instead of an answer; no book list, no copy / edit / export
function renderNotFound(answer) {
  $('.panel-body').classList.add('is-not-found');
  $('.chat-header__title-text').textContent = answer.question;
  $('.question__bubble').textContent = answer.question;
  $('.answer').replaceChildren(
    el('h3', 'answer-heading', 'לא נמצאו תשובות בספרים'),
    el('p', 'answer-body', 'נסו לנסח את השאלה אחרת, או להרחיב את החיפוש לכל הספרים.'),
  );
  // the model did write something, but cited no book: it is shown below, quietly, marked as without sources
  const lines = (answer.fromModel ? answer.body ?? [] : []).filter(b => b.text && b.type !== 'source' && b.type !== 'hr')
    .map(b => (b.type === 'li' && b.marker ? b.marker + (b.ordered ? '. ' : ' ') : '') + b.text);
  if (lines.length) {
    const box = el('section', 'answer-unsourced');
    box.append(el('h4', 'answer-unsourced__label', 'ללא מקורות מהספרים'), ...lines.map(t => richText(el('p', 'answer-unsourced__text'), t)));
    $('.answer').append(box);
  }
  current = { answer, books: new Map() };
}

// "Did you mean…?": the engine stopped before searching because a name in the question looks wrong. Two answers: the suggested name,
// or the question exactly as written. Nothing was searched yet, so nothing is kept in the history for this stop.
function renderClarify(c, question) {
  panelBody.classList.add('is-not-found', 'is-clarify');
  titleText.textContent = question;
  setSub('');
  $('.question__bubble').textContent = question;
  const card = el('section', 'clarify');
  card.append(el('p', 'clarify__text', c.text));
  const ask = el('p', 'clarify__ask');
  ask.append('התכוונת ל', el('strong', '', c.guess), '?');
  const row = el('div', 'clarify__actions');
  const yes = el('button', 'clarify__yes', 'כן, ל' + c.guess);
  const no = el('button', 'clarify__no', 'לא, לחפש כמו שכתבתי');
  for (const b of [yes, no]) b.type = 'button';
  yes.addEventListener('click', () => sendQuestion(c.question, { noArchive: true }));
  no.addEventListener('click', () => sendQuestion(question, { noArchive: true, asIs: true }));
  row.append(yes, no);
  card.append(ask, row);
  $('.answer').replaceChildren(card);
  current = { answer: { notFound: true, question, clarify: c }, books: new Map() };
  questionInput.placeholder = 'או כתבו את השאלה מחדש…';
  scrollToLive();
}

// A long list of books sits in a pane of its own inside the answer (up to BOOKS_SHARE of the panel's height) and scrolls there, gently;
// a short list is shown in full. Measured once the list is on screen, and again when the panel is resized.
const BOOKS_SHARE = 0.45;
let bookListWatch = null;
function syncBookList() {
  const list = $('.book-list');
  bookListWatch?.disconnect();
  list.classList.remove('is-scroll');
  list.style.removeProperty('max-height');
  const apply = () => {
    if (!list.offsetParent || list.classList.contains('book-list--tags')) return;
    list.classList.remove('is-scroll');
    list.style.removeProperty('max-height');
    const max = Math.round(panelBody.clientHeight * BOOKS_SHARE);
    if (list.scrollHeight <= max + 24) return; // fits (with a little slack): no pane
    list.style.maxHeight = max + 'px';
    list.classList.add('is-scroll');
  };
  bookListWatch = new ResizeObserver(apply);
  bookListWatch.observe(panelBody);
  bookListWatch.observe(list);
  setTimeout(apply, 0);
}

// The heading hierarchy, applied again when an answer is shown (also an answer that was saved with an older hierarchy):
// the first heading is the subject (H1, and the chat's title); lettered sections (א. ב.) are H2 list items; headings under the sections
// are H3; without sections every other heading is H2 (or H3 when it was H3).
const HEAD_ENUM = /^[\u200e\u200f\s*_]*([א-ת]|\d{1,3})[.)]\*{0,2}\s+(.+)$/;
function normalizeAnswer(ans) {
  for (const b of ans?.body ?? []) if (typeof b.text === 'string') b.text = cleanModelText(b.text); // answers saved before: the stray characters and the arrows are fixed too
  if (!ans?.body || ans.notFound) return;
  const isHead = b => b.type === 'title' || b.type === 'heading' || b.type === 'heading3';
  for (const b of ans.body) {
    if (!isHead(b)) continue;
    const e = String(b.text).match(HEAD_ENUM);
    if (e) { b.type = 'li'; b.ordered = true; b.marker = e[1]; b.strong = true; b.text = e[2].replace(/\*+$/, '').trim(); }
  }
  for (const b of ans.body) if (b.type === 'li' && b.strong) b.kind = 'heading';
  const firstEnum = ans.body.findIndex(b => b.type === 'li' && b.strong);
  const heads = ans.body.filter(isHead);
  heads.forEach((b, i) => {
    const idx = ans.body.indexOf(b);
    if (i === 0) b.type = 'title';
    else if (firstEnum >= 0) b.type = idx < firstEnum ? 'heading' : 'heading3';
    else b.type = b.type === 'heading3' ? 'heading3' : 'heading';
  });
  ans.topic = ans.question || (heads.length ? heads[0].text : ans.topic); // the chat is named by the QUESTION, exactly as it was asked (not by the answer's first heading)
}
async function render(answer) {
  normalizeAnswer(answer);
  $('.panel-body').classList.remove('is-not-found', 'is-clarify');
  if (answer.notFound) return renderNotFound(answer);
  $('.chat-header__title-text').textContent = answer.question || answer.topic;
  $('.question__bubble').textContent = answer.question;
  renderSummary(answer);
  renderMeta(answer.meta);
  renderProcess(answer);
  let books = new Map();
  try {
    books = await fetchBooks(answer.sources.map(s => s.bookId));
  } catch (err) {
    $('.answer-sources').append(el('p', 'load-error ui-caption', 'לא הצלחנו לטעון את פרטי הספרים מהקטלוג.'));
    console.error(err);
  }
  current = { answer, books };
  // only the books the answer cites are listed (the ones the search merely found are not shown at all)
  const list = $('.book-list');
  list.classList.remove('book-list--tags');
  $('.answer-sources').querySelectorAll('.book-list--extra').forEach(n => n.remove());
  list.replaceChildren(...answer.sources.filter(isCited).map(s => renderBookItem(s, books.get(s.bookId))));
  syncBookList();
  renderBody(answer);
}

// Question box: grows with the text, Enter sends, Shift+Enter adds a line.
// No chat backend yet, so sending only clears the box.
const questionForm = $('.question-box');
const questionInput = $('.question-box__input');
const sendButton = $('.question-box__send');
function syncQuestionBox() {
  questionInput.style.height = 'auto';
  questionInput.style.height = `${questionInput.scrollHeight}px`;
  sendButton.disabled = sendButton.classList.contains('is-stop') ? false : (!questionInput.value.trim() || sendBlocked); // while it thinks the button is the stop button: always on
}
questionInput.addEventListener('input', syncQuestionBox);
questionInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    questionForm.requestSubmit();
  }
});
questionForm.addEventListener('submit', e => {
  e.preventDefault();
  const question = questionInput.value.trim();
  if (!question || sendBlocked) return;
  const level = currentLevel();
  // an expensive question asks first (the notice above the box); sending happens from its "send" button
  if (level.diamonds > confirmAbove() && !pendingAsk) { pendingAsk = question; updateNotice(); return; }
  sendQuestion(question);
});
// where to search (Figma 105:2934): all books / the current list / the marked ones / this book only
const SCOPES = [['all', 'בכל הספרים'], ['list', 'ברשימה נוכחית'], ['marked', 'במסומנים'], ['book', 'בספר זה']];
// The tabs say WHICH list / book / how many are marked. The program tells the chat (document.dispatchEvent(new CustomEvent('otzar:scope-context', { detail: { listName, markedCount, bookName } })))
// whenever the person changes list, marks books or opens another book. The values below are INVENTED for the demo (to be supplied by the program).
let scopeInfo = { listName: 'פוסקים ראשונים', markedCount: 5, bookName: 'אבודרהם' };
const scopeLabel = id => {
  const { listName, markedCount, bookName } = scopeInfo;
  if (id === 'list') return listName ? (isEn ? `In list: ${listName}` : `ברשימה: ${listName}`) : 'ברשימה נוכחית';
  if (id === 'marked') return markedCount > 0 ? (isEn ? `In ${markedCount} marked` : `ב-${markedCount} מסומנים`) : 'במסומנים';
  if (id === 'book') return bookName ? (isEn ? `In book: ${bookName}` : `בספר: ${bookName}`) : 'בספר זה';
  return SCOPES.find(([k]) => k === id)[1];
};
document.addEventListener('otzar:scope-context', e => { scopeInfo = { ...scopeInfo, ...(e.detail ?? {}) }; renderScopeTabs(); });
let scope = 'list';
try { const saved = localStorage.getItem('otzar-chat-scope'); if (SCOPES.some(([id]) => id === saved)) scope = saved; } catch {}
const scopeTabs = $('.scope-tabs');
function renderScopeTabs() {
  scopeTabs.replaceChildren(...SCOPES.map(([id, label]) => {
    const text = scopeLabel(id);
    const b = el('button', 'scope-tab' + (id === scope ? ' is-active' : ''), text);
    b.title = text; // a long name is cut in the tab; the full name shows on hover
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(id === scope));
    b.addEventListener('click', () => { scope = id; try { localStorage.setItem('otzar-chat-scope', id); } catch {} renderScopeTabs(); });
    return b;
  }));
}
renderScopeTabs();
let askId = 0; // the question in flight; stopping or starting a new chat moves it on, so a late answer is dropped
function sendQuestion(question, opts = {}) { // opts.asIs: search what was written, no "did you mean"; opts.noArchive: the live turn is a question card, not an answer to keep
  leftChat = null;
  const level = currentLevel();
  const myAsk = ++askId;
  replaceTurn = replaceNext; replaceNext = false;
  if (!replaceTurn && !opts.noArchive) archiveTurn(); // a follow-up: the finished question and answer stay above (a refresh replaces them)
  startThinking(question); // the question leaves the empty screen and the answer is prepared (demo: the sample answer stands in for the reply)
  // hand-off to the chat server: question + how deep to go (model, books to read, price in diamonds) + the advanced settings
  document.dispatchEvent(new CustomEvent('otzar:ask', { detail: { question, level: level.id, model: level.model, books: level.books, diamonds: level.diamonds, scope, scopeInfo, settings: getSettings() } }));
  { // live: the chat API; demo: the same events from canned answers (chat-api.js)
    const request = { question, level: level.id, books: level.books, diamonds: level.diamonds, fresh: replaceTurn, as_is: !!opts.asIs }; // fresh: a refresh asks the server to search again
    askChat(request, ev => {
      if (myAsk !== askId) return;
      procEvent(ev);
      if (ev.type === 'status' || ev.type === 'search') realStatus = true;
      if (ev.type === 'status') { setStatusText(ev.text); thinkFromStatus(ev.text); }
      else if (ev.type === 'search') { showSearchTerm(ev.label); }
    }).then(async answer => { if (myAsk === askId && answer?.clarify) { balance += level.diamonds; stopThinking(); renderClarify(answer.clarify, question); return; } if (myAsk === askId) { if (answer && !answer.notFound) answer.process = snapProc(); await render(answer); finishThinking(); focusQuestion(); if (chatPanel.classList.contains('is-closed')) (mini.hidden ? fab : mini).classList.add('has-news'); } })
      .catch(err => { if (myAsk !== askId) return; stopThinking(); showEmpty(); questionInput.value = question; syncQuestionBox(); showToast(`התשובה נכשלה: ${err.message}`); });
  }
  showToast(`השאלה נשלחה עם עד ${level.books} מקורות`); // no price per question
  const before = balance;
  balance = Math.max(0, balance - level.diamonds); // the server returns the real balance
  renderCreditsLeft(before); // the number outside goes down, with a small animation
  pendingAsk = null;
  questionInput.value = '';
  renderLevelMenu();
  updateNotice();
}

// ---- Depth level (model + how many books) — shown to the user as a name and a price in diamonds ----
const CHEVRON_SMALL = ico('chevron-down', 24, 'level-btn__chevron');
const CHECK_ICON = ico('check', 24);
function savedLevel() { try { return localStorage.getItem('otzar-chat-level'); } catch { return null; } }
let levelId = LEVELS.some(l => l.id === savedLevel()) ? savedLevel() : DEFAULT_LEVEL;
const currentLevel = () => LEVELS.find(l => l.id === levelId);
const levelBtn = $('.level-btn');
const levelMenu = $('.level-menu');

function renderLevelBtn() {
  const l = currentLevel();
  // design (user, Figma 70:2070): [⌄ name] [price ◇] on a light-gray chip, laid out left→right
  // only the price in diamonds (the number of sources is in the menu and in the settings)
  // no price per question (the store's rule: a number by every question makes people hesitate to ask) — as in the zuzim version
  levelBtn.innerHTML = `<span class="level-btn__name">${l.name}</span>`; // the name only, no chevron
  levelBtn.setAttribute('aria-label', isEn ? `Search depth: up to ${l.books} sources` : `עומק החיפוש: עד ${l.books} מקורות`);
}
// the cost shown as a RANGE around the estimate (±25%, to the nearest 5): the real cost depends on the question
const costRange = d => { const r5 = x => Math.max(5, Math.round(x / 5) * 5); return `${r5(d * 0.75)}–${r5(d * 1.25)}`; };
function renderLevelMenu() {
  levelMenu.replaceChildren(...LEVELS.map(l => {
    const b = el('button', 'level-option' + (l.id === levelId ? ' is-selected' : '') + (l.diamonds > balance ? ' is-unaffordable' : ''));
    b.type = 'button';
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(l.id === levelId));
    b.innerHTML = `<span class="level-option__text"><span class="level-option__name">${l.id === levelId ? CHECK_ICON : ''}${l.name}</span><span class="level-option__desc">${l.desc}</span><span class="level-option__time">${l.time ?? ''}</span></span><span class="level-option__cost credit-amount" title="${isEn ? `Estimate: about ${costRange(l.diamonds)} credits per question` : `הערכה: כ-${costRange(l.diamonds)} קרדיטים לשאלה`}">${ico('coins', 24)}<bdi dir="ltr">${costRange(l.diamonds)}</bdi></span>`; // an estimate: more sources cost more (the real cost comes from the server)
    b.addEventListener('click', () => { chooseLevel(l.id); closeLevelMenu(true); });
    return b;
  }), (() => { // after a divider: what the credit figures are
    const note = el('p', 'level-menu__note', 'כמות הקרדיטים להמחשה בלבד ומבוססת על ממוצע. מכיוון שהעלות תלויה בתוכן השאלה, יתכנו חריגות.');
    return note;
  })()); // the credits status is in the header now (the coins icon); levelFooter() is kept for reference
}
// bottom of the dropdown: the meter (Figma 1778:12782) — "ניצלת X% מהקרדיטים" · "לחנות ←", and a bar of what is left, coloured by it
// ---- the credits in the header (option ד): the coins icon only, with a status dot when credits run low; a click opens the status below it ----
const creditsLeft = $('.credits-left');
let creditsPop = null;
function renderCreditsLeft(from) {
  if (!creditsLeft) return;
  creditsLeft.hidden = plan === 'guest' || plan === 'ended';
  const div = creditsLeft.nextElementSibling; if (div?.classList.contains('credits-left__divider')) div.hidden = creditsLeft.hidden;
  const used = usedPct();
  creditsLeft.classList.toggle('is-warn', balance > 0 && used >= 80 && used < 95); // the dot: orange
  creditsLeft.classList.toggle('is-red', usedUp() || used >= 95);              // the dot: red
  creditsLeft.querySelector('.credits-left__n').textContent = Math.max(0, balance).toLocaleString('en-US'); // always: how many credits are left
  creditsLeft.setAttribute('aria-label', isEn ? `Credits: ${balance.toLocaleString('en-US')} of ${quota.toLocaleString('en-US')} left` : `יתרת קרדיטים: נותרו ${balance.toLocaleString('en-US')} מתוך ${quota.toLocaleString('en-US')} קרדיטים`);
  if (creditsPop) fillCreditsPop(); // an open status follows the balance
  if (from == null || from === balance || calm()) return;
  // after a question: the icon gives a small nod, and "−N" drops under it and fades
  const fly = el('span', 'credits-left__fly', `−${(from - balance).toLocaleString('en-US')}`);
  creditsLeft.append(fly);
  creditsLeft.classList.remove('is-ticking'); void creditsLeft.offsetWidth; creditsLeft.classList.add('is-ticking');
  setTimeout(() => { fly.remove(); creditsLeft.classList.remove('is-ticking'); }, 1100);
}
let planNameFromServer = ''; // the subscription's name, as the server sends it (otzar:credits-state)
const PLAN_NAME = () => (plan === 'free' ? (isEn ? 'Free plan' : 'מצב חינמי') : (planNameFromServer || (isEn ? 'Copper subscription' : 'מנוי נחושת')));
let topupLeft = 0; // the top-up credits left (the server sends it); shown only when there are some
// The program tells the chat where the person stands (sign-in, subscription, credits): one event, at load and whenever it changes (after a question, a purchase, the end of the month).
//   document.dispatchEvent(new CustomEvent('otzar:credits-state', { detail: {
//     plan: 'active' | 'free' | 'ended' | 'guest',  planName: 'מנוי נחושת',  balance: 1587,  quota: 2000,   // credits left, and the month's credits
//     endDate: '2026-12-31',  (or daysLeft: 29)   lostTopup: 0,  topupLeft: 0 } }));
document.addEventListener('otzar:credits-state', e => {
  const d = e.detail ?? {};
  if (['active', 'free', 'ended', 'guest'].includes(d.plan)) plan = d.plan;
  if (d.planName != null) planNameFromServer = String(d.planName);
  if (d.balance != null) balance = Math.max(0, Number(d.balance) || 0);
  if (d.quota != null && Number(d.quota) > 0) quota = Number(d.quota);
  if (d.lostTopup != null) lostTopup = Number(d.lostTopup) || 0;
  if (d.topupLeft != null) topupLeft = Number(d.topupLeft) || 0;
  if (d.endDate) { const t = new Date(d.endDate); if (!isNaN(t)) { until = t; daysLeft = Math.max(0, Math.ceil((t - Date.now()) / 86400000)); } }
  else if (d.daysLeft != null) { daysLeft = Math.max(0, Number(d.daysLeft) || 0); until = mkUntil(daysLeft); }
  expiryDismissed = -1; lowDismissed = 0; blockedDismissed = ''; freeDismissed = false;
  renderLevelMenu(); updateNotice();
  if (plan === 'guest' && !chatPanel.classList.contains('is-closed')) { showEntry(true); closeChat(true); } // a guest has no chat open
});
function fillCreditsPop() {
  const left = Math.max(0, balance), usedN = Math.max(0, quota - left), pct = Math.max(0, Math.min(100, Math.round(100 * usedN / quota))); // the meter shows what was USED
  const tone = left <= 0 || pct >= 95 ? 'is-red' : pct >= 80 ? 'is-warn' : '';
  creditsPop.innerHTML = `
    <div class="credits-pop__head"><span class="credits-pop__name">${PLAN_NAME()}</span>${plan === 'active' ? `<span class="credits-pop__until">בתוקף עד ${fmtDate(until)}</span>` : ''}</div>
    <div class="credits-pop__left">${isEn ? `<span class="credit-amount">${ico('coins', 24)}<span><strong>${usedN.toLocaleString('en-US')}</strong> of ${quota.toLocaleString('en-US')} ${plan === 'free' ? 'free ' : ''}credits used</span></span>` : `<span class="credit-amount">${ico('coins', 24)}<span>נוצלו <strong>${usedN.toLocaleString('en-US')}</strong> מתוך ${quota.toLocaleString('en-US')} קרדיטים${plan === 'free' ? ' חינמיים' : ''}</span></span>`}</div>
    <div class="level-meter__bar ${tone}" role="meter" aria-valuemin="0" aria-valuemax="${quota}" aria-valuenow="${usedN}" aria-label="${isEn ? `${usedN} of ${quota} credits used` : `נוצלו ${usedN} מתוך ${quota} קרדיטים`}"><span class="level-meter__fill" style="width:${pct}%"></span></div>
    ${topupLeft > 0 ? `<div class="credits-pop__topup">השלמה: ${topupLeft.toLocaleString('en-US')} קרדיטים</div>` : ''}
    <div class="credits-pop__foot"><button type="button" class="credits-pop__store"><span>${storeLabel()}</span><svg class="ico ico--24" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6 3 12l6 6"/><path d="M3 12H22"/></svg></button></div>`;
  creditsPop.querySelector('.credits-pop__store').addEventListener('click', () => { closeCreditsPop(); buyDiamonds(); });
}
function closeCreditsPop() { creditsPop?.remove(); creditsPop = null; creditsLeft?.setAttribute('aria-expanded', 'false'); }
function openCreditsPop() {
  creditsPop = el('div', 'credits-pop');
  creditsPop.setAttribute('role', 'dialog');
  creditsPop.setAttribute('aria-label', 'יתרת קרדיטים');
  fillCreditsPop();
  const panel = document.querySelector('.chat-panel');
  panel.append(creditsPop);
  // under the icon, its left edge with the icon's left edge (in the panel's own, zoomed, pixels)
  const z = parseFloat(getComputedStyle(document.querySelector('.stage')).zoom) || 1;
  const pr = panel.getBoundingClientRect(), r = creditsLeft.getBoundingClientRect();
  creditsPop.style.top = ((r.bottom - pr.top) / z + 6) + 'px';
  creditsPop.style.left = Math.max(8, (r.left - pr.left) / z - 8) + 'px';
  creditsLeft.setAttribute('aria-expanded', 'true');
}
// it lives in the header, first among the icons, with a divider after it
if (creditsLeft) {
  creditsLeft.innerHTML = ico('coins', 24) + '<span class="credits-left__n"></span><span class="credits-left__dot" aria-hidden="true"></span>';
  creditsLeft.classList.add('credit-amount'); // the one rule for the icon: first, 4px from the figure, the text's colour
  creditsLeft.dataset.tip = 'יתרת קרדיטים';
  creditsLeft.setAttribute('aria-haspopup', 'dialog');
  creditsLeft.setAttribute('aria-expanded', 'false');
  creditsLeft.classList.add('icon-btn');
  const actions = document.querySelector('.chat-panel > .chat-header .chat-header__actions');
  if (actions) { const div = el('span', 'chat-header__divider credits-left__divider'); actions.prepend(creditsLeft, div); }
}
creditsLeft?.addEventListener('click', e => { e.stopPropagation(); if (creditsPop) closeCreditsPop(); else openCreditsPop(); });
document.addEventListener('click', e => { if (creditsPop && !e.target.closest('.credits-pop, .credits-left')) closeCreditsPop(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && creditsPop) { closeCreditsPop(); creditsLeft.focus(); } });
function levelFooter() {
  const f = el('div', 'level-menu__footer level-meter');
  const used = plan === 'ended' ? 100 : Math.max(0, Math.min(100, usedPct()));
  const tone = balance <= 0 || used >= 95 ? 'is-red' : used >= 80 ? 'is-warn' : '';
  const row = el('div', 'level-meter__row');
  const text = el('span', 'level-meter__text', plan === 'ended' ? 'פג תוקף המנוי שלך'
    : plan === 'free' ? `נוצלו ${Math.max(0, quota - balance).toLocaleString('en-US')} מתוך ${quota.toLocaleString('en-US')} קרדיטים חינמיים`
    : `נוצלו ${used}% מהקרדיטים`); // the share USED, as the coloured bar shows
  const buy = el('button', 'level-menu__buy level-meter__store');
  buy.type = 'button';
  buy.innerHTML = `<span>${storeLabel()}</span><svg class="ico ico--24" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6 3 12l6 6"/><path d="M3 12H22"/></svg>`;
  buy.addEventListener('click', () => { closeLevelMenu(); buyDiamonds(); });
  row.append(text); // the text on its own line; the button goes under the bar, beside the date
  const bar = el('div', 'level-meter__bar ' + tone);
  bar.setAttribute('role', 'meter');
  bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', String(quota)); bar.setAttribute('aria-valuenow', String(Math.max(0, quota - balance)));
  bar.setAttribute('aria-label', `נוצלו ${Math.max(0, quota - balance)} מתוך ${quota} קרדיטים`);
  const fill = el('span', 'level-meter__fill');
  fill.style.width = used + '%'; // the coloured part is what was USED (empty at the start, full when everything is used); the grey part is what is left
  bar.append(fill);
  const foot = el('div', 'level-meter__row level-meter__foot');
  foot.append(plan === 'active' ? el('span', 'level-meter__until', `בתוקף עד ${fmtDate(until)}`) : el('span'), buy); // the validity (right) · the store (left)
  f.append(row, bar, foot);
  return f;
}
function chooseLevel(id) {
  levelId = id;
  try { localStorage.setItem('otzar-chat-level', id); } catch { /* private mode */ }
  document.dispatchEvent(new CustomEvent('otzar:level-set', { detail: id })); // the settings screen follows
  renderLevelBtn(); renderLevelMenu();
  pendingAsk = null;
  updateNotice();
}
// the settings screen changed the number of sources: the button next to send follows
document.addEventListener('otzar:level-set', e => {
  if (e.detail === levelId || !LEVELS.some(l => l.id === e.detail)) return;
  levelId = e.detail;
  renderLevelBtn(); renderLevelMenu();
  pendingAsk = null;
  updateNotice();
});
function openLevelMenu() {
  renderLevelMenu();
  levelMenu.hidden = false;
  levelBtn.setAttribute('aria-expanded', 'true');
  (levelMenu.querySelector('.is-selected') ?? levelMenu.firstElementChild)?.focus();
}
function closeLevelMenu(refocus = false) {
  levelMenu.hidden = true;
  levelBtn.setAttribute('aria-expanded', 'false');
  if (refocus) levelBtn.focus();
}
levelBtn.addEventListener('click', () => (levelMenu.hidden ? openLevelMenu() : closeLevelMenu()));
levelMenu.addEventListener('keydown', e => {
  const items = [...levelMenu.querySelectorAll('.level-option')];
  const i = items.indexOf(document.activeElement);
  if (e.key === 'Escape') { e.preventDefault(); closeLevelMenu(true); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
});
document.addEventListener('pointerdown', e => {
  if (!levelMenu.hidden && !e.target.closest('.level-menu, .level-btn')) closeLevelMenu();
});
renderLevelBtn();

// ---- Under the answer: how it was made, with the price in diamonds ----
function renderMeta(meta) {
  const p = $('.answer-meta');
  if (!meta) { p.hidden = true; return; }
  const l = LEVELS.find(x => x.id === meta.level);
  p.innerHTML = [
    `נקראו ${meta.booksRead} ספרים`,
    `${meta.seconds} שניות`,
  ].filter(Boolean).map(t => `<span>${t}</span>`).join('<span class="answer-meta__dot" aria-hidden="true">·</span>');
}

// Custom thin scrollbar (the native one doesn't scale with zoom): used by the chat body and the settings
function customScrollbar(scrollBody, thumb) {
  let hideTimer;
  function syncThumb() {
    const { scrollTop, scrollHeight, clientHeight } = scrollBody;
    const visible = scrollHeight > clientHeight + 1;
    thumb.style.display = visible ? '' : 'none';
    if (!visible) return;
    const h = Math.max(32, clientHeight * clientHeight / scrollHeight);
    thumb.style.height = `${h}px`;
    thumb.style.top = `${(clientHeight - h) * scrollTop / (scrollHeight - clientHeight)}px`;
  }
  scrollBody.addEventListener('scroll', () => {
    syncThumb();
    thumb.classList.add('is-active');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => thumb.classList.remove('is-active'), 800);
  });
  new ResizeObserver(syncThumb).observe(scrollBody);
  new MutationObserver(syncThumb).observe(scrollBody, { childList: true, subtree: true, attributes: true });
  thumb.addEventListener('pointerdown', e => {
    e.preventDefault();
    thumb.setPointerCapture(e.pointerId);
    thumb.classList.add('is-dragging');
    const zoom = parseFloat($('.stage').style.zoom) || 1;
    const startY = e.clientY, startTop = scrollBody.scrollTop;
    const ratio = scrollBody.scrollHeight / scrollBody.clientHeight;
    const move = ev => { scrollBody.scrollTop = startTop + (ev.clientY - startY) / zoom * ratio; };
    const up = () => {
      thumb.classList.remove('is-dragging');
      thumb.removeEventListener('pointermove', move);
      thumb.removeEventListener('pointerup', up);
    };
    thumb.addEventListener('pointermove', move);
    thumb.addEventListener('pointerup', up);
  });
  return syncThumb;
}
customScrollbar($('.panel-body'), $('.panel-scroll .scroll-thumb'));
const syncSettingsThumb = customScrollbar($('.settings-body'), $('.settings-scroll .scroll-thumb'));
// the settings view is hidden at first (no size yet): measure again when it opens
new MutationObserver(syncSettingsThumb).observe($('.settings-view'), { attributes: true, attributeFilter: ['hidden'] });

// Zoom the old-program screen (1914×909) to the window width
const EMBED = new URLSearchParams(location.search).has('embed'); // ?embed=1: just the panel, no old-program backdrop (used by compare.html)
if (EMBED) document.documentElement.classList.add('embed');
function fitStage() {
  $('.stage').style.zoom = EMBED ? 1 : window.innerWidth / 1914;
}
window.addEventListener('resize', fitStage);
fitStage();

render(sampleAnswer);

// ---- First screen: no question yet. "+" in the header returns here; the answer opens after the first question ----
const EXAMPLES = (['מהם המקורות לדין ביטול חמץ?', 'מה נאמר על מידת הענווה בספרי המוסר?', 'מה פירש הרמב״ן בפרשת בראשית על בריאת האדם?', 'מהי המחלוקת בנושא הדלקת נרות חנוכה?']).map(t);
const panelBody = $('.panel-body');
const titleText = $('.chat-header__title-text');
const subText = $('.chat-panel > .chat-header .chat-header__sub');
const setSub = t => { subText.textContent = t; subText.hidden = !t; }; // the grey line under the chat name
const NEW_CHAT_TITLE = 'שיחה עם הספרים'; // the header title of a chat with no question yet
let leftChat = null; // the chat the person left for the home screen ("back to the chat")
let renderRecent = () => {}; // set below, once the history is defined
// the home title: the number in it counts up from zero (like a counter) while the rest of the home content rises in; the other words are there from the start
let countRaf = 0;
let titleCounted = false; // the number counts up only once per page load: the first time the chat is opened
const COUNT_MS = 1300;
// The number of books in the home title ("מה עונים 168,000 ספרים?") is the program's own: it comes from the Otzar's list of books and changes as books are added.
// The program sends it with document.dispatchEvent(new CustomEvent('otzar:books-count', { detail: { count: 168312 } })), at load and whenever it changes.
// (168,000 in the page is only the demo's stand-in.)
document.addEventListener('otzar:books-count', e => {
  const n = Number(e.detail?.count);
  const t = $('.empty-state__title');
  if (!(n > 0) || !t) return;
  const base = t.dataset.text ?? t.textContent.trim();
  t.dataset.text = base.replace(/d[d,]*/, n.toLocaleString('en-US'));
  t.textContent = t.dataset.text;
});
function typeTitle(fromOpen = false) {
  const t = $('.empty-state__title');
  if (!t) return;
  const es = t.closest('.empty-state');
  const text = t.dataset.text ??= t.textContent.trim();
  cancelAnimationFrame(countRaf);
  t.textContent = text;
  const count = fromOpen && !titleCounted; // only when the person opens the chat (not the hidden set-up at load, not "new chat")
  es.style.setProperty('--enter', count ? Math.round(COUNT_MS * 0.7) + 'ms' : '0ms'); // the rest rises in when the count is about three quarters done
  es.classList.remove('is-entering'); void es.offsetWidth; es.classList.add('is-entering');
  const m = text.match(/\d[\d,]*/);
  if (!count || !m || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  titleCounted = true;
  const final = Number(m[0].replace(/,/g, ''));
  const num = el('span', 'tw__num', m[0]);
  t.replaceChildren(text.slice(0, m.index), num, text.slice(m.index + m[0].length));
  num.style.minWidth = (num.offsetWidth / (parseFloat(getComputedStyle(num).fontSize) || 16)).toFixed(3) + 'em'; // the final number's width, kept while it counts
  const t0 = performance.now();
  const step = now => {
    const p = Math.min(1, (now - t0) / COUNT_MS), eased = 1 - Math.pow(1 - p, 3);
    num.textContent = Math.round(final * eased).toLocaleString('en-US');
    if (p < 1) countRaf = requestAnimationFrame(step);
    else num.style.minWidth = ''; // done: no reserved width left around it
  };
  num.textContent = '0';
  countRaf = requestAnimationFrame(step);
  setTimeout(() => { // frames can be held back (a hidden tab): the final number is written once the time is up anyway
    if (!num.isConnected) return;
    cancelAnimationFrame(countRaf);
    num.textContent = final.toLocaleString('en-US');
    num.style.minWidth = '';
  }, COUNT_MS + 150);
}
function showEmpty() {
  clearResume();
  clearPast();
  panelBody.classList.add('is-empty');
  document.querySelector('.chat-panel').classList.add('is-new-chat'); // nothing to go back to: no chevron in the header
  titleText.textContent = t(NEW_CHAT_TITLE);
  setSub('');
  questionInput.placeholder = 'שאלו שאלה…';
  questionInput.value = '';
  syncQuestionBox();
  renderRecent();
  renderBackToChat();
  panelBody.scrollTop = 0;
  typeTitle();
}
// "back to the chat": at the top of home, only when the person came here from a chat; one click opens it again where it was
function renderBackToChat() {
  $('.empty-back')?.remove();
  if (!leftChat?.answer) return;
  const b = el('button', 'empty-back');
  b.type = 'button';
  b.dataset.id = leftChat.id;
  const text = el('span', 'empty-back__text');
  text.append(el('span', 'empty-back__label', 'חזרה לשיחה'), el('span', 'empty-back__title', leftChat.title));
  b.innerHTML = ico('corner-up-right', 16);
  b.append(text);
  b.insertAdjacentHTML('beforeend', ico('chevron-left', 16));
  b.addEventListener('click', () => { const it = leftChat; leftChat = null; openConversation(it); });
  $('.empty-state').prepend(b);
}
// no list of ready-made questions (it felt like an obligation): a quiet link drops one example into the field — editable, never sent by itself
let exampleIdx = 0;
$('.empty-state__example').addEventListener('click', () => {
  questionInput.value = EXAMPLES[exampleIdx++ % EXAMPLES.length];
  syncQuestionBox();
  questionInput.focus();
  questionInput.setSelectionRange(questionInput.value.length, questionInput.value.length);
});

// ---- A chat is a thread: a follow-up goes under the previous question and answer ----
// When a follow-up is asked, the finished question + answer stay on the page as a static copy (class "past", shown above the live part by CSS order),
// and the live question, loader and answer below them are used again for the new question.
const PAST_PARTS = ['.question', '.answer-sources', '.answer-summary-label', '.answer-block', '.answer-meta', '.answer-process'];
function archiveTurn() {
  if (panelBody.classList.contains('is-empty') || panelBody.classList.contains('is-thinking') || !current.answer) return;
  const copies = [];
  for (const sel of PAST_PARTS) {
    const live = $(sel, panelBody); // the first match is the live node: the copies come later in the page
    if (!live || getComputedStyle(live).display === 'none') continue;
    const copy = live.cloneNode(true);
    copy.classList.add('past');
    copy.classList.remove('reveal');
    copy.style.removeProperty('--d');
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    copy.querySelectorAll('.reveal').forEach(n => n.classList.remove('reveal'));
    copy.querySelectorAll('.edit-bar, .sources-head').forEach(n => n.remove()); // the copy only reads
    if (copy.classList.contains('answer-process')) { copy.classList.remove('is-open'); copy.querySelector('.answer-process__head')?.setAttribute('aria-expanded', 'false'); copy.querySelector('.answer-process__body').hidden = true; } // an earlier turn's process is closed
    copy.querySelectorAll('.cite').forEach(w => bindCite(w, current)); // but its sources still open their card, from the data of THIS answer
    copies.push(copy);
  }
  panelBody.append(...copies);
  panelBody.classList.add('has-past');
}
function clearPast() {
  panelBody.querySelectorAll('.past').forEach(n => n.remove());
  panelBody.classList.remove('has-past');
}
// the new question (and its loader / answer) is brought to the top of the view; the earlier part of the thread is above it
function scrollToLive() {
  const scroller = [panelBody, panelBody.parentElement].find(n => n && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) ?? panelBody;
  if (panelBody.classList.contains('has-past')) {
    const q = $('.question', panelBody), z = parseFloat(getComputedStyle(document.querySelector('.stage')).zoom) || 1;
    scroller.scrollTop += (q.getBoundingClientRect().top - scroller.getBoundingClientRect().top) / z;
  } else scroller.scrollTop = 0;
  const win = document.querySelector('.chat-panel');
  if (win) win.scrollTop = 0; // the window itself never scrolls
}
// ask again: the button at the left end of the answer actions asks the same question again; the new answer replaces this one
panelBody.addEventListener('click', e => { if (e.target.closest('.answer-again') && !e.target.closest('.past')) regenerate(); });
// copy the question: the small button next to the bubble (also in the earlier turns of the thread)
panelBody.addEventListener('click', async e => {
  const btn = e.target.closest('.question__copy');
  if (!btn) return;
  const text = btn.closest('.question')?.querySelector('.question__bubble')?.textContent.trim();
  if (!text) return;
  try { await navigator.clipboard.writeText(text); flashCopied(btn); showToast('השאלה הועתקה'); } catch { showToast('ההעתקה לא הצליחה'); }
});
// a book of an earlier answer opens and closes (its quotes are in the copy already)
panelBody.addEventListener('click', e => {
  const row = e.target.closest('.past .book-item__row');
  if (!row || e.target.closest('button:not(.book-item__header)')) return;
  const item = row.closest('.book-item');
  const open = !item.classList.contains('is-open');
  item.classList.toggle('is-open', open);
  item.querySelector('.book-item__header')?.setAttribute('aria-expanded', String(open));
});

// ---- "thinking": what the chat is doing after a question is sent (demo timing; the server will report the real steps) ----
const THINK_STEPS = [
  { text: 'מבין את השאלה', status: () => 'קורא את השאלה…' },
  { text: 'מחפש על זה בספרים', status: () => 'מחפש בספרים…' },
  { text: () => 'בוחר את ' + (thinkBooks ?? currentLevel().books) + ' המקורות הרלוונטיים ביותר', status: () => 'בוחר את המקורות הרלוונטיים…' }, // the real number of books once the server reports it, before that the one chosen in the settings
  { text: 'מנסח', status: () => 'מנסח את התשובה…' },
];
let thinkTimers = [];
let thinkBooks = null; // how many books the server says it is reading
// The steps follow what the server reports (the same events in the demo): searching until it starts reading books, reading until it starts writing.
function thinkFromStatus(text) {
  const m = String(text).match(/^קורא\s+(\d+)\s+ספר/);
  if (m) { thinkBooks = Number(m[1]); renderThinkSteps(2); }
  else if (/^מנסח(?!\s+חיפוש)/.test(text)) renderThinkSteps(3);
  else if (/^מחפש/.test(text)) renderThinkSteps(1);
}
// ---- the process: what the chat searched for (the words of each search, how many books), shown while it works and kept, closed, above the answer ----
let proc = null;
const procBoxEl = $('.thinking__proc');            // the searches (under "searches in the books")
procBoxEl.remove();
const understoodEl = el('div', 'thinking__understood'); // what the question was turned into (under "understands the question")
const booksBoxEl = el('div', 'thinking__books');
// while the answer is being written (the long wait) a short line changes every few seconds. These are generic descriptions of the writing stage, not reports from the server.
const WRITE_PHRASES = ['קורא את המקורות שנבחרו', 'מחבר את המקורות לתשובה אחת', 'בוחר ציטוטים מתאימים', 'מסדר את התשובה בפסקאות'];
const phraseEl = el('div', 'thinking__phrase');
let phraseTimer = null, phraseI = 0;
function setPhrase() {
  phraseEl.textContent = WRITE_PHRASES[phraseI++ % WRITE_PHRASES.length];
  phraseEl.style.animation = 'none'; void phraseEl.offsetWidth; phraseEl.style.animation = ''; // the line fades in again
}
function stopPhrases() { clearInterval(phraseTimer); phraseTimer = null; phraseEl.textContent = ''; }
        // the texts it fetched (under "picks the sources")
const newProc = () => ({ t0: Date.now(), searches: new Map(), extra: 0, marks: {}, log: [] });
// the log: every step the chat reports stays on the screen (what it reads, which texts it fetches, each search with its count), so the work can be followed
function logLine(text) {
  if (!proc) return;
  const t = String(text ?? '').trim();
  if (!t) return;
  if (proc.log.some((e, i) => e.text === t && (i === proc.log.length - 1 || /^מנסח תשובה/.test(t)))) return; // the same line again, or "writing" coming back between two fetches
  proc.log.push({ text: t, at: Date.now() });
  const box = $('.thinking__log');
  box.replaceChildren(...proc.log.slice(-16).map((e, i, all) => {
    const li = el('li', 'thinking__logrow' + (i === all.length - 1 ? ' is-last' : ''));
    li.append(el('span', 'thinking__logdot'), el('span', 'thinking__logtext', e.text.replace(/[…]+$/, '')), el('span', 'thinking__logtime', Math.round((e.at - proc.t0) / 1000) + ' ש׳'));
    return li;
  }));
  box.scrollTop = box.scrollHeight;
}
// one card per different search: the same name again (the server repeating or narrowing a search) updates the card; a new name under a number already used gets a card of its own
function procKey(n, label) {
  const keys = [...proc.searches.keys()], last = keys[keys.length - 1];
  if (last != null && proc.searches.get(last).label === label) return last;
  if (proc.searches.has(n) && proc.searches.get(n).label !== label) return Math.max(...keys) + 1;
  return n;
}
function procEvent(ev) {
  if (!proc) return;
  if (ev.type === 'status') {
    logLine(ev.text);
    const t = String(ev.text ?? '').trim();
    let m = t.match(/^מנסח חיפוש:\s*(.+?)…?$/);
    if (m) { understoodEl.replaceChildren('חיפוש: ', el('strong', null, m[1])); }
    m = t.match(/^מביא את הטקסט של\s+(.+?)…?$/);
    if (m) {
      proc.fetched ??= new Set();
      m[1].split(/\s*,\s*/).map(x => x.trim()).filter(Boolean).forEach(name => {
        if (proc.fetched.has(name) || proc.fetched.size >= 18) return;
        proc.fetched.add(name);
        const chip = el('span', 'proc__chip is-new', name);
        chip.style.animationDelay = ((proc.fetched.size % 6) * 0.25) + 's';
        booksBoxEl.append(chip);
      });
    }
  }
  if (ev.type === 'search') logLine('חיפוש: ' + (ev.label ?? ev.search?.label ?? '') + ((ev.books_found ?? ev.search?.books_found) ? ' · ' + Number(ev.books_found ?? ev.search.books_found).toLocaleString('he-IL') + ' ספרים' : ''));
  if (ev.type === 'search') {
    const label = ev.label ?? ev.search?.label;
    const n = procKey(ev.number ?? ev.search?.n ?? proc.searches.size + 1, label), s = proc.searches.get(n) ?? {};
    // STAND-IN: the live server sends the name of the search and its count, not the words and forms it searched. Until it does, the words are the words of the
    // name, each with its usual prefix forms (ה, ב, ל, ו, מ); real "words" from a step event replace them.
    const stand = (label ?? '').split(/\s+/).filter(w => w.length > 1).slice(0, 5).map(w => [w, 'ה' + w, 'ב' + w, 'ל' + w, 'ו' + w, 'מ' + w].join(' / '));
    proc.searches.set(n, { ...s, label, found: ev.books_found ?? ev.search?.books_found ?? s.found, words: s.realWords ? s.words : stand });
  } else if (ev.type === 'step' || ev.type === 'step_read') {
    const st = ev.step;
    if (!st || st.error) return;
    if (st.tool === 'search') (st.searches ?? []).forEach(q => { const k = procKey(q.n, q.label); proc.searches.set(k, { ...(proc.searches.get(k) ?? {}), label: q.label, words: q.words, realWords: !!q.words?.length, found: q.books_found, loaded: q.loaded }); });
    else if (ev.type === 'step' && ['more_books', 'more_hits', 'more_context', 'get_text'].includes(st.tool)) proc.extra++;
  }
  renderLiveProc();
}
// "סוכה / לסוכה / בסוכה" is one chip, "סוכה" (the full group in its tooltip)
function procChip(g) {
  const variants = String(g).split('/').map(v => v.trim().replace(/^\?/, '')).filter(Boolean);
  const chip = el('span', 'proc__chip', variants[0] ?? '');
  if (variants.length > 1) { // hover / focus: the other forms of the word the search also looked for (up to eight, then "+N")
    chip.tabIndex = 0;
    chip.classList.add('has-forms');
    const pop = el('span', 'proc__pop');
    variants.slice(1, 9).forEach(v => pop.append(el('span', 'proc__form', v)));
    if (variants.length > 9) pop.append(el('span', 'proc__form proc__form--more', '+' + (variants.length - 9)));
    chip.append(pop);
  }
  return chip;
}
function procChips(words) {
  const groups = Array.isArray(words) ? words.filter(Boolean) : [];
  if (!groups.length) return null;
  const box = el('span', 'proc__chips');
  groups.slice(0, 6).forEach(g => box.append(procChip(g)));
  if (groups.length > 6) box.append(el('span', 'proc__chip proc__chip--more', '+' + (groups.length - 6)));
  return box;
}
// the live view grows instead of being redrawn: a new search card appears, its words come in one after the other, and three soft dots keep pulsing at the end — it is thinking
function renderLiveProc() {
  const box = procBoxEl;
  proc.dom ??= new Map();
  [...proc.searches.entries()].sort((x, y) => x[0] - y[0]).forEach(([n, s]) => {
    let d = proc.dom.get(n);
    if (!d) {
      const row = el('div', 'proc__q'), head = el('div', 'proc__qhead');
      d = { title: el('strong'), found: el('span', 'proc__found'), chips: el('span', 'proc__chips'), seen: new Set(), real: false };
      head.append(d.title, d.found);
      row.append(head, d.chips);
      row.classList.add('is-new');
      box.append(row);
      proc.dom.set(n, d);
    }
    d.title.textContent = s.label ?? '';
    d.found.textContent = s.found ? 'נמצאו ' + s.found.toLocaleString('he-IL') + ' ספרים' : '';
    if (s.realWords && !d.real) { d.real = true; d.seen.clear(); d.chips.replaceChildren(); } // the server's own words replace the stand-in ones
    let k = 0;
    (s.words ?? []).filter(Boolean).slice(0, 6).forEach(g => {
      const key = String(g);
      if (d.seen.has(key)) return;
      d.seen.add(key);
      const chip = procChip(g);
      chip.classList.add('is-new');
      chip.style.animationDelay = (k++ * 0.55) + 's';
      d.chips.append(chip);
    });
  });
  box.querySelector('.proc__dots')?.remove();
  const last = [...proc.dom.values()].pop();
  if (last) { const dots = el('span', 'proc__dots'); dots.append(el('i'), el('i'), el('i')); last.chips.append(dots); }
}
function procRows(p) {
  const rows = [];
  [...p.searches.entries()].sort((x, y) => x[0] - y[0]).forEach(([, s]) => {
    const row = el('div', 'proc__q'), head = el('div', 'proc__qhead');
    head.append(el('strong', null, s.label ?? ''), el('span', 'proc__found', s.found ? s.found.toLocaleString('he-IL') + ' ספרים' : ''));
    row.append(head);
    const chips = procChips(s.words);
    if (chips) row.append(chips);
    rows.push(row);
  });
  if (p.extra) rows.push(el('div', 'proc__extra', 'העמקה במקורות נוספים (' + p.extra + ')'));
  return rows;
}
function procSteps() { // the four steps of the loader, each with the time it took
  const now = Date.now();
  return THINK_STEPS.map((st, i) => {
    const ms = (proc.dur?.[i] ?? 0) + (proc.cur === i && proc.starts?.[i] != null ? now - proc.starts[i] : 0);
    return { label: typeof st.text === 'function' ? st.text() : st.text, secs: ms ? Math.round(ms / 1000) : null };
  });
}
const snapProc = () => proc && proc.searches.size ? { secs: Math.round((Date.now() - proc.t0) / 1000), extra: proc.extra, steps: procSteps(), books: thinkBooks, searches: [...proc.searches.entries()].sort((x, y) => x[0] - y[0]).map(([n, s]) => ({ n, ...s })) } : null;
// above the answer: one quiet line (searches · books found · books cited · time), a click opens the steps
function renderProcess(answer) {
  const old = $('.answer-process');
  if (old && !old.classList.contains('past')) old.remove();
  const p = answer.process;
  if (!p?.searches?.length) return;
  const found = p.searches.reduce((n, s) => n + (s.found || 0), 0), cited = answer.sources.filter(isCited).length;
  const parts = [p.searches.length === 1 ? 'חיפוש אחד' : p.searches.length + ' חיפושים'];
  if (found) parts.push(found.toLocaleString('he-IL') + ' ספרים נמצאו');
  if (cited) parts.push(cited + ' צוטטו');
  const box = el('section', 'answer-process'), head = el('button', 'answer-process__head');
  head.type = 'button';
  head.setAttribute('aria-expanded', 'false');
  const label = el('span', 'answer-process__label');
  label.insertAdjacentHTML('beforeend', ico('search', 16));
  label.append('מה נעשה בדרך');
  head.append(label, el('span', 'answer-process__sum', parts.join(' · ')), el('span', 'answer-process__time', p.secs + ' שניות'));
  head.insertAdjacentHTML('beforeend', ico('chevron-down', 16, 'answer-process__chevron'));
  const body = el('ol', 'answer-process__body proc__timeline');
  body.hidden = true;
  const steps = p.steps ?? [];
  const detail = [
    () => [],
    () => procRows({ searches: new Map(p.searches.map(s => [s.n, s])), extra: 0 }),
    () => {
      const rows = [], read = p.searches.reduce((n, s) => n + (s.loaded || 0), 0);
      if (found || read) rows.push(el('div', 'proc__extra', 'נמצאו ' + found.toLocaleString('he-IL') + ' ספרים' + (read ? ' · נקראו ' + read.toLocaleString('he-IL') : '') + (cited ? ' · צוטטו ' + cited : '')));
      if (p.extra) rows.push(el('div', 'proc__extra', 'העמקה במקורות נוספים (' + p.extra + ')'));
      return rows;
    },
    () => [],
  ];
  steps.forEach((st, i) => {
    const li = el('li', 'proc__step'), top = el('div', 'proc__steptop');
    top.append(el('span', 'proc__dot'), el('span', 'proc__steplabel', st.label), el('span', 'proc__steptime', st.secs != null ? st.secs + ' שניות' : ''));
    li.append(top, ...(detail[i]?.() ?? []));
    body.append(li);
  });
  if (!steps.length) body.append(...procRows({ searches: new Map(p.searches.map(s => [s.n, s])), extra: p.extra }));
  box.append(head, body);
  $('.answer-meta').after(box); // under the answer, closed: a click opens the steps
}
panelBody.addEventListener('click', e => {
  const head = e.target.closest('.answer-process__head');
  if (!head) return;
  const box = head.closest('.answer-process'), open = head.getAttribute('aria-expanded') !== 'true';
  head.setAttribute('aria-expanded', String(open));
  box.querySelector('.answer-process__body').hidden = !open;
  box.classList.toggle('is-open', open);
});
let thinkQuestion = '';
const thinkingEl = $('.thinking');
let realStatus = false; // the server has sent a status of its own for this question
// The steps are built once per question and only updated afterwards (classes, times, where the details sit), so nothing is redrawn or jumps when the server sends another line.
let thinkEls = null;
function renderThinkSteps(active) {
  if (proc) {
    proc.marks[active] ??= Date.now();
    proc.starts ??= {};
    proc.dur ??= {};
    if (proc.cur !== active) { // a step began (or the chat went back to searching again): close the one before it, open this one
      const now = Date.now();
      if (proc.cur != null && proc.starts[proc.cur] != null) proc.dur[proc.cur] = (proc.dur[proc.cur] ?? 0) + (now - proc.starts[proc.cur]);
      proc.starts[active] = now;
      proc.cur = active;
    }
  }
  const list = $('.thinking__steps');
  if (!thinkEls) {
    thinkEls = THINK_STEPS.map((st, i) => {
      const li = el('li', 'thinking__step'), label = el('span', 'ui-body-m');
      const tm = el('span', 'thinking__steptime'), detail = el('div', 'thinking__detail');
      li.append(el('span', 'thinking__mark'), label, tm, detail);
      return { li, label, tm, detail, holder: [understoodEl, procBoxEl, booksBoxEl][i] };
    });
    thinkEls.quill = el('span', 'thinking__quill');
    thinkEls.quill.insertAdjacentHTML('beforeend', ico('feather', 16, 'thinking__pen'));
    list.replaceChildren(...thinkEls.map(s => s.li));
  }
  thinkEls.forEach((s, i) => {
    const st = THINK_STEPS[i], state = i < active ? 'is-done' : i === active ? 'is-active' : '';
    s.li.classList.toggle('is-done', state === 'is-done');
    s.li.classList.toggle('is-active', state === 'is-active');
    const text = typeof st.text === 'function' ? st.text() : st.text;
    if (s.label.textContent !== text) s.label.textContent = text;
    s.tm.hidden = i > active;
    if (i < active) { s.tm.textContent = Math.round((proc?.dur?.[i] ?? 0) / 1000) + ' ש׳'; delete s.tm.dataset.live; }
    else if (i === active) { if (!s.tm.dataset.live) s.tm.textContent = '0 ש׳'; s.tm.dataset.live = '1'; }
    if (s.holder && i <= active && s.holder.parentNode !== s.detail) s.detail.append(s.holder);
    s.detail.hidden = i > active;
    const writing = i === 3 && i === active; // writing: the quill wiggles beside the word and a line is written under it
    s.li.classList.toggle('is-writing', writing);
    if (writing && thinkEls.quill.parentNode !== s.li) s.li.append(thinkEls.quill);
    if (!writing && thinkEls.quill.parentNode === s.li) thinkEls.quill.remove();
  });
  if (!realStatus) $('.thinking__status').textContent = THINK_STEPS[Math.min(active, THINK_STEPS.length - 1)].status(); // the made-up line, until the server reports its own
}
// the top line reads: מחפש ״<one word>״ — the words of the search come one at a time, each one floating up and fading as the next rises in
// (each word stays WORD_MS; a status line that arrives meanwhile waits for the last word, so the words are always seen — the server's next line comes at the same moment)
const WORD_MS = 850;
let termTimer = null, pendingStatus = null;
function stopSearchTerm(all = false) { clearTimeout(termTimer); termTimer = null; if (all) pendingStatus = null; }
function setStatusText(text) { if (termTimer) pendingStatus = text; else $('.thinking__status').textContent = text; }
function showSearchTerm(label) {
  stopSearchTerm();
  const status = $('.thinking__status');
  const words = String(label ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return;
  let swap = status.querySelector('.thinking__status-swap');
  if (!swap) {
    status.replaceChildren('מחפש ');
    swap = el('span', 'thinking__status-swap');
    status.append(swap);
  }
  const show = word => {
    // the words stay and add up: each new one glides in next to the ones already there
    if (swap.childElementCount) swap.append(' ');
    swap.append(el('span', 'thinking__status-term is-in', '״' + word + '״'));
  };
  let i = 0;
  show(words[0]);
  const next = () => {
    if (i + 1 < words.length) { show(words[++i]); termTimer = setTimeout(next, WORD_MS); return; }
    termTimer = null; // the last word stays until the server's next line arrives (or is already waiting)
    if (pendingStatus != null) { $('.thinking__status').textContent = pendingStatus; pendingStatus = null; }
  };
  termTimer = setTimeout(next, WORD_MS);
}
function stopThinking() { stopPhrases(); stopSearchTerm(true); thinkTimers.forEach(clearTimeout); thinkTimers = []; clearInterval(stopThinking.tick); panelBody.classList.remove('is-thinking'); }
// the answer arrives: the thinking block fades away, then the sources and the answer rise in one after the other
function finishThinking() {
  thinkTimers.forEach(clearTimeout); thinkTimers = []; // the answer is here: the pending step timers must not move the list backwards
  renderThinkSteps(THINK_STEPS.length); // every step ticked
  thinkingEl.style.height = thinkingEl.offsetHeight + 'px'; // from its real height down to nothing
  void thinkingEl.offsetHeight;
  thinkingEl.classList.add('is-leaving');
  thinkTimers.push(setTimeout(() => {
    thinkingEl.style.height = '';
    stopThinking();
    thinkingEl.classList.remove('is-leaving');
    if (!panelBody.classList.contains('has-past')) titleText.textContent = current.answer?.question ?? current.answer?.topic ?? sampleAnswer.topic; // a thread keeps the name of its first question
    { const u = usedCounts(current.answer); setSub(current.answer?.notFound ? 'לא נמצאו תשובות' : u.quotes + ' ציטוטים מ-' + u.books + ' ספרים'); }
    questionInput.placeholder = 'שאלו שאלת המשך…';
    scrollToLive();
    revealAnswer();
    rememberTurn(current.answer?.question ?? thinkQuestion, current.answer);
  }, 620));
}
function revealAnswer() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const parts = [
    $('.sources-summary'), ...panelBody.querySelectorAll('.book-item'), $('.sources-head'),
    ...panelBody.querySelectorAll('.answer > *'), $('.answer-meta'), $('.answer-actions'),
  ].filter(n => n && !n.closest('.past'));
  parts.forEach((node, i) => { node.style.setProperty('--d', Math.min(i * 70, 1100) + 'ms'); node.classList.add('reveal'); });
  setTimeout(() => parts.forEach(node => { node.classList.remove('reveal'); node.style.removeProperty('--d'); }), 1100 + 600);
}
function startThinking(question) {
  clearResume();
  stopThinking();
  thinkQuestion = question;
  realStatus = false;
  thinkBooks = null;
  proc = newProc();
  procBoxEl.replaceChildren();
  understoodEl.replaceChildren();
  booksBoxEl.replaceChildren();
  $('.thinking__log').replaceChildren();
  proc.dom = new Map();
  panelBody.classList.remove('is-empty');
  document.querySelector('.chat-panel').classList.remove('is-new-chat');
  panelBody.classList.add('is-thinking');
  $('.question__bubble').textContent = question;
  if (titleText.textContent === NEW_CHAT_TITLE || titleText.textContent === t(NEW_CHAT_TITLE)) titleText.textContent = question; // the chat is named after its first question until the answer arrives
  scrollToLive();
  const t0 = Date.now();
  const tick = () => {
    $('.thinking__time').textContent = Math.floor((Date.now() - t0) / 1000) + ' שניות';
    const live = $('.thinking__steptime[data-live]');
    if (live && proc?.starts?.[proc.cur] != null) live.textContent = Math.floor((Date.now() - proc.starts[proc.cur]) / 1000) + ' ש׳';
  };
  tick(); stopThinking.tick = setInterval(tick, 500);
  thinkEls = null;
  renderThinkSteps(0);
  // the answer (live or demo) ends the thinking state
  questionInput.placeholder = 'התשובה בהכנה…';
}
$('.thinking__stop').innerHTML = ico('stop', 24) + '<span>עצירה</span>'; // a small stop icon before the word
// After "stop" the question is back in the field, and a "המשך" button (play icon) sends it again, so the work can be picked up
let resumeBtn = null;
function clearResume() { resumeBtn?.remove(); resumeBtn = null; }
$('.thinking__stop').addEventListener('click', () => {
  const stopped = thinkQuestion;
  askId++; stopThinking(); showEmpty(); questionInput.value = stopped; syncQuestionBox(); questionInput.focus();
  clearResume();
  resumeBtn = el('button', 'empty-state__resume'); resumeBtn.type = 'button'; resumeBtn.innerHTML = ico('play', 24) + '<span>המשך</span>';
  resumeBtn.addEventListener('click', () => { clearResume(); questionInput.value = stopped; syncQuestionBox(); questionForm.requestSubmit(); });
  $('.empty-state__example').after(resumeBtn);
});
// While it thinks the send button becomes the stop button (a square), in its own place; there is no second "עצירה" button in the thinking panel any more.
(() => {
  const SEND_HTML = sendButton.innerHTML, SEND_LABEL = sendButton.getAttribute('aria-label');
  const sync = () => {
    const on = panelBody.classList.contains('is-thinking');
    if (on === sendButton.classList.contains('is-stop')) return;
    sendButton.classList.toggle('is-stop', on);
    if (on) { sendButton.innerHTML = ico('stop', 24); sendButton.setAttribute('aria-label', 'עצירה'); sendButton.dataset.tip = 'עצירה'; sendButton.disabled = false; }
    else { sendButton.innerHTML = SEND_HTML; if (SEND_LABEL) sendButton.setAttribute('aria-label', SEND_LABEL); else sendButton.removeAttribute('aria-label'); delete sendButton.dataset.tip; syncQuestionBox(); }
  };
  new MutationObserver(sync).observe(panelBody, { attributes: true, attributeFilter: ['class'] });
  sendButton.addEventListener('click', e => { if (sendButton.classList.contains('is-stop')) { e.preventDefault(); e.stopImmediatePropagation(); $('.thinking__stop').click(); } }, true);
})();
if (!new URLSearchParams(location.search).has('answer')) showEmpty(); else setSub('11 ציטוטים מ-5 ספרים'); // ?answer=1 opens straight on the sample answer

// ---- Rename the open conversation: a double click on its name in the header ----
// The name turns into a field: Enter or leaving it saves, Esc cancels. The name is kept with the conversation in the history (renamed = true,
// so a new answer in the same chat does not overwrite it).
titleText.title = 'לחיצה כפולה לשינוי שם השיחה';
titleText.addEventListener('dblclick', () => {
  const it = HISTORY.find(h => h.id === getConversation());
  if (!it || titleText.classList.contains('is-editing')) return; // only an open conversation that is in the history
  const input = el('input', 'chat-header__rename');
  input.type = 'text'; input.value = it.title; input.maxLength = 80; input.setAttribute('aria-label', 'שם השיחה');
  titleText.classList.add('is-editing');
  titleText.replaceChildren(input);
  input.focus(); input.select();
  let done = false;
  const finish = save => {
    if (done) return; done = true;
    const name = input.value.trim();
    if (save && name && name !== it.title) { it.title = name; it.renamed = true; saveHistory(); }
    titleText.classList.remove('is-editing');
    titleText.textContent = it.title;
    renderRecent();
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.stopPropagation(); finish(false); } });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('dblclick', e => e.stopPropagation());
});

// ---- Conversation history (clock icon in the header) ----
// The history is the user's own questions, kept in this browser (localStorage): the title, the question, the answer as it was
// shown, and the conversation id of the chat API (a follow-up opens the same conversation again, if the server still has it).
const HISTORY_KEY = 'otzar-chat-history';
const HISTORY_MAX = 40;
const HISTORY = (() => { try { const h = JSON.parse(localStorage.getItem(HISTORY_KEY)); return Array.isArray(h) ? h.filter(x => x && x.id && x.question) : []; } catch { return []; } })();
for (const it of HISTORY) {
  (it.turns ?? []).forEach(t => { if (t.answer) normalizeAnswer(t.answer); });
  if (it.answer) normalizeAnswer(it.answer);
  const first = it.turns?.[0] ?? it; // a thread is named after its first question
  if (!it.renamed && first.question) it.title = first.question; // the name in the history is the question itself, exactly
}
function saveHistory() {
  const trim = n => HISTORY.map((it, i) => (i < n ? it : { ...it, answer: null, turns: null }));
  for (let keep = HISTORY.length; keep >= 0; keep = keep > 3 ? Math.floor(keep / 2) : keep - 1) { // storage is limited: the oldest answers go first
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(trim(keep))); return; } catch { /* quota: keep fewer answers */ }
  }
}
const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayOf = it => Math.round((startOfDay(Date.now()) - startOfDay(it.at)) / 86400000);
const timeOf = it => new Date(it.at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false });
const whenOf = it => { const d = dayOf(it); return d === 0 ? 'היום, ' + timeOf(it) : d === 1 ? 'אתמול, ' + timeOf(it) : d + ' ימים'; };
const snippetOf = it => (it.answer?.notFound ? 'לא נמצאו תשובות בספרים' : (it.answer?.body?.find(b => b.type === 'p')?.text ?? '')).replace(/[*_]+/g, '').replace(/s+/g, ' ').trim().slice(0, 140);
// called when an answer has been shown: the question joins the history (a follow-up updates its conversation)
function rememberTurn(question, answer) {
  const cid = getConversation();
  if (!cid || !answer) return;
  const ss = answer.sources ?? [];
  const entry = {
    id: cid, conversationId: cid, title: question, question, answer,
    names: [...current.books.values()].filter(b => b && !b.missing), // the books' names travel with the answer (no data.db needed to reopen it)
    at: Date.now(), quotes: usedCounts(answer).quotes, books: usedCounts(answer).books, level: currentLevel().name,
  };
  const i = HISTORY.findIndex(x => x.id === cid);
  const prev = i >= 0 ? HISTORY[i] : null;
  // the whole thread: the earlier turns of this conversation, then this one (an entry saved before had only its last turn)
  const before = prev ? [...(prev.turns ?? [{ question: prev.question, answer: prev.answer, names: prev.names }])] : [];
  if (replaceTurn) { before.pop(); replaceTurn = false; } // a refreshed answer takes the place of the one it replaces
  entry.turns = [...before, { question, answer, names: entry.names }];
  if (i >= 0) { entry.title = HISTORY[i].title; entry.renamed = HISTORY[i].renamed; HISTORY.splice(i, 1); }
  HISTORY.unshift(entry);
  HISTORY.length = Math.min(HISTORY.length, HISTORY_MAX);
  saveHistory();
}
// the home screen: the last questions asked, one tap reopens the conversation
const RECENT_ROWS = 5;
renderRecent = function () {
  const rows = HISTORY.filter(it => it.id !== leftChat?.id).slice(0, RECENT_ROWS);
  const box = $('.empty-recent');
  box.hidden = !rows.length;
  panelBody.classList.toggle('has-recent', rows.length > 0);
  $('.empty-recent__list').replaceChildren(...rows.map(it => {
    const li = el('li');
    const b = el('button', 'recent-item');
    b.type = 'button';
    b.dataset.id = it.id;
    const text = el('span', 'recent-item__text');
    text.append(el('span', 'recent-item__title', it.title), el('span', 'recent-item__when', whenOf(it)));
    b.append(text);
    b.addEventListener('click', () => openConversation(it));
    li.append(b);
    return li;
  }));
};
const historyView = $('.history-view');
const historyList = $('.history-list');
const historySearch = $('.history-search__input');
const historyBtn = document.querySelector('.chat-more'); // the ⋮ in the header: the history opens from its menu
const dayGroup = d => (d === 0 ? 'היום' : d === 1 ? 'אתמול' : d <= 7 ? 'השבוע' : 'ישן יותר');
const CHAT_SVG = '<svg viewBox="2 2 20 20" aria-hidden="true"><path d="M12.3333 16.9091C15.2789 16.9091 17.6667 14.467 17.6667 11.4545C17.6667 8.44208 15.2789 6 12.3333 6C9.38781 6 7 8.44208 7 11.4545C7 12.6825 7.39674 13.8157 8.06627 14.7273L7 18L10.2 16.4552C10.8533 16.7471 11.5748 16.9091 12.3333 16.9091Z"/><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12.987 9.20258C12.9247 8.89097 12.6511 8.66666 12.3333 8.66666C12.0155 8.66666 11.7419 8.89097 11.6796 9.20258L11.6078 9.56181C11.5022 10.0896 11.0896 10.5022 10.5618 10.6078L10.2025 10.6796C9.89093 10.7419 9.66663 11.0155 9.66663 11.3333C9.66663 11.6511 9.89093 11.9247 10.2025 11.9871L10.5618 12.0589C11.0896 12.1645 11.5022 12.5771 11.6078 13.1049L11.6796 13.4641C11.7419 13.7757 12.0155 14 12.3333 14C12.6511 14 12.9247 13.7757 12.987 13.4641L13.0588 13.1049C13.1644 12.5771 13.577 12.1645 14.1048 12.0589L14.464 11.9871C14.7756 11.9247 15 11.6511 15 11.3333C15 11.0155 14.7756 10.7419 14.464 10.6796L14.1048 10.6078C13.577 10.5022 13.1644 10.0896 13.0588 9.56181L12.987 9.20258Z"/></svg>';
const SEARCH_SVG = ico('search', 24);
renderRecent(); // the icons are defined: draw the home list
const MORE_SVG = ico('more', 24, 'ico-more');
let openItemMenu = null;
function closeItemMenu() { openItemMenu?.remove(); openItemMenu = null; }
function renderHistory() {
  closeItemMenu();
  const q = historySearch.value.trim();
  const rows = HISTORY.filter(it => !q || it.title.includes(q) || it.question.includes(q) || snippetOf(it).includes(q));
  historyList.replaceChildren();
  if (!HISTORY.length) { historyList.append(el('p', 'history-empty', 'עוד אין שיחות. כשתשאלו שאלה, היא תישמר כאן.')); return; }
  if (!rows.length) { historyList.append(el('p', 'history-empty', 'לא נמצאו שיחות שמתאימות לחיפוש.')); return; }
  let lastGroup = '';
  for (const it of rows) {
    const g = dayGroup(dayOf(it));
    if (g !== lastGroup) { historyList.append(el('h3', 'history-group', g)); lastGroup = g; }
    const row = el('div', 'history-item' + (it.id === getConversation() ? ' is-current' : ''));
    row.setAttribute('role', 'listitem');
    const open = el('button', 'history-item__main');
    open.type = 'button';
    const title = el('span', 'history-item__title ui-title-m', it.title);
    const found = it.answer?.notFound ? 'לא נמצאו תשובות' : it.books ? it.books + ' מקורות' : '';
    open.append(title, el('span', 'history-item__meta ui-body-s', [whenOf(it), found].filter(Boolean).join(' · ')));
    open.title = 'שיחה · ' + (it.level ?? '') + ' · ' + it.quotes + ' ציטוטים מ-' + it.books + ' ספרים · ' + whenOf(it);
    open.addEventListener('click', () => openConversation(it));
    const more = el('button', 'icon-btn history-item__more');
    more.type = 'button';
    more.dataset.tip = 'עוד';
    more.setAttribute('aria-label', 'עוד פעולות לשיחה ' + it.title);
    more.setAttribute('aria-haspopup', 'menu');
    more.innerHTML = MORE_SVG;
    more.addEventListener('click', e => { e.stopPropagation(); toggleItemMenu(it, row, more, title); });
    row.append(open, more);
    historyList.append(row);
  }
}
function toggleItemMenu(it, row, btn, titleEl) {
  const had = openItemMenu && openItemMenu.dataset.for === it.id;
  closeItemMenu();
  if (had) return;
  const menu = el('div', 'history-menu');
  menu.setAttribute('role', 'menu');
  menu.dataset.for = it.id;
  const rename = el('button', 'history-menu__item', 'שינוי שם');
  const del = el('button', 'history-menu__item history-menu__item--danger', 'מחיקה');
  for (const b of [rename, del]) { b.type = 'button'; b.setAttribute('role', 'menuitem'); }
  rename.addEventListener('click', () => {
    closeItemMenu();
    const input = el('input', 'history-item__rename');
    input.value = it.title;
    titleEl.replaceWith(input);
    input.focus(); input.select();
    const done = save => { if (save && input.value.trim()) { it.title = input.value.trim(); it.renamed = true; saveHistory(); } renderHistory(); };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') { e.stopPropagation(); done(false); } });
    input.addEventListener('blur', () => done(true));
  });
  del.addEventListener('click', () => { closeItemMenu(); deleteConversation(it, row); });
  menu.append(rename, del);
  row.append(menu);
  openItemMenu = menu;
  menu.querySelector('button').focus();
}
document.addEventListener('click', e => { if (openItemMenu && !e.target.closest('.history-menu')) closeItemMenu(); });
// delete with undo: the row turns into a one-line notice for a few seconds
function deleteConversation(it, row) {
  const idx = HISTORY.indexOf(it);
  if (idx < 0) return;
  HISTORY.splice(idx, 1);
  saveHistory();
  const note = el('div', 'history-item history-item--undo');
  note.append(el('span', 'ui-body-m', 'השיחה נמחקה'));
  const undo = el('button', 'history-undo', 'ביטול');
  undo.type = 'button';
  const timer = setTimeout(() => { note.remove(); if (!historyView.hidden) renderHistory(); }, 4000);
  undo.addEventListener('click', () => { clearTimeout(timer); HISTORY.splice(idx, 0, it); saveHistory(); renderHistory(); });
  note.append(undo);
  row.replaceWith(note);
}
function openHistory() {
  historySearch.value = '';
  $('.history-search').hidden = true; // the search opens from the magnifier in the header
  $('.history-find').setAttribute('aria-expanded', 'false');
  renderHistory();
  historyView.hidden = false;
  historyView.tabIndex = -1;
  historyView.focus({ preventScroll: true });
}
function closeHistory() { historyView.hidden = true; histBtn.focus(); }
async function openConversation(it) {
  leftChat = null;
  if (!it.answer) { showToast('התשובה הזו כבר לא שמורה בדפדפן'); return; }
  stopThinking();
  askId++;
  clearPast();
  panelBody.classList.remove('is-empty');
  document.querySelector('.chat-panel').classList.remove('is-new-chat');
  setConversation(it.conversationId);
  historyView.hidden = true;
  // every turn of the conversation: the earlier ones are shown and kept above (as in a live thread), the last one is the live part
  const turns = (it.turns?.length ? it.turns : [{ question: it.question, answer: it.answer, names: it.names }]).filter(t => t.answer);
  for (const [k, t] of turns.entries()) {
    (t.names ?? []).forEach(b => bookInfo.set(b.id, b));
    await render(t.answer);
    if (k < turns.length - 1) archiveTurn();
  }
  titleText.textContent = it.title;
  setSub(it.answer.notFound ? 'לא נמצאו תשובות' : it.quotes + ' ציטוטים מ-' + it.books + ' ספרים');
  questionInput.placeholder = 'שאלו שאלת המשך…';
  scrollToLive();
  revealAnswer();
}
$('.history-back').addEventListener('click', closeHistory);
$('.history-new').addEventListener('click', () => { historyView.hidden = true; askId++; stopThinking(); newConversation(); showEmpty(); });
historySearch.addEventListener('input', renderHistory);
$('.history-find').addEventListener('click', () => {
  const box = $('.history-search');
  box.hidden = !box.hidden;
  $('.history-find').setAttribute('aria-expanded', String(!box.hidden));
  if (!box.hidden) historySearch.focus(); else { historySearch.value = ''; renderHistory(); }
});
historyView.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); if (!$('.history-search').hidden && historySearch.value) { historySearch.value = ''; renderHistory(); } else if (openItemMenu) closeItemMenu(); else closeHistory(); } });

// ---- Advanced settings (replaces the chat panel; see settings.js) ----
// settings that change the look of the page, applied now and on every change
const FONT_ZOOM = { small: 0.9, medium: 1, large: 1.15 };
function applyDisplaySettings() {
  const cfg = getSettings();
  $('.answer').style.zoom = String(FONT_ZOOM[cfg.fontSize] ?? 1);
  const wanted = cfg.quoteView === 'clip' ? 'clip' : 'text';
  if (wanted !== defaultView) setDefaultView(wanted);
}
initSettings({ view: $('.settings-view'), openBtn: $('.question-box__settings'), getBalance: () => balance, onChange: () => { applyDisplaySettings(); updateNotice(); } });
applyDisplaySettings();
// "where to search" opens only while the text field itself is in use: a click on an empty part of the prompt row puts the cursor
// in the field; the settings icon, the diamonds button and the send arrow never take the focus away (and never open the tabs).
$('.question-box__field').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
// the "where to search" tabs are only shown while the field has the focus: pressing one must not take the focus away (the tabs would fold
// before the click lands), so the choice can be made
$('.scope-tabs').addEventListener('mousedown', e => e.preventDefault());
$('.question-box__field').addEventListener('click', e => { if (!e.target.closest('button, input, textarea')) questionInput.focus(); });
// pressing the settings icon must not focus the field first: that would unfold the "where to search" tabs under it, move the
// button away and the click would miss. The settings open at once.
$('.question-box__settings').addEventListener('mousedown', e => e.preventDefault());

// ---- Diamonds notice above the question box: confirm an expensive question / not enough / low balance ----
const notice = $('.chat-notice');
let pendingAsk = null;    // question waiting for the user's OK
let freeDismissed = false; // the "free mode" notice closed
let lowDismissed = 0; // the "used 80% / 95%" notice closed at this step
let expiryDismissed = -1; // the "days left to use the month's credits" notice closed on this day-count
// the cursor goes back to the question field (after an answer, a new chat, a cancelled confirm) unless another screen is open
function focusQuestion() {
  if (!historyView.hidden || !$('.settings-view').hidden || chatPanel.classList.contains('is-closed')) return;
  questionInput.focus({ preventScroll: true });
}
function creditWord(n) { return n === 1 ? 'קרדיט' : 'קרדיטים'; } // the unit is written, there is no icon for it
function buyDiamonds() {
  // the program opens the store (new tab, signed in, the AI section); `reason` tells it what for: extend (a few credits left), buy, renew, package
  document.dispatchEvent(new CustomEvent('otzar:buy-diamonds', { detail: { reason: plan === 'ended' ? 'renew' : plan === 'free' ? 'package' : leftover() ? 'extend' : 'buy' } }));
  showToast('החנות נפתחת בלשונית חדשה');
}
// "לחנות ←": the filled brown button of the clarify card (chat-btn / primary), with the send arrow
function storeButton() {
  const b = el('button', 'chat-notice__btn chat-notice__store');
  b.type = 'button';
  b.innerHTML = ico('coins', 24) + `<span>${storeLabel()}</span>`; // the coins icon and the words, no arrow
  b.addEventListener('click', buyDiamonds);
  return b;
}
function noticeButton(label, kind, onClick) {
  const b = el('button', 'chat-notice__btn' + (kind ? ' is-' + kind : ''), label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
let blockedDismissed = ''; // the "not enough diamonds" notice closed for this level and balance
function noticeClose(onClick) {
  const b = el('button', 'icon-btn chat-notice__close');
  b.type = 'button';
  b.setAttribute('aria-label', 'סגירה');
  b.innerHTML = ico('close', 24);
  b.addEventListener('click', onClick);
  return b;
}
function updateNotice() {
  const level = currentLevel();
  const actions = el('div', 'chat-notice__actions');
  const blockedKey = level.id + ':' + balance;
  // out: nothing left · short: something left, but less than the chosen depth costs
  const blockedText = plan === 'ended' ? 'פג תוקף המנוי שלך'
    : leftover() ? (plan === 'free' ? 'לא נותרו מספיק קרדיטים חינמיים לשאלה נוספת' : 'לא נותרו מספיק קרדיטים לשאלה נוספת')
    : usedUp() ? (plan === 'free' ? 'הקרדיטים החינמיים שלך נגמרו' : 'הקרדיטים במנוי שלך נגמרו')
    : 'אין מספיק קרדיטים לעומק החיפוש שנבחר';
  // a second, quieter line under the blocking message (drafts: the free diamonds ran out · the package ended)
  const blockedSub = plan === 'ended' ? (lostTopup ? `יתרת ההשלמה (${creditsText(lostTopup)}) נמחקה עם סיום המנוי.` : "להמשך השימוש בצ'אט יש לחדש את המנוי.")
    : plan === 'free' && usedUp() ? "להמשך השימוש בצ'אט ניתן לרכוש מנוי." : '';
  const warnAt = usedPct() >= 95 ? 95 : usedPct() >= 80 ? 80 : 0;
  let mode = '', text = '', close = null;
  if (pendingAsk) {
    // confirm: the message with two buttons, OK (sends) and cancel
    mode = 'confirm';
    text = `שאלה עם עד ${level.books} מקורות עולה ${level.diamonds} ${creditWord(level.diamonds)}. לשלוח?`;
    actions.append(
      noticeButton('שליחה', 'primary', () => { const q = pendingAsk; pendingAsk = null; sendQuestion(q); }),
      noticeButton('ביטול', '', () => { pendingAsk = null; replaceNext = false; updateNotice(); focusQuestion(); })
    );
  } else if ((balance < level.diamonds || plan === 'ended') && blockedDismissed !== blockedKey) {
    mode = 'blocked';
    text = blockedText;
    actions.append(storeButton());
    close = noticeClose(() => { blockedDismissed = blockedKey; updateNotice(); });
  } else if (plan === 'free' && balance >= level.diamonds && !freeDismissed) {
    // no package yet: the free credits (a soft notice, it can be closed)
    mode = 'free';
    text = `נוצלו ${usedPct()}% מהקרדיטים החינמיים`; // the same build as the other notices: the share used, and the count beside it
    actions.append(storeButton());
    close = noticeClose(() => { freeDismissed = true; updateNotice(); });
  } else if (balance >= level.diamonds && warnAt && getSettings().lowOn !== false && lowDismissed !== warnAt) {
    mode = 'low';
    text = `נוצלו ${usedPct()}% מהקרדיטים במנוי`; // the share USED: the same figure as the meter
    actions.append(storeButton());
    close = noticeClose(() => { lowDismissed = warnAt; updateNotice(); }); // closed at 80% comes back at 95%
  } else if (plan === 'active' && balance > 0 && daysLeft >= 0 && daysLeft <= 3 && expiryDismissed !== daysLeft) {
    // the package renews every month but the credits that are left are deleted: three days before the end, a reminder to use them
    mode = 'expiry';
    text = daysLeft === 3 ? 'נותרו לך שלושה ימים לניצול הקרדיטים החודשיים'
      : daysLeft === 2 ? 'נותרו לך יומיים לניצול הקרדיטים החודשיים'
      : daysLeft === 1 ? 'נותר לך יום אחד לניצול הקרדיטים החודשיים'
      : 'היום הוא היום האחרון לניצול הקרדיטים החודשיים';
    close = noticeClose(() => { expiryDismissed = daysLeft; updateNotice(); });
  }
  sendBlocked = balance < level.diamonds || plan === 'ended';
  renderCreditsLeft();
  // the notice was closed: the reason moves to a tooltip on the (disabled) arrow
  if (sendBlocked && !mode) sendButton.dataset.tip = blockedText; else delete sendButton.dataset.tip;
  notice.hidden = !mode;
  notice.parentElement.classList.toggle('has-notice', !!mode); // the card around notice + field takes the notice's frame
  notice.className = 'chat-notice' + (mode ? ' is-' + mode : '') + (mode === 'free' || mode === 'expiry' ? ' is-low' : ''); // free: the soft notice's look, in the accent
  { // the colour follows what is left: green (plenty) · yellow (half) · orange (80% used) · red (95%, or nothing / not enough for a question, or the package ended)
    const u = usedPct();
    if (mode === 'free' || mode === 'expiry') delete notice.dataset.tone; // the informational notices (free mode, the days left) keep the brand colour (gold)
    else notice.dataset.tone = mode === 'blocked' || u >= 95 ? 'red' : u >= 80 ? 'orange' : u >= 50 ? 'yellow' : 'green';
  }
  const main = el('div', 'chat-notice__main');
  const p = el('p', 'chat-notice__text', text);
  // how many credits are left, of how many: the icon first, only the figure that is left in bold ("80 / 2,000 קרדיטים"; "0 / 2,000" when none is left)
  const countLine = () => { const sub = el('span', 'chat-notice__sub chat-notice__sub--count credit-amount'); sub.insertAdjacentHTML('afterbegin', ico('coins', 24)); sub.append(el('strong', '', Math.max(0, balance).toLocaleString('en-US')), document.createTextNode(` / ${quota.toLocaleString('en-US')} ${isEn ? 'credits' : 'קרדיטים'}`)); return sub; };
  if (mode === 'blocked' && plan !== 'ended') p.append(countLine());
  if (mode === 'blocked' && blockedSub) p.append(el('span', 'chat-notice__sub', blockedSub));
  if (mode === 'low' || mode === 'expiry' || mode === 'free') p.append(countLine()); // the 80% / 95% notice
  main.append(p);
  { // Figma 1785:3853: [• text] ……… [לחנות ←][×] — and the confirm: [• text] ……… [שליחה][ביטול]
    if (close) actions.append(close);
    notice.replaceChildren(...(mode ? [main, actions] : []));
  }
  notice.parentElement.classList.toggle('is-out', mode === 'blocked'); // the row's gold light fades: it cannot send
  // finished (no credits left, or the package ended): the question field cannot be clicked or typed in, and the
  // scope tabs ("בכל הספרים" …) do not come up above it. A question typed before stays in the field.
  const finished = plan === 'ended' || usedUp();
  questionInput.disabled = finished;
  levelBtn.disabled = finished; // the depth cannot be chosen either
  if (finished && !levelMenu.hidden) closeLevelMenu();
  if (finished && document.activeElement === questionInput) questionInput.blur();
  questionInput.closest('.question-box')?.classList.toggle('is-finished', finished);
  syncQuestionBox();
}
updateNotice();

// ---- Back arrow (title chevron) and the X that closes the whole chat ----
document.querySelector('.chat-header__back').addEventListener('click', () => startNewChat());
// the home anchor (book + "שיחה עם הספרים"): always leads to the home screen of the chat
document.querySelector('.chat-home').addEventListener('click', () => { if (!document.querySelector('.chat-panel').classList.contains('is-new-chat')) startNewChat(); });
const chatPanel = document.querySelector('.chat-panel');
const fab = document.querySelector('.chat-tab');
const mini = document.querySelector('.chat-mini'); // the small glass tab on the right edge
// which way in is shown while the chat is closed: the corner button ("full") or the small side tab ("mini"); remembered in this browser
const ENTRY_KEY = 'otzar-chat-entry';
let entryMode = (() => { try { return localStorage.getItem(ENTRY_KEY) === 'mini' ? 'mini' : 'full'; } catch { return 'full'; } })();
const entry = () => (entryMode === 'mini' ? mini : fab);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !chatPanel.animate;
function arrive(el) { el.classList.remove('is-arriving', 'is-leaving'); void el.offsetWidth; el.classList.add('is-arriving'); } // a soft fade-in
function showEntry(soft = false) {
  const e = entry(), other = e === fab ? mini : fab;
  if (other.classList.contains('has-news')) { other.classList.remove('has-news'); e.classList.add('has-news'); }
  other.hidden = true;
  if (e.hidden) { e.hidden = false; if (soft) arrive(e); }
}
function closeChat(keepWork = false) { // keepWork: a click outside hides the chat but does not drop a question being answered
  if (!keepWork) stopThinking();
  historyView.hidden = true;
  document.querySelector('.settings-view').hidden = true;
  chatPanel.classList.add('is-closed');
  showEntry(true);
  document.dispatchEvent(new CustomEvent('otzar:close-chat')); // the program hides the panel; in this demo the panel just closes
}
document.querySelectorAll('.chat-close').forEach(b => b.addEventListener('click', () => closeChat()));
// in the history the X goes back to the chat (the way the back arrow does), it does not close the whole chat
$('.history-view .chat-close').addEventListener('click', e => { e.stopImmediatePropagation(); closeHistory(); }, true);
function openChat() {
  chatPanel.classList.remove('is-closed');
  for (const e of [fab, mini]) { e.classList.remove('has-news'); e.hidden = true; }
  document.dispatchEvent(new CustomEvent('otzar:open-chat'));
  if (panelBody.classList.contains('is-empty')) { questionInput.focus({ preventScroll: true }); typeTitle(true); } // the title types itself in each time the chat is opened on the home screen
  maybeConsent();
}
// "לפני שמתחילים": the chats are saved and reviewed by the Otzar team (the wording is the Otzar team's, as in the online chat). Shown when the chat is opened,
// until the person ticks "אל תציג הודעה זו שוב" and accepts. The program may keep this itself: it sends otzar:consent-state ({ accepted: true }) to skip it.
let consentGiven = false;
try { consentGiven = localStorage.getItem('otzar-chat-consent') === '1'; } catch {}
document.addEventListener('otzar:consent-state', e => { consentGiven = !!e.detail?.accepted; });
let consentEl = null;
function maybeConsent() {
  const params = new URLSearchParams(location.search);
  if (consentGiven || consentEl || EMBED || params.has('smoke') || params.get('consent') === '0') return;
  consentEl = el('div', 'chat-consent');
  consentEl.setAttribute('role', 'dialog');
  consentEl.setAttribute('aria-modal', 'true');
  consentEl.setAttribute('aria-label', 'לפני שמתחילים');
  const card = el('div', 'chat-consent__card');
  const remember = el('input'); remember.type = 'checkbox'; remember.id = 'chat-consent-remember';
  const rememberLabel = el('label', 'chat-consent__remember'); rememberLabel.htmlFor = 'chat-consent-remember';
  rememberLabel.append(remember, el('span', '', 'אל תציג הודעה זו שוב'));
  const ok = el('button', 'chat-consent__ok'); ok.type = 'button';
  ok.textContent = 'הבנתי, אפשר להתחיל';
  ok.addEventListener('click', () => {
    if (remember.checked) { consentGiven = true; try { localStorage.setItem('otzar-chat-consent', '1'); } catch {} }
    document.dispatchEvent(new CustomEvent('otzar:consent', { detail: { remember: remember.checked } }));
    consentEl?.remove(); consentEl = null;
    if (panelBody.classList.contains('is-empty')) questionInput.focus({ preventScroll: true });
  });
  card.append(
    el('h2', 'chat-consent__title', 'לפני שמתחילים'),
    el('p', 'chat-consent__text', "השיחות בצ'אט \"שיחה עם הספרים\" נשמרות ונבדקות על ידי צוות האוצר, כדי לשפר את איכות התשובות ולוודא שהשירות משמש למטרתו."),
    el('p', 'chat-consent__text', 'כל שימוש בלתי הולם, שימוש לרעה בשירות או שימוש שאינו תואם את מטרותיו, יביא לחסימת הגישה לשירות באופן מיידי וללא התראה מוקדמת.'),
    el('p', 'chat-consent__text', "אנא הימנעו מלכתוב בצ'אט פרטים אישיים או מידע רגיש."),
    rememberLabel, ok);
  consentEl.append(card);
  chatPanel.append(consentEl);
  ok.focus();
}
// how far one element is from another, in stage px (the stage is zoomed), and how much smaller: for the flights
function flight(from, to) {
  const z = parseFloat(getComputedStyle(document.querySelector('.stage')).zoom) || 1;
  const peek = el => { const hid = el.hidden; if (hid) { el.style.visibility = 'hidden'; el.hidden = false; } const r = el.getBoundingClientRect(); if (hid) { el.hidden = true; el.style.visibility = ''; } return r; };
  const t = peek(to), p = peek(from);
  return { dx: ((t.left + t.width / 2) - (p.left + p.width / 2)) / z, dy: ((t.top + t.height / 2) - (p.top + p.height / 2)) / z, s: Math.max(Math.min(t.width / p.width, 1), 0.04) };
}
// no flights: the window simply fades out (then done), and fades in when it opens; the way in fades in on its own (arrive)
function flyInto(el, target, ms, done) {
  if (calm()) return done();
  el.classList.add('is-flying');
  const anim = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out' });
  let over = false;
  const end = () => { if (over) return; over = true; done(); anim.cancel(); el.classList.remove('is-flying'); };
  anim.onfinish = end;
  setTimeout(end, 330); // frames can be held back (a hidden tab): it closes anyway
}
function growFrom(el) {
  if (calm()) return;
  const anim = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  setTimeout(() => anim.cancel(), 340);
}function landOn() {} // no landing effect
// the window's "—": into the chosen way in (it is there from the start, fading in, so the eye follows the window into it)
function minimizeChat() {
  const target = entry();
  showEntry(true);
  chatPanel.classList.add('is-leaving');
  flyInto(chatPanel, target, 520, () => { closeChat(true); chatPanel.classList.remove('is-leaving'); landOn(target); });
}
// opening from the button or the tab: the window grows out of it, which fades away
function openFrom(src) {
  if (plan === 'guest') return showSignIn(src); // not signed in to Otzar HaChochma: no chat, sign in first
  if (calm()) return openChat();
  openChat();
  src.hidden = false; src.classList.remove('is-arriving'); src.classList.add('is-leaving');
  setTimeout(() => { src.classList.remove('is-leaving'); if (!chatPanel.classList.contains('is-closed')) src.hidden = true; }, 420);
  growFrom(chatPanel);
}
// guest: a glass card over the way in — "sign in to Otzar HaChochma" (the program opens its sign-in; the demo signs in at once)
let signIn = null;
function closeSignIn() { signIn?.remove(); signIn = null; }
function showSignIn(src) {
  if (signIn) return closeSignIn();
  const stage = document.querySelector('.stage');
  const z = parseFloat(getComputedStyle(stage).zoom) || 1;
  signIn = el('div', 'chat-signin');
  signIn.setAttribute('role', 'dialog');
  signIn.setAttribute('aria-label', 'התחברות לאוצר החכמה');
  const text = el('div', 'chat-signin__text');
  text.append(el('p', 'chat-signin__title', 'שיחה עם הספרים'), el('p', 'chat-signin__sub', 'כדי להתחיל לשוחח עם הספרים, יש להתחבר לחשבון.'));
  const go = el('button', 'chat-signin__go');
  go.type = 'button';
  go.innerHTML = '<span>התחברות</span><svg class="ico ico--24" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6 3 12l6 6"/><path d="M3 12H22"/></svg>';
  go.addEventListener('click', () => { closeSignIn(); document.dispatchEvent(new CustomEvent('otzar:sign-in')); showToast('מעבר להתחברות לאוצר החכמה'); });
  const x = noticeClose(closeSignIn);
  x.classList.add('chat-signin__close');
  const actions = el('div', 'chat-signin__actions');
  actions.append(go);
  signIn.append(text, actions, x); // the X sits in the card's top-left corner
  stage.append(signIn);
  // above the button (corner) or beside the tab (side), in the stage's own (zoomed) pixels
  const sr = stage.getBoundingClientRect(), r = src.getBoundingClientRect();
  if (src === mini) {
    signIn.style.right = ((sr.right - r.left) / z + 8) + 'px';
    signIn.style.top = Math.max(8, (r.top - sr.top) / z - 8) + 'px';
  } else {
    signIn.style.left = ((r.left - sr.left) / z) + 'px';
    signIn.style.bottom = ((sr.bottom - r.top) / z + 8) + 'px';
  }
  go.focus();
}
document.addEventListener('click', e => { if (signIn && !e.target.closest('.chat-signin, .chat-tab, .chat-mini')) closeSignIn(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSignIn(); });
fab.addEventListener('click', e => { if (e.target.closest('.chat-entry-more')) return; openFrom(fab); });
mini.addEventListener('click', e => { if (e.target.closest('.chat-entry-more')) return; openFrom(mini); });
// the corner button ⇄ the side tab
function setEntryMode(mode) {
  closeEntryMenu?.();
  if (mode === entryMode) return;
  const from = entry();
  entryMode = mode;
  try { localStorage.setItem(ENTRY_KEY, mode); } catch {}
  const to = entry();
  if (!chatPanel.classList.contains('is-closed')) return; // the chat is open: the new way in shows when it is closed
  arrive(to); to.hidden = false;
  if (from.classList.contains('has-news')) { from.classList.remove('has-news'); to.classList.add('has-news'); }
  flyInto(from, to, 460, () => { from.hidden = true; landOn(to); });
}
// the "⋯" inside the corner button and inside the side tab: a small menu with the one choice that fits
let entryMenu = null;
function closeEntryMenu() { entryMenu?.remove(); entryMenu = null; document.querySelectorAll('.chat-entry-more[aria-expanded]').forEach(b => b.removeAttribute('aria-expanded')); }
function openEntryMenu(btn) {
  const onTab = !!btn.closest('.chat-mini');
  if (entryMenu) { const same = entryMenu.dataset.for === (onTab ? 'mini' : 'full'); closeEntryMenu(); if (same) return; }
  const stage = document.querySelector('.stage');
  const z = parseFloat(getComputedStyle(stage).zoom) || 1;
  const host = onTab ? mini : fab, r = host.getBoundingClientRect(), sr = stage.getBoundingClientRect();
  const menu = el('div', 'history-menu chat-entry-menu');
  menu.setAttribute('role', 'menu');
  menu.dataset.for = onTab ? 'mini' : 'full';
  const b = el('button', 'history-menu__item');
  b.type = 'button';
  b.setAttribute('role', 'menuitem');
  b.innerHTML = ico(onTab ? 'corner-up-right' : 'minimize', 24);
  b.append(onTab ? 'החזרת הכפתור לפינה' : 'הקטנה לצד המסך');
  b.addEventListener('click', () => { closeEntryMenu(); setEntryMode(onTab ? 'full' : 'mini'); });
  menu.append(b);
  stage.append(menu);
  // above the corner button (its right edge with the button's), to the left of the side tab (level with it)
  if (onTab) { menu.style.right = ((sr.right - r.left) / z + 8) + 'px'; menu.style.top = ((r.top - sr.top) / z) + 'px'; }
  else { menu.style.left = ((r.left - sr.left) / z) + 'px'; menu.style.bottom = ((sr.bottom - r.top) / z + 8) + 'px'; }
  btn.setAttribute('aria-expanded', 'true');
  entryMenu = menu;
  b.focus();
}
document.querySelectorAll('.chat-entry-more').forEach(btn => {
  btn.addEventListener('pointerdown', e => e.stopPropagation()); // not the start of a drag
  const go = () => setEntryMode(btn.closest('.chat-mini') ? 'full' : 'mini'); // one click does it: no menu
  btn.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); go(); });
  btn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); go(); } });
});
document.addEventListener('click', e => { if (entryMenu && !e.target.closest('.chat-entry-menu, .chat-entry-more')) closeEntryMenu(); });
document.addEventListener('keydown', e => { if (entryMenu && e.key === 'Escape') closeEntryMenu(); });
// the program starts with just the floating button; ?embed=1 (compare page) and ?open=1 start with the chat open
if (!EMBED && !new URLSearchParams(location.search).has('open')) { chatPanel.classList.add('is-closed'); showEntry(true); } else { fab.hidden = true; mini.hidden = true; }

// ?audit=1 — loads the design-system audit (see audit.js); run  await window.__audit()  in the console
if (new URLSearchParams(location.search).has('audit')) import('./audit.js');
// ---- Panel size ----
// Two modes. "docked" (default): over the book list of the program, its right column (452 wide), the full height.
// "small": a floating window at the bottom right (408×722), like a chat bubble that opened. The toggle in the header switches.
// Sizes are in design px (the stage is zoomed to the window width), so they fit every screen alike.
// The edges resize either mode (docked: left = width, bottom = height; small: left = width, top = height) and the size
// is remembered per mode. Double-click on an edge goes back to the default size of that mode; arrow keys also resize.
// The docked width is always 50% of the program's width, but never more than 800 and never less than MIN_W (design px; the demo's
// program is 1914 wide, so it is 800 there; in the real program, without the demo stage, the window's own width counts).
const MIN_W = 340, MAX_DEFAULT_W = 800;
const PROGRAM_W = () => (EMBED ? 1914 : 1914); // the width the panel is a half of (design px)
const defaultDockedW = () => Math.max(MIN_W, Math.min(Math.round(PROGRAM_W() / 2), MAX_DEFAULT_W));
const DEFAULTS = { docked: { w: defaultDockedW(), h: null }, small: { w: 408, h: 722 } }; // h null = the full height of the program
const MIN_H = 420, STEP = 16;
const SIZE_KEY = 'otzar-chat-size';
const stageEl = $('.stage');
let panelState = { mode: 'docked', docked: { ...DEFAULTS.docked }, small: { ...DEFAULTS.small } };
try {
  const s = JSON.parse(localStorage.getItem(SIZE_KEY));
  // the mode is not remembered: every opening starts docked over the book list; only the sizes are kept
  for (const m of ['docked', 'small']) if (s?.[m]) panelState[m] = { w: m === 'docked' ? DEFAULTS.docked.w : Number(s[m].w) || DEFAULTS[m].w, h: s[m].h ? Number(s[m].h) : DEFAULTS[m].h };
} catch {}
const stageZoom = () => window.innerWidth / 1914;
const stageHeight = () => window.innerHeight / stageZoom();
const maxW = () => 1914 - 320;
const clampW = w => Math.round(Math.min(Math.max(w, MIN_W), maxW()));
const clampH = v => Math.round(Math.min(Math.max(v, MIN_H), stageHeight() - 48));
const cur = () => panelState[panelState.mode];
const saveSize = () => { try { localStorage.setItem(SIZE_KEY, JSON.stringify(panelState)); } catch {} };
const EXPAND_SVG = ico('open-window', 24); // both states use the "open in new window" icon
const SHRINK_SVG = ico('minimize', 24); // "small window": the arrows point inward
function layoutPanel() {
  if (EMBED) return;
  const small = panelState.mode === 'small';
  stageEl.style.height = stageHeight() + 'px'; // the program fills the window: 100% height is the window's
  chatPanel.classList.toggle('is-small', small);
  const c = cur();
  chatPanel.style.setProperty('--chat-w', clampW(c.w) + 'px');
  // more air on all four sides as the panel gets wider: 0 up to 452, then 7% of the extra width, at most 28px
  chatPanel.style.setProperty('--chat-extra', Math.round(Math.min(28, Math.max(0, (clampW(c.w) - 452) * 0.07))) + 'px');
  if (c.h) chatPanel.style.setProperty('--chat-h', clampH(c.h) + 'px'); else chatPanel.style.removeProperty('--chat-h');
  const label = small ? 'הרחבה לגובה מלא' : 'חלונית קטנה';
  sizeToggle.innerHTML = small ? EXPAND_SVG : SHRINK_SVG;
  sizeToggle.setAttribute('aria-label', label);
  sizeToggle.dataset.tip = label;
}
const sizeToggle = $('.chat-size-toggle');
function toggleWindowSize() { panelState.mode = panelState.mode === 'small' ? 'docked' : 'small'; layoutPanel(); saveSize(); }
sizeToggle.addEventListener('click', toggleWindowSize);
function resizeHandle(kind, label) {
  const h = el('div', `panel-resize panel-resize--${kind}`);
  h.tabIndex = 0;
  h.setAttribute('role', 'separator');
  h.setAttribute('aria-label', label);
  // the height edge is at the bottom when docked (the panel hangs from the top) and at the top when small (it sits on the bottom)
  const vsign = () => (panelState.mode === 'small' ? -1 : 1);
  const setW = w => { cur().w = clampW(w); };
  const setH = v => { cur().h = clampH(v); };
  h.addEventListener('pointerdown', e => {
    e.preventDefault();
    h.setPointerCapture(e.pointerId);
    h.classList.add('is-dragging');
    document.body.classList.add('is-resizing');
    const start = { x: e.clientX, y: e.clientY, w: chatPanel.offsetWidth, h: chatPanel.offsetHeight, z: stageZoom() };
    const move = ev => {
      if (kind !== 'h') setW(start.w + (start.x - ev.clientX) / start.z); // the panel hangs from the right edge: dragging left widens
      if (kind !== 'w') setH(start.h + vsign() * (ev.clientY - start.y) / start.z);
      layoutPanel();
    };
    const up = () => {
      h.classList.remove('is-dragging');
      document.body.classList.remove('is-resizing');
      h.removeEventListener('pointermove', move);
      h.removeEventListener('pointerup', up);
      h.removeEventListener('pointercancel', up);
      saveSize();
    };
    h.addEventListener('pointermove', move);
    h.addEventListener('pointerup', up);
    h.addEventListener('pointercancel', up);
  });
  h.addEventListener('dblclick', () => {
    const d = DEFAULTS[panelState.mode];
    if (kind !== 'h') cur().w = d.w;
    if (kind !== 'w') cur().h = d.h;
    layoutPanel(); saveSize();
  });
  h.addEventListener('keydown', e => {
    const d = { ArrowLeft: -STEP, ArrowRight: STEP, ArrowUp: -STEP, ArrowDown: STEP }[e.key];
    if (d === undefined) return;
    e.preventDefault();
    if (kind !== 'h' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) setW(chatPanel.offsetWidth - d); // left widens, as with the mouse
    if (kind !== 'w' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) setH(chatPanel.offsetHeight + vsign() * d);
    layoutPanel(); saveSize();
  });
  return h;
}
if (!EMBED) {
  chatPanel.append(resizeHandle('w', 'שינוי רוחב החלונית'), resizeHandle('h', 'שינוי גובה החלונית'), resizeHandle('wh', 'שינוי רוחב וגובה החלונית'));
  window.addEventListener('resize', layoutPanel);
  layoutPanel();
} else sizeToggle.hidden = true; // the embedded panel has a fixed size

// ---- A click outside the chat closes it (the chat button, the citation preview and the toast do not count as outside) ----
document.addEventListener('pointerdown', e => {
  if (EMBED || chatPanel.classList.contains('is-closed') || !(e.target instanceof Element)) return;
  if (e.target.closest('.chat-panel, .chat-tab, .cite-preview, .toast, .dock-edge')) return;
  if (chatPanel.classList.contains('is-docked') && !chatPanel.classList.contains('is-minimized')) return; // docked beside the program: working in the program does not close it
  closeChat(true);
});

// ---- The ⋮ menu in the header (Figma 164:212): search in the chat, delete the chat, history ----
const DELETE_SVG = ico('trash', 24);
const HISTORY_SVG = ico('history', 24);
let headerMenu = null;
function closeHeaderMenu(refocus = false) {
  if (!headerMenu) return;
  headerMenu.remove();
  headerMenu = null;
  historyBtn.setAttribute('aria-expanded', 'false');
  if (refocus) historyBtn.focus();
}
function openHeaderMenu() {
  closeHeaderMenu();
  const noChat = chatPanel.classList.contains('is-new-chat'); // nothing to search or delete on the home screen
  const menu = el('div', 'history-menu chat-header__menu');
  menu.setAttribute('role', 'menu');
  const item = (label, icon, run, disabled = false) => {
    const b = el('button', 'history-menu__item');
    b.insertAdjacentHTML('beforeend', icon);
    b.append(el('span', null, label));
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.disabled = disabled;
    b.addEventListener('click', () => { closeHeaderMenu(); run(); });
    return b;
  };
  menu.append(...(noChat ? [item('היסטוריה', HISTORY_SVG, openHistory)] : [item('חיפוש בצ’אט', SEARCH_SVG, openChatFind), item('מחיקת השיחה', DELETE_SVG, deleteCurrentChat), el('div', 'history-menu__sep'), entryMode === 'mini' ? item('הצגת הכפתור בפינה', ico('corner-up-right', 24), () => { setEntryMode('full'); showToast('הכפתור יחזור לפינה כשתסגרו את הצ׳אט'); }) : item('הקטנת הכפתור לצד', ico('minimize', 24), () => { setEntryMode('mini'); showToast('כשתסגרו את הצ׳אט, הכפתור יהיה לשונית קטנה בצד'); })]));
  $('.chat-header__actions').append(menu);
  headerMenu = menu;
  historyBtn.setAttribute('aria-expanded', 'true');
  menu.querySelector('button:not(:disabled)')?.focus();
}
historyBtn.addEventListener('click', () => (headerMenu ? closeHeaderMenu() : openHeaderMenu()));
$('.chat-new-btn').addEventListener('click', startNewChat);
$('.question-box__new').addEventListener('click', startNewChat); // the same, next to the question field (shown once there is a chat) // the orange plus in the header, not in the menu
const histBtn = $('.chat-history-btn');
histBtn.innerHTML = ico('history', 24);
histBtn.addEventListener('click', openHistory);
document.addEventListener('click', e => { if (headerMenu && !e.target.closest('.chat-header__menu, .chat-more')) closeHeaderMenu(); });
document.addEventListener('keydown', e => {
  if (!headerMenu) return;
  if (e.key === 'Escape') { e.stopPropagation(); closeHeaderMenu(true); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const items = [...headerMenu.querySelectorAll('button:not(:disabled)')];
    const i = items.indexOf(document.activeElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  }
}, true);

function startNewChat() {
  askId++; stopThinking(); newConversation(); showEmpty(); focusQuestion(); }
// delete the open chat (the history item with the marker, if there is one) and go back to the home screen
function deleteCurrentChat() {
  const idx = HISTORY.findIndex(x => x.id === getConversation());
  const gone = idx >= 0 ? HISTORY.splice(idx, 1)[0] : null;
  if (gone) saveHistory();
  document.dispatchEvent(new CustomEvent('otzar:delete-chat', { detail: { id: gone?.id } }));
  askId++; stopThinking(); newConversation(); showEmpty();
  showToast('השיחה נמחקה');
}

// search inside the open chat: the matches are highlighted (CSS Custom Highlight API), Enter / the arrows go to the next one
let findBar = null;
function closeChatFind() {
  findBar?.remove();
  findBar = null;
  CSS.highlights?.delete('chat-find');
  CSS.highlights?.delete('chat-find-now');
}
function openChatFind() {
  if (findBar) { findBar.querySelector('input').focus(); return; }
  const bar = el('div', 'chat-find');
  bar.setAttribute('role', 'search');
  const input = el('input', 'chat-find__input');
  input.type = 'search';
  input.placeholder = 'חיפוש בצ’אט';
  input.setAttribute('aria-label', 'חיפוש בצ’אט');
  const count = el('span', 'chat-find__count ui-caption');
  const mk = (cls, label, d) => { const b = el('button', 'icon-btn ' + cls); b.type = 'button'; b.setAttribute('aria-label', label); b.innerHTML = ico(d, 24); return b; };
  const next = mk('chat-find__next', 'התוצאה הבאה', 'chevron-down');
  const prev = mk('chat-find__prev', 'התוצאה הקודמת', 'chevron-up');
  const close = mk('chat-find__close', 'סגירת החיפוש', 'close');
  bar.append(input, count, prev, next, close);
  $('.chat-header').after(bar);
  findBar = bar;
  let ranges = [], at = 0;
  const show = () => {
    if (!CSS.highlights || !ranges.length) { CSS.highlights?.delete('chat-find'); CSS.highlights?.delete('chat-find-now'); count.textContent = input.value.trim() ? 'אין תוצאות' : ''; return; }
    CSS.highlights.set('chat-find', new Highlight(...ranges));
    CSS.highlights.set('chat-find-now', new Highlight(ranges[at]));
    count.textContent = `${at + 1} מתוך ${ranges.length}`;
    ranges[at].startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'instant' });
  };
  const search = () => {
    ranges = [];
    const q = input.value.trim().toLowerCase();
    if (q) for (const root of [$('.question__bubble'), $('.answer')]) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const t = n.nodeValue.toLowerCase();
        for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) { const r = new Range(); r.setStart(n, i); r.setEnd(n, i + q.length); ranges.push(r); }
      }
    }
    at = 0;
    show();
  };
  const step = d => { if (!ranges.length) return; at = (at + d + ranges.length) % ranges.length; show(); };
  input.addEventListener('input', search);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
    if (e.key === 'Escape') { e.stopPropagation(); closeChatFind(); }
  });
  next.addEventListener('click', () => step(1));
  prev.addEventListener('click', () => step(-1));
  close.addEventListener('click', closeChatFind);
  input.focus();
}

// ---- Selecting text in an answer: a small "copy" bar floats over the selection, the selection is the chat's own colour, and the copied text is clean ----
// (no book names from the source badges, one line break between paragraphs). Passages quoted from the books are not in the answer text, so they stay uncopyable.
{
  const bar = el('div', 'sel-bar');
  bar.setAttribute('role', 'toolbar');
  bar.hidden = true;
  const copyBtn = el('button', 'sel-bar__copy');
  copyBtn.type = 'button';
  copyBtn.insertAdjacentHTML('beforeend', ico('copy', 16));
  copyBtn.append(el('span', null, 'העתק'));
  bar.append(copyBtn);
  $('.chat-panel').append(bar);

  const answerOf = node => (node?.nodeType === 1 ? node : node?.parentElement)?.closest('.answer');
  const selectedRange = () => {
    const sel = getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0);
    if (!answerOf(range.commonAncestorContainer) || $('.chat-panel').classList.contains('is-editing')) return null;
    return range;
  };
  const cleanText = range => {
    const box = document.createElement('div');
    box.append(range.cloneContents());
    box.querySelectorAll('.cite').forEach(n => n.remove());
    box.querySelectorAll('p, li, h2, h3, h4, blockquote, tr').forEach(n => n.after('\n'));
    return box.textContent.replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  };
  const hide = () => { bar.hidden = true; };
  const place = () => {
    const range = selectedRange();
    if (!range) return hide();
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) return hide();
    const panel = $('.chat-panel'), zoom = parseFloat($('.stage').style.zoom) || 1, p = panel.getBoundingClientRect();
    bar.hidden = false;
    const w = bar.offsetWidth, h = bar.offsetHeight;
    const cx = (rect.left + rect.right) / 2 - p.left, top = rect.top - p.top;
    let x = Math.min(Math.max(cx / zoom - w / 2, 8), panel.clientWidth - w - 8);
    let y = top / zoom - h - 6;
    if (y < 8) y = (rect.bottom - p.top) / zoom + 6; // no room above (under the header): it goes under the selection
    bar.style.left = x + 'px';
    bar.style.top = y + 'px';
  };
  document.addEventListener('mouseup', () => setTimeout(place, 0));
  document.addEventListener('keyup', e => { if (e.shiftKey || /^Arrow/.test(e.key)) setTimeout(place, 0); });
  document.addEventListener('selectionchange', () => { if (!selectedRange()) hide(); });
  $('.panel-body').addEventListener('scroll', hide, { passive: true });
  bar.addEventListener('mousedown', e => e.preventDefault()); // pressing the bar must not drop the selection
  copyBtn.addEventListener('click', async () => {
    const range = selectedRange();
    if (!range) return hide();
    const text = cleanText(range);
    try { await navigator.clipboard.writeText(text); showToast('הועתק'); } catch { showToast('ההעתקה לא הצליחה'); }
    hide();
  });
  // Ctrl+C / the context menu inside an answer copies the same clean text
  document.addEventListener('copy', e => {
    const range = selectedRange();
    if (!range) return;
    e.clipboardData.setData('text/plain', cleanText(range));
    e.preventDefault();
  });
}

// ---- the pop-up window: drag it by its header, resize it from its corner, minimize it to a bar; once it is moved, resized or minimized the program behind it is no longer dimmed ----
(() => {
  if (document.documentElement.classList.contains('embed')) return;
  const panel = document.querySelector('.chat-panel'), stage = document.querySelector('.stage');
  const head = panel.querySelector(':scope > .chat-header');
  if (!panel || !stage || !head) return;
  const zoom = () => parseFloat(getComputedStyle(stage).zoom) || 1;
  let drag = null;
  head.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button, a, input, textarea, [role="menu"]')) return;
    const z = zoom(), r = panel.getBoundingClientRect(), s = stage.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, left: (r.left - s.left) / z, top: (r.top - s.top) / z, moved: false, docked: panel.classList.contains('is-docked'), stageRight: s.right };
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener('pointermove', e => {
    if (!drag) return;
    const z = zoom(), dx = (e.clientX - drag.x) / z, dy = (e.clientY - drag.y) / z;
    if (!drag.moved && Math.hypot(dx, dy) < (drag.docked ? 8 : 4)) return; // a click on the header is not a move
    if (drag.docked) { // pulled away from the side: it becomes a floating window again, held by the same spot of its header
      drag.docked = false;
      panel.__dock?.undock();
      const s = stage.getBoundingClientRect(), w = panel.offsetWidth;
      drag.x = e.clientX; drag.y = e.clientY;
      drag.left = (e.clientX - s.left) / z - w / 2;
      drag.top = Math.max((e.clientY - s.top) / z - 20, 0);
      drag.moved = true;
    }
    drag.moved = true;
    panel.__dock?.hint((drag.stageRight - e.clientX) / z < 56); // near the right edge: show where it will stick
    const maxL = stage.offsetWidth - panel.offsetWidth, maxT = stage.offsetHeight - 48;
    panel.style.setProperty('--pop-left', Math.round(Math.min(Math.max(drag.left + dx, 0), Math.max(maxL, 0))) + 'px');
    panel.style.setProperty('--pop-top', Math.round(Math.min(Math.max(drag.top + dy, 0), maxT)) + 'px');
    panel.classList.add('is-moved');
  });
  const end = () => {
    if (drag?.moved && panel.__dock?.hinting) panel.__dock.dock(); // let go at the right edge: it sticks to the program's right side
    panel.__dock?.hint(false);
    drag = null;
  };
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);
  // double-click on the header: back to the middle, at the original size (and the backdrop returns)
  head.addEventListener('dblclick', e => {
    if (e.target.closest('button')) return;
    panel.__dock?.undock();
    panel.classList.remove('is-moved', 'is-minimized');
    panel.style.width = panel.style.height = '';
    syncMin();
  });
  // resized from its corner (the browser writes the new size inline): it is no longer the centred, dimmed pop-up
  new ResizeObserver(() => {
    if (!(panel.style.width || panel.style.height) || panel.classList.contains('is-moved')) return;
    const z = zoom(), r = panel.getBoundingClientRect(), s = stage.getBoundingClientRect(); // keep it exactly where it is now (it was centred) before it becomes a free window
    panel.style.setProperty('--pop-left', Math.round((r.left - s.left) / z) + 'px');
    panel.style.setProperty('--pop-top', Math.round((r.top - s.top) / z) + 'px');
    panel.classList.add('is-moved');
  }).observe(panel);
  // minimize: the window folds down to its header bar; the same button opens it again
  const actions = head.querySelector('.chat-header__actions');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'icon-btn chat-minimize';
  btn.innerHTML = '<svg class="ico ico--24" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>';
  const syncMin = () => {
    const m = panel.classList.contains('is-minimized');
    btn.dataset.tip = m ? 'הגדלה' : 'מזעור';
    btn.setAttribute('aria-label', btn.dataset.tip);
    btn.innerHTML = m
      ? '<svg class="ico ico--24" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v14H5z"/></svg>'
      : '<svg class="ico ico--24" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>';
  };
  btn.addEventListener('click', () => { panel.classList.remove('is-minimized'); minimizeChat(); });
  actions.insertBefore(btn, actions.querySelector('.chat-close'));
  syncMin();
})();

// ---- the pop-up: enlarge to fill the program / back to its own size ----
(() => {
  if (document.documentElement.classList.contains('embed')) return;
  const panel = document.querySelector('.chat-panel');
  const actions = panel?.querySelector(':scope > .chat-header .chat-header__actions');
  if (!actions) return;
  const ICON_MAX = ico('open-window', 24);
  const ICON_RESTORE = ico('minimize', 24);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'icon-btn chat-maximize';
  const sync = () => {
    const on = panel.classList.contains('is-small');
    btn.dataset.tip = on ? 'הגדלה לחלון' : 'הקטנה לצד'; // the pop-up is the large state; the small one is the chat docked at the side
    btn.setAttribute('aria-label', btn.dataset.tip);
    btn.innerHTML = on ? ICON_MAX : ICON_RESTORE;
  };
  // the small state: a chat-sized window at the bottom right, like a mail compose window; it is an ordinary moved window,
  // so it can be dragged and resized like the pop-up. "הגדלה לחלון" puts the pop-up back where it was.
  const stage = document.querySelector('.stage');
  let popupWas = null;
  const toSmall = () => {
    popupWas = { moved: panel.classList.contains('is-moved'), left: panel.style.getPropertyValue('--pop-left'), top: panel.style.getPropertyValue('--pop-top'), w: panel.style.width, h: panel.style.height };
    const W = stage?.offsetWidth ?? 1914, H = stage?.offsetHeight ?? 900;
    const w = 420, h = Math.min(640, H - 72);
    panel.style.width = w + 'px';
    panel.style.height = h + 'px';
    panel.style.setProperty('--pop-left', (W - w - 24) + 'px');
    panel.style.setProperty('--pop-top', (H - h) + 'px');
    panel.classList.add('is-moved', 'is-small');
  };
  const toPopup = () => {
    panel.classList.remove('is-small');
    const p = { moved: false, left: '', top: '', w: '', h: '' }; // back to the pop-up at its default size and place (not where it was before shrinking)
    panel.classList.toggle('is-moved', p.moved);
    panel.style.setProperty('--pop-left', p.left);
    panel.style.setProperty('--pop-top', p.top);
    panel.style.width = p.w;
    panel.style.height = p.h;
  };
  btn.addEventListener('click', () => {
    panel.classList.remove('is-minimized', 'is-maximized');
    if (panel.classList.contains('is-small')) toPopup(); else toSmall();
    sync();
    document.querySelector('.chat-minimize')?.dispatchEvent(new Event('sync-label'));
  });
  actions.insertBefore(btn, actions.querySelector('.chat-minimize') ?? actions.querySelector('.chat-close')); // order: enlarge, minimize, X (minimize right beside the X)
  btn.addEventListener('sync-label', sync);
  sync();
  // minimizing takes it out of "enlarged"
  document.querySelector('.chat-minimize')?.addEventListener('click', () => sync());
})();

// ---- docking: drag the window to the right edge and let go; it sticks to the program's right side and pushes the program aside.
//      Its inner edge resizes it (double-click: back to the default width); pulling the header away makes it a floating window again ----
(() => {
  if (document.documentElement.classList.contains('embed')) return;
  const panel = document.querySelector('.chat-panel'), stage = document.querySelector('.stage');
  if (!panel || !stage) return;
  const MIN_W = 360, MAX_W = 900, DEF_W = 460; // design px
  let w = DEF_W, hinting = false;
  const zone = document.createElement('div'); // where it will stick: shown at once, with no text, as soon as the window is dragged to the right edge
  zone.className = 'dock-zone'; zone.hidden = true; zone.setAttribute('aria-hidden', 'true');
  const edge = document.createElement('div'); // the inner edge: drag to change the docked width (it sits outside the window, so it never covers the window's scrollbar)
  edge.className = 'dock-edge'; edge.setAttribute('role', 'separator'); edge.setAttribute('aria-orientation', 'vertical');
  edge.setAttribute('aria-label', isEn ? 'Resize the docked chat' : 'שינוי רוחב הצ\'אט');
  stage.append(zone, edge);
  const setW = v => { w = Math.round(Math.min(Math.max(v, MIN_W), MAX_W)); stage.style.setProperty('--dock-w', w + 'px'); };
  setW(w);
  const zoom = () => parseFloat(getComputedStyle(stage).zoom) || 1;
  panel.__dock = {
    get hinting() { return hinting; },
    get width() { return w; },
    hint(on) { hinting = on; zone.hidden = !on; }, // near the right edge: the sign shows at once (letting go docks it)
    dock(width) {
      if (width) setW(width);
      panel.classList.remove('is-maximized', 'is-small', 'is-minimized');
      panel.classList.add('is-moved', 'is-docked');
      document.querySelector('.chat-maximize')?.dispatchEvent(new Event('sync-label'));
      hinting = false; zone.hidden = true;
    },
    undock() { panel.classList.remove('is-docked'); },
  };
  let d = null;
  edge.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    d = { x: e.clientX, w };
    edge.setPointerCapture(e.pointerId);
    edge.classList.add('is-dragging'); document.body.classList.add('is-resizing');
    e.preventDefault();
  });
  edge.addEventListener('pointermove', e => { if (d) setW(d.w + (d.x - e.clientX) / zoom()); }); // moving left makes it wider
  const done = () => { d = null; edge.classList.remove('is-dragging'); document.body.classList.remove('is-resizing'); };
  edge.addEventListener('pointerup', done);
  edge.addEventListener('pointercancel', done);
  edge.addEventListener('dblclick', () => setW(DEF_W));
})();

// ---- the pop-up remembers where it was, its size and whether it was enlarged (in this browser only), and comes back the same after a refresh ----
(() => {
  if (document.documentElement.classList.contains('embed')) return;
  const panel = document.querySelector('.chat-panel'), stage = document.querySelector('.stage');
  if (!panel) return;
  const KEY = 'otzar-chat-popup';
  // while developing locally (localhost) every refresh starts again as the centred pop-up, so it can be checked; on the real site it remembers
  const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol === 'file:';
  let s = null;
  if (!LOCAL) { try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { s = null; } }
  if (s) {
    const left = parseFloat(s.left), top = parseFloat(s.top);
    const fits = !s.moved || (left >= 0 && left < (stage?.offsetWidth ?? 1914) - 120 && top >= 0 && top < (stage?.offsetHeight ?? 900) - 48); // a window that would land off the screen starts in the middle again
    if (s.moved && fits) {
      panel.classList.add('is-moved');
      panel.style.setProperty('--pop-left', s.left);
      panel.style.setProperty('--pop-top', s.top);
    }
    if (fits && s.w) panel.style.width = s.w;
    if (fits && s.h) panel.style.height = s.h;
    if (s.max) document.querySelector('.chat-maximize')?.click(); // through the button, so its icon and label follow
    if (fits && s.small) { panel.classList.add('is-small'); document.querySelector('.chat-maximize')?.dispatchEvent(new Event('sync-label')); } // the small window comes back small
    if (s.docked) panel.__dock?.dock(Number(s.dockW) || 0); // it comes back stuck to the right side
  }
  const save = () => {
    const st = {
      moved: panel.classList.contains('is-moved'),
      left: panel.style.getPropertyValue('--pop-left'),
      top: panel.style.getPropertyValue('--pop-top'),
      w: panel.style.width, h: panel.style.height,
      max: panel.classList.contains('is-maximized'),
      small: panel.classList.contains('is-small'),
      docked: panel.classList.contains('is-docked'),
      dockW: panel.__dock?.width,
    };
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {}
  };
  new MutationObserver(save).observe(panel, { attributes: true, attributeFilter: ['class', 'style'] });
  new MutationObserver(save).observe(stage, { attributes: true, attributeFilter: ['style'] }); // the docked width
})();

// ---- the open-chat button can be dragged anywhere on the program; it stays where it was put (this browser), and a drag does not open the chat ----
(() => {
  if (document.documentElement.classList.contains('embed')) return;
  const tab = document.querySelector('.chat-tab'), stage = document.querySelector('.stage');
  if (!tab || !stage) return;
  const KEY = 'otzar-chat-launcher';
  const zoom = () => parseFloat(getComputedStyle(stage).zoom) || 1;
  const place = (l, t) => { tab.style.left = l + 'px'; tab.style.top = t + 'px'; tab.style.right = 'auto'; tab.style.bottom = 'auto'; };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.l >= 0 && s.t >= 0 && s.l < stage.offsetWidth - 60 && s.t < stage.offsetHeight - 40) place(s.l, s.t);
  } catch {}
  let d = null, justDragged = false;
  tab.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const z = zoom(), r = tab.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    d = { x: e.clientX, y: e.clientY, l: (r.left - sr.left) / z, t: (r.top - sr.top) / z, moved: false };
    tab.setPointerCapture(e.pointerId);
  });
  tab.addEventListener('pointermove', e => {
    if (!d) return;
    const z = zoom(), dx = (e.clientX - d.x) / z, dy = (e.clientY - d.y) / z;
    if (!d.moved && Math.hypot(dx, dy) < 5) return; // a small wobble is still a click
    d.moved = true;
    tab.classList.add('is-dragging');
    d.cl = Math.min(Math.max(d.l + dx, 0), stage.offsetWidth - tab.offsetWidth);
    d.ct = Math.min(Math.max(d.t + dy, 0), stage.offsetHeight - tab.offsetHeight);
    place(d.cl, d.ct);
  });
  const end = () => {
    if (d?.moved) {
      justDragged = true;
      setTimeout(() => { justDragged = false; }, 0);
      try { localStorage.setItem(KEY, JSON.stringify({ l: Math.round(d.cl), t: Math.round(d.ct) })); } catch {}
    }
    tab.classList.remove('is-dragging');
    d = null;
  };
  tab.addEventListener('pointerup', end);
  tab.addEventListener('pointercancel', end);
  tab.addEventListener('click', e => { if (justDragged) { e.stopImmediatePropagation(); e.preventDefault(); } }, true); // the drag's own click does not open the chat
})();

// ---- the minimized side tab can be dragged up and down the whole right edge; the place is remembered (in this browser only) ----
(() => {
  if (document.documentElement.classList.contains('embed')) return;
  const tab = document.querySelector('.chat-mini'), dock = document.querySelector('.chat-mini-dock'), stage = document.querySelector('.stage');
  if (!tab || !dock || !stage) return;
  const KEY = 'otzar-chat-mini';
  const zoom = () => parseFloat(getComputedStyle(stage).zoom) || 1;
  const place = t => { dock.style.top = t + 'px'; };
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.t >= 0 && s.t < stage.offsetHeight - 80) place(s.t); } catch {}
  let d = null, justDragged = false;
  tab.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const z = zoom(), r = tab.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    d = { y: e.clientY, t: (r.top - sr.top) / z, moved: false };
    tab.setPointerCapture(e.pointerId);
  });
  tab.addEventListener('pointermove', e => {
    if (!d) return;
    const dy = (e.clientY - d.y) / zoom();
    if (!d.moved && Math.abs(dy) < 5) return; // a small wobble is still a click
    d.moved = true;
    tab.classList.add('is-dragging');
    d.ct = Math.min(Math.max(d.t + dy, 0), stage.offsetHeight - tab.offsetHeight);
    place(d.ct);
  });
  const end = () => {
    if (d?.moved) {
      justDragged = true;
      setTimeout(() => { justDragged = false; }, 0);
      try { localStorage.setItem(KEY, JSON.stringify({ t: Math.round(d.ct) })); } catch {}
    }
    tab.classList.remove('is-dragging');
    d = null;
  };
  tab.addEventListener('pointerup', end);
  tab.addEventListener('pointercancel', end);
  tab.addEventListener('click', e => { if (justDragged) { e.stopImmediatePropagation(); e.preventDefault(); } }, true); // the drag's own click does not open the chat
})();

// ---- star dust around the open-chat button's book, the same "fairy dust" as the AI chip in the program's search bar (prototypes/app.html):
// small four-pointed stars in several colours drift out from the edges, turn, change hue and fade, each with a short fading trail ----
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const icon of document.querySelectorAll('.chat-tab__icon, .chat-mini__icon')) { // the open-chat button and the minimized side tab
  const COLORS = ['#ffcf4a', '#ff7ac8', '#a98bff', '#5fd4ff', '#7dffb2', '#ffa24a', '#ff6b8b', '#c7ff5c'];
  // [left %, top %, size px, dx px, dy px, duration s, delay s] — from the edges outward
  const P = [
    [49, -10, 6, 1, -8, 2.51, 1.22], [8, 110, 4, 9, 14, 2.26, 1.88], [-6, 66, 4, -9, 0, 2.88, 0.38], [106, 56, 5, 16, -5, 3.30, 2.33],
    [12, -10, 4, -1, -19, 2.47, 1.32], [67, 110, 6, -5, 8, 2.51, 0.56], [-6, 55, 7, -13, -6, 2.36, 0.84], [106, 8, 6, 23, -4, 2.55, 0.57],
    [60, -10, 5, -2, -17, 2.02, 0.54], [45, 110, 6, -10, 7, 2.89, 1.55], [-6, 96, 4, -13, -1, 2.50, 2.01],
  ];
  const dust = document.createElement('span');
  dust.className = 'aidust';
  dust.setAttribute('aria-hidden', 'true');
  const side = icon.classList.contains('chat-mini__icon'); // the side tab is at the screen's right edge: all the dust drifts out to the left, into view
  P.forEach(([l0, t, s, dx0, dy, dur, del], n) => {
    const l = side && l0 > 50 ? 100 - l0 : l0, dx = side ? -Math.abs(dx0) - 4 : dx0;
    const base = `left:${l}%;top:${t}%;--s:${s}px;--c:${COLORS[n % COLORS.length]};--dx:${dx}px;--dy:${dy}px;--t:${dur}s;--d:${del}s`;
    [['', ''], [' tr', ';--k:.5;--z:.8;--lag:.12s'], [' tr', ';--k:.28;--z:.62;--lag:.24s'], [' tr', ';--k:.14;--z:.46;--lag:.36s']].forEach(([cls, extra]) => {
      const i = document.createElement('i');
      i.className = 'st' + cls;
      i.setAttribute('style', base + extra);
      dust.append(i);
    });
  });
  icon.append(dust);
  }
})();

// ---- clear signs that the pop-up can be moved and resized: a grip bar at the top of the header, a grip in the resize corner,
// and, the first time the chat is opened in this browser, a short note that says so ----
(() => {
  if (document.documentElement.classList.contains('embed')) return;
  const panel = document.querySelector('.chat-panel');
  const head = panel?.querySelector(':scope > .chat-header');
  if (!head) return;
  const grip = document.createElement('span');
  grip.className = 'pop-grip';
  grip.setAttribute('aria-hidden', 'true');
  head.setAttribute('title', 'גררו כדי להזיז את החלון · לחיצה כפולה מחזירה למרכז');
  head.prepend(grip);
  const corner = document.createElement('span');
  corner.className = 'pop-corner';
  corner.setAttribute('aria-hidden', 'true');
  corner.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M19 4L4 19" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 10.6666L10.6666 19" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/><path d="M18.9999 16.5001L16.4999 19.0001" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  panel.append(corner);
  document.querySelector('.chat-tab')?.addEventListener('click', () => {
    let seen = false;
    try { seen = localStorage.getItem('otzar-chat-popup-hint') === '1'; } catch {}
    if (seen) return;
    setTimeout(() => {
      showToast('אפשר להזיז את החלון בגרירת הכותרת, ולשנות את גודלו מהפינה התחתונה');
      try { localStorage.setItem('otzar-chat-popup-hint', '1'); } catch {}
    }, 700);
  });
})();

// ---- the pop-up resizes from every side and every corner (eight handles), not only from one corner ----
(() => {
  if (document.documentElement.classList.contains('embed')) return;
  const panel = document.querySelector('.chat-panel'), stage = document.querySelector('.stage');
  if (!panel || !stage) return;
  const zoom = () => parseFloat(getComputedStyle(stage).zoom) || 1;
  const MIN_W = 360, MIN_H = 420;
  ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach(dir => {
    const h = document.createElement('span');
    h.className = 'pop-edge pop-edge--' + dir;
    h.setAttribute('aria-hidden', 'true');
    panel.append(h);
    h.addEventListener('pointerdown', e => {
      if (e.button !== 0 || panel.classList.contains('is-maximized') || panel.classList.contains('is-minimized')) return;
      e.preventDefault();
      e.stopPropagation();
      const z = zoom(), r = panel.getBoundingClientRect(), s = stage.getBoundingClientRect();
      const st = { x: e.clientX, y: e.clientY, l: (r.left - s.left) / z, t: (r.top - s.top) / z, w: r.width / z, h: r.height / z };
      h.setPointerCapture(e.pointerId);
      document.body.classList.add('is-resizing');
      const move = ev => {
        const dx = (ev.clientX - st.x) / z, dy = (ev.clientY - st.y) / z, SW = stage.offsetWidth, SH = stage.offsetHeight;
        let { l, t, w, h: hh } = st;
        if (dir.includes('e')) w = Math.min(Math.max(st.w + dx, MIN_W), SW - st.l);
        if (dir.includes('s')) hh = Math.min(Math.max(st.h + dy, MIN_H), SH - st.t);
        if (dir.includes('w')) { w = Math.min(Math.max(st.w - dx, MIN_W), st.l + st.w); l = st.l + st.w - w; }
        if (dir.includes('n')) { hh = Math.min(Math.max(st.h - dy, MIN_H), st.t + st.h); t = st.t + st.h - hh; }
        panel.style.setProperty('--pop-left', Math.round(l) + 'px');
        panel.style.setProperty('--pop-top', Math.round(t) + 'px');
        panel.style.width = Math.round(w) + 'px';
        panel.style.height = Math.round(hh) + 'px';
        panel.classList.add('is-moved'); // once it is resized it is a free window: no dimmed backdrop
      };
      const up = () => {
        h.removeEventListener('pointermove', move);
        document.body.classList.remove('is-resizing');
      };
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', up, { once: true });
      h.addEventListener('pointercancel', up, { once: true });
    });
  });
})();

// ---- guard: the chat window box itself must never scroll (only its body does); if something scrolls it, it is put back at once ----
(() => {
  const win = document.querySelector('.chat-panel');
  win?.addEventListener('scroll', () => { if (win.scrollTop || win.scrollLeft) { win.scrollTop = 0; win.scrollLeft = 0; } });
})();

// ?smoke=1 runs the automated check of the main paths (see smoke-test.js)
if (new URLSearchParams(location.search).has('smoke')) import('./smoke-test.js');

// ---------- demo only, while developing: a switch between the diamonds states, beside the language pill ----------
(() => {
  const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol === 'file:';
  const stage = document.querySelector('.stage');
  if (!LOCAL || !stage || document.documentElement.classList.contains('embed')) return;
  const Q = SAMPLE_QUOTA;
  const STATES = [ // [name, plan, balance, quota, lost top-up]
    ['רגיל', 'active', SAMPLE_BALANCE, Q, 0],
    ['נשארו 3 ימים לתוקף', 'active', SAMPLE_BALANCE, Q, 0, 3],
    ['ניצלת 80%', 'active', Math.round(Q * 0.15), Q, 0],              // 85% used
    ['ניצלת 95%', 'active', Math.max(1, Math.round(Q * 0.04)), Q, 0], // 96% used, still enough for one question
    ['נשארו מעט, לא מספיק לשאלה', 'active', 10, Q, 0],             // 10 left: below the cheapest depth (~45)
    ['נגמרו הקרדיטים', 'active', 0, Q, 0],
    ['חינם · נשארו מעט', 'free', 10, 200, 0],
    ['חדש · קרדיטים חינם', 'free', 120, 200, 0],
    ['חדש · נגמרו החינמיים', 'free', 0, 200, 0],
    ['פג תוקף המנוי', 'ended', 0, Q, 1000],
    ['אורח · לא מחובר', 'guest', 0, Q, 0],
  ];
  // demo: "התחברות" signs in at once, back to the normal state, and opens the chat
  document.addEventListener('otzar:sign-in', () => setTimeout(() => { choose(STATES[0]); openFrom(entry()); }, 600));
  const isOn = st => st[1] === plan && st[2] === balance && st[3] === quota && (st[5] ?? 29) === daysLeft;
  const nameOf = () => (STATES.find(isOn) ?? [`${balance} קרדיטים`])[0];
  const pill = el('button', 'prog-lang prog-demo');
  pill.type = 'button';
  pill.setAttribute('aria-haspopup', 'menu');
  const paint = () => { pill.innerHTML = `<span>${nameOf()}</span><svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`; };
  paint();
  stage.append(pill);
  let menu = null;
  const close = () => { menu?.remove(); menu = null; };
  pill.addEventListener('click', e => {
    e.stopPropagation();
    if (menu) return close();
    menu = el('div', 'prog-lang-menu prog-demo-menu');
    for (const st of STATES) {
      const b = el('button', isOn(st) ? 'is-on' : '', st[0]);
      b.type = 'button';
      b.addEventListener('click', () => { close(); choose(st); });
      menu.append(b);
    }
    stage.append(menu);
  });
  function choose(st) {
    [, plan, balance, quota, lostTopup] = st; daysLeft = st[5] ?? 29; until = mkUntil(daysLeft);
    try { sessionStorage.setItem('otzar-demo-balance', String(balance)); sessionStorage.setItem('otzar-demo-plan', JSON.stringify({ plan, quota, lostTopup, days: daysLeft })); } catch {}
    expiryDismissed = -1; lowDismissed = 0; blockedDismissed = ''; freeDismissed = false; pendingAsk = null;
    renderLevelMenu(); updateNotice(); paint();
    if (plan === 'guest' && !chatPanel.classList.contains('is-closed')) { showEntry(true); closeChat(true); } // a guest has no chat open
  }
  document.addEventListener('click', e => { if (menu && !e.target.closest?.('.prog-demo-menu')) close(); });
})();

// ---------- demo only, a trial: the notice card's background, from colours the chat already uses ----------
(() => {
  const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol === 'file:';
  const stage = document.querySelector('.stage');
  if (!LOCAL || !stage || document.documentElement.classList.contains('embed')) return;
  const BGS = [
    ['לבן 70%', 'rgba(255, 255, 255, 0.7)'],
    ['חום-אפור בהיר מאוד · bg-surface', 'var(--bg-surface)'],        // #F8F4EE
    ['בז׳ הכפתורים · #F5EFE6', '#F5EFE6'],                           // "פתח ברשימת הספרים", source tags
    ['חום-אפור · bg-hover', 'var(--bg-hover)'],                       // #EFE7DB, chips
    ['אפור כפתור השליחה · 14%', 'rgba(92, 59, 27, 0.14)'],           // the disabled send button
  ];
  const panel = document.querySelector('.chat-panel');
  let cur = (() => { try { const v = localStorage.getItem('otzar-demo-notice-bg'); return BGS.some(b => b[1] === v) ? v : BGS[0][1]; } catch { return BGS[0][1]; } })();
  const apply = () => panel.style.setProperty('--notice-card-bg', cur);
  apply();
  const pill = el('button', 'prog-lang prog-bg');
  pill.type = 'button';
  const demoPill = document.querySelector('.prog-demo');
  const place = () => { const l = (demoPill?.offsetLeft ?? 176) + (demoPill?.offsetWidth ?? 120) + 8; pill.style.left = l + 'px'; return l; };
  const paint = () => { pill.innerHTML = `<span>רקע: ${BGS.find(b => b[1] === cur)[0].split(' · ')[0]}</span><svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`; };
  paint();
  stage.append(pill);
  requestAnimationFrame(place); setTimeout(place, 300);
  let menu = null;
  const close = () => { menu?.remove(); menu = null; };
  pill.addEventListener('click', e => {
    e.stopPropagation();
    if (menu) return close();
    menu = el('div', 'prog-lang-menu prog-bg-menu');
    menu.style.left = place() + 'px';
    for (const [name, val] of BGS) {
      const b = el('button', val === cur ? 'is-on' : '');
      b.type = 'button';
      b.innerHTML = `<i style="background:${val}"></i>${name}`;
      b.addEventListener('click', () => { close(); cur = val; try { localStorage.setItem('otzar-demo-notice-bg', cur); } catch {} apply(); paint(); place(); });
      menu.append(b);
    }
    stage.append(menu);
  });
  document.addEventListener('click', e => { if (menu && !e.target.closest?.('.prog-bg-menu')) close(); });
})();

// ---- the "+" (new chat) lives inside the card, on one line with the prompt row: with a notice it is inside the frame too ----
(() => {
  const plus = document.querySelector('.chat-panel .question-box__new');
  const field = document.querySelector('.chat-panel .question-box__field');
  const row = document.querySelector('.chat-panel .question-box__row');
  if (!plus || !field || !row) return;
  const line = el('div', 'question-box__line');
  field.before(line);
  line.append(field, plus); // [the prompt row][+], in the card under the notice
  const z = () => parseFloat(getComputedStyle(document.querySelector('.stage')).zoom) || 1;
  const fit = () => {
    const h = field.offsetHeight;
    if (!h) return;
    plus.style.setProperty('height', h + 'px', 'important');
    plus.style.setProperty('width', h + 'px', 'important');
    plus.style.setProperty('min-width', h + 'px', 'important');
    plus.style.setProperty('max-height', h + 'px', 'important');
    plus.style.setProperty('margin-bottom', '0px', 'important');
    plus.style.setProperty('align-self', 'center', 'important'); // on the prompt row's middle
  };
  new ResizeObserver(fit).observe(field, { box: 'border-box' }); // border-box: the row can change padding and height together, and the content box alone may not report it
  new ResizeObserver(fit).observe(row);
  new MutationObserver(() => requestAnimationFrame(fit)).observe(row, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] }); // a notice shown / closed (blocked rows are slimmer)
  fit();
})();
