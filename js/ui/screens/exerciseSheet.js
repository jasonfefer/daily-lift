// Exercise sheet (trend): name, current + best, step chart, last 6 sessions, Close.
import { html } from '../dom.js';
import * as records from '../../domain/records.js';
import { trendChart } from '../components/trendChart.js';
import { weightShort } from '../components/weightPicker.js';

export function open(app, id){
  app.openSheet({ id: 'exsheet', render: () => render(app, id) });
}

function render(app, id){
  const x = records.exerciseSheet(app.state(), id);
  return html`
    <h2 class="sheet-title">${x.name}</h2>
    ${x.sub ? html`<p class="label muted">${x.sub}</p>` : ''}
    ${x.points && x.points.length ? html`<figure class="chart" role="img" aria-label="${x.name}: ${x.points.map(p => p.w).join(', ')}">${trendChart(x.points, { fmt: v => { const p = x.points.find(q => q.w === v); return weightShort(app.state(), id, v, p ? p.a : undefined); } })}</figure>` : ''}
    ${x.single ? html`<p class="label muted">${x.single}</p>` : ''}
    ${x.rows && x.rows.length ? html`<table class="hist tab"><tbody>${x.rows.map(r => html`<tr><td class="muted">${r.date}</td><td class="w">${r.w}</td><td>${r.reps}</td></tr>`)}</tbody></table>` : ''}
    <div class="sheet-foot"><button type="button" class="btn ghost" data-act="exsheet:close">Close</button></div>`;
}

export const actions = { close(d, el, e, app){ app.closeSheet(); } };
