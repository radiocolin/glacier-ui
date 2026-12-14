import { once, emit } from './util.js';

/**
 * Menu bar with drop-down menus.
 *   <nav class="gl-menubar" role="menubar">
 *     <div class="gl-menubar__item">
 *       <button class="gl-menubar__button" aria-haspopup="menu" aria-expanded="false"
 *               data-gl-mnemonic="f"><u>F</u>ile</button>
 *       <div class="gl-menu" role="menu" hidden>
 *         <button class="gl-menu__item" role="menuitem" data-action="new">…</button>
 *         <div class="gl-menu__separator" role="separator"></div>
 *       </div>
 *     </div>
 *   </nav>
 * Click or Alt+mnemonic opens a menu; once one is open, hovering the bar
 * switches menus. Arrow keys, Home/End and Escape work as in KDE.
 * Choosing an item emits `gl-activate` with { item, action }.
 */
/** Shift a popup sideways so it stays inside the viewport. */
function keepOnScreen(menu) {
  menu.style.translate = '';
  const r = menu.getBoundingClientRect();
  const margin = 4;
  let dx = 0;
  if (r.right > innerWidth - margin) dx = innerWidth - margin - r.right;
  if (r.left + dx < margin) dx = margin - r.left;
  if (dx) menu.style.translate = `${dx}px 0`;
}

export function initMenus(root = document) {
  for (const bar of root.querySelectorAll('.gl-menubar')) {
    if (!once(bar, 'menus')) continue;
    const buttons = [...bar.querySelectorAll('.gl-menubar__button')];
    let open = null;

    // The bar is one Tab stop; arrow keys move within it (roving tabindex).
    const rove = (b) => buttons.forEach((x) => (x.tabIndex = x === b ? 0 : -1));
    rove(buttons[0]);
    bar.addEventListener('focusin', (e) => {
      const b = e.target.closest('.gl-menubar__button');
      if (b) rove(b);
    });

    const menuOf = (b) => b.nextElementSibling;
    const itemsOf = (m) => [...m.querySelectorAll('.gl-menu__item:not(:disabled)')];

    const close = () => {
      if (!open) return;
      open.setAttribute('aria-expanded', 'false');
      menuOf(open).hidden = true;
      open = null;
    };

    const show = (b, focusFirst = false) => {
      if (open !== b) {
        close();
        open = b;
        b.setAttribute('aria-expanded', 'true');
        const m = menuOf(b);
        m.hidden = false;
        keepOnScreen(m);
      }
      if (focusFirst) itemsOf(menuOf(b))[0]?.focus();
    };

    const activate = (item) => {
      const owner = open;
      close();
      owner?.focus();
      emit(bar, 'gl-activate', { item, action: item.dataset.action });
    };

    bar.addEventListener('click', (e) => {
      const b = e.target.closest('.gl-menubar__button');
      if (b) {
        open === b ? close() : show(b);
        return;
      }
      const item = e.target.closest('.gl-menu__item');
      if (item && !item.disabled) activate(item);
    });

    bar.addEventListener('pointerover', (e) => {
      const b = e.target.closest('.gl-menubar__button');
      if (b && open && open !== b) show(b);
      const item = e.target.closest('.gl-menu__item');
      if (item && !item.disabled) item.focus({ preventScroll: true });
    });

    bar.addEventListener('keydown', (e) => {
      const menu = e.target.closest('.gl-menu');
      const current = open ?? e.target.closest('.gl-menubar__button');
      const idx = buttons.indexOf(current);

      switch (e.key) {
        case 'Escape':
          if (open) {
            const o = open;
            close();
            o.focus();
            e.preventDefault();
          }
          break;
        case 'ArrowRight':
        case 'ArrowLeft': {
          if (idx < 0) break;
          const step = e.key === 'ArrowRight' ? 1 : buttons.length - 1;
          const next = buttons[(idx + step) % buttons.length];
          open ? show(next, true) : next.focus();
          e.preventDefault();
          break;
        }
        case 'ArrowDown':
        case 'ArrowUp':
        case 'Home':
        case 'End': {
          if (!menu) {
            if (current && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              show(current, true);
              e.preventDefault();
            }
            break;
          }
          const items = itemsOf(menu);
          const i = items.indexOf(document.activeElement);
          const next = {
            ArrowDown: items[(i + 1) % items.length],
            ArrowUp: items[(i - 1 + items.length) % items.length],
            Home: items[0],
            End: items[items.length - 1],
          }[e.key];
          next?.focus();
          e.preventDefault();
          break;
        }
        case 'Tab':
          close();
          break;
      }
    });

    document.addEventListener('pointerdown', (e) => {
      if (open && !bar.contains(e.target)) close();
    });

    // Alt+letter opens the menu with that mnemonic. Uses e.code so it works
    // on macOS, where Option+letter produces a different character.
    document.addEventListener('keydown', (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || !e.code?.startsWith('Key')) return;
      const letter = e.code.slice(3).toLowerCase();
      const b = buttons.find((x) => x.dataset.glMnemonic?.toLowerCase() === letter);
      if (b && b.offsetParent !== null) {
        e.preventDefault();
        show(b, true);
      }
    });
  }
}
