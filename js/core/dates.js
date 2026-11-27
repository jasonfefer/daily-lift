// Date and number helpers. Local calendar dates as 'YYYY-MM-DD'. Pure, no storage.
// Same date math as v2 (verified across DST and time zones by tests/dates_tz.mjs).

export const pad = n => String(n).padStart(2, '0');
export const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const parse = s => { const [a, b, c] = String(s).split('-').map(Number); return new Date(a, b - 1, c); };
export const today = (now = Date.now()) => ymd(new Date(now));
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
export const dowOf = s => parse(s).getDay();
export const weekStart = s => addDays(s, -((dowOf(s) + 6) % 7));
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const weekday = s => DAYS[dowOf(s)];
export const shortDate = s => { const d = parse(s); return MONTHS_SHORT[d.getMonth()] + ' ' + d.getDate(); };
export const longDate = s => weekday(s) + ', ' + shortDate(s);

export function listDays(ds) {
  const n = ds.map(weekday);
  if (n.length <= 2) return n.join(' and ');
  return n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
}

// Minutes since local midnight for an epoch ms.
export const minutesOfDay = now => { const d = new Date(now); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };

export const fmtNum = n => Math.round(Number(n) || 0).toLocaleString('en-US');
export const fmtW = n => String(Math.round((Number(n) || 0) * 100) / 100);
export const clock = sec => { const s = Math.max(0, Math.ceil(sec)); return Math.floor(s / 60) + ':' + pad(s % 60); };
