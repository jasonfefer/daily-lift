// Water: bottles per day, pacing by time of day, run of goal days. Pure (MUT functions mutate the given state).
import { addDays, minutesOfDay } from '../core/dates.js';
import { isBreak } from './schedule.js';
import { checkMilestones } from './records.js';

const START = 8 * 60, END = 20 * 60;    // fixed pacing window 08:00 to 20:00 (DESIGN 6.7)

export const count = (s, t) => s.water[t] || 0;

export function add(s, t, now) {
  const before = count(s, t);
  s.water[t] = before + 1;
  (s.waterLog[t] || (s.waterLog[t] = [])).push(now);
  const goalHit = before < s.waterGoal && s.water[t] >= s.waterGoal;
  const newMs = checkMilestones(s, t).map(m => ({ key: m.key, title: m.title }));
  return { count: s.water[t], goalHit, newMs };
}

export function undo(s, t) {
  const n = count(s, t);
  if (n > 0) {
    s.water[t] = n - 1;
    const log = s.waterLog[t];
    if (log && log.length) log.pop();
    if (log && !log.length) delete s.waterLog[t];
  }
  return { count: count(s, t) };
}

export function pace(s, t, now) {
  const n = count(s, t), goal = s.waterGoal, oz = s.bottleOz;
  const f = Math.max(0, Math.min(1, (minutesOfDay(now) - START) / (END - START)));
  const expected = goal * f;
  const due = Math.floor(expected + 1e-9);
  let status, behind = 0, text;
  if (n >= goal) { status = 'goal'; text = 'Goal hit'; }
  else if (n >= due) { status = 'on'; text = 'On pace'; }
  else { status = 'behind'; behind = due - n; text = `${behind} behind`; }
  return {
    count: n, goal, oz, goalOz: goal * oz, ozNow: n * oz, expected, frac: n >= goal ? null : expected / goal,
    status, behind, text, amount: n > goal ? `${n} bottles, ${n * oz} oz` : `${n * oz} of ${goal * oz} oz`
  };
}

export function waterRun(s, t) {
  const g = s.waterGoal; let d = t;
  if (count(s, d) < g) d = addDays(d, -1);
  let n = 0;
  for (let i = 0; i < 800; i++, d = addDays(d, -1)) {
    if (count(s, d) >= g) n++;
    else if (isBreak(s, d)) continue;               // a trip pauses the run, never breaks it
    else break;
  }
  return n;
}

export function setGoal(s, n) { s.waterGoal = Math.max(1, Math.min(12, Math.round(Number(n) || 1))); return s.waterGoal; }
export function setBottle(s, oz) { s.bottleOz = Math.max(8, Math.min(64, Math.round((Number(oz) || 8) / 4) * 4)); return s.bottleOz; }
