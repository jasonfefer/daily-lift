// Scorecard: total lb, comparison, 3D plate slide-on (the one orchestrated moment), tiles, list, tomorrow.
import { html, fmtN, fmtW, $ } from '../dom.js';
import * as schedule from '../../domain/schedule.js';
import { TYPE } from '../../domain/program.js';
import { pinWord, isAssist } from '../../domain/equipment.js';
import { barbell } from '../components/hero.js';
import { weightText, weightShort, isStack } from '../components/weightPicker.js';

let celebrated = null;

const scoreOf = (s, app) => (app.params && app.params.score) || s.lastFinish;

export function type(s, app){ const sc = scoreOf(s, app); return sc ? sc.type : 'N'; }

export function render(s, app){
  const sc = scoreOf(s, app);
  if (!sc) return html`<div class="screen"></div>`;
  const ty = TYPE[sc.type] || TYPE.A;
  const rows = [];
  const wt = (id, w) => weightText(s, id, w);
  const span = (id, a, b) => isStack(id) ? pinWord(id) + ' ' + weightShort(s, id, a) + ' to ' + weightShort(s, id, b) : fmtW(a) + ' to ' + fmtW(b);
  const wa = (id, w, a) => weightText(s, id, w, a);
  const move = u => u.fromText && u.toText ? u.fromText + ' to ' + u.toText : span(u.id, u.from, u.to);
  for (const p of sc.prList || []) {
    const t = p.text || wa(p.id, p.w, p.a);
    rows.push(html`<li><span class="k pr">PR</span><span>${p.name}<span class="pk label muted">${p.kind === 'weight' ? (isAssist(p.id) ? 'least help' : 'heaviest') : 'most reps at ' + t}</span></span><span class="v">${t + ' x ' + p.r}</span></li>`);
  }
  for (const u of sc.earned || []) rows.push(html`<li><span class="k up">Up</span><span>${u.name}</span><span class="v">${move(u)}</span></li>`);
  for (const u of sc.dropped || []) rows.push(html`<li><span class="k">Down</span><span>${u.name}</span><span class="v">${move(u)}</span></li>`);
  for (const m of sc.newMs || []) rows.push(html`<li><span class="k ms">Milestone</span><span>${m.title}</span><span class="v"></span></li>`);
  const prs = sc.prs || 0;
  return html`
  <div class="screen done">
    <header class="score-head">
      <h1 class="h2">${ty.name} done</h1>
      <p class="score-vol"><span class="num-xl">${fmtN(sc.vol)}</span><span class="u">lb</span></p>
      ${sc.compare ? html`<p class="body">${sc.compare}</p>` : ''}
    </header>
    <section class="week" aria-label="This week">
      <div class="hero hero-score" data-keep="score-bar"></div>
      <p class="h2 count-line tab" id="score-line">${sc.week ? sc.week.line : ''}</p>
    </section>
    <div class="tiles">
      <div class="tile${prs ? ' pr' : ''}"><span class="num-m tab" id="pr-n">${prs}</span><span class="label">${prs === 1 ? 'PR' : 'PRs'}</span></div>
      <div class="tile"><span class="num-m tab">${sc.sets}</span><span class="label">sets</span></div>
      <div class="tile"><span class="num-m tab">${sc.mins}</span><span class="label">min</span></div>
    </div>
    ${rows.length ? html`<ul class="slist">${rows}</ul>` : ''}
    ${sc.tomorrow ? html`<p class="body muted">${sc.tomorrow}</p>` : ''}
  </div>`;
}

export function bar(){ return html`<button type="button" class="btn ink primary" data-act="done:ok">Done</button>`; }

export function mount(root, app){
  const s = app.state(), sc = scoreOf(s, app);
  if (!sc) return;
  const wb = schedule.weekBar(s, sc.date);
  const el = $('[data-keep="score-bar"]', root);
  const fresh = app.params.celebrate && celebrated !== sc;
  // before the slide-on, today's plate is held off the bar
  const h = barbell(el, { plates: wb.plates, ghosts: wb.ghosts, hasBreak: wb.hasBreak, mode: 'score', hold: fresh ? sc.date : null });
  if (fresh) {
    celebrated = sc;
    const line = document.getElementById('score-line');
    const full = sc.week && sc.week.full;
    setTimeout(async () => {
      if (!el.isConnected) return;
      await h.celebrate({ kind: 'plateOn', date: sc.date, prs: sc.prs || 0, fullBar: !!full, sound: !(s.prefs && s.prefs.sound === false) });
      if (line && sc.week) line.textContent = sc.week.line;
    }, 250);
  }
}

export const actions = {
  ok(d, el, e, app){ app.go('home'); app.checkUpdate(); },
};
