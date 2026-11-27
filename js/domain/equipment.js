// Weight entry math that matches the equipment (GAME_PLAN 5, DESIGN_SPEC 5.2). Pure.
// Values are always the number he reads: rack number, pin number (+ add-on), plates per side, or bar total.
import { EX, EQUIP, stepFor } from './program.js';
import { fmtW } from '../core/dates.js';

const r2 = x => Math.round(x * 100) / 100;
const eqOf = id => (EX[id] && EQUIP[EX[id].equip]) || EQUIP.none;
const isNum = w => w !== '' && w != null && isFinite(Number(w));

export function exFor(s, id) {
  const e = EX[id];
  if (!e) return null;
  const m = (s && s.machines && s.machines[id]) || {};
  const out = Object.assign({ id }, e);
  if (Number(m.step) > 0) out.stackStep = Number(m.step);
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

/* ---------------- stack ---------------- */
export function stackProfile(s, id) {
  const m = (s && s.machines && s.machines[id]) || {};
  const step = Number(m.step) > 0 ? Number(m.step) : stepFor(EX[id] || {});
  const first = Number(m.first) > 0 ? Number(m.first) : step;
  const count = Number(m.count) > 0 ? Number(m.count) : 20;
  return { first, step, count, addOns: EQUIP.stack.addOns.slice(), confirmed: m.src === 'set', addOn: Number(m.addOn) || 0 };
}

export const stackNeedsSetup = (s, id) => !!(s && s.machines && s.machines[id] && s.machines[id].src === 'v2');

const onLadder = (v, p) => v >= p.first - 1e-9 && Math.abs((v - p.first) / p.step - Math.round((v - p.first) / p.step)) < 1e-6;

export function stackPlates(s, id, w) {
  const p = stackProfile(s, id);
  let count = p.count;
  if (isNum(w)) count = Math.max(count, Math.ceil((Number(w) - p.first) / p.step) + 4);
  const out = [];
  for (let i = 0; i < count; i++) out.push(r2(p.first + i * p.step));
  return out;
}

export function stackSplit(s, id, w) {
  if (!isNum(w)) return { pin: null, addOn: 0 };
  const v = Number(w), p = stackProfile(s, id);
  if (p.addOn > 0 && onLadder(r2(v - p.addOn), p)) return { pin: r2(v - p.addOn), addOn: p.addOn };
  if (onLadder(v, p)) return { pin: v, addOn: 0 };
  const plates = stackPlates(s, id, v).filter(x => x < v);
  for (let i = plates.length - 1; i >= 0; i--) {
    const rem = r2(v - plates[i]);
    if (p.addOns.includes(rem)) return { pin: plates[i], addOn: rem };
  }
  const below = plates.length ? plates[plates.length - 1] : p.first;
  return { pin: below, addOn: r2(Math.max(0, v - below)) };
}

// Values the + and - buttons walk: every plate, plus plate + the add-on in use (if any).
// derive: also treat the add-on implied by w as in use (for + and - from his current weight). snap() passes false,
// so a computed target (warm-up half, earned, drop) lands on a plate or plate + the remembered add-on only.
export function stackSequence(s, id, w, derive = true) {
  const p = stackProfile(s, id);
  const plates = stackPlates(s, id, w);
  const set = new Set(plates);
  const add = p.addOn || (derive && isNum(w) ? stackSplit(s, id, w).addOn : 0);
  if (add > 0) for (const x of plates) set.add(r2(x + add));
  return [...set].sort((a, b) => a - b);
}

export function stackWindow(s, id, w) {
  const { pin, addOn } = stackSplit(s, id, w);
  const p = stackProfile(s, id);
  if (pin == null) return { above: null, pin: null, below: p.first, addOn: 0 };
  return { above: pin - p.step >= p.first - 1e-9 ? r2(pin - p.step) : null, pin, below: r2(pin + p.step), addOn };
}

// Saving a stack profile never changes his numbers (QC F2): if the working weight is not a plate on the new
// ladder but plate + an add-on makes it exact (145 = 140 + 5), that add-on is remembered and the weight kept.
export function setStackProfile(s, id, { first, step }) {
  const m = s.machines[id] || (s.machines[id] = {});
  if (Number(step) > 0) m.step = Number(step);
  if (Number(first) > 0) m.first = Number(first);
  m.src = 'set';
  const cur = s.current && s.current.w && isNum(s.current.w[id]) ? Number(s.current.w[id]) : null;
  const w = cur != null ? cur : (isNum(s.weights[id]) ? Number(s.weights[id]) : null);
  if (w != null) {
    delete m.addOn;
    const p = stackProfile(s, id);
    if (!onLadder(w, p)) {
      const plates = stackPlates(s, id, w).filter(x => x < w);
      for (let i = plates.length - 1; i >= 0; i--) {
        const rem = r2(w - plates[i]);
        if (p.addOns.includes(rem)) { m.addOn = rem; break; }
      }
    }
  }
  return m;
}

export function setStackAddOn(s, id, addOn) {
  const m = s.machines[id] || (s.machines[id] = {});
  m.addOn = Number(addOn) > 0 ? Number(addOn) : 0;
  if (!m.addOn) delete m.addOn;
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
function ladder(s, id, w, derive = true) {
  const q = eqOf(id);
  if (q.entry === 'rack') return rackOf(s, id);
  if (q.entry === 'stack') return stackSequence(s, id, w, derive);
  return null; // plates: arithmetic
}

export function snap(s, id, w, dir = 'near') {
  if (!isNum(w)) return w;
  const v = Number(w), q = eqOf(id);
  const L = ladder(s, id, v, false);
  if (L && L.length) {
    if (dir === 'down') { const c = L.filter(x => x <= v + 1e-9); return c.length ? c[c.length - 1] : L[0]; }
    if (dir === 'up') { const c = L.filter(x => x >= v - 1e-9); return c.length ? c[0] : L[L.length - 1]; }
    let best = L[0];
    for (const x of L) if (Math.abs(x - v) < Math.abs(best - v) - 1e-9) best = x;
    return best;
  }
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
  if (!isNum(w)) return q.emptyStart != null ? q.emptyStart : '';
  const v = Number(w);
  const L = ladder(s, id, v);
  if (L) { const c = L.filter(x => x > v + 1e-9); return c.length ? c[0] : v; }
  if (q.entry === 'plates') return r2(v + stepFor(exFor(s, id)));
  return v;
}

export function stepDown(s, id, w) {
  const q = eqOf(id);
  if (!isNum(w)) return '';
  const v = Number(w);
  const L = ladder(s, id, v);
  if (L) { const c = L.filter(x => x < v - 1e-9 && x >= q.min - 1e-9); return c.length ? c[c.length - 1] : v; }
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
    return { num: fmtW(v), label, text: addOn ? `Pin ${fmtW(pin)} + ${fmtW(addOn)}` : `Pin ${fmtW(pin)}`, pin, addOn, addOnText: addOn ? `+${fmtW(addOn)} add-on on` : '' };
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
export function headline(s, id, to, from) {
  const e = EX[id]; if (!e) return '';
  const t = fmtW(to);
  if (e.equip === 'db') return `The ${t}s next time`;
  if (e.equip === 'stack') {
    const { pin, addOn } = stackSplit(s, id, to);
    return addOn ? `Pin at ${fmtW(pin)} + ${fmtW(addOn)} next time` : `Pin at ${fmtW(pin)} next time`;
  }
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
  const half = Number(w) / 2;
  const v = snap(s, id, half, 'down');
  return Math.max(q.min || 0, Number(v) || 0);
}

export function equipWord(id) {
  const e = EX[id]; if (!e) return 'Mat';
  return { db: 'Dumbbells', db1: 'One dumbbell', stack: 'Stack', plates: 'Plates', smith: 'Smith', bar: 'Barbell', ezbar: 'EZ bar', none: 'Mat' }[e.equip] || '';
}
