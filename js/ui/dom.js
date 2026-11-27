// UI helpers: escaping html tag, raw(), formatting, icons, small DOM utilities.
// Every screen renders through html`` so imported strings can never inject markup.

const ESC = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','`':'&#96;'};
export const esc = v => String(v).replace(/[&<>"'`]/g, c => ESC[c]);

class Safe { constructor(s){ this.s = s; } toString(){ return this.s; } }
export const raw = s => new Safe(String(s ?? ''));
export const isSafe = v => v instanceof Safe;

function part(v){
  if (v == null || v === false || v === true) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(part).join('');
  return esc(v);
}
export function html(strings, ...vals){
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += part(vals[i]) + strings[i + 1];
  return new Safe(out);
}
export const str = v => part(v);

export function setHTML(el, content){ el.innerHTML = part(content); return el; }
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ---------- formatting ---------- */
export const fmtN = n => Math.round(Number(n) || 0).toLocaleString('en-US');
export const fmtW = n => { const x = Math.round(Number(n) * 100) / 100; return Number.isFinite(x) ? String(x) : ''; };
export const fmtClock = sec => { const s = Math.max(0, Math.round(sec)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const DOW = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export const parseYmd = s => { const [a, b, c] = String(s).split('-').map(Number); return new Date(a, b - 1, c); };
export const weekday = s => DOW[parseYmd(s).getDay()];
export const shortDate = s => { const d = parseYmd(s); return MON[d.getMonth()] + ' ' + d.getDate(); };
export const longDate = s => weekday(s) + ', ' + shortDate(s);
export const listJoin = a => a.length <= 2 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
export const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
export const plural = (n, one, many) => n === 1 ? one : (many || one + 's');

/* ---------- icons (stroke inherits currentColor) ---------- */
const I = (d, vb = '0 0 24 24', extra = '') => raw(`<svg viewBox="${vb}" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"${extra}>${d}</svg>`);
export const icon = {
  back: I('<path d="M15 5l-7 7 7 7"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  minus: I('<path d="M5 12h14"/>'),
  more: I('<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>'),
  gear: I('<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', '0 0 24 24', ' stroke-width="1.9"'),
  check: I('<path d="M5 12.5l4.2 4.2L19 7"/>'),
  chev: I('<path d="M9 5l7 7-7 7"/>'),
  swap: I('<path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>'),
  chart: I('<path d="M4 19V5M4 19h16M8 15l4-5 3 3 5-7"/>'),
  bottle: raw('<svg viewBox="0 0 14 26" aria-hidden="true" focusable="false"><rect x="4.5" y="0.8" width="5" height="3" rx="1" fill="currentColor"/><path d="M3.5 5.2h7l1.2 2.6V23a2.2 2.2 0 0 1-2.2 2.2H4.5A2.2 2.2 0 0 1 2.3 23V7.8z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.2 14h7.6v8.6a1.6 1.6 0 0 1-1.6 1.6H4.8a1.6 1.6 0 0 1-1.6-1.6z" fill="currentColor"/></svg>'),
};

/* ---------- small DOM utilities ---------- */
export function announce(text){
  let el = document.getElementById('live');
  if (!el){ el = document.createElement('div'); el.id = 'live'; el.className = 'sr-only'; el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
  el.textContent = '';
  setTimeout(() => { el.textContent = text; }, 30);
}
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const theme = () => matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
export const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
