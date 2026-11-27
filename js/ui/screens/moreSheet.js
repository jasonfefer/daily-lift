// More sheet: How to do it, Add an exercise, Skip to next, Cancel.
import { html } from '../dom.js';
import * as session from '../../domain/session.js';
import { unlockAudio3d } from '../components/hero.js';
import * as addSheet from './addSheet.js';

let showCue = false;

export function open(app){
  showCue = false;
  app.openSheet({ id: 'more', render: () => render(app) });
}

function render(app){
  const s = app.state();
  const vm = session.workoutView(s, app.now());
  const it = vm.item;
  return html`
    <h2 class="sheet-title">${it.name}</h2>
    <div class="opts">
      <button type="button" class="opt" data-act="more:cue" aria-expanded="${showCue ? 'true' : 'false'}">How to do it</button>
      ${showCue ? html`<p class="body cue fade-in">${it.cue}</p>` : ''}
      <button type="button" class="opt" data-act="more:add">Add an exercise</button>
      <button type="button" class="opt" data-act="more:skip">Skip to next</button>
    </div>
    <div class="sheet-foot"><button type="button" class="btn ghost" data-act="more:cancel">Cancel</button></div>`;
}

export const actions = {
  cue(d, el, e, app){ showCue = !showCue; app.rerenderSheet(); },
  add(d, el, e, app){ app.closeSheet(true); addSheet.open(app); },
  skip(d, el, e, app){
    app.closeSheet(true);
    const r = app.update(s => session.next(s));
    if (r && r.finish) {
      unlockAudio3d();
      const score = app.update(s => session.finish(s, app.now()));
      app.feedback.wake.release();
      app.go('done', { score, celebrate: true });
    }
  },
  cancel(d, el, e, app){ app.closeSheet(); },
};
