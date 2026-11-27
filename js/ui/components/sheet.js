// Bottom sheet: role=dialog, focus to title, focus trap, Escape / scrim / swipe down to close, focus returns to opener.
import { str, reducedMotion } from '../dom.js';
import { hideToast } from './toast.js';

let current = null;

export function isOpen(){ return !!current; }
export function currentSheet(){ return current; }

/**
 * openSheet({ id, render: () => html, mount?(el), dismissable=true, onClose?() })
 * render() must return content whose first heading has class "sheet-title".
 */
export function openSheet(opts){
  if (current) closeSheet(true);
  hideToast();
  const opener = document.activeElement;
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" data-sheet="${opts.id || ''}"></div>`;
  const sheet = scrim.firstElementChild;
  document.body.appendChild(scrim);
  document.body.classList.add('sheet-open');
  const s = { id: opts.id, scrim, el: sheet, opts, opener, rerender, close: () => closeSheet() };
  current = s;

  function rerender(){
    const old = sheet.querySelector('.sheet-body');
    const st = old ? old.scrollTop : 0;
    sheet.innerHTML = '<div class="grab" aria-hidden="true"></div><div class="sheet-body">' + str(opts.render()) + '</div>';
    const body = sheet.querySelector('.sheet-body');
    const foot = body.querySelector(':scope > .sheet-foot');
    if (foot) sheet.appendChild(foot);
    const t = sheet.querySelector('.sheet-title');
    if (t){ if (!t.id) t.id = 'sheet-title-' + (opts.id || 'x'); sheet.setAttribute('aria-labelledby', t.id); t.tabIndex = -1; }
    body.scrollTop = st;
    opts.mount && opts.mount(sheet, s);
  }
  rerender();
  // focus a field right away (inside the tap) so iOS raises the keyboard
  const field = opts.focusSel && sheet.querySelector(opts.focusSel);
  if (field) { field.focus({ preventScroll: true }); try { field.select(); } catch {} }

  requestAnimationFrame(() => {
    scrim.classList.add('in');
    if (field && document.activeElement === field) return;
    const t = sheet.querySelector('.sheet-title'); (t || sheet).focus({ preventScroll: true });
  });

  const dismiss = opts.dismissable !== false;
  scrim.addEventListener('click', e => { if (e.target === scrim && dismiss) closeSheet(); });
  scrim.addEventListener('keydown', e => {
    if (e.key === 'Escape' && dismiss){ e.preventDefault(); closeSheet(); }
    if (e.key === 'Tab'){
      const f = Array.from(sheet.querySelectorAll('button:not([disabled]),input,select,textarea,[tabindex="0"],a[href]')).filter(x => x.offsetParent);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
    }
  });
  // swipe down from the top of the sheet
  if (dismiss){
    let y0 = null, dy = 0;
    sheet.addEventListener('touchstart', e => { const b = sheet.querySelector('.sheet-body'); y0 = (!b || b.scrollTop <= 0) ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    sheet.addEventListener('touchmove', e => {
      if (y0 == null) return; dy = e.touches[0].clientY - y0;
      if (dy > 0){ sheet.style.transition = 'none'; sheet.style.transform = `translateY(${dy}px)`; }
    }, { passive: true });
    sheet.addEventListener('touchend', () => {
      if (y0 == null) return; sheet.style.transition = ''; sheet.style.transform = '';
      if (dy > 90) closeSheet(); y0 = null;
    });
  }
  return s;
}

export function closeSheet(instant){
  const s = current; if (!s) return;
  current = null;
  document.body.classList.remove('sheet-open');
  const done = () => { s.scrim.remove(); };
  if (instant || reducedMotion()) done();
  else { s.scrim.classList.remove('in'); s.scrim.classList.add('out'); setTimeout(done, 220); }
  s.opts.onClose && s.opts.onClose();
  if (s.opener && s.opener.isConnected && typeof s.opener.focus === 'function') s.opener.focus({ preventScroll: true });
}

export function rerenderSheet(){ current && current.rerender(); }
