// Otzar AI: what the person has, as the store sells it ("מוצרי AI בחנות", 30.11.2026):
//   a monthly package (רישיון לחודש) — zuzim for the month, lost at its end; valid for a month from the day of payment
//   top-ups (השלמות) — extra zuzim, carried from month to month while a package stays active; lost after a day without one
//   charging: the month's zuzim first, then the top-ups
// States: guest (not signed in to Otzar HaChochma: no chat) · none (no active package: new, or the package ended) · active.
// The real program / server gives the chat these numbers (month left, top-ups left, end date, block codes); the demo reads ?plan=
// (or the local demo switch below). Names and prices are from the development store.
import { isEn } from './i18n.js';

export const PACKAGES = [
  { id: 'gold',   he: 'חבילת זוזי זהב',   en: 'Zuzi Gold package',   zuzim: 16000, ils: 200, usd: 67 },
  { id: 'silver', he: 'חבילת זוזי כסף',   en: 'Zuzi Silver package', zuzim: 7000,  ils: 90,  usd: 30 },
  { id: 'copper', he: 'חבילת זוזי נחושת', en: 'Zuzi Copper package', zuzim: 2000,  ils: 30,  usd: 10 },
];
export const TOPUPS = [
  { id: 'gold',   he: 'השלמת זהב',   en: 'Gold top-up',   zuzim: 6500, ils: 100, usd: 33 },
  { id: 'silver', he: 'השלמת כסף',   en: 'Silver top-up', zuzim: 3000, ils: 50,  usd: 17 },
  { id: 'copper', he: 'השלמת נחושת', en: 'Copper top-up', zuzim: 1000, ils: 20,  usd: 7 },
];
// the store's AI section (a new tab, signed in, scrolled to "אוצר AI"); null in the demo: a note stands in for it
export const STORE_URL = null; // e.g. 'https://store.otzar.org/?section=ai'

const DEMO_STATES = {
  active: { status: 'active', pkg: 'copper', used: 413, topup: 0 },
  warn80: { status: 'active', pkg: 'copper', used: 1640, topup: 0 },
  warn95: { status: 'active', pkg: 'copper', used: 1920, topup: 3000 },
  out:    { status: 'active', pkg: 'copper', used: 2000, topup: 0 },
  none:   { status: 'none' },
  ended:  { status: 'none', ended: true },
  guest:  { status: 'guest' },
};
const KEY = 'otzar-demo-plan';
const chosen = (() => {
  const q = new URLSearchParams(location.search).get('plan');
  if (q && DEMO_STATES[q]) return q;
  try { const s = localStorage.getItem(KEY); if (s && DEMO_STATES[s]) return s; } catch {}
  return 'active';
})();

export function loadPlan() {
  const s = DEMO_STATES[chosen];
  if (s.status !== 'active') return { status: s.status, ended: !!s.ended, demo: chosen };
  const p = PACKAGES.find(x => x.id === s.pkg);
  const until = new Date(); until.setDate(until.getDate() + 29); // a month from the day of payment
  let topup = s.topup;
  try { topup += Number(sessionStorage.getItem('otzar-demo-topup') || 0); } catch {} // demo: a top-up "bought" in the store
  return { status: 'active', demo: chosen, id: p.id, name: isEn ? p.en : p.he, quota: p.zuzim, monthLeft: Math.max(0, p.zuzim - s.used), topup, until };
}
export const fmtDate = d => (d ? [d.getDate(), d.getMonth() + 1].map(x => String(x).padStart(2, '0')).join('/') + '/' + d.getFullYear() : ''); // 29/12/2026, as in the store
export const nextDay = d => { const n = new Date(d); n.setDate(n.getDate() + 1); return n; };
export const num = n => Number(n).toLocaleString('en-US');
export const L = (he, en) => (isEn ? en : he); // a text in the chat's language
export const zuzWord = n => (isEn ? (n === 1 ? 'zuz' : 'zuzim') : (n === 1 ? 'זוז' : 'זוזים'));
export const price = p => (isEn ? '$' + p.usd : p.ils + ' ₪');

// ---------- demo only, while developing: a switch between the states, beside the language pill ----------
(() => {
  const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol === 'file:';
  const stage = document.querySelector('.stage');
  if (!LOCAL || !stage || document.documentElement.classList.contains('embed')) return;
  const NAMES = { active: L('חבילה פעילה', 'Active package'), warn80: L('ניצלת 80%', '80% used'), warn95: L('ניצלת 95% + השלמה', '95% used + top-up'), out: L('נגמרו הזוזים', 'Out of zuzim'), none: L('אין חבילה (חדש)', 'No package (new)'), ended: L('החבילה הסתיימה', 'Package ended'), guest: L('אורח', 'Guest') };
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'prog-lang prog-plan';
  pill.innerHTML = `<span>${NAMES[chosen]}</span><svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
  stage.append(pill);
  let menu = null;
  const close = () => { menu?.remove(); menu = null; };
  pill.addEventListener('click', e => {
    e.stopPropagation();
    if (menu) return close();
    menu = document.createElement('div');
    menu.className = 'prog-lang-menu prog-plan-menu';
    for (const [k, name] of Object.entries(NAMES)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = name;
      if (k === chosen) b.className = 'is-on';
      b.addEventListener('click', () => { close(); try { localStorage.setItem(KEY, k); sessionStorage.removeItem('otzar-demo-topup'); } catch {} const u = new URL(location.href); u.searchParams.delete('plan'); location.replace(u.href); });
      menu.append(b);
    }
    stage.append(menu);
  });
  document.addEventListener('click', e => { if (menu && !e.target.closest?.('.prog-plan-menu')) close(); });
})();

// ---------- the zuz: a small coin in the package's metal (copper / silver / gold), lit from the top, with a shine ----------
const METALS = {
  copper: { hi: '#FFD9BF', mid: '#D98A5B', lo: '#8C4521', rim: '#6E3416', ink: '#7A3A18' },
  silver: { hi: '#FFFFFF', mid: '#C9CFD6', lo: '#7F8891', rim: '#646C75', ink: '#59616A' },
  gold:   { hi: '#FFF1B8', mid: '#E2B23C', lo: '#9A6A0C', rim: '#7A5205', ink: '#7A5205' },
};
let coinN = 0;
export function zuzCoin(metal = 'gold', size = 16) {
  const m = METALS[metal] ?? METALS.gold, id = 'zc' + (++coinN);
  return `<svg class="zuz-coin zuz-coin--${metal}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
<defs>
<radialGradient id="${id}f" cx="35%" cy="28%" r="80%"><stop offset="0" stop-color="${m.hi}"/><stop offset=".45" stop-color="${m.mid}"/><stop offset="1" stop-color="${m.lo}"/></radialGradient>
<linearGradient id="${id}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m.hi}"/><stop offset=".5" stop-color="${m.rim}"/><stop offset="1" stop-color="${m.lo}"/></linearGradient>
<linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<clipPath id="${id}c"><circle cx="12" cy="12" r="10.5"/></clipPath>
</defs>
<circle cx="12" cy="12.6" r="10.6" fill="${m.lo}" opacity=".55"/>
<circle cx="12" cy="12" r="10.5" fill="url(#${id}r)"/>
<circle cx="12" cy="12" r="8.6" fill="url(#${id}f)"/>
<circle cx="12" cy="12" r="8.6" fill="none" stroke="${m.lo}" stroke-opacity=".35" stroke-width=".6"/>
<text x="12" y="16.2" text-anchor="middle" font-family="Frank Ruhl Libre, David, serif" font-weight="700" font-size="11" fill="${m.ink}" fill-opacity=".85">ז</text>
<ellipse cx="9" cy="7.4" rx="4.6" ry="2" fill="#fff" opacity=".55" transform="rotate(-25 9 7.4)"/>
<g clip-path="url(#${id}c)"><g transform="rotate(25 12 12)"><rect class="zuz-coin__glint" x="-14" y="-4" width="7" height="32" fill="url(#${id}s)"/></g></g>
</svg>`;
}
export const planMetal = plan => (plan?.status === 'active' ? plan.id : 'gold');
