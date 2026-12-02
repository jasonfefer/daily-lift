// Machines at his gym: the numbers printed on each stack, which exercises use them, and how to step and progress on them.
// Pure: no DOM, no storage, no clock. Weights are the number printed on the plate at the pin, plus an add-on when one is on.

const r2 = x => Math.round(x * 100) / 100;
const isNum = w => w !== '' && w != null && isFinite(Number(w));
const range = (from, to, step) => { const out = []; for (let x = from; x <= to + 1e-9; x = r2(x + step)) out.push(r2(x)); return out; };
const EPS = 1e-9;

// kind 'stack': more is harder. kind 'assist': the stack helps, so a lower number is harder.
// plates: printed numbers in order (null = not photographed yet, step generically). addOns: add-on weights on the machine.
const HS = [10, ...range(25, 295, 15)];
export const MACHINES = {
  lfDual:        { label: 'Dual adjustable pulley', plates: range(2.5, 97.5, 5), addOns: [], kind: 'stack' },
  lfPush:        { label: 'Tricep pushdown station', plates: [10, 20, 30, 40, 50, 60, 70, 85, 100, 115, 130, 145, 160, 175, 190], addOns: [], kind: 'stack' },
  lfLowRow:      { label: 'Low row', plates: [25, 40, 55, 70, 85, 100, 120, 140, 160, 180, 200, 220, 240, 260], addOns: [], kind: 'stack' },
  lfTwoStack:    { label: 'Two-stack cable station', plates: [5, 10, 15, 20, 25, 30, 35, 42.5, 50, 57.5, 65, 72.5, 80, 87.5, 95], addOns: [], kind: 'stack' },
  hsPecFly:      { label: 'Hammer Strength pec fly / rear delt', plates: HS, addOns: [5], kind: 'stack' },
  hsRow:         { label: 'Hammer Strength row', plates: HS, addOns: [5], kind: 'stack' },
  hsTriExt:      { label: 'Hammer Strength triceps extension', plates: [10, 20, 30, 40, 50, ...range(65, 200, 15)], addOns: [5], kind: 'stack' },
  hsCurl:        { label: 'Hammer Strength biceps curl', plates: null, addOns: [5], kind: 'stack' },
  hoistChest:    { label: 'Hoist chest press', plates: [15, 30, 45, ...range(65, 345, 20)], addOns: [], kind: 'stack' },
  hoistShoulder: { label: 'Hoist shoulder press', plates: [8, 23, 38, ...range(58, 338, 20)], addOns: [], kind: 'stack' },
  hoistAssist:   { label: 'Hoist chin/dip assist', plates: [30, 45, 55, 70, 80, 95, 110, 120, 130, 145, 160, 170, 185, 200, 210, 220], addOns: [], kind: 'assist' }
};

export const OTHER = 'other';
export const OTHER_LABEL = 'Other machine';

// Exercise -> machines it can use at his gym, first = default. Exercises not listed use "Other machine" only.
const CABLE = ['lfDual', 'lfTwoStack'];
const PUSHDOWN = ['lfPush', 'lfDual', 'lfTwoStack'];
export const EX_MACHINES = {
  row: ['lfLowRow'], wideRow: ['lfLowRow'], machineRow: ['hsRow'],
  flyMachine: ['hsPecFly'], reverseFly: ['hsPecFly'], tricepMachine: ['hsTriExt'],
  machinePress: ['hoistChest'], machineShPress: ['hoistShoulder'], preacher: ['hsCurl'],
  ropePush: PUSHDOWN, barPush: PUSHDOWN, vBarPush: PUSHDOWN,
  cableCurl: CABLE, ropeHammer: CABLE, overheadRope: CABLE, cableFly: CABLE, lowCableFly: CABLE, cableLatRaise: CABLE,
  facePull: CABLE, cableRearFly: CABLE, straightArmPull: CABLE, oneArmPull: CABLE,
  assistPull: ['hoistAssist'], assistDip: ['hoistAssist']
};

export const machinesFor = id => (EX_MACHINES[id] || []).slice();
export const machine = mid => MACHINES[mid] || null;
export const labelOf = mid => (MACHINES[mid] ? MACHINES[mid].label : OTHER_LABEL);

/* ---------------- one machine (pure on the profile) ---------------- */
const plateOf = (m, w) => m.plates.find(p => Math.abs(p - w) < EPS);

// Is w a number this machine can make: a plate, or a plate plus one add-on. Unknown plates: anything positive.
export function fits(m, w) {
  if (!m || !isNum(w)) return false;
  const v = Number(w);
  if (!m.plates) return v > 0;
  return plateOf(m, v) != null || m.addOns.some(a => plateOf(m, r2(v - a)) != null);
}

// Every number the machine can make, low to high.
export function ladder(m) {
  if (!m || !m.plates) return [];
  const set = new Set(m.plates);
  for (const p of m.plates) for (const a of m.addOns) set.add(r2(p + a));
  return [...set].sort((a, b) => a - b);
}

// {pin, addOn} for a number on this machine, or null when the machine can't make it.
export function split(m, w) {
  if (!m || !m.plates || !isNum(w)) return null;
  const v = r2(Number(w));
  if (plateOf(m, v) != null) return { pin: v, addOn: 0 };
  for (const a of m.addOns) if (plateOf(m, r2(v - a)) != null) return { pin: r2(v - a), addOn: a };
  return null;
}

// Nearest printed plate (a tie goes to the lighter one).
export function nearestPlate(m, w) {
  if (!m || !m.plates || !isNum(w)) return w;
  const v = Number(w);
  let best = m.plates[0];
  for (const p of m.plates) if (Math.abs(p - v) < Math.abs(best - v) - EPS) best = p;
  return best;
}

// The pin he typed, snapped to the nearest plate, keeping the add-on he has on when the machine offers it.
export function typed(m, pin, addOn = 0) {
  const p = nearestPlate(m, pin);
  return m.addOns.includes(Number(addOn)) ? r2(p + Number(addOn)) : p;
}

// Nearest number the machine can make (plates and plate + add-on).
export function snap(m, w, dir = 'near') {
  const L = ladder(m);
  if (!L.length || !isNum(w)) return w;
  const v = Number(w);
  if (dir === 'down') { const c = L.filter(x => x <= v + EPS); return c.length ? c[c.length - 1] : L[0]; }
  if (dir === 'up') { const c = L.filter(x => x >= v - EPS); return c.length ? c[0] : L[L.length - 1]; }
  let best = L[0];
  for (const x of L) if (Math.abs(x - v) < Math.abs(best - v) - EPS) best = x;
  return best;
}

// -/+ buttons: previous / next printed plate (the add-on comes off). Stays put at the ends.
export function plateUp(m, w) {
  if (!isNum(w)) return m.plates[0];
  const c = m.plates.filter(p => p > Number(w) + EPS);
  return c.length ? c[0] : Number(w);
}
export function plateDown(m, w) {
  if (!isNum(w)) return m.plates[0];
  const c = m.plates.filter(p => p < Number(w) - EPS);
  return c.length ? c[c.length - 1] : Number(w);
}

export const isAssist = m => !!m && m.kind === 'assist';

// One step harder / easier on this machine. Assist: harder = less help = the plate below.
export const harder = (m, w) => isAssist(m) ? plateDown(m, w) : plateUp(m, w);
export const easier = (m, w) => isAssist(m) ? plateUp(m, w) : plateDown(m, w);

/*
 progress(m, w, action): the weight for next time on an uneven stack (double progression).
  'up'   next plate. If that jump is more than 12% of the weight and the machine has an add-on that is not on yet,
         put the add-on on first (Pin 100 -> Pin 100 + 5). Assist: one plate less help.
  'down' previous plate (the add-on comes off). Assist: one plate more help.
  Returns w when there is nowhere to go.
*/
export const BIG_JUMP = 0.12;
export function progress(m, w, action) {
  if (!m || !m.plates || !isNum(w)) return w;
  const v = Number(w);
  if (action === 'down') return easier(m, v);
  if (action !== 'up') return v;
  if (isAssist(m)) return harder(m, v);
  const next = plateUp(m, v);
  const sp = split(m, v);
  const a = m.addOns.length ? Math.min(...m.addOns) : 0;
  if (a && sp && !sp.addOn && next - v > BIG_JUMP * v + EPS && r2(v + a) < next) return r2(v + a);
  return next;
}

// Warm-up on a machine: about half on a printed plate (assist: about 1.5x the help).
export function warmup(m, w) {
  if (!m || !m.plates || !isNum(w)) return w;
  const v = Number(w);
  if (isAssist(m)) { const c = m.plates.filter(p => p <= v * 1.5 + EPS); return c.length ? c[c.length - 1] : v; }
  const c = m.plates.filter(p => p <= v / 2 + EPS);
  return c.length ? c[c.length - 1] : m.plates[0];
}

/* ---------------- his choice per exercise (state) ---------------- */
// s.machine = {exId: machineId | 'other'}. No stored choice: the exercise's default machine, unless the weight he
// has now is not a number that machine can make (then "Other machine" until he picks).
const weightNow = (s, id) => {
  const c = s && s.current && s.current.w && s.current.w[id];
  if (isNum(c)) return Number(c);
  const w = s && s.weights && s.weights[id];
  return isNum(w) ? Number(w) : null;
};

export function machineIdOf(s, id) {
  const list = EX_MACHINES[id];
  if (!list || !list.length) return OTHER;
  const stored = s && s.machine && s.machine[id];
  if (stored === OTHER) return OTHER;
  if (stored && MACHINES[stored]) return stored;
  const w = weightNow(s, id);
  return w == null || fits(MACHINES[list[0]], w) ? list[0] : OTHER;
}
export const machineOf = (s, id) => MACHINES[machineIdOf(s, id)] || null;

// Picker list for the stack sheet: this exercise's machines plus "Other machine". [] when there is nothing to choose.
export function choices(s, id) {
  const list = EX_MACHINES[id];
  if (!list || !list.length) return [];
  const cur = machineIdOf(s, id);
  return [...list, OTHER].map(mid => ({ id: mid, label: labelOf(mid), on: mid === cur }));
}

// MUT. Pick a machine. Never changes his saved weight. In an open workout, a weight the new machine can't make is
// replaced for the next set by the nearest plate (or kept when the difference is an add-on the machine has).
export function setMachine(s, id, mid) {
  if (!EX_MACHINES[id]) return null;
  const v = MACHINES[mid] ? mid : OTHER;
  if (!s.machine || typeof s.machine !== 'object') s.machine = {};
  s.machine[id] = v;
  const m = MACHINES[v];
  const c = s.current;
  if (m && m.plates && c && c.w && isNum(c.w[id]) && !fits(m, c.w[id])) c.w[id] = nearestPlate(m, c.w[id]);
  return v;
}

// Migration helper (idempotent): remember the machine for each exercise that already has a weight, so later edits
// never flip it. Fills missing entries only.
export function settleMachines(s) {
  if (!s || typeof s !== 'object') return s;
  if (!s.machine || typeof s.machine !== 'object' || Array.isArray(s.machine)) s.machine = {};
  const w = s.weights || {};
  for (const id of Object.keys(EX_MACHINES)) {
    if (s.machine[id] !== undefined || !isNum(w[id])) continue;
    const def = EX_MACHINES[id][0];
    s.machine[id] = fits(MACHINES[def], w[id]) ? def : OTHER;
  }
  return s;
}
