// Progress: totals, consistency heatmap, road back, exercises with sparklines, next milestone, water row.
import { html, icon, fmtN, fmtW, shortDate, $ } from '../dom.js';
import * as records from '../../domain/records.js';
import * as session from '../../domain/session.js';
import { heatmap } from '../components/heatmap.js';
import { sparkline } from '../components/trendChart.js';
import * as exerciseSheet from './exerciseSheet.js';
import { isStack, weightShort } from '../components/weightPicker.js';
import { pinWord } from '../../domain/equipment.js';

let selWeek = null;

export function render(s, app){
  const t = app.t();
  const tot = records.totals(s);
  const weeks = records.heatmap(s, t);
  const road = records.roadBack(s);
  const list = records.exerciseList(s);
  const nm = records.nextMilestone(s, t);
  const wd = records.waterGoalDays(s, t, 30);
  const sel = selWeek != null && weeks[selWeek] ? selWeek : null;
  return html`
  <div class="screen progress">
    <header class="topbar">
      <button type="button" class="back" data-act="app:back">${icon.back}<span>Back</span></button>
    </header>
    <h1 class="title">Progress</h1>
    <div class="totals">
      <p><span class="num-m tab">${fmtN(tot.vol)}</span><span class="label muted">lb</span></p>
      <p><span class="num-m tab">${tot.workouts}</span><span class="label muted">${tot.workouts === 1 ? 'workout' : 'workouts'}</span></p>
      <p><span class="num-m tab">${tot.prs}</span><span class="label muted">${tot.prs === 1 ? 'PR' : 'PRs'}</span></p>
    </div>

    <section class="psec" aria-labelledby="h-cons">
      <h2 class="h2" id="h-cons">Consistency</h2>
      ${heatmap(weeks, sel)}
      <p class="label hm-line tab" aria-live="polite">${sel != null ? weeks[sel].line : (weeks.length ? weeks[weeks.length - 1].line : '')}</p>
    </section>

    <section class="psec" aria-labelledby="h-road">
      <h2 class="h2" id="h-road">Road back</h2>
      <ul class="road">${road.map(r => html`
        <li class="road-row">
          <span class="label">${r.short}</span>
          ${r.none
            ? html`<span class="road-none"><span class="label muted tab">${r.text}</span><button type="button" class="textbtn" data-act="progress:bench">Start</button></span>`
            : html`<span class="meter" role="img" aria-label="${r.short}: ${r.text}"><i style="width:${Math.max(2, Math.min(100, r.pct))}%"></i></span><span class="label tab road-n">${r.text}</span>`}
        </li>`)}
      </ul>
    </section>

    <section class="psec" aria-labelledby="h-ex">
      <h2 class="h2" id="h-ex">Exercises</h2>
      <ul class="exrows">${list.map(x => html`
        <li><button type="button" class="exrow" data-act="progress:ex" data-id="${x.id}">
          <span class="exn">${x.name}</span>
          ${isStack(x.id) ? exPin(s, x) : html`<span class="exw num-m tab">${x.curText || fmtW(x.cur)}</span>`}
          ${sparkline(x.spark)}
          <span class="exd label tab${x.delta > 0 ? ' up' : ''}">${x.deltaText || ''}</span>
        </button></li>`)}
      </ul>
    </section>

    <section class="psec rowsec">
      ${nm ? html`<button type="button" class="prow" data-act="progress:ms"><span class="label muted">Next milestone</span><span class="label grow">${nm.title}</span><span class="label tab">${nm.cur.toLocaleString('en-US')} of ${nm.goal.toLocaleString('en-US')}</span>${icon.chev}</button>`
        : html`<button type="button" class="prow" data-act="progress:ms"><span class="label grow">Milestones</span>${icon.chev}</button>`}
      <p class="prow static"><span class="label grow">Water goal hit</span><span class="label tab">${wd.hit} of ${wd.of} days</span></p>
    </section>
  </div>`;
}

function exPin(s, x){
  const short = x.curShort || weightShort(s, x.id, x.cur);
  const [pin, add] = short.split(' + ');
  const word = pinWord(x.id);
  return html`<span class="exw exw-pin tab" aria-label="${word} ${short}"><span class="label muted">${word}</span><span class="num-m">${pin}</span>${add ? html`<span class="label">+${add}</span>` : ''}</span>`;
}

export function mount(root){
  const rows = $('.hm-rows', root);
  if (rows) rows.scrollTop = rows.scrollHeight;
}
export function leave(){ selWeek = null; }

function openMilestones(app){
  app.openSheet({ id: 'ms', render: () => {
    const ms = records.milestones(app.state(), app.t());
    return html`
      <h2 class="sheet-title">Milestones</h2>
      <ul class="mslist">${ms.map(m => html`<li class="${m.done ? 'done' : ''}">
        <span class="msb" aria-hidden="true"></span><span class="body grow">${m.title}</span>
        <span class="label ${m.done ? '' : 'muted'} tab">${m.done ? (m.date ? shortDate(m.date) : '') : m.left}</span></li>`)}</ul>
      <div class="sheet-foot"><button type="button" class="btn ghost" data-act="progress:close">Close</button></div>`;
  } });
}

export const actions = {
  week(d, el, e, app){ selWeek = selWeek === Number(d.i) ? null : Number(d.i); app.render(); },
  ex(d, el, e, app){ exerciseSheet.open(app, d.id); },
  ms(d, el, e, app){ openMilestones(app); },
  close(d, el, e, app){ app.closeSheet(); },
  bench(d, el, e, app){
    app.update(s => { s.swaps = Object.assign({}, s.swaps, { dbPress: 'bbBench' }); });
    app.toast('Barbell bench is in your next push day');
  },
};
