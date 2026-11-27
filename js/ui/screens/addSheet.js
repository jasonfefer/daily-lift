// Add exercise sheet: grouped by slot, minutes per row, over-60 marked, one-per-workout cap in ramp-up weeks.
import { html } from '../dom.js';
import * as session from '../../domain/session.js';

export function open(app){ app.openSheet({ id: 'add', render: () => render(app) }); }

function render(app){
  const a = session.addOptions(app.state());
  return html`
    <h2 class="sheet-title">Add an exercise</h2>
    ${a.cap ? html`<p class="body">${a.capText || 'One extra is the cap this week.'}</p>` : a.groups.map(g => html`
      <section class="add-group" aria-label="${g.label}">
        <h3 class="h2">${g.label}</h3>
        <div class="opts">${g.opts.map(o => html`
          <button type="button" class="opt" data-act="add:pick" data-id="${o.id}">
            <span class="grow">${o.name}<span class="opt-sub label muted">${o.equipWord}</span></span>
            <span class="r">${o.over ? 'Over 60 min' : o.mins + ' min'}</span></button>`)}</div>
      </section>`)}
    <div class="sheet-foot"><button type="button" class="btn ghost" data-act="add:cancel">${a.cap ? 'Done' : 'Cancel'}</button></div>`;
}

export const actions = {
  pick(d, el, e, app){
    const r = app.update(s => session.addExercise(s, d.id));
    app.closeSheet(true);
    if (r && (r.text || r.name)) app.toast(r.text || r.name + ' is next');
  },
  cancel(d, el, e, app){ app.closeSheet(); },
};
