// lift2d.js: SVG markup for the week barbell and the water bottle.
// Used for first paint (before three.js is ready) and as the fallback when 3D is off.
// Pure functions, no three.js, no DOM access except updateBottleSVG.
// Colors come from the CSS tokens (var(--push) etc.), so the SVG follows the theme by itself.

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function dayName(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  if (!y || !m || !d) return '';
  return DAYS[new Date(y, m - 1, d).getDay()];
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function joinAnd(list) {
  if (list.length <= 1) return list.join('');
  if (list.length === 2) return list[0] + ' and ' + list[1];
  return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
}

const typeWord = t => (t === 'B' ? 'pull' : 'push');

// "This week: 2 of 4 workouts. Wednesday push, Thursday pull. Left: Saturday and Sunday."
export function barbellLabel(opts = {}) {
  const plates = opts.plates || [];
  const ghosts = opts.ghosts || [];
  const n = plates.length;
  const max = n + ghosts.length;
  let s = `This week: ${n} of ${max} workout${max === 1 ? '' : 's'}.`;
  if (n) s += ' ' + plates.map(p => `${dayName(p.date)} ${typeWord(p.type)}${p.pr ? ' with a PR' : ''}`).join(', ') + '.';
  if (ghosts.length) s += ' Left: ' + joinAnd(ghosts.map(g => dayName(g.date))) + '.';
  else if (n && n === max) s += ' Full bar.';
  if (opts.hasBreak) s += ' Away part of the week.';
  return s;
}

// Water status per DESIGN_SPEC 6.7. pace = share of the day's window elapsed (0..1) or null.
export function waterStatus({ count = 0, goal = 4, pace = null } = {}) {
  if (count >= goal) return 'Goal hit';
  if (pace == null) return '';
  const expected = Math.floor(goal * Math.min(1, Math.max(0, pace)));
  if (count >= expected) return 'On pace';
  return `${expected - count} behind`;
}

// "Water: 0 of 4 bottles, 0 of 80 ounces. On pace."
export function bottleLabel({ count = 0, goal = 4, oz = 20, pace = null } = {}) {
  const st = waterStatus({ count, goal, pace });
  const fmt = v => v.toLocaleString('en-US');
  return `Water: ${count} of ${goal} bottle${goal === 1 ? '' : 's'}, ${fmt(count * oz)} of ${fmt(goal * oz)} ounces.${st ? ' ' + st + '.' : ''}`;
}

// ---------- Barbell ----------
// viewBox 358 x 168 (fills about 80% of the 210 hero). Long plate 132 tall, weekday 108 (0.82),
// both 13 wide (diameter encodes session length only).
const BB = {
  W: 358, H: 168, cy: 84, hLong: 132, hShort: 108,
  plateW: 13, gap: 1.5,
  sleeveIn: 240, sleeveOut: 354, // right sleeve, mirrored on the left around x = 179
  flangeIn: 232,
  shaftH: 6, sleeveH: 11, flangeH: 20,
  spacerW: 6, spacerH: 64, collarW: 7, collarH: 26,
};

function plateRects(side, x, w, h, cls, attrs) {
  // x is the inner edge on the right sleeve; mirror for the left
  const X = side > 0 ? x : BB.W - x - w;
  return `<rect class="${cls}" x="${X.toFixed(2)}" y="${(BB.cy - h / 2).toFixed(2)}" width="${w}" height="${h}" rx="3" ${attrs}/>`;
}

export function barbellSVG(opts = {}) {
  const plates = opts.plates || [];
  const ghosts = opts.ghosts || [];
  const slideDate = opts.slideDate || null;
  const label = esc(opts.label || barbellLabel(opts));
  const S = BB;
  const parts = [];

  // bar: shaft, flanges, sleeves
  const shaftX0 = S.W - S.flangeIn, shaftX1 = S.flangeIn;
  parts.push(`<rect x="${shaftX0}" y="${S.cy - S.shaftH / 2}" width="${shaftX1 - shaftX0}" height="${S.shaftH}" rx="1.5" style="fill:var(--chrome,#C8CACD)"/>`);
  // knurl bands (darker)
  for (const [a, b] of [[138, 168], [190, 220]]) {
    parts.push(`<rect x="${a}" y="${S.cy - S.shaftH / 2}" width="${b - a}" height="${S.shaftH}" style="fill:var(--ctrl,#80848B);opacity:.55"/>`);
  }
  for (const side of [1, -1]) {
    const fx = side > 0 ? S.flangeIn : S.W - S.sleeveIn;
    parts.push(`<rect x="${fx}" y="${S.cy - S.flangeH / 2}" width="${S.sleeveIn - S.flangeIn}" height="${S.flangeH}" rx="2" style="fill:var(--chrome,#C8CACD)"/>`);
    const sx = side > 0 ? S.sleeveIn : S.W - S.sleeveOut;
    parts.push(`<rect x="${sx}" y="${S.cy - S.sleeveH / 2}" width="${S.sleeveOut - S.sleeveIn}" height="${S.sleeveH}" rx="2" style="fill:var(--chrome,#C8CACD)"/>`);
  }

  // layout outward from the flange: real plates, spacer, collar, ghosts
  let x = S.sleeveIn + 1;
  const items = [];
  for (const p of plates) { items.push({ k: 'plate', p, x }); x += S.plateW + S.gap; }
  if (opts.hasBreak) { items.push({ k: 'spacer', x }); x += S.spacerW + S.gap; }
  items.push({ k: 'collar', x }); x += S.collarW + S.gap;
  for (const g of ghosts) { items.push({ k: 'ghost', g, x }); x += S.plateW + S.gap; }

  const plateG = [];
  for (const it of items) {
    if (it.k === 'spacer') {
      for (const side of [1, -1]) parts.push(plateRects(side, it.x, S.spacerW, S.spacerH, 'l2d-spacer', 'style="fill:var(--break,#56616C)"'));
    } else if (it.k === 'collar') {
      for (const side of [1, -1]) parts.push(plateRects(side, it.x, S.collarW, S.collarH, 'l2d-collar', 'style="fill:var(--iron,#2A2B2E)"'));
    } else if (it.k === 'plate') {
      const p = it.p, h = p.long ? S.hLong : S.hShort;
      const fill = p.type === 'B' ? 'var(--pull,#1F56C3)' : 'var(--push,#C9342A)';
      const slide = slideDate && p.date === slideDate;
      for (const side of [1, -1]) {
        let g = `<g class="l2d-plate${slide ? (side > 0 ? ' l2d-slide-r' : ' l2d-slide-l') : ''}" data-date="${esc(p.date)}">`;
        // hit area: full height column
        g += plateRects(side, it.x - S.gap / 2, S.plateW + S.gap, S.H, 'l2d-hit', 'style="fill:transparent"');
        g += plateRects(side, it.x, S.plateW, h, '', `style="fill:${fill}"`);
        if (p.pr) {
          g += plateRects(side, it.x + 1.5, S.plateW - 3, h - 3, 'l2d-pr', `style="fill:none;stroke:var(--pr,#E9B100);stroke-width:3"`);
        }
        // hub hint
        const hx = side > 0 ? it.x + 2 : S.W - it.x - S.plateW + 2;
        g += `<rect x="${hx.toFixed(2)}" y="${S.cy - 9}" width="${S.plateW - 4}" height="18" rx="1.5" style="fill:var(--chrome,#C8CACD);opacity:.9"/>`;
        g += '</g>';
        plateG.push(g);
      }
    } else if (it.k === 'ghost') {
      const g0 = it.g, h = g0.long ? S.hLong : S.hShort;
      for (const side of [1, -1]) {
        let g = `<g class="l2d-plate l2d-ghost${g0.today ? ' l2d-today' : ''}" data-date="${esc(g0.date)}">`;
        g += plateRects(side, it.x - S.gap / 2, S.plateW + S.gap, S.H, 'l2d-hit', 'style="fill:transparent"');
        g += plateRects(side, it.x + .75, S.plateW - 1.5, h - 1.5, '', `style="fill:var(--ctrl,#80848B);fill-opacity:${g0.today ? .16 : .08};stroke:var(--ctrl,#80848B);stroke-width:1.5;stroke-dasharray:4 3"`);
        g += '</g>';
        plateG.push(g);
      }
    }
  }

  const style = `<style>
.l2d-bar .l2d-plate{cursor:pointer}
.l2d-bar .l2d-slide-r{animation:l2dSlideR 600ms cubic-bezier(.2,.8,.2,1) both}
.l2d-bar .l2d-slide-l{animation:l2dSlideL 600ms cubic-bezier(.2,.8,.2,1) both}
@keyframes l2dSlideR{from{transform:translateX(60px);opacity:0}to{transform:none;opacity:1}}
@keyframes l2dSlideL{from{transform:translateX(-60px);opacity:0}to{transform:none;opacity:1}}
@media (prefers-reduced-motion: reduce){.l2d-bar .l2d-slide-r,.l2d-bar .l2d-slide-l{animation:none}}
</style>`;

  return `<svg class="l2d-bar" viewBox="0 0 ${S.W} ${S.H}" width="100%" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">${style}<g aria-hidden="true">${parts.join('')}${plateG.join('')}</g></svg>`;
}

// ---------- Bottle ----------
// viewBox 96 x 176, same box as the 3D canvas. Liquid is a full-body rect scaled from the bottom.
const BT = { top: 52, bottom: 166, x0: 22, x1: 74 };
const BOTTLE_PATH = 'M30 36 H66 C69 36 70 38 70 41 V44 C70 47 74 48 74 54 V82 C74 88 71 90 71 96 C71 102 74 104 74 110 V158 C74 163 70 167 65 167 H31 C26 167 22 163 22 158 V110 C22 104 25 102 25 96 C25 90 22 88 22 82 V54 C22 48 26 47 26 44 V41 C26 38 27 36 30 36 Z';

function levelOf(count, goal) {
  const g = Math.max(1, goal || 1);
  return Math.min(Math.max(count || 0, 0), g) / g;
}

export function bottleSVG({ count = 0, goal = 4, oz = 20, pace = null, label } = {}) {
  const lvl = levelOf(count, goal);
  const H = BT.bottom - BT.top;
  const lab = esc(label || bottleLabel({ count, goal, oz, pace }));
  const rings = [];
  for (let k = 1; k <= goal; k++) {
    const y = BT.bottom - H * (k / goal);
    rings.push(`<line x1="${BT.x0 + 1}" x2="${BT.x1 - 1}" y1="${y.toFixed(2)}" y2="${y.toFixed(2)}" style="stroke:var(--ctrl,#80848B);stroke-width:1.5"/>`);
  }
  const showPace = pace != null && count < goal;
  const py = BT.bottom - H * Math.min(1, Math.max(0, pace || 0));
  const uid = 'l2db' + Math.random().toString(36).slice(2, 8);
  return `<svg class="l2d-bottle" viewBox="0 0 96 176" width="100%" role="img" aria-label="${lab}" xmlns="http://www.w3.org/2000/svg">
<style>.l2d-bottle .l2d-liq{transform-box:fill-box;transform-origin:50% 100%;transition:transform 400ms cubic-bezier(.2,.8,.2,1)}@media (prefers-reduced-motion: reduce){.l2d-bottle .l2d-liq{transition:none}}</style>
<defs><clipPath id="${uid}"><path d="${BOTTLE_PATH}"/></clipPath></defs>
<g aria-hidden="true">
<path d="${BOTTLE_PATH}" style="fill:var(--surface,#fff);stroke:none"/>
<g clip-path="url(#${uid})"><rect class="l2d-liq" x="18" y="${BT.top}" width="60" height="${H + 4}" style="fill:var(--water,#066E83);transform:scaleY(${lvl.toFixed(4)})"/></g>
${rings.join('')}
<path d="${BOTTLE_PATH}" style="fill:none;stroke:var(--ctrl,#80848B);stroke-width:2"/>
<rect x="31" y="14" width="34" height="22" rx="3" style="fill:var(--iron,#2A2B2E)"/>
<rect x="42" y="6" width="12" height="9" rx="2" style="fill:var(--iron,#2A2B2E)"/>
<line class="l2d-pace" x1="78" x2="88" y1="${py.toFixed(2)}" y2="${py.toFixed(2)}" style="stroke:var(--ink,#16171A);stroke-width:3;stroke-linecap:round;${showPace ? '' : 'display:none'}"/>
</g></svg>`;
}

// Mutates an existing bottle SVG so the level change transitions (400ms) instead of jumping.
// Rings are rebuilt only if goal changed, by re-rendering.
export function updateBottleSVG(svg, { count = 0, goal = 4, oz = 20, pace = null, label } = {}) {
  if (!svg) return;
  const prevGoal = Number(svg.getAttribute('data-goal') || goal);
  if (prevGoal !== goal && svg.parentNode) {
    const tmp = document.createElement('div');
    tmp.innerHTML = bottleSVG({ count, goal, oz, pace, label });
    const fresh = tmp.firstElementChild;
    fresh.setAttribute('data-goal', goal);
    svg.replaceWith(fresh);
    return;
  }
  svg.setAttribute('data-goal', goal);
  const liq = svg.querySelector('.l2d-liq');
  if (liq) liq.style.transform = `scaleY(${levelOf(count, goal).toFixed(4)})`;
  const H = BT.bottom - BT.top;
  const tick = svg.querySelector('.l2d-pace');
  if (tick) {
    const show = pace != null && count < goal;
    const py = BT.bottom - H * Math.min(1, Math.max(0, pace || 0));
    tick.setAttribute('y1', py.toFixed(2)); tick.setAttribute('y2', py.toFixed(2));
    tick.style.display = show ? '' : 'none';
  }
  svg.setAttribute('aria-label', label || bottleLabel({ count, goal, oz, pace }));
}
