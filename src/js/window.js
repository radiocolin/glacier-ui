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

/**
 * Open a window: show it, unroll it and bring it to the front. On a phone,
 * where a window is the whole screen, the others are closed first.
 */
export function openWindow(win) {
  if (narrow.matches)
    for (const w of document.querySelectorAll('.gl-window[data-gl-draggable]'))
      if (w !== win && !w.hidden && emit(w, 'gl-close', {}, true)) w.hidden = true;
  const opening = win.hidden;
  win.hidden = false;
  win.classList.remove('is-shaded', 'is-minimized');
  if (opening) cascade(win);
  if (win.hasAttribute('data-gl-draggable')) focusWindow(win);
  emit(win, 'gl-window', { action: 'open' });
}

const STEP = 32;

/**
 * On a desktop with data-gl-cascade, a window opened over others goes a step
 * down and right of them, so every title bar stays in reach. Alone, it goes
 * where the CSS puts it. A window the user has moved stays where they left it.
 */
function cascade(win) {
  const desktop = win.parentElement;
  if (!desktop?.matches('.gl-desktop[data-gl-cascade]') || narrow.matches || win.dataset.glFloating) return;
  win.classList.remove('is-cascaded');
  win.style.setProperty('--gl-cascade', '0px');
  const others = [...desktop.querySelectorAll(':scope > .gl-window[data-gl-draggable]')]
    .filter((w) => w !== win && !w.hidden && !w.classList.contains('is-minimized'))
    .reverse()
    .sort((a, b) => (+b.style.zIndex || 0) - (+a.style.zIndex || 0));
  // A maximized window has no useful place to step from.
  const placed = others.filter((w) => !w.classList.contains('is-maximized')).map((w) => w.getBoundingClientRect());
  if (!placed.length) return;

  const d = desktop.getBoundingClientRect();
  const pad = getComputedStyle(desktop);
  const left = d.left + parseFloat(pad.paddingLeft);
  const top = d.top + parseFloat(pad.paddingTop);
  const taken = (x, y) => placed.some((r) => Math.abs(r.left - x) < STEP / 2 && Math.abs(r.top - y) < STEP / 2);

  // A filling window gives up the step in size: the first free one of six.
  if (win.classList.contains('gl-window--fill')) {
    let n = 0;
    while (n < 6 && taken(left + n * STEP, top + n * STEP)) n++;
    if (n === 6) n = placed.length % 6;
    win.style.setProperty('--gl-cascade', `${n * STEP}px`);
    return;
  }

  // Others step from the window in front, as far as there's room, and start
  // again at the left once they reach the right.
  const r = win.getBoundingClientRect();
  const maxX = Math.max(left, d.right - parseFloat(pad.paddingRight) - r.width);
  const maxY = Math.max(top, d.bottom - parseFloat(pad.paddingBottom) - r.height);
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  let x = clamp(placed[0].left + STEP, left, maxX);
  const y = clamp(placed[0].top + STEP, top, maxY);
  if (taken(x, y)) for (x = left; x + STEP <= maxX && taken(x, y); ) x += STEP;
  win.style.setProperty('--gl-cascade-x', `${x - left}px`);
  win.style.setProperty('--gl-cascade-y', `${y - top}px`);
  win.classList.add('is-cascaded');
}

/**
 * Desktop icons as launchers: <button class="gl-desktop-icon"
 * data-gl-launch="#window-id">. Double-click or Enter opens the window (a
 * single tap on touch screens); closing it puts focus back on its icon.
 */
export function initLaunchers(root = document) {
  for (const icon of root.querySelectorAll('[data-gl-launch]')) {
    if (!once(icon, 'launch')) continue;
    const target = () => document.querySelector(icon.dataset.glLaunch);
    const launch = () => {
      const win = target();
      if (win) openWindow(win);
    };
    icon.addEventListener('dblclick', launch);
    icon.addEventListener('click', () => coarse.matches && launch());
    icon.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        launch();
      }
    });
    target()?.addEventListener('gl-close', (e) => {
      if (!e.defaultPrevented) queueMicrotask(() => target().hidden && icon.focus({ preventScroll: true }));
    });
  }
}

const coarse = matchMedia('(pointer: coarse)');

/**
 * Minimize: to the panel's task bar when the desktop has a panel (the window
 * is kept, out of sight), otherwise roll it up to its title bar.
 */
export function minimize(win) {
  if (!win.closest('.gl-desktop')?.querySelector(':scope > .gl-panel')) {
    win.classList.toggle('is-shaded');
    return;
  }
  win.classList.add('is-minimized');
  win.classList.remove('is-maximized');
  const next = [...document.querySelectorAll('.gl-window[data-gl-draggable]')]
    .filter((w) => w !== win && !w.hidden && !w.classList.contains('is-minimized'))
    .reverse()
    .sort((a, b) => (+b.style.zIndex || 0) - (+a.style.zIndex || 0))[0];
  if (next) focusWindow(next);
}

/** Take a window out of normal flow so it can be moved and resized freely. */
export function float(win) {
  if (win.dataset.glFloating) return;
  const parent = win.offsetParent ?? document.body;
  const r = win.getBoundingClientRect();
  const p = parent.getBoundingClientRect();
  Object.assign(win.style, {
    position: 'absolute',
    // Out of the desktop's grid cell, so left/top measure from the desktop.
    gridArea: 'auto',
    left: `${r.left - p.left + parent.scrollLeft}px`,
    top: `${r.top - p.top + parent.scrollTop}px`,
    width: `${r.width}px`,
    margin: '0',
  });
  if (win.classList.contains('gl-window--fill')) win.style.height = `${r.height}px`;
  win.dataset.glFloating = '1';
}

export function drag(e, onMove, onEnd, el = e.currentTarget) {
  e.preventDefault();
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
 *  - minimize: to the panel's task bar if the desktop has one (see
 *    panel.js), else shades the window (rolls it up to its title bar), as
 *    double-clicking the title bar always does.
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
        minimize(win);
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
      const area = win.offsetParent ?? document.documentElement;
      drag(e, (dx, dy) => {
        // Keep at least 96px of the window and the whole title bar on the desktop.
        const keep = 96;
        const x = Math.min(Math.max(x0 + dx, keep - win.offsetWidth), area.clientWidth - keep);
        const y = Math.min(Math.max(y0 + dy, 0), area.clientHeight - bar.offsetHeight);
        win.style.left = `${x}px`;
        win.style.top = `${y}px`;
      });
    });

    const grip = win.querySelector('.gl-sizegrip');
    grip?.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || win.classList.contains('is-maximized') || narrow.matches) return;
      float(win);
      const w0 = win.offsetWidth;
      const h0 = win.offsetHeight;
      const area = win.offsetParent ?? document.documentElement;
      drag(e, (dx, dy) => {
        win.style.width = `${Math.min(Math.max(360, w0 + dx), area.clientWidth - win.offsetLeft)}px`;
        win.style.height = `${Math.min(Math.max(200, h0 + dy), area.clientHeight - win.offsetTop)}px`;
      });
    });
  }
}
