// Restore from backup sheet: choose a file or paste text (v2 and v3 backups).
import { html } from '../dom.js';
import * as backup from '../../core/backup.js';
import * as store from '../../core/store.js';

let err = '', text = '';

export function open(app){
  err = ''; text = '';
  app.openSheet({ id: 'restore', render: () => render(app), mount: el => mountSheet(el, app) });
}

function render(){
  return html`
    <h2 class="sheet-title">Restore from backup</h2>
    <label class="btn sec filebtn">Choose a backup file<input type="file" accept="application/json,.json,text/plain,.txt" class="filein"></label>
    <label class="field"><span class="label">Paste backup text</span>
      <textarea class="paste" rows="5" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea></label>
    ${err ? html`<p class="label err" role="alert">${err}</p>` : ''}
    <div class="sheet-foot">
      <button type="button" class="btn ink" data-act="import:go">Restore</button>
      <button type="button" class="btn ghost" data-act="import:cancel">Cancel</button>
    </div>`;
}

function mountSheet(el, app){
  const ta = el.querySelector('.paste');
  ta.value = text;
  ta.addEventListener('input', () => { text = ta.value; });
  el.querySelector('.filein').addEventListener('change', async ev => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    text = await f.text();
    restore(app);
  });
}

function restore(app){
  const r = backup.importText(store.get(), text, app.t());
  if (!r.ok) { err = r.error; app.rerenderSheet(); return; }
  store.replace(r.state, 'import');
  app.closeSheet(true);
  app.go(store.get().startDate ? 'home' : 'welcome');
  app.toast(r.message);
}

export const actions = {
  go(d, el, e, app){
    const ta = document.querySelector('.sheet .paste'); if (ta) text = ta.value;
    if (!text.trim()) { err = "That isn't complete backup text."; app.rerenderSheet(); return; }
    restore(app);
  },
  cancel(d, el, e, app){ app.closeSheet(); },
};
