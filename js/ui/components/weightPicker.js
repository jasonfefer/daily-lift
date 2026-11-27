// Weight entry that matches the equipment (DESIGN_SPEC 5.2): mini view inline + full sheet per entry type.
// rack = dumbbells / EZ bar, stack = pin in a weight stack + add-on chips, plates = per side loader.
import { html, raw, icon, fmtW, $, announce } from '../dom.js';
import * as eq from '../../domain/equipment.js';
import * as session from '../../domain/session.js';
import { EQUIP, EX } from '../../domain/program.js';
import { dumbbell, sleeve, plateFace } from './gear.js';

let rackScroll = 0, pickerId = null;
let setupOpen = false, setupDraft = null;

const exName = (s, id) => (eq.exFor(s, id) || EX[id] || {}).name || '';
const equipOf = (s, id) => (eq.exFor(s, id) || EX[id] || {}).equip;
const emptyStart = (s, id) => (EQUIP[equipOf(s, id)] || {}).emptyStart || 0;

/* ---------------- mini views ---------------- */
export function mini(s, wv){
  if (!wv) return '';
  const { id, entry } = wv;
  const empty = wv.value === '' || wv.value == null;
  const w = empty ? emptyStart(s, id) : Number(wv.value);
  const d = wv.display || {};
  const name = exName(s, id);
  const down = html`<button type="button" class="stepbtn big" data-act="pick:down" data-id="${id}" aria-label="Lighter" ${wv.canDown && !empty ? '' : raw('disabled')}>${icon.minus}</button>`;
  const up = html`<button type="button" class="stepbtn big" data-act="pick:up" data-id="${id}" aria-label="Heavier" ${wv.canUp && !empty ? '' : raw('disabled')}>${icon.plus}</button>`;
  const readout = empty
    ? html`<p class="wp-read"><span class="label">Pick a weight</span></p>`
    : html`<p class="wp-read"><span class="num-l">${d.num}</span> <span class="label">${d.label}</span></p>`;

  let pic;
  if (entry === 'rack') {
    const nb = eq.rackNeighbors(s, id, w);
    pic = html`<span class="mrack">
      <span class="db-n">${nb.prev != null ? dumbbell(nb.prev, { size: 's' }) : ''}</span>
      <span class="db-c">${dumbbell(nb.cur, { size: 'l', active: !empty })}</span>
      <span class="db-n">${nb.next != null ? dumbbell(nb.next, { size: 's' }) : ''}</span></span>`;
  } else if (entry === 'stack') {
    const win = eq.stackWindow(s, id, w);
    const plate = (n, cls) => n == null ? html`<span class="sp ${cls} none"></span>` :
      html`<span class="sp ${cls}"><span class="pn">${fmtW(n)}</span><span class="hole"></span>${cls === 'pin' && !empty ? raw('<span class="pinrod"></span>') : ''}</span>`;
    pic = html`<span class="mstack${empty ? ' empty' : ''}">${plate(win.above, 'above')}${plate(win.pin, 'pin')}${plate(win.below, 'below')}</span>`;
  } else if (entry === 'plates') {
    const ld = eq.loadOf(s, id, w);
    pic = html`<span class="msleeve">${sleeve(ld.plates)}</span>`;
  }
  const addOn = entry === 'stack' && !empty && d.addOn ? html`<p class="label wp-addon">+${fmtW(d.addOn)} add-on on</p>` : '';
  return html`
  <section class="wp wp-${entry}${empty ? ' is-empty' : ''}" aria-label="Weight">
    <div class="wp-row">
      ${down}
      <button type="button" class="wp-pic" data-act="pick:open" data-id="${id}" aria-label="${empty ? 'Pick a weight' : 'Change weight, ' + (d.text || d.num + ' ' + d.label)}">${pic}</button>
      ${up}
    </div>
    <div class="wp-under" data-act="pick:open" data-id="${id}">${readout}${addOn}</div>
  </section>`;
}

/* ---------------- sheets ---------------- */
export function open(app, id){
  const s = app.state();
  pickerId = id;
  const entry = eq.entryOf(id);
  setupOpen = false;
  setupDraft = null;
  app.openSheet({
    id: 'pick-' + entry,
    render: () => renderSheet(app, id, entry),
    mount: el => mountSheet(el, app, id, entry),
  });
}

function cur(app, id){
  const s = app.state();
  const v = s.current && s.current.w ? s.current.w[id] : '';
  return v === '' || v == null ? '' : Number(v);
}

function renderSheet(app, id, entry){
  const s = app.state();
  const w = cur(app, id);
  const name = exName(s, id);
  const d = w === '' ? null : eq.display(s, id, w);
  const readout = html`<p class="ps-read" aria-live="polite">${d ? html`<span class="num-l">${d.num}</span> <span class="label">${d.label}</span>` : html`<span class="label muted">Pick a weight</span>`}</p>`;
  let body = '';
  if (entry === 'rack') body = rackBody(s, id, w);
  else if (entry === 'stack') body = stackBody(s, id, w);
  else if (entry === 'plates') body = loaderBody(s, id, w);
  return html`
    <h2 class="sheet-title">${name}</h2>
    ${entry === 'stack' ? html`<p class="label muted ps-sub">Pick the plate your pin is in</p>` : ''}
    ${readout}
    ${body}
    <div class="sheet-foot"><button type="button" class="btn ink" data-act="pick:done">Done</button></div>`;
}

/* rack: two tiers, light on top, heavy below, scroll sideways */
function rackBody(s, id, w){
  const rack = eq.rackOf(s, id);
  const half = Math.ceil(rack.length / 2);
  const tier = list => html`<div class="tier">${list.map(x => html`
    <button type="button" class="rk${x === w ? ' on' : ''}" role="option" aria-selected="${x === w ? 'true' : 'false'}" data-act="pick:set" data-id="${id}" data-w="${x}" aria-label="${fmtW(x)}">
      ${dumbbell(x, { size: 's', active: x === w })}</button>`)}</div>`;
  return html`<div class="rack" role="listbox" aria-label="Rack">${tier(rack.slice(0, half))}${tier(rack.slice(half))}</div>`;
}

/* stack: add-on chips at the top, whole stack column, setup */
function stackBody(s, id, w){
  const prof = eq.stackProfile(s, id);
  const split = w === '' ? { pin: null, addOn: 0 } : eq.stackSplit(s, id, w);
  const plates = eq.stackPlates(s, id, w === '' ? undefined : w);
  const chips = html`<div class="addons" role="group" aria-label="Add-on">${prof.addOns.map(a => html`
    <button type="button" class="chipbtn" aria-pressed="${split.addOn === a ? 'true' : 'false'}" data-act="pick:addon" data-id="${id}" data-a="${a}" ${w === '' ? raw('disabled') : ''}>+${fmtW(a)}</button>`)}</div>`;
  const col = html`<div class="stackcol" role="listbox" aria-label="Stack">${plates.map((p, i) => {
    const sel = split.pin === p;
    const near = w === '' && p === eq.snap(s, id, emptyStart(s, id), 'near');
    const lifted = split.pin != null && p < split.pin;
    return html`<button type="button" class="sp-row${sel ? ' sel' : ''}${lifted ? ' lifted' : ''}${near ? ' near' : ''}" role="option" aria-selected="${sel ? 'true' : 'false'}" data-act="pick:pin" data-id="${id}" data-p="${p}">
      <span class="pn">${fmtW(p)}</span><span class="hole"></span>${sel ? raw('<span class="pinrod"></span>') : ''}</button>`;
  })}</div>`;
  return html`${chips}${col}${setupBody(s, id, prof)}`;
}

function setupBody(s, id, prof){
  if (!setupOpen) return html`<button type="button" class="link ps-setup-link" data-act="pick:setup" data-id="${id}">Numbers don't match</button>`;
  const dft = setupDraft || (setupDraft = { first: prof.first, step: prof.step });
  const choices = EQUIP.stack.stepChoices;
  const prev = [0, 1, 2, 3].map(k => fmtW(dft.first + k * dft.step));
  return html`
  <section class="ps-setup card" aria-label="Stack numbers">
    <div class="ps-field"><span class="label">Top plate</span>
      <div class="stepper"><button type="button" class="stepbtn" data-act="pick:setFirst" data-d="-1" aria-label="Lower top plate">${icon.minus}</button>
      <output class="num-m tab">${fmtW(dft.first)}</output>
      <button type="button" class="stepbtn" data-act="pick:setFirst" data-d="1" aria-label="Higher top plate">${icon.plus}</button></div></div>
    <div class="ps-field"><span class="label">Then goes up by</span>
      <div class="stepper"><button type="button" class="stepbtn" data-act="pick:setStep" data-d="-1" aria-label="Smaller jump" ${choices.indexOf(dft.step) <= 0 ? raw('disabled') : ''}>${icon.minus}</button>
      <output class="num-m tab">${fmtW(dft.step)}</output>
      <button type="button" class="stepbtn" data-act="pick:setStep" data-d="1" aria-label="Bigger jump" ${choices.indexOf(dft.step) >= choices.length - 1 ? raw('disabled') : ''}>${icon.plus}</button></div></div>
    <div class="ps-prev" aria-label="Preview">${prev.map(n => html`<span class="sp mini"><span class="pn">${n}</span><span class="hole"></span></span>`)}</div>
    <button type="button" class="btn type" data-act="pick:saveSetup" data-id="${id}">Save</button>
  </section>`;
}

/* loader: sleeve, plate buttons, bar weight chips */
function loaderBody(s, id, w){
  const ex = eq.exFor(s, id);
  const isBar = ex && ex.equip === 'bar';
  const ld = eq.loadOf(s, id, w === '' ? emptyStart(s, id) : w);
  const plates = w === '' ? [] : ld.plates;
  return html`
    <div class="loader-row">
      <button type="button" class="stepbtn big" data-act="pick:unload" data-i="${plates.length - 1}" ${plates.length ? '' : raw('disabled')}
        aria-label="${plates.length ? 'Remove a ' + fmtW(plates[plates.length - 1]) + ' from each side' : 'No plates on'}">${icon.minus}</button>
      <div class="loader-sleeve">${sleeve(plates, { big: true })}</div>
    </div>
    ${isBar ? html`<div class="seg" role="group" aria-label="Bar">${[45, 35].map(b => html`<button type="button" aria-pressed="${(ld.base || 45) === b ? 'true' : 'false'}" data-act="pick:base" data-id="${id}" data-b="${b}">${b} bar</button>`)}</div>` : ''}
    <div class="plates" role="group" aria-label="Plates">${eq.plateSet().map(p => html`
      <button type="button" class="pl" data-act="pick:load" data-id="${id}" data-p="${p}" aria-label="Add a ${fmtW(p)} to each side">${plateFace(p)}</button>`)}</div>`;
}

function mountSheet(el, app, id, entry){
  if (entry === 'rack') {
    const r = $('.rack', el);
    if (r) {
      const on = $('.rk.on', el);
      if (rackScroll) r.scrollLeft = rackScroll;
      else if (on) r.scrollLeft = on.offsetLeft - r.clientWidth / 2 + on.clientWidth / 2;
      r.addEventListener('scroll', () => { rackScroll = r.scrollLeft; }, { passive: true });
    }
  }
  if (entry === 'stack') {
    const col = $('.stackcol', el), sel = $('.sp-row.sel', el) || $('.sp-row.near', el);
    if (col && sel) col.scrollTop = sel.offsetTop - col.clientHeight / 2 + sel.clientHeight / 2;
  }
}

function setW(app, id, w){
  app.update(s => session.setWeight(s, id, w));
  const d = eq.display(app.state(), id, w);
  announce(d.text || (d.num + ' ' + d.label));
}

export const actions = {
  open(d, el, e, app){ rackScroll = 0; open(app, d.id); },
  done(d, el, e, app){ app.closeSheet(); },
  up(d, el, e, app){ const w = cur(app, d.id); if (w === '') return open(app, d.id); setW(app, d.id, eq.stepUp(app.state(), d.id, w)); },
  down(d, el, e, app){ const w = cur(app, d.id); if (w === '') return open(app, d.id); setW(app, d.id, eq.stepDown(app.state(), d.id, w)); },
  set(d, el, e, app){ setW(app, d.id, Number(d.w)); },
  pin(d, el, e, app){
    const s = app.state(), w = cur(app, d.id);
    const addOn = w === '' ? 0 : eq.stackSplit(s, d.id, w).addOn;
    setW(app, d.id, Number(d.p) + addOn);
  },
  addon(d, el, e, app){
    const s = app.state(), w = cur(app, d.id);
    if (w === '') return;
    const sp = eq.stackSplit(s, d.id, w), a = Number(d.a);
    const next = sp.addOn === a ? 0 : a;
    app.update(st => { eq.setStackAddOn(st, d.id, next); session.setWeight(st, d.id, sp.pin + next); });
    announce(next ? '+' + fmtW(next) + ' add-on on' : 'Add-on off');
  },
  setup(d, el, e, app){ setupOpen = true; setupDraft = null; app.rerenderSheet(); },
  setFirst(d, el, e, app){
    // top plate moves in small fixed steps, independent of the jump; never below 2.5
    const inc = setupDraft.step % 5 === 0 ? 5 : 2.5;
    const next = Math.round((setupDraft.first + Number(d.d) * inc) / inc) * inc;
    setupDraft.first = Math.min(200, Math.max(inc === 5 ? 5 : 2.5, Math.round(next * 100) / 100));
    app.rerenderSheet();
  },
  setStep(d, el, e, app){
    const c = EQUIP.stack.stepChoices; const i = Math.min(c.length - 1, Math.max(0, c.indexOf(setupDraft.step) + Number(d.d)));
    setupDraft.step = c[i]; app.rerenderSheet();
  },
  saveSetup(d, el, e, app){
    const dft = setupDraft;
    const w = cur(app, d.id);
    app.update(s => {
      eq.setStackProfile(s, d.id, { first: dft.first, step: dft.step });
      if (w === '') return;
      // setStackProfile keeps the exact weight (145 = pin 140 + 5 on a 10 lb stack)
      session.setWeight(s, d.id, eq.snap(s, d.id, w, 'near'));
    });
    setupOpen = false; setupDraft = null; app.rerenderSheet();
    const b = document.querySelector('.sheet .sheet-body'); if (b) b.scrollTop = 0;
  },
  load(d, el, e, app){
    const s = app.state(), w = cur(app, d.id);
    const ld = w === '' ? { plates: [], base: (eq.exFor(s, d.id).equip === 'bar' ? 45 : 0) } : eq.loadOf(s, d.id, w);
    const plates = [...ld.plates, Number(d.p)].sort((a, b) => b - a);
    setW(app, d.id, eq.fromLoad(d.id, plates, ld.base || undefined));
  },
  unload(d, el, e, app){
    const id = pickerId, s = app.state(), w = cur(app, id);
    if (w === '') return;
    const ld = eq.loadOf(s, id, w);
    const plates = ld.plates.slice(); plates.splice(Number(d.i), 1);
    setW(app, id, eq.fromLoad(id, plates, ld.base || undefined));
  },
  base(d, el, e, app){
    const s = app.state(), w = cur(app, d.id);
    const ld = w === '' ? { plates: [] } : eq.loadOf(s, d.id, w);
    setW(app, d.id, eq.fromLoad(d.id, ld.plates, Number(d.b)));
  },
};
