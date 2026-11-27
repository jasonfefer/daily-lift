// Schedule: training days, rest day, planned breaks, missed days, week bar data. Pure (MUT functions mutate the given state).
import { TYPE } from './program.js';
import { addDays, dowOf, weekStart, daysBetween, weekday, longDate, shortDate, listDays, fmtNum, DAYS } from '../core/dates.js';
import { buildSession, estMinutes, rxText } from './session.js';

export const isLong = d => { const w = dowOf(d); return w === 0 || w === 6; };
export const logOn = (s, d) => s.log.find(e => e.d === d);
const short = t => TYPE[t].short;            // 'push' | 'pull'
const Cap = x => x.charAt(0).toUpperCase() + x.slice(1);

/* ---------------- breaks ---------------- */
export function isBreak(s, d) {
  for (const b of s.breaks || []) if (b && b.from <= d && d <= b.to) return b;
  return null;
}
export function activeBreak(s, t) {
  const b = isBreak(s, t);
  return b ? { from: b.from, to: b.to, back: addDays(b.to, 1) } : null;
}
export function upcomingBreak(s, t) {
  let best = null;
  for (const b of s.breaks || []) if (b.from > t && daysBetween(t, b.from) <= 7 && (!best || b.from < best.from)) best = b;
  return best ? { from: best.from, to: best.to, starts: `Break starts ${longDate(best.from)}` } : null;
}
const breakLen = b => daysBetween(b.from, b.to) + 1;

/* ---------------- days ---------------- */
export function isTraining(s, d) {
  if (isBreak(s, d)) return false;
  if (!s.log.length && d === s.startDate) return true;
  return dowOf(d) !== s.restDow || s.plan.restSwap.includes(d);
}
export function nextType(s) { const l = s.log[s.log.length - 1]; return l && l.t === 'A' ? 'B' : 'A'; }
export const workoutsDone = s => s.log.filter(e => !e.brk).length;

export function easeInfo(s, t) {
  if (s.plan.easeLeft > 0) return { ease: true, left: s.plan.easeLeft, why: 'missed' };
  let last = null;
  for (const b of s.breaks || []) if (b.to < t && breakLen(b) >= 5 && (!last || b.to > last.to)) last = b;
  if (last) {
    const after = s.log.filter(e => e.d > last.to && !e.brk).length;
    if (after < 2) return { ease: true, left: 2 - after, why: 'break' };
  }
  return { ease: false, left: 0, why: null };
}

// A day the plan expected training that has no log. Rest days never count (an unused rest swap is dropped silently, B1).
function isMissed(s, d) {
  if (isBreak(s, d) || logOn(s, d)) return false;
  if (dowOf(d) === s.restDow) return false;
  return isTraining(s, d);
}

export function missedDays(s, t) {
  if (!s.startDate || !s.log.length) return [];
  let d = s.lastAck ? addDays(s.lastAck, 1) : s.startDate;
  if (d < s.startDate) d = s.startDate;
  const out = [];
  for (let g = 0; d < t && g < 400; g++) { if (isMissed(s, d)) out.push(d); d = addDays(d, 1); }
  return out;
}

function restDayAhead(s, t) {
  const w = dowOf(t);
  if (w === 0 || w === 6) return null;
  for (let i = 0; i <= 6 - w - 1; i++) {
    const d = addDays(t, i);
    if (dowOf(d) === s.restDow && !s.plan.restSwap.includes(d) && !logOn(s, d) && !isBreak(s, d)) return d;
  }
  return null;
}
function weekendDates(t) {
  const w = dowOf(t);
  if (w === 6) return [t, addDays(t, 1)];
  if (w === 0) return [t];
  const sat = addDays(t, 6 - w);
  return [sat, addDays(sat, 1)];
}

export function missedSheet(s, t) {
  const missed = missedDays(s, t);
  if (!missed.length) return null;
  const n = missed.length;
  if (n >= 3) {
    return { missed, many: true, title: `Missed ${n} days`,
      options: [{ k: 'ease', label: 'Ease back in' }, { k: 'away', label: 'I was away' }, { k: 'skip', label: 'Pick up where I left off' }] };
  }
  const rest = restDayAhead(s, t);
  const opts = [];
  if (rest) opts.push({ k: 'rest', ctx: rest, label: rest === t ? 'Train today instead of resting' : `Train ${weekday(rest)} instead of resting` });
  opts.push({ k: 'weekend', ctx: weekendDates(t), label: 'Add a set to the weekend' });
  if (!rest) opts.push({ k: 'spread', label: 'Spread it over 3 workouts' });
  // Recommended first (design QC 11): a rest-day swap still open this week beats the weekend add-on.
  const rec = rest ? 'rest' : n === 1 ? 'spread' : 'weekend';
  opts.sort((a, b) => (b.k === rec ? 1 : 0) - (a.k === rec ? 1 : 0));
  opts.push({ k: 'away', label: 'I was away' }, { k: 'skip', label: 'Move on' });
  return { missed, many: false, title: `Missed ${listDays(missed)}`, options: opts };
}

export function applyMissed(s, sheet, k, t) {
  const o = sheet.options.find(x => x.k === k) || { k: 'skip' };
  const p = s.plan;
  if (o.k === 'rest' && o.ctx && !p.restSwap.includes(o.ctx)) p.restSwap.push(o.ctx);
  if (o.k === 'weekend') for (const d of o.ctx || weekendDates(t)) if (!p.weekendBonus.includes(d)) p.weekendBonus.push(d);
  if (o.k === 'spread') p.spreadLeft = Math.min(6, p.spreadLeft + 3);
  if (o.k === 'ease') p.easeLeft = 2;
  if (o.k === 'away') addBreak(s, sheet.missed[0], addDays(t, -1));
  const cut = addDays(t, -21);
  p.restSwap = p.restSwap.filter(d => d >= cut);
  p.weekendBonus = p.weekendBonus.filter(d => d >= cut);
  s.carryFrom = o.k === 'away' ? null : sheet.missed[sheet.missed.length - 1];
  s.lastAck = addDays(t, -1);
  return o.k;
}

export function ackDay(s, t) {
  if (!s.startDate) return;
  if (!s.log.length && s.startDate < t && !s.current) {
    // Never trained yet: the plan simply starts today.
    s.startDate = t; s.lastAck = addDays(t, -1); s.carryFrom = null;
    s.plan = { restSwap: [], weekendBonus: [], spreadLeft: 0, easeLeft: 0 };
    return;
  }
  if (!missedDays(s, t).length && s.lastAck !== addDays(t, -1)) s.lastAck = addDays(t, -1);
}

/* ---------------- week data ---------------- */
// status of one day relative to real today t
export function dayStatus(s, d, t, { current } = {}) {
  const e = logOn(s, d);
  if (e) return e.t === 'A' ? 'push' : 'pull';
  if (!s.startDate || d < s.startDate) return 'before';
  if (isBreak(s, d)) return 'away';
  if (d < t) return isMissed(s, d) ? 'missed' : 'rest';
  const cur = current !== undefined ? current : s.current;
  if (d === t) return (isTraining(s, d) || (cur && cur.date === d)) ? 'today' : 'rest';
  return isTraining(s, d) ? 'coming' : 'rest';
}

const STATUS_LABEL = { push: 'push done', pull: 'pull done', rest: 'rest day', missed: 'missed', away: 'away', today: 'today', coming: 'coming up', before: 'before you started', future: 'coming up' };

export function weekData(s, m, t, opts = {}) {
  const plates = [], ghosts = [], days = [];
  let hasBreak = false, missed = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(m, i);
    const st = dayStatus(s, d, t, opts);
    const e = logOn(s, d);
    if (e) plates.push({ date: d, type: e.t, long: !!e.l, pr: (e.prs || 0) > 0 });
    if (st === 'today' || st === 'coming') ghosts.push({ date: d, long: isLong(d), today: d === t });
    if (st === 'away') hasBreak = true;
    if (st === 'missed') missed++;
    days.push({
      date: d, letter: DAYS[dowOf(d)][0], status: st, long: isLong(d), pr: !!(e && e.prs > 0), today: d === t,
      label: `${weekday(d)}, ${d === t && !e ? 'today' : STATUS_LABEL[st]}`,
      detail: e ? `${weekday(d)} · ${e.t === 'A' ? 'Push' : 'Pull'} · ${fmtNum(e.vol)} lb · ${e.mins || 0} min` : null
    });
  }
  const n = plates.length, max = n + ghosts.length;
  const full = n > 0 && ghosts.length === 0 && missed === 0 && !hasBreak;
  const line = max === 0 ? '' : full ? `Full bar. ${n} of ${n}.` : `${n} of ${max} this week`;
  // planned: trainable days including missed ones (break and rest days out). Used by the Monday recap.
  return { weekStart: m, plates, ghosts, hasBreak, days, n, max, planned: max + missed, full, missed, line };
}

export const weekBar = (s, t, opts) => weekData(s, weekStart(t), t, opts);

export function weekRun(s, t) {
  if (!s.startDate) return 0;
  const count = m => s.log.filter(e => e.d >= m && e.d <= addDays(m, 6)).length;
  let m = weekStart(t), n = 0;
  if (count(m) >= 5) n++;
  m = addDays(m, -7);
  for (let g = 0; g < 200 && addDays(m, 6) >= s.startDate; g++, m = addDays(m, -7)) {
    if (count(m) >= 5) { n++; continue; }
    let brk = 0, trainable = 0;
    for (let i = 0; i < 7; i++) { const d = addDays(m, i); if (d < s.startDate) continue; if (isBreak(s, d)) brk++; else if (isTraining(s, d)) trainable++; }
    if (brk && trainable < 5) continue;          // break week: paused, not broken
    break;
  }
  return n;
}

/* ---------------- copy for home ---------------- */
export function tomorrowText(s, t) {
  const t1 = addDays(t, 1);
  if (isBreak(s, t1)) return 'Tomorrow: away';
  if (!isTraining(s, t1)) return 'Tomorrow: rest day';
  let type = nextType(s);
  if (isTraining(s, t) && !logOn(s, t) && !isBreak(s, t)) type = type === 'A' ? 'B' : 'A';
  return `Tomorrow: ${short(type)} day${isLong(t1) ? ', long session' : ''}`;
}

function homeCue(session) {
  if (session.ease) return '3 to 4 reps in the tank';
  return { 'Ramp-up': '3 to 4 reps in the tank', 'Build': '2 reps in the tank', 'Progress': '1 rep in the tank on the last set', 'Recovery week': 'Easy week' }[session.phase] || '';
}

export function todayCard(s, t) {
  const type = nextType(s);
  const TT = { A: 'PUSH', B: 'PULL' };
  const c = s.current;
  if (c) {
    const ses = c.session;
    const mins = estMinutes(ses);
    return {
      kind: 'resume', type: ses.type, title: `${TT[ses.type]} DAY`,
      lines: [ses.long ? `Long session, about ${mins} min` : `About ${mins} min`, homeCue(ses)].filter(Boolean),
      chip: null, count: ses.items.length, items: ses.items.map(it => ({ name: it.name, rx: rxText(it) })),
      button: `Resume, ${Math.min(c.idx + 1, ses.items.length)} of ${ses.items.length}`, trainAnyway: false
    };
  }
  const done = logOn(s, t);
  if (done) {
    const prs = done.prs || 0;
    return {
      kind: 'done', type: done.t, title: `${TT[done.t]} DONE`,
      lines: [`${fmtNum(done.vol)} lb, ${prs} ${prs === 1 ? 'PR' : 'PRs'}, ${done.mins || 0} min`, tomorrowText(s, t)],
      chip: null, count: 0, items: [], button: null, trainAnyway: false
    };
  }
  const brk = activeBreak(s, t);
  if (brk) {
    const easing = breakLen(brk) >= 5;
    return {
      kind: 'break', type, title: 'ON A BREAK',
      lines: [`Back ${longDate(brk.back)}`, `${Cap(short(type))} day${easing ? ', easing in' : ''}`],
      chip: null, count: 0, items: [], button: null, trainAnyway: true
    };
  }
  const up = upcomingBreak(s, t);
  if (!isTraining(s, t)) {
    return {
      kind: 'rest', type, title: 'REST DAY', lines: [tomorrowText(s, t)],
      chip: up ? up.starts : null, count: 0, items: [], button: null, trainAnyway: true
    };
  }
  const ses = buildSession(s, t);
  const mins = estMinutes(ses);
  const ei = easeInfo(s, t);
  let chip = null;
  if (ses.ease) chip = `Easing in, ${ei.left} ${ei.left === 1 ? 'workout' : 'workouts'}`;
  else if (s.carryFrom) chip = `Carried over from ${weekday(s.carryFrom)}`;
  else if (ses.wb) chip = 'Extra set on your first 2 lifts';
  else if (ses.sp) chip = 'Extra set on your first lift';
  else if (up) chip = up.starts;
  return {
    kind: 'train', type: ses.type, title: `${TT[ses.type]} DAY`,
    lines: [ses.long ? `Long session, about ${mins} min` : `About ${mins} min`, homeCue(ses)].filter(Boolean),
    chip, count: ses.items.length, items: ses.items.map(it => ({ name: it.name, rx: rxText(it) })),
    button: `Start ${short(ses.type)} day`, trainAnyway: false
  };
}

/* ---------------- settings ---------------- */
export function begin(s, t) { s.startDate = t; s.lastAck = addDays(t, -1); s.msInit = true; }
export function setRestDow(s, dow) { const n = Number(dow); if (n >= 0 && n <= 6) s.restDow = n; }

export function addBreak(s, from, to) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to || '')) return { ok: false, error: 'Pick both days.' };
  if (to < from) [from, to] = [to, from];
  const list = [...(s.breaks || []), { from, to }].sort((a, b) => a.from < b.from ? -1 : 1);
  const out = [];
  for (const b of list) {
    const last = out[out.length - 1];
    if (last && b.from <= addDays(last.to, 1)) { if (b.to > last.to) last.to = b.to; }
    else out.push({ from: b.from, to: b.to });
  }
  s.breaks = out;
  return { ok: true };
}
export function removeBreak(s, i) { if (s.breaks && s.breaks[i]) s.breaks.splice(i, 1); }
export const breakText = b => `${shortDate(b.from)} to ${shortDate(b.to)}`;

export function resetAll(s, t) {
  const keep = { restDow: s.restDow, waterGoal: s.waterGoal, bottleOz: s.bottleOz, peaks: s.peaks, prefs: s.prefs, gear: s.gear, machines: s.machines, breaks: s.breaks, lastBackup: s.lastBackup };
  for (const k of Object.keys(s)) if (!['meta'].includes(k)) delete s[k];
  Object.assign(s, {
    v: 3, startDate: t, restDow: 3, lastAck: addDays(t, -1), log: [], weights: {}, hist: {},
    plan: { restSwap: [], weekendBonus: [], spreadLeft: 0, easeLeft: 0 }, swaps: {}, water: {}, waterGoal: 4, bottleOz: 20,
    ms: {}, carryFrom: null, current: null, lastFinish: null, updatedAt: 0, msInit: true,
    exHist: {}, waterLog: {}, recapSeen: null
  }, keep);
  if (s.lastBackup === undefined) delete s.lastBackup;
  for (const id of Object.keys(s.machines || {})) delete s.machines[id].addOn;
}

