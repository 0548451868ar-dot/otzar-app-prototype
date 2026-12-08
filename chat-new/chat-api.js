// The one place the chat panel talks to the chat server.
//   askChat(request, onEvent)  → resolves with the answer in the panel's shape (see sample-answer.js)
//   mode "mock": replays sample-answer.js (no server needed). mode "live": POST /api/chat, which server.mjs forwards to
//   the Otzar chat API (CHAT-API.md: POST {base}/ux-api/v1/chat, stream:true) and streams back one JSON event per line:
//     conversation {conversation_id} · status {text} · search {number,label,books_found}
//     answer {text, cited, sources:[{n, book_id, name, volume, author, passages:[{id,text}]}], searches, cost_usd, elapsed_ms, model}
//     error {error}
//   The answer text is markdown with [n] citations; the hit inside a passage is wrapped in ⟦ ⟧.
import { sampleAnswer } from './sample-answer.js';
import { getInstructions, getSettings } from './settings.js';
import { pickDemo, NOT_FOUND } from './demo-answers.js';
import { isEn } from './i18n.js';

const params = new URLSearchParams(location.search);
export const bookInfo = new Map(); // book_id → { id, name, volume, authors } as the chat API named them (used when /api/books has no data.db)
// live (the chat API) is the default; ?demo=1 forces the canned answers, and so does the design-system audit
// In the single-file version (build-single.mjs sets window.OTZAR_DIRECT) there is no server: the page talks to the chat API itself, with the key the
// person typed once (kept in this browser only). Without a key, or after "demo only", it runs on the canned answers.
const DIRECT = window.OTZAR_DIRECT;
const directKey = () => { try { return localStorage.getItem('otzar-api-key') || ''; } catch { return ''; } };
const directDemo = () => { try { return sessionStorage.getItem('otzar-demo') === '1'; } catch { return false; } };
export const chatMode = params.get('demo') === '1' || params.has('audit') || (DIRECT && (!directKey() || directDemo())) ? 'mock' : 'live';

let session = null; // conversation id the server gave us


// markdown + [n] → the panel's body blocks. A [n] after a block becomes a { type: 'source' } after it.
const TABLE_SEPARATOR = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/; // the |---|---| line under a table's header
// how deep a list item sits, by its indentation compared with the items before it: 0 = top level, 1 = a sub-item, 2 = a sub-sub-item
// (the stack remembers the indentations of the open levels; nothing is added for the top level)
const levelOf = (raw, stack) => {
  const sp = raw.match(/^[ \t]*/)[0].replace(/\t/g, '    ').length;
  while (stack.length && stack[stack.length - 1] > sp) stack.pop();
  if (!stack.length || stack[stack.length - 1] < sp) stack.push(sp);
  const level = Math.min(2, stack.length - 1);
  return level ? { level } : {};
};
function toBody(text, bookOf) {
  const body = [];
  const cites = line => {
    const ids = [];
    // [3], [3, 5], [62 - 63] (a range) and [3, 8-10]: every number inside the brackets is a source
    const clean = line.replace(/\[(\d{1,4}(?:\s*[-–]\s*\d{1,4})?(?:\s*,\s*\d{1,4}(?:\s*[-–]\s*\d{1,4})?)*)\]/g, (_, list) => {
      const nums = [];
      list.split(/\s*,\s*/).forEach(part => {
        const r = part.split(/\s*[-–]\s*/).map(Number);
        if (r.length === 2 && r[1] > r[0] && r[1] - r[0] <= 30) for (let n = r[0]; n <= r[1]; n++) nums.push(n); else nums.push(...r);
      });
      nums.forEach(n => { const id = bookOf.get(n); if (id && !ids.includes(id)) ids.push(id); });
      return '';
    }).replace(/\s+([.,;:!?״])/g, '$1').trim();
    return { clean, ids };
  };
  const push = (type, raw, extra) => {
    const { clean, ids } = cites(raw);
    if (!clean) return;
    body.push({ type, text: clean, ...extra });
    ids.forEach(bookId => body.push({ type: 'source', bookId }));
  };
  // Heading hierarchy of an answer (by meaning, not by how many # the model used):
  //   the FIRST heading is the subject = H1 (and the chat's title);
  //   lettered sections (א. ב. ג. ...) are H2, shown as a list whose items are headings;
  //   a heading under the sections is H3; with no lettered sections the headings are ranked by their markdown level (smallest = H2, then H3).
  const ENUM = /^[\u200e\u200f\s*_]*([א-ת]|\d{1,3})[.)]\*{0,2}\s+(.+)$/;   // א. / ב) / 1. / 12.
  const allLines = String(text ?? '').split('\n');
  const heads = allLines.map((l, i) => { const m = l.trim().match(/^(#{1,6})\s+(.*)$/); return m ? { i, lvl: m[1].length, enum: ENUM.test(m[2]) } : null; }).filter(Boolean);
  const kinds = new Map();
  if (heads.length) {
    const first = heads[0];
    if (!first.enum) kinds.set(first.i, 'title');
    const rest = heads.filter(h => h !== first && !h.enum);
    const firstEnum = heads.find(h => h.enum);
    const restLevels = [...new Set(rest.map(h => h.lvl))].sort((a, b) => a - b);
    for (const h of rest) kinds.set(h.i, firstEnum ? (h.i < firstEnum.i ? 'heading' : 'heading3') : (restLevels.indexOf(h.lvl) === 0 ? 'heading' : 'heading3'));
    for (const h of heads) if (h.enum) kinds.set(h.i, 'heading');
  }
  let para = [];
  const indentStack = []; // the indentations of the open list levels (see levelOf)
  // a short line that is all bold ("**המקורות:**") is a small heading the model drew with bold, not a paragraph
  const flush = () => { if (para.length) { const raw = para.join(' '), lead = raw.trim().match(/^\*\*([^*]{1,60})\*\*$/); if (lead) push('lead', lead[1]); else push('p', raw); } para = []; };
  for (let li = 0; li < allLines.length; li++) {
    const t = allLines[li].trim();
    if (!t) { flush(); continue; }
    // a line of --- (or *** / ___) is a divider, not text
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { flush(); body.push({ type: 'hr' }); continue; }
    // a markdown table: a header line, a separator line (|---|---|), then the rows; each cell keeps its own [n] sources
    if (t.startsWith('|') && TABLE_SEPARATOR.test((allLines[li + 1] ?? '').trim())) {
      flush();
      // a line break inside a cell (<br>) becomes a space; an escaped pipe (\|) stays a pipe in the text
      const cells = l => l.trim().replace(/^\||\|$/g, '').replace(/\\\|/g, '\u0001').split('|').map(s => { const { clean, ids } = cites(s.replace(/<br\s*\/?>/gi, ' ').replace(/\u0001/g, '|').trim()); return { text: clean, ids }; });
      const head = cells(t);
      const rows = [];
      for (li += 2; li < allLines.length && allLines[li].trim().startsWith('|'); li++) {
        const r = cells(allLines[li]);
        while (r.length < head.length) r.push({ text: '', ids: [] });
        rows.push(r.slice(0, head.length));
      }
      li--;
      body.push({ type: 'table', head, rows });
      continue;
    }
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    if (h) { indentStack.length = 0; flush(); const e = h[2].match(ENUM); if (e) push('li', e[2], { ordered: true, marker: e[1], strong: true, kind: 'heading' }); else push(kinds.get(li) || 'heading', h[2]); continue; }
    if (t.startsWith('>')) { indentStack.length = 0; flush(); push('quote', t.replace(/^>\s*/, '')); continue; }
    const en = t.match(ENUM);
    if (en && /^[א-ת][.)]/.test(t)) { flush(); push('li', en[2], { ordered: true, marker: en[1], ...levelOf(allLines[li], indentStack) }); continue; } // א. / ב. lines
    // a list item stays a list item (bullet or number), it is no longer flattened into a paragraph
    if (/^([-*•]|\d+\.)\s+/.test(t)) { flush(); push('li', t.replace(/^([-*•]|\d+\.)\s+/, ''), { ordered: /^\d/.test(t), marker: /^\d/.test(t) ? t.match(/^\d+/)[0] : undefined, ...levelOf(allLines[li], indentStack) }); continue; }
    indentStack.length = 0; // text between list items ends the list
    para.push(t);
  }
  flush();
  return body;
}

// The model is asked for citations as [n] (the number of the source), but it sometimes cites by the book's name, e.g. [שינון בפתח השער כהלכה, 6].
// Those are turned into [n] when the name is one of the answer's sources; any other bracket is left as it is.
function numberCitations(text, sources) {
  const norm = s => String(s ?? '').replace(/[\s"'׳״«»()\-–,.:;]+/g, ' ').trim();
  const names = sources.map(s => ({ n: s.n, names: [norm(s.name), norm((s.name ?? '') + ' ' + (s.volume ?? ''))].filter(Boolean) }));
  return text.replace(/\[([^\[\]\d][^\[\]]*?)(?:,\s*[^\[\]]*)?\]/g, (whole, cited) => {
    const k = norm(cited);
    if (!k) return whole;
    const hit = names.find(s => s.names.some(nm => nm === k || nm.includes(k) || k.includes(nm)));
    return hit ? '[' + hit.n + ']' : whole;
  });
}

// The model sometimes ends a sentence with a stray character from a script that has no place in a Hebrew answer (e.g. Gujarati "ેણ"): those are dropped
// (the Indic scripts, Thai, Japanese, Chinese, Korean). Only the model's own text is cleaned, never the passages quoted from the books.
export const STRAY_SCRIPTS = /[ऀ-෿฀-๿぀-ヿ㐀-鿿가-힯]+/g;
// The model draws flows with "→" (A → B → C). Read right to left, an arrow that points right goes back, so it is turned to "←" (also the ASCII "->" and "⇒").
export function cleanModelText(text) {
  return String(text ?? '').replace(STRAY_SCRIPTS, '').replace(/\s*(?:→|->|⇒|⟶)\s*/g, ' ← ').replace(/\s*⟹\s*/g, ' ⟸ ');
}

// the server's answer event → what render() takes
export function toAnswer(ev, request) {
  const sources = (ev.sources ?? []);
  sources.forEach(s => bookInfo.set(s.book_id, { id: s.book_id, name: s.name || `ספר #${s.book_id}`, volume: s.volume, authors: s.author }));
  const bookOf = new Map(sources.map(s => [s.n, s.book_id]));
  // a short hyphen, not the long dash, in the model's text
  const body = toBody(numberCitations(cleanModelText(ev.text), sources).replace(/\s*—\s*/g, ' - ').replace(/[«»]/g, '"'), bookOf);
  const first = body.find(b => b.type === 'title') ?? body.find(b => b.type === 'heading');
  // cited = a source the answer's text points to ([n]) or the server lists in "cited"; the other sources were only found by the search.
  // The cited ones come first, in the order the text mentions them. With no information at all, every source counts as cited.
  const textIds = [];
  for (const b of body) if (b.type === 'source' && !textIds.includes(b.bookId)) textIds.push(b.bookId);
  const serverIds = (ev.cited ?? []).map(n => bookOf.get(Number(n))).filter(Boolean);
  const citedIds = [...textIds, ...serverIds.filter(id => !textIds.includes(id))];
  const citedKnown = citedIds.length > 0;
  const sortedSources = citedKnown ? [...sources].sort((a, b) => { const ia = citedIds.indexOf(a.book_id), ib = citedIds.indexOf(b.book_id); return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib); }) : sources;
  return {
    topic: request.question, // the whole question, exactly as asked: it names the chat, and a long name wraps in the lists
    question: request.question,
    meta: { level: request.level, booksRead: sources.length, seconds: Math.round((ev.elapsed_ms ?? 0) / 1000), diamonds: request.diamonds },
    sources: sortedSources.filter(s => !citedKnown || citedIds.includes(s.book_id)).map(s => ({ // only the sources the answer cites (the others were only found by the search)
      bookId: s.book_id,
      cited: citedKnown ? citedIds.includes(s.book_id) : true, // cited in the answer, or only found by the search (shown apart)
      // the API gives no page: each quote is labelled by its place among the book's passages ("קטע 1")
      quotes: (s.passages ?? []).map((p, i) => ({ ref: s.volume || 'קטע ' + (i + 1), // the book's part / ציון (e.g. "חלק ב"); "קטע N" only when the book has none
         text: '…' + String(p.text ?? '').replace(/⟦/g, '⟪').replace(/⟧/g, '⟫') + '…' })),
    })),
    body,
    // no book was cited: whatever the model wrote is not an answer from the books, so none is shown
    notFound: !body.some(b => b.type === 'source'),
    fromModel: ev.model !== 'demo', // a real model's text (shown, marked as without sources, when it cited no book); the canned demo text is not
    error: ev.error,
  };
}

// what the chat API takes: the question, the conversation to continue, and the depth level's number of books.
// No model is sent (the server picks its default; a model id the server does not know is a 400).
// The user's own guidelines (from the settings) go in front of the question, as one block the model reads first.
function withGuidelines(question, fresh = false) {
  const lines = getInstructions();
  if (fresh) lines.push('בצע חיפוש חדש בספרים ועבור על השאלה מההתחלה, גם אם כבר נענתה בשיחה הזו'); // a refresh of the answer: do not answer from the earlier turn
  const size = getSettings().answerSize;
  if (size === 'small') lines.push('ענה בקצרה');
  if (size === 'large') lines.push('ענה בהרחבה');
  if (isEn) lines.push('Answer in English. Keep every quotation from the books in its original Hebrew, exactly as written, and keep the books\' titles as they are.'); // the chat is in English
  return lines.length ? 'הנחיות לתשובה:\n' + lines.map(l => '- ' + l).join('\n') + '\n\nהשאלה:\n' + question : question;
}
const serverBody = request => JSON.stringify({
  message: withGuidelines(request.question, request.fresh), conversation_id: session ?? undefined, stream: true,
  settings: { books: Math.min(500, Math.max(1, request.books ?? 50)) },
  ...(request.as_is ? { as_is: true } : {}), // "search as written": the person declined the "did you mean…?" suggestion
});

async function liveAsk(request, onEvent) {
  const r = await fetch(DIRECT ? DIRECT.url : '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(DIRECT ? { Authorization: 'Bearer ' + directKey() } : {}) },
    body: serverBody(request),
  }).catch(err => { throw new Error(DIRECT ? 'לא ניתן להגיע לשרת הצ\'אט. האם המחשב ברשת הפנימית?' : err.message); });
  if (DIRECT && (r.status === 401 || r.status === 403)) { try { localStorage.removeItem('otzar-api-key'); } catch {} throw new Error('המפתח לא התקבל. רעננו את הדף והזינו אותו שוב.'); }
  if (r.status === 503 && !session) return mockAsk(request, onEvent); // no key on this server / the API is off: the canned answers
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    if (r.status === 404) session = null; // the conversation expired: the next question starts a new one
    throw new Error(err.error ?? `HTTP ${r.status}`);
  }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = '', answer = null;
  const take = line => {
    if (!line.trim()) return;
    const ev = JSON.parse(line);
    if (ev.type === 'conversation') session = ev.conversation_id;
    if (ev.type === 'error') throw new Error(ev.error);
    if (ev.type === 'answer' || ev.type === 'clarify') answer = ev;
    onEvent?.(ev);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    lines.forEach(take);
  }
  take(buf);
  if (!answer) throw new Error('התשובה לא הגיעה');
  if (answer.type === 'clarify') return { clarify: answer };
  return toAnswer(answer, request);
}

const pause = ms => new Promise(r => setTimeout(r, ms));
// demo mode: the same events the real API streams (CHAT-API.md), with canned answers picked by the topic of the question
async function mockAsk(request, onEvent) {
  session ??= 'demo-' + Math.random().toString(36).slice(2, 10); // a demo chat is kept in the history like a real one
  if (!request.as_is && /יאנובסקי|yanovsk/i.test(request.question)) { // demo of "did you mean…?": the engine stops before searching and asks
    onEvent?.({ type: 'status', text: 'מצב הדגמה · קורא את השאלה…' }); await pause(1200);
    if (isEn) return { clarify: { type: 'clarify', text: 'I could not find "R. Chaim Ozer Yanovsky" in the books.', guess: 'R. Chaim Ozer Grodzinski', question: request.question.replace(/yanovsk[iy]/i, 'Grodzinski').replace('יאנובסקי', 'גרודזינסקי') } };
    return { clarify: { type: 'clarify', text: 'לא מצאתי בספרים את "ר׳ חיים עוזר יאנובסקי".', guess: 'ר׳ חיים עוזר גרודזינסקי', question: request.question.replace('יאנובסקי', 'גרודזינסקי') } };
  }
  const demo = pickDemo(request.question);
  const sources = demo?.sources ?? NOT_FOUND.sources;
  const searches = demo?.searches ?? NOT_FOUND.searches;
  onEvent?.({ type: 'status', text: 'מצב הדגמה · קורא את השאלה…' }); await pause(700);
  onEvent?.({ type: 'status', text: 'מנסח חיפוש: ' + request.question.slice(0, 40) }); await pause(900);
  onEvent?.({ type: 'status', text: 'מחפש בספרים…' }); await pause(800);
  for (const [i, [label, found]] of searches.entries()) {
    onEvent?.({ type: 'search', number: i + 1, label: label || request.question.slice(0, 30), books_found: found });
    onEvent?.({ type: 'step', step: { tool: 'search', searches: [{ n: i + 1, label: label || request.question.slice(0, 30), words: (label || request.question).split(/\s+/).filter(w => w.length > 1).slice(0, 5).map(w => [w, 'ה' + w, 'ב' + w, 'ל' + w, 'ו' + w, 'מ' + w].join(' / ')), books_found: found, loaded: Math.min(found, 50) }] } }); await pause(900);
  }
  if (sources.length) { onEvent?.({ type: 'status', text: 'קורא ' + sources.length + ' ספרים…' }); await pause(1100); }
  if (sources.length) { onEvent?.({ type: 'status', text: 'מביא את הטקסט של ' + sources.slice(0, 4).map(s => s.name ?? s.book_id).join(', ') + '…' }); await pause(900); }
  onEvent?.({ type: 'status', text: 'מנסח תשובה…' }); await pause(1000);
  if (demo?.rich && !isEn) return { ...sampleAnswer, question: request.question }; // the fully worked sample (pages, clips)
  const en = isEn && demo?.en;
  const ev = { type: 'answer', text: en ? demo.en.text.replace('### Sources for the question', '### ' + demo.en.label) : demo && !isEn ? demo.text.replace('### מקורות לשאלה', '### ' + demo.label) : isEn ? NOT_FOUND.en : NOT_FOUND.text, cited: demo?.cited ?? [], sources, model: 'demo', elapsed_ms: 6400 + sources.length * 900 };
  return toAnswer(ev, request);
}

export const askChat = (request, onEvent) => (chatMode === 'live' ? liveAsk : mockAsk)(request, onEvent);
export const newConversation = () => { session = null; };
export const getConversation = () => session;
export const setConversation = id => { session = id; };
