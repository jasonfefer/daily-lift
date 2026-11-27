// Settings: rest day, water, sound, breaks, old numbers, backup, start over.
import { html, raw, icon, shortDate, fmtW } from '../dom.js';
import * as schedule from '../../domain/schedule.js';
import * as water from '../../domain/water.js';
import * as backup from '../../core/backup.js';
import * as store from '../../core/store.js';
import { PEAKS } from '../../domain/program.js';
import * as breaks from './breaks.js';
import * as importSheet from './import.js';

let eraseArmed = false, eraseTimer = null;
const DOWS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri']];
const PEAK_LABEL = { shPress: 'Shoulder press (dumbbells)', dbCurl: 'Curl (dumbbells)', bbBench: 'Bench (max)' };

export function init(app){
  app.register('breaks', breaks.actions);
  app.register('import', importSheet.actions);
}

export function restDayPicker(s, ns){
  return html`<div class="seg daypick" role="group" aria-label="Rest day">${DOWS.map(([d, l]) => html`
    <button type="button" aria-pressed="${s.restDow === d ? 'true' : 'false'}" data-act="${ns}:rest" data-k="${d}">${l}</button>`)}</div>`;
}

export function render(s, app){
  const sound = !(s.prefs && s.prefs.sound === false);
  const brs = (s.breaks || []).map((b, i) => ({ ...b, i })).filter(b => b.to >= app.t());
  return html`
  <div class="screen settings">
    <header class="topbar"><button type="button" class="back" data-act="app:back">${icon.back}<span>Back</span></button></header>
    <h1 class="title">Settings</h1>

    <section class="set-group">
      <div class="set-row col"><span class="label">Rest day</span>${restDayPicker(s, 'settings')}</div>
      <div class="set-row"><span class="label grow">Water goal</span>
        <div class="stepper sm"><button type="button" class="stepbtn" data-act="settings:goal" data-d="-1" aria-label="Fewer bottles" ${s.waterGoal <= 1 ? raw('disabled') : ''}>${icon.minus}</button>
        <output class="label tab">${s.waterGoal} ${s.waterGoal === 1 ? 'bottle' : 'bottles'}</output>
        <button type="button" class="stepbtn" data-act="settings:goal" data-d="1" aria-label="More bottles" ${s.waterGoal >= 12 ? raw('disabled') : ''}>${icon.plus}</button></div></div>
      <div class="set-row"><span class="label grow">Bottle size</span>
        <div class="stepper sm"><button type="button" class="stepbtn" data-act="settings:oz" data-d="-4" aria-label="Smaller bottle" ${s.bottleOz <= 8 ? raw('disabled') : ''}>${icon.minus}</button>
        <output class="label tab">${s.bottleOz} oz</output>
        <button type="button" class="stepbtn" data-act="settings:oz" data-d="4" aria-label="Bigger bottle" ${s.bottleOz >= 64 ? raw('disabled') : ''}>${icon.plus}</button></div></div>
      <label class="set-row"><span class="label grow">Rest timer sound</span>
        <input type="checkbox" role="switch" class="switch" data-change="settings:sound" ${sound ? raw('checked') : ''}></label>
    </section>

    <section class="set-group">
      <h2 class="h2">Breaks</h2>
      ${brs.map(b => html`<div class="set-row"><span class="label grow tab">${schedule.breakText ? schedule.breakText(b) : shortDate(b.from) + ' to ' + shortDate(b.to)}</span>
        <button type="button" class="textbtn" data-act="settings:removeBreak" data-i="${b.i}">Remove</button></div>`)}
      <button type="button" class="btn sec" data-act="settings:addBreak">Add a break</button>
    </section>

    <section class="set-group">
      <h2 class="h2">Old numbers</h2>
      ${['shPress', 'dbCurl', 'bbBench'].map(k => html`<label class="set-row"><span class="label grow">${PEAK_LABEL[k]}</span>
        <input class="numin tab" type="text" inputmode="decimal" pattern="[0-9.]*" autocomplete="off" value="${fmtW((s.peaks || {})[k] || '')}" data-change="settings:peak" data-k="${k}" aria-label="${PEAK_LABEL[k]}"></label>`)}
    </section>

    <section class="set-group">
      <h2 class="h2">Backup</h2>
      <button type="button" class="btn ink" data-act="settings:backup">Save a backup file</button>
      <button type="button" class="btn sec" data-act="settings:restore">Restore from backup</button>
      ${s.lastBackup ? html`<p class="label muted">Last backup ${shortDate(String(s.lastBackup).slice(0, 10))}</p>` : ''}
      <button type="button" class="btn ghost danger erase" data-act="settings:erase">${eraseArmed ? 'Tap again to erase everything' : 'Start over'}</button>
    </section>
  </div>`;
}

export function leave(){ eraseArmed = false; clearTimeout(eraseTimer); }

export async function saveBackup(app){
  const s = app.state(), t = app.t();
  const text = backup.exportText(s, app.now());
  const name = backup.fileName(t);
  let ok = false;
  try {
    const file = new File([text], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      ok = true;
    }
  } catch (err) { if (err && err.name === 'AbortError') return; }
  if (!ok) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  app.update(st => backup.markBackup(st, t));
  app.toast('Backup saved');
}

export const actions = {
  rest(d, el, e, app){ app.update(s => schedule.setRestDow(s, Number(d.k))); },
  goal(d, el, e, app){ app.update(s => water.setGoal(s, s.waterGoal + Number(d.d))); },
  oz(d, el, e, app){ app.update(s => water.setBottle(s, s.bottleOz + Number(d.d))); },
  sound(d, el, e, app){
    const on = el.checked;
    app.update(s => { s.prefs = Object.assign({}, s.prefs, { sound: on }); });
    app.feedback.setSound(on);
    if (on) { app.feedback.unlock(); app.feedback.tick(); }
  },
  peak(d, el, e, app){
    const v = parseFloat(String(el.value).replace(/[^0-9.]/g, ''));
    if (!(v > 0)) { el.value = fmtW((app.state().peaks || {})[d.k] || ''); return; }
    app.update(s => { s.peaks = Object.assign({}, s.peaks, { [d.k]: Math.round(v * 10) / 10 }); });
  },
  addBreak(d, el, e, app){ breaks.open(app); },
  removeBreak(d, el, e, app){ app.update(s => schedule.removeBreak(s, Number(d.i))); },
  backup(d, el, e, app){ saveBackup(app); },
  restore(d, el, e, app){ importSheet.open(app); },
  erase(d, el, e, app){
    if (!eraseArmed) {
      eraseArmed = true; app.render();
      clearTimeout(eraseTimer); eraseTimer = setTimeout(() => { eraseArmed = false; app.view === 'settings' && app.render(); }, 4000);
      return;
    }
    eraseArmed = false; clearTimeout(eraseTimer);
    store.snapshot('reset');
    app.update(s => schedule.resetAll(s, app.t()));
    app.go(app.state().startDate ? 'home' : 'welcome');
  },
};
