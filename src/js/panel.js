import { once } from './util.js';
import { focusWindow, openWindow, minimize } from './window.js';

/**
 * Panel: the bar along the bottom of the desktop, after KDE's Kicker.
 *   <div class="gl-desktop">
 *     …windows and icons…
 *     <footer class="gl-panel">
 *       <nav class="gl-menubar gl-panel__start" aria-label="Applications">
 *         <div class="gl-menubar__item">
 *           <button class="gl-menubar__button" aria-haspopup="menu" aria-expanded="false">
 *             <img class="gl-icon" src="logo.svg" alt=""> Start</button>
 *           <div class="gl-menu" role="menu" hidden>
 *             <button class="gl-menu__item" role="menuitem" data-gl-launch="#notes">…</button>
 *             <a class="gl-menu__item" role="menuitem" href="https://…">…</a>
 *           </div>
 *         </div>
 *       </nav>
 *       <div class="gl-panel__tasks"></div>
 *       <time class="gl-panel__clock"></time>
 *     </footer>
 *   </div>
 * - The start menu is an ordinary menu that opens upward; items with
 *   data-gl-launch open that window.
 * - The task bar lists the desktop's open windows: a click brings one to the
 *   front, minimizes it if it already is, or restores it if minimized.
 * - With a panel on the desktop, a window's minimize button sends it to the
 *   task bar instead of rolling it up.
 */
export function initPanels(root = document) {
  for (const panel of root.querySelectorAll('.gl-panel')) {
    if (!once(panel, 'panel')) continue;
    const desktop = panel.closest('.gl-desktop') ?? document.body;

    panel.querySelector('.gl-panel__start')?.addEventListener('gl-activate', (e) => {
      const target = e.detail.item.dataset.glLaunch;
      const win = target && document.querySelector(target);
      if (win) openWindow(win);
    });

    const tasks = panel.querySelector('.gl-panel__tasks');
    if (tasks) {
      tasks.setAttribute('role', 'toolbar');
      tasks.setAttribute('aria-label', tasks.getAttribute('aria-label') ?? 'Windows');
      const buttons = new Map();

      const windows = () => [...desktop.querySelectorAll(':scope > .gl-window[data-gl-draggable]')];
      const front = () =>
        windows()
          .filter((w) => !w.hidden && !w.classList.contains('is-minimized'))
          // Highest z-index; among equals, the later one paints on top.
          .reverse()
          .sort((a, b) => (+b.style.zIndex || 0) - (+a.style.zIndex || 0))[0];

      const sync = () => {
        const top = front();
        for (const win of windows()) {
          let b = buttons.get(win);
          if (win.hidden) {
            b?.remove();
            buttons.delete(win);
            continue;
          }
          if (!b) {
            b = document.createElement('button');
            b.type = 'button';
            b.className = 'gl-panel__task';
            const icon = win.querySelector(':scope > .gl-titlebar .gl-titlebar__icon');
            const title = win.querySelector(':scope > .gl-titlebar .gl-titlebar__title');
            if (icon) b.append(Object.assign(icon.cloneNode(), { alt: '', className: 'gl-icon' }));
            b.append(Object.assign(document.createElement('span'), { textContent: title?.textContent.trim() ?? '' }));
            b.title = title?.textContent.trim() ?? '';
            b.addEventListener('click', () => {
              if (win.classList.contains('is-minimized')) openWindow(win);
              else if (front() === win) minimize(win);
              else focusWindow(win);
            });
            buttons.set(win, b);
            tasks.append(b);
          }
          b.setAttribute('aria-pressed', String(win === top));
        }
      };

      new MutationObserver(sync).observe(desktop, {
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden', 'class', 'style'],
      });
      sync();
    }

    const clock = panel.querySelector('.gl-panel__clock');
    if (clock) {
      const fmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
      const full = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' });
      const tick = () => {
        const now = new Date();
        clock.textContent = fmt.format(now);
        clock.dateTime = now.toISOString();
        clock.title = full.format(now);
        setTimeout(tick, 60000 - (now % 60000) + 50);
      };
      tick();
    }
  }
}
