// Trend chart (DESIGN_SPEC 4.10): step line of working weight per session, crisp 2D SVG.
// x = session index, y = weight. Up steps in --good, down steps in --muted, PR dots in --pr, reps above dots.
import { raw, fmtW, shortDate, esc } from '../dom.js';

export function trendChart(points, { w = 358, h = 180, fmt = fmtW } = {}){
  if (!points || !points.length) return '';
  const ws = points.map(p => p.w);
  const uniq = [...new Set(ws)].sort((a, b) => a - b);
  const padL = Math.max(40, 14 + 7.2 * Math.max(...uniq.map(v => String(fmt(v)).length))), padR = 22, padT = 28, padB = 26, inset = 14;
  let lo = uniq[0], hi = uniq[uniq.length - 1];
  if (hi === lo) { lo = lo - Math.max(5, lo * 0.1); hi = hi + Math.max(5, hi * 0.1); }
  const span = hi - lo; lo -= span * 0.15; hi += span * 0.15;
  const n = points.length;
  const x0 = padL + inset, x1 = w - padR - inset;
  const X = i => n === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * i / (n - 1);
  const Y = v => padT + (h - padT - padB) * (1 - (v - lo) / (hi - lo));
  // ticks on real values he lifted (max 3), so the axis never shows a weight he never used
  const ticks = uniq.length <= 3 ? uniq : [uniq[0], uniq[Math.floor((uniq.length - 1) / 2)], uniq[uniq.length - 1]];
  const parts = [];
  for (const t of ticks) {
    parts.push(`<line x1="${padL}" x2="${w - padR}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}" style="stroke:var(--line);stroke-width:1"/>`);
    parts.push(`<text x="${padL - 8}" y="${Y(t).toFixed(1)}" text-anchor="end" dominant-baseline="central" class="ax">${esc(fmt(t))}</text>`);
  }
  // step segments
  for (let i = 1; i < n; i++) {
    const a = points[i - 1], b = points[i];
    const x0 = X(i - 1), x1 = X(i), y0 = Y(a.w), y1 = Y(b.w);
    parts.push(`<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} H${x1.toFixed(1)}" style="stroke:var(--ink);stroke-width:2.5;fill:none"/>`);
    if (b.w !== a.w) {
      const col = (b.step ? b.step === 'up' : b.w > a.w) ? 'var(--good)' : 'var(--muted)';
      parts.push(`<path d="M${x1.toFixed(1)} ${y0.toFixed(1)} V${y1.toFixed(1)}" style="stroke:${col};stroke-width:3;fill:none;stroke-linecap:round"/>`);
    }
  }
  points.forEach((p, i) => {
    const x = X(i), y = Y(p.w);
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${p.pr ? 6 : 4.5}" style="fill:${p.pr ? 'var(--pr)' : 'var(--surface)'};stroke:${p.pr ? 'var(--pr)' : 'var(--ink)'};stroke-width:2.5"/>`);
    if (n <= 10 && p.r && p.r.length) {
      const anchor = n > 1 && i === n - 1 ? 'end' : n > 1 && i === 0 ? 'start' : 'middle';
      const dx = anchor === 'end' ? 6 : anchor === 'start' ? -6 : 0;
      parts.push(`<text x="${(x + dx).toFixed(1)}" y="${(y - 13).toFixed(1)}" text-anchor="${anchor}" class="rp">${esc(p.r.join(', '))}</text>`);
    }
  });
  const first = points[0], last = points[n - 1];
  parts.push(`<text x="${(X(0) - (n === 1 ? 0 : 6)).toFixed(1)}" y="${h - 6}" text-anchor="${n === 1 ? 'middle' : 'start'}" class="ax">${esc(shortDate(first.d))}</text>`);
  if (n > 1) parts.push(`<text x="${(X(n - 1) + 6).toFixed(1)}" y="${h - 6}" text-anchor="end" class="ax">${esc(shortDate(last.d))}</text>`);
  return raw(`<svg class="trend" viewBox="0 0 ${w} ${h}" width="100%" aria-hidden="true">${parts.join('')}</svg>`);
}

/** 64x20 sparkline for the exercise list. */
export function sparkline(vals){
  if (!vals || !vals.length) return '';
  const W = 64, H = 20;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { lo -= 1; hi += 1; }
  const n = vals.length;
  const X = i => n === 1 ? W / 2 : 2 + (W - 4) * i / (n - 1);
  const Y = v => 3 + (H - 6) * (1 - (v - lo) / (hi - lo));
  let d = `M${X(0).toFixed(1)} ${Y(vals[0]).toFixed(1)}`;
  for (let i = 1; i < n; i++) d += ` H${X(i).toFixed(1)} V${Y(vals[i]).toFixed(1)}`;
  if (n === 1) d = `M${(W / 2 - 10).toFixed(1)} ${Y(vals[0]).toFixed(1)} H${(W / 2 + 10).toFixed(1)}`;
  return raw(`<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="${d}" style="stroke:var(--ink);stroke-width:2;fill:none;stroke-linejoin:round;stroke-linecap:round"/><circle cx="${X(n - 1).toFixed(1)}" cy="${Y(vals[n - 1]).toFixed(1)}" r="2.6" style="fill:var(--ink)"/></svg>`);
}
