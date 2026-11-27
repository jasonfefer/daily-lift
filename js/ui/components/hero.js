// Hero canvases: paint the 2D SVG first, then mount 3D from lift3d.js after first paint when supported.
// The handle lives on the [data-keep] element (el._handle) so it survives re-renders; main.js disposes it.
import { barbellSVG, barbellLabel, bottleSVG, updateBottleSVG, bottleLabel } from '../../lift2d.js';
import { reducedMotion, theme } from '../dom.js';
import * as feedback from '../feedback.js';

let lift3dP = null, m3d = null;
function load3d(){
  if (!lift3dP) lift3dP = import('../../lift3d.js').then(m => (m3d = m)).catch(() => null);
  return lift3dP;
}
/** Call inside the Finish tap so iOS lets the 3D thud play later. */
export function unlockAudio3d(){ try { m3d && m3d.unlockAudio && m3d.unlockAudio(); } catch {} }
const afterPaint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

function addCanvas(el){
  const c = document.createElement('canvas');
  c.className = 'hero-canvas';
  el.appendChild(c);
  return c;
}

/* ---------------- barbell ---------------- */
export function barbell(el, opts){
  if (el._handle) { el._handle.update(opts); return el._handle; }
  let o = { ...opts };
  let three = null, disposed = false, canvas = null;
  const svgBox = document.createElement('div');
  svgBox.className = 'hero-2d';
  el.appendChild(svgBox);
  const paint2d = slideDate => {
    const plates = o.hold && !slideDate ? (o.plates || []).filter(p => p.date !== o.hold) : o.plates;
    svgBox.innerHTML = barbellSVG({ ...o, plates, slideDate, label: o.label });
  };
  paint2d(null);

  const tapHandler = e => {
    const g = e.target.closest && e.target.closest('[data-date]');
    o.onPlateTap && o.onPlateTap(g ? g.getAttribute('data-date') : null);
  };
  svgBox.addEventListener('click', tapHandler);

  const h = {
    get is3d(){ return !!three; },
    update(next){
      o = { ...o, ...next };
      if (three) { try { three.update(strip(next)); } catch (err) { fallback(); } }
      else paint2d(null);
    },
    highlight(date){ three && three.highlight && three.highlight(date); },
    async celebrate(e){
      if (three) { try { await three.celebrate(e); o.hold = null; return; } catch { fallback(); } }
      o.hold = null;
      if (reducedMotion()) { paint2d(null); return; }
      paint2d(e.date);
      await new Promise(r => setTimeout(r, 560));
      if (e.sound) feedback.thud();
    },
    setTheme(t){ three && three.setTheme && three.setTheme(t); },
    pause(){ three && three.pause && three.pause(); },
    resume(){ three && three.resume && three.resume(); },
    dispose(){ disposed = true; if (three) { try { three.dispose(); } catch {} three = null; } },
  };
  el._handle = h;

  function fallback(){
    if (three) { try { three.dispose(); } catch {} three = null; }
    if (canvas) { canvas.remove(); canvas = null; }
    o.hold = null;
    svgBox.classList.remove('under'); paint2d(null);
  }

  (async () => {
    if (o.no3d) return;
    await afterPaint();
    const m = await load3d();
    if (!m || disposed || !m.supported || !m.supported()) return;
    canvas = addCanvas(el);
    try {
      three = m.mountBarbell(canvas, { ...strip(o), slowGuard: !window.__lift3dNoSlowGuard, theme: theme(), reducedMotion: reducedMotion(),
        onPlateTap: d => o.onPlateTap && o.onPlateTap(d), onFallback: () => { three = null; fallback(); } });
    } catch (err) { console.warn(err); fallback(); return; }
    await three.ready;
    if (!three || disposed) return;
    canvas.classList.add('in'); svgBox.classList.add('under');
    if (o.onReady) o.onReady(h);
  })();
  return h;
}

function strip(o){
  const r = {};
  for (const k of ['plates', 'ghosts', 'hasBreak', 'mode', 'hold']) if (k in o) r[k] = o[k];
  return r;
}

/* ---------------- bottle ---------------- */
export function bottle(el, opts){
  if (el._handle) { el._handle.update(opts); return el._handle; }
  let o = { ...opts };
  let three = null, disposed = false, canvas = null;
  const svgBox = document.createElement('div');
  svgBox.className = 'hero-2d';
  svgBox.innerHTML = bottleSVG(o);
  el.appendChild(svgBox);

  const h = {
    update(next){
      o = { ...o, ...next };
      if (three) { try { three.update({ count: o.count, goal: o.goal, pace: o.pace }); } catch { fallback(); } }
      updateBottleSVG(svgBox.firstElementChild, o);
    },
    setTheme(t){ three && three.setTheme && three.setTheme(t); },
    pause(){ three && three.pause && three.pause(); },
    resume(){ three && three.resume && three.resume(); },
    dispose(){ disposed = true; if (three) { try { three.dispose(); } catch {} three = null; } },
  };
  el._handle = h;
  function fallback(){
    if (three) { try { three.dispose(); } catch {} three = null; }
    if (canvas) { canvas.remove(); canvas = null; }
    svgBox.classList.remove('under');
  }
  (async () => {
    await afterPaint();
    const m = await load3d();
    if (!m || disposed || !m.supported || !m.supported() || !m.mountBottle) return;
    canvas = addCanvas(el);
    try {
      three = m.mountBottle(canvas, { slowGuard: !window.__lift3dNoSlowGuard, count: o.count, goal: o.goal, oz: o.oz, pace: o.pace, theme: theme(), reducedMotion: reducedMotion(), onFallback: () => { three = null; fallback(); } });
    } catch (err) { console.warn(err); fallback(); return; }
    await three.ready;
    if (!three || disposed) return;
    canvas.classList.add('in'); svgBox.classList.add('under');
  })();
  return h;
}
