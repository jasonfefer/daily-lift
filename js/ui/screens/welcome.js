// Welcome (fresh install only): sample bar, name, one line, rest day, restore, Start today.
import { html, $ } from '../dom.js';
import * as schedule from '../../domain/schedule.js';
import { barbell } from '../components/hero.js';
import { restDayPicker } from './settings.js';
import * as importSheet from './import.js';

export function render(s){
  return html`
  <div class="screen welcome">
    <div class="hero" data-keep="welcome-bar"></div>
    <div class="stackv">
      <h1 class="title-xl">Daily Lift</h1>
      <p class="h2">Six plates a week.</p>
    </div>
    <div class="set-row col"><span class="label">Rest day</span>${restDayPicker(s, 'welcome')}</div>
    <button type="button" class="btn ghost" data-act="welcome:restore">Restore from backup</button>
  </div>`;
}

export function bar(){ return html`<button type="button" class="btn ink primary" data-act="welcome:start">Start today</button>`; }

export function mount(root){
  const el = $('[data-keep="welcome-bar"]', root);
  barbell(el, {
    plates: [{ date: '2026-01-05', type: 'A', long: false, pr: false }, { date: '2026-01-06', type: 'B', long: false, pr: false }, { date: '2026-01-10', type: 'A', long: true, pr: true }],
    ghosts: [], hasBreak: false, mode: 'home', label: 'A barbell with three plates.',
  });
}

export const actions = {
  rest(d, el, e, app){ app.update(s => schedule.setRestDow(s, Number(d.k))); },
  restore(d, el, e, app){ importSheet.open(app); },
  start(d, el, e, app){
    app.feedback.unlock();
    app.update(s => schedule.begin(s, app.t()));
    app.go('home');
  },
};
