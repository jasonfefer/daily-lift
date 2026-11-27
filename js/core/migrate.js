// v2 -> v3 migration. Adopted from /home/claude/v3/ref/migrate.js (audit section 4).
// Pure: no DOM, no storage. Additive only (every v2 field keeps its v2 meaning so v2 code can still read the state),
// idempotent (safe on every load, including state that v2 code re-saved after v3 ran).
import { EX, TYPE_SLOTS, EQUIP, TEMPLATES } from '../domain/program.js';

export const SCHEMA = 3;

const TYPE_OF = {};
for (const [id, e] of Object.entries(EX)) TYPE_OF[id] = TYPE_SLOTS.A.includes(e.slot) ? 'A' : 'B';
const STACK = new Set(Object.keys(EX).filter(id => EQUIP[EX[id].equip] && EQUIP[EX[id].equip].entry === 'stack'));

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

  s.meta = Object.assign({}, isObj(s.meta) ? s.meta : {}, { schema: SCHEMA });
  if (from < 3 && !s.meta.migratedFrom) { s.meta.migratedFrom = from; s.meta.migratedAt = now; }
  s.v = SCHEMA;
  return s;
}

// Every v2 key and value must survive unchanged (except v, and log order/dedupe).
export function lossless(v2, v3) {
  const problems = [];
  if (!isObj(v2)) return problems;
  for (const k of Object.keys(v2)) {
    if (k === 'v') continue;
    if (k === 'log') {
      for (const e of Array.isArray(v2.log) ? v2.log : []) {
        if (!e || !e.d) continue;
        const kept = v3.log.find(x => x.d === e.d);
        // Dedupe by date keeps the higher volume entry; anything else lost is a problem.
        if (!v3.log.some(x => JSON.stringify(x) === JSON.stringify(e)) && !(kept && (kept.vol || 0) >= (e.vol || 0))) problems.push('log ' + e.d);
      }
      continue;
    }
    if (V3_KEYS.has(k) ? !grew(v2[k], v3[k]) : !kept(v2[k], v3[k])) problems.push(k);
  }
  return problems;
}

// v3-only keys may legitimately grow on any load (e.g. exHist gains a session that v2 code logged after a rollback).
const V3_KEYS = new Set(['exHist', 'breaks', 'waterLog', 'gear', 'machines', 'prefs', 'meta', 'recapSeen']);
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
