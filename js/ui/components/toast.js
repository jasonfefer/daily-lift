// Toast: only for undo-able actions and quiet confirmations. Bottom anchored above the bar.
let timer = null;

export function toast(text, opts = {}){
  let host = document.getElementById('toast');
  if (!host){ host = document.createElement('div'); host.id = 'toast'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); document.body.appendChild(host); }
  clearTimeout(timer);
  host.innerHTML = '';
  const t = document.createElement('div');
  t.className = 't';
  const span = document.createElement('span');
  span.textContent = text;
  t.appendChild(span);
  if (opts.undo){
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = opts.undoLabel || 'Undo';
    b.addEventListener('click', () => { hideToast(); opts.undo(); });
    t.appendChild(b);
  }
  host.appendChild(t);
  requestAnimationFrame(() => t.classList.add('in'));
  timer = setTimeout(hideToast, opts.ms || (opts.undo ? 6000 : 4000));
}

export function hideToast(){
  clearTimeout(timer);
  const host = document.getElementById('toast');
  const t = host && host.firstElementChild;
  if (!t) return;
  t.classList.remove('in');
  setTimeout(() => { if (t.isConnected) t.remove(); }, 200);
}
