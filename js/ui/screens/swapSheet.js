// Swap sheet: Just today / From now on, option rows. Machines expand to their description on first tap.
import { html } from '../dom.js';
import * as session from '../../domain/session.js';

let always = false, expanded = null;

export function open(app){
  always = false; expanded = null;
  app.openSheet({ id: 'swap', render: () => render(app) });
}

function render(app){
  const s = app.state();
  const vm = session.workoutView(s, app.now());
  const opts = session.swapOptions(s);
  return html`
    <h2 class="sheet-title">Swap ${vm.item.name}</h2>
    <div class="seg" role="group" aria-label="How long">
      <button type="button" aria-pressed="${!always ? 'true' : 'false'}" data-act="swap:mode" data-k="today">Just today</button>
      <button type="button" aria-pressed="${always ? 'true' : 'false'}" data-act="swap:mode" data-k="always">From now on</button>
    </div>
    <div class="opts" role="list">
      ${opts.map(o => html`
      <div class="opt-wrap${expanded === o.id ? ' open' : ''}" role="listitem">
        <button type="button" class="opt${expanded === o.id ? ' sel' : ''}" data-act="swap:pick" data-id="${o.id}" aria-expanded="${o.look ? (expanded === o.id ? 'true' : 'false') : null}">
          ${o.machine ? html`<span class="grow">${o.name}<span class="opt-sub label muted">${o.machine}</span></span>` : html`<span>${o.name}</span>`}<span class="r">${o.equipWord}</span></button>
        ${expanded === o.id && o.look ? html`<p class="opt-look fade-in">${o.look}</p>` : ''}
      </div>`)}
    </div>
    <div class="sheet-foot"><button type="button" class="btn ghost" data-act="swap:cancel">Cancel</button></div>`;
}

function doSwap(app, id){
  const s = app.state();
  const before = JSON.parse(JSON.stringify({ current: s.current, swaps: s.swaps }));
  const r = app.update(st => session.swap(st, id, always));
  app.closeSheet(true);
  app.toast('Swapped in ' + (r && r.name || ''), { undo: () => app.update(st => { st.current = before.current; st.swaps = before.swaps; }) });
}

export const actions = {
  mode(d, el, e, app){ always = d.k === 'always'; app.rerenderSheet(); },
  pick(d, el, e, app){
    const o = session.swapOptions(app.state()).find(x => x.id === d.id);
    if (o && o.look && expanded !== o.id) { expanded = o.id; app.rerenderSheet(); return; }
    doSwap(app, d.id);
  },
  confirm(d, el, e, app){ doSwap(app, d.id); },
  cancel(d, el, e, app){ app.closeSheet(); },
};
