import { t } from './i18n.js'; // the checks read the chat in whichever language it is drawn
// Smoke test of the chat's main paths. Open the page with ?demo=1&smoke=1 (demo answers, no diamonds spent):
//   http://localhost:5175/?demo=1&smoke=1
// It drives the chat like a person would (open, ask, follow-up, expand, ask again, enlarge, narrow window, new chat, close / reopen),
// and after every step checks the things that must always hold (no script errors, the window box never scrolled, the header in place …).
// The result appears in a panel at the top left of the page and in the console. Nothing is sent to the real server.

const errors = [];
addEventListener('error', e => errors.push(String(e.message || e.error)));
addEventListener('unhandledrejection', e => errors.push('promise: ' + String(e.reason?.message ?? e.reason)));

const $ = s => document.querySelector(s);
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await wait(120); } return false; };
const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const results = [];
const check = (step, name, ok, detail = '') => results.push({ step, name, ok: !!ok, detail });

const HISTORY_HAS = text => (localStorage.getItem('otzar-chat-history') ?? '').includes(text);
const panel = () => $('.chat-panel');
const body = () => $('.panel-body');
const input = () => $('.question-box__input');

// what must be true at every step
function invariants(step) {
  const p = panel();
  check(step, 'no script errors', errors.length === 0, errors.slice(-2).join(' | '));
  if (!p || p.classList.contains('is-closed')) return;
  check(step, 'the window box itself is not scrolled', p.scrollTop === 0 && p.scrollLeft === 0, `scrollTop ${p.scrollTop}`);
  const head = p.querySelector(':scope > .chat-header');
  const dh = head ? Math.abs(head.getBoundingClientRect().top - p.getBoundingClientRect().top) : 999;
  check(step, 'the header is at the top of the window', dh < 2, `offset ${Math.round(dh)}px`);
  const r = p.getBoundingClientRect(), s = $('.stage').getBoundingClientRect();
  check(step, 'the window is inside the program', r.left >= s.left - 1 && r.top >= s.top - 1 && r.right <= s.right + 1, '');
}

async function ask(text) {
  input().focus();
  input().value = text;
  input().dispatchEvent(new Event('input', { bubbles: true }));
  $('.question-box').requestSubmit();
}

async function run() {
  // the test starts from the corner button: a browser that chose the side tab is put back for the run (and restored at the end)
  const chosen = localStorage.getItem('otzar-chat-entry');
  if (chosen) { sessionStorage.setItem('smoke-entry', chosen); localStorage.removeItem('otzar-chat-entry'); location.reload(); return; }
  // 1 · open (the history is kept aside and put back at the end: the test's chats do not stay in it)
  const savedHistory = localStorage.getItem('otzar-chat-history');
  localStorage.removeItem('otzar-chat-popup');
  $('.chat-tab').click();
  await wait(1200);
  check('open', 'the window is open', !panel().classList.contains('is-closed'));
  check('open', 'the open-chat button is hidden while it is open', $('.chat-tab').hidden);
  check('open', 'the header says "שיחה עם הספרים"', $('.chat-header__title-text')?.textContent.trim() === t('שיחה עם הספרים'), $('.chat-header__title-text')?.textContent);
  check('open', 'the program behind is dimmed (centred pop-up)', getComputedStyle($('.stage'), '::after').content !== 'none' && getComputedStyle($('.stage'), '::after').display !== 'none');
  const counted = await until(() => /168,000/.test($('.empty-state__title')?.textContent ?? ''), 5000); // the number counts up from 0
  check('open', 'the home title counts up to 168,000', counted, $('.empty-state__title')?.textContent);
  invariants('open');

  // 2 · ask
  await ask('מהם המקורות לדין ביטול חמץ');
  await wait(400);
  check('ask', 'the loader is shown', body().classList.contains('is-thinking'));
  check('ask', 'the field was emptied', input().value === '', input().value);
  check('ask', 'the send arrow turns into the spinner', getComputedStyle($('.question-box__send'), '::before').animationName.includes('loader-spin'));
  invariants('ask');
  const answered = await until(() => !body().classList.contains('is-thinking') && visible($('.answer-block')));
  await wait(900);
  check('answer', 'the answer arrived', answered);
  check('answer', 'the cited books are listed', $('.book-list')?.children.length > 0, `${$('.book-list')?.children.length} books`);
  check('answer', '"what was done along the way" is there, closed', $('.answer-process') && $('.answer-process__body').hidden);
  check('answer', 'the field is empty after the answer', input().value === '', input().value);
  invariants('answer');

  // 3 · expand on the topic (a follow-up)
  $('.answer-more').click();
  await wait(400);
  check('expand', 'the follow-up started', body().classList.contains('is-thinking'));
  const expanded = await until(() => !body().classList.contains('is-thinking') && visible($('.answer-block')));
  await wait(900);
  check('expand', 'the follow-up answer arrived', expanded);
  check('expand', 'the earlier answer stays above', body().classList.contains('has-past') && document.querySelectorAll('.past').length > 0);
  check('expand', 'the new question is "הרחב עוד בנושא: …"', [...document.querySelectorAll('.question__bubble')].some(b => !b.closest('.past') && b.textContent.startsWith(t('הרחב עוד בנושא:'))));
  invariants('expand');

  // 4 · ask again (replaces the last answer)
  const pastBefore = document.querySelectorAll('.past').length;
  $('.answer-again').click();
  await wait(400);
  const again = await until(() => !body().classList.contains('is-thinking') && visible($('.answer-block')));
  await wait(900);
  check('ask again', 'the new answer arrived', again);
  check('ask again', 'it replaced the answer (nothing new added above)', document.querySelectorAll('.past').length === pastBefore, `${pastBefore} → ${document.querySelectorAll('.past').length}`);
  invariants('ask again');

  // 5 · enlarge and back
  $('.chat-maximize').click();
  await wait(400);
  const z = parseFloat(getComputedStyle($('.stage')).zoom) || 1;
  check('enlarge', 'shrink makes a small window at the bottom right', panel().classList.contains('is-small') && Math.abs(panel().offsetTop + panel().offsetHeight - $('.stage').offsetHeight) < 2 && panel().offsetLeft > $('.stage').offsetWidth / 2 && panel().offsetWidth < 600 && getComputedStyle($('.stage'), '::after').display === 'none');
  check('enlarge', 'the small window can be dragged and resized', !panel().classList.contains('is-maximized') && getComputedStyle($('.pop-edge--w')).display !== 'none');
  invariants('enlarge');
  $('.chat-maximize').click();
  await wait(400);
  check('enlarge', 'back to the pop-up', !panel().classList.contains('is-small') && !panel().classList.contains('is-moved'));

  // 6 · moved / resized: no backdrop; eight resize handles
  check('resize', 'eight resize handles', document.querySelectorAll('.pop-edge').length === 8);
  panel().classList.add('is-moved');
  panel().style.setProperty('--pop-left', '120px');
  panel().style.setProperty('--pop-top', '60px');
  await wait(300);
  check('resize', 'no dimmed backdrop once it is moved', getComputedStyle($('.stage'), '::after').display === 'none');
  invariants('resize');

  // 7 · narrow window
  panel().style.width = '370px';
  panel().style.height = '600px';
  await wait(400);
  invariants('narrow');
  const ans = $('.answer-block');
  check('narrow', 'the answer still fits the width (no sideways scroll)', ans && ans.scrollWidth <= ans.clientWidth + 2, `${ans?.scrollWidth} / ${ans?.clientWidth}`);

  // 8 · new chat
  $('.chat-new-btn').click();
  await wait(1200);
  check('new chat', 'back on the home screen', body().classList.contains('is-empty'));
  check('new chat', 'no earlier turns left', document.querySelectorAll('.past').length === 0);
  check('new chat', 'the number is not counted again', !$('.tw__num'));
  check('new chat', 'the chat that was left is in "לאחרונה"', !!$('.recent-item'));
  invariants('new chat');

  // 8b · back to the chat, then home again through the home anchor in the header
  $('.recent-item').click();
  await wait(1500);
  check('back to chat', 'the chat is open again', !body().classList.contains('is-empty') && visible($('.answer-block')));
  check('back to chat', 'the history button is visible in a chat', visible($('.chat-history-btn')));
  check('back to chat', 'the home anchor is visible', visible($('.chat-home')));
  invariants('back to chat');
  $('.chat-home').click();
  await wait(1200);
  check('home anchor', 'the home anchor leads home', body().classList.contains('is-empty'));
  check('home anchor', 'the separate back arrow is gone', !visible($('.chat-header__back')));
  invariants('home anchor');

  // 8c · history page: search shown, the chats listed, back closes it
  $('.chat-history-btn').click();
  await wait(600);
  check('history', 'the history page is open', !$('.history-view').hidden);
  check('history', 'the search is closed until the magnifier is clicked', $('.history-search').hidden);
  $('.history-find').click();
  await wait(200);
  check('history', 'the magnifier opens the search', visible($('.history-search')));
  check('history', 'the chats are listed', document.querySelectorAll('.history-item').length > 0);
  check('history', 'the header has the home anchor', visible($('.history-view .chat-home')));
  $('.history-view .history-back').click();
  await wait(400);
  check('history', 'back closes it', $('.history-view').hidden);
  invariants('history');

  // 8d · "did you mean…?": a misspelled name stops before searching and asks; "yes" asks again with the suggested name
  await ask('מי היה הרב חיים עוזר יאנובסקי');
  const asked = await until(() => visible($('.clarify')), 8000);
  check('did you mean', 'the engine asks before searching', asked);
  check('did you mean', 'nothing is kept in the history for that stop', !HISTORY_HAS('יאנובסקי'));
  invariants('did you mean');
  $('.clarify__yes').click();
  await wait(400);
  check('did you mean', '"yes" searches with the suggested name', body().classList.contains('is-thinking') && [...document.querySelectorAll('.question__bubble')].some(b => !b.closest('.past') && b.textContent.match(/גרודזינסקי|Grodzinski/)));
  await until(() => !body().classList.contains('is-thinking'));
  await wait(900);
  check('did you mean', 'the card is gone after the answer', !$('.clarify'));
  invariants('did you mean');
  $('.chat-home').click();
  await wait(800);

  // 8e · minimize while an answer is being prepared: into the corner button; it goes on, a dot says it is ready, reopening shows it
  const savedEntry = localStorage.getItem('otzar-chat-entry');
  localStorage.removeItem('otzar-chat-entry');
  await ask('מהם המקורות לדין ביטול חמץ');
  await wait(300);
  check('minimize', 'no "—" in the header: the X is the only way to fold the chat away', !visible($('.chat-minimize')) && visible($('.chat-close')));
  $('.chat-close').click();
  await wait(1000); // the window flies into the corner button
  check('minimize', 'the window folds into the corner button', panel().classList.contains('is-closed') && visible($('.chat-tab')) && $('.chat-mini').hidden);
  const ready = await until(() => $('.chat-tab').classList.contains('has-news'));
  check('minimize', 'the answer goes on and a dot says it is ready', ready);

  // 8f · in the chat's ⋯ menu: "הקטנת הכפתור לצד" makes the side tab the way in (remembered); "הצגת הכפתור בפינה" brings the button back
  const menuItem = text => [...document.querySelectorAll('.chat-header__menu button')].find(b => b.textContent.includes(text));
  $('.chat-tab').click();
  await wait(600);
  $('.chat-more').click();
  await wait(200);
  check('side tab', '⋯ offers "הקטנת הכפתור לצד"', !!menuItem(t('הקטנת הכפתור לצד')));
  menuItem(t('הקטנת הכפתור לצד'))?.click();
  await wait(200);
  check('side tab', 'the choice is remembered', localStorage.getItem('otzar-chat-entry') === 'mini');
  $('.chat-panel .chat-close').click();
  await wait(700);
  check('side tab', 'the X leads to the side tab now', visible($('.chat-mini')) && $('.chat-tab').hidden);
  $('.chat-mini').click();
  await wait(700);
  check('side tab', 'the tab opens the chat', !panel().classList.contains('is-closed') && $('.chat-mini').hidden);
  $('.chat-more').click();
  await wait(200);
  menuItem(t('הצגת הכפתור בפינה'))?.click();
  await wait(200);
  $('.chat-panel .chat-close').click();
  await wait(700);
  check('side tab', '"הצגת הכפתור בפינה" brings the corner button back', visible($('.chat-tab')) && $('.chat-mini').hidden && localStorage.getItem('otzar-chat-entry') === 'full');  // 8g · the "⋯" inside the corner button and inside the side tab
  $('.chat-tab__more').click();
  await wait(800);
  check('icon', 'the icon above the button makes it the side tab', visible($('.chat-mini')) && $('.chat-tab').hidden);
  $('.chat-mini__more').click();
  await wait(800);
  check('icon', 'the icon above the tab brings the corner button back', visible($('.chat-tab')) && $('.chat-mini').hidden && !$('.chat-entry-menu'));  if (savedEntry == null) localStorage.removeItem('otzar-chat-entry'); else localStorage.setItem('otzar-chat-entry', savedEntry);
  $('.chat-tab').click();
  await wait(900);
  invariants('side tab');
  // 9 · close and reopen
  $('.chat-panel .chat-close').click();
  await wait(600);
  check('close', 'the window is closed', panel().classList.contains('is-closed'));
  check('close', 'the open-chat button is back', !$('.chat-tab').hidden);
  $('.chat-tab').click();
  await wait(900);
  check('reopen', 'the window is open again', !panel().classList.contains('is-closed'));
  invariants('reopen');

  // clean up what the test changed
  panel().classList.remove('is-moved');
  panel().style.width = panel().style.height = '';
  localStorage.removeItem('otzar-chat-popup');
  if (savedHistory == null) localStorage.removeItem('otzar-chat-history'); else localStorage.setItem('otzar-chat-history', savedHistory);
  const keep = sessionStorage.getItem('smoke-entry');
  if (keep) { localStorage.setItem('otzar-chat-entry', keep); sessionStorage.removeItem('smoke-entry'); }
  report();
}

function report() {
  const failed = results.filter(r => !r.ok);
  const box = document.createElement('div');
  box.dir = 'rtl';
  box.style.cssText = 'position:fixed;top:12px;left:12px;z-index:99999;max-width:460px;max-height:80vh;overflow:auto;padding:14px 16px;border-radius:12px;background:#fff;box-shadow:0 8px 30px rgba(0,0,0,.25);font:13px/1.5 "Noto Sans Hebrew",sans-serif;color:#221503';
  box.innerHTML = `<b style="font-size:15px">${failed.length ? '✗ ' + failed.length + ' בדיקות נכשלו' : '✓ כל ' + results.length + ' הבדיקות עברו'}</b>` +
    `<div style="margin:6px 0 8px;color:#554836">${results.length} בדיקות · ${new Date().toLocaleTimeString('he-IL')}</div>` +
    results.map(r => `<div style="color:${r.ok ? '#3b6d11' : '#a32d2d'}">${r.ok ? '✓' : '✗'} <span style="color:#8a7660">${r.step}</span> · ${r.name}${!r.ok && r.detail ? ` <small dir="ltr">(${r.detail})</small>` : ''}</div>`).join('') +
    '<button type="button" style="margin-top:10px">סגירה</button>';
  box.querySelector('button').onclick = () => box.remove();
  document.body.append(box);
  console.table(results);
  window.__smoke = { passed: results.length - failed.length, failed: failed.map(f => f.step + ' · ' + f.name + (f.detail ? ' (' + f.detail + ')' : '')), total: results.length };
}

run().catch(e => { errors.push('test stopped: ' + e.message); check('run', 'the test ran to the end', false, e.message); report(); });
