// Weight entry math that matches the equipment (GAME_PLAN 5, DESIGN_SPEC 5.2). Pure.
// Values are always the number he reads: rack number, pin number (+ add-on), plates per side, or bar total.
import { EX, EQUIP, stepFor } from './program.js';
import { fmtW } from '../core/dates.js';
import * as gym from './gym.js';

const r2 = x => Math.round(x * 100) / 100;
const eqOf = id => (EX[id] && EQUIP[EX[id].equip]) || EQUIP.none;
const isNum = w => w !== '' && w != null && isFinite(Number(w));

export function exFor(s, id) {
  const e = EX[id];
  if (!e) return null;
  const m = (s && s.machines && s.machines[id]) || {};
  const out = Object.assign({ id }, e);
  if (Number(m.step) > 0) out.stackStep = Number(m.step);
  if (Number(m.countsAs) > 0) out.countsAs = Number(m.countsAs);   // pounds per pin unit (stack default 2)
  return out;
}

export const entryOf = id => eqOf(id).entry || 'none';

export function unitLabel(id) {
  const e = EX[id];
  if (!e) return '';
  return { db: 'lb each', db1: 'lb, one dumbbell', ezbar: 'lb, whole bar', stack: 'at the pin', plates: 'a side', smith: 'a side', bar: 'lb total' }[e.equip] || '';
}

/* ---------------- rack ---------------- */
export function rackOf(s, id) {
  const e = EX[id]; if (!e) return [];
  const g = s && s.gear && s.gear[e.equip];
  const list = (g && Array.isArray(g.rack) && g.rack.length) ? g.rack : (EQUIP[e.equip].rack || []);
  return [...list].map(Number).sort((a, b) => a - b);
}

export function rackNeighbors(s, id, w) {
  const rack = rackOf(s, id);
  if (!rack.length) return { prev: null, cur: w, next: null };
  const cur = isNum(w) ? snap(s, id, Number(w), 'near') : null;
  if (cur == null) return { prev: null, cur: null, next: rack[0] };
  const i = rack.indexOf(cur);
  return { prev: i > 0 ? rack[i - 1] : null, cur, next: i < rack.length - 1 ? rack[i + 1] : null };
}

/* ---------------- stack (v3.0.1: pin numbers) ----------------
 His stacks (Life Fitness and similar) print a per-side number at the pin, and the numbers do not go up evenly.
 So a stack weight is any positive pin number, plus an add-on (2.5 or 5) when one is engaged:
 stored value = pin + addOn, e.g. 72.5 = Pin 70 + 2.5. The add-on in use is remembered per machine
 (machines[id].addOn). Progression works in pin space and keeps the add-on (see session.js). */
export const stackAddOn = (s, id) => Number(s && s.machines && s.machines[id] && s.machines[id].addOn) || 0;

/* v3.0.2: a stack exercise can sit on one of his gym's machines (gym.js). With printed plates known, every number
 is a plate or a plate + one add-on the machine has, and -/+ walk the printed plates. "Other machine" and machines
 without photographed plates keep the 3.0.1 behavior (any pin, step 5). */
const isStackId = id => !!EX[id] && EX[id].equip === 'stack';
export const machineOf = (s, id) => isStackId(id) ? gym.machineOf(s, id) : null;
const platesOf = (s, id) => { const m = machineOf(s, id); return m && m.plates ? m : null; };
export const isAssist = id => !!(EX[id] && EX[id].assist);
export const addOnsFor = (s, id) => { const m = machineOf(s, id); return m ? m.addOns.slice() : EQUIP.stack.addOns.slice(); };
export const pinWord = id => isAssist(id) ? 'Assist' : 'Pin';

export function stackProfile(s, id) {
  const m = (s && s.machines && s.machines[id]) || {};
  const step = Number(m.step) > 0 ? Number(m.step) : stepFor(EX[id] || {});
  return { step, addOns: addOnsFor(s, id), addOn: stackAddOn(s, id), confirmed: m.src === 'set' };
}

// One step easier / harder for the drop offer, ease-in and assisted lifts (assist: more help is easier).
export function easier(s, id, w) {
  const m = platesOf(s, id);
  if (m && isNum(w)) return gym.easier(m, Number(w));
  return isAssist(id) ? stepUp(s, id, w) : stepDown(s, id, w);
}
export const isEasier = (id, a, b) => isAssist(id) ? Number(a) > Number(b) + 1e-9 : Number(a) < Number(b) - 1e-9;

// Progression target on a machine with printed plates (gym.progress), or null to use the generic rule.
export function machineTarget(s, id, w, action) {
  const m = platesOf(s, id);
  return m && isNum(w) ? gym.progress(m, Number(w), action) : null;
}

// Kept for compatibility: the one-time stack setup is gone in v3.0.1.
export const stackNeedsSetup = () => false;

// Any typed pin works. Pass `a` (the add-on stored with a logged set) to split history exactly.
// Without `a`: his working weight uses the remembered add-on (the picker sets it); older numbers fall back to
// splitting an add-on only when that leaves a whole-5 pin (72.5 = Pin 70 + 2.5, 70 = Pin 70).
const isWorking = (s, id, v) => (s && s.weights && Number(s.weights[id]) === v) || (s && s.current && s.current.w && Number(s.current.w[id]) === v);
const whole5 = x => Math.abs(x / 5 - Math.round(x / 5)) < 1e-9;
export function stackSplit(s, id, w, a) {
  if (!isNum(w)) return { pin: null, addOn: 0 };
  const v = r2(Number(w));
  if (isNum(a)) { const x = Number(a); return x > 0 && v - x > 0 ? { pin: r2(v - x), addOn: x } : { pin: v, addOn: 0 }; }
  const m = machineOf(s, id);
  if (m && m.plates) { const sp = gym.split(m, v); if (sp) return sp; }
  const rem = m ? (m.addOns.includes(stackAddOn(s, id)) ? stackAddOn(s, id) : 0) : stackAddOn(s, id);
  if (isWorking(s, id, v)) return rem > 0 && v - rem > 0 ? { pin: r2(v - rem), addOn: rem } : { pin: v, addOn: 0 };
  if (!m || !m.plates) if (!whole5(v)) for (const x of (m ? m.addOns : EQUIP.stack.addOns)) if (v - x > 0 && whole5(v - x)) return { pin: r2(v - x), addOn: x };
  return { pin: v, addOn: 0 };
}

export function stackWindow(s, id, w) {
  const { pin, addOn } = stackSplit(s, id, w);
  return { above: null, pin, below: null, addOn };
}

// Pins he has used on this machine, newest first, distinct, max 5 (quick chips in the picker).
export function recentPins(s, id, max = 5) {
  const out = [];
  const push = (w, a) => { if (!isNum(w) || Number(w) <= 0) return; const p = stackSplit(s, id, w, a).pin; if (p > 0 && !out.includes(p)) out.push(p); };
  const c = s && s.current;
  if (c && c.session) for (const it of c.session.items) if (it.id === id) for (const r of [...(c.sets[it.u] || [])].reverse()) if (r && r.done) push(r.w, r.a);
  if (c && c.w) push(c.w[id]);
  push(s.weights && s.weights[id]);
  const arr = (s.exHist && s.exHist[id]) || [];
  for (let i = arr.length - 1; i >= 0 && out.length < max; i--) for (const p of arr[i].s || []) push(p[0], p[2]);
  const m = platesOf(s, id);
  return (m ? out.filter(p => m.plates.includes(p)) : out).slice(0, max);
}

/* Pin entry (MUT, call inside store.update). Each returns the new working weight for the next set. */
// Typed pin number: on a machine with printed plates it snaps to the nearest plate; the add-on on now stays on.
export function typedPin(s, id, v) {
  const cur = s.current && s.current.w ? s.current.w[id] : '';
  const addOn = isNum(cur) ? stackSplit(s, id, cur).addOn : 0;
  const m = platesOf(s, id);
  const next = m ? gym.typed(m, v, addOn) : r2(Number(v) + addOn);
  if (!m) setStackAddOn(s, id, addOn);
  s.current.w[id] = next;
  return { w: next, pin: stackSplit(s, id, next).pin };
}
// A recent-pin chip: same add-on as now.
export const pickPin = (s, id, p) => typedPin(s, id, Number(p));
// Add-on chip: on, or off when it is already on.
export function toggleAddOn(s, id, a) {
  const cur = s.current && s.current.w ? s.current.w[id] : '';
  if (!isNum(cur)) return null;
  const sp = stackSplit(s, id, cur);
  const on = sp.addOn === Number(a) ? 0 : Number(a);
  if (!platesOf(s, id)) setStackAddOn(s, id, on);
  s.current.w[id] = r2(sp.pin + on);
  return { w: s.current.w[id], addOn: on };
}

export function setStackAddOn(s, id, addOn) {
  const m = s.machines[id] || (s.machines[id] = {});
  m.addOn = Number(addOn) > 0 ? Number(addOn) : 0;
  if (!m.addOn) delete m.addOn;
  return m;
}

// Optional: the pin jump he uses on this machine (default 5). Never changes his numbers.
export function setStackProfile(s, id, { step } = {}) {
  const m = s.machines[id] || (s.machines[id] = {});
  if (Number(step) > 0) m.step = Number(step);
  m.src = 'set';
  return m;
}

/* ---------------- plates ---------------- */
export const plateSet = () => EQUIP.plates.plateSet.slice();

function greedy(x) {
  const out = []; let left = r2(x);
  for (const p of EQUIP.plates.plateSet) while (left >= p - 1e-9) { out.push(p); left = r2(left - p); }
  return out;
}

export function loadOf(s, id, w) {
  const e = EX[id]; const q = eqOf(id);
  const v = isNum(w) ? Number(w) : 0;
  if (e && q.store === 'total' && e.equip === 'bar') {
    const base = q.base || 45;
    const perSide = r2(Math.max(0, (v - base) / 2));
    return { perSide, plates: greedy(perSide), base, total: v };
  }
  return { perSide: v, plates: greedy(v), base: 0, total: v };
}

export function fromLoad(id, plates, base) {
  const sum = r2((plates || []).reduce((a, b) => a + Number(b), 0));
  const e = EX[id];
  if (e && e.equip === 'bar') return r2((Number(base) || EQUIP.bar.base) + 2 * sum);
  return sum;
}

/* ---------------- shared ---------------- */
function ladder(s, id) {
  const q = eqOf(id);
  if (q.entry === 'rack') return rackOf(s, id);
  return null; // plates and stacks: arithmetic
}

export function snap(s, id, w, dir = 'near') {
  if (!isNum(w)) return w;
  const v = Number(w), q = eqOf(id);
  const L = ladder(s, id);
  if (L && L.length) {
    if (dir === 'down') { const c = L.filter(x => x <= v + 1e-9); return c.length ? c[c.length - 1] : L[0]; }
    if (dir === 'up') { const c = L.filter(x => x >= v - 1e-9); return c.length ? c[0] : L[L.length - 1]; }
    let best = L[0];
    for (const x of L) if (Math.abs(x - v) < Math.abs(best - v) - 1e-9) best = x;
    return best;
  }
  if (q.entry === 'stack') { const m = platesOf(s, id); return m ? gym.snap(m, v, dir) : Math.max(q.min, r2(v)); }   // any positive pin number is real, unless the machine's plates are known
  if (q.entry === 'plates') {
    const unit = EX[id].equip === 'bar' ? 5 : 2.5;
    const base = EX[id].equip === 'bar' ? (q.base || 45) : 0;
    const k = (v - base) / unit;
    const n = dir === 'down' ? Math.floor(k + 1e-9) : dir === 'up' ? Math.ceil(k - 1e-9) : Math.round(k);
    return Math.max(q.min, r2(base + n * unit));
  }
  return v;
}

export function stepUp(s, id, w) {
  const q = eqOf(id);
  if (!isNum(w)) { const m = q.entry === 'stack' && platesOf(s, id); return m ? gym.nearestPlate(m, q.emptyStart) : (q.emptyStart != null ? q.emptyStart : ''); }
  const v = Number(w);
  const L = ladder(s, id);
  if (L) { const c = L.filter(x => x > v + 1e-9); return c.length ? c[0] : v; }
  const m = q.entry === 'stack' && platesOf(s, id);
  if (m) return gym.plateUp(m, v);                                                          // next printed plate
  if (q.entry === 'plates' || q.entry === 'stack') return r2(v + stepFor(exFor(s, id)));   // stack: next pin, same add-on
  return v;
}

export function stepDown(s, id, w) {
  const q = eqOf(id);
  if (!isNum(w)) return '';
  const v = Number(w);
  const L = ladder(s, id);
  if (L) { const c = L.filter(x => x < v - 1e-9 && x >= q.min - 1e-9); return c.length ? c[c.length - 1] : v; }
  const m = q.entry === 'stack' && platesOf(s, id);
  if (m) return gym.plateDown(m, v);                                                        // previous printed plate
  if (q.entry === 'stack') { const n = r2(v - stepFor(exFor(s, id))); return n - stackAddOn(s, id) >= q.min - 1e-9 ? n : v; }
  if (q.entry === 'plates') return Math.max(q.min, r2(v - stepFor(exFor(s, id))));
  return v;
}

export function display(s, id, w) {
  const e = EX[id];
  const label = unitLabel(id);
  if (!e || !isNum(w)) return { num: '', label, text: '' };
  const v = Number(w);
  if (e.equip === 'stack') {
    const { pin, addOn } = stackSplit(s, id, v);
    return { num: fmtW(pin), label, text: weightText(s, id, v), short: weightShort(s, id, v), pin, addOn, total: v, addOnText: addOn ? `+ ${fmtW(addOn)}` : '' };
  }
  if (e.equip === 'plates' || e.equip === 'smith') {
    const L = loadOf(s, id, v);
    return { num: fmtW(v), label, text: `${fmtW(v)} a side`, plates: L.plates };
  }
  if (e.equip === 'bar') {
    const L = loadOf(s, id, v);
    return { num: fmtW(v), label, text: `${fmtW(v)} lb total`, plates: L.plates, base: L.base };
  }
  return { num: fmtW(v), label, text: `${fmtW(v)} ${label}` };
}

// Headline for the earned / drop card and the next-time copy.
export function headline(s, id, to, from, a) {
  const e = EX[id]; if (!e) return '';
  const t = fmtW(to);
  if (e.equip === 'db') return `The ${t}s next time`;
  if (e.equip === 'stack') return `${weightText(s, id, to, a)} next time`;
  const set = EQUIP.plates.plateSet;
  if (e.equip === 'plates' || e.equip === 'smith') {
    const d = r2(Number(to) - Number(from));
    if (isNum(from) && d > 0 && set.includes(d)) return `Add ${fmtW(d)} a side next time`;
    return `${t} a side next time`;
  }
  if (e.equip === 'bar') {
    const d = r2((Number(to) - Number(from)) / 2);
    if (isNum(from) && d > 0 && set.includes(d)) return `Add ${fmtW(d)} a side next time`;
    return `${t} lb next time`;
  }
  return `${t} lb next time`;
}

export function warmupWeight(s, id, w) {
  if (!isNum(w)) return '';
  const q = eqOf(id);
  const m = q.entry === 'stack' && platesOf(s, id);
  if (m) return gym.warmup(m, Number(w));
  if (isAssist(id)) return r2(Math.round(Number(w) * 1.5 / 5) * 5);                        // assisted on Other machine: more help
  if (q.entry === 'stack') {
    // about half on the pin, add-on off; stored as pin + remembered add-on so it reads "Pin 35 + 2.5" only if that fits
    const a = stackAddOn(s, id);
    const pin = Math.max(q.min, Math.floor((Number(w) / 2 - a) / 2.5) * 2.5);
    return r2(pin + a);
  }
  const half = Number(w) / 2;
  const v = snap(s, id, half, 'down');
  return Math.max(q.min || 0, Number(v) || 0);
}

export function equipWord(id) {
  const e = EX[id]; if (!e) return 'Mat';
  return { db: 'Dumbbells', db1: 'One dumbbell', stack: 'Stack', plates: 'Plates', smith: 'Smith', bar: 'Barbell', ezbar: 'EZ bar', none: 'Mat' }[e.equip] || '';
}

// Strings for any weight, in the language of the equipment (v3.0.1).
// Optional `a` = add-on stored with that logged set or session (exact history).
// weightText: 'Pin 70 + 2.5' / 'Pin 85' for stacks, plain number for everything else ('40', '90', '135').
export function weightText(s, id, w, a) {
  if (!isNum(w)) return '';
  const e = EX[id];
  if (e && e.equip === 'stack') { const { pin, addOn } = stackSplit(s, id, w, a); const p = pinWord(id); return addOn ? `${p} ${fmtW(pin)} + ${fmtW(addOn)}` : `${p} ${fmtW(pin)}`; }
  return fmtW(w);
}
// weightShort: '70 + 2.5' / '85' for stacks (logged set rows), plain number otherwise.
export function weightShort(s, id, w, a) {
  if (!isNum(w)) return '';
  const e = EX[id];
  if (e && e.equip === 'stack') { const { pin, addOn } = stackSplit(s, id, w, a); return addOn ? `${fmtW(pin)} + ${fmtW(addOn)}` : fmtW(pin); }
  return fmtW(w);
}
