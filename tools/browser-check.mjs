import { chromium, webkit, firefox, devices } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Cross-browser check for the Widget Gallery: functional tests, layout checks,
// axe accessibility audit and screenshots in Chromium, WebKit and Firefox.
//
//   npm install            # dev tools only; the toolkit itself has no dependencies
//   npx playwright install chromium webkit firefox
//   npm run dev &          # serve the gallery
//   npm run check          # or: ONLY=firefox npm run check
//
// Screenshots go to .check/; problems are printed and written to .check/issues.txt.
const PAGE = process.env.URL ?? 'http://127.0.0.1:8417/';
const OUT = path.resolve('.check');
fs.mkdirSync(OUT, { recursive: true });
const axeSrc = fs.readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');

const engines = { chromium, webkit, firefox };
const contexts = {
  desktop: () => ({ viewport: { width: 1000, height: 820 }, deviceScaleFactor: 1 }),
  wide: () => ({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 }),
  phone: (name) =>
    name === 'firefox'
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 1 } // Firefox can't emulate isMobile
      : { ...devices['iPhone 13'], deviceScaleFactor: 1 },
};

const issues = [];
const note = (where, msg) => issues.push(`[${where}] ${msg}`);

async function check(page, where, label, fn) {
  try {
    const r = await fn();
    if (r !== true && r !== undefined) note(where, `${label}: ${typeof r === 'string' ? r : JSON.stringify(r)}`);
  } catch (e) {
    note(where, `${label}: THREW ${e.message.split('\n')[0]}`);
  }
}

for (const [ename, engine] of Object.entries(engines)) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(ename)) continue;
  let browser;
  try {
    browser = await engine.launch();
  } catch (e) {
    note(ename, `could not launch: ${e.message.split('\n')[0]}`);
    continue;
  }
  for (const [cname, mk] of Object.entries(contexts)) {
    const where = `${ename}/${cname}`;
    const ctx = await browser.newContext(mk(ename));
    const page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && note(where, `console error: ${m.text()}`));
    page.on('pageerror', (e) => note(where, `page error: ${e.message}`));
    page.on('requestfailed', (r) => note(where, `request failed: ${r.url()}`));
    page.on('response', (r) => r.status() >= 400 && note(where, `HTTP ${r.status()}: ${r.url()}`));

    await page.goto(PAGE, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    const phone = cname === 'phone';
    const wide = cname === 'wide';

    await page.screenshot({ path: `${OUT}/${ename}-${cname}-1-widgets.png`, fullPage: false });

    // Layout: the page itself must never scroll, in either direction.
    await check(page, where, 'page never scrolls', () =>
      page.evaluate(() => {
        const d = document.documentElement;
        scrollTo(0, 10000);
        const y = scrollY;
        scrollTo(0, 0);
        return (d.scrollHeight <= innerHeight + 1 && y === 0) || `scrollHeight ${d.scrollHeight} > ${innerHeight}, scrollY ${y}`;
      })
    );
    await check(page, where, 'horizontal overflow', () =>
      page.evaluate(() => {
        const d = document.documentElement;
        if (d.scrollWidth > d.clientWidth + 1) {
          const wide = [...document.querySelectorAll('.gl *')]
            .filter((e) => e.getBoundingClientRect().right > d.clientWidth + 1)
            .slice(0, 5)
            .map((e) => e.className || e.tagName);
          return `scrollWidth ${d.scrollWidth} > ${d.clientWidth}; e.g. ${wide.join(', ')}`;
        }
        return true;
      })
    );

    // Elements that overflow their own box (clipped text etc.)
    await check(page, where, 'clipped controls', () =>
      page.evaluate(() => {
        const bad = [...document.querySelectorAll('.gl-button, .gl-tab, .gl-toolbar__button, .gl-combo > select, .gl-textfield')]
          .filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1)
          .map((e) => `${e.className}:"${(e.textContent || e.value).trim().slice(0, 15)}" ${e.scrollWidth}>${e.clientWidth}`);
        return bad.length ? bad.join('; ') : true;
      })
    );

    // Colour sanity: accent text is white
    await check(page, where, 'default button text colour', () =>
      page.evaluate(() => {
        const c = getComputedStyle(document.querySelector('.gl-button--default')).color;
        return c === 'rgb(255, 255, 255)' || c;
      })
    );

    // Touch targets on phone
    if (phone) {
      await check(page, where, 'small touch targets (<32px)', () =>
        page.evaluate(() => {
          const small = [...document.querySelectorAll('button, input, select, [role=tab], .gl-listview tbody tr')]
            .filter((e) => e.offsetParent && !e.closest('[hidden]'))
            .map((e) => [e, (e.closest('label') ?? e).getBoundingClientRect()]) // a label's whole area is tappable
            .filter(([e, r]) => r.height < 32 || (r.width < 32 && e.type !== 'range'))
            .map(([e, r]) => `${e.tagName.toLowerCase()}.${e.className || e.type}(${Math.round(r.width)}x${Math.round(r.height)})`);
          return small.length ? [...new Set(small)].join('; ') : true;
        })
      );
    }

    // Menus open, stay on screen, close with Escape
    const nMenus = await page.locator('.gl-menubar__button').count();
    for (let i = 0; i < nMenus; i++) {
      const btn = page.locator('.gl-menubar__button').nth(i);
      await btn.click();
      await check(page, where, `menu ${i} open & on screen`, () =>
        page.evaluate((i) => {
          const m = document.querySelectorAll('.gl-menu')[i];
          if (m.hidden) return 'did not open';
          const r = m.getBoundingClientRect();
          if (r.left < 0 || r.right > innerWidth) return `off screen ${Math.round(r.left)}..${Math.round(r.right)} of ${innerWidth}`;
          return true;
        }, i)
      );
      if (i === nMenus - 1) await page.screenshot({ path: `${OUT}/${ename}-${cname}-2-menu.png` });
      await page.keyboard.press('Escape');
      await check(page, where, `menu ${i} closes on Escape`, () =>
        page.evaluate((i) => document.querySelectorAll('.gl-menu')[i].hidden || 'still open', i)
      );
    }

    // Menu keyboard: focus File, ArrowDown opens and focuses first item
    if (!phone) {
      await page.locator('.gl-menubar__button').first().focus();
      await page.keyboard.press('ArrowDown');
      await check(page, where, 'menu ArrowDown focuses first item', () =>
        page.evaluate(() => document.activeElement.classList.contains('gl-menu__item') || `focus on ${document.activeElement.className}`)
      );
      await page.keyboard.press('ArrowRight');
      await check(page, where, 'menu ArrowRight moves to Edit menu', () =>
        page.evaluate(() => !document.querySelectorAll('.gl-menu')[1].hidden || 'Edit not open')
      );
      await page.keyboard.press('Escape');
    }

    // Toggle button
    await page.locator('.gl-button[aria-pressed]').first().click();
    await check(page, where, 'toggle button toggles', () =>
      page.evaluate(() => document.querySelector('.gl-button[aria-pressed]').getAttribute('aria-pressed') === 'true' || 'not pressed')
    );

    // List view: click + keyboard
    await page.locator('.gl-listview tbody tr').first().click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await check(page, where, 'listview keyboard selection', () =>
      page.evaluate(() => {
        const sel = document.querySelector('.gl-listview tr[aria-selected=true]');
        const ok = sel?.textContent.includes('Terminal') && document.activeElement === sel;
        return ok || `selected=${sel?.textContent.trim().slice(0, 12)} focus=${document.activeElement.tagName}`;
      })
    );

    // Slider updates output
    await page.locator('#s-volume').focus();
    await page.keyboard.press('ArrowRight');
    await check(page, where, 'slider updates output', () =>
      page.evaluate(() => document.querySelector('#o-volume').textContent === '69%' || document.querySelector('#o-volume').textContent)
    );

    // Text field typing
    await page.locator('#f-name').fill('Hello');
    await check(page, where, 'text field accepts input', () =>
      page.evaluate(() => document.querySelector('#f-name').value === 'Hello' || 'no')
    );

    // Tabs via click and keyboard
    await page.locator('#tab-appearance').click();
    await check(page, where, 'tab click shows panel', () =>
      page.evaluate(() => !document.querySelector('#panel-appearance').hidden || 'hidden')
    );
    await page.screenshot({ path: `${OUT}/${ename}-${cname}-3-appearance.png`, fullPage: phone });
    await page.keyboard.press('ArrowRight');
    await check(page, where, 'tab ArrowRight moves to Dialogs', () =>
      page.evaluate(() => !document.querySelector('#panel-dialogs').hidden || 'not moved')
    );
    await page.screenshot({ path: `${OUT}/${ename}-${cname}-4-dialogs.png`, fullPage: phone });

    // Scheme switch via select and radio
    await page.selectOption('#scheme', 'meadow');
    await check(page, where, 'scheme select switches', () =>
      page.evaluate(() => document.documentElement.dataset.glScheme === 'meadow' && document.querySelector('input[name=scheme][value=meadow]').checked || 'no')
    );
    await page.locator('#tab-widgets').click();
    await page.screenshot({ path: `${OUT}/${ename}-${cname}-5-meadow.png`, fullPage: phone });
    await page.selectOption('#scheme', 'glacier');

    // Window: shade, close, reopen, drag
    if (!phone) {
      await page.locator('#gallery > .gl-titlebar [data-gl-window=minimize]').click();
      await check(page, where, 'shade', () => page.evaluate(() => document.querySelector('#gallery').classList.contains('is-shaded') || 'no'));
      await page.locator('#gallery > .gl-titlebar [data-gl-window=minimize]').click();

      const bar = page.locator('#gallery > .gl-titlebar');
      const b0 = await page.locator('#gallery').boundingBox();
      const tb = await bar.boundingBox();
      await page.mouse.move(tb.x + 200, tb.y + 10);
      await page.mouse.down();
      await page.mouse.move(tb.x + 150, tb.y + 60, { steps: 5 });
      await page.mouse.up();
      const b1 = await page.locator('#gallery').boundingBox();
      await check(page, where, 'drag moves window', () =>
        Math.abs(b1.x - (b0.x - 50)) < 3 && Math.abs(b1.y - (b0.y + 50)) < 3 ? true : `moved ${b1.x - b0.x},${b1.y - b0.y}`
      );

      await page.locator('#gallery > .gl-titlebar [data-gl-window=close]').click();
      await check(page, where, 'close hides window', () => page.evaluate(() => document.querySelector('#gallery').hidden || 'visible'));
      await page.locator('#gallery-icon').dblclick();
      await check(page, where, 'desktop icon reopens', () => page.evaluate(() => !document.querySelector('#gallery').hidden || 'hidden'));
    } else {
      await check(page, where, 'phone: window fills width', async () => {
        const b = await page.locator('#gallery').boundingBox();
        const vw = page.viewportSize().width;
        return (b.x === 0 && Math.abs(b.width - vw) < 1) || `x=${b.x} w=${b.width} vw=${vw}`;
      });
      await page.locator('#gallery > .gl-titlebar [data-gl-window=close]').tap();
      await check(page, where, 'phone: desktop icon visible after close', () =>
        page.evaluate(() => getComputedStyle(document.querySelector('#gallery-icon')).display !== 'none' || 'icon hidden')
      );
      await page.locator('#gallery-icon').dblclick();
    }

    // Dashboard: summoned over the desktop, never affects layout
    const openDash = async () => {
      const icon = page.locator('.gl-desktop-icon[data-gl-dashboard-toggle]');
      if (await icon.isVisible()) {
        // Desktop icons select on a click and open on a double-click.
        await icon.click();
        await check(page, where, 'icon click only selects', () =>
          page.evaluate(() => document.querySelector('.gl-dashboard').hidden || 'click opened it')
        );
        await icon.dblclick();
      }
      else {
        await page.locator('.gl-menubar__button', { hasText: 'View' }).click();
        await page.locator('.gl-menu__item', { hasText: 'Dashboard' }).click();
      }
      await page.waitForTimeout(500);
    };
    await page.reload({ waitUntil: 'networkidle' });
    await check(page, where, 'dashboard starts hidden', () =>
      page.evaluate(() => document.querySelector('#dashboard').hidden || 'visible on load')
    );
    await openDash();
    await page.waitForTimeout(2000);
    await check(page, where, 'widgets render', () =>
      page.evaluate(() => {
        const q = (s) => document.querySelector(s);
        const errs = [];
        if (!q('[data-gl-widget=clock] [data-hand=s]')?.getAttribute('transform')) errs.push('clock hands not set');
        if (!q('.gl-clock__digital')?.textContent.trim()) errs.push('clock readout empty');
        if (!q('.gl-calendar__grid [aria-current=date]')) errs.push('calendar has no today');
        if (!q('.gl-tip__text')?.textContent) errs.push('tip empty');
        if (!/\d+ fps/.test(q('[data-k=fps]')?.textContent)) errs.push(`monitor fps "${q('[data-k=fps]')?.textContent}"`);
        for (const w of document.querySelectorAll('[data-gl-widget]'))
          if (!w.querySelector(':scope > .gl-widget__close')) errs.push(`${w.dataset.glWidget} has no close`);
        return errs.length ? errs.join('; ') : true;
      })
    );
    await check(page, where, 'widgets on screen, page still', () =>
      page.evaluate(() => {
        const d = document.querySelector('#dashboard');
        const stacked = d.classList.contains('is-stacked');
        const errs = [];
        if (document.documentElement.scrollHeight > innerHeight + 1) errs.push('page grew');
        if (!stacked)
          for (const w of d.querySelectorAll('.gl-widget:not([hidden])')) {
            const r = w.getBoundingClientRect();
            if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
              errs.push(`${w.dataset.glWidget} off screen`);
          }
        return errs.length ? errs.join('; ') : true;
      })
    );
    await page.screenshot({ path: `${OUT}/${ename}-${cname}-6-dashboard.png` });
    await check(page, where, 'widget API: register, add, pause, remove', () =>
      page.evaluate(async () => {
        const G = await import(new URL('src/glacier.js', location.href).href);
        const d = document.querySelector('#dashboard');
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        let ticks = 0;
        let cleaned = false;
        G.registerWidget('probe', {
          title: 'Probe',
          render(el, ctx) {
            ctx.every(50, () => ticks++);
            return () => (cleaned = true);
          },
        });
        const w = G.addToDashboard(d, 'probe');
        await wait(200);
        const errs = [];
        if (!w.classList.contains('gl-widget')) errs.push('not built');
        if (![...d.querySelectorAll('.gl-dashboard__item')].some((b) => b.textContent === 'Probe')) errs.push('not in widget bar');
        if (!ticks) errs.push('timer not running while open');
        w.remove();
        await wait(50);
        const t = ticks;
        await wait(200);
        if (ticks !== t) errs.push('timer still running after remove');
        if (!cleaned) errs.push('cleanup not called');
        if ([...d.querySelectorAll('.gl-dashboard__item')].some((b) => b.textContent === 'Probe')) errs.push('still in widget bar');
        const px = d.querySelector('[data-gl-widget=pixels]');
        if (!px?.classList.contains('gl-widget')) errs.push('pixel display not built');
        else if ([...px.querySelectorAll('img')].some((i) => !i.naturalWidth)) errs.push('pixel app image failed');
        return errs.length ? errs.join('; ') : true;
      })
    );
    {
      const month0 = await page.locator('.gl-calendar__month').textContent();
      await page.locator('[data-gl-widget=calendar] [data-step="1"]').click();
      const month1 = await page.locator('.gl-calendar__month').textContent();
      await check(page, where, 'calendar next month', () => (month0 !== month1 ? true : `still ${month1}`));
      const tip0 = await page.locator('.gl-tip__text').textContent();
      await page.locator('[data-gl-widget=tip] .gl-widget__button').click();
      await check(page, where, 'next tip', async () => ((await page.locator('.gl-tip__text').textContent()) !== tip0 ? true : 'unchanged'));
      await page.locator('.gl-note__text').fill('remember me');

      if (!phone) {
        // Dragging far past the corner leaves the widget on screen.
        const w = page.locator('[data-gl-widget=tip]');
        const b0 = await w.boundingBox();
        await page.mouse.move(b0.x + 30, b0.y + 12);
        await page.mouse.down();
        await page.mouse.move(b0.x - 70, b0.y + 52, { steps: 5 });
        const b1 = await w.boundingBox();
        await check(page, where, 'drag moves widget', () =>
          Math.abs(b1.x - (b0.x - 100)) < 3 && Math.abs(b1.y - (b0.y + 40)) < 3 ? true : `moved ${b1.x - b0.x},${b1.y - b0.y}`
        );
        await page.mouse.move(5000, 5000, { steps: 5 });
        await page.mouse.up();
        const vp = page.viewportSize();
        const b2 = await w.boundingBox();
        await check(page, where, 'widget stays on screen', () =>
          b2.x + b2.width <= vp.width + 1 && b2.y + b2.height <= vp.height + 1 ? true : `at ${b2.x},${b2.y}`
        );
      }

      // Widget bar: hide and show a widget.
      await page.locator('.gl-dashboard__add').click();
      const item = page.locator('.gl-dashboard__item', { hasText: 'System monitor' });
      await item.click();
      await check(page, where, 'widget bar hides widget', () =>
        page.evaluate(() => document.querySelector('[data-gl-widget=monitor]').hidden || 'still visible')
      );
      await item.click();
      await page.locator('[data-gl-widget=monitor]').hover().catch(() => {});
      await page.locator('[data-gl-widget=monitor] .gl-widget__close').click();
      await check(page, where, 'widget close', () => page.evaluate(() => document.querySelector('[data-gl-widget=monitor]').hidden || 'still visible'));

      // Escape closes the bar, then the dashboard; focus returns to the opener.
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      await check(page, where, 'escape closes dashboard', () =>
        page.evaluate(() => {
          const d = document.querySelector('#dashboard');
          if (!d.hidden) return 'still open';
          if ([...document.body.children].some((e) => e.inert)) return 'page left inert';
          return document.activeElement?.matches('[data-gl-dashboard-toggle], .gl-menubar__button') || `focus on ${document.activeElement?.className}`;
        })
      );

      // Settings persist across a reload.
      await page.reload({ waitUntil: 'networkidle' });
      await openDash();
      await check(page, where, 'note persists', async () => ((await page.locator('.gl-note__text').inputValue()) === 'remember me' || 'lost'));
      await check(page, where, 'closed widget stays closed', () =>
        page.evaluate(() => document.querySelector('[data-gl-widget=monitor]').hidden || 'came back')
      );
      // A click on the empty backdrop dismisses it.
      await page.mouse.click(6, page.viewportSize().height / 2);
      await page.waitForTimeout(400);
      await check(page, where, 'backdrop click closes', () =>
        page.evaluate(() => document.querySelector('#dashboard').hidden || 'still open')
      );
      await page.evaluate(() => localStorage.clear());
    }

    // StoneFruit app: PebbleOS boots in the page and runs real watchfaces.
    {
      await page.reload({ waitUntil: 'networkidle' });
      if (phone) await page.locator('#gallery > .gl-titlebar [data-gl-window=close]').tap();
      const icon = page.locator('.gl-desktop-icon[data-gl-launch="#stonefruit"]');
      if (phone) await icon.tap();
      else await icon.dblclick();
      // The app announces the running app's name (empty for PebbleOS's own screens).
      const status = page.locator('.gl-pebble [aria-live]');
      const waitFor = (re, ms = 40000) =>
        page.waitForFunction((src) => new RegExp(src).test(document.querySelector('.gl-pebble [aria-live]')?.textContent), re.source, { timeout: ms })
          .then(() => true)
          .catch(async () => `status "${await status.textContent()}"`);
      await check(page, where, 'pebble: boots and runs Solar', () => waitFor(/^Solar$/));
      await page.locator('#stonefruit tbody tr', { hasText: 'Luna' }).click();
      await check(page, where, 'pebble: switches to Luna', () => waitFor(/^Luna$/, 20000));
      await page.locator('.gl-pebble__device').focus();
      await page.keyboard.press('ArrowRight');
      await check(page, where, 'pebble: Select opens the menu', () => waitFor(/^$/, 10000));
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${OUT}/${ename}-${cname}-7-stonefruit.png` });
      await check(page, where, 'pebble: page still', () =>
        page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 || 'page scrolls')
      );
    }

    // axe accessibility (WCAG 2.1 A/AA)
    await page.reload({ waitUntil: 'networkidle' });
    await page.addScriptTag({ content: axeSrc });
    const axe = await page.evaluate(async () => {
      const r = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] });
      return r.violations.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    });
    for (const v of axe) note(where, `axe: ${v}`);

    await ctx.close();
  }

  // Chromium-only preference emulations
  if (ename === 'chromium') {
    for (const [label, media] of [
      ['forced-colors', { forcedColors: 'active' }],
      ['dark-scheme', { colorScheme: 'dark' }],
      ['reduced-motion', { reducedMotion: 'reduce' }],
    ]) {
      const ctx = await browser.newContext({ viewport: { width: 1000, height: 820 } });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => note(`chromium/${label}`, `page error: ${e.message}`));
      await page.emulateMedia(media);
      await page.goto(PAGE, { waitUntil: 'networkidle' });
      await page.screenshot({ path: `${OUT}/chromium-${label}.png` });
      await ctx.close();
    }
  }
  await browser.close();
}

fs.writeFileSync(`${OUT}/issues.txt`, issues.join('\n') + '\n');
console.log(issues.length ? issues.join('\n') : 'NO ISSUES');
