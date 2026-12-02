// Workout session: build, prefill, log, drop offer, earned/drop/hold, swap, add, finish. Pure (MUT functions mutate the given state).
import { EX, ABS, TEMPLATES, TYPE, TYPE_SLOTS, SLOT_LABEL, WARMUP, EASE_RIR, phaseFor, nextWeight, setVolume, e1rm, stepFor } from './program.js';
import { isLong, nextType, workoutsDone, easeInfo, isBreak, weekBar, tomorrowText } from './schedule.js';
import { exFor, entryOf, snap, stepDown, display, headline, warmupWeight, equipWord, unitLabel, stackSplit, weightText, weightShort, easier, isEasier, machineTarget, machineOf } from './equipment.js';
import { prForSets, checkMilestones } from './records.js';
import * as gym from './gym.js';
import { today as todayOf, fmtNum, fmtW, clock, dowOf } from '../core/dates.js';

const isNum = w => w !== '' && w != null && isFinite(Number(w));
const FOUR_H = 4 * 3600e3;
const lowEnd = reps => parseInt(String(reps).split('-')[0], 10) || 10;
const highEnd = reps => parseInt(String(reps).split('-')[1], 10) || lowEnd(reps);

function cueFor(ph, ease) {
  if (ease) return '3 to 4 in the tank';
  return { 'Ramp-up': '3 to 4 in the tank', 'Build': '2 in the tank', 'Progress': '1 in the tank on the last set', 'Recovery week': 'Easy week' }[ph.label] || '';
}
function defined(o) { const r = {}; for (const k in o) if (o[k] !== undefined) r[k] = o[k]; return r; }

function liftItem(id, sets, ses, extra) {
  const e = EX[id];
  const ph = { reps: ses.reps, top: ses.top, bottom: ses.bottom };
  return Object.assign({
    id, kind: e.kind, name: e.name, group: e.group, slot: e.slot, equip: e.equip, entry: entryOf(id),
    sets, reps: ph.reps[e.kind], top: ph.top[e.kind], bottom: ph.bottom ? ph.bottom[e.kind] : null,
    rest: e.kind === 'comp' ? 90 : 60, cue: e.cue
  }, e.look ? { look: e.look } : {}, e.assist ? { assist: true } : {}, defined(extra || {}));
}
function absItem(a, extra) {
  return Object.assign({ id: 'abs-' + a.id, kind: 'abs', name: a.name, group: 'Abs', sets: 2, presc: a.presc, rest: 45, cue: a.cue, entry: 'none' }, defined(extra || {}));
}

export function buildSession(s, t) {
  const type = nextType(s), long = isLong(t), n = workoutsDone(s), ph = phaseFor(n);
  const brk = !!isBreak(s, t);
  const wb = s.plan.weekendBonus.includes(t), sp = s.plan.spreadLeft > 0;
  const ease = !brk && easeInfo(s, t).ease;
  const baseSets = ease ? Math.max(2, ph.sets - 1) : ph.sets;
  const ses = { date: t, type, long, week: ph.week, phase: ph.label, rir: ease ? EASE_RIR : ph.rir, cue: cueFor(ph, ease),
    reps: ph.reps, top: ph.top, bottom: ph.bottom, baseSets, wb, sp, ease, brk, items: [] };
  let lift = 0, ab = 0, k = 0;
  for (const tid of TEMPLATES[type + (long ? 'L' : 'S')]) {
    const u = 'i' + (k++);
    if (tid === 'tread') { ses.items.push({ u, id: 'tread', kind: 'cardio', name: WARMUP.name, group: WARMUP.group, mins: (long && !wb) ? WARMUP.minsLong : WARMUP.minsShort, sets: 0, entry: 'none', cue: '' }); continue; }
    if (tid === 'abs') { ses.items.push(absItem(ABS[(n + ab) % ABS.length], { u })); ab++; continue; }
    const id = (s.swaps[tid] && EX[s.swaps[tid]]) ? s.swaps[tid] : tid;
    let bonus = 0; if (wb && lift < 2) bonus++; if (sp && lift === 0) bonus++;
    ses.items.push(liftItem(id, baseSets + bonus, ses, { u, tid, bonus: bonus || undefined, warm: lift === 0 }));
    lift++;
  }
  return ses;
}

export function itemMinutes(it) {
  if (it.kind === 'cardio') return it.mins;
  if (it.kind === 'abs') return it.sets * 1.25;
  return it.sets * (it.kind === 'comp' ? 2.25 : 1.75) + (it.warm ? 1.5 : 0);
}
export function estMinutes(ses) { let m = 0; for (const it of ses.items) if (!it.kept) m += itemMinutes(it); return Math.max(5, Math.round(m / 5) * 5); }
export function rxText(it) {
  if (it.kind === 'cardio') return it.mins + ' min';
  if (it.kind === 'abs') return it.sets + ' x ' + it.presc;
  return it.sets + ' x ' + it.reps;
}

/* ---------------- history helpers ---------------- */
function lastSession(s, id) {
  const arr = (s.exHist && s.exHist[id]) || [];
  for (let i = arr.length - 1; i >= 0; i--) if (!arr[i].brk && arr[i].s && arr[i].s.length) return arr[i].s;
  const h = s.hist && s.hist[id];
  return h && h.last && h.last.length ? h.last.map(x => [Number(x.w) || 0, Number(x.r) || 0]) : null;
}

function prefillWeight(s, id, ease) {
  const e = EX[id];
  let base = s.weights[id] != null ? s.weights[id] : e.start;
  if (base == null || base === '') return '';
  if (ease && s.weights[id] != null) {
    // one step easier, rounded to the equipment (a machine: the plate below; assisted: one plate more help)
    base = machineOf(s, id) && machineOf(s, id).plates || e.assist ? easier(s, id, Number(base)) : snap(s, id, Number(base) - stepFor(exFor(s, id)), 'down');
  }
  base = Number(base);
  // A saved weight his machine can't make (set on another machine): preselect the nearest plate for this workout.
  const m = machineOf(s, id);
  if (m && m.plates && !Number.isNaN(base) && !gym.fits(m, base)) base = gym.nearestPlate(m, base);
  return base;
}

// Reps prefill (DESIGN 5.3 + audit B17): bottom of the range after a weight change, else last reps clamped into the range.
function prefillReps(s, it, i, w) {
  const bottom = it.bottom != null ? it.bottom : lowEnd(it.reps);
  const top = it.top < 99 ? it.top : highEnd(it.reps);
  const last = lastSession(s, it.id);
  if (!last || !isNum(w)) return bottom;
  const lastW = Math.max(...last.map(x => x[0]));
  if (Math.abs(lastW - Number(w)) > 1e-9) return bottom;
  const lr = (last[i] || last[last.length - 1])[1];
  return Math.min(top, Math.max(bottom, lr));
}

/* ---------------- current workout shape ---------------- */
function ensureCurrent(s) {
  const c = s.current; if (!c) return null;
  const ses = c.session;
  if (!ses.bottom) { const ph = phaseFor(workoutsDone(s)); ses.bottom = ph.bottom; if (!ses.reps) { ses.reps = ph.reps; ses.top = ph.top; ses.baseSets = ph.sets; } }
  if (!ses.cue) ses.cue = cueFor({ label: ses.phase }, ses.ease);
  if (ses.brk === undefined) ses.brk = false;
  ses.items.forEach((it, i) => {
    if (!it.u) it.u = String(i);
    const e = EX[it.id];
    if (e) {
      it.slot = it.slot || e.slot; it.group = e.group; it.equip = e.equip; it.entry = entryOf(it.id);
      if (it.bottom === undefined) it.bottom = ses.bottom ? ses.bottom[e.kind] : null;
      if (it.top === undefined) it.top = ses.top[e.kind];
      if (it.reps === undefined) it.reps = ses.reps[e.kind];
    } else if (!it.entry) it.entry = 'none';
    if (it.kind === 'cardio' && it.sets == null) it.sets = 0;
  });
  c.keep = c.keep || {}; c.warm = c.warm || {}; c.dropSkip = c.dropSkip || {}; c.w = c.w || {}; c.sets = c.sets || {};
  if (c.timer === undefined) c.timer = null;
  c.startedAt = c.startedAt || Date.now();
  if (!(c.idx >= 0)) c.idx = 0;
  if (c.idx >= ses.items.length) c.idx = ses.items.length - 1;
  for (const u in c.sets) if (Array.isArray(c.sets[u])) c.sets[u] = c.sets[u].map(x => (x && typeof x === 'object') ? x : { done: !!x });
  for (const it of ses.items) rowsFor(s, it);
  c.v = 3;
  return c;
}

function rowsFor(s, it) {
  const c = s.current;
  if (it.kind === 'cardio') return [];
  const rows = c.sets[it.u] || (c.sets[it.u] = []);
  for (let i = 0; i < it.sets; i++) {
    if (!rows[i]) rows[i] = { done: false };
    if (rows[i].r == null) rows[i].r = EX[it.id] ? prefillReps(s, it, i, c.w[it.id]) : 0;
  }
  rows.length = it.sets;
  return rows;
}

const anyLogged = c => !!c && Object.values(c.sets || {}).some(rows => Array.isArray(rows) && rows.some(r => r && r.done));
const curItem = s => s.current.session.items[s.current.idx];

/* ---------------- start, day change ---------------- */
export function start(s, t, now) {
  if (s.current && (s.current.date === t || anyLogged(s.current))) return ensureCurrent(s);
  const ses = buildSession(s, t), w = {};
  for (const it of ses.items) if (EX[it.id]) w[it.id] = prefillWeight(s, it.id, ses.ease);
  s.current = { date: t, startedAt: now, idx: 0, session: ses, sets: {}, w, keep: {}, warm: {}, dropSkip: {}, timer: null, seq: 0, v: 3 };
  return ensureCurrent(s);
}

export function dayChange(s, t, now) {
  const c = s.current;
  if (!c) return { autoFinished: null, kept: false, dropped: false };
  if (c.date === t) return { autoFinished: null, kept: true, dropped: false };
  if (!anyLogged(c)) { s.current = null; return { autoFinished: null, kept: false, dropped: true }; }
  if (now - (c.startedAt || 0) < FOUR_H) return { autoFinished: null, kept: true, dropped: false };
  const sc = finish(s, now, { auto: true });
  return { autoFinished: sc, kept: false, dropped: false };
}

export function abandon(s) {
  if (anyLogged(s.current)) return false;
  s.current = null;
  return true;
}

/* ---------------- view model ---------------- */
function lastText(s, id) {
  const last = lastSession(s, id);
  if (!last) return { text: 'First time', sets: [] };
  const key = x => x[0] + '|' + (x[2] == null ? '' : x[2]);
  const ws = [...new Set(last.map(key))];
  const wt = x => weightText(s, id, x[0], x[2]);
  const text = ws.length === 1
    ? `Last  ${wt(last[0])} x ${last.map(x => x[1]).join(', ')}`
    : `Last  ${last.map(x => wt(x) + ' x ' + x[1]).join(', ')}`;
  return { text, sets: last };
}

function dropWord(s, id, w, a) {
  const e = EX[id];
  if (e.equip === 'stack') return weightText(s, id, w, a).replace(/^Pin/, 'pin').replace(/^Assist/, 'assist');
  if (e.equip === 'plates' || e.equip === 'smith') return fmtW(w) + ' a side';
  return fmtW(w) + ' lb';
}

const r2 = x => Math.round(x * 100) / 100;
// nextWeight, with stacks worked in pin space so the add-on in use is kept (72.5 = Pin 70 + 2.5 goes up to Pin 75 + 2.5).
// v3.0.2: on a machine with printed plates the reps decide up/down and gym.js picks the plate (next plate, add-on
// first on a big jump; assisted lifts move the other way). The add-on that goes with the new weight comes back in `a`.
function advise(s, it, rows, cur) {
  const m = it.equip === 'stack' ? machineOf(s, it.id) : null;
  if (m && m.plates && isNum(cur)) {
    const nw = nextWeight(exFor(s, it.id), rows.map(r => ({ w: r.w, r: r.r, done: r.done })), it.top, it.bottom, Number(cur));
    if (nw.action === 'hold') return Object.assign({}, nw, { a: stackSplit(s, it.id, cur).addOn });
    const to = machineTarget(s, it.id, Number(cur), nw.action);
    const reason = String(nw.reason).split('. ')[0] + '.';
    return Object.assign({}, nw, { weight: to, reason, a: stackSplit(s, it.id, to).addOn });
  }
  const a = it.equip === 'stack' && isNum(cur) ? stackSplit(s, it.id, cur).addOn : 0;
  const sh = x => (x == null || x === '') ? x : r2(Number(x) - a);
  const nw = nextWeight(exFor(s, it.id), rows.map(r => ({ w: sh(r.w), r: r.r, done: r.done })), it.top, it.bottom, sh(cur));
  if (it.assist && nw.action !== 'hold') {                                                   // generic assisted stack: flip the direction
    const to = nw.action === 'up' ? stepDown(s, it.id, cur) : easier(s, it.id, cur);
    return Object.assign({}, nw, { weight: to, reason: String(nw.reason).split('. ')[0] + '.', a });
  }
  return Object.assign({}, nw, { weight: isNum(nw.weight) ? r2(Number(nw.weight) + a) : nw.weight, a: it.equip === 'stack' ? a : undefined });
}

function computeDropOffer(s, it) {
  const c = s.current;
  if (!EX[it.id] || it.entry === 'none' || it.bottom == null || c.session.brk) return null;
  const rows = rowsFor(s, it);
  const w = c.w[it.id];
  if (!isNum(w)) return null;
  let li = -1; rows.forEach((r, i) => { if (r.done) li = i; });
  if (li < 0) return null;
  const lastRow = rows[li];
  if (!rows.some(r => !r.done)) return null;
  if (c.dropSkip[it.u] === li) return null;
  if (!(Number(lastRow.r) <= it.bottom - 3)) return null;
  if (Math.abs(Number(lastRow.w) - Number(w)) > 1e-9) return null;           // already dropped
  const done = rows.filter(r => r.done && Math.abs(Number(r.w) - Number(w)) < 1e-9).map(r => ({ w: r.w, r: r.r, done: true }));
  const nw = advise(s, it, done, Number(w));
  let target = nw.action === 'down' ? (it.assist ? nw.weight : snap(s, it.id, nw.weight, 'down')) : easier(s, it.id, w);
  if (!isEasier(it.id, target, w)) target = easier(s, it.id, w);
  if (!isEasier(it.id, target, w)) return null;
  const setNo = rows.findIndex(r => !r.done) + 1;
  const m = it.equip === 'stack' ? machineOf(s, it.id) : null;
  const a = m && m.plates ? stackSplit(s, it.id, target).addOn : nw.a;          // a machine's split is exact; Other machine keeps 3.0.1's add-on
  return { w: target, setNo, text: it.assist ? `More help for set ${setNo}: ${dropWord(s, it.id, target, a)}?` : `Drop to ${dropWord(s, it.id, target, a)} for set ${setNo}?` };
}

function endAdvice(s, it) {
  const c = s.current;
  if (!EX[it.id] || it.entry === 'none' || c.session.brk) return null;
  const rows = rowsFor(s, it);
  if (!rows.length || !rows.every(r => r.done)) return null;
  const w = c.w[it.id];
  if (!isNum(w)) return null;
  const from = Number(w);
  const nw = advise(s, it, rows.map(r => ({ w: r.w, r: r.r, done: r.done })), from);
  let to = nw.weight;
  if (!it.assist) {
    if (nw.action === 'up') to = snap(s, it.id, to, 'up');
    if (nw.action === 'down') to = snap(s, it.id, to, 'down');
  }
  if (nw.action !== 'hold' && Math.abs(to - from) < 1e-9) return { action: 'hold', weight: from, from, reason: nw.reason, headline: '', keepLabel: '', kept: false };
  const e = EX[it.id];
  const keepLabel = e.equip === 'stack' ? `Keep ${weightText(s, it.id, from).replace(/^Pin/, 'pin').replace(/^Assist/, 'assist')}` : (e.equip === 'plates' || e.equip === 'smith') ? `Keep ${fmtW(from)} a side` : `Keep ${fmtW(from)} lb`;
  const reason = String(nw.reason).split('. ')[0].replace(/\.?$/, '.');   // design QC 7: the headline already says the weight
  return { action: nw.action, weight: to, from, a: nw.a, reason, headline: nw.action === 'hold' ? '' : headline(s, it.id, to, from, nw.a), keepLabel, kept: !!c.keep[it.id] };
}

export function workoutView(s, now) {
  const c = ensureCurrent(s);
  if (!c) return null;
  const ses = c.session, items = ses.items, it = items[c.idx], n = items.length;
  const itemDone = (x, i) => x.kind === 'cardio' ? i < c.idx : rowsFor(s, x).length > 0 && rowsFor(s, x).every(r => r.done);
  const progress = items.map((x, i) => ({ done: itemDone(x, i) }));
  const isLift = !!EX[it.id] && it.entry !== 'none';
  const tv = timerView(s, now);
  const view = {
    idx: c.idx, n, type: ses.type, item: it, progress,
    header: `${TYPE[ses.type].short === 'push' ? 'Push' : 'Pull'}  ${c.idx + 1} of ${n}`,
    back: c.idx === 0 ? 'Exit' : 'Back',
    target: it.kind === 'cardio' ? `${it.mins} min` : it.kind === 'abs' ? `${it.sets} x ${it.presc}` : `${it.sets} x ${it.reps} · ${ses.cue}`,
    weight: null, last: null, warm: null, rows: [], dropOffer: null, end: null, canAddSet: false, timer: tv, button: null, brk: !!ses.brk
  };
  if (it.kind === 'cardio') {
    const nextIt = items[c.idx + 1];
    const running = tv.kind === 'tread' && (tv.state === 'running' || tv.state === 'over');
    view.button = running || tv.state === 'late'
      ? (nextIt ? { act: 'next', label: `Next: ${nextIt.name}` } : { act: 'finish', label: 'Finish workout' })
      : { act: 'tread', label: `Start ${it.mins} min timer` };
    return view;
  }
  const rows = rowsFor(s, it);
  const cur = rows.findIndex(r => !r.done);
  const w = c.w[it.id];
  if (isLift) {
    const d = display(s, it.id, w);
    view.weight = { id: it.id, value: isNum(w) ? Number(w) : '', entry: it.entry, display: d, unit: unitLabel(it.id), canDown: isNum(w) && stepDown(s, it.id, w) < Number(w), canUp: true };
    view.last = lastText(s, it.id);
    if (it.warm && isNum(w)) { const ww = warmupWeight(s, it.id, w); view.warm = { w: ww, r: 15, text: `Warm-up  ${fmtW(ww)} x 15`, done: !!c.warm[it.u] }; }
  }
  view.rows = rows.map((r, i) => ({
    i, r: r.r, w: r.w, done: !!r.done, pr: r.pr || false, current: i === cur,
    text: r.done ? (isLift ? `${weightShort(s, it.id, r.w, r.a)} x ${r.r}` : it.presc) : ''
  }));
  view.dropOffer = isLift ? computeDropOffer(s, it) : null;
  view.end = isLift ? endAdvice(s, it) : null;
  view.canAddSet = (it.extra || 0) < 2;
  if (cur >= 0) view.button = { act: isLift && !isNum(w) ? 'needWeight' : 'log', label: `Log set ${cur + 1}` };
  else if (c.idx < n - 1) view.button = { act: 'next', label: `Next: ${items[c.idx + 1].name}` };
  else view.button = { act: 'finish', label: 'Finish workout' };
  return view;
}

/* ---------------- logging ---------------- */
function recomputePR(s, it) {
  if (!EX[it.id]) return null;
  const rows = rowsFor(s, it);
  rows.forEach(r => { r.pr = false; });
  if (s.current.session.brk) return null;
  const pr = prForSets(s, it.id, rows, it.bottom != null ? it.bottom : lowEnd(it.reps));
  if (pr) rows[pr.i].pr = pr.kind;
  return pr;
}

export function logSet(s, now) {
  const c = ensureCurrent(s); if (!c) return { ok: false };
  const it = curItem(s);
  if (it.kind === 'cardio') return { ok: false };
  const rows = rowsFor(s, it);
  const i = rows.findIndex(r => !r.done);
  if (i < 0) return { ok: false, allDone: true };
  if (EX[it.id] && it.entry !== 'none' && !isNum(c.w[it.id])) return { ok: false, needWeight: true };
  return logRow(s, it.u, i, now);
}

export function logRow(s, u, i, now) {
  const c = ensureCurrent(s);
  const it = c.session.items.find(x => x.u === u); if (!it || it.kind === 'cardio') return { ok: false };
  const rows = rowsFor(s, it), r = rows[i]; if (!r) return { ok: false };
  if (EX[it.id] && it.entry !== 'none') {
    if (!isNum(c.w[it.id])) return { ok: false, needWeight: true };
    r.w = Number(c.w[it.id]);
    if (it.equip === 'stack') r.a = stackSplit(s, it.id, r.w).addOn;      // add-on in use, so history reads exactly
  }
  r.done = true; r.at = now;
  const pr = recomputePR(s, it);
  const allDone = rows.every(x => x.done);
  const next = rows.findIndex(x => !x.done);
  if (!allDone) startTimer(s, now, it.rest, 'rest', next + 1);
  else c.timer = null;
  const dropOffer = EX[it.id] ? computeDropOffer(s, it) : null;
  return { ok: true, i, pr: rows[i].pr || false, prInfo: pr && pr.i === i ? pr : null, rest: allDone ? 0 : it.rest, dropOffer, allDone };
}

export function undoRow(s, u, i) {
  const c = ensureCurrent(s);
  const it = c.session.items.find(x => x.u === u); if (!it) return;
  const r = rowsFor(s, it)[i]; if (!r) return;
  r.done = false; delete r.at;
  recomputePR(s, it);
}

export function setReps(s, u, i, r) {
  const c = ensureCurrent(s);
  const it = c.session.items.find(x => x.u === u); if (!it) return;
  const row = rowsFor(s, it)[i]; if (!row) return;
  row.r = Math.max(1, Math.min(60, Math.round(Number(r) || 1)));
  if (row.done) recomputePR(s, it);
  return row.r;
}
export function bumpReps(s, u, i, delta) {
  const c = ensureCurrent(s);
  const it = c.session.items.find(x => x.u === u); if (!it) return;
  const row = rowsFor(s, it)[i]; if (!row) return;
  return setReps(s, u, i, (row.r || 0) + delta);
}

export function setWeight(s, id, w) {
  const c = ensureCurrent(s); if (!c) return;
  c.w[id] = (w === '' || w == null) ? '' : Number(w);
  return c.w[id];
}

export function acceptDrop(s) {
  const c = ensureCurrent(s); const it = curItem(s);
  const offer = computeDropOffer(s, it); if (!offer) return null;
  c.dropFrom = c.dropFrom || {};
  if (c.dropFrom[it.id] == null) c.dropFrom[it.id] = Number(c.w[it.id]);   // for the scorecard Down row (QC F5)
  c.w[it.id] = offer.w;
  return offer.w;
}
export function dismissDrop(s) {
  const c = ensureCurrent(s); const it = curItem(s);
  let li = -1; rowsFor(s, it).forEach((r, i) => { if (r.done) li = i; });
  c.dropSkip[it.u] = li;
}
export function toggleKeep(s, id) { const c = ensureCurrent(s); if (c.keep[id]) delete c.keep[id]; else c.keep[id] = true; return !!c.keep[id]; }
export function toggleWarm(s, u) { const c = ensureCurrent(s); if (c.warm[u]) delete c.warm[u]; else c.warm[u] = true; return !!c.warm[u]; }

export function addSet(s, u) {
  const c = ensureCurrent(s);
  const it = c.session.items.find(x => x.u === u) || curItem(s);
  if (!it || it.kind === 'cardio' || (it.extra || 0) >= 2) return false;
  it.extra = (it.extra || 0) + 1; it.sets++;
  rowsFor(s, it);
  return true;
}

export function next(s) {
  const c = ensureCurrent(s);
  const it = curItem(s);
  if (it.kind === 'cardio' && c.timer && c.timer.kind === 'tread') c.timer = null;
  if (c.idx >= c.session.items.length - 1) return { finish: true };
  c.idx++;
  return { finish: false };
}
export function back(s) {
  const c = ensureCurrent(s);
  if (c.idx === 0) return { exit: true };
  c.idx--;
  return { exit: false };
}
export function goTo(s, idx) { const c = ensureCurrent(s); c.idx = Math.max(0, Math.min(c.session.items.length - 1, idx)); }

/* ---------------- swap, add ---------------- */
export function swapOptions(s) {
  const c = ensureCurrent(s); const it = curItem(s);
  if (it.kind === 'cardio') return [];
  const used = new Set(c.session.items.map(x => x.id));
  if (it.kind === 'abs') return ABS.filter(a => !used.has('abs-' + a.id)).map(a => ({ id: 'abs-' + a.id, name: a.name, equipWord: 'Mat', presc: a.presc }));
  // v3.0.2: equipment not at his gym is hidden, except the template exercise and the one his plan uses for this slot.
  const plan = it.tid && s.swaps ? s.swaps[it.tid] : null;
  return Object.keys(EX).filter(k => EX[k].slot === it.slot && k !== it.id && (EX[k].gym !== false || k === it.tid || k === plan))
    .map(k => { const m = machineOf(s, k); return Object.assign({ id: k, name: EX[k].name, equipWord: equipWord(k) }, m ? { machine: m.label } : {}, EX[k].look ? { look: EX[k].look } : {}, k === it.tid ? { original: true } : {}); });
}

function newU(c) { c.seq = (c.seq || 0) + 1; return 'x' + c.seq; }

export function swap(s, newId, always) {
  const c = ensureCurrent(s), ses = c.session, old = curItem(s);
  if (old.kind === 'cardio') return null;
  const rows = rowsFor(s, old);
  const logged = rows.filter(r => r.done).length;
  const planned = old.sets;
  let ni;
  const u = newU(c);
  if (old.kind === 'abs') {
    const a = ABS.find(x => 'abs-' + x.id === newId); if (!a) return null;
    ni = absItem(a, { u, sets: planned, extra: old.extra, added: old.added });
  } else {
    if (!EX[newId]) return null;
    ni = liftItem(newId, planned, ses, { u, tid: old.tid, bonus: old.bonus, warm: old.warm, extra: old.extra, added: old.added });
    if (c.w[newId] === undefined) c.w[newId] = prefillWeight(s, newId, ses.ease);
    if (always && old.tid) { if (newId === old.tid) delete s.swaps[old.tid]; else s.swaps[old.tid] = newId; }
  }
  if (logged > 0) {
    // B11: keep the logged sets as a finished item, put the new exercise right after it.
    c.sets[old.u] = rows.filter(r => r.done);
    old.sets = logged; old.kept = true; old.warm = false;
    ses.items.splice(c.idx + 1, 0, ni);
    c.idx++;
  } else {
    delete c.sets[old.u];
    ses.items[c.idx] = ni;
  }
  rowsFor(s, ni);
  return { name: ni.name, kept: logged > 0 };
}

export function addOptions(s) {
  const c = ensureCurrent(s), ses = c.session;
  const est = estMinutes(ses);
  if (ses.week <= 2 && ses.items.some(x => x.added)) return { cap: true, capText: 'One extra is the cap this week.', groups: [] };
  const used = new Set(ses.items.map(i => i.id));
  const mk = id => {
    const isAbs = id.startsWith('abs-');
    const it = isAbs ? absItem(ABS.find(x => 'abs-' + x.id === id)) : liftItem(id, ses.baseSets, ses);
    const mins = Math.max(2, Math.round(itemMinutes(it)));
    return { id, name: it.name, equipWord: isAbs ? 'Mat' : equipWord(id), mins, minsText: `${mins} min`, over: est + mins > 60 };
  };
  const groups = [];
  for (const sl of TYPE_SLOTS[ses.type]) {
    const ids = Object.keys(EX).filter(k => EX[k].slot === sl && !used.has(k) && EX[k].gym !== false);
    if (ids.length) groups.push({ label: SLOT_LABEL[sl], opts: ids.map(mk) });
  }
  const abs = ABS.filter(a => !used.has('abs-' + a.id)).map(a => mk('abs-' + a.id));
  if (abs.length) groups.push({ label: 'Abs', opts: abs });
  return { cap: false, groups };
}

export function addExercise(s, id) {
  const c = ensureCurrent(s), ses = c.session;
  const isAbs = id.startsWith('abs-'), u = newU(c);
  let it;
  if (isAbs) { const a = ABS.find(x => 'abs-' + x.id === id); if (!a) return null; it = absItem(a, { u, added: true }); }
  else { if (!EX[id]) return null; it = liftItem(id, ses.baseSets, ses, { u, added: true }); if (c.w[id] === undefined) c.w[id] = prefillWeight(s, id, ses.ease); }
  ses.items.splice(c.idx + 1, 0, it);
  rowsFor(s, it);
  return { name: it.name, text: `${it.name} is next` };
}

/* ---------------- timer ---------------- */
export function startTimer(s, now, sec, kind = 'rest', setNo) {
  const c = s.current; if (!c) return;
  c.timer = { end: now + sec * 1000, total: sec, kind, setNo: setNo || null };
}
export function addTime(s, now, sec = 30) {
  const c = s.current; if (!c || !c.timer) return;
  if (c.timer.end < now) c.timer.end = now;
  c.timer.end += sec * 1000; c.timer.total += sec;
}
export function skipTimer(s) { if (s.current) s.current.timer = null; }

export function timerView(s, now) {
  const c = s.current, tm = c && c.timer;
  if (!tm) return { state: 'idle', left: 0, total: 0, frac: 0, text: '', endText: null, setNo: null, kind: null, endsAt: null };
  const base = { total: tm.total, setNo: tm.setNo, kind: tm.kind, endsAt: tm.end };
  if (now < tm.end) {
    const left = (tm.end - now) / 1000;
    return Object.assign(base, { state: 'running', left, frac: Math.max(0, Math.min(1, left / tm.total)), text: clock(left), endText: null });
  }
  const ago = now - tm.end;
  const doneText = tm.kind === 'tread' ? 'Warm-up done.' : (tm.setNo ? `Go. Set ${tm.setNo}.` : 'Go.');
  if (ago < 6000) return Object.assign(base, { state: 'over', left: 0, frac: 0, text: '0:00', endText: doneText });
  if (ago < 600e3) return Object.assign(base, { state: 'late', left: 0, frac: 0, text: '0:00', endText: tm.kind === 'tread' ? 'Warm-up done.' : `Rest ended ${clock(ago / 1000)} ago` });
  return Object.assign(base, { state: 'idle', left: 0, frac: 0, text: '', endText: null });
}

/* ---------------- finish ---------------- */
export function finish(s, now, { auto = false } = {}) {
  const c = ensureCurrent(s); if (!c) return null;
  const ses = c.session, brk = !!ses.brk;
  let vol = 0, prs = 0, sets = 0, extraSets = 0, added = 0, lastAt = 0;
  const earned = [], dropped = [], prList = [], up = [], dn = [];
  const doneIds = new Set();
  for (const it of ses.items) {
    extraSets += it.extra || 0; if (it.added) added++;
    if (it.kind === 'cardio') continue;
    const rows = rowsFor(s, it);
    for (const r of rows) if (r.done && r.at > lastAt) lastAt = r.at;
    sets += rows.filter(r => r.done).length;
    if (!EX[it.id]) continue;
    const e = exFor(s, it.id);
    const done = rows.filter(r => r.done && Number(r.r) > 0 && (it.entry === 'none' || Number(r.w) > 0));
    done.forEach(r => { vol += setVolume(e, Number(r.w) || 0, Number(r.r)); });
    const prRow = done.find(r => r.pr);
    if (prRow) { prs++; prList.push({ id: it.id, name: it.name, w: prRow.w, r: prRow.r, kind: prRow.pr, text: weightText(s, it.id, prRow.w, prRow.a) }); }
    if (!done.length) continue;
    // per-exercise history (merge if the same exercise shows up twice today)
    const arr = s.exHist[it.id] || (s.exHist[it.id] = []);
    const sameDay = arr.find(x => x.d === c.date && !!x.brk === brk);
    const pairs = done.map(r => it.equip === 'stack' ? [Number(r.w) || 0, Number(r.r), Number(r.a) || 0] : [Number(r.w) || 0, Number(r.r)]);
    if (sameDay) { sameDay.s.push(...pairs); if (prRow && !sameDay.pr) sameDay.pr = prRow.pr; }
    else arr.push(Object.assign({ d: c.date, s: pairs }, prRow ? { pr: prRow.pr } : {}, brk ? { brk: 1 } : {}));
    if (arr.length > 400) arr.splice(0, arr.length - 400);
    if (brk) continue;                                  // GAME_PLAN 6: break workouts never change saved numbers
    const h = s.hist[it.id] || (s.hist[it.id] = {});
    h.last = done.map(r => ({ w: Number(r.w) || 0, r: Number(r.r) }));
    const be = Math.max(...done.map(r => e1rm(Number(r.w) || 0, Number(r.r))));
    if (!h.best || be > h.best.e1) h.best = { e1: Math.round(be * 10) / 10, d: c.date };
    const tw = Math.max(0, ...done.filter(r => r.r >= 8).map(r => Number(r.w) || 0));
    if (tw > (h.topW || 0)) h.topW = tw;
    if (doneIds.has(it.id)) continue;
    doneIds.add(it.id);
    const raw = c.w[it.id];
    if (!isNum(raw) || it.entry === 'none') continue;
    const used = Number(raw), stored = s.weights[it.id];
    const adv = it.kept ? null : endAdvice(s, it);
    let nw = used, kind = null;
    if (adv && !c.keep[it.id] && (adv.action === 'up' || adv.action === 'down')) { nw = adv.weight; kind = adv.action; }
    let from = used;
    const from0 = c.dropFrom && c.dropFrom[it.id];
    if (from0 != null && kind !== 'up' && isEasier(it.id, nw, from0)) { kind = 'down'; from = from0; }   // accepted a mid-exercise drop
    if (ses.ease && stored != null && kind !== 'down' && isEasier(it.id, nw, stored)) nw = Number(stored);
    const fa = stackSplit(s, it.id, used).addOn;                               // working weight: exact add-on
    const tx = (w, a) => it.equip === 'stack' ? weightText(s, it.id, w, a) : fmtW(w);
    const row = () => ({ id: it.id, name: it.name, from, to: nw, fromText: tx(from, from === used ? fa : undefined), toText: tx(nw, adv && adv.a != null ? adv.a : undefined) });
    if (kind === 'up') { earned.push(row()); up.push({ id: it.id, from, to: nw }); }
    if (kind === 'down') { dropped.push(row()); dn.push({ id: it.id, from, to: nw }); }
    s.weights[it.id] = nw;
  }
  const end = auto && lastAt ? lastAt : now;
  const mins = Math.min(180, Math.max(1, Math.round((end - (c.startedAt || end)) / 60000)));
  const planned = ses.items.filter(x => x.kind !== 'cardio').reduce((a, x) => a + x.sets, 0);
  const prev = [...s.log].reverse().find(e => e.t === ses.type && !!e.l === !!ses.long && e.vol > 0 && !e.brk && e.d !== c.date);
  const comparable = !!prev && vol > 0 && sets >= planned * 0.7;
  const pct = comparable ? Math.round((vol - prev.vol) / prev.vol * 100) : null;
  const what = `${ses.long ? 'long ' : ''}${TYPE[ses.type].short} day`;
  let compare = '';
  if (!brk) {
    if (!prev) compare = `First ${what}. Next time, a number to beat.`;
    else if (!comparable) compare = `Shorter than usual. Last time was ${fmtNum(prev.vol)} lb.`;
    else if (pct > 0) compare = `Up ${pct}% on your last ${what}`;
    else if (pct < 0) compare = `${fmtNum(prev.vol)} lb last ${what}`;
    else compare = `Same as your last ${what}`;
  }
  // sv: stack sets counted once (v3.0.2), so the volume fix never touches this entry
  const entry = Object.assign({ d: c.date, t: ses.type, l: ses.long ? 1 : 0, vol: Math.round(vol), prs, sets, mins, sv: 1 },
    auto ? { auto: 1 } : {}, brk ? { brk: 1 } : {}, up.length ? { up } : {}, dn.length ? { dn } : {});
  const i = s.log.findIndex(e => e.d === c.date);
  if (i >= 0) {
    // R6: a second workout on the same date adds to the first instead of replacing it
    const o = s.log[i];
    o.vol = (o.vol || 0) + entry.vol; o.prs = (o.prs || 0) + prs; o.sets = (o.sets || 0) + sets; o.mins = (o.mins || 0) + mins;
    if (up.length) o.up = [...(o.up || []), ...up];
    if (dn.length) o.dn = [...(o.dn || []), ...dn];
    if (ses.long) o.l = 1;
  } else {
    s.log.push(entry);
    s.log.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  }
  // B1: a rest day becomes a training day only once a workout there is finished
  if (!brk && dowOf(c.date) === s.restDow && !s.plan.restSwap.includes(c.date) && !isBreak(s, c.date)) s.plan.restSwap.push(c.date);
  if (ses.sp) s.plan.spreadLeft = Math.max(0, s.plan.spreadLeft - 1);
  if (ses.ease && s.plan.easeLeft > 0) s.plan.easeLeft = Math.max(0, s.plan.easeLeft - 1);
  s.carryFrom = null;
  s.current = null;
  const newMs = checkMilestones(s, todayOf(now)).map(m => ({ key: m.key, title: m.title }));
  const wk = weekBar(s, c.date, { current: null });
  const score = {
    date: c.date, type: ses.type, long: ses.long, vol: Math.round(vol), mins, sets, prs,
    pct, prevVol: prev ? prev.vol : null, partial: !!prev && !comparable, compare,
    earned, dropped, prList, newMs, extraSets, added, auto: !!auto, brk,
    week: { n: wk.n, max: wk.max, full: wk.full, line: wk.line },
    tomorrow: tomorrowText(s, c.date)
  };
  s.lastFinish = score;
  return score;
}

