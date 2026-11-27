// Missed days sheet: title + options, first option carries the recommendation by position and border.
import { html } from '../dom.js';
import * as schedule from '../../domain/schedule.js';

let sheet = null;

export function open(app, sh){
  sheet = sh;
  app.openSheet({ id: 'missed', dismissable: false, render: () => html`
    <h2 class="sheet-title">${sheet.title}</h2>
    <div class="opts">${sheet.options.map((o, i) => html`
      <button type="button" class="opt${i === 0 ? ' first' : ''}" data-act="missed:pick" data-k="${o.k}">${o.label}</button>`)}</div>` });
}

export const actions = {
  pick(d, el, e, app){
    const sh = sheet; sheet = null;
    app.closeSheet(true);
    app.update(s => schedule.applyMissed(s, sh, d.k, app.t()));
    app.render();
  },
};
