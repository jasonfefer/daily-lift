// v2 -> v3 migration. Adopted from /home/claude/v3/ref/migrate.js (audit section 4).
// Pure: no DOM, no storage. Additive only (every v2 field keeps its v2 meaning so v2 code can still read the state),
// idempotent (safe on every load, including state that v2 code re-saved after v3 ran).
import { EX, TYPE_SLOTS, EQUIP, TEMPLATES } from '../domain/program.js';
import { settleMachines } from '../domain/gym.js';

export const SCHEMA = 3;

const TYPE_OF = {};
for (const [id, e] of Object.entries(EX)) TYPE_OF[id] = TYPE_SLOTS.A.includes(e.slot) ? 'A' : 'B';
// Pin stacks from before 3.0.2 (assisted lifts are new in 3.0.2 and never had doubled numbers).
const STACK = new Set(Object.keys(EX).filter(id => EQUIP[EX[id].equip] && EQUIP[EX[id].equip].entry === 'stack' && !EX[id].assist));

function inTemplate(s, id, e) {
  const tpl = TEMPLATES[e.t + (e.l ? 'L' : 'S')] || [];
  return tpl.some(tid => tid === id || (s.swaps && s.swaps[tid] === id));
}
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const clone = x => JSON.parse(JSON.stringify(x));

export function migrate(input, opts = {}) {
  const now = opts.now || Date.now();
  const s = isObj(input) ? clone(input) : {};
  const from = Number(s.v) || 1;

  // ---- v2 fields: keep, only repair shape (same repairs v2 normalize() did) ----
  if (!Array.isArray(s.log)) s.log = [];
  const byDay = {};
  for (const e of s.log) if (e && e.d && (!byDay[e.d] || (e.vol || 0) > (byDay[e.d].vol || 0))) byDay[e.d] = e;
  s.log = Object.values(byDay).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  for (const k of ['weights', 'hist', 'swaps', 'water', 'ms']) if (!isObj(s[k])) s[k] = {};
  if (!isObj(s.peaks)) s.peaks = { shPress: 60, dbCurl: 40, bbBench: 225 };
  s.plan = Object.assign({ restSwap: [], weekendBonus: [], spreadLeft: 0, easeLeft: 0 }, isObj(s.plan) ? s.plan : {});
  for (const k of ['restSwap', 'weekendBonus']) if (!Array.isArray(s.plan[k])) s.plan[k] = [];
  for (const k of ['startDate', 'lastAck', 'carryFrom', 'current', 'lastFinish']) if (s[k] === undefined) s[k] = null;
  if (s.restDow == null) s.restDow = 3;
  if (s.waterGoal == null) s.waterGoal = 4;
  if (s.bottleOz == null) s.bottleOz = 20;
  if (s.updatedAt == null) s.updatedAt = 0;

  // ---- v3 additions (each step idempotent) ----
  if (!Array.isArray(s.breaks)) s.breaks = [];
  if (!isObj(s.waterLog)) s.waterLog = {};
  if (!isObj(s.gear)) s.gear = {};
  if (!isObj(s.machines)) s.machines = {};
  if (!isObj(s.prefs)) s.prefs = { sound: true };
  if (s.prefs.sound === undefined) s.prefs.sound = true;
  if (!isObj(s.exHist)) s.exHist = {};
  if (s.recapSeen === undefined) s.recapSeen = null;

  // Stack lifts he used in v2: ask once how that stack reads. Stored weights stay the printed pin numbers.
  for (const id of Object.keys(s.weights)) if (STACK.has(id) && !s.machines[id]) s.machines[id] = { src: 'v2' };

  // Backfill per-exercise history from v2 hist.last (one session per exercise is all v2 kept).
  // Also covers rollback: v2 code finished workouts after v3 ran, so hist.last is newer than exHist.
  const rollback = from < 3 && s.meta && s.meta.migratedFrom;     // v3 ran before, then v2 code saved again
  for (const [id, h] of Object.entries(s.hist)) {
    if (!h || !Array.isArray(h.last) || !h.last.length) continue;
    const t = TYPE_OF[id];
    const typed = s.log.filter(e => !t || e.t === t);
    const sets = h.last.map(x => [Number(x.w) || 0, Number(x.r) || 0]);
    const lastE1 = Math.round(Math.max(...sets.map(([w, r]) => w * (1 + r / 30))) * 10) / 10;
    let exact = h.best && h.best.d && Math.abs(lastE1 - h.best.e1) < 0.11 ? h.best.d : null;
    const arr = s.exHist[id] || (s.exHist[id] = []);
    // Rollback (QC R2-1): a v2 session that only tied the earlier best keeps the old best.d. Date it by the newest
    // workout of its type that included this exercise (template plus swaps), not by the matching value.
    if (rollback && exact && arr.length && exact <= arr[arr.length - 1].d) {
      const lastD = arr[arr.length - 1].d;
      const newer = typed.filter(e => e.d > lastD && inTemplate(s, id, e));
      if (newer.length) exact = null;
    }
    const d = exact || (typed.length ? typed[typed.length - 1].d : (h.best && h.best.d) || null);
    const same = arr.find(x => x.d === d);
    if (!same && (!arr.length || !d || d > arr[arr.length - 1].d)) arr.push(exact ? { d, s: sets } : { d, s: sets, inf: 1 });
  }

  pinFix(s);
  volFix(s);
  settleMachines(s);                // v3.0.2: remember the machine for each stack lift that already has a weight

  s.meta = Object.assign({}, isObj(s.meta) ? s.meta : {}, { schema: SCHEMA });
  if (from < 3 && !s.meta.migratedFrom) { s.meta.migratedFrom = from; s.meta.migratedAt = now; }
  s.v = SCHEMA;
  return s;
}

/* v3.0.1 one-time fix (flag fix.pin1): his pin stacks print a PER-SIDE number and he typed the doubled total.
 Halve every stored stack weight so the app holds the pin number he sees. log[].vol is never touched
 (pounds moved stay real; stack volume now counts pin x 2). Idempotent through the flag. Mutates s. */
const r2 = x => Math.round(x * 100) / 100;
const STACK_NAMES = new Set([...STACK].map(id => EX[id].name));
export function pinFix(s) {
  if (!isObj(s)) return s;
  if (isObj(s.fix) && s.fix.pin1) return s;
  const h2 = x => (typeof x === 'number' && isFinite(x)) ? r2(x / 2) : (typeof x === 'string' && x !== '' && isFinite(Number(x)) ? r2(Number(x) / 2) : x);
  const isStackRow = o => o && ((o.id && STACK.has(o.id)) || (!o.id && o.name && STACK_NAMES.has(o.name)));
  const addOns = EQUIP.stack.addOns;
  if (isObj(s.weights)) for (const id of Object.keys(s.weights)) if (STACK.has(id)) s.weights[id] = h2(s.weights[id]);
  if (isObj(s.hist)) for (const [id, h] of Object.entries(s.hist)) {
    if (!STACK.has(id) || !isObj(h)) continue;
    if (Array.isArray(h.last)) for (const x of h.last) if (x) x.w = h2(x.w);
    if (isObj(h.best) && h.best.e1 != null) h.best.e1 = h2(h.best.e1);
    if (h.topW != null) h.topW = h2(h.topW);
  }
  if (isObj(s.exHist)) for (const [id, arr] of Object.entries(s.exHist)) {
    if (!STACK.has(id) || !Array.isArray(arr)) continue;
    for (const e of arr) if (e && Array.isArray(e.s)) e.s = e.s.map(p => Array.isArray(p) ? [h2(p[0]), p[1]] : p);
  }
  if (isObj(s.machines)) for (const [id, m] of Object.entries(s.machines)) {
    if (!STACK.has(id) || !isObj(m)) continue;
    for (const k of ['first', 'step', 'addOn']) if (m[k] != null) m[k] = h2(m[k]);
    if (m.addOn != null && !addOns.includes(m.addOn)) delete m.addOn;
    delete m.count; delete m.plates;
  }
  const c = s.current;
  if (isObj(c)) {
    if (isObj(c.w)) for (const id of Object.keys(c.w)) if (STACK.has(id)) c.w[id] = h2(c.w[id]);
    if (isObj(c.dropFrom)) for (const id of Object.keys(c.dropFrom)) if (STACK.has(id)) c.dropFrom[id] = h2(c.dropFrom[id]);
    const items = (c.session && Array.isArray(c.session.items)) ? c.session.items : [];
    if (isObj(c.sets)) for (const it of items) if (it && STACK.has(it.id) && Array.isArray(c.sets[it.u])) for (const r of c.sets[it.u]) if (isObj(r) && r.w != null) r.w = h2(r.w);
  }
  const lf = s.lastFinish;
  if (isObj(lf)) for (const k of ['earned', 'dropped', 'prList']) if (Array.isArray(lf[k])) for (const x of lf[k]) if (isStackRow(x)) { if ('from' in x) x.from = h2(x.from); if ('to' in x) x.to = h2(x.to); if ('w' in x) x.w = h2(x.w); }
  if (Array.isArray(s.log)) for (const e of s.log) for (const k of ['up', 'dn']) if (e && Array.isArray(e[k])) for (const x of e[k]) if (isStackRow(x)) { x.from = h2(x.from); x.to = h2(x.to); }
  // Remember the add-on his halved working weight implies (145 -> 72.5 = Pin 70 + 2.5), unless one is already set.
  if (isObj(s.weights)) for (const id of Object.keys(s.weights)) {
    if (!STACK.has(id) || typeof s.weights[id] !== 'number') continue;
    const rem = r2(s.weights[id] % 5);
    const m = s.machines[id] || (s.machines[id] = {});
    if (m.addOn == null && addOns.includes(rem)) m.addOn = rem;
  }
  s.fix = Object.assign({}, isObj(s.fix) ? s.fix : {}, { pin1: 1 });
  return s;
}

/* v3.0.2 fix (flag fix.vol1, plus sv:1 on every log entry it has checked): the number at the pin is the whole stack,
 so a stack set counts pin x reps once. 3.0.1 counted it twice (and v2 typed doubled pins), so each log entry loses
 pin x reps for the stack sets stored for its day in exHist. Entries with no set detail stay as they are.
 Per-entry marks keep it idempotent and also fix days a rolled-back 3.0.1 logs later. Runs after pinFix. Mutates s. */
export function needsVolFix(s) { return isObj(s) && Array.isArray(s.log) && s.log.some(e => isObj(e) && !e.sv); }
export function volFix(s) {
  if (!isObj(s) || !Array.isArray(s.log)) return s;
  const xh = isObj(s.exHist) ? s.exHist : {};
  for (const e of s.log) {
    if (!isObj(e) || e.sv) continue;
    let cut = 0;
    for (const id of STACK) {
      const arr = xh[id];
      const m = isObj(s.machines) && s.machines[id];
      if (!Array.isArray(arr) || (isObj(m) && Number(m.countsAs) > 0)) continue;   // his own count: unchanged
      for (const x of arr) if (isObj(x) && x.d === e.d && Array.isArray(x.s)) for (const p of x.s) if (Array.isArray(p)) cut += (Number(p[0]) || 0) * (Number(p[1]) || 0);
    }
    if (cut > 0 && typeof e.vol === 'number' && isFinite(e.vol)) e.vol = Math.max(0, Math.round(e.vol - cut));
    e.sv = 1;
  }
  s.fix = Object.assign({}, isObj(s.fix) ? s.fix : {}, { vol1: 1 });
  return s;
}
const sameButVol = (a, b) => { const x = Object.assign({}, a, { vol: 0, sv: 0 }), y = Object.assign({}, b, { vol: 0, sv: 0 }); return kept(y, x); };

// Every v2 key and value must survive unchanged (except v, and log order/dedupe).
export function lossless(v2, v3) {
  const problems = [];
  if (!isObj(v2)) return problems;
  if (!(isObj(v2.fix) && v2.fix.pin1) && isObj(v3) && isObj(v3.fix) && v3.fix.pin1) {
    v2 = clone(v2);
    if (v2.exHist !== undefined && !isObj(v2.exHist)) delete v2.exHist;
    if (v2.machines !== undefined && !isObj(v2.machines)) delete v2.machines;
    if (!isObj(v2.machines) && isObj(v2.weights)) v2.machines = {};
    pinFix(v2);
    // keys pinFix itself added to a v2 state are not his data
    for (const k of ['fix']) delete v2[k];
  }
  for (const k of Object.keys(v2)) {
    if (k === 'v') continue;
    if (k === 'log') {
      for (const e of Array.isArray(v2.log) ? v2.log : []) {
        if (!e || !e.d) continue;
        const kept = v3.log.find(x => x.d === e.d);
        // Dedupe by date keeps the higher volume entry; anything else lost is a problem.
        if (!v3.log.some(x => JSON.stringify(x) === JSON.stringify(e)) && !(kept && (kept.vol || 0) >= (e.vol || 0))
            && !(kept && kept.sv && !e.sv && sameButVol(kept, e))) problems.push('log ' + e.d);   // v3.0.2 volume fix
      }
      continue;
    }
    if (V3_KEYS.has(k) ? !grew(v2[k], v3[k]) : !kept(v2[k], v3[k])) problems.push(k);
  }
  return problems;
}

// v3-only keys may legitimately grow on any load (e.g. exHist gains a session that v2 code logged after a rollback).
const V3_KEYS = new Set(['exHist', 'breaks', 'waterLog', 'gear', 'machines', 'machine', 'prefs', 'meta', 'recapSeen', 'fix']);
function grew(a, b) {
  if (Array.isArray(a)) return Array.isArray(b) && a.every(x => b.some(y => kept(x, y)));
  if (isObj(a)) return isObj(b) && Object.keys(a).every(k => k === 'migratedAt' || grew(a[k], b[k]));
  return a == null || JSON.stringify(a) === JSON.stringify(b);
}

// a survives in b: same primitives and arrays; objects may only gain keys (shape repairs), never lose or change one.
function kept(a, b) {
  if (isObj(a)) return isObj(b) && Object.keys(a).every(k => kept(a[k], b[k]));
  return JSON.stringify(a) === JSON.stringify(b);
}
