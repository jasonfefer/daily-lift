// Weight entry that matches the equipment (DESIGN_SPEC 5.2): mini view inline + full sheet per entry type.
// rack = dumbbells / EZ bar, stack = pin in a weight stack + add-on chips, plates = per side loader.
import { html, raw, icon, fmtW, $, announce } from '../dom.js';
import * as eq from '../../domain/equipment.js';
import * as session from '../../domain/session.js';
import { EQUIP, EX } from '../../domain/program.js';
import * as gym from '../../domain/gym.js';
import { dumbbell, sleeve, plateFace } from './gear.js';

let rackScroll = 0, pickerId = null, machOpen = false;

const exName = (s, id) => (eq.exFor(s, id) || EX[id] || {}).name || '';
const equipOf = (s, id) => (eq.exFor(s, id) || EX[id] || {}).equip;
const emptyStart = (s, id) => (EQUIP[equipOf(s, id)] || {}).emptyStart || 0;

/* ---------------- stack pin helpers ---------------- */
export const isStack = id => eq.entryOf(id) === 'stack';
function split(s, id, w){
  if (w === '' || w == null) return { pin: null, addOn: 0 };
  const sp = eq.stackSplit(s, id, Number(w));
  return { pin: sp.pin, addOn: sp.addOn || 0 };
}
/** '70 + 2.5' for stacks, '40' otherwise (number as he reads it). */
export function weightShort(s, id, w, a){
  if (eq.weightShort) return eq.weightShort(s, id, w, a);
  if (!isStack(id)) return fmtW(w);
  const sp = split(s, id, w);
  return sp.addOn ? fmtW(sp.pin) + ' + ' + fmtW(sp.addOn) : fmtW(sp.pin);
}
/** 'Pin 70 + 2.5' for stacks, '40' otherwise. */
export const weightText = (s, id, w, a) => eq.weightText ? eq.weightText(s, id, w, a) : (isStack(id) ? 'Pin ' + weightShort(s, id, w) : fmtW(w));

function pinRow(s, id, sp, empty, big){
  const word = eq.pinWord(id);
  const addOns = eq.addOnsFor(s, id);
  return html`
    <div class="pinrow${big ? ' big' : ''}">
      <label class="pinread">
        <span class="label">${word}</span>
        <input class="pin-in tab" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" spellcheck="false"
          value="${empty ? '' : fmtW(sp.pin)}" data-change="pick:typePin" data-id="${id}" aria-label="${word} number">
      </label>
      ${addOns.length ? html`<div class="addons" role="group" aria-label="Add-on">${addOns.map(a => html`
        <button type="button" class="chipbtn" aria-pressed="${!empty && sp.addOn === a ? 'true' : 'false'}" data-act="pick:addon" data-id="${id}" data-a="${a}" ${empty ? raw('disabled') : ''}>+${fmtW(a)}</button>`)}</div>` : ''}
    </div>`;
}

/* machine row (stack sheet): his gym's machine for this exercise; tap to choose */
function machineRow(s, id){
  const list = gym.choices(s, id);
  if (!list.length) return '';
  const cur = list.find(c => c.on) || list[list.length - 1];
  if (!machOpen) return html`
    <button type="button" class="opt mach" data-act="pick:machOpen" data-id="${id}" aria-expanded="false" aria-label="Machine, ${cur.label}">
      <span>${cur.label}</span><span class="r">${icon.chev}</span></button>`;
  return html`<div class="opts mach-list" role="radiogroup" aria-label="Machine">${list.map(c => html`
    <button type="button" class="opt${c.on ? ' sel' : ''}" role="radio" aria-checked="${c.on ? 'true' : 'false'}" data-act="pick:mach" data-id="${id}" data-m="${c.id}">
      <span>${c.label}</span>${c.on ? html`<span class="r">${icon.check}</span>` : ''}</button>`)}</div>`;
}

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
    const sp = split(s, id, empty ? '' : w);
    pic = html`<span class="mstack${empty ? ' empty' : ''}">
      <span class="sp above"><span class="hole"></span></span>
      <span class="sp pin"><span class="pn">${empty ? '' : fmtW(sp.pin)}</span><span class="hole"></span>${empty ? '' : raw('<span class="pinrod"></span>')}</span>
      <span class="sp below"><span class="hole"></span></span></span>`;
  } else if (entry === 'plates') {
    const ld = eq.loadOf(s, id, w);
    pic = html`<span class="msleeve">${sleeve(ld.plates)}</span>`;
  }
  const stack = entry === 'stack';
  const label = empty ? 'Pick a weight' : 'Change weight, ' + (stack ? weightText(s, id, w) : (d.text || d.num + ' ' + d.label));
  return html`
  <section class="wp wp-${entry}${empty ? ' is-empty' : ''}" aria-label="Weight">
    <div class="wp-row">
      ${down}
      <button type="button" class="wp-pic" data-act="pick:open" data-id="${id}" aria-label="${label}">${pic}</button>
      ${up}
    </div>
    ${stack ? pinRow(s, id, split(s, id, empty ? '' : w), empty, false) : html`<div class="wp-under" data-act="pick:open" data-id="${id}">${readout}</div>`}
  </section>`;
}

/* ---------------- sheets ---------------- */
export function open(app, id){
  const s = app.state();
  pickerId = id; machOpen = false;
  const entry = eq.entryOf(id);
  app.openSheet({
    id: 'pick-' + entry,
    render: () => renderSheet(app, id, entry),
    mount: el => mountSheet(el, app, id, entry),
    focusSel: entry === 'stack' ? '.pin-in' : null,
    onClose: () => app.render(),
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
    ${entry === 'stack' ? machineRow(s, id) : readout}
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

/* stack: type the pin number, add-on chips, his recent pins */
function stackBody(s, id, w){
  const sp = split(s, id, w);
  const recent = (eq.recentPins ? eq.recentPins(s, id) : []).filter(p => p !== sp.pin).slice(0, 5);
  return html`${pinRow(s, id, sp, w === '', true)}
    ${recent.length ? html`<div class="chips recent" role="group" aria-label="Recent">${recent.map(p => html`
      <button type="button" class="chipbtn" data-act="pick:pin" data-id="${id}" data-p="${p}">${fmtW(p)}</button>`)}</div>` : ''}`;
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

}

function setW(app, id, w){
  app.update(s => session.setWeight(s, id, w));
  const d = eq.display(app.state(), id, w);
  announce(isStack(id) ? weightText(app.state(), id, w) : (d.text || (d.num + ' ' + d.label)));
}

export const actions = {
  open(d, el, e, app){ rackScroll = 0; open(app, d.id); },
  done(d, el, e, app){ app.closeSheet(); },
  up(d, el, e, app){ const w = cur(app, d.id); if (w === '') return open(app, d.id); setW(app, d.id, eq.stepUp(app.state(), d.id, w)); },
  down(d, el, e, app){ const w = cur(app, d.id); if (w === '') return open(app, d.id); setW(app, d.id, eq.stepDown(app.state(), d.id, w)); },
  set(d, el, e, app){ setW(app, d.id, Number(d.w)); },
  pin(d, el, e, app){
    const r = app.update(st => eq.pickPin(st, d.id, Number(d.p)));
    if (r) announce(weightText(app.state(), d.id, r.w));
  },
  addon(d, el, e, app){
    if (cur(app, d.id) === '') return;
    const r = app.update(st => eq.toggleAddOn(st, d.id, Number(d.a)));
    if (r) announce(r.addOn ? '+' + fmtW(r.addOn) + ' add-on on' : 'Add-on off');
  },
  machOpen(d, el, e, app){ machOpen = true; app.rerenderSheet(); const b = document.querySelector('.mach-list .opt.sel'); if (b) b.focus({ preventScroll: true }); },
  mach(d, el, e, app){
    machOpen = false;
    app.update(st => gym.setMachine(st, d.id, d.m));
    app.rerenderSheet();
    announce(gym.labelOf(d.m));
  },
  typePin(d, el, e, app){
    const v = parseFloat(String(el.value).replace(',', '.').replace(/[^0-9.]/g, ''));
    const s = app.state(), w = cur(app, d.id);
    if (!(v > 0) || v > 2000) { el.value = w === '' ? '' : fmtW(split(s, d.id, w).pin); return; }
    // no re-render here: the tap that blurred the field (Log set, Done, +/-) must still land
    const r = app.quiet(st => eq.typedPin(st, d.id, v));
    const pin = r ? r.pin : v;
    el.value = fmtW(pin);
    for (const n of document.querySelectorAll('.mstack .sp.pin .pn')) n.textContent = fmtW(pin);
    for (const b of document.querySelectorAll(`.pinrow [data-act="pick:addon"], .wp [data-act="pick:up"], .wp [data-act="pick:down"]`)) b.disabled = false;
    announce(weightText(app.state(), d.id, r ? r.w : v));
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
