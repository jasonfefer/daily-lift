// Records: PRs, exercise history queries, progress, milestones, Monday recap. Pure (MUT functions mutate the given state).
import { EX, PEAKS } from './program.js';
import { addDays, weekStart, dowOf, shortDate, fmtNum, fmtW } from '../core/dates.js';
import { display, weightText, weightShort } from './equipment.js';
import { weekData, weekRun, isBreak } from './schedule.js';

const sessionsOf = (s, id) => ((s.exHist && s.exHist[id]) || []).filter(e => !e.brk && Array.isArray(e.s) && e.s.length);

/* ---------------- PRs (GAME_PLAN 3) ---------------- */
// rows: [{w, r, done}] for this exercise today. Returns the one best PR or null.
export function prForSets(s, id, rows, bottom) {
  const hist = sessionsOf(s, id);
  if (!hist.length) return null;                           // first session ever = baseline
  const prev = hist.flatMap(e => e.s).map(([w, r]) => [Number(w) || 0, Number(r) || 0]).filter(([w, r]) => w > 0 && r > 0);
  if (!prev.length) return null;
  const b = Number(bottom) > 0 ? Number(bottom) : 1;
  const assist = !!(EX[id] && EX[id].assist);                // assisted: less help is the weight PR
  const pick = assist ? Math.min : Math.max;
  const qual = prev.filter(([, r]) => r >= b).map(([w]) => w);
  const bestW = qual.length ? pick(...qual) : pick(...prev.map(([w]) => w));
  let best = null;
  const better = (a, c) => !c || a.rank > c.rank || (a.rank === c.rank && (a.k1 > c.k1 || (a.k1 === c.k1 && a.k2 > c.k2)));
  (rows || []).forEach((row, i) => {
    if (!row || !row.done) return;
    const w = Number(row.w) || 0, r = Number(row.r) || 0;
    if (w <= 0 || r <= 0) return;
    let cand = null;
    if (r >= b && (assist ? w < bestW - 1e-9 : w > bestW + 1e-9)) cand = { i, kind: 'weight', w, r, rank: 2, k1: assist ? -w : w, k2: r };
    else {
      const atW = prev.filter(([pw]) => Math.abs(pw - w) < 1e-9).map(([, pr]) => pr);
      if (atW.length && r > Math.max(...atW)) cand = { i, kind: 'reps', w, r, rank: 1, k1: r - Math.max(...atW), k2: w };
    }
    if (cand && better(cand, best)) best = cand;
  });
  return best ? Object.assign({ i: best.i, kind: best.kind, w: best.w, r: best.r, id }, rows[best.i].a != null ? { a: rows[best.i].a } : {}) : null;
}

export function prLabel(pr, s) {
  if (!pr) return '';
  const stack = pr.id && EX[pr.id] && EX[pr.id].equip === 'stack';
  const w = stack ? weightText(s || {}, pr.id, pr.w, pr.a) : fmtW(pr.w);
  if (pr.kind === 'weight' && EX[pr.id] && EX[pr.id].assist) return `Least help yet: ${w}`;
  return pr.kind === 'weight' ? `Heaviest yet: ${w}${stack ? '' : ' lb'}` : `Most reps at ${w}: ${pr.r}`;
}

/* ---------------- totals, series ---------------- */
export function totals(s) {
  return { vol: s.log.reduce((a, e) => a + (e.vol || 0), 0), workouts: s.log.length, prs: s.log.reduce((a, e) => a + (e.prs || 0), 0) };
}

const topOf = (id, ws) => (EX[id] && EX[id].assist ? Math.min : Math.max)(...ws);   // the hardest weight of a session
export function series(s, id) {
  const out = [];
  const assist = !!(EX[id] && EX[id].assist);
  for (const e of sessionsOf(s, id)) {
    const w = topOf(id, e.s.map(x => Number(x[0]) || 0));
    const prevW = out.length ? out[out.length - 1].w : null;
    const top = e.s.find(x => Number(x[0]) === w);
    out.push({ d: e.d, w, a: top && top[2] != null ? top[2] : undefined, r: e.s.filter(x => Number(x[0]) === w).map(x => Number(x[1])), pr: !!e.pr, step: prevW == null ? null : (assist ? w < prevW : w > prevW) ? 'up' : w !== prevW ? 'down' : null });
  }
  return out;
}

function bestSet(s, id) {
  let best = null;
  const assist = !!(EX[id] && EX[id].assist);
  for (const e of sessionsOf(s, id)) for (const [w, r, a] of e.s) if (!best || (assist ? w < best[0] : w > best[0]) || (w === best[0] && r > best[1])) best = [Number(w), Number(r), a];
  return best;
}

export function exerciseSheet(s, id) {
  const e = EX[id]; if (!e) return null;
  const pts = series(s, id);
  const cur = s.weights[id] != null ? s.weights[id] : (pts.length ? pts[pts.length - 1].w : null);
  const d = display(s, id, cur);
  const b = bestSet(s, id);
  const stack = e.equip === 'stack';
  const sub = [cur != null ? (stack ? weightText(s, id, cur) : `${d.num} ${d.label}`.trim()) : '', b ? `best ${stack ? weightText(s, id, b[0], b[2]) : fmtW(b[0])} x ${b[1]}` : ''].filter(Boolean).join(' · ');
  const rows = sessionsOf(s, id).slice(-6).reverse().map(x => {
    const w = topOf(id, x.s.map(y => Number(y[0]) || 0));
    const top = x.s.find(y => Number(y[0]) === w);
    return { date: shortDate(x.d), w: weightShort(s, id, w, top && top[2]), reps: x.s.map(y => y[1]).join(', '), pr: !!x.pr };
  });
  return { id, name: e.name, sub, points: pts, rows, single: pts.length === 1 ? '1 session so far' : null };
}

export function exerciseList(s) {
  const out = [];
  for (const id of Object.keys(s.exHist || {})) {
    if (!EX[id]) continue;
    const pts = series(s, id);
    if (!pts.length) continue;
    const cur = s.weights[id] != null ? Number(s.weights[id]) : pts[pts.length - 1].w;
    const delta = Math.round((cur - pts[0].w) * 100) / 100;
    out.push({ id, name: EX[id].name, cur, curText: weightText(s, id, cur), curShort: weightShort(s, id, cur), spark: [...pts.map(p => p.w), cur].slice(-8), delta,
      deltaText: delta > 0 ? `+${fmtW(delta)}` : delta < 0 ? `−${fmtW(-delta)}` : '', last: pts[pts.length - 1].d });
  }
  return out.sort((a, b) => a.last < b.last ? 1 : a.last > b.last ? -1 : a.name < b.name ? -1 : 1);
}

/* ---------------- heatmap ---------------- */
export function heatmap(s, t) {
  if (!s.startDate) return [];
  const out = [];
  for (let m = weekStart(s.startDate), g = 0; m <= weekStart(t) && g < 520; m = addDays(m, 7), g++) {
    const wk = weekData(s, m, t);
    out.push({
      weekStart: m, label: shortDate(m),
      cells: wk.days.map(d => ({ date: d.date, status: d.status === 'coming' ? 'future' : d.status, long: d.long, pr: d.pr, today: d.today })),
      n: wk.n, max: wk.max, line: `Week of ${shortDate(m)}: ${wk.n} of ${wk.max}`
    });
  }
  return out;
}

/* ---------------- road back ---------------- */
export function roadBack(s) {
  const out = [];
  for (const k of Object.keys(PEAKS)) {
    const peak = Number(s.peaks && s.peaks[k]);
    if (!peak) continue;
    const h = s.hist[k];
    if (!h) { out.push({ key: k, short: PEAKS[k].short, cur: 0, peak, pct: 0, none: true, text: `${fmtW(peak)} old` }); continue; }
    const cur = PEAKS[k].kind === 'e1' ? Math.round(h.best ? h.best.e1 : 0) : (h.topW || 0);
    out.push({ key: k, short: PEAKS[k].short, cur, peak, pct: Math.min(100, cur / peak * 100), none: false, text: `${fmtW(cur)} of ${fmtW(peak)}` });
  }
  return out;
}

/* ---------------- milestones ---------------- */
function waterRunCount(s, t) {
  const g = s.waterGoal; let d = t;
  if ((s.water[d] || 0) < g) d = addDays(d, -1);
  let n = 0;
  for (let i = 0; i < 800; i++, d = addDays(d, -1)) {
    if ((s.water[d] || 0) >= g) n++;
    else if (isBreak(s, d)) continue;
    else break;
  }
  return n;
}
// Full bar uses the same rule as the week bar and the recap: every trainable day of a week done (QC F6).
function fullBar(s, t) {
  const weeks = [...new Set(s.log.map(e => weekStart(e.d)))];
  if (weeks.some(m => weekData(s, m, t).full)) return { cur: 1, goal: 1, done: true };
  const wk = weekData(s, weekStart(t), t);
  return { cur: wk.n, goal: Math.max(1, wk.n + wk.ghosts.length), done: false };
}

export function milestones(s, t) {
  const tot = totals(s), n = tot.workouts, L = [];
  const add = (key, title, cur, goal, unit) => L.push({ key, title, cur: Math.min(cur, goal), goal, unit: unit || '', done: cur >= goal, date: s.ms[key] || null });
  add('first', 'First workout', n, 1, 'workouts');
  const fb = fullBar(s, t);
  L.push({ key: 'fullweek', title: 'Full bar', cur: fb.done ? fb.goal : Math.min(fb.cur, fb.goal - 1), goal: fb.goal, unit: 'workouts', done: fb.done, date: s.ms.fullweek || null });
  add('w25', '25 workouts', n, 25, 'workouts'); add('w50', '50 workouts', n, 50, 'workouts'); add('w100', '100 workouts', n, 100, 'workouts');
  add('v100k', '100,000 lb moved', tot.vol, 100000, 'lb'); add('v500k', '500,000 lb moved', tot.vol, 500000, 'lb'); add('v1m', '1,000,000 lb moved', tot.vol, 1000000, 'lb');
  add('pr10', '10 PRs', tot.prs, 10, 'PRs'); add('pr50', '50 PRs', tot.prs, 50, 'PRs');
  add('wk4', '4-week run', weekRun(s, t), 4, 'weeks');
  add('water7', 'Hydrated week', waterRunCount(s, t), 7, 'days');
  for (const r of roadBack(s)) {
    if (r.none) continue;
    add('p75-' + r.key, `${r.short} at 75%`, r.cur, Math.ceil(r.peak * 0.75), 'lb');
    add('p100-' + r.key, `${r.short} is back`, r.cur, r.peak, 'lb');
  }
  for (const m of L) {
    const left = m.goal - m.cur;
    m.left = m.done ? '' : m.unit === 'lb' ? `${fmtNum(left)} lb to go` : `${left} ${left === 1 ? m.unit.replace(/s$/, '') : m.unit} to go`;
    m.dateText = m.date ? shortDate(m.date) : '';
  }
  return L;
}

export function nextMilestone(s, t) {
  const next = milestones(s, t).filter(m => !m.done).sort((a, b) => (b.cur / b.goal) - (a.cur / a.goal))[0];
  if (!next) return null;
  const lb = next.unit === 'lb';
  const num = x => lb ? fmtNum(x) : String(x);
  return { key: next.key, title: next.title, cur: next.cur, goal: next.goal, text: `${next.title}  ${num(next.cur)} of ${num(next.goal)}${lb ? ' lb' : ''}` };
}

export function checkMilestones(s, t) {
  const fresh = milestones(s, t).filter(m => m.done && !(m.key in s.ms));
  fresh.forEach(m => { s.ms[m.key] = t; });
  return fresh;
}

export function waterGoalDays(s, t, days = 30) {
  if (!s.startDate) return { hit: 0, of: 0, text: '' };
  let from = addDays(t, -(days - 1));
  if (from < s.startDate) from = s.startDate;
  let hit = 0, of = 0;
  for (let d = from; d <= t; d = addDays(d, 1)) {
    const ok = (s.water[d] || 0) >= s.waterGoal;
    if (d === t && !ok) continue;                  // today still counts as open
    of++; if (ok) hit++;
  }
  return { hit, of, text: `Water goal hit  ${hit} of ${of} ${of === 1 ? 'day' : 'days'}` };
}

/* ---------------- Monday recap (DESIGN 6.6) ---------------- */
export function mondayRecap(s, t) {
  const dow = dowOf(t);
  if (dow < 1 || dow > 3 || !s.startDate) return null;
  const m = weekStart(t), prev = addDays(m, -7), end = addDays(prev, 6);
  if (s.recapSeen === m || s.current) return null;
  const logs = s.log.filter(e => e.d >= prev && e.d <= end);
  if (!logs.length) return null;
  const wk = weekData(s, prev, t);
  const lines = [];
  lines.push(wk.full ? `Full bar. ${wk.n} of ${wk.n}.` : `Last week: ${wk.n} of ${wk.planned} workouts`);
  const vol = logs.reduce((a, e) => a + (e.vol || 0), 0), prs = logs.reduce((a, e) => a + (e.prs || 0), 0);
  lines.push(`${fmtNum(vol)} lb moved, ${prs} ${prs === 1 ? 'PR' : 'PRs'}`);
  const ups = [], seen = new Set();
  for (const e of logs) for (const u of e.up || []) if (!seen.has(u.id) && EX[u.id]) { seen.add(u.id); ups.push(`${EX[u.id].name} ${fmtW(u.from)} to ${fmtW(u.to)}`); }
  if (ups.length) lines.push(`Up: ${ups.slice(0, 2).join(', ')}`);
  let wd = 0; for (let i = 0; i < 7; i++) if ((s.water[addDays(prev, i)] || 0) >= s.waterGoal) wd++;
  if (wd) lines.push(`Water goal ${wd} of 7 days`);
  // closing line, by rule
  let closing = null;
  const weekVols = {};
  for (const e of s.log) if (e.d < m) { const k = weekStart(e.d); weekVols[k] = (weekVols[k] || 0) + (e.vol || 0); }
  const earlier = Object.keys(weekVols).filter(k => k < prev);
  const earlierFull = earlier.some(k => weekData(s, k, t).full);
  if (wk.full && !earlierFull) { closing = 'First full bar.'; lines[0] = `Last week: ${wk.n} of ${wk.n} workouts`; }   // design QC 18: say it once
  else if (earlier.length && earlier.every(k => weekVols[k] < vol)) closing = 'Your biggest week since you came back.';
  else {
    for (const r of roadBack(s)) {
      const d100 = s.ms['p100-' + r.key], d75 = s.ms['p75-' + r.key];
      if (d100 && d100 >= prev && d100 <= end) { closing = `${r.short} is back to your old number.`; break; }
      if (d75 && d75 >= prev && d75 <= end) { closing = `${r.short} is at 75% of your old number.`; break; }
    }
  }
  return { weekStart: prev, lines, closing };
}

export function dismissRecap(s, t) { s.recapSeen = weekStart(t); }
