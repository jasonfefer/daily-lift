// Equipment drawings: dumbbell end (hex head with printed number), plate sleeve, stack plates.
import { raw, esc, fmtW } from '../dom.js';

/* hexagon points around (cx, cy) radius r, flat top */
function hex(cx, cy, r){
  const p = [];
  for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k; p.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1)); }
  return p.join(' ');
}

/** One dumbbell seen from its end at an angle: back head, chrome handle, front head with the number. */
export function dumbbell(w, { size = 'm', active = false } = {}){
  const R = size === 'l' ? 40 : size === 's' ? 24 : 30;
  const W = R * 3.3, H = R * 2.3;
  const cx = R * 1.15, cy = H / 2 + R * 0.12;
  const bx = cx + R * 1.25, by = cy - R * 0.42;
  const fs = size === 'l' ? 34 : size === 's' ? 19 : 24;
  const num = fmtW(w);
  const f = num.length > 3 ? fs * 0.78 : fs;
  return raw(`<svg class="db-svg${active ? ' on' : ''}" viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" width="${W.toFixed(0)}" height="${H.toFixed(0)}" aria-hidden="true">
<polygon points="${hex(bx, by, R * 0.9)}" style="fill:var(--iron);opacity:.75;stroke:var(--ctrl);stroke-width:1.2"/>
<rect x="${cx}" y="${(cy + by) / 2 - R * 0.15}" width="${bx - cx}" height="${R * 0.3}" rx="${R * 0.1}" transform="rotate(${(Math.atan2(by - cy, bx - cx) * 180 / Math.PI).toFixed(1)} ${cx} ${(cy + by) / 2})" style="fill:var(--chrome)"/>
<polygon points="${hex(cx, cy, R)}" style="fill:var(--iron);stroke:var(--ctrl);stroke-width:1.2;stroke-opacity:.7"/>
<polygon points="${hex(cx, cy, R * 0.86)}" style="fill:none;stroke:rgba(255,255,255,.14);stroke-width:1.2"/>
<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" style="font-family:var(--display);font-weight:800;font-size:${f}px;fill:#F4F4F1">${esc(num)}</text>
</svg>`);
}

/* plate sizes (side view) */
const PLATE = { 45: [100, 15], 35: [88, 13], 25: [74, 12], 10: [56, 9], 5: [44, 7], 2.5: [36, 6] };
export const plateDims = p => PLATE[p] || [40, 7];

/** One sleeve seen from the side, plates heavy first from the collar outward. */
export function sleeve(plates, { big = false, removable = false } = {}){
  const H = 112, cy = H / 2, gap = 1.5;
  let x = 26;
  const parts = [];
  const total = plates.reduce((a, p) => a + plateDims(p)[1] + gap, 0);
  const W = Math.max(big ? 300 : 200, x + total + 40);
  // collar stop and sleeve
  parts.push(`<rect x="0" y="${cy - 9}" width="22" height="18" rx="2" style="fill:var(--chrome)"/>`);
  parts.push(`<rect x="22" y="${cy - 4}" width="${W - 22}" height="8" rx="3" style="fill:var(--chrome)"/>`);
  parts.push(`<rect x="18" y="${cy - 16}" width="6" height="32" rx="1.5" style="fill:var(--iron)"/>`);
  plates.forEach((p, i) => {
    const [h, w] = plateDims(p);
    const label = fmtW(p);
    const t = `<g ${removable ? `class="sl-plate" data-act="pick:unload" data-i="${i}" role="button" tabindex="0" aria-label="Remove a ${label} from each side"` : ''}>
<rect x="${x}" y="${cy - h / 2}" width="${w}" height="${h}" rx="3" style="fill:var(--iron);stroke:var(--ctrl);stroke-width:1"/>
<rect x="${x + 1}" y="${cy - h / 2 + 3}" width="${w - 2}" height="${h - 6}" rx="2" style="fill:none;stroke:rgba(255,255,255,.12);stroke-width:1"/>
</g>`;
    parts.push(t);
    x += w + gap;
  });
  return raw(`<svg class="sleeve-svg" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W * (big ? 1.2 : 1)}px" aria-hidden="${removable ? 'false' : 'true'}" role="${removable ? 'group' : 'presentation'}">${parts.join('')}</svg>`);
}

/** A loose plate face (loader buttons). */
export function plateFace(p){
  const label = fmtW(p);
  const r = { 45: 30, 35: 28, 25: 26, 10: 22, 5: 19, 2.5: 16 }[p] || 18;
  return raw(`<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
<circle cx="32" cy="32" r="${r}" style="fill:var(--iron);stroke:var(--ctrl);stroke-width:1.2"/>
<circle cx="32" cy="32" r="${r - 4}" style="fill:none;stroke:rgba(255,255,255,.14);stroke-width:1.2"/>
<circle cx="32" cy="32" r="4" style="fill:var(--chrome)"/>
<text x="32" y="${32 - r * 0.55}" text-anchor="middle" dominant-baseline="central" style="font-family:var(--display);font-weight:800;font-size:${r > 22 ? 15 : 13}px;fill:#F4F4F1">${label}</text>
</svg>`);
}
