// Home: week barbell + day row, today card, water card, Monday recap, backup line.
import { html, raw, icon, longDate, $, announce } from '../dom.js';
import * as schedule from '../../domain/schedule.js';
import * as session from '../../domain/session.js';
import * as water from '../../domain/water.js';
import * as records from '../../domain/records.js';
import * as backup from '../../core/backup.js';
import { phaseFor } from '../../domain/program.js';
import { barbell, bottle } from '../components/hero.js';
import { saveBackup } from './settings.js';

let lineTimer = null;

export function type(s, app){
  const c = schedule.todayCard(s, app.t());
  if (c.kind === 'train' || c.kind === 'resume' || c.kind === 'done') return c.type;
  return 'N';
}

function dayRow(wb){
  const cells = wb.days.map((d, i) => {
    const mark = d.status === 'away' ? '' : html`<span class="mk mk-${d.status}${d.long ? ' long' : ''}${d.pr ? ' pr' : ''}${d.today ? ' now' : ''}" aria-hidden="true"></span>`;
    return html`<button type="button" class="day${d.today ? ' is-today' : ''}" style="grid-column:${i + 1}" data-act="home:day" data-i="${i}" aria-label="${d.label}">
      <span class="small dl">${d.letter}</span>${mark}</button>`;
  });
  // one band per run of away days
  const bands = [];
  for (let i = 0; i < 7; i++) {
    if (wb.days[i].status !== 'away') continue;
    let j = i; while (j + 1 < 7 && wb.days[j + 1].status === 'away') j++;
    bands.push(html`<span class="away-band" style="grid-column:${i + 1} / ${j + 2}" aria-hidden="true"><span class="small">Away</span></span>`);
    i = j;
  }
  return html`<div class="dayrow" role="group" aria-label="This week">${cells}${bands}</div>`;
}

function todayCard(s, app, c){
  const lines = c.lines || [];
  const isTrain = c.kind === 'train' || c.kind === 'resume';
  const list = isTrain && c.items && c.items.length ? html`
    <details class="exlist">
      <summary><span>${c.count} exercises</span><span class="plusminus" aria-hidden="true"></span></summary>
      <ul>${c.items.map(it => html`<li><span>${it.name}</span><span class="rx tab">${it.rx}</span></li>`)}</ul>
    </details>` : '';
  return html`
  <article class="today-card k-${c.kind}" aria-labelledby="today-title">
    <h2 class="title-xl" id="today-title">${c.title}</h2>
    ${lines[0] ? html`<p class="body">${lines[0]}</p>` : ''}
    ${lines.slice(1).map(l => html`<p class="label">${l}</p>`)}
    ${c.chip ? html`<p class="chips"><span class="chip">${c.chip}</span></p>` : ''}
    ${c.trainAnyway ? html`<button type="button" class="btn sec" data-act="home:start">Train anyway</button>` : ''}
    ${list}
  </article>`;
}

export function waterCardHTML(s, app){
  const p = water.pace(s, app.t(), app.now());
  const over = p.count > p.goal;
  return html`
  <section class="water-card card" aria-label="Water">
    <div class="wc-top">
      <div class="wc-bottle" data-keep="home-bottle"></div>
      <div class="wc-text">
        <p class="wc-amt" id="wc-amt">${over ? html`<span class="num-m">${p.count}</span> <span class="body">bottles, ${p.ozNow.toLocaleString('en-US')} oz</span>`
          : html`<span class="num-m">${p.ozNow.toLocaleString('en-US')}</span> <span class="body">of ${p.goalOz.toLocaleString('en-US')} oz</span>`}</p>
        <div class="wc-mid">
          <p class="label wc-status${p.status === 'goal' ? ' hit' : ''}" id="wc-status">${p.text}</p>
          <button type="button" class="textbtn wc-undo" data-act="home:waterUndo" ${p.count ? '' : raw('hidden')}>Undo</button>
        </div>
        <button type="button" class="btn water" data-act="home:water">Finished a bottle</button>
      </div>
    </div>
  </section>`;
}

export function render(s, app){
  const t = app.t();
  const wb = schedule.weekBar(s, t, { current: s.current });
  const c = schedule.todayCard(s, t);
  const week = phaseFor(schedule.workoutsDone(s)).week;
  const pendingMissed = !s.current && schedule.missedSheet(s, t);
  const recap = pendingMissed ? null : records.mondayRecap(s, t);
  const due = backup.backupDue(s, t);
  return html`
  <div class="screen home">
    <header class="topbar">
      <div class="grow">
        <h1 class="h2">${longDate(t)}</h1>
        <p class="label muted">Week ${week}</p>
      </div>
      <button type="button" class="textbtn" data-act="app:go" data-view="progress">Progress</button>
      <button type="button" class="iconbtn" data-act="app:go" data-view="settings" aria-label="Settings">${icon.gear}</button>
    </header>

    <section class="week" aria-label="This week">
      <div class="hero hero-bar" data-keep="home-bar"></div>
      <p class="h2 count-line tab" id="count-line" aria-live="polite">${wb.line}</p>
      ${dayRow(wb)}
    </section>

    ${recap ? html`
    <section class="recap card" aria-labelledby="recap-h">
      <h2 class="h2" id="recap-h">${recap.lines[0]}</h2>
      ${recap.lines.slice(1).map(l => html`<p class="body">${l}</p>`)}
      ${recap.closing ? html`<p class="label recap-close">${recap.closing}</p>` : ''}
      <button type="button" class="btn sec" data-act="home:recapOk">Got it</button>
    </section>` : ''}

    ${todayCard(s, app, c)}
    ${waterCardHTML(s, app)}

    ${due ? html`<p class="backup-line row"><span class="label muted">${due.text}</span><button type="button" class="textbtn" data-act="home:backup">Back up</button></p>` : ''}
  </div>`;
}

export function bar(s, app){
  const c = schedule.todayCard(s, app.t());
  if (!c.button) return '';
  return html`<button type="button" class="btn type primary" data-act="home:start">${c.button}</button>`;
}

export function mount(root, app){
  const s = app.state(), t = app.t();
  const wb = schedule.weekBar(s, t, { current: s.current });
  const el = $('[data-keep="home-bar"]', root);
  barbell(el, { plates: wb.plates, ghosts: wb.ghosts, hasBreak: wb.hasBreak, mode: 'home',
    onPlateTap: date => showDay(app, date) });
  const p = water.pace(s, t, app.now());
  bottle($('[data-keep="home-bottle"]', root), { count: p.count, goal: p.goal, oz: p.oz, pace: p.frac });
}

function showDay(app, date){
  const s = app.state(), t = app.t();
  const wb = schedule.weekBar(s, t, { current: s.current });
  const line = document.getElementById('count-line');
  if (!line) return;
  clearTimeout(lineTimer);
  const d = date && wb.days.find(x => x.date === date);
  const text = d ? (d.detail || d.label) : wb.line;
  line.textContent = text;
  for (const b of document.querySelectorAll('.dayrow .day')) b.classList.toggle('sel', !!d && wb.days[+b.dataset.i].date === date);
  if (d) lineTimer = setTimeout(() => showDay(app, null), 4000);
}

function patchWater(app){
  const s = app.state(), t = app.t();
  const p = water.pace(s, t, app.now());
  const card = document.querySelector('.water-card');
  if (!card) return app.render();
  const amt = card.querySelector('#wc-amt');
  const over = p.count > p.goal;
  amt.innerHTML = over
    ? `<span class="num-m">${p.count}</span> <span class="body">bottles, ${p.ozNow.toLocaleString('en-US')} oz</span>`
    : `<span class="num-m">${p.ozNow.toLocaleString('en-US')}</span> <span class="body">of ${p.goalOz.toLocaleString('en-US')} oz</span>`;
  const st = card.querySelector('#wc-status');
  st.textContent = p.text; st.classList.toggle('hit', p.status === 'goal');
  card.querySelector('.wc-undo').hidden = !p.count;
  const b = card.querySelector('[data-keep="home-bottle"]');
  b && b._handle && b._handle.update({ count: p.count, goal: p.goal, oz: p.oz, pace: p.frac });
  return p;
}

export const actions = {
  start(d, el, e, app){
    app.feedback.unlock();
    app.update(s => {
      const t = app.t();
      if (records.mondayRecap(s, t)) records.dismissRecap(s, t);
      return session.start(s, t, app.now());
    });
    app.feedback.wake.acquire();
    app.go('workout');
  },
  day(d, el, e, app){
    const s = app.state();
    const wb = schedule.weekBar(s, app.t(), { current: s.current });
    const day = wb.days[+d.i];
    const line = document.getElementById('count-line');
    const on = !(line && line.textContent === (day.detail || day.label));
    showDay(app, on ? day.date : null);
    const h = document.querySelector('[data-keep="home-bar"]');
    h && h._handle && h._handle.highlight && h._handle.highlight(on ? day.date : null);
  },
  water(d, el, e, app){
    app.feedback.unlock();
    const r = app.quiet(s => water.add(s, app.t(), app.now()));
    const p = patchWater(app);
    announce(p ? p.amount + '. ' + p.text + '.' : '');
    if (r && r.newMs && r.newMs.length) app.toast(r.newMs.map(m => m.title).join(', '));
  },
  waterUndo(d, el, e, app){
    app.quiet(s => water.undo(s, app.t()));
    const p = patchWater(app);
    if (p) announce(p.amount);
    if (p && !p.count) { const b = document.querySelector('[data-act="home:water"]'); b && b.focus(); }
  },
  recapOk(d, el, e, app){ app.update(s => records.dismissRecap(s, app.t())); },
  backup(d, el, e, app){ saveBackup(app); },
};
