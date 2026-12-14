import { registerWidget } from '../js/widgets.js';

/**
 * Pixel display: an LED-matrix screen that rotates through small pixel-art
 * "apps", the way a 64x32 LED display does. Made for showcasing renders such
 * as Tidbyt apps (`pixlet render app.star` gives a .webp), but any image works.
 *
 * Optional extra, and an example of a widget built only on the public API:
 *
 *   <script type="module">
 *     import { init } from './glacier-ui/src/glacier.js';
 *     import './glacier-ui/src/extras/pixel-display.js';
 *     init();
 *   </script>
 *
 *   <section data-gl-widget="pixels" data-gl-title="My apps" data-gl-interval="8">
 *     <img src="apps/weather.webp" alt="Weather">
 *     <img src="apps/transit.webp" alt="Next train" data-gl-caption="Shows the next 3 trains">
 *   </section>
 *
 * - Each <img> is one app; its alt text names it. Animated WebP/GIF play as is.
 *   Wrap one in <a href> (or give it data-gl-href) to link the app's page:
 *   its name becomes the link, and a click on the screen follows it.
 * - data-gl-interval: seconds per app (default 10; 0 = only by hand).
 * - data-gl-matrix: the panel size, "64x32" by default, used for the LED dots.
 * - Rotation pauses while the widget can't be seen and when the pointer or
 *   focus is on it; ‹ and › step through the apps.
 */

const css = new URL('./pixel-display.css', import.meta.url).href;
if (!document.querySelector(`link[href="${css}"]`)) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = css;
  document.head.append(link);
}

registerWidget('pixels', {
  title: 'Pixel display',
  width: 304,
  render(el, ctx, { source }) {
    const holder = document.createElement('div');
    holder.innerHTML = source;
    const apps = [...holder.querySelectorAll('img')];
    // An app's page: the link around its image, or data-gl-href.
    const hrefs = apps.map((img) => img.closest('a[href]')?.href ?? img.dataset.glHref ?? '');
    const [cols, rows] = (ctx.data.glMatrix ?? '64x32').split('x').map(Number);
    const interval = Number(ctx.data.glInterval ?? 10);

    const screen = document.createElement('div');
    screen.className = 'gl-pixels__screen';
    screen.style.setProperty('--gl-pixels-cols', cols);
    screen.style.setProperty('--gl-pixels-rows', rows);
    for (const img of apps) {
      img.className = 'gl-pixels__app';
      img.decoding = 'async';
      img.draggable = false;
      screen.append(img);
    }
    if (!apps.length) screen.innerHTML = '<p class="gl-pixels__empty">No apps</p>';

    const foot = document.createElement('div');
    foot.className = 'gl-pixels__foot';
    foot.innerHTML = `
      <button class="gl-widget__button" type="button" data-step="-1" aria-label="Previous app">‹</button>
      <div class="gl-pixels__info" aria-live="polite">
        <a class="gl-pixels__name"></a><span class="gl-pixels__caption"></span>
      </div>
      <button class="gl-widget__button" type="button" data-step="1" aria-label="Next app">›</button>`;
    el.append(screen, foot);

    // A whole number of CSS pixels per LED, so the dot grid and the image's
    // pixels stay in step (a fractional size drifts as the browser rounds).
    const fit = () => {
      const cs = getComputedStyle(el);
      const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 14;
      if (room <= 0) return;
      const dot = Math.max(1, Math.floor(room / cols));
      screen.style.setProperty('--gl-pixels-dot', `${dot}px`);
      screen.style.width = `${cols * dot}px`;
      screen.style.height = `${rows * dot}px`;
    };
    // Only the width matters, and sizing the screen changes the height.
    let lastWidth = -1;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === lastWidth) return;
      lastWidth = el.clientWidth;
      requestAnimationFrame(fit);
    });
    ro.observe(el);
    ctx.signal.addEventListener('abort', () => ro.disconnect());
    if (apps.length < 2) foot.querySelectorAll('button').forEach((b) => (b.hidden = true));

    const name = foot.querySelector('.gl-pixels__name');
    const caption = foot.querySelector('.gl-pixels__caption');
    let i = Math.min(ctx.store.get('app', 0), Math.max(0, apps.length - 1));

    const show = () => {
      apps.forEach((img, k) => (img.hidden = k !== i));
      const app = apps[i];
      name.textContent = app?.alt || `App ${i + 1}`;
      if (hrefs[i]) name.href = hrefs[i];
      else name.removeAttribute('href');
      screen.classList.toggle('is-link', !!hrefs[i]);
      caption.textContent = app?.dataset.glCaption ?? (apps.length > 1 ? `${i + 1} of ${apps.length}` : '');
      screen.setAttribute('role', 'img');
      screen.setAttribute('aria-label', app?.alt || 'Pixel display');
      ctx.store.set('app', i);
    };
    const step = (n) => {
      if (!apps.length) return;
      i = (i + n + apps.length) % apps.length;
      show();
    };

    // The screen is a big target for the app's page; its name is the link.
    screen.addEventListener('click', () => {
      if (hrefs[i]) name.click();
    });

    foot.addEventListener('click', (e) => {
      const n = e.target.closest('[data-step]')?.dataset.step;
      if (n) step(Number(n));
    });

    // Rotate, but hold still while someone is looking closely.
    let held = false;
    const hold = (on) => () => (held = on);
    el.addEventListener('pointerenter', hold(true));
    el.addEventListener('pointerleave', hold(false));
    el.addEventListener('focusin', hold(true));
    el.addEventListener('focusout', hold(false));
    if (interval > 0 && apps.length > 1) {
      let first = true;
      ctx.every(interval * 1000, () => {
        if (first) first = false;
        else if (!held) step(1);
      });
      ctx.onShow(() => (first = true));
    }

    show();
  },
});
