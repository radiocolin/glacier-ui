import { once } from './util.js';
import { narrow } from './window.js';

const coarse = matchMedia('(pointer: coarse)');

/**
 * Desktop icons, as on a desktop: a click selects one, a double-click (or
 * Enter) opens it, and dragging moves it. Moved icons keep their places
 * (localStorage, per page path and icon). On touch screens a tap opens and
 * icons stay put, as they do on phones' home screens.
 *
 * What an icon opens comes from data-gl-launch (a window) or
 * data-gl-dashboard-toggle (a Dashboard); see window.js and dashboard.js.
 */
export function initDesktopIcons(root = document) {
  for (const desktop of root.querySelectorAll('.gl-desktop')) {
    if (!once(desktop, 'desktop-icons')) continue;
    const icons = () => [...desktop.querySelectorAll('.gl-desktop-icon')];
    const key = `gl-desktop-icons:${location.pathname}`;
    const idOf = (icon) => icon.dataset.glLaunch ?? icon.dataset.glDashboardToggle ?? icon.textContent.trim();

    const select = (icon) => {
      for (const i of icons()) i.classList.toggle('is-selected', i === icon);
      const img = icon?.querySelector('img');
      if (!img) return;
      // The halftone overlay takes the icon's shape and box (window.css).
      icon.style.setProperty('--gl-icon-mask', `url("${img.currentSrc || img.src}")`);
      icon.style.setProperty('--gl-icon-x', `${img.offsetLeft}px`);
      icon.style.setProperty('--gl-icon-y', `${img.offsetTop}px`);
      icon.style.setProperty('--gl-icon-w', `${img.offsetWidth}px`);
      icon.style.setProperty('--gl-icon-h', `${img.offsetHeight}px`);
    };

    // Clicking the desktop itself clears the selection.
    desktop.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.gl-desktop-icon')) select(null);
    });

    // Icons in an arranged column (.gl-desktop__icons) are pinned where they
    // are the first time one moves, so the rest don't reflow.
    const pin = (group) => {
      if (!group || group.dataset.glPinned) return;
      const boxes = [...group.children].map((i) => [i, i.offsetLeft, i.offsetTop]);
      group.dataset.glPinned = '1';
      for (const [i, x, y] of boxes) Object.assign(i.style, { position: 'absolute', left: `${x}px`, top: `${y}px` });
    };

    const save = () => {
      const places = {};
      for (const i of icons()) if (i.dataset.glMoved) places[idOf(i)] = [parseFloat(i.style.left), parseFloat(i.style.top)];
      try {
        localStorage.setItem(key, JSON.stringify(places));
      } catch {}
    };

    const restore = () => {
      let places = {};
      try {
        places = JSON.parse(localStorage.getItem(key)) ?? {};
      } catch {}
      for (const i of icons()) {
        const p = places[idOf(i)];
        if (!p) continue;
        pin(i.closest('.gl-desktop__icons'));
        Object.assign(i.style, { position: 'absolute', left: `${p[0]}px`, top: `${p[1]}px` });
        i.dataset.glMoved = '1';
      }
    };
    if (!narrow.matches) requestAnimationFrame(restore);

    for (const icon of icons()) {
      icon.addEventListener('focus', () => select(icon));
      icon.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        select(icon);
        if (coarse.matches || narrow.matches || e.pointerType === 'touch') return;
        const sx = e.clientX;
        const sy = e.clientY;
        let moving = false;
        let x0 = 0;
        let y0 = 0;
        const move = (ev) => {
          const dx = ev.clientX - sx;
          const dy = ev.clientY - sy;
          if (!moving) {
            if (Math.hypot(dx, dy) < 5) return;
            moving = true;
            pin(icon.closest('.gl-desktop__icons'));
            if (getComputedStyle(icon).position !== 'absolute') {
              Object.assign(icon.style, { position: 'absolute', left: `${icon.offsetLeft}px`, top: `${icon.offsetTop}px` });
            }
            x0 = icon.offsetLeft;
            y0 = icon.offsetTop;
            icon.setPointerCapture(ev.pointerId);
            icon.classList.add('is-dragging');
          }
          // Anywhere on the desktop (above its panel), even when the icon
          // lives in an arranged column: clamp in desktop coordinates.
          const area = desktop.getBoundingClientRect();
          const parent = (icon.offsetParent ?? desktop).getBoundingClientRect();
          const panel = desktop.querySelector(':scope > .gl-panel');
          const bottom = panel ? panel.getBoundingClientRect().top : area.bottom;
          const ox = parent.left - area.left;
          const oy = parent.top - area.top;
          const x = Math.min(Math.max(x0 + dx, -ox), area.width - ox - icon.offsetWidth);
          const y = Math.min(Math.max(y0 + dy, -oy), bottom - area.top - oy - icon.offsetHeight);
          icon.style.left = `${x}px`;
          icon.style.top = `${y}px`;
        };
        const up = () => {
          removeEventListener('pointermove', move);
          removeEventListener('pointerup', up);
          removeEventListener('pointercancel', up);
          if (!moving) return;
          icon.classList.remove('is-dragging');
          icon.dataset.glMoved = '1';
          save();
          // The click that ends a drag isn't a click.
          icon.addEventListener('click', (c) => c.stopImmediatePropagation(), { capture: true, once: true });
        };
        addEventListener('pointermove', move);
        addEventListener('pointerup', up);
        addEventListener('pointercancel', up);
      });
    }
  }
}
