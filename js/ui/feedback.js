// Sound and screen wake lock. iPhone has no navigator.vibrate, so the rest timer is heard, not felt (audit R1).
// Every function is a safe no-op when the platform lacks the feature.

let ctx = null;
let soundOn = true;

function audio() {
  if (ctx) return ctx;
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try { ctx = new AC(); } catch (e) { ctx = null; }
  return ctx;
}

// Call inside a tap handler (Start, Log set, Finished a bottle). iOS only allows audio after a user gesture.
export function unlock() {
  try {
    if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'transient') {
      navigator.audioSession.type = 'transient';      // duck his music instead of stopping it
    }
  } catch (e) {}
  const a = audio();
  if (!a) return;
  if (a.state === 'suspended') a.resume().catch(() => {});
  // A silent one-sample buffer fully unlocks output on older iOS.
  try { const b = a.createBuffer(1, 1, 22050); const src = a.createBufferSource(); src.buffer = b; src.connect(a.destination); src.start(0); } catch (e) {}
}

export function setSound(on) { soundOn = on !== false; }

function tone(freq, start, dur, gain = 0.6, type = 'sine') {
  const a = ctx;
  const t0 = a.currentTime + start;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.005);                 // attack 5 ms
  g.gain.setValueAtTime(gain, t0 + Math.max(0.006, dur - 0.06));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);            // release about 60 ms
  o.connect(g); g.connect(a.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

function ready() {
  if (!soundOn) return false;
  const a = audio();
  if (!a) return false;
  if (a.state === 'suspended') { a.resume().catch(() => {}); }
  return a.state !== 'closed';
}

// Soft tick at 10 seconds left.
export function tick() { if (!ready()) return; try { tone(1000, 0, 0.05, 0.25); } catch (e) {} }

// Rest over: three rising tones, 110 ms each with 40 ms gaps (DESIGN 5.5).
export function restEnd() {
  if (!ready()) return;
  try { [880, 1175, 1568].forEach((f, i) => tone(f, i * 0.15, 0.11, 0.6)); } catch (e) {}
}

// Plate seats on the scorecard bar: low 80 Hz thud.
export function thud() { if (!ready()) return; try { tone(80, 0, 0.12, 0.35); } catch (e) {} }

let lock = null;
let wanted = false;
let visHooked = false;

async function request() {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator) || lock) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
  } catch (e) { lock = null; }
}

export const wake = {
  async acquire() {
    wanted = true;
    if (!visHooked && typeof document !== 'undefined') {
      visHooked = true;
      document.addEventListener('visibilitychange', () => { if (wanted && document.visibilityState === 'visible') request(); });
    }
    await request();
  },
  async release() {
    wanted = false;
    const l = lock; lock = null;
    if (l) { try { await l.release(); } catch (e) {} }
  },
  get active() { return !!lock; }
};
