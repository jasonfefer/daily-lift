// Backup export, import and merge (v2 and v3 files). Pure: no storage. Use store.replace() with the result.
import { migrate } from './migrate.js';
import { daysBetween, fmtNum } from './dates.js';

const clone = x => JSON.parse(JSON.stringify(x));
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);

export function exportText(s, now = Date.now()) {
  return JSON.stringify({ app: 'daily-lift', v: 3, exported: new Date(now).toISOString(), state: s });
}
export const fileName = t => `daily-lift-backup-${t}.json`;

export function parseBackup(text) {
  let data;
  try { data = JSON.parse(String(text || '').trim()); } catch (e) { return { ok: false, error: "That isn't complete backup text." }; }
  if (data && data.app === 'daily-lift' && data.state) data = data.state;
  if (!isObj(data) || !Array.isArray(data.log) || !('startDate' in data || 'weights' in data)) return { ok: false, error: "This isn't a Daily Lift backup." };
  return { ok: true, state: migrate(data) };
}

// Audit section 4 merge rules.
export function merge(local, incoming) {
  const a = migrate(local), b = migrate(incoming);
  const newer = (b.updatedAt || 0) >= (a.updatedAt || 0) ? b : a;
  const older = newer === a ? b : a;
  const out = clone(newer);
  // log: union by date, higher volume wins
  const byDay = {};
  for (const e of [...a.log, ...b.log]) if (e && e.d && (!byDay[e.d] || (e.vol || 0) > (byDay[e.d].vol || 0))) byDay[e.d] = e;
  out.log = Object.values(byDay).sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : 0);
  // water: max per date; waterLog: union by timestamp
  out.water = Object.assign({}, a.water);
  for (const d in b.water) out.water[d] = Math.max(out.water[d] || 0, b.water[d]);
  out.waterLog = {};
  for (const src of [a.waterLog, b.waterLog]) for (const d in src) out.waterLog[d] = [...new Set([...(out.waterLog[d] || []), ...src[d]])].sort((x, y) => x - y);
  // exHist: union by date (keep the entry with more sets on a tie)
  out.exHist = {};
  for (const src of [a.exHist, b.exHist]) for (const id in src) {
    const arr = out.exHist[id] || (out.exHist[id] = []);
    for (const e of src[id]) {
      const i = arr.findIndex(x => x.d === e.d && !!x.brk === !!e.brk);
      if (i < 0) arr.push(clone(e)); else if ((e.s || []).length > (arr[i].s || []).length) arr[i] = clone(e);
    }
    arr.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : 0);
  }
  // breaks: union
  const bk = {};
  for (const x of [...a.breaks, ...b.breaks]) bk[x.from + '|' + x.to] = { from: x.from, to: x.to };
  out.breaks = Object.values(bk).sort((x, y) => x.from < y.from ? -1 : 1);
  // milestones: union, earliest date wins
  out.ms = Object.assign({}, older.ms, newer.ms);
  for (const k in older.ms) if (older.ms[k] && (!out.ms[k] || older.ms[k] < out.ms[k])) out.ms[k] = older.ms[k];
  // start date: the earlier one
  const starts = [a.startDate, b.startDate].filter(Boolean).sort();
  out.startDate = starts[0] || null;
  if (!out.current && older.current) out.current = clone(older.current);
  out.msInit = true;
  return migrate(out);
}

export function importText(local, text, t) {
  const p = parseBackup(text);
  if (!p.ok) return p;
  const next = local && local.startDate ? merge(local, p.state) : p.state;
  next.msInit = true;
  const workouts = next.log.length, vol = next.log.reduce((x, e) => x + (e.vol || 0), 0);
  return { ok: true, state: next, summary: { workouts, vol }, message: `Restored. ${workouts} ${workouts === 1 ? 'workout' : 'workouts'}, ${fmtNum(vol)} lb.` };
}

export function markBackup(s, t) { s.lastBackup = t; }

export function backupDue(s, t) {
  if (!s.startDate || s.log.length < 5) return null;
  const last = s.lastBackup || s.startDate;
  const days = daysBetween(last, t);
  if (days < 14) return null;
  return s.lastBackup ? { days, text: `Last backup ${days} days ago` } : { days: null, text: 'No backup yet' };
}
