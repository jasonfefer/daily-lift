// Storage keys, empty state, normalize. Pure.
import { migrate } from './migrate.js';

export const KEY = 'dailyLift.v1';                 // legacy name, kept so v2 and v3 read the same data
export const BACKUP_KEY = 'dailyLift.v2.backup';   // raw v2 string, written once, never overwritten
export const SNAP_KEY = 'dailyLift.snapshots';     // up to 3 {at, reason, state}
export const CORRUPT_PREFIX = 'dailyLift.corrupt.';

export function fresh() {
  return migrate({
    v: 3, startDate: null, restDow: 3, lastAck: null, log: [], weights: {}, hist: {},
    plan: { restSwap: [], weekendBonus: [], spreadLeft: 0, easeLeft: 0 }, swaps: {},
    water: {}, waterGoal: 4, bottleOz: 20, peaks: { shPress: 60, dbCurl: 40, bbBench: 225 },
    ms: {}, carryFrom: null, current: null, lastFinish: null, updatedAt: 0, msInit: true
  }, { now: 1 });
}

export const normalize = (s, opts) => migrate(s, opts);
