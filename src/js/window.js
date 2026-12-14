import { once, emit } from './util.js';

let zTop = 10;

// Matches the breakpoint in adaptive.css where windows fill the screen.
export const narrow = matchMedia('(max-width: 640px)');

/** Bring a window to the front and mark the others inactive. */
export function focusWindow(win) {
  for (const w of document.querySelectorAll('.gl-window[data-gl-draggable]')) {
    w.classList.toggle('is-inactive', w !== win);
  }
  win.style.zIndex = String(++zTop);
}

/** Take a window out of normal flow so it can be moved and resized freely. */
export function float(win) {
  if (win.dataset.glFloating) return;
  const parent = win.offsetParent ?? document.body;
  const r = win.getBoundingClientRect();
  const p = parent.getBoundingClientRect();
  Object.assign(win.style, {
    position: 'absolute',
    left: `${r.left - p.left + parent.scrollLeft}px`,
    top: `${r.top - p.top + parent.scrollTop}px`,
    width: `${r.width}px`,
    margin: '0',
  });
  win.dataset.glFloating = '1';
}

export function drag(e, onMove, onEnd) {
  e.preventDefault();
  const el = e.currentTarget;
  el.setPointerCapture(e.pointerId);
  // Page coordinates, so the item stays under the pointer even if lifting it
  // out of the layout changes the page height and the scroll position jumps.
  const sx = e.pageX;
  const sy = e.pageY;
  const move = (ev) => onMove(ev.pageX - sx, ev.pageY - sy);
  const up = () => {
    onEnd?.();
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

/**
 * Windows. Title-bar buttons use data-gl-window="minimize|maximize|close".
 *  - minimize: shades the window (rolls it up to its title bar), as does
 *    double-clicking the title bar.
 *  - maximize: fills the viewport.
 *  - close: emits a cancelable `gl-close`, then hides the window.
 * Add data-gl-draggable to move by the title bar and resize by .gl-sizegrip.
 */
export function initWindows(root = document) {
  for (const win of root.querySelectorAll('.gl-window')) {
    if (!once(win, 'window')) continue;
    const bar = win.querySelector(':scope > .gl-titlebar');

    win.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-gl-window]');
      if (!btn || btn.closest('.gl-window') !== win) return;
      const action = btn.dataset.glWindow;
      if (action === 'maximize') {
        win.classList.remove('is-shaded');
        win.classList.toggle('is-maximized');
      } else if (action === 'minimize') {
        win.classList.toggle('is-shaded');
      } else if (action === 'close') {
        if (emit(win, 'gl-close', {}, true)) win.hidden = true;
      }
      emit(win, 'gl-window', { action });
    });

    bar?.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      win.classList.toggle('is-shaded');
    });

    if (!win.hasAttribute('data-gl-draggable')) continue;

    win.addEventListener('pointerdown', () => focusWindow(win));

    bar?.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button') || win.classList.contains('is-maximized') || narrow.matches) return;
      float(win);
      const x0 = win.offsetLeft;
      const y0 = win.offsetTop;
      drag(e, (dx, dy) => {
        win.style.left = `${x0 + dx}px`;
        win.style.top = `${Math.max(0, y0 + dy)}px`;
      });
    });

    const grip = win.querySelector('.gl-sizegrip');
    grip?.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || win.classList.contains('is-maximized') || narrow.matches) return;
      float(win);
      const w0 = win.offsetWidth;
      const h0 = win.offsetHeight;
      drag(e, (dx, dy) => {
        win.style.width = `${Math.max(360, w0 + dx)}px`;
        win.style.height = `${Math.max(200, h0 + dy)}px`;
      });
    });
  }
}
