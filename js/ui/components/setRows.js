// Set rows: 64px rows, label / reps stepper / result slot. Current row bordered in the day color.
import { html, raw, icon, fmtW } from '../dom.js';
import { weightText } from './weightPicker.js';

export function setRows(vm, s){
  const u = vm.item.u;
  const abs = vm.item.kind === 'abs';
  const out = [];
  if (vm.warm) out.push(html`
    <div class="setrow warm${vm.warm.done ? ' done' : ''}">
      <span class="sl label">Warm-up</span>
      <span class="sw tab">${s ? weightText(s, vm.item.id, vm.warm.w) : fmtW(vm.warm.w)} x ${vm.warm.r}</span>
      <button type="button" class="slot ${vm.warm.done ? 'logged' : 'ghostbtn'}" data-act="workout:warm" data-u="${u}" aria-label="Warm-up done" aria-pressed="${vm.warm.done ? 'true' : 'false'}">
        ${vm.warm.done ? html`${icon.check}<span>Done</span>` : 'Done'}</button>
    </div>`);

  for (const r of vm.rows) {
    if (vm.dropOffer && r.current) out.push(html`
      <div class="dropoffer fade-in" role="status">
        <span class="label">${vm.dropOffer.text}</span>
        <button type="button" class="btn ink auto" data-act="workout:drop">Drop</button>
      </div>`);
    const n = r.i + 1;
    const reps = abs
      ? html`<span class="presc label">${vm.item.presc}</span>`
      : html`<span class="reps">
          <button type="button" class="stepbtn" data-act="workout:reps" data-u="${u}" data-i="${r.i}" data-d="-1" aria-label="Fewer reps, set ${n}">${icon.minus}</button>
          <span class="rv num-m tab" aria-live="polite" aria-label="${r.r} reps">${r.r}</span>
          <button type="button" class="stepbtn" data-act="workout:reps" data-u="${u}" data-i="${r.i}" data-d="1" aria-label="More reps, set ${n}">${icon.plus}</button>
        </span>`;
    let slot;
    if (r.done) slot = html`<button type="button" class="slot logged" data-act="workout:undoRow" data-u="${u}" data-i="${r.i}" aria-label="Set ${n} logged${r.text ? ', ' + r.text : ''}. Tap to undo">
        ${r.pr ? raw('<span class="prtag">PR</span>') : icon.check}<span class="tab">${abs ? 'Done' : r.text}</span></button>`;
    else if (abs && !r.current) slot = html`<button type="button" class="slot ghostbtn" data-act="workout:logRow" data-u="${u}" data-i="${r.i}">Done</button>`;
    else slot = html`<span class="slot"></span>`;
    out.push(html`
      <div class="setrow${r.done ? ' done' : ''}${r.current ? ' current' : ''}${r.pr ? ' pr' : ''}" data-row="${r.i}">
        <span class="sl label">Set ${n}</span>
        ${reps}
        ${slot}
      </div>`);
  }
  return out;
}
