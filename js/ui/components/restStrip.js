// Rest strip above the bottom button (DESIGN_SPEC 5.5). Countdown, draining track, +30 and Skip.
import { html } from '../dom.js';

export const remain = tv => Math.max(0, Math.min(1, tv.total ? tv.left / tv.total : 0)).toFixed(4);

export function restStrip(tv){
  if (!tv || tv.kind === 'tread' || tv.state === 'idle') return '';
  const cls = tv.state === 'over' ? ' go' : tv.state === 'late' ? ' late' : tv.left <= 10 ? ' last10' : '';
  if (tv.state === 'over' || tv.state === 'late') {
    return html`<div class="rest${cls}" id="rest"><span class="rest-end label">${tv.endText || ''}</span></div>`;
  }
  return html`
  <div class="rest${cls}" id="rest">
    <span class="rest-t num-m tab" aria-hidden="true">${tv.text}</span>
    <span class="rest-track" aria-hidden="true"><i style="transform:scaleX(${remain(tv)})"></i></span>
    <button type="button" class="restbtn label" data-act="workout:addTime">+30</button>
    <button type="button" class="restbtn label" data-act="workout:skip">Skip</button>
  </div>`;
}
