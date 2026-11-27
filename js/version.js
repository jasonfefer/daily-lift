// App version. Must match VERSION in sw.js and <meta name="app-version"> in index.html.
export const VERSION = '3.0.0';

let reg = null, busyFn = () => false, reloading = false, pendingReload = false;

function activateWaiting() {
  if (!reg || !reg.waiting) return;
  if (busyFn()) return;                       // never reload in the middle of a workout
  reg.waiting.postMessage('SKIP_WAITING');
}

// Registers sw.js and keeps it fresh. isBusy() returns true while a workout is in progress.
export async function registerSW({ isBusy } = {}) {
  if (typeof isBusy === 'function') busyFn = isBusy;
  if (typeof navigator === 'undefined' || !navigator.serviceWorker || !/^http/.test(location.protocol)) return null;
  // A first install also fires controllerchange (clients.claim). Only an update should reload the page.
  const hadController = !!navigator.serviceWorker.controller;
  try {
    reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  } catch (e) { return null; }
  if (!reg) return null;                               // QC R2-2: some hosts resolve register() to undefined
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !hadController) return;
    if (busyFn()) { pendingReload = true; return; }   // never reload during a workout or on the scorecard
    reloading = true;
    location.reload();
  });
  reg.addEventListener('updatefound', () => {
    const nw = reg.installing;
    if (nw) nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) activateWaiting(); });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    reg.update().catch(() => {});
    activateWaiting();
  });
  activateWaiting();
  return reg;
}

// Call after Finish or Exit: lands a waiting update now that no workout is open.
export function checkUpdate() {
  if (pendingReload && !busyFn() && !reloading) { reloading = true; location.reload(); return; }
  if (!reg) return;
  activateWaiting();
  reg.update().catch(() => {});
}

// Half-network, half-cache guard: index.html meta must equal VERSION. Reloads once on mismatch.
export function versionGuard() {
  if (typeof document === 'undefined') return false;
  const m = document.querySelector('meta[name="app-version"]');
  const v = m && m.getAttribute('content');
  if (!v || v === VERSION) { try { sessionStorage.removeItem('dl.vguard'); } catch (e) {} return false; }
  try {
    if (sessionStorage.getItem('dl.vguard') === VERSION) return false;
    sessionStorage.setItem('dl.vguard', VERSION);
  } catch (e) { return false; }
  location.reload();
  return true;
}
