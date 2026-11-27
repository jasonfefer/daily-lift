// Add a break sheet: two native date inputs and Save.
import { html, raw } from '../dom.js';
import * as schedule from '../../domain/schedule.js';

let draft = null, err = '';

export function open(app){
  const t = app.t();
  draft = { from: t, to: t }; err = '';
  app.openSheet({ id: 'break', render: () => render(app) });
}

function render(app){
  return html`
    <h2 class="sheet-title">Add a break</h2>
    <label class="field"><span class="label">First day away</span>
      <input type="date" class="datein" value="${draft.from}" min="${app.t()}" data-change="breaks:from"></label>
    <label class="field"><span class="label">Last day away</span>
      <input type="date" class="datein" value="${draft.to}" min="${draft.from}" data-change="breaks:to"></label>
    ${err ? html`<p class="label err" role="alert">${err}</p>` : ''}
    <div class="sheet-foot">
      <button type="button" class="btn ink" data-act="breaks:save">Save</button>
      <button type="button" class="btn ghost" data-act="breaks:cancel">Cancel</button>
    </div>`;
}

export const actions = {
  from(d, el, e, app){ draft.from = el.value; if (draft.to < draft.from) draft.to = draft.from; err = ''; app.rerenderSheet(); },
  to(d, el, e, app){ draft.to = el.value; err = ''; },
  save(d, el, e, app){
    const f = document.querySelector('[data-change="breaks:from"]'), g = document.querySelector('[data-change="breaks:to"]');
    if (f) draft.from = f.value; if (g) draft.to = g.value;
    const r = app.update(s => schedule.addBreak(s, draft.from, draft.to));
    if (r && r.ok === false) { err = r.error || ''; app.rerenderSheet(); return; }
    app.closeSheet();
  },
  cancel(d, el, e, app){ app.closeSheet(); },
};
