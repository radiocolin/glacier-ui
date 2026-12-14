import { PebbleWatch } from './pebble.js';
import { initListviews } from '../../js/listview.js';

/**
 * Watch showcase app: real Pebble watchfaces and apps, running on PebbleOS in
 * the page, on a watch with working buttons, and a list to pick from.
 *
 *   <script type="module">
 *     import { init } from './glacier-ui/src/glacier.js';
 *     import './glacier-ui/src/extras/pebble/app.js';
 *     init();
 *   </script>
 *
 *   <div class="gl-window__body" data-gl-app="pebble" data-gl-location="40.71,-74.01">
 *     <ul>
 *       <li><a href="faces/Solar.pbw">Solar</a></li>
 *       <li><a href="faces/Luna.pbw">Luna</a></li>
 *     </ul>
 *   </div>
 *
 * - Each link is a .pbw (watchface or app), named by its text; the first one
 *   starts. Selecting one installs and runs it.
 * - data-gl-location: latitude,longitude reported to apps (weather, sky,
 *   tides). The visitor can switch to their own with "Use my location".
 * - data-gl-label: the device's accessible name (default "Watch").
 * - data-gl-skin: the watch's colourway: pt2-br (black and red, default),
 *   pt2-bg (black and grey), pt2-sb (silver and blue), pt2-sg (silver and grey).
 * - PebbleOS boots when the app first comes into view (about 5 MB), and shuts
 *   down when it's hidden, to come back on the same face.
 * - Buttons: click the watch's buttons, or focus it and use the arrow keys
 *   (left is Back, right or Enter is Select). The mouse is a finger on the
 *   touchscreen.
 *
 * Emits `gl-pebble-app` { name, info } on the element when an app starts.
 */

const css = new URL('./app.css', import.meta.url).href;
if (!document.querySelector(`link[href="${css}"]`)) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = css;
  document.head.append(link);
}

const KEYS = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowRight: 'select',
  Enter: 'select',
  ' ': 'select',
  ArrowLeft: 'back',
  Backspace: 'back',
  Escape: 'back',
};

const built = new WeakSet();

export function initPebbleApps(root = document) {
  for (const el of root.querySelectorAll('[data-gl-app="pebble"]')) {
    if (built.has(el)) continue;
    built.add(el);
    build(el);
  }
}

function build(el) {
  const apps = [...el.querySelectorAll('a[href]')].map((a) => ({
    name: a.textContent.trim(),
    href: a.href,
  }));
  const home = (el.dataset.glLocation ?? '').split(',').map(Number);
  const label = el.dataset.glLabel ?? 'Watch';

  el.textContent = '';
  el.classList.add('gl-pebble');
  el.innerHTML = `
    <div class="gl-pebble__device" role="group" tabindex="0" aria-label="${esc(label)}. Arrow keys press its buttons."></div>
    <div class="gl-pebble__side">
      <div class="gl-listview-frame">
        <table class="gl-listview" aria-label="Watchfaces">
          <thead><tr><th>Watchface</th></tr></thead>
          <tbody>${apps
            .map((a, i) => `<tr${i === 0 ? ' aria-selected="true"' : ''}><td>${esc(a.name)}</td></tr>`)
            .join('')}</tbody>
        </table>
      </div>
      <button class="gl-button" type="button" data-act="location">Use my location</button>
    </div>
    <p class="gl-sr-only" aria-live="polite"></p>`;
  initListviews(el);

  const device = el.querySelector('.gl-pebble__device');
  const status = el.querySelector('[aria-live]');
  const table = el.querySelector('table');

  let watch = null;
  let current = 0;
  let location = home.length === 2 && home.every(Number.isFinite) ? home : null;

  // A whole number of device pixels per watch pixel, keeping the screen
  // crisp: up to 2 CSS pixels, as big as fits. The artwork is 293 x 432.
  const fit = () => {
    const dpr = devicePixelRatio || 1;
    const room = Math.min(el.clientWidth - 16, 600);
    const px = Math.max(0.5, Math.floor(Math.min(2, room / 293) * dpr) / dpr);
    if (device.style.getPropertyValue('--gl-pebble-px') !== `${px}px`) device.style.setProperty('--gl-pebble-px', `${px}px`);
  };

  const run = async (i) => {
    current = i;
    const app = apps[i];
    if (!watch || !app) return;
    try {
      await watch.install(app.href);
    } catch (err) {
      status.textContent = `Couldn’t load ${app.name}`;
      console.warn(err);
    }
  };

  const start = () => {
    if (watch) return;
    watch = new PebbleWatch(device, { location: location ?? undefined, title: `${label} screen`, skin: el.dataset.glSkin });
    watch.addEventListener('appstart', (e) => {
      const info = e.detail.info;
      const name = info?.longName ?? info?.shortName ?? null;
      status.textContent = name ?? '';
      el.dispatchEvent(new CustomEvent('gl-pebble-app', { bubbles: true, detail: { name, info } }));
    });
    watch.ready.then(() => run(current));
  };

  const stop = () => {
    watch?.destroy();
    watch = null;
  };

  // Boot on first view; shut down while hidden (a closed or shaded window).
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      fit();
      start();
    } else if (!el.offsetParent) stop();
  }).observe(device);
  // Width only matters, and resizing the watch must not re-trigger this.
  let lastWidth = 0;
  new ResizeObserver(() => {
    if (el.clientWidth === lastWidth) return;
    lastWidth = el.clientWidth;
    requestAnimationFrame(fit);
  }).observe(el);

  table.addEventListener('gl-select', (e) => run(e.detail.index));

  const held = new Set();
  device.addEventListener('keydown', (e) => {
    const button = KEYS[e.key];
    if (!button || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (held.has(e.key)) return;
    held.add(e.key);
    watch?.setButton(button, true);
  });
  device.addEventListener('keyup', (e) => {
    const button = KEYS[e.key];
    if (!button || !held.delete(e.key)) return;
    watch?.setButton(button, false);
  });
  device.addEventListener('blur', () => {
    for (const k of held) watch?.setButton(KEYS[k], false);
    held.clear();
  });

  el.querySelector('[data-act="location"]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const pos = await new Promise((ok, fail) =>
        navigator.geolocation.getCurrentPosition(
          (p) => ok([p.coords.latitude, p.coords.longitude]),
          fail,
          { maximumAge: 600000, timeout: 20000 }
        )
      );
      location = pos;
      btn.textContent = 'Using your location';
      stop();
      start();
    } catch {
      btn.disabled = false;
    }
  });
}

function esc(s) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initPebbleApps());
else initPebbleApps();
