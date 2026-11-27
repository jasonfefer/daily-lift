// Boot, routing, action dispatch, day change, SW hook. Only this module decides which screen shows.
import * as store from './core/store.js';
import { today } from './core/dates.js';
import * as session from './domain/session.js';
import * as schedule from './domain/schedule.js';
import * as feedback from './ui/feedback.js';
import { registerSW, checkUpdate, versionGuard } from './version.js';
import { str, $$, announce, theme } from './ui/dom.js';
import { openSheet, closeSheet, isOpen, currentSheet, rerenderSheet } from './ui/components/sheet.js';
import { toast } from './ui/components/toast.js';

import * as welcome from './ui/screens/welcome.js';
import * as home from './ui/screens/home.js';
import * as workout from './ui/screens/workout.js';
import * as done from './ui/screens/done.js';
import * as progress from './ui/screens/progress.js';
import * as settings from './ui/screens/settings.js';
import * as missedSheet from './ui/screens/missedSheet.js';

const SCREENS = { welcome, home, workout, done, progress, settings };
const root = document.getElementById('app');
const bar = document.getElementById('bar');

let view = 'home', params = {}, quietDepth = 0, renderQueued = false;
const registry = {};

/* ---------- app context passed to every screen ---------- */
const app = {
  get view(){ return view; },
  get params(){ return params; },
  t: () => today(),
  now: () => Date.now(),
  state: () => store.get(),
  update: fn => store.update(fn),
  /** update without a full re-render (caller patches the DOM itself) */
  quiet(fn){ quietDepth++; try { return store.update(fn); } finally { quietDepth--; } },
  go,
  render,
  toast,
  openSheet, closeSheet, rerenderSheet, currentSheet,
  announce,
  feedback,
  checkUpdate,
  register(ns, actions){ registry[ns] = actions; },
};
window.__app = app; // handy for QC scripts

for (const [ns, mod] of Object.entries({ welcome, home, workout, done, progress, settings, missed: missedSheet })) {
  if (mod.actions) app.register(ns, mod.actions);
  if (mod.init) mod.init(app);
}
app.register('app', {
  go: d => go(d.view, d.params ? JSON.parse(d.params) : {}),
  back: () => go('home'),
});

/* ---------- routing ---------- */
function go(next, p = {}){
  const prev = SCREENS[view];
  if (isOpen()) closeSheet(true);
  if (prev && prev.leave && next !== view) prev.leave(app);
  view = next; params = p || {};
  render({ scrollTop: true });
}

function screenFor(s){
  if (!s.startDate && view !== 'welcome') view = 'welcome';
  return SCREENS[view] || home;
}

function render(opts = {}){
  renderQueued = false;
  const s = store.get();
  const scr = screenFor(s);
  // remember focus
  const a = document.activeElement;
  const fkey = a && (root.contains(a) || bar.contains(a)) ? focusKey(a) : null;

  // keep 3D / hero nodes alive across renders
  const kept = new Map();
  for (const el of $$('[data-keep]', root)) { kept.set(el.dataset.keep, el); el.remove(); }

  root.innerHTML = str(scr.render(s, app));
  const barHtml = scr.bar ? str(scr.bar(s, app)) : '';
  bar.innerHTML = barHtml ? `<div class="inner">${barHtml}</div>` : '';

  for (const ph of $$('[data-keep]', root)) {
    const old = kept.get(ph.dataset.keep);
    if (old) { ph.replaceWith(old); kept.delete(ph.dataset.keep); }
  }
  for (const el of kept.values()) if (el._handle) { try { el._handle.dispose(); } catch {} el._handle = null; }

  const type = scr.type ? scr.type(s, app) : 'N';
  document.body.classList.remove('t-A', 't-B', 't-N');
  document.body.classList.add('t-' + (type || 'N'));
  document.body.classList.toggle('has-bar', !!barHtml);
  document.body.dataset.view = view;
  syncBarHeight();

  if (scr.mount) scr.mount(root, app);
  if (opts.scrollTop) window.scrollTo(0, 0);
  if (fkey && !opts.scrollTop) { const el = findFocus(fkey); if (el) el.focus({ preventScroll: true }); }
  else if (opts.scrollTop && !isOpen()) {
    const h = root.querySelector('h1') || root;
    if (h !== root) h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }
}

function syncBarHeight(){
  const h = bar.innerHTML ? bar.getBoundingClientRect().height : 0;
  document.documentElement.style.setProperty('--bar-h', Math.round(h) + 'px');
}
new ResizeObserver(syncBarHeight).observe(bar);

function focusKey(el){
  const k = el.closest('[data-act]');
  if (!k) return null;
  return ['act', 'i', 'u', 'id', 'view', 'k'].map(n => k.dataset[n] || '').join('|');
}
function findFocus(key){
  for (const el of $$('[data-act]', document)) if (focusKey(el) === key) return el;
  return null;
}

/* ---------- store -> screen ---------- */
store.subscribe(() => {
  if (quietDepth) return;
  if (renderQueued) return;
  renderQueued = true;
  queueMicrotask(() => { if (renderQueued) render(); if (isOpen()) rerenderSheet(); });
});

/* ---------- actions ---------- */
function dispatch(e, el){
  const [ns, name] = (el.dataset.act || '').split(':');
  const fn = registry[ns] && registry[ns][name];
  if (!fn) { console.warn('No action', el.dataset.act); return; }
  if (el.tagName === 'A' || el.type === 'submit') e.preventDefault();
  fn(el.dataset, el, e, app);
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
  if (el.matches('input,select,textarea') && !el.matches('[type=checkbox],[type=radio]')) return;
  dispatch(e, el);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches && e.target.matches('input[type=text][data-change]')) { e.preventDefault(); e.target.blur(); return; }
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const el = e.target.closest && e.target.closest('[role=button][data-act]');
  if (!el || el.tagName === 'BUTTON') return;
  e.preventDefault(); dispatch(e, el);
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  const [ns, name] = el.dataset.change.split(':');
  const fn = registry[ns] && registry[ns][name];
  if (fn) fn(el.dataset, el, e, app);
});

/* ---------- day change + missed days ---------- */
function dayCheck(){
  let r = null;
  try { r = store.update(s => s.startDate ? session.dayChange(s, today(), Date.now()) : null); }
  catch (err) { console.error(err); }
  if (r && r.autoFinished) { go('done', { score: r.autoFinished, celebrate: false }); return; }
  const s = store.get();
  if (s.current && view === 'home' && !params.fromWorkout) { /* stay on home: it shows Resume */ }
  maybeMissed();
}

function maybeMissed(){
  const s = store.get();
  if (!s.startDate || s.current || view !== 'home') return;
  if (isOpen()) return;
  const t = today();
  const sheet = schedule.missedSheet(s, t);
  if (sheet) missedSheet.open(app, sheet);
  else { const before = s.lastAck; if (before !== t) app.quiet(st => schedule.ackDay(st, t)); }
}
app.maybeMissed = maybeMissed;

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const v0 = view;
    dayCheck();
    if (view === v0) render();
    if (store.get().current) feedback.wake.acquire();
    for (const el of $$('[data-keep]', root)) el._handle && el._handle.resume && el._handle.resume();
  } else {
    for (const el of $$('[data-keep]', root)) el._handle && el._handle.pause && el._handle.pause();
  }
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  for (const el of $$('[data-keep]', root)) el._handle && el._handle.setTheme && el._handle.setTheme(theme());
  render();
});

/* ---------- boot ---------- */
function boot(){
  if (versionGuard()) return;
  const b = store.init();
  store.onWriteError(() => showBanner());
  if (b.readOnly || b.corrupt) showBanner(b);
  const s = store.get();
  feedback.setSound(!(s.prefs && s.prefs.sound === false));
  if (!s.startDate) { view = 'welcome'; render({ scrollTop: true }); }
  else {
    let r = null;
    try { r = store.update(st => session.dayChange(st, today(), Date.now())); } catch (err) { console.error(err); }
    if (r && r.autoFinished) { view = 'done'; params = { score: r.autoFinished, celebrate: false }; }
    else if (store.get().current) { view = 'workout'; feedback.wake.acquire(); }
    else view = 'home';
    render({ scrollTop: true });
    maybeMissed();
  }
  store.persist();
  requestAnimationFrame(() => setTimeout(() => {
    registerSW({ isBusy: () => !!store.get().current || view === 'done' });
  }, 400));
}

function showBanner(info){
  if (document.getElementById('banner')) return;
  const el = document.createElement('div');
  el.id = 'banner'; el.className = 'banner'; el.setAttribute('role', 'alert');
  el.innerHTML = `<span style="flex:1">${info && info.corrupt ? 'Saved data could not be read.' : 'Changes are not saving on this iPhone.'}</span><button type="button" class="btn ink auto" style="min-height:44px" data-act="settings:backup">Save a backup file</button>`;
  root.parentNode.insertBefore(el, root);
  el.style.cssText = 'max-width:520px;margin:calc(8px + env(safe-area-inset-top)) auto 0;';
}

boot();
