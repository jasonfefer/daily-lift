// Consistency heatmap (DESIGN_SPEC 6.8). Rows = weeks, newest at the bottom; tap a row for its count line.
import { html } from '../dom.js';

export function heatmap(weeks, sel){
  const head = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  return html`
  <div class="hm" role="group" aria-label="Consistency">
    <div class="hm-head" aria-hidden="true"><span></span>${head.map(h => html`<span class="small">${h}</span>`)}</div>
    <div class="hm-rows">${weeks.map((w, i) => html`
      <button type="button" class="hm-row${sel === i ? ' sel' : ''}" data-act="progress:week" data-i="${i}" aria-label="${w.line}">
        <span class="small hm-l">${w.label}</span>
        ${w.cells.map(c => html`<span class="hc s-${c.status}${c.long ? ' long' : ''}${c.pr ? ' pr' : ''}"><i></i></span>`)}
      </button>`)}
    </div>
  </div>`;
}
