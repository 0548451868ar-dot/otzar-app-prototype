import { parseCSS, splitSelectors, specificity } from './css-parse.js';
// Design-system audit for the chat panel.
// Open the chat with ?audit=1 (add &embed=1 for the panel alone) and run  await window.__audit()  in the console.
// It walks every screen / state, measures every visible element against system.json and returns the deviations.
const $ = s => document.querySelector(s);
const wait = ms => new Promise(r => setTimeout(r, ms));

const toHex = c => {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b, a = 1] = m[1].split(',').map(Number);
  if (a === 0) return null;
  const hex = '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  return { hex, alpha: a };
};
const dist = (h1, h2) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const a = p(h1), b = p(h2); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };

function nameOf(el) {
  const parts = [];
  for (let n = el; n && n !== document.body && parts.length < 3; n = n.parentElement) {
    const c = typeof n.className === 'string' ? n.className.trim().split(/\s+/)[0] : (n.getAttribute('class') ?? '').split(/\s+/)[0];
    parts.unshift(c || n.tagName.toLowerCase());
  }
  return parts.join(' > ');
}
const isVisible = el => {
  const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
  if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') return false; // opacity:0 (hover-only controls) still counts
  for (let n = el.parentElement; n; n = n.parentElement) if (getComputedStyle(n).display === 'none' || getComputedStyle(n).visibility === 'hidden') return false;
  return true;
};

function measure(sys, state, found) {
  const colors = sys.colors;
  const near = hex => Object.entries(colors).sort((a, b) => dist(hex, a[0]) - dist(hex, b[0]))[0];
  const add = (type, value, el, extra = '') => {
    const key = type + '|' + value + '|' + nameOf(el);
    const f = found.get(key) ?? { type, value, where: nameOf(el), states: new Set(), count: 0, sample: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24), extra };
    f.states.add(state); f.count++; found.set(key, f);
  };
  const colorCheck = (kind, css, el) => {
    const c = toHex(css); if (!c) return;
    if (c.alpha < 1) { add('color', kind + ' ' + css + ' (transparent colour)', el, 'use a solid token'); return; }
    if (!colors[c.hex]) { const [nh, nn] = near(c.hex); add('color', kind + ' ' + c.hex, el, 'nearest token ' + nn + ' ' + nh); }
  };
  const scope = [...document.querySelectorAll('.chat-panel *, .chat-tab, .chat-tab *')];
  for (const el of scope) {
    if (!isVisible(el)) continue;
    const cs = getComputedStyle(el);
    const isSvgPart = el instanceof SVGElement && !(el instanceof SVGSVGElement);
    // text
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (own && !isSvgPart) {
      colorCheck('text', cs.color, el);
      const fam = cs.fontFamily.split(',')[0].replace(/"/g, '').trim();
      const size = parseFloat(cs.fontSize), weight = Number(cs.fontWeight);
      const lh = cs.lineHeight === 'normal' ? 'normal' : Math.round(parseFloat(cs.lineHeight) * 10) / 10;
      const ok = sys.type.some(t => t[0] === fam && t[1] === weight && t[2] === size && t[3] === lh);
      if (!ok) add('type', `${fam} ${weight} ${size}/${lh}`, el);
    }
    // surfaces
    colorCheck('background', cs.backgroundColor, el);
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (cs['border' + side + 'Style'] !== 'none' && parseFloat(cs['border' + side + 'Width']) > 0) colorCheck('border', cs['border' + side + 'Color'], el);
    // svg icons
    if (el instanceof SVGSVGElement && el.closest('button, .cite, .empty-state, .history-item, .level-btn, .chat-tab, .history-search, .settings-row')) {
      const w = Math.round(parseFloat(getComputedStyle(el).width)); // layout size, not affected by a running transform animation
      if (!sys.iconSizes.includes(w)) add('icon', w + 'px size', el);
      const path = el.querySelector('path, circle, rect');
      if (path) {
        const pc = getComputedStyle(path);
        const sw = parseFloat(pc.strokeWidth);
        if (pc.stroke !== 'none') {
          // stroke width is in svg user units: convert to rendered px
          const vb = el.viewBox.baseVal; const scale = vb && vb.width ? w / vb.width : 1;
          const px = Math.round(sw * (pc.vectorEffect === 'non-scaling-stroke' ? 1 : scale) * 100) / 100; // non-scaling strokes are already screen px
          if (!sys.iconStroke.includes(px)) add('icon', 'stroke ' + px + 'px', el);
          colorCheck('icon stroke', pc.stroke, el);
        }
        if (pc.fill !== 'none' && !pc.fill.startsWith('url')) colorCheck('icon fill', pc.fill, el);
      }
    }
    // radius
    const radii = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(c => cs['border' + c + 'Radius']);
    for (const r of radii) {
      const v = parseFloat(r); if (!v) continue;
      const pct = r.includes('%');
      const box = el.getBoundingClientRect();
      const pill = pct || v >= Math.min(box.width, box.height) / 2 - 0.5;
      if (!pill && !sys.radii.includes(v)) add('radius', r, el);
    }
    // shadow
    if (cs.boxShadow !== 'none' && !(sys.shadowIgnore ?? []).some(sel => el.matches(sel))) { // the floating button's glow is a one-off effect
      const parts = cs.boxShadow.split(/,(?![^(]*\))/).map(s => s.trim()).filter(s => !/inset/.test(s));
      for (const p of parts) if (!sys.shadows.includes(p)) add('shadow', p, el);
    }
    // spacing
    const sp = [];
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) { sp.push(['padding ' + side, cs['padding' + side]]); sp.push(['margin ' + side, cs['margin' + side]]); }
    sp.push(['gap', cs.columnGap], ['row-gap', cs.rowGap]);
    for (const [k, v] of sp) {
      if (v === 'normal' || v === 'auto' || v === '0px') continue;
      const n = parseFloat(v); if (!Number.isFinite(n)) continue;
      if (Math.abs(n) > 64) continue; // auto margins / layout-driven
      if (!sys.spacing.includes(Math.abs(n))) add('spacing', k.split(' ')[0] + ' ' + n + 'px', el);
    }
    // motion
    const td = cs.transitionDuration.split(',').map(s => parseFloat(s)).filter(Boolean);
    for (const d of td) if (!sys.transitionSeconds.includes(d)) add('motion', d + 's transition', el);
  }
}

// -- drive the UI through its states --
const menuItem = async t => { document.querySelector('.chat-more')?.click(); await new Promise(r => setTimeout(r, 150)); [...document.querySelectorAll('.chat-header__menu .history-menu__item')].find(b => b.textContent.includes(t))?.click(); await new Promise(r => setTimeout(r, 150)); };
const click = s => { const n = typeof s === 'string' ? $(s) : s; n?.click(); };
async function states(onSnap) {
  const snap = async label => { await wait(450); await onSnap(label); };
  const panelOpen = () => $('.chat-panel') && !$('.chat-panel').classList.contains('is-closed');
  if (!panelOpen()) { click('.chat-tab'); await wait(500); }
  await snap('floating button / home');
  click('.empty-state__example'); await snap('home with example filled');
  const input = $('.question-box__input'); input.dispatchEvent(new Event('input')); input.focus();
  const tabs = $('.scope-tabs'); const tabEls = [...document.querySelectorAll('.scope-tab')];
  tabs.style.cssText = 'max-height:none;opacity:1;visibility:visible;overflow:visible;margin-top:4px;transition:none';
  tabEls.forEach(t => { t.style.cssText = 'opacity:1;transform:none;transition:none'; });
  await snap('field focused (tabs visible)');
  tabs.removeAttribute('style'); tabEls.forEach(t => t.removeAttribute('style'));
  $('.question-box').requestSubmit(); await wait(1200); await snap('thinking');
  await wait(7500); await snap('answer');
  click('.book-item__row'); await snap('book open · text');
  click('.book-toggle button:last-child'); await snap('book open · clip');
  click('.book-toggle button:first-child'); await wait(300);
  const badge = $('.cite__badge'); badge?.scrollIntoView({ block: 'center' }); badge?.click(); await snap('source card (pinned)');
  click('.preview-close'); await wait(200);
  click('.level-btn'); await snap('depth menu'); click('.level-btn'); await wait(200);
  await menuItem('היסטוריה'); await snap('history');
  click('.history-item__more'); await snap('history item menu'); document.dispatchEvent(new MouseEvent('click')); await wait(100);
  click('.history-find'); await snap('history search'); click('.history-back'); await wait(250);
  click('.question-box__settings'); await snap('settings'); const sc = $('.settings-body'); if (sc) { sc.scrollTop = sc.scrollHeight; await snap('settings (bottom)'); } click('.settings-back'); await wait(250);
  await menuItem('היסטוריה'); click('.history-new'); await wait(200); await snap('new chat');
  // diamonds: an expensive question asks for confirmation
  click('.level-btn'); await wait(200); [...document.querySelectorAll('.level-option')].at(-1)?.click(); await wait(200);
  const q2 = $('.question-box__input'); q2.value = 'שאלה לבדיקה'; q2.dispatchEvent(new Event('input')); $('.question-box').requestSubmit(); await snap('confirm notice');
  click('.chat-notice__btn:not(.is-primary)'); await wait(200); q2.value = ''; q2.dispatchEvent(new Event('input'));
  click('.chat-panel > .chat-header .chat-close'); await wait(500); await snap('closed (floating button)');
}

export async function runAudit() {
  const sys = await (await fetch('system.json')).json();
  const found = new Map();
  await states(async label => measure(sys, label, found));
  const rows = [...found.values()].map(f => ({ ...f, states: [...f.states] })).sort((a, b) => a.type.localeCompare(b.type) || b.count - a.count);
  const summary = {};
  for (const r of rows) summary[r.type] = (summary[r.type] ?? 0) + 1;
  window.__auditResult = { summary, rows };
  return { summary, rows };
}
window.__audit = runAudit;

// ---- visual regression: snapshot every visible element in every state, then compare after a refactor ----
const PROPS = ['display', 'position', 'width', 'height', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderTopColor', 'borderTopLeftRadius', 'borderBottomRightRadius', 'backgroundColor', 'color', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'textAlign', 'textDecorationLine', 'columnGap', 'rowGap', 'opacity', 'boxShadow', 'overflow', 'flexDirection', 'justifyContent', 'alignItems', 'strokeWidth', 'stroke', 'fill', 'left', 'top', 'right', 'bottom', 'zIndex', 'transform', 'backgroundImage', 'backgroundSize', 'backgroundRepeat', 'backgroundPosition', 'zoom', 'cursor'];
function pathOf(el) { const parts = []; for (let n = el; n && n !== document.body; n = n.parentElement) { const same = n.parentElement ? [...n.parentElement.children].indexOf(n) : 0; parts.unshift(n.tagName.toLowerCase() + same); } return parts.join('/'); }
function capture(label, store) {
  for (const el of document.querySelectorAll('.stage, .stage > *, .chat-panel *, .chat-tab *')) {
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (!isVisible(el)) { store[label + '|' + pathOf(el)] = { display: cs.display, visibility: cs.visibility, opacity: cs.opacity, hiddenElement: 1 }; continue; }
    const rec = {}; for (const p of PROPS) rec[p] = cs[p];
    rec.x = Math.round(r.x); rec.y = Math.round(r.y); rec.w = Math.round(r.width * 10) / 10; rec.h = Math.round(r.height * 10) / 10;
    store[label + '|' + pathOf(el)] = rec;
  }
}
export async function snapshot(name = 'baseline') {
  const store = {};
  await states(async label => capture(label, store));
  try { localStorage.setItem('otzar-snapshot-' + name, JSON.stringify(store)); } catch (e) { return { error: String(e), elements: Object.keys(store).length }; }
  return { saved: name, elements: Object.keys(store).length, kb: Math.round(JSON.stringify(store).length / 1024) };
}
export async function compare(name = 'baseline') {
  const base = JSON.parse(localStorage.getItem('otzar-snapshot-' + name) ?? 'null');
  if (!base) return { error: 'no snapshot named ' + name };
  const now = {};
  await states(async label => capture(label, now));
  const diffs = []; let missing = 0, added = 0;
  for (const [k, rec] of Object.entries(base)) { const cur = now[k]; if (!cur) { missing++; if (diffs.length < 60) diffs.push({ key: k, change: 'missing now' }); continue; } const ch = []; for (const p of Object.keys(rec)) if (String(rec[p]) !== String(cur[p])) { if ((p === 'x' || p === 'y') ) continue; ch.push(p + ': ' + rec[p] + ' → ' + cur[p]); } if (ch.length && diffs.length < 60) diffs.push({ key: k, change: ch.slice(0, 6).join(' | ') }); else if (ch.length) diffs.push(null); }
  const addedKeys = []; for (const k of Object.keys(now)) if (!base[k]) { added++; if (addedKeys.length < 40) addedKeys.push(k.replace('div0/main0/', '') + ' ' + now[k].width + 'x' + now[k].height + ' ' + now[k].display); }
  const real = diffs.filter(Boolean);
  return { compared: Object.keys(base).length, changedElements: diffs.length, missing, added, addedKeys, sample: real.slice(0, 25) };
}
window.__snapshot = snapshot;
window.__compare = compare;

// ---- CSS cascade analysis: which declarations of styles.css ever win on a visible element, in any state? ----
const VOLATILE = /:(hover|focus|focus-within|focus-visible|active|visited|target|checked|disabled|enabled|placeholder-shown|read-only|indeterminate|-webkit-[-\w]+|-moz-[-\w]+)|::/;
export async function analyzeCss(save = true) {
  const text = await (await fetch('styles.css?' + Date.now())).text();
  const { items } = parseCSS(text);
  const rules = items.map((it, idx) => ({ ...it, idx })).filter(it => it.kind === 'rule');
  const root = getComputedStyle(document.documentElement);
  const resolveVars = v => { for (let k = 0; k < 6 && v.includes('var('); k++) v = v.replace(/var\(\s*(--[-\w]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g, (m, name, fb) => root.getPropertyValue(name).trim() || fb || ''); return v; };
  const scratch = document.createElement('div');
  const longhands = (prop, value) => {
    if (prop.startsWith('--')) return [prop];
    scratch.style.cssText = ''; scratch.style.setProperty(prop, resolveVars(value));
    const out = []; for (let i = 0; i < scratch.style.length; i++) out.push(scratch.style[i]);
    return out.length ? out : [prop];
  };
  for (const r of rules) {
    r.sels = splitSelectors(r.selector).map(sel => ({ sel, spec: specificity(sel), volatile: VOLATILE.test(sel) || /@keyframes/.test(sel) }));
    r.keepAll = !!r.ctx || r.sels.some(x => x.volatile) || /^:root/.test(r.selector);
    r.lh = r.decls.map(d => longhands(d.prop, d.value));
    r.live = r.decls.map(() => false); r.matched = false;
  }
  const analyzable = rules.filter(r => !r.keepAll);
  const seen = new Set();
  const sigOf = el => { const parts = []; for (let n = el; n && n !== document.documentElement; n = n.parentElement) parts.push(n.tagName + '.' + (typeof n.className === 'string' ? n.className : n.getAttribute('class') ?? '') + (n.parentElement ? '#' + [...n.parentElement.children].indexOf(n) + (n === n.parentElement.lastElementChild ? 'L' : '') : '') + ['aria-pressed', 'aria-expanded', 'aria-checked'].map(a => n.getAttribute(a) ?? '').join('') + ['hidden', 'disabled', 'readonly', 'open'].map(a => (n.hasAttribute(a) ? a : '')).join('')); return parts.join('<'); };
  const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
  const analyze = el => {
    const win = new Map();
    for (const r of analyzable) {
      let best = null;
      for (const x of r.sels) { let m = false; try { m = el.matches(x.sel); } catch { r.keepAll = true; } if (m && (!best || cmp(x.spec, best) > 0)) best = x.spec; }
      if (!best) continue;
      r.matched = true;
      r.decls.forEach((d, j) => { if (d.prop.startsWith('--')) { r.live[j] = true; return; } for (const lh of r.lh[j]) { const key = [d.important ? 1 : 0, ...best, r.idx, j]; const cur = win.get(lh); if (!cur || cmp(key, cur.key) > 0) win.set(lh, { key, r, j }); } });
    }
    for (const w of win.values()) w.r.live[w.j] = true;
  };
  await states(async label => {
    for (const el of document.querySelectorAll('.chat-panel *, .chat-panel, .chat-tab, .chat-tab *, .stage')) {
      const sig = sigOf(el); if (seen.has(sig)) continue; seen.add(sig); analyze(el);
    }
  });
  const deadDecls = [], unreached = [], fullyDead = []; let keepAll = 0;
  for (const r of rules) {
    if (r.keepAll) { keepAll++; continue; }
    if (!r.matched) { unreached.push({ s: r.start, e: r.end, sel: r.selector.slice(0, 90) }); continue; }
    const dead = r.decls.map((d, j) => (!r.live[j] ? j : -1)).filter(j => j >= 0);
    if (dead.length === r.decls.length) fullyDead.push({ s: r.start, e: r.end, sel: r.selector.slice(0, 90) });
    else for (const j of dead) deadDecls.push({ s: r.decls[j].start, e: r.decls[j].end, p: r.decls[j].prop, sel: r.selector.slice(0, 60) });
  }
  const out = { textLength: text.length, rules: rules.length, keepAll, analyzedSignatures: seen.size, deadDecls, fullyDead, unreached };
  if (save) await fetch('/api/dev-save?name=css-analysis.json', { method: 'POST', body: JSON.stringify(out) });
  return { textLength: text.length, rules: rules.length, keepAll, signatures: seen.size, deadDecls: deadDecls.length, fullyDead: fullyDead.length, unreached: unreached.length };
}
window.__analyzeCss = analyzeCss;

// ---- hover / focus / active audit: mirror every :hover / :focus / :active rule onto data-force attributes, then force them on ----
function mirrorStateRules() {
  const style = document.createElement('style'); style.id = 'audit-force'; document.head.append(style);
  const re = /:(hover|focus-visible|focus-within|focus|active)\b/;
  const map = { hover: '[data-force~="hover"]', 'focus-visible': '[data-force~="focus"]', focus: '[data-force~="focus"]', 'focus-within': '[data-force~="within"]', active: '[data-force~="active"]' };
  let n = 0;
  const walk = rules => { for (const r of rules) {
    if (r.cssRules && !r.selectorText) { walk(r.cssRules); continue; }
    if (!r.selectorText || !re.test(r.selectorText)) continue;
    const sel = r.selectorText.replace(/:(hover|focus-visible|focus-within|focus|active)\b/g, (m, k) => map[k]);
    try { style.sheet.insertRule(sel + '{' + r.style.cssText + '}', style.sheet.cssRules.length); n++; } catch { /* unsupported selector */ }
  } };
  for (const sheet of document.styleSheets) { if (!sheet.href || !sheet.href.includes('styles.css')) continue; try { walk(sheet.cssRules); } catch { /* cross-origin */ } }
  return n;
}
export async function runForcedAudit() {
  const sys = await (await fetch('system.json')).json();
  const found = new Map();
  const mirrored = mirrorStateRules();
  await states(async label => {
    document.querySelectorAll('.chat-panel *, .chat-tab, .chat-tab *').forEach(el => el.setAttribute('data-force', 'hover focus within active'));
    await wait(250);
    measure(sys, label + ' (forced hover/focus/active)', found);
  });
  const rows = [...found.values()].map(f => ({ ...f, states: [...f.states] })).sort((a, b) => a.type.localeCompare(b.type) || b.count - a.count);
  const summary = {}; for (const r of rows) summary[r.type] = (summary[r.type] ?? 0) + 1;
  window.__forcedResult = { summary, rows };
  return { mirrored, summary, total: rows.length };
}
window.__auditForced = runForcedAudit;
