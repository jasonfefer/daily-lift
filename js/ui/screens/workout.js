// Workout: one exercise per screen, driven by the bottom button (Log set N / Next / Finish).
import { html, raw, icon, fmtClock, $, announce } from '../dom.js';
import * as session from '../../domain/session.js';
import { unlockAudio3d } from '../components/hero.js';
import * as water from '../../domain/water.js';
import * as weightPicker from '../components/weightPicker.js';
import { setRows } from '../components/setRows.js';
import { restStrip, remain } from '../components/restStrip.js';
import * as moreSheet from './moreSheet.js';
import * as swapSheet from './swapSheet.js';
import * as addSheet from './addSheet.js';
import * as exerciseSheet from './exerciseSheet.js';

let scrollCurrent = false, loop = null, playedEnd = null, tickedFor = null, lastState = null, lastIdx = null, lateUntil = 0;

// "Rest ended 0:40 ago" shows for 6 s after coming back to the app, never while he is watching.
function effTimer(tv, now){
  if (!tv) return tv;
  if (tv.state === 'running' || tv.state === 'over') { lateUntil = 0; return tv; }
  if (tv.state === 'late') {
    if (lateUntil === 0) lateUntil = (lastState === 'over' || lastState === 'idle-seen') ? -1 : now + 6000;
    if (lateUntil === -1 || now > lateUntil) return { ...tv, state: 'idle', endText: null };
  }
  return tv;
}

export function init(app){
  app.register('pick', weightPicker.actions);
  app.register('more', moreSheet.actions);
  app.register('swap', swapSheet.actions);
  app.register('add', addSheet.actions);
  app.register('exsheet', exerciseSheet.actions);
}

export function type(s){ return s.current && s.current.session ? s.current.session.type : 'N'; }

function vmOf(s, app){ return s.current ? session.workoutView(s, app.now()) : null; }

export function render(s, app){
  const vm = vmOf(s, app);
  if (!vm) return html`<div class="screen"></div>`;
  const it = vm.item;
  const head = html`
    <header class="topbar wtop">
      <button type="button" class="back" data-act="workout:back">${icon.back}<span>${vm.back}</span></button>
      <p class="grow label tab wtop-where">${vm.header}</p>
      <button type="button" class="waterbtn" data-act="workout:water" aria-label="Log a water bottle">${icon.bottle}<span>+1</span></button>
    </header>
    <div class="segs" aria-hidden="true">${vm.progress.map((p, i) => html`<i class="${p.done ? 'd' : ''}${i === vm.idx ? ' c' : ''}"></i>`)}</div>`;

  if (it.kind === 'cardio') {
    const tv = vm.timer;
    const running = tv && tv.kind === 'tread' && tv.state === 'running';
    return html`
    <div class="screen tight workout w-tread">
      ${head}
      <div class="exhead">
        <p class="label muted">${it.group || 'Warm-up'}</p>
        <h1 class="title">${it.name}</h1>
      </div>
      <p class="num-l tread-t tab" id="tread-t">${running ? tv.text : fmtClock((it.mins || 10) * 60)}</p>
      ${running ? html`<span class="rest-track tread-track" aria-hidden="true"><i id="tread-fill" style="transform:scaleX(${remain(tv)})"></i></span>` : ''}
      <p class="chips"><span class="chip">3.0 to 3.5 mph</span><span class="chip">8 to 10% incline</span></p>
    </div>`;
  }

  const showEnd = vm.end && vm.end.action !== 'hold';
  return html`
  <div class="screen tight workout">
    ${head}
    <div class="exhead">
      <div class="row meta">
        <p class="label muted grow">${it.group}</p>
        ${it.kind !== 'abs' ? html`<button type="button" class="textbtn" data-act="workout:swap">Swap</button>` : ''}
        <button type="button" class="iconbtn bordered" data-act="workout:more" aria-label="More options">${icon.more}</button>
      </div>
      <h1 class="title">${it.name}</h1>
      <p class="label">${vm.target}</p>
    </div>
    ${vm.weight ? weightPicker.mini(s, vm.weight) : ''}
    ${vm.last && it.kind !== 'abs' ? (vm.last.sets && vm.last.sets.length ? html`
      <button type="button" class="lastrow" data-act="workout:trend" data-id="${it.id}">
        <span class="label">${vm.last.text}</span>${icon.chev}</button>` : html`<p class="lastrow"><span class="label">${vm.last.text}</span></p>`) : ''}
    <div class="sets">${setRows(vm, s)}</div>
    ${showEnd ? endCard(vm.end) : ''}
    ${vm.canAddSet ? html`<button type="button" class="addset" data-act="workout:addSet" data-u="${it.u}">Add a set</button>` : ''}
  </div>`;
}

function endCard(end){
  const up = end.action === 'up';
  return html`
  <section class="endcard ${up ? 'up' : 'down'}${end.kept ? ' kept' : ''} fade-in" aria-live="polite">
    <h2 class="h2">${end.headline}</h2>
    <p class="body">${end.reason}</p>
    <button type="button" class="keepbtn" data-act="workout:keep" aria-pressed="${end.kept ? 'true' : 'false'}">${end.kept ? icon.check : ''}${end.keepLabel}</button>
  </section>`;
}

export function bar(s, app){
  const vm = vmOf(s, app);
  if (!vm) return '';
  const b = vm.button;
  return html`${restStrip(effTimer(vm.timer, app.now()))}<button type="button" class="btn type primary" id="mainbtn" data-act="workout:main" data-k="${b.act}">${b.label}</button>`;
}

export function mount(root, app){
  const s = app.state();
  if (!s.current) { app.go('home'); return; }
  const idx = s.current.idx;
  if (idx !== lastIdx) {
    const first = lastIdx === null;
    lastIdx = idx; window.scrollTo(0, 0);
    if (!first) { const h = root.querySelector('h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
  }
  if (scrollCurrent) {
    scrollCurrent = false;
    const row = root.querySelector('.setrow.current') || root.querySelector('.endcard');
    if (row) row.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  startLoop(app);
}

export function leave(){ stopLoop(); lastIdx = null; }

/* ---------- timer loop (only while a timer is active) ---------- */
function startLoop(app){
  stopLoop();
  const s = app.state();
  const tv = s.current && effTimer(session.timerView(s, app.now()), app.now());
  lastState = tv ? tv.state : 'idle';
  if (!tv || tv.state === 'idle') return;
  if (tv.state === 'late' || (s.current.timer && session.timerView(s, app.now()).state === 'late')) playedEnd = tv.endsAt || playedEnd;
  loop = setInterval(() => step(app), 250);
}
function stopLoop(){ if (loop) clearInterval(loop); loop = null; }

function step(app){
  const s = app.state();
  if (!s.current || document.body.dataset.view !== 'workout') return stopLoop();
  const tv = effTimer(session.timerView(s, app.now()), app.now());
  if (tv.state !== lastState) {
    const was = lastState; lastState = tv.state;
    if (tv.state === 'over' && playedEnd !== tv.endsAt) {
      playedEnd = tv.endsAt;
      app.feedback.restEnd();
      announce(tv.kind === 'tread' ? 'Warm-up done.' : 'Rest over. ' + (tv.endText || '').replace(/^Go\. /, ''));
    }
    const typing = document.activeElement && document.activeElement.matches && document.activeElement.matches('.pin-in');
    if (typing) {
      // don't wipe what he is typing; refresh the bar once the field is done
      document.activeElement.addEventListener('blur', () => setTimeout(() => { if (document.body.dataset.view === 'workout') app.render(); }, 350), { once: true });
    } else app.render();
    if (tv.state === 'over') { const b = document.getElementById('mainbtn'); b && b.classList.add('flash'); }
    if (tv.state === 'idle') stopLoop();
    return;
  }
  if (tv.state !== 'running') return;
  if (tv.left <= 10 && tickedFor !== tv.endsAt && tv.kind !== 'tread') { tickedFor = tv.endsAt; app.feedback.tick(); }
  if (tv.kind === 'tread') {
    const t = document.getElementById('tread-t'); if (t) t.textContent = tv.text;
    const f = document.getElementById('tread-fill'); if (f) f.style.transform = `scaleX(${remain(tv)})`;
    return;
  }
  const r = document.getElementById('rest');
  if (!r) { if (!(document.activeElement && document.activeElement.matches && document.activeElement.matches('.pin-in'))) app.render(); return; }
  const tt = r.querySelector('.rest-t'); if (tt) tt.textContent = tv.text;
  const fi = r.querySelector('.rest-track i'); if (fi) fi.style.transform = `scaleX(${remain(tv)})`;
  r.classList.toggle('last10', tv.left <= 10);
}

/* ---------- actions ---------- */
function finish(app){
  unlockAudio3d();
  const score = app.update(s => session.finish(s, app.now()));
  app.feedback.wake.release();
  stopLoop();
  app.go('done', { score, celebrate: true });
}

export const actions = {
  main(d, el, e, app){
    app.feedback.unlock();
    const s = app.state();
    const vm = vmOf(s, app);
    if (!vm) return;
    const k = vm.button.act;
    if (k === 'log') {
      scrollCurrent = true;
      const r = app.update(st => session.logSet(st, app.now()));
      if (r && r.needWeight) { scrollCurrent = false; weightPicker.open(app, vm.weight.id); return; }
      if (r && r.allDone) {
        const v2 = vmOf(app.state(), app);
        if (v2 && v2.end && v2.end.action !== 'hold') setTimeout(() => announce(v2.end.headline + '. ' + v2.end.reason), 60);
      } else if (r && r.rest) announce('Rest ' + r.rest + ' seconds');
      startLoop(app);
    } else if (k === 'needWeight') {
      weightPicker.open(app, vm.weight.id);
    } else if (k === 'tread') {
      const it = vm.item;
      app.update(st => session.startTimer(st, app.now(), (it.mins || 10) * 60, 'tread'));
      startLoop(app);
    } else if (k === 'next') {
      const r = app.update(st => session.next(st));
      if (r && r.finish) return finish(app);
      startLoop(app);
    } else if (k === 'finish') {
      finish(app);
    }
  },
  back(d, el, e, app){
    const r = app.update(s => session.back(s));
    if (r && r.exit) {
      const s = app.state();
      const any = s.current && Object.values(s.current.sets || {}).some(rows => rows.some(x => x.done));
      if (!any) app.update(st => session.abandon(st));
      app.feedback.wake.release();
      stopLoop();
      app.go('home');
      app.checkUpdate();
    }
  },
  water(d, el, e, app){
    app.feedback.unlock();
    const t = app.t();
    const r = app.quiet(s => water.add(s, t, app.now()));
    const p = water.pace(app.state(), t, app.now());
    app.toast(p.amount, { undo: () => { app.quiet(s => water.undo(s, t)); app.toast(water.pace(app.state(), t, app.now()).amount); } });
    if (r && r.newMs && r.newMs.length) setTimeout(() => app.toast(r.newMs.map(m => m.title).join(', ')), 6200);
  },
  reps(d, el, e, app){ app.update(s => session.bumpReps(s, d.u, Number(d.i), Number(d.d))); },
  undoRow(d, el, e, app){ app.update(s => session.undoRow(s, d.u, Number(d.i))); },
  logRow(d, el, e, app){ app.feedback.unlock(); app.update(s => session.logRow(s, d.u, Number(d.i), app.now())); startLoop(app); },
  warm(d, el, e, app){ app.update(s => session.toggleWarm(s, d.u)); },
  drop(d, el, e, app){ app.update(s => session.acceptDrop(s)); },
  keep(d, el, e, app){ const it = vmOf(app.state(), app).item; app.update(s => session.toggleKeep(s, it.id)); },
  addSet(d, el, e, app){ app.update(s => session.addSet(s, d.u)); },
  addTime(d, el, e, app){ app.update(s => session.addTime(s, app.now(), 30)); startLoop(app); },
  skip(d, el, e, app){ app.update(s => session.skipTimer(s)); stopLoop(); },
  swap(d, el, e, app){ swapSheet.open(app); },
  more(d, el, e, app){ moreSheet.open(app); },
  trend(d, el, e, app){ exerciseSheet.open(app, d.id); },
};
