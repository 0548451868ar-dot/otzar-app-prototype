// Advanced settings: what the chat model reads and how the book search works.
// Mirrors the standalone chat's search settings (books per search, hits per book, context words, engine toggles).
// Opens as a full panel view (replaces the chat), values are remembered in localStorage and sent with `otzar:ask`.
import { ico } from './icons.js';
import { LEVELS, DEFAULT_LEVEL } from './levels.js';

export const SETTINGS_GROUPS = [
  {
    title: 'כמה לקרוא',
    compact: true, // one-line rows (label + (?) tooltip + control) inside a card
    items: [
      // the same three steps as the depth button next to the send arrow (a few / medium / many); each shows what it adds in diamonds
      { key: 'books', type: 'scale', label: 'כמה מקורות לכלול בתשובה', hint: 'יותר מקורות מרחיבים את התשובה, אבל גם מאטים אותה ועולים יותר קרדיטים', levelSync: true, options: LEVELS.map(l => [l.id, String(l.books), l.diamonds]), def: DEFAULT_LEVEL },
      { key: 'hits', type: 'level', hidden: true, levels: [3, 10, 20], def: 10 }, // still sent with the question; not shown in the screen
      { key: 'context', type: 'level', hidden: true, levels: [100, 200, 400], def: 200 }, // not shown in the screen; still sent with the question
      { key: 'maxContext', type: 'level', hidden: true, label: 'כמה טקסט לשלוח סה"כ', hint: 'תקרה לכל החומר שנשלח למודל כדי לכתוב את התשובה', levels: [600, 1200, 2400], def: 1200 },
    ],
  },
  {
    title: 'איך לחפש',
    compact: true,
    items: [
      { key: 'smart', hidden: true, type: 'switch', icon: 'sparkles', label: 'מצב חכם', hint: 'המערכת בוחרת לבד איך לחפש: צורות המילה, סדר המילים, ניקוד, טעויות סריקה והמרחק ביניהן', def: true, help: true },
    ],
  },
  {
    title: 'התשובה',
    items: [
      { key: 'answerSize', type: 'scale', label: 'אורך התשובה', hint: 'כמה ארוכה ומפורטת תהיה התשובה', options: [['small', 'קצרה'], ['medium', 'בינונית'], ['large', 'ארוכה']], def: 'medium' },
    ],
  },
  {
    title: 'הנחיות לתשובה',
    type: 'instructions',
    items: [],
  },
  {
    title: 'הקרדיטים', // not shown in the screen (every item is hidden, so the group, the balance row included, is skipped); the defaults below still apply
    balance: true,
    items: [
      { key: 'confirmOn', hidden: true, type: 'switch', label: 'אישור לפני שאלה יקרה', hint: 'לפני שליחת שאלה שעולה הרבה קרדיטים תופיע שאלת אישור', def: true },
      { key: 'confirmAbove', hidden: true, type: 'count', label: 'כשהשאלה עולה יותר מ', hint: 'מספר הקרדיטים שמעליו נבקש אישור', min: 1, max: 99, def: 5, dependsOn: 'confirmOn', unit: 'diamond' },
      { key: 'lowOn', hidden: true, type: 'switch', label: 'התראה כשהיתרה נמוכה', hint: 'תופיע הודעה כשנשארים מעט קרדיטים', def: true },
      { key: 'lowBalance', hidden: true, type: 'count', label: 'כשנשארים פחות מ', hint: 'מספר הקרדיטים שמתחתיו נתריע', min: 0, max: 99, def: 5, dependsOn: 'lowOn', unit: 'diamond' },
    ],
  },
  {
    title: 'תצוגה',
    items: [
      { key: 'fontSize', type: 'segmented', display: 'icons', icons: ['fontSmall', 'fontMedium', 'fontLarge'], label: 'גודל הגופן', hint: 'גודל הטקסט של התשובה', options: [['small', 'קטן'], ['medium', 'בינוני'], ['large', 'גדול']], def: 'medium' },
      { key: 'quoteView', type: 'segmented', display: 'icons', icons: ['clip', 'text'], label: 'הציטוטים יוצגו כ', hint: 'ברירת מחדל לכל הספרים. אפשר לשנות לכל ספר בנפרד', options: [['clip', 'גזיר'], ['text', 'טקסט']], def: 'text' },
    ],
  },
];

const ICON_SVG = {
  // same T / clip icons as the text-clip toggle in the books list
  text: ico('view-text', 24),
  clip: ico('view-clip', 24),
  // the Hebrew letter alef in three sizes
  fontSmall: '<span class="aleph aleph--s" aria-hidden="true">א</span>',
  fontMedium: '<span class="aleph aleph--m" aria-hidden="true">א</span>',
  fontLarge: '<span class="aleph aleph--l" aria-hidden="true">א</span>',
};
const SPARKLES = '<svg class="settings-row__icon" viewBox="0 0 28 28" aria-hidden="true"><path d="M12.5 9.5C13 13 14.5 14.5 18 15C14.5 15.5 13 17 12.5 20.5C12 17 10.5 15.5 7 15C10.5 14.5 12 13 12.5 9.5Z"/><path d="M18.5 7C18.7 8.6 19.4 9.3 21 9.5C19.4 9.7 18.7 10.4 18.5 12C18.3 10.4 17.6 9.7 16 9.5C17.6 9.3 18.3 8.6 18.5 7Z"/></svg>';

const KEY = 'otzar-chat-settings';
// How much to read is set by hand (top group). How to search is one switch, "smart mode" (default on): the system picks the
// engine options (word forms, word order, nikud, OCR variants, word distance) by itself.
const defaults = () => Object.fromEntries(SETTINGS_GROUPS.flatMap(g => g.items).map(i => [i.key, i.def]));
let values = defaults();
try { values = { ...values, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* storage may be unavailable */ }
const LEVEL_KEY = 'otzar-chat-level'; // the depth button and the "how many sources" scale are one setting
if (!LEVELS.some(l => l.id === values.books)) { let l = null; try { l = localStorage.getItem(LEVEL_KEY); } catch {} values.books = LEVELS.some(x => x.id === l) ? l : DEFAULT_LEVEL; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(values)); } catch { /* ignore */ } };
export const getSettings = () => ({ ...values });

// ---- Guidelines for the answer: short instructions the user adds, edits and removes; the active ones go to the model with every question ----
const INSTR_KEY = 'otzar-chat-instructions';
const EXAMPLE_LEAD = 'לדוגמה: '; // the example in an empty field starts with this
const INSTR_EXAMPLES = ['פסוק לפי המנהג הספרדי', 'פסוק לפי המנהג האשכנזי', 'הבא רק ציטוטים מהראשונים', 'ענה בקצרה ובנקודות', 'הוסף בסוף הסבר פשוט בכמה שורות', 'ציין מקור לכל טענה'];
let instructions = [];
try { const v = JSON.parse(localStorage.getItem(INSTR_KEY)); if (Array.isArray(v)) instructions = v.filter(x => x && typeof x.text === 'string'); } catch { /* none yet */ }
const saveInstructions = () => { try { localStorage.setItem(INSTR_KEY, JSON.stringify(instructions)); } catch { /* ignore */ } };
export const getInstructions = () => instructions.filter(i => i.on !== false && i.text.trim()).map(i => i.text.trim());
let refresh = null; // set by initSettings: re-syncs the controls
// Lets the rest of the page change one setting (e.g. the text / clip toggle) and keep the settings screen in step.
export function setSetting(key, value) { values[key] = value; save(); refresh?.(); }

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

export function initSettings({ view, openBtn, onChange, getBalance }) {
  const body = view.querySelector('.settings-body');
  const back = view.querySelector('.settings-back');
  const controls = new Map();
  const rows = new Map();
  const allItems = SETTINGS_GROUPS.flatMap(g => g.items);

  const emit = () => { save(); onChange?.(getSettings()); };

  for (const group of SETTINGS_GROUPS) {
    if (group.type !== 'instructions' && group.items.every(i => i.hidden)) continue; // a group with nothing to show (smart mode stays on, silently)
    const section = el('section', 'settings-group');
    section.append(el('h3', 'settings-group__title', group.title));
    if (group.type === 'instructions') { section.append(buildInstructions()); body.append(section); continue; }
    const card = el('div', 'settings-card' + (group.compact ? ' is-compact' : ''));
    if (group.balance && getBalance) {
      const row = el('div', 'settings-balance');
      const left = el('span', 'settings-balance__text');
      const refreshBalance = () => { const n = getBalance(); left.innerHTML = 'יתרת הקרדיטים <span class="credit-amount">' + ico('coins', 24) + '<strong>' + n + '</strong></span>'; left.setAttribute('aria-label', 'יתרת הקרדיטים: ' + n); }; // the number + the coins icon
      refreshBalance(); view.addEventListener('transitionend', refreshBalance); openBtn.addEventListener('click', refreshBalance);
      const buy = el('button', 'settings-balance__buy', 'לרכישת קרדיטים'); buy.type = 'button';
      buy.addEventListener('click', () => document.dispatchEvent(new CustomEvent('otzar:buy-diamonds')));
      row.append(left, buy); card.append(row);
    }
    for (const item of group.items) {
      const row = el('div', 'settings-row' + (item.type === 'scale' ? ' is-scale' : ''));
      const text = el('div', 'settings-row__text');
      const label = el('label', 'settings-row__label', item.label);
      const id = `setting-${item.key}`;
      label.htmlFor = id;
      if (item.help) {
        // compact: the explanation moves into a (?) tooltip next to the label
        const help = el('button', 'settings-help');
        help.type = 'button';
        help.dataset.tip = item.hint;
        help.setAttribute('aria-label', item.hint);
        help.innerHTML = ico('help', 24);
        const head = el('div', 'settings-row__head');
        if (item.icon === 'sparkles') head.insertAdjacentHTML('beforeend', SPARKLES);
        head.append(label, help);
        text.append(head);
      } else text.append(label, el('span', 'settings-row__hint', item.hint));
      let control;
      if (item.hidden) continue; // kept in the values, not in the screen
      if (item.type === 'level') {
        // three fixed steps (little / medium / a lot), shown as 1-2-3 in the −/+ stepper
        control = el('div', 'stepper');
        const minus = el('button', 'stepper__btn'), plus = el('button', 'stepper__btn');
        minus.type = plus.type = 'button';
        minus.setAttribute('aria-label', 'פחות'); plus.setAttribute('aria-label', 'יותר');
        minus.innerHTML = ico('minus', 24);
        plus.innerHTML = ico('plus', 24);
        const input = el('input', 'stepper__input');
        input.id = id; input.readOnly = true; input.setAttribute('aria-label', item.label + ' (1 עד 3)');
        const stepIdx = () => item.levels.reduce((best, lv, i) => (Math.abs(lv - Number(values[item.key])) < Math.abs(item.levels[best] - Number(values[item.key])) ? i : best), 0);
        const go = d => { values[item.key] = item.levels[Math.max(0, Math.min(2, stepIdx() + d))]; syncAll(); emit(); };
        minus.addEventListener('click', () => go(-1));
        plus.addEventListener('click', () => go(1));
        control.input = input; control.minus = minus; control.plus = plus; control.stepIdx = stepIdx;
        control.append(plus, input, minus);
      } else if (item.type === 'scale') {
        // a track with a dot per step (the first on the right), filled up to the chosen one; under each: its name and, if it costs, the diamonds
        control = el('div', 'scale');
        control.setAttribute('role', 'radiogroup');
        control.id = id;
        control.style.setProperty('--stops', item.options.length);
        control.append(el('span', 'scale__rail'), el('span', 'scale__fill'));
        item.options.forEach(([value, label], idx) => { const cost = null; // no price per question (the store's rule)
          const b = el('button', 'scale__stop');
          b.type = 'button'; b.dataset.value = value; b.dataset.idx = idx; b.setAttribute('role', 'radio');
          b.style.setProperty('--i', idx);
          b.innerHTML = '<span class="scale__dot"></span><span class="scale__label"></span>' + (cost != null ? '<span class="scale__cost"><span class="scale__plus">+</span><span class="scale__n"></span><span class="scale__unit"></span></span>' : '');
          b.querySelector('.scale__label').textContent = label;
          if (cost != null) { b.querySelector('.scale__n').textContent = cost; b.querySelector('.scale__unit').textContent = ' ' + (cost === 1 ? 'קרדיט' : 'קרדיטים'); }
          b.addEventListener('click', () => {
            values[item.key] = value;
            if (item.levelSync) { try { localStorage.setItem(LEVEL_KEY, value); } catch {} document.dispatchEvent(new CustomEvent('otzar:level-set', { detail: value })); }
            syncAll(); emit();
          });
          control.append(b);
        });
      } else if (item.type === 'count') {
        control = el('div', 'stepper');
        const minus = el('button', 'stepper__btn'), plus = el('button', 'stepper__btn');
        minus.type = plus.type = 'button';
        minus.setAttribute('aria-label', 'פחות'); plus.setAttribute('aria-label', 'יותר');
        minus.innerHTML = ico('minus', 24); plus.innerHTML = ico('plus', 24);
        const input = el('input', 'stepper__input');
        input.id = id; input.readOnly = true; input.setAttribute('aria-label', item.label);
        const go = d => { values[item.key] = Math.max(item.min, Math.min(item.max, Number(values[item.key]) + d)); syncAll(); emit(); };
        minus.addEventListener('click', () => go(-1)); plus.addEventListener('click', () => go(1));
        control.input = input; control.minus = minus; control.plus = plus; control.isCount = true;
        if (item.unit === 'diamond') { const val = el('span', 'stepper__val'); val.append(input); val.append(el('span', 'stepper__unit', 'קרדיטים')); control.append(plus, val, minus); }
        else control.append(plus, input, minus);
      } else if (item.type === 'switch') {
        control = el('button', 'switch');
        control.type = 'button';
        control.setAttribute('role', 'switch');
        control.id = id;
        control.append(el('span', 'switch__knob'));
        control.addEventListener('click', () => { values[item.key] = !values[item.key]; syncAll(); emit(); });
      } else if (item.type === 'segmented' && item.display === 'icons') {
        // the same icon toggle as text / clip in the books list
        control = el('div', 'seg-toggle');
        control.setAttribute('role', 'group');
        control.id = id;
        item.options.forEach(([value, text], idx) => {
          const b = el('button', 'seg-toggle__btn');
          b.type = 'button'; b.dataset.value = value; b.dataset.tip = text; b.setAttribute('aria-label', text);
          b.innerHTML = ICON_SVG[item.icons[idx]];
          b.addEventListener('click', () => { values[item.key] = value; syncAll(); emit(); });
          control.append(b);
        });
      } else if (item.type === 'segmented') {
        control = el('div', 'seg-choice');
        control.setAttribute('role', 'radiogroup');
        control.id = id;
        for (const [value, text] of item.options) {
          const b = el('button', 'seg-choice__btn', text);
          b.type = 'button'; b.dataset.value = value; b.setAttribute('role', 'radio');
          b.addEventListener('click', () => { values[item.key] = value; syncAll(); emit(); });
          control.append(b);
        }
      } else {
        control = el('input', 'settings-number');
        control.type = 'number';
        control.id = id;
        control.min = item.min; control.max = item.max; control.inputMode = 'numeric';
        control.addEventListener('change', () => {
          const n = Math.round(Number(control.value));
          values[item.key] = Number.isFinite(n) ? Math.min(item.max, Math.max(item.min, n)) : item.def;
          syncAll(); emit();
        });
      }
      controls.set(item.key, control);
      if (item.dependsOn && rows.get(item.dependsOn)) {
        const parent = rows.get(item.dependsOn);
        const sub = el('div', 'settings-sub');
        const end = el('span', 'settings-sub__end'); end.append(control);
        const inner = el('div', 'settings-sub__inner'); inner.append(el('span', 'settings-sub__label', item.label), end);
        sub.append(inner);
        parent.append(sub);
        rows.set(item.key, sub);
        continue;
      }
      rows.set(item.key, row);
      row.append(text, control);
      card.append(row);
    }
    section.append(card);
    body.append(section);
  }

  function buildInstructions() {
    // One field per guideline. An empty field shows the examples one after the other as its placeholder. While a field has
    // unsaved text it has a ✓ (keep) and a ✕ (cancel); a saved, untouched one has a ✕ that removes it. The + adds another field.
    const card = el('div', 'settings-card instr');
    const rows = instructions.map(it => ({ saved: it.text, text: it.text }));
    if (!rows.length) rows.push({ saved: '', text: '' });
    const list = el('div', 'instr__fields');
    const addBtn = el('button', 'instr__more'); addBtn.type = 'button'; addBtn.innerHTML = ico('plus', 24) + '<span>הנחיה נוספת</span>';
    let exIdx = 0;
    const persist = () => { instructions = rows.filter(r => r.saved).map(r => ({ text: r.saved, on: true })); saveInstructions(); };
    const draftExists = () => rows.some(r => !r.saved && !r.text.trim());
    const render = () => {
      list.replaceChildren(...rows.map((row, idx) => {
        const line = el('div', 'instr__field');
        const input = el('input', 'instr__input'); input.type = 'text'; input.value = row.text; input.maxLength = 200;
        const wrap = el('div', 'instr__wrap');
        const ph = el('span', 'instr__ph'); ph.append(el('span', 'instr__ph-text', EXAMPLE_LEAD + INSTR_EXAMPLES[(exIdx + idx) % INSTR_EXAMPLES.length])); ph.setAttribute('aria-hidden', 'true');
        input.setAttribute('aria-label', 'הנחיה לתשובה');
        const showPh = () => { ph.hidden = !!input.value; };
        // the same two buttons as when an answer is edited in the chat: plain "ביטול" and the orange "שמירה"
        const ok = el('button', 'edit-bar__save', 'שמירה'); ok.type = 'button';
        const no = el('button', 'edit-bar__cancel', 'ביטול'); no.type = 'button';
        const bar = el('div', 'instr__bar'); bar.append(no, ok);
        // a red trash at the end of the field removes the guideline
        const del = el('button', 'instr__del'); del.type = 'button'; del.innerHTML = ico('trash', 24);
        del.setAttribute('aria-label', 'מחיקת ההנחיה'); del.dataset.tip = 'מחיקה';
        const dirty = () => row.text.trim() !== (row.saved || '');
        const sync = () => {
          const d = dirty();
          ok.hidden = !d;
          bar.hidden = !d; // ביטול / שמירה only while the text is being changed
          del.hidden = !row.saved && !row.text.trim() && rows.length < 2; // nothing to delete in the one empty field
          addBtn.disabled = draftExists();
        };
        const confirm = () => { const t = row.text.trim(); if (!t) return; row.saved = t; row.text = t; persist(); render(); };
        input.addEventListener('input', () => { row.text = input.value; showPh(); sync(); });
        input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); confirm(); } if (e.key === 'Escape') { e.stopPropagation(); row.text = row.saved || ''; input.value = row.text; sync(); } });
        ok.addEventListener('click', confirm);
        no.addEventListener('click', () => { row.text = row.saved || ''; if (!row.saved && rows.length > 1) rows.splice(idx, 1); render(); });
        del.addEventListener('click', () => { rows.splice(idx, 1); if (!rows.length) rows.push({ saved: '', text: '' }); persist(); render(); });
        showPh(); sync();
        wrap.append(input, ph, del);
        line.append(wrap, bar);
        return line;
      }));
      addBtn.disabled = draftExists();
    };
    addBtn.addEventListener('click', () => { if (draftExists()) return; rows.push({ saved: '', text: '' }); render(); list.lastElementChild.querySelector('input').focus(); });
    // the placeholder of the empty fields changes by itself, one example after the other
    setInterval(() => {
      exIdx++;
      list.querySelectorAll('.instr__ph').forEach((ph, idx) => {
        if (ph.hidden) return;
        const next = el('span', 'instr__ph-text', EXAMPLE_LEAD + INSTR_EXAMPLES[(exIdx + idx) % INSTR_EXAMPLES.length]);
        const old = ph.querySelector('.instr__ph-text:not(.is-out)');
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { ph.replaceChildren(next); return; }
        // the new example rises in while the old one floats up and fades: the two overlap, so the field is never empty
        if (old) { old.classList.add('is-out'); setTimeout(() => old.remove(), 600); }
        next.classList.add('is-in');
        ph.append(next);
      });
    }, 4200);
    render();
    card.append(list, addBtn);
    return card;
  }

  const reset = el('button', 'settings-reset');
  reset.innerHTML = ico('reset', 24) + 'איפוס לברירת המחדל';
  reset.type = 'button';
  reset.addEventListener('click', () => { values = defaults(); syncAll(); emit(); });
  view.querySelector('.settings-footer').prepend(reset); // the footer holds only the reset: every change is saved as it is made, there is no OK button

  function syncAll() { allItems.forEach(sync); }
  function sync(item) {
    const c = controls.get(item.key);
    if (!c) return;
    if (item.dependsOn) {
      const off = !values[item.dependsOn];
      rows.get(item.key).classList.toggle('is-disabled', off); rows.get(item.key).classList.toggle('is-collapsed', off && rows.get(item.key).classList.contains('settings-sub')); // the number shows only while its switch is on
      c.disabled = off; c.disabledByDep = off;
    }
    if (item.type === 'scale') {
      const idx = Math.max(0, item.options.findIndex(o => o[0] === values[item.key]));
      c.style.setProperty('--idx', idx);
      c.classList.toggle('is-max', idx === item.options.length - 1); // at the top step the track is filled to its end
      c.querySelectorAll('.scale__stop').forEach((b, i) => { b.classList.toggle('is-active', i === idx); b.classList.toggle('is-passed', i <= idx); b.setAttribute('aria-checked', String(i === idx)); });
    } else if (c.isCount) {
      const v = Number(values[item.key]);
      c.input.value = v; c.minus.disabled = v <= item.min || !!c.disabledByDep; c.plus.disabled = v >= item.max || !!c.disabledByDep;
    } else if (item.type === 'level') {
      const idx = c.stepIdx();
      c.input.value = idx + 1;
      c.minus.disabled = idx <= 0;
      c.plus.disabled = idx >= 2;
    } else if (item.type === 'segmented') c.querySelectorAll('[data-value]').forEach(b => { const on = b.dataset.value === values[item.key]; b.classList.toggle('is-active', on); b.setAttribute(item.display === 'icons' ? 'aria-pressed' : 'aria-checked', String(on)); });
    else if (item.type === 'switch') { c.setAttribute('aria-checked', String(!!values[item.key])); c.classList.toggle('is-on', !!values[item.key]); }
    else c.value = values[item.key];
  }
  syncAll();
  refresh = syncAll;
  document.addEventListener('otzar:level-set', e => { if (values.books !== e.detail) { values.books = e.detail; save(); syncAll(); } });

  const open = () => { view.hidden = false; view.tabIndex = -1; view.focus({ preventScroll: true }); };
  const close = () => { view.hidden = true; openBtn.focus(); };
  openBtn.addEventListener('click', open);
  back.addEventListener('click', close);
  view.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  return { open, close };
}
