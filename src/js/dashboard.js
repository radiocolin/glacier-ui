import { once, emit } from './util.js';
import { drag, narrow } from './window.js';
import { initWidgets, createWidget, destroyWidget, setWidgetsVisible } from './widgets.js';

/**
 * Dashboard: a full-screen layer of widgets you summon over the desktop and
 * dismiss again, in the spirit of Mac OS X Tiger. It never affects page layout.
 *
 *   <div class="gl-dashboard" id="dashboard" hidden aria-label="Dashboard">
 *     <section data-gl-widget="clock"></section> …
 *   </div>
 *   <button data-gl-dashboard-toggle="#dashboard">Dashboard</button>
 *
 * - Opens and closes with any [data-gl-dashboard-toggle] (its value is a
 *   selector; empty means the first dashboard), and closes with Escape, Done,
 *   or a click on the empty backdrop.
 * - Widgets are placed to fit the screen and can be dragged, but never off it.
 *   Positions and which widgets are shown are remembered (localStorage).
 * - The "+" button opens a widget bar to show or hide each widget.
 * - On phones, or when the widgets can't all fit, they stack in a column that
 *   scrolls inside the dashboard.
 * Emits `gl-dashboard-open` and `gl-dashboard-close` on the dashboard.
 */

const MARGIN = 28;
const GAP = 22;
const BOTTOM = 84; // keep clear of the "+" button and widget bar

const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const save = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

let zTop = 1;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const controllers = new WeakMap();

/**
 * Add a widget to a dashboard: a kind name (with createWidget options) or an
 * element. Returns the widget element. Removing it is just el.remove().
 */
export function addToDashboard(dash, widget, options) {
  const el = typeof widget === 'string' ? createWidget(widget, options) : widget;
  dash.querySelector('.gl-dashboard__stage')?.append(el) ?? dash.append(el);
  return el;
}

export function openDashboard(dash, opener) {
  controllers.get(dash)?.open(opener);
}

export function closeDashboard(dash) {
  controllers.get(dash)?.close();
}

export function initDashboards(root = document) {
  for (const dash of root.querySelectorAll('.gl-dashboard')) {
    if (!once(dash, 'dashboard')) continue;
    controllers.set(dash, setup(dash));
  }

  for (const btn of root.querySelectorAll('[data-gl-dashboard-toggle]')) {
    if (!once(btn, 'dashboard-toggle')) continue;
    const target = () =>
      (btn.dataset.glDashboardToggle && document.querySelector(btn.dataset.glDashboardToggle)) ||
      document.querySelector('.gl-dashboard');
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    const toggle = () => {
      const dash = target();
      if (!dash) return;
      dash.hidden ? openDashboard(dash, btn) : closeDashboard(dash);
    };
    // A desktop icon opens on double-click (a tap on touch screens), like
    // the other icons; anything else on a click.
    if (btn.classList.contains('gl-desktop-icon')) {
      btn.addEventListener('dblclick', toggle);
      btn.addEventListener('click', () => matchMedia('(pointer: coarse)').matches && toggle());
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          toggle();
        }
      });
    } else btn.addEventListener('click', toggle);
  }
}

function setup(dash) {
  const id = dash.id || (dash.id = `gl-dashboard-${Math.random().toString(36).slice(2, 7)}`);
  const POS = `gl-dashboard:${id}:positions`;
  const OFF = `gl-dashboard:${id}:hidden`;

  // A top-layer overlay: move it to <body> so the rest of the page can be made inert.
  if (dash.parentElement !== document.body) document.body.append(dash);
  dash.hidden = true;
  dash.tabIndex = -1;
  dash.setAttribute('role', 'dialog');
  dash.setAttribute('aria-modal', 'true');
  if (!dash.hasAttribute('aria-label')) dash.setAttribute('aria-label', 'Dashboard');

  const keyOf = (w) => w.dataset.glWidget + ((w.dataset.glId ?? w.dataset.glNoteId) ? `:${w.dataset.glId ?? w.dataset.glNoteId}` : '');

  const stage = document.createElement('div');
  stage.className = 'gl-dashboard__stage';
  stage.append(...dash.querySelectorAll(':scope > [data-gl-widget]'));
  // Built widgets on the stage, in order. Kinds not registered yet are skipped
  // until they are.
  const list = () => [...stage.querySelectorAll(':scope > .gl-widget')];

  const done = document.createElement('button');
  done.type = 'button';
  done.className = 'gl-dashboard__done';
  done.textContent = 'Done';

  const trayId = `${id}-tray`;
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'gl-dashboard__add';
  add.textContent = '+';
  add.setAttribute('aria-label', 'Widget bar');
  add.setAttribute('aria-expanded', 'false');
  add.setAttribute('aria-controls', trayId);

  const tray = document.createElement('div');
  tray.className = 'gl-dashboard__tray';
  tray.id = trayId;
  tray.hidden = true;
  tray.setAttribute('role', 'group');
  tray.setAttribute('aria-label', 'Widgets');

  dash.append(stage, tray, add, done);

  // Which widgets the user has switched off, by key.
  const off = new Set(load(OFF, []));
  for (const w of list()) if (off.has(keyOf(w))) w.hidden = true;

  // The widget bar mirrors the stage; rebuilt whenever widgets come or go.
  const syncTray = () => {
    tray.replaceChildren(
      ...list().map((w) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'gl-dashboard__item';
        b.textContent = w.getAttribute('aria-label') ?? w.dataset.glWidget;
        b.setAttribute('aria-pressed', String(!w.hidden));
        b.addEventListener('click', () => {
          w.hidden = !w.hidden;
          setWidgetsVisible(w, !dash.hidden && !w.hidden);
          if (!w.hidden) place(w, true);
          remember();
          tray.querySelectorAll('.gl-dashboard__item')[list().indexOf(w)]?.focus();
        });
        return b;
      })
    );
  };
  const remember = () => {
    for (const w of list()) w.hidden ? off.add(keyOf(w)) : off.delete(keyOf(w));
    save(OFF, [...off]);
    syncTray();
  };

  // Removing a widget with its own close button.
  stage.addEventListener('gl-widget-close', () => queueMicrotask(remember));

  // A widget built after setup (added by script, or its kind registered late).
  dash.addEventListener('gl-widget-ready', (e) => {
    const w = e.target;
    if (w.parentElement !== stage) stage.append(w);
    if (off.has(keyOf(w))) w.hidden = true;
    setWidgetsVisible(w, !dash.hidden && !w.hidden);
    syncTray();
    if (!dash.hidden && !w.hidden) dash.classList.contains('is-stacked') ? null : place(w, true);
  });

  // Widgets added or removed in the DOM: adopt new ones, clean up old ones.
  new MutationObserver((records) => {
    let changed = false;
    for (const r of records) {
      for (const n of r.addedNodes) {
        if (!(n instanceof Element) || !n.matches('[data-gl-widget]')) continue;
        if (n.parentElement !== stage) stage.append(n);
        initWidgets(n);
        if (n.classList.contains('gl-widget')) {
          if (off.has(keyOf(n))) n.hidden = true;
          setWidgetsVisible(n, !dash.hidden && !n.hidden);
          if (!dash.hidden && !n.hidden) place(n, true);
        }
        changed = true;
      }
      for (const n of r.removedNodes) {
        if (!(n instanceof Element) || !n.matches('.gl-widget') || n.isConnected) continue;
        destroyWidget(n);
        changed = true;
      }
    }
    if (changed) syncTray();
  }).observe(stage, { childList: true });
  new MutationObserver((records) => {
    for (const r of records)
      for (const n of r.addedNodes) if (n instanceof Element && n.matches('[data-gl-widget]')) stage.append(n);
  }).observe(dash, { childList: true });

  syncTray();

  /* ---- Placement ------------------------------------------------------- */

  const bounds = () => ({ W: stage.clientWidth, H: stage.clientHeight - BOTTOM });

  const clampTo = (w, x, y) => {
    const { W, H } = bounds();
    return [
      Math.round(Math.min(Math.max(0, x), Math.max(0, W - w.offsetWidth))),
      Math.round(Math.min(Math.max(0, y), Math.max(0, H - w.offsetHeight))),
    ];
  };

  const put = (w, x, y) => {
    [x, y] = clampTo(w, x, y);
    w.style.left = `${x}px`;
    w.style.top = `${y}px`;
  };

  // The first free spot for a widget, scanning from the middle outwards;
  // the middle itself if the screen is full.
  const freeSpot = (w) => {
    const { W, H } = bounds();
    const ww = w.offsetWidth;
    const hh = w.offsetHeight;
    const others = list()
      .filter((o) => o !== w && !o.hidden)
      .map((o) => [o.offsetLeft - GAP / 2, o.offsetTop - GAP / 2, o.offsetLeft + o.offsetWidth + GAP / 2, o.offsetTop + o.offsetHeight + GAP / 2]);
    const fits = (x, y) => others.every(([l, t, r, b]) => x + ww <= l || x >= r || y + hh <= t || y >= b);
    const cx = (W - ww) / 2;
    const cy = (H - hh) / 2;
    const spots = [];
    for (let y = MARGIN; y + hh <= H; y += 16) for (let x = MARGIN; x + ww <= W - MARGIN; x += 16) spots.push([x, y]);
    spots.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
    return spots.find(([x, y]) => fits(x, y)) ?? [cx, cy];
  };

  // Place one widget: its saved spot, or else (fresh) the nearest free space.
  const place = (w, fresh = false) => {
    if (dash.classList.contains('is-stacked')) return;
    const saved = load(POS, {})[keyOf(w)];
    const { W, H } = bounds();
    if (saved) put(w, saved[0] * W, saved[1] * H);
    else if (fresh) put(w, ...freeSpot(w));
  };

  // Lay everything out: saved widgets where they were, the rest packed into
  // centred columns. Fall back to a scrolling stack if they can't fit.
  const layout = () => {
    dash.classList.remove('is-stacked');
    if (narrow.matches) {
      dash.classList.add('is-stacked');
      return;
    }
    const { W, H } = bounds();
    const saved = load(POS, {});
    const fresh = [];
    for (const w of list()) {
      if (w.hidden) continue;
      if (saved[keyOf(w)]) put(w, saved[keyOf(w)][0] * W, saved[keyOf(w)][1] * H);
      else fresh.push(w);
    }

    let x = 0;
    let y = 0;
    let colW = 0;
    const spots = [];
    for (const w of fresh) {
      const ww = w.offsetWidth;
      const hh = w.offsetHeight;
      if (y > 0 && y + hh > H - 2 * MARGIN) {
        x += colW + GAP;
        y = 0;
        colW = 0;
      }
      spots.push([w, x, y]);
      y += hh + GAP;
      colW = Math.max(colW, ww);
    }
    const totalW = x + colW;
    const tooTall = fresh.some((w) => w.offsetHeight > H - 2 * MARGIN);
    if (totalW > W - 2 * MARGIN || tooTall) {
      dash.classList.add('is-stacked');
      return;
    }
    const left = (W - totalW) / 2;
    for (const [w, sx, sy] of spots) put(w, left + sx, MARGIN + sy);
  };

  /* ---- Dragging ---------------------------------------------------------- */

  stage.addEventListener('pointerdown', (e) => {
    const w = e.target.closest('.gl-widget');
    if (!w || e.button !== 0 || dash.classList.contains('is-stacked')) return;
    if (e.target.closest('button, input, textarea, select, a, [contenteditable]')) return;
    const x0 = w.offsetLeft;
    const y0 = w.offsetTop;
    w.classList.add('is-dragging');
    w.style.zIndex = String(++zTop); // bring to front
    drag(
      e,
      (dx, dy) => put(w, x0 + dx, y0 + dy),
      () => {
        w.classList.remove('is-dragging');
        const { W, H } = bounds();
        const all = load(POS, {});
        all[keyOf(w)] = [w.offsetLeft / W, w.offsetTop / H];
        save(POS, all);
      },
      w
    );
  });

  /* ---- Open and close ---------------------------------------------------- */

  let opener = null;
  let inerted = [];

  const setToggles = (on) => {
    for (const t of document.querySelectorAll('[data-gl-dashboard-toggle]')) {
      const sel = t.dataset.glDashboardToggle;
      if (!sel || document.querySelector(sel) === dash) t.setAttribute('aria-expanded', String(on));
    }
  };

  const open = (from) => {
    if (!dash.hidden) return;
    opener = from ?? document.activeElement;
    // A menu item closes with its menu, so return focus to the menu's button.
    const menu = opener?.closest?.('[role=menu]');
    if (menu) opener = menu.parentElement?.querySelector('.gl-menubar__button') ?? opener;
    dash.classList.remove('is-closing');
    dash.hidden = false;
    inerted = [...document.body.children].filter((el) => el !== dash && !el.inert);
    inerted.forEach((el) => (el.inert = true));
    // Wake widgets first so they have their content when measured.
    setWidgetsVisible(stage, true);
    layout();
    dash.focus();
    setToggles(true);
    emit(dash, 'gl-dashboard-open');
  };

  const finishClose = () => {
    dash.hidden = true;
    setWidgetsVisible(stage, false);
    dash.classList.remove('is-closing');
    inerted.forEach((el) => (el.inert = false));
    inerted = [];
    setToggles(false);
    opener?.focus?.();
    emit(dash, 'gl-dashboard-close');
  };

  const close = () => {
    if (dash.hidden || dash.classList.contains('is-closing')) return;
    tray.hidden = true;
    add.setAttribute('aria-expanded', 'false');
    if (reducedMotion.matches) return finishClose();
    dash.classList.add('is-closing');
    let finished = false;
    const end = () => {
      if (finished) return;
      finished = true;
      finishClose();
    };
    dash.addEventListener('animationend', (e) => e.target === dash && end(), { once: true });
    setTimeout(end, 300);
  };

  done.addEventListener('click', close);

  add.addEventListener('click', () => {
    tray.hidden = !tray.hidden;
    add.setAttribute('aria-expanded', String(!tray.hidden));
  });

  // A click on empty space (not a widget or control) dismisses the dashboard.
  dash.addEventListener('click', (e) => {
    if (e.target === dash || e.target === stage) close();
  });

  dash.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (!tray.hidden) {
      tray.hidden = true;
      add.setAttribute('aria-expanded', 'false');
      add.focus();
    } else close();
  });

  addEventListener('resize', () => {
    if (!dash.hidden) layout();
  });

  return { open, close };
}
