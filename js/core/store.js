// The only module that reads or writes localStorage.
import { KEY, BACKUP_KEY, SNAP_KEY, CORRUPT_PREFIX, fresh } from './schema.js';

const KEEP_PREFIX = 'dailyLift.keep.';   // raw copy kept when the lossless check flags anything
import { migrate, lossless, needsVolFix } from './migrate.js';

let storage = null;
let state = null;
let readOnly = false;
let failing = false;
const subs = new Set();
const errSubs = new Set();

const memoryStorage = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
};

function rawGet(k) { try { return storage.getItem(k); } catch (e) { return null; } }
function rawSet(k, v) { storage.setItem(k, v); }

function writeState() {
  if (readOnly) return false;
  try {
    rawSet(KEY, JSON.stringify(state));
    failing = false;
    return true;
  } catch (err) {
    if (!failing) { failing = true; for (const f of errSubs) { try { f(err); } catch (e) {} } }
    return false;
  }
}

function readSnaps() {
  try { const a = JSON.parse(rawGet(SNAP_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

export function snapshot(reason, src = state) {
  if (!src) return;
  const list = readSnaps();
  list.push({ at: Date.now(), reason: String(reason || ''), state: src });
  while (list.length > 3) list.shift();
  try { rawSet(SNAP_KEY, JSON.stringify(list)); } catch (e) {
    // Storage tight: keep only the newest snapshot.
    try { rawSet(SNAP_KEY, JSON.stringify(list.slice(-1))); } catch (e2) {}
  }
}

export function snapshots() {
  return readSnaps().map(x => ({ at: x.at, reason: x.reason, size: JSON.stringify(x.state || {}).length }));
}

export function restoreSnapshot(i) {
  const list = readSnaps();
  const x = list[i];
  if (!x || !x.state) return false;
  replace(migrate(x.state), 'restore');
  return true;
}

export function init({ storage: st, now = Date.now() } = {}) {
  storage = st || (typeof localStorage !== 'undefined' ? localStorage : memoryStorage());
  readOnly = false; failing = false;
  const out = { fresh: false, migrated: false, corrupt: false, readOnly: false, problems: [] };
  const raw = rawGet(KEY);
  let parsed = null;
  if (raw != null) {
    try { parsed = JSON.parse(raw); } catch (e) {
      out.corrupt = true;
      try { rawSet(CORRUPT_PREFIX + now, raw); } catch (e2) {}
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    state = fresh();
    out.fresh = true;
    if (out.corrupt) { readOnly = false; }
    out.state = state;
    return out;
  }
  const from = Number(parsed.v) || 1;
  if (from < 3) {
    if (rawGet(BACKUP_KEY) == null) { try { rawSet(BACKUP_KEY, raw); } catch (e) {} }
    snapshot('migration', parsed);
  } else if (!(parsed.fix && parsed.fix.pin1)) {
    snapshot('pin-fix', parsed);                  // v3.0.0 state: snapshot before stack weights are halved
  } else if (needsVolFix(parsed)) {
    snapshot('vol-fix', parsed);                  // v3.0.2: snapshot before stack volume is counted once
  }
  const next = migrate(parsed, { now });
  const problems = lossless(parsed, next);
  out.problems = problems;
  state = next;
  if (problems.length) {
    // Never lock saving (QC F1). Keep the untouched raw string aside first, then carry on writing.
    try { rawSet(KEEP_PREFIX + now, raw); } catch (e) {}
    snapshot('lossless-check', parsed);
    writeState();
  } else if (from < 3 || JSON.stringify(parsed) !== JSON.stringify(next)) {
    out.migrated = from < 3;
    writeState();
  }
  out.state = state;
  return out;
}

export const get = () => state;

export function update(fn) {
  const r = fn(state);
  state.updatedAt = Date.now();
  writeState();
  for (const f of subs) { try { f(state); } catch (e) { setTimeout(() => { throw e; }); } }
  return r;
}

export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
export function onWriteError(fn) { errSubs.add(fn); return () => errSubs.delete(fn); }

export function replace(next, reason = 'import') {
  snapshot(reason);
  readOnly = false;
  state = migrate(next);
  state.updatedAt = Date.now();
  writeState();
  for (const f of subs) { try { f(state); } catch (e) {} }
}

export function persist() {
  try { if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
}

export const canWrite = () => !readOnly && !failing;
export const isReadOnly = () => readOnly;
