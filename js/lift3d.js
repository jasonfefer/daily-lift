// lift3d.js: the three 3D moments of Daily Lift (week barbell, scorecard slide-on, water bottle).
// Owns three.js. The rest of the app never imports three.
//
// API (DESIGN_SPEC 5.1.4), plus small documented extras:
//   supported()                    -> boolean. false if no WebGL, or the slow guard tripped earlier this session.
//   preload()                      -> Promise. Starts the three.js download early (optional).
//   unlockAudio()                  -> call inside the Finish tap handler so iOS lets the thud play later.
//   mountBarbell(canvas, opts)     -> BarbellHandle   (returns at once; three.js loads in the background)
//   mountBottle(canvas, opts)      -> BottleHandle
//
// Fallback contract (what the app must handle):
//   Pass opts.onFallback(reason) to either mount. It is called once, with reason 'load' (module or WebGL
//   failed), 'contextlost' (webglcontextlost) or 'slow' (median frame over 24 ms during the first
//   animation; called after that animation finishes, and supported() returns false for the rest of the
//   session). The same moment a 'lift3d:fallback' CustomEvent (detail: {reason}) bubbles from the canvas.
//   The handle has already disposed its WebGL resources when this fires: show the 2D SVG from lift2d.js
//   in the same box and drop the handle. Pending celebrate() promises resolve.
//
// Extras on the handles:
//   handle.ready        Promise, resolves after the first 3D frame is drawn (fade the canvas in over the SVG then).
//   barbell.highlight(date|null)   same as tapping a plate (day row buttons call this).
//   opts.hold (barbell)            date of a plate to keep off the bar until celebrate() slides it on
//                                  (scorecard: mount with today's plate in plates and hold: today).
//   celebrate(e).onBeat            optional e.onBeat(name) with 'seat' (plate seated), 'pr' (rim drawn), 'done'.
//   opts.slowGuard                 default true. Set false only for tests.
//   handle.info()                  renderer.info snapshot {triangles, calls, geometries, textures}.
// Canvas: the module sets touch-action: pan-y, role="img" and an aria-label (from lift2d.js labels) unless
// opts.label is given (string) or false (leave the attribute alone).

import { barbellLabel, bottleLabel } from './lift2d.js';

let THREE = null;
let loading = null;
function loadThree() {
  if (!loading) loading = import('../vendor/three.module.min.js').then(m => { THREE = m; return m; });
  return loading;
}
export function preload() { return loadThree().catch(() => null); }

const SLOW_KEY = 'dailyLift.3dSlow';
let _supported = null;

export function supported() {
  try { if (sessionStorage.getItem(SLOW_KEY) === '1') return false; } catch (e) { /* private mode */ }
  if (_supported !== null) return _supported;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    _supported = !!gl;
    const lose = gl && gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
  } catch (e) { _supported = false; }
  return _supported;
}

// ---------- audio (thud) ----------
let actx = null;
export function unlockAudio() {
  try {
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      actx = new AC();
    }
    if (actx.state === 'suspended') actx.resume();
  } catch (e) { /* no audio */ }
}
function thud() {
  unlockAudio();
  if (!actx) return;
  try {
    const t = actx.currentTime + 0.005;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(80, t);
    o.frequency.exponentialRampToValueAtTime(62, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(actx.destination);
    o.start(t); o.stop(t + 0.14);
  } catch (e) { /* ignore */ }
}

// ---------- helpers ----------
const now = () => (typeof window !== 'undefined' && window.__lift3dNow) ? window.__lift3dNow() : performance.now();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const D2R = Math.PI / 180;

function readTokens(fallbacks) {
  const cs = getComputedStyle(document.documentElement);
  const out = {};
  for (const k in fallbacks) {
    const v = cs.getPropertyValue('--' + k).trim();
    out[k] = /^#|^rgb|^hsl/.test(v) ? v : fallbacks[k];
  }
  return out;
}
const LIGHT = {
  push: '#C9342A', pull: '#1F56C3', pr: '#E9B100', water: '#066E83', chrome: '#C8CACD', iron: '#2A2B2E',
  ctrl: '#80848B', break: '#56616C', ink: '#16171A', bg: '#F2F2EF', surface: '#FFFFFF',
};
const DARK = {
  push: '#F0574B', pull: '#6B97F2', pr: '#F2C230', water: '#3BBAD3', chrome: '#9DA1A6', iron: '#3A3C40',
  ctrl: '#6A6E75', break: '#9AA8B6', ink: '#EEEEEA', bg: '#121314', surface: '#1C1D20',
};

// Lathe with hard edges between profile segments unless a point is marked smooth.
// polys: [{pts:[[r,y],...], smooth:[bool per point]}]. Index order is angle-major so drawRange sweeps around.
function lathe(polys, segs, vScale = 4) {
  const pos = [], nor = [], uv = [], idx = [], quads = [];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const nrm = a => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
  for (const poly of polys) {
    const P = poly.pts, sm = poly.smooth || [];
    const n = [];
    for (let j = 0; j < P.length - 1; j++) {
      const dr = P[j + 1][0] - P[j][0], dy = P[j + 1][1] - P[j][1];
      const L = Math.hypot(dr, dy) || 1;
      n.push([-dy / L, dr / L]);
    }
    let vAcc = 0;
    for (let j = 0; j < P.length - 1; j++) {
      const na = (sm[j] && j > 0) ? nrm(add(n[j - 1], n[j])) : n[j];
      const nb = (sm[j + 1] && j + 1 < P.length - 1) ? nrm(add(n[j], n[j + 1])) : n[j];
      const segLen = Math.hypot(P[j + 1][0] - P[j][0], P[j + 1][1] - P[j][1]);
      const base = pos.length / 3;
      for (let i = 0; i <= segs; i++) {
        const f = i / segs, ph = f * Math.PI * 2, s = Math.sin(ph), c = Math.cos(ph);
        pos.push(P[j][0] * s, P[j][1], P[j][0] * c); nor.push(na[0] * s, na[1], na[0] * c); uv.push(f, vAcc * vScale);
        pos.push(P[j + 1][0] * s, P[j + 1][1], P[j + 1][0] * c); nor.push(nb[0] * s, nb[1], nb[0] * c); uv.push(f, (vAcc + segLen) * vScale);
      }
      vAcc += segLen;
      quads.push(base);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (const b of quads) {
      const a0 = b + i * 2, b0 = a0 + 1, a1 = a0 + 2, b1 = a0 + 3;
      idx.push(a0, b0, a1, b0, b1, a1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.userData.bandsPerStep = quads.length;
  g.userData.segs = segs;
  return g;
}

// quarter arc points from angle a0 to a1 (radians) around center c with radius rad
function arc(c, rad, a0, a1, steps) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const a = lerp(a0, a1, i / steps);
    out.push([c[0] + rad * Math.cos(a), c[1] + rad * Math.sin(a)]);
  }
  return out;
}
function poly(pts, smoothIdx = []) {
  const smooth = pts.map((_, i) => smoothIdx.includes(i));
  return { pts, smooth };
}
function polySmooth(pts) { return { pts, smooth: pts.map(() => true) }; }

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeEnv(dark) {
  const t = canvasTex(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    if (!dark) {
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, '#e6e7e8'); g.addColorStop(0.47, '#b9bbbe');
      g.addColorStop(0.5, '#6c6f74'); g.addColorStop(0.56, '#8d9094'); g.addColorStop(1, '#3b3d40');
    } else {
      g.addColorStop(0, '#d8d9db'); g.addColorStop(0.3, '#a9abae'); g.addColorStop(0.47, '#75787c');
      g.addColorStop(0.5, '#34363a'); g.addColorStop(0.56, '#4a4c50'); g.addColorStop(1, '#16171a');
    }
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // softboxes: one big key above front-left, one strip right, one low rim strip behind
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 1; ctx.fillRect(w * 0.30, h * 0.12, w * 0.16, h * 0.20);
    ctx.globalAlpha = 0.85; ctx.fillRect(w * 0.62, h * 0.20, w * 0.06, h * 0.22);
    ctx.globalAlpha = 0.55; ctx.fillRect(w * 0.0, h * 0.36, w * 0.12, h * 0.06); ctx.fillRect(w * 0.88, h * 0.36, w * 0.12, h * 0.06);
    ctx.globalAlpha = 1;
  });
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

function noiseTex(size, amp) {
  const t = canvasTex(size, size, (ctx, w, h) => {
    const im = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = 128 + (Math.random() - 0.5) * amp;
      im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function knurlTex() {
  const t = canvasTex(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#202020'; ctx.lineWidth = 3;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath(); ctx.moveTo(k * w, 0); ctx.lineTo(k * w + w, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k * w + w, 0); ctx.lineTo(k * w, h); ctx.stroke();
    }
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function glowTex() {
  return canvasTex(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.fillRect(w / 2 - 0.75, 4, 1.5, h - 8); ctx.fillRect(4, h / 2 - 0.75, w - 8, 1.5);
  });
}

// ---------- shared stage ----------
class Stage {
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.opts = opts;
    this.dead = false;
    this.paused = false;
    this.raf = 0;
    this.anims = new Set();
    this.frameTimes = [];
    this.slowChecked = opts.slowGuard === false;
    this.slowTripped = false;
    this.lastTick = 0;
    this.lastActive = false;
    this.disposables = [];

    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setClearColor(0x000000, 0);
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);

    this._onLost = e => { e.preventDefault(); this.fallback('contextlost'); };
    canvas.addEventListener('webglcontextlost', this._onLost, false);
    canvas.style.touchAction = 'pan-y';
    this._tick = this._tick.bind(this);
    this.size = [0, 0];
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas);
    }
    // Draw one fresh frame whenever the canvas comes into view (first paint below the fold, back from
    // another view, page restored). One frame per transition, nothing while idle.
    if (typeof IntersectionObserver !== 'undefined') {
      this.io = new IntersectionObserver(entries => {
        const e = entries[entries.length - 1];
        const vis = !!(e && e.isIntersecting);
        if (vis && !this.inView) { this.inView = true; this.resize(); this.invalidate(); }
        else if (!vis) this.inView = false;
      }, { threshold: 0 });
      this.io.observe(canvas);
    }
  }

  track(o) { this.disposables.push(o); return o; }

  resize() {
    if (this.dead) return;
    // Only trust the laid-out CSS box. Not laid out yet (display:none, detached): wait for the observer.
    const w = Math.round(this.canvas.clientWidth);
    const h = Math.round(this.canvas.clientHeight);
    if (w < 2 || h < 2) return;
    if (w === this.size[0] && h === this.size[1]) return;
    this.size = [w, h];
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.onResize && this.onResize();
    this.invalidate();
  }

  invalidate() {
    if (this.raf || this.dead || this.paused) return;
    this.raf = requestAnimationFrame(this._tick);
  }

  // fn(p, elapsedMs) runs every frame for dur ms; p in 0..1. Resolves when done.
  animate(dur, fn) {
    return new Promise(resolve => {
      const a = { t0: null, dur, fn, resolve };
      this.anims.add(a);
      this.invalidate();
    });
  }

  finishAnims() {
    for (const a of [...this.anims]) {
      this.anims.delete(a);
      try { a.fn(1, a.dur); } catch (e) { /* */ }
      a.resolve();
    }
  }

  _tick() {
    this.raf = 0;
    if (this.dead || this.paused) return;
    if (!this.size[0]) { this.resize(); if (!this.size[0]) return; } // no layout yet: the observers call back
    const t = now();
    let active = false;
    for (const a of [...this.anims]) {
      if (a.t0 === null) a.t0 = t;
      const el = t - a.t0;
      const p = a.dur > 0 ? clamp(el / a.dur, 0, 1) : 1;
      a.fn(p, el);
      if (p >= 1) { this.anims.delete(a); a.resolve(); } else active = true;
    }
    if (this.dragging) active = true;
    this.beforeRender && this.beforeRender(t);
    this.renderer.render(this.scene, this.camera);
    if (!this.firstFrameDone) { this.firstFrameDone = true; this._readyResolve && this._readyResolve(); }

    // slow guard: median of the first 30 animated frame intervals. A device so slow that the first
    // animation ends before 30 frames is judged on the frames it managed (at least 6).
    if (!this.slowChecked && this.lastActive) {
      this.frameTimes.push(performance.now() - this.lastTick);
      if (this.frameTimes.length >= 30 || (!active && this.frameTimes.length >= 6)) {
        this.slowChecked = true;
        const s = [...this.frameTimes].sort((a, b) => a - b);
        const med = s[Math.floor(s.length / 2)];
        if (med > 24) {
          this.slowTripped = true;
          try { sessionStorage.setItem(SLOW_KEY, '1'); } catch (e) { /* */ }
        }
      }
    }
    this.lastTick = performance.now();
    this.lastActive = active;

    if (active) this.raf = requestAnimationFrame(this._tick);
    else if (this.slowTripped) this.fallback('slow');
  }

  pause() {
    this.paused = true;
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    this.finishAnims();
  }
  resume() { this.paused = false; this.size = [0, 0]; this.resize(); this.invalidate(); }

  fallback(reason) {
    if (this.dead) return;
    const cb = this.opts.onFallback;
    this.dispose();
    try { this.canvas.dispatchEvent(new CustomEvent('lift3d:fallback', { bubbles: true, detail: { reason } })); } catch (e) { /* */ }
    if (typeof cb === 'function') { try { cb(reason); } catch (e) { console.error(e); } }
  }

  info() {
    const i = this.renderer.info;
    return { triangles: i.render.triangles, calls: i.render.calls, geometries: i.memory.geometries, textures: i.memory.textures };
  }

  dispose() {
    if (this.dead) return;
    this.dead = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const a of [...this.anims]) a.resolve();
    this.anims.clear();
    this.ro && this.ro.disconnect();
    this.io && this.io.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this._onLost);
    this.detach && this.detach();
    this.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
    });
    for (const d of this.disposables) { try { d.dispose(); } catch (e) { /* */ } }
    if (this.scene.environment) this.scene.environment.dispose();
    this.renderer.dispose();
    try { const gl = this.renderer.getContext(); if (gl && !gl.isContextLost()) this.renderer.forceContextLoss(); } catch (e) { /* */ }
  }

  setLabel(text) {
    const l = this.opts.label;
    if (l === false) return;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', typeof l === 'string' ? l : text);
  }

  // distance that fits points (world) into the frame for a pose
  fitDistance(target, az, el, pts, mx = 0.06, my = 0.08) {
    const cam = this.camera;
    const v = new THREE.Vector3();
    let lo = 0.5, hi = 60;
    for (let it = 0; it < 28; it++) {
      const d = (lo + hi) / 2;
      this.placeCamera(target, d, az, el);
      cam.updateMatrixWorld();
      let ok = true;
      for (const p of pts) {
        v.set(p[0], p[1], p[2]).project(cam);
        if (Math.abs(v.x) > 1 - mx || Math.abs(v.y) > 1 - my || v.z > 1) { ok = false; break; }
      }
      if (ok) hi = d; else lo = d;
    }
    return hi;
  }

  placeCamera(target, dist, az, el) {
    const c = this.camera;
    c.position.set(
      target[0] + dist * Math.sin(az) * Math.cos(el),
      target[1] + dist * Math.sin(el),
      target[2] + dist * Math.cos(az) * Math.cos(el)
    );
    c.lookAt(target[0], target[1], target[2]);
    c.updateProjectionMatrix();
  }
}

// ---------- barbell ----------
const B = {
  shaftHalf: 0.62, flangeLen: 0.05, sleeveLen: 0.95,
  rShaft: 0.034, rSleeve: 0.055, rFlange: 0.088,
  T: 0.12, gap: 0.004,
  rLong: 0.5, rShort: 0.41,
  spacerT: 0.036, rSpacer: 0.29,
  collarL: 0.07, rCollar: 0.092,
  segs: 40,
};
B.end = B.shaftHalf + B.flangeLen + B.sleeveLen;
B.sleeve0 = B.shaftHalf + B.flangeLen;
const MAX_SIDE = 7;

// The PR rim is a ring on each face plus the face half of the rounded corner, like the colored ring on a
// competition plate. The edge itself stays plate colored, so edge-on it reads as two thin yellow lines
// at the corners, never as an extra yellow plate.
function plateProfiles(R) {
  const h = B.T / 2, rIn = 0.128, rec = 0.011, ch = 0.022;
  const r0 = R * 0.875;
  const cF = [R - ch, h - ch], cB = [R - ch, -(h - ch)];
  const sm = pts => ({ pts, smooth: pts.map((_, i) => i > 0 && i < pts.length - 1) });
  const rimF = [[r0, h], [R - ch, h], ...arc(cF, ch, Math.PI / 2, Math.PI / 4, 2).slice(1)];
  const edge = [...arc(cF, ch, Math.PI / 4, 0, 2), ...arc(cB, ch, 0, -Math.PI / 4, 2)];
  const rimB = [...arc(cB, ch, -Math.PI / 4, -Math.PI / 2, 2), [r0, -h]];
  const body = [
    poly([[rIn, h - rec], [R * 0.66, h - rec], [R * 0.70, h], [r0, h]]),
    sm(edge),
    poly([[r0, -h], [R * 0.70, -h], [R * 0.66, -(h - rec)], [rIn, -(h - rec)]]),
  ];
  const rim = [sm(rimF), sm(rimB)];
  return { body, rim };
}

function hubProfile() {
  const h = B.T / 2;
  return [
    poly([[0.058, h + 0.003], [0.07, h + 0.008], [0.116, h + 0.008], [0.13, h - 0.002], [0.13, h - 0.014]]),
    poly([[0.13, -(h - 0.014)], [0.13, -(h - 0.002)], [0.116, -(h + 0.008)], [0.07, -(h + 0.008)], [0.058, -(h + 0.003)]]),
    poly([[0.058, -(h + 0.003)], [0.058, h + 0.003]]),
  ];
}

function barProfile() {
  const { rShaft: rb, rSleeve: rs, rFlange: rf, shaftHalf: sh, flangeLen: fl, end: E } = B;
  const half = [
    [0, E], [rs - 0.016, E], [rs - 0.006, E - 0.006], [rs - 0.006, E - 0.03], [rs, E - 0.034],
    [rs, E - 0.30], [rs - 0.003, E - 0.303], [rs - 0.003, E - 0.312], [rs, E - 0.315],
    [rs, sh + fl], [rf - 0.012, sh + fl], [rf, sh + fl - 0.012], [rf, sh + 0.012], [rf - 0.012, sh],
    [rb + 0.008, sh], [rb, sh - 0.008],
  ];
  const pts = [...half, ...half.slice().reverse().map(p => [p[0], -p[1]])];
  return [poly(pts)];
}

function collarProfile() {
  const h = B.collarL / 2, r = B.rCollar, ri = B.rSleeve + 0.002;
  return [poly([[ri, h], [r - 0.01, h], [r, h - 0.01], [r, 0.01], [r - 0.004, 0.006], [r - 0.004, -0.006], [r, -0.01], [r, -(h - 0.01)], [r - 0.01, -h], [ri, -h]])];
}

function spacerProfile() {
  const h = B.spacerT / 2, R = B.rSpacer;
  return [poly([[B.rSleeve + 0.003, h], [R - 0.01, h], [R, h - 0.01], [R, -(h - 0.01)], [R - 0.01, -h], [B.rSleeve + 0.003, -h]])];
}

class BarbellScene extends Stage {
  constructor(canvas, opts) {
    super(canvas, opts);
    this.state = { yawOff: 0, pitchOff: 0, highlight: null, ghostAlpha: 1, held: opts.hold || null, heldOffset: 0, collarOffset: 0, collarAlpha: 1, sweep: -1, glint: -1 };
    this.camPose = null; // override during celebrate
    this.build();
    this.applyTheme();
    this.resize();
    this.setLabel(barbellLabel(opts));
    this.attach();
    this.invalidate();
  }

  build() {
    const s = this.scene;
    const M = (o) => this.track(o);
    this.bumpTex = M(noiseTex(128, 70)); this.bumpTex.repeat.set(10, 1);
    this.knurl = M(knurlTex()); this.knurl.repeat.set(40, 1);
    this.glow = M(glowTex());

    this.mats = {
      rubber: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0, bumpMap: this.bumpTex, bumpScale: 0.35, envMapIntensity: 0.55 }),
      hub: new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.9 }),
      bar: new THREE.MeshStandardMaterial({ roughness: 0.12, metalness: 1 }),
      knurl: new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.85, bumpMap: this.knurl, bumpScale: 2 }),
      collar: new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.55 }),
      spacer: new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.1 }),
      ghost: new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, transparent: true, opacity: 0.08, depthWrite: false }),
      ghostToday: new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false }),
      ghostRing: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false }),
      outline: new THREE.MeshBasicMaterial({}),
      sweep: new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      shadow: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0x000000 }),
      glint: new THREE.SpriteMaterial({ map: this.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, opacity: 0 }),
    };

    const L = plateProfiles(B.rLong), S = plateProfiles(B.rShort);
    this.geo = {
      bodyL: lathe(L.body, B.segs), bodyS: lathe(S.body, B.segs),
      rimL: lathe(L.rim, B.segs), rimS: lathe(S.rim, B.segs),
      hub: lathe(hubProfile(), 24),
      bar: lathe(barProfile(), 28),
      collar: lathe(collarProfile(), 28),
      spacer: lathe(spacerProfile(), B.segs),
      knurl: new THREE.CylinderGeometry(B.rShaft + 0.0012, B.rShaft + 0.0012, 1, 24, 1, true),
      ringL: new THREE.TorusGeometry(B.rLong - 0.012, 0.0055, 4, 56),
      ringS: new THREE.TorusGeometry(B.rShort - 0.012, 0.0055, 4, 48),
      outline: new THREE.TorusGeometry(1, 0.014, 4, 56),
    };
    // knurl cylinder: axis Y -> X, uv repeat around and along
    const g = this.geo;
    const IM = (geo, mat, n, colors) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (colors) m.setColorAt(0, new THREE.Color(1, 1, 1));
      m.count = 0; m.frustumCulled = false;
      s.add(m); return m;
    };
    const N = MAX_SIDE * 2;
    this.m = {
      bodyL: IM(g.bodyL, this.mats.rubber, N, true), bodyS: IM(g.bodyS, this.mats.rubber, N, true),
      rimL: IM(g.rimL, this.mats.rubber, N, true), rimS: IM(g.rimS, this.mats.rubber, N, true),
      hub: IM(g.hub, this.mats.hub, N),
      ghostL: IM(g.bodyL, this.mats.ghost, N), ghostS: IM(g.bodyS, this.mats.ghost, N),
      ghostRimL: IM(g.rimL, this.mats.ghost, N), ghostRimS: IM(g.rimS, this.mats.ghost, N),
      todayL: IM(g.bodyL, this.mats.ghostToday, 2), todayS: IM(g.bodyS, this.mats.ghostToday, 2),
      todayRimL: IM(g.rimL, this.mats.ghostToday, 2), todayRimS: IM(g.rimS, this.mats.ghostToday, 2),
      ringL: IM(g.ringL, this.mats.ghostRing, N * 2), ringS: IM(g.ringS, this.mats.ghostRing, N * 2),
      collar: IM(g.collar, this.mats.collar, 2),
      spacer: IM(g.spacer, this.mats.spacer, 2),
      knurl: IM(g.knurl, this.mats.knurl, 2),
      outline: IM(g.outline, this.mats.outline, 4),
    };
    // ghost rims share the body ghost look; merge their counts with faces
    this.bar = new THREE.Mesh(g.bar, this.mats.bar);
    this.bar.rotation.z = -Math.PI / 2;
    s.add(this.bar);

    // own copies so drawRange never touches the instanced rims
    g.sweepL = g.rimL.clone(); g.sweepL.userData = { ...g.rimL.userData };
    g.sweepS = g.rimS.clone(); g.sweepS.userData = { ...g.rimS.userData };
    g.sweepL2 = g.sweepL.clone(); g.sweepL2.userData = { ...g.rimL.userData };
    g.sweepS2 = g.sweepS.clone(); g.sweepS2.userData = { ...g.rimS.userData };
    for (const k in g) this.track(g[k]);
    this.sweep = [new THREE.Mesh(g.sweepL, this.mats.sweep), new THREE.Mesh(g.sweepL2, this.mats.sweep)];
    for (const sw of this.sweep) { sw.visible = false; sw.frustumCulled = false; s.add(sw); }

    this.glints = [new THREE.Sprite(this.mats.glint), new THREE.Sprite(this.mats.glint)];
    for (const gl of this.glints) { gl.visible = false; gl.scale.set(0.2, 0.2, 1); gl.renderOrder = 10; s.add(gl); }

    // contact shadow
    this.shadowCanvas = document.createElement('canvas');
    this.shadowCanvas.width = 512; this.shadowCanvas.height = 160;
    this.shadowTex = this.track(new THREE.CanvasTexture(this.shadowCanvas));
    this.mats.shadow.map = this.shadowTex;
    this.shadowW = 4.6; this.shadowD = 1.44;
    const sg = new THREE.PlaneGeometry(this.shadowW, this.shadowD);
    sg.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(sg, this.mats.shadow);
    this.shadow.renderOrder = -1;
    s.add(this.shadow);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8780, 1.2);
    this.key = new THREE.DirectionalLight(0xffffff, 2.4);
    this.key.position.set(-2.5, 4.5, 3.5);
    s.add(this.hemi, this.key);

    this.layout();
  }

  applyTheme() {
    const dark = this.opts.theme === 'dark';
    const tk = readTokens(dark ? DARK : LIGHT);
    this.tk = tk;
    const C = v => new THREE.Color(v);
    this.colors = { push: C(tk.push), pull: C(tk.pull), pr: C(tk.pr) };
    this.mats.hub.color = C(tk.chrome);
    this.mats.bar.color = C(tk.chrome);
    this.mats.knurl.color = C(tk.chrome).multiplyScalar(0.5);
    this.mats.collar.color = C(tk.iron);
    this.mats.spacer.color = C(tk.break);
    this.mats.ghost.color = C(tk.ctrl);
    this.mats.ghostToday.color = C(tk.ctrl);
    this.mats.ghostRing.color = C(tk.ctrl);
    this.mats.outline.color = C(tk.ink);
    this.mats.sweep.color = C(tk.pr);
    this.mats.rubber.roughness = dark ? 0.72 : 0.78;
    this.hemi.intensity = dark ? 1.1 : 0.95;
    this.hemi.groundColor = C(dark ? '#4a4c50' : '#7d7a73');
    this.key.intensity = dark ? 3.0 : 2.9;
    this.shadowStrength = dark ? 0.85 : 0.5;
    this.mats.rubber.envMapIntensity = dark ? 0.35 : 0.55;
    this.mats.bar.envMapIntensity = dark ? 0.8 : 1;
    this.mats.hub.envMapIntensity = dark ? 0.8 : 1;
    if (this.scene.environment) this.scene.environment.dispose();
    this.scene.environment = makeEnv(false);
    this.compose();
    this.invalidate();
  }

  // compute slot positions (right sleeve, x of plate center), from the flange outward
  layout() {
    const o = this.opts;
    const plates = (o.plates || []).slice(0, MAX_SIDE);
    const ghosts = (o.ghosts || []).slice(0, Math.max(0, MAX_SIDE - plates.length));
    const held = this.state.held;
    const build = (includeHeld) => {
      const items = [];
      let x = B.sleeve0 + B.gap;
      for (const p of plates) {
        if (!includeHeld && p.date === held) continue;
        items.push({ k: 'plate', p, x: x + B.T / 2, R: p.long ? B.rLong : B.rShort });
        x += B.T + B.gap;
      }
      if (o.hasBreak) { items.push({ k: 'spacer', x: x + B.spacerT / 2 }); x += B.spacerT + B.gap; }
      items.push({ k: 'collar', x: x + B.collarL / 2 }); x += B.collarL + B.gap * 3;
      for (const g of ghosts) {
        if (x + B.T > B.end + 0.001) break;
        items.push({ k: 'ghost', g, x: x + B.T / 2, R: g.long ? B.rLong : B.rShort });
        x += B.T + B.gap;
      }
      return items;
    };
    this.itemsFinal = build(true);
    this.itemsHeld = build(false);
    let maxR = 0;
    for (const it of this.itemsFinal) if (it.R) maxR = Math.max(maxR, it.R);
    this.floorY = -(maxR || B.rLong);
    this.shadow.position.y = this.floorY - 0.001;
  }

  // write instance matrices from layout + animation state
  compose() {
    const st = this.state;
    const items = st.held && !this.celebrating ? this.itemsHeld : this.itemsFinal;
    const m = this.m;
    for (const k in m) m[k].count = 0;
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), qRing = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
    qRing.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    const put = (mesh, x, y, quat = q, s = 1, color = null) => {
      const i = mesh.count++;
      p.set(x, y, 0); sc.set(s, s, s);
      mat.compose(p, quat, sc);
      mesh.setMatrixAt(i, mat);
      if (color) mesh.setColorAt(i, color);
      return i;
    };
    this.pick = new Map(); // mesh -> [dates by instance]
    const pickAdd = (mesh, i, date) => { if (!this.pick.has(mesh)) this.pick.set(mesh, []); this.pick.get(mesh)[i] = date; };
    const shadowItems = [];
    const ghostOn = st.ghostAlpha > 0.01;
    for (const it of items) {
      for (const side of [1, -1]) {
        if (it.k === 'plate') {
          const pl = it.p;
          let x = it.x;
          const isHeld = this.celebrating && pl.date === st.held;
          if (isHeld) { if (st.heldOffset > 50) continue; x += st.heldOffset; }
          const raise = st.highlight === pl.date ? 0.04 : 0;
          const L = it.R === B.rLong;
          const col = pl.type === 'B' ? this.colors.pull : this.colors.push;
          const prShow = pl.pr && !(isHeld && st.sweep < 1);
          const i = put(L ? m.bodyL : m.bodyS, side * x, raise, q, 1, col);
          pickAdd(L ? m.bodyL : m.bodyS, i, pl.date);
          const j = put(L ? m.rimL : m.rimS, side * x, raise, q, 1, prShow ? this.colors.pr : col);
          pickAdd(L ? m.rimL : m.rimS, j, pl.date);
          put(m.hub, side * x, raise);
          if (raise) {
            for (const f of [-1, 1]) put(m.outline, side * x + f * (B.T / 2 + 0.002), raise, qRing, it.R - 0.004);
          }
          shadowItems.push({ x: side * x, R: it.R, a: 1, lift: raise });
          if (isHeld && st.sweep >= 0 && st.sweep < 1) {
            const sw = this.sweep[side > 0 ? 0 : 1];
            sw.geometry = side > 0 ? (L ? this.geo.sweepL : this.geo.sweepS) : (L ? this.geo.sweepL2 : this.geo.sweepS2);
            sw.visible = true;
            sw.position.set(side * x, raise, 0);
            sw.rotation.set(0, 0, -Math.PI / 2);
            sw.scale.set(1.004, 1.02, 1.004);
            const steps = Math.floor(st.sweep * B.segs);
            sw.geometry.setDrawRange(0, 0);
            sw.userData.count = steps * sw.geometry.userData.bandsPerStep * 6;
          }
        } else if (it.k === 'spacer') {
          put(m.spacer, side * it.x, 0);
        } else if (it.k === 'collar') {
          const x = it.x + (this.celebrating ? st.collarOffset : 0);
          if (this.celebrating && st.collarAlpha <= 0.01) continue;
          put(m.collar, side * x, 0);
        } else if (it.k === 'ghost' && ghostOn) {
          const L = it.R === B.rLong;
          const raise = st.highlight === it.g.date ? 0.04 : 0;
          const face = it.g.today ? (L ? m.todayL : m.todayS) : (L ? m.ghostL : m.ghostS);
          const i = put(face, side * it.x, raise);
          pickAdd(face, i, it.g.date);
          if (it.g.today) put(L ? m.todayRimL : m.todayRimS, side * it.x, raise);
          else put(L ? m.ghostRimL : m.ghostRimS, side * it.x, raise);
          for (const f of [-1, 1]) put(L ? m.ringL : m.ringS, side * it.x + f * (B.T / 2 - 0.004), raise, qRing);
          if (raise) for (const f of [-1, 1]) put(m.outline, side * it.x + f * (B.T / 2 + 0.002), raise, qRing, it.R - 0.004);
          shadowItems.push({ x: side * it.x, R: it.R, a: 0.18 * st.ghostAlpha, lift: raise });
        }
      }
    }
    // knurl bands
    const kq = q;
    for (const side of [1, -1]) {
      const a = 0.1, b = 0.5;
      p.set(side * (a + b) / 2, 0, 0); sc.set(1, b - a, 1);
      mat.compose(p, kq, sc);
      m.knurl.setMatrixAt(m.knurl.count++, mat);
    }
    if (!(st.sweep >= 0 && st.sweep < 1)) for (const sw of this.sweep) sw.visible = false;
    for (const k in m) {
      m[k].visible = m[k].count > 0;
      m[k].instanceMatrix.needsUpdate = true;
      if (m[k].instanceColor) m[k].instanceColor.needsUpdate = true;
    }
    // ghost opacity during celebrate
    this.mats.ghost.opacity = 0.08 * st.ghostAlpha;
    this.mats.ghostToday.opacity = 0.16 * st.ghostAlpha;
    this.mats.ghostRing.opacity = 0.6 * st.ghostAlpha;
    const ca = this.celebrating ? st.collarAlpha : 1;
    this.mats.collar.transparent = ca < 1;
    this.mats.collar.opacity = ca;
    this.paintShadow(shadowItems);
  }

  paintShadow(items) {
    const c = this.shadowCanvas, ctx = c.getContext('2d');
    const W = c.width, H = c.height, sx = W / this.shadowW, sz = H / this.shadowD;
    ctx.clearRect(0, 0, W, H);
    const blob = (x, w, d, a) => {
      const cx = W / 2 + x * sx, cy = H / 2;
      ctx.save();
      ctx.translate(cx, cy); ctx.scale(w * sx, d * sz);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.55, `rgba(0,0,0,${a * 0.45})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };
    const k = this.shadowStrength || 0.5;
    blob(0, 2.0, 0.22, 0.10 * k); // whole bar, ambient
    for (const it of items) {
      const gapToFloor = (-it.R + it.lift) - this.floorY;
      const soft = clamp(gapToFloor * 4, 0, 1);
      blob(it.x, B.T * 1.4 + 0.08 + soft * 0.12, it.R * 0.55 + soft * 0.1, it.a * k * (0.75 - soft * 0.45));
    }
    this.shadowTex.needsUpdate = true;
  }

  restPose() {
    const score = this.opts.mode === 'score';
    const az = (score ? 22 : 18) * D2R, el = (score ? 16 : 20) * D2R;
    const target = [0, this.floorY * 0.5 + 0.25, 0];
    const fy = this.floorY;
    const pts = [];
    // plate discs at both ends of each sleeve, sampled around the rim, plus the floor line
    for (const x of [-B.end, -B.sleeve0, B.sleeve0, B.end]) {
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; pts.push([x, Math.max(fy, Math.sin(a) * 0.5), Math.cos(a) * 0.5]); }
    }
    pts.push([-B.end - 0.02, 0, 0], [B.end + 0.02, 0, 0]);
    const key = this.size.join('x') + ':' + fy + ':' + this.opts.mode;
    if (this._restKey !== key) {
      this._restKey = key;
      this._restDist = this.fitDistance(target, az, el, pts, 0.025, 0.05);
    }
    return { target, dist: this._restDist, az, el };
  }

  closePose() {
    const az = 42 * D2R, el = 12 * D2R;
    const target = [B.sleeve0 + B.sleeveLen * 0.5, 0, 0];
    const pts = [];
    for (const x of [B.sleeve0 - 0.05, B.end + 0.04]) for (const y of [this.floorY - 0.04, 0.5]) for (const z of [-0.5, 0.5]) pts.push([x, y, z]);
    // about 8% headroom below the plate and some above
    const d = this.fitDistance(target, az, el, pts, 0.05, 0.16);
    return { target, dist: d, az, el };
  }

  onResize() { this._restKey = null; }

  beforeRender() {
    const st = this.state;
    let pose = this.camPose || this.restPose();
    this.placeCamera(pose.target, pose.dist, pose.az + st.yawOff * D2R, clamp(pose.el + st.pitchOff * D2R, 2 * D2R, 40 * D2R));
    for (const sw of this.sweep) if (sw.visible) sw.geometry.setDrawRange(0, sw.userData.count || 0);
  }

  // ---- interaction ----
  attach() {
    const cv = this.canvas;
    let st = null;
    this._down = e => {
      if (e.button > 0) return;
      st = { id: e.pointerId, x: e.clientX, y: e.clientY, t: now(), decided: false, claimed: false, yaw0: this.state.yawOff, pitch0: this.state.pitchOff };
    };
    this._move = e => {
      if (!st || e.pointerId !== st.id) return;
      const dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (!st.decided) {
        if (Math.hypot(dx, dy) < 8) return;
        st.decided = true;
        if (Math.abs(dx) > Math.abs(dy) && !this.celebrating) {
          st.claimed = true;
          this.dragging = true;
          if (this.springAnim) { this.anims.delete(this.springAnim); this.springAnim = null; }
          st.yaw0 = this.state.yawOff; st.pitch0 = this.state.pitchOff;
          st.x = e.clientX; st.y = e.clientY;
          try { cv.setPointerCapture(e.pointerId); } catch (er) { /* */ }
        } else { st = null; return; }
      }
      if (st.claimed) {
        e.preventDefault();
        const ddx = e.clientX - st.x, ddy = e.clientY - st.y;
        this.state.yawOff = clamp(st.yaw0 - ddx * 0.32, -40, 40);
        this.state.pitchOff = clamp(st.pitch0 + ddy * 0.22, -15, 15);
        this.invalidate();
      }
    };
    this._up = e => {
      if (!st || e.pointerId !== st.id) return;
      if (st.claimed) { this.dragging = false; this.springBack(); }
      else if (!st.decided && now() - st.t < 600) this.tapAt(e.clientX, e.clientY);
      st = null;
    };
    this._cancel = e => {
      if (st && st.claimed) { this.dragging = false; this.springBack(); }
      st = null;
    };
    cv.addEventListener('pointerdown', this._down);
    cv.addEventListener('pointermove', this._move, { passive: false });
    cv.addEventListener('pointerup', this._up);
    cv.addEventListener('pointercancel', this._cancel);
    this.detach = () => {
      cv.removeEventListener('pointerdown', this._down);
      cv.removeEventListener('pointermove', this._move);
      cv.removeEventListener('pointerup', this._up);
      cv.removeEventListener('pointercancel', this._cancel);
      clearTimeout(this.hlTimer);
    };
  }

  springBack() {
    const y0 = this.state.yawOff, p0 = this.state.pitchOff;
    if (this.opts.reducedMotion) { this.state.yawOff = 0; this.state.pitchOff = 0; this.invalidate(); return; }
    const w = 12; // critically damped, settles in about 500 ms
    const a = { t0: null, dur: 600, resolve: () => {}, fn: (p, el) => {
      const t = el / 1000, k = (1 + w * t) * Math.exp(-w * t);
      this.state.yawOff = p >= 1 ? 0 : y0 * k;
      this.state.pitchOff = p >= 1 ? 0 : p0 * k;
      if (p >= 1) this.springAnim = null;
    } };
    this.springAnim = a;
    this.anims.add(a);
    this.invalidate();
  }

  tapAt(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, this.camera);
    const meshes = [...this.pick.keys()].filter(m => m.visible);
    const hits = rc.intersectObjects(meshes, false);
    let date = null;
    for (const h of hits) {
      const list = this.pick.get(h.object);
      if (list && h.instanceId != null && list[h.instanceId]) { date = list[h.instanceId]; break; }
    }
    this.highlight(date);
    if (typeof this.opts.onPlateTap === 'function') this.opts.onPlateTap(date);
  }

  highlight(date) {
    clearTimeout(this.hlTimer);
    this.state.highlight = date || null;
    this.compose(); this.invalidate();
    if (date) this.hlTimer = setTimeout(() => { this.state.highlight = null; if (!this.dead) { this.compose(); this.invalidate(); } }, 4000);
  }

  update(next) {
    Object.assign(this.opts, next);
    if ('hold' in next) this.state.held = next.hold || null;
    if (next.theme) return this.applyTheme();
    this.layout(); this.compose();
    this.setLabel(barbellLabel(this.opts));
    this.invalidate();
  }

  setTheme(t) { this.opts.theme = t; this.applyTheme(); }

  async celebrate(e) {
    const st = this.state;
    const date = e && e.date;
    const plate = (this.opts.plates || []).find(p => p.date === date);
    const beat = n => { try { e.onBeat && e.onBeat(n); } catch (er) { /* */ } };
    if (!plate) { beat('done'); return; }
    st.held = date;
    st.highlight = null;
    const finalState = () => {
      this.celebrating = false; this.camPose = null;
      st.held = null; st.heldOffset = 0; st.collarOffset = 0; st.collarAlpha = 1; st.sweep = -1; st.ghostAlpha = 1;
      for (const g of this.glints) g.visible = false;
      this.compose(); this.invalidate();
    };
    if (this.opts.reducedMotion || this.paused) {
      finalState();
      beat('seat'); if (plate.pr) beat('pr'); beat('done');
      return;
    }
    this.celebrating = true;
    const start = this.closePose();
    const rest = this.restPose();
    this.camPose = start;
    const D = 2.6;
    st.heldOffset = D; st.collarOffset = 0.16; st.collarAlpha = 0; st.sweep = -1; st.ghostAlpha = 1;
    this.compose();
    let seated = false;
    const zeta = 0.78, w = 6.8, wd = w * Math.sqrt(1 - zeta * zeta);
    const collarItem = this.itemsFinal.find(i => i.k === 'collar');
    const glintOn = !!e.fullBar;
    await this.animate(1500, (p, el) => {
      const t = Math.min(el, 1500);
      // ghosts out, then back
      st.ghostAlpha = t < 250 ? 1 - t / 250 : (t < 1100 ? 0 : clamp((t - 1100) / 400, 0, 1));
      // plate slide 300..900
      if (t < 300) st.heldOffset = D;
      else {
        const u = clamp((t - 300) / 600, 0, 1);
        let x = Math.exp(-zeta * w * u) * (Math.cos(wd * u) + (zeta * w / wd) * Math.sin(wd * u));
        if (u >= 1) x = 0;
        if (x < 0) x *= 0.3; // keep the 2% overshoot from sinking into the neighbor plate
        st.heldOffset = D * x;
        if (!seated && x <= 0.002) {
          seated = true;
          if (e.sound) thud();
          beat('seat');
        }
      }
      // collar 900..1100
      if (t >= 900) {
        const u = easeOutCubic(clamp((t - 900) / 200, 0, 1));
        st.collarOffset = 0.16 * (1 - u);
        st.collarAlpha = clamp((t - 900) / 90, 0, 1);
      }
      // PR rim sweep 900..1100
      if (plate.pr) {
        if (t >= 900 && t < 1100) st.sweep = (t - 900) / 200;
        else if (t >= 1100 && st.sweep !== 2) { st.sweep = 2; beat('pr'); }
      } else st.sweep = 2;
      // camera 1100..1500
      if (t >= 1100) {
        const u = easeInOutCubic(clamp((t - 1100) / 400, 0, 1));
        this.camPose = {
          target: [lerp(start.target[0], rest.target[0], u), lerp(start.target[1], rest.target[1], u), 0],
          dist: lerp(start.dist, rest.dist, u), az: lerp(start.az, rest.az, u), el: lerp(start.el, rest.el, u),
        };
      }
      // glint across the collars 1200..1500
      if (glintOn && collarItem) {
        const u = (t - 1200) / 300;
        const on = u >= 0 && u <= 1;
        this.glints.forEach((g, i) => {
          g.visible = on;
          if (!on) return;
          const side = i === 0 ? 1 : -1;
          const ang = lerp(70, -50, u) * D2R;
          g.position.set(side * collarItem.x, Math.sin(ang) * (B.rCollar + 0.03), Math.cos(ang) * (B.rCollar + 0.03));
          const s = 0.22 * Math.sin(Math.PI * u) + 0.02;
          g.scale.set(s, s, 1);
          this.mats.glint.opacity = Math.sin(Math.PI * u);
        });
      }
      this.compose();
    });
    finalState();
    beat('done');
  }
}

// ---------- bottle ----------
const BT = { segs: 40, y0: 0.035, yFull: 1.34 };
// outer profile, bottom center to neck (r, y)
const BOTTLE_OUTER = [
  [0, 0], [0.30, 0], [0.345, 0.012], [0.368, 0.04], [0.378, 0.09], [0.38, 0.14],
  [0.38, 0.56], [0.372, 0.64], [0.356, 0.72], [0.352, 0.76], [0.356, 0.80], [0.372, 0.88], [0.38, 0.96],
  [0.38, 1.34], [0.376, 1.39], [0.36, 1.44], [0.33, 1.49], [0.29, 1.525], [0.245, 1.55], [0.215, 1.565], [0.205, 1.58], [0.205, 1.62],
];
function bottleR(y, inset = 0) {
  const P = BOTTLE_OUTER;
  for (let i = 1; i < P.length; i++) {
    if (y <= P[i][1]) {
      const a = P[i - 1], b = P[i];
      const t = b[1] === a[1] ? 1 : (y - a[1]) / (b[1] - a[1]);
      return lerp(a[0], b[0], t) - inset;
    }
  }
  return P[P.length - 1][0] - inset;
}

class BottleScene extends Stage {
  constructor(canvas, opts) {
    super(canvas, opts);
    this.camera.fov = 22;
    this.level = this.levelFor(opts.count, opts.goal);
    this.slosh = 0; this.sloshT = 0;
    this.build();
    this.applyTheme();
    this.resize();
    this.setLabel(bottleLabel(opts));
    this.invalidate();
  }

  levelFor(count, goal) { const g = Math.max(1, goal || 1); return clamp((count || 0) / g, 0, 1); }

  build() {
    const s = this.scene;
    this.mats = {
      glassBack: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.1, side: THREE.BackSide, depthWrite: false }),
      glass: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.4 }),
      liquid: new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0, side: THREE.DoubleSide, clippingPlanes: [] }),
      surface: new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0 }),
      cap: new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.2 }),
      spout: new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 }),
      ring: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95 }),
      notch: new THREE.MeshBasicMaterial({}),
      shadow: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0x000000 }),
    };
    // fresnel rim on the glass so the edges read as clear plastic
    this.fres = { value: 0.6 };
    this.edge = { value: new THREE.Color(0.6, 0.64, 0.68) };
    this.fpow = { value: 2.5 };
    this.mats.glass.onBeforeCompile = sh => {
      sh.uniforms.uFres = this.fres;
      sh.uniforms.uEdge = this.edge;
      sh.uniforms.uPow = this.fpow;
      sh.fragmentShader = 'uniform float uFres;\nuniform vec3 uEdge;\nuniform float uPow;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
        `float fr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), uPow);
         diffuseColor.a = clamp(diffuseColor.a + fr * uFres, 0.0, 1.0);
         outgoingLight = mix(outgoingLight, uEdge, clamp(fr * 1.2, 0.0, 1.0));
         #include <opaque_fragment>`);
    };
    this.renderer.localClippingEnabled = true;
    this.clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    this.mats.liquid.clippingPlanes = [this.clip];

    const outer = BOTTLE_OUTER.map(p => p.slice()).reverse(); // top to bottom so normals face out
    const bodyGeo = lathe([polySmooth(outer)], BT.segs);
    this.glassBack = new THREE.Mesh(bodyGeo, this.mats.glassBack);
    this.glass = new THREE.Mesh(bodyGeo, this.mats.glass);
    this.glassBack.renderOrder = 1; this.glass.renderOrder = 4;

    // liquid: inner profile up to just under the shoulder top
    const inner = [];
    for (const p of BOTTLE_OUTER) {
      if (p[1] > 1.46) break;
      if (p[1] === 0) { inner.push([p[0] === 0 ? 0 : p[0] - 0.02, BT.y0]); continue; }
      inner.push([Math.max(0, p[0] - 0.016), Math.max(BT.y0, p[1])]);
    }
    const liqGeo = lathe([polySmooth(inner.reverse())], BT.segs);
    this.liquid = new THREE.Mesh(liqGeo, this.mats.liquid);
    this.liquid.renderOrder = 2;

    // surface: polar disc that can ripple
    const rings = 7, segs = 48;
    const pos = [], idx = [];
    pos.push(0, 0, 0);
    for (let r = 1; r <= rings; r++) for (let i = 0; i < segs; i++) {
      const a = i / segs * Math.PI * 2; pos.push(Math.cos(a) * r / rings, 0, Math.sin(a) * r / rings);
    }
    for (let i = 0; i < segs; i++) idx.push(0, 1 + (i + 1) % segs, 1 + i);
    for (let r = 1; r < rings; r++) for (let i = 0; i < segs; i++) {
      const a = 1 + (r - 1) * segs + i, b = 1 + (r - 1) * segs + (i + 1) % segs, c = 1 + r * segs + i, d = 1 + r * segs + (i + 1) % segs;
      idx.push(a, b, c, b, d, c);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sg.setIndex(idx);
    sg.computeVertexNormals();
    this.surfBase = Float32Array.from(pos);
    this.surface = new THREE.Mesh(sg, this.mats.surface);
    this.surface.renderOrder = 3;

    // cap + spout
    const capGeo = lathe([poly([[0.2, 1.585], [0.222, 1.6], [0.226, 1.62], [0.226, 1.82], [0.214, 1.85], [0.17, 1.865], [0.1, 1.87]].reverse(), [1, 2, 4, 5])], BT.segs);
    this.capTex = this.track(canvasTex(128, 8, (ctx, w, h) => {
      ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#4a4a4a'; for (let i = 0; i < w; i += 4) ctx.fillRect(i, 0, 2, h);
    }, false));
    this.capTex.wrapS = this.capTex.wrapT = THREE.RepeatWrapping;
    this.capTex.repeat.set(5, 1);
    this.mats.cap.bumpMap = this.capTex; this.mats.cap.bumpScale = 2;
    this.cap = new THREE.Mesh(capGeo, this.mats.cap);
    const spoutGeo = lathe([poly([[0.1, 1.87], [0.092, 1.875], [0.088, 1.95], [0.075, 1.975], [0.042, 1.982], [0.03, 1.975], [0, 1.975]].reverse(), [3])], 32);
    this.spout = new THREE.Mesh(spoutGeo, this.mats.spout);

    // fill rings and pace notch
    this.ringGroup = new THREE.Group();
    this.ringGroup.renderOrder = 5;
    this.notch = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.032, 0.032), this.mats.notch);
    this.notch.renderOrder = 6;

    // contact shadow
    const shc = canvasTex(128, 64, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.5, 'rgba(0,0,0,.2)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.scale(1, h / w * 1); ctx.fillStyle = g; ctx.fillRect(0, 0, w, w); ctx.restore();
    });
    this.track(shc);
    this.mats.shadow.map = shc;
    const shg = new THREE.PlaneGeometry(1.25, 0.62); shg.rotateX(-Math.PI / 2);
    this.shadowMesh = new THREE.Mesh(shg, this.mats.shadow);
    this.shadowMesh.position.y = -0.002;
    this.shadowMesh.renderOrder = 0;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8780, 1.2);
    this.key = new THREE.DirectionalLight(0xffffff, 2.2);
    this.key.position.set(-2, 4, 3.5);
    s.add(this.shadowMesh, this.glassBack, this.liquid, this.surface, this.glass, this.cap, this.spout, this.ringGroup, this.notch, this.hemi, this.key);
    this.buildRings();
    this.setLevel(this.level, 0, 0);
  }

  buildRings() {
    for (const c of [...this.ringGroup.children]) { c.geometry.dispose(); this.ringGroup.remove(c); }
    const goal = Math.max(1, this.opts.goal || 1);
    for (let k = 1; k <= goal; k++) {
      const y = BT.y0 + (BT.yFull - BT.y0) * (k / goal);
      const r = bottleR(y) + 0.0025;
      const g = new THREE.CylinderGeometry(r, r, 0.016, BT.segs, 1, true);
      const m = new THREE.Mesh(g, this.mats.ring);
      m.position.y = y;
      m.renderOrder = 5;
      this.ringGroup.add(m);
    }
  }

  applyTheme() {
    const dark = this.opts.theme === 'dark';
    const tk = readTokens(dark ? DARK : LIGHT);
    const C = v => new THREE.Color(v);
    this.mats.liquid.color = C(tk.water);
    this.mats.surface.color = C(tk.water).lerp(new THREE.Color(1, 1, 1), dark ? 0.22 : 0.3);
    this.mats.cap.color = C(tk.iron);
    this.mats.spout.color = C(tk.iron).lerp(C(tk.chrome), 0.35);
    this.mats.ring.color = C(tk.ctrl);
    this.mats.notch.color = C(tk.ink);
    this.mats.glass.opacity = dark ? 0.03 : 0.12;
    this.mats.glassBack.opacity = dark ? 0.015 : 0.08;
    this.mats.glass.envMapIntensity = dark ? 0.35 : 1.2;
    this.mats.glassBack.envMapIntensity = dark ? 0.3 : 1;
    if (this.fres) {
      this.fres.value = dark ? 0.55 : 0.7;
      this.fpow.value = dark ? 4 : 2.5;
      this.edge.value.set(dark ? '#8d949c' : '#8f979f');
    }
    this.mats.glass.color = C(dark ? '#d8dde2' : '#ffffff');
    this.mats.shadow.opacity = dark ? 0.9 : 0.45;
    this.hemi.intensity = dark ? 1.3 : 1.2;
    this.hemi.groundColor = C(dark ? '#55575c' : '#8a8780');
    if (this.scene.environment) this.scene.environment.dispose();
    this.scene.environment = makeEnv(dark);
    this.updateNotch();
    this.invalidate();
  }

  onResize() {
    const az = 0, el = 9 * D2R;
    const target = [0, 0.99, 0];
    const pts = [];
    for (const y of [0, 1.985]) for (const x of [-0.4, 0.4]) for (const z of [-0.4, 0.4]) pts.push([x, y, z]);
    pts.push([0.52, 1.0, 0]);
    this.dist = this.fitDistance(target, az, el, pts, 0.04, 0.03);
    this.placeCamera(target, this.dist, az, el);
  }

  // level in 0..1, tilt in radians, ripple amplitude
  setLevel(level, tilt, ripple, phase = 0) {
    const y = BT.y0 + (BT.yFull - BT.y0) * clamp(level, 0, 1);
    const empty = level <= 0.0005;
    const r = bottleR(y, 0.016);
    // clip plane: keep below the tilted surface. normal (sin t, -cos t, 0)
    const n = new THREE.Vector3(Math.sin(tilt), -Math.cos(tilt), 0);
    this.clip.normal.copy(n);
    this.clip.constant = -n.dot(new THREE.Vector3(0, y, 0));
    this.liquid.visible = !empty;
    this.surface.visible = !empty;
    this.surface.position.set(0, y, 0);
    this.surface.rotation.set(0, 0, tilt);
    this.surface.scale.set(r / Math.cos(tilt), 1, r);
    const pa = this.surface.geometry.attributes.position;
    const base = this.surfBase;
    for (let i = 0; i < pa.count; i++) {
      const x = base[i * 3], z = base[i * 3 + 2];
      const rr = Math.hypot(x, z);
      const h = ripple ? ripple * (1 - rr * rr) * Math.sin(rr * 9 - phase) : 0;
      pa.setY(i, h);
    }
    pa.needsUpdate = true;
    if (ripple || this._rippled) { this.surface.geometry.computeVertexNormals(); this._rippled = !!ripple; }
  }

  updateNotch() {
    const o = this.opts;
    const show = o.pace != null && (o.count || 0) < (o.goal || 1);
    this.notch.visible = show;
    if (show) {
      const y = BT.y0 + (BT.yFull - BT.y0) * clamp(o.pace, 0, 1);
      this.notch.position.set(bottleR(y) + 0.085, y, 0);
    }
  }

  update(next) {
    const prevCount = this.opts.count || 0;
    const prevGoal = this.opts.goal;
    Object.assign(this.opts, next);
    if (next.theme) this.applyTheme();
    if (this.opts.goal !== prevGoal) this.buildRings();
    this.updateNotch();
    this.setLabel(bottleLabel(this.opts));
    const target = this.levelFor(this.opts.count, this.opts.goal);
    const from = this.level;
    const rm = this.opts.reducedMotion || this.paused;
    if (this.pourAnim) { this.anims.delete(this.pourAnim); this.pourAnim.resolve(); this.pourAnim = null; }
    if (rm || Math.abs(target - from) < 1e-4) {
      this.level = target; this.setLevel(target, 0, 0); this.invalidate(); return;
    }
    const up = (this.opts.count || 0) > prevCount && target > from;
    const dur = up ? 900 : 320;
    // amplitude: 6% of the fill height at the wall
    const amp = Math.atan((0.06 * (BT.yFull - BT.y0)) / 0.36);
    const a = { t0: null, dur, resolve: () => {}, fn: (p, el) => {
      const u = up ? clamp(el / 700, 0, 1) : p;
      this.level = lerp(from, target, up ? easeOutCubic(u) : easeInOutCubic(u));
      if (up) {
        const t = el / 1000;
        const decay = Math.max(0, 1 - el / 900) * Math.exp(-t * 2.2);
        const tilt = amp * decay * Math.sin(t * 2 * Math.PI * 2.4);
        this.setLevel(this.level, p >= 1 ? 0 : tilt, p >= 1 ? 0 : 0.03 * decay, t * 22);
      } else this.setLevel(this.level, 0, 0);
      if (p >= 1) { this.level = target; this.setLevel(target, 0, 0); this.pourAnim = null; }
    } };
    this.pourAnim = a;
    this.anims.add(a);
    this.invalidate();
  }

  setTheme(t) { this.opts.theme = t; this.applyTheme(); }
}

// ---------- handles (queue until three.js is ready) ----------
function makeHandle(canvas, opts, Klass, methods) {
  let scene = null;
  let dead = false;
  let failed = false;
  const queue = [];
  let readyResolve;
  const ready = new Promise(r => { readyResolve = r; });
  const run = (name, args) => {
    if (dead || failed) return name === 'celebrate' ? Promise.resolve() : undefined;
    if (scene) return scene.dead ? (name === 'celebrate' ? Promise.resolve() : undefined) : scene[name](...args);
    if (name === 'update' || name === 'setTheme') {
      // fold into opts so the scene mounts with the latest state
      if (name === 'update') Object.assign(opts, args[0]);
      else opts.theme = args[0];
      return;
    }
    if (name === 'celebrate') return new Promise(res => queue.push(() => Promise.resolve(scene && !scene.dead ? scene.celebrate(...args) : null).then(res)));
    queue.push(() => scene && scene[name](...args));
  };
  loadThree().then(() => {
    if (dead) return;
    try {
      scene = new Klass(canvas, opts);
      scene._readyResolve = readyResolve;
    } catch (e) {
      failed = true;
      console.warn('lift3d: 3D unavailable', e);
      try { canvas.dispatchEvent(new CustomEvent('lift3d:fallback', { bubbles: true, detail: { reason: 'load' } })); } catch (er) { /* */ }
      if (typeof opts.onFallback === 'function') opts.onFallback('load');
      readyResolve();
      return;
    }
    for (const f of queue.splice(0)) f();
  }).catch(e => {
    failed = true;
    console.warn('lift3d: three.js failed to load', e);
    try { canvas.dispatchEvent(new CustomEvent('lift3d:fallback', { bubbles: true, detail: { reason: 'load' } })); } catch (er) { /* */ }
    if (typeof opts.onFallback === 'function') opts.onFallback('load');
    readyResolve();
  });
  const h = {
    ready,
    dispose() { dead = true; queue.length = 0; if (scene) scene.dispose(); },
    info() { return scene && !scene.dead ? scene.info() : null; },
    get _scene() { return scene; },
  };
  for (const m of methods) h[m] = (...args) => run(m, args);
  return h;
}

export function mountBarbell(canvas, opts = {}) {
  const o = Object.assign({ plates: [], ghosts: [], hasBreak: false, mode: 'home', theme: 'light', reducedMotion: false }, opts);
  return makeHandle(canvas, o, BarbellScene, ['update', 'celebrate', 'setTheme', 'pause', 'resume', 'highlight']);
}

export function mountBottle(canvas, opts = {}) {
  const o = Object.assign({ count: 0, goal: 4, oz: 20, pace: null, theme: 'light', reducedMotion: false }, opts);
  return makeHandle(canvas, o, BottleScene, ['update', 'setTheme', 'pause', 'resume']);
}
