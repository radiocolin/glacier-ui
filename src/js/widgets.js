import { emit } from './util.js';

/**
 * Desktop widgets, built from a registry so a site can add its own kinds,
 * replace a built-in, or wrap one. Widgets normally live on a Dashboard
 * (dashboard.js), but work anywhere.
 *
 *   <section data-gl-widget="clock"></section>
 *   <section data-gl-widget="note" data-gl-note-id="home">Default text</section>
 *   <section data-gl-widget="note" data-gl-readonly>Text to read, not edit</section>
 *   <section data-gl-widget="tip"><ul><li>Your own tips…</li></ul></section>
 *   <section data-gl-widget="card" data-gl-title="Hello">Any HTML</section>
 *
 * Writing a kind:
 *
 *   import { registerWidget } from 'glacier-ui/src/glacier.js';
 *   registerWidget('weather', {
 *     title: 'Weather',              // heading and accessible name (data-gl-title overrides)
 *     heading: true,                 // false: no heading (e.g. the clock)
 *     width: 208,                    // card width in px; false for no card at all
 *     render(el, ctx) {              // fill el; return an optional cleanup function
 *       const out = document.createElement('p');
 *       el.append(out);
 *       ctx.every(60_000, async () => { out.textContent = await fetchTemp(); });
 *     },
 *   });
 *
 * ctx gives each widget:
 *   ctx.title            the resolved title
 *   ctx.data             el.dataset (data-* attributes from the markup)
 *   ctx.every(ms, fn, { align })
 *                        run fn now and every ms, only while the widget can be
 *                        seen (paused while the Dashboard is closed or the
 *                        widget hidden); align: true ticks on the clock's beat
 *   ctx.frames(fn)       requestAnimationFrame loop, also paused when unseen
 *   ctx.onShow(fn), ctx.onHide(fn)
 *   ctx.store.get(key, fallback), ctx.store.set(key, value)
 *                        JSON in localStorage, namespaced per widget instance
 *                        (data-gl-id names the instance; defaults to the kind)
 *   ctx.signal           AbortSignal that fires when the widget is destroyed
 *
 * A kind registered after init() upgrades matching elements already on the
 * page, so an extension module can load at any time. Every widget gets a
 * remove button (emits a cancelable `gl-widget-close`; data-gl-removable=
 * "false" leaves it off) and emits
 * `gl-widget-ready` once built.
 */

const registry = new Map();
const instances = new WeakMap();
let uid = 0;

export function registerWidget(kind, definition) {
  if (typeof definition?.render !== 'function') throw new TypeError(`Widget "${kind}" needs a render(el, ctx) function`);
  registry.set(kind, { title: kind, heading: true, ...definition });
  if (document.readyState !== 'loading')
    for (const el of document.querySelectorAll(`[data-gl-widget="${CSS.escape(kind)}"]`)) {
      if (instances.has(el)) destroyWidget(el, true);
      buildWidget(el);
    }
}

export const getWidget = (kind) => registry.get(kind);
export const widgetKinds = () => [...registry.keys()];

export function initWidgets(root = document) {
  const els = root.matches?.('[data-gl-widget]') ? [root] : root.querySelectorAll('[data-gl-widget]');
  for (const el of els) if (!instances.has(el)) buildWidget(el);
}

/** Create a widget element of a kind, built and ready to place. */
export function createWidget(kind, { title, id, data = {}, html } = {}) {
  const el = document.createElement('section');
  el.dataset.glWidget = kind;
  if (title) el.dataset.glTitle = title;
  if (id) el.dataset.glId = id;
  for (const [k, v] of Object.entries(data)) el.dataset[k] = v;
  if (html) el.innerHTML = html;
  buildWidget(el);
  return el;
}

/** Stop a widget's timers and run its cleanup. keepMarkup restores its source. */
export function destroyWidget(el, keepMarkup = false) {
  const inst = instances.get(el);
  if (!inst) return;
  setActive(inst, false);
  inst.ctrl.abort();
  try {
    inst.cleanup?.();
  } catch (err) {
    console.error(err);
  }
  instances.delete(el);
  if (keepMarkup) {
    el.innerHTML = inst.source;
    el.classList.remove('gl-widget', `gl-widget--${inst.kind}`, 'gl-widget--bare');
  }
}

/** Tell widgets under root whether they can be seen (the Dashboard does this). */
export function setWidgetsVisible(root, visible) {
  const els = root.matches?.('.gl-widget') ? [root] : root.querySelectorAll('.gl-widget');
  for (const el of els) {
    const inst = instances.get(el);
    if (inst) setActive(inst, visible && !el.hidden);
  }
}

/* ---- Building ---------------------------------------------------------- */

function buildWidget(el) {
  const kind = el.dataset.glWidget;
  const def = registry.get(kind);
  if (!def) return; // built later, if the kind is registered

  const source = el.innerHTML;
  const ctrl = new AbortController();
  const inst = { kind, el, source, ctrl, active: false, timers: [], loops: [], show: [], hide: [] };
  instances.set(el, inst);

  const title = el.dataset.glTitle ?? def.title;
  el.classList.add('gl-widget', `gl-widget--${kind}`);
  if (def.width === false) el.classList.add('gl-widget--bare');
  else if (def.width) el.style.setProperty('--gl-widget-width', `${def.width}px`);
  el.setAttribute('aria-label', title);
  if (!el.hasAttribute('role')) el.setAttribute('role', 'region');

  const storeKey = `gl-widget:${kind}:${el.dataset.glId ?? el.dataset.glNoteId ?? 'default'}`;
  const ctx = {
    title,
    data: el.dataset,
    signal: ctrl.signal,
    every(ms, fn, { align = false } = {}) {
      const t = { ms, fn, align, handle: 0 };
      inst.timers.push(t);
      if (inst.active) startTimer(t);
    },
    frames(fn) {
      const l = { fn, id: 0 };
      inst.loops.push(l);
      if (inst.active) startLoop(l);
    },
    onShow: (fn) => inst.show.push(fn),
    onHide: (fn) => inst.hide.push(fn),
    store: {
      get(key, fallback) {
        try {
          return JSON.parse(localStorage.getItem(`${storeKey}:${key}`)) ?? fallback;
        } catch {
          return fallback;
        }
      },
      set(key, value) {
        try {
          localStorage.setItem(`${storeKey}:${key}`, JSON.stringify(value));
        } catch {}
      },
    },
  };

  if (def.heading) {
    el.textContent = '';
    if (def.keepContent) el.innerHTML = source;
    const h = document.createElement('h2');
    h.className = 'gl-widget__title';
    h.textContent = title;
    el.prepend(h);
  } else if (!def.keepContent) el.textContent = '';

  try {
    inst.cleanup = def.render(el, ctx, { source }) ?? null;
  } catch (err) {
    console.error(`Widget "${kind}" failed to render`, err);
  }

  // data-gl-removable="false": a fixture, with no remove button.
  const close = document.createElement(el.dataset.glRemovable === 'false' ? 'template' : 'button');
  close.className = 'gl-widget__close';
  close.type = 'button';
  close.setAttribute('aria-label', `Remove ${title}`);
  close.title = 'Remove';
  close.addEventListener('click', () => {
    if (emit(el, 'gl-widget-close', { kind }, true)) {
      el.hidden = true;
      setActive(inst, false);
    }
  });
  el.prepend(close);

  // Start once it's in the page: createWidget() builds detached elements, and
  // whoever inserts them (a Dashboard, or your code) does so straight after.
  const settle = () => setActive(inst, el.isConnected && !el.hidden && !el.closest('.gl-dashboard[hidden]'));
  if (el.isConnected) settle();
  else queueMicrotask(settle);
  emit(el, 'gl-widget-ready', { kind });
}

function setActive(inst, on) {
  if (inst.active === on) return;
  inst.active = on;
  if (on) {
    inst.show.forEach((fn) => fn());
    inst.timers.forEach(startTimer);
    inst.loops.forEach(startLoop);
  } else {
    inst.timers.forEach((t) => clearTimeout(t.handle));
    inst.loops.forEach((l) => cancelAnimationFrame(l.id));
    inst.hide.forEach((fn) => fn());
  }
}

function startTimer(t) {
  clearTimeout(t.handle);
  const next = () => (t.align ? t.ms - (Date.now() % t.ms) : t.ms);
  const tick = () => {
    t.fn();
    t.handle = setTimeout(tick, next());
  };
  t.fn();
  t.handle = setTimeout(tick, next());
}

function startLoop(l) {
  cancelAnimationFrame(l.id);
  const step = (now) => {
    l.fn(now);
    l.id = requestAnimationFrame(step);
  };
  l.id = requestAnimationFrame(step);
}

/* ---- Clock ------------------------------------------------------------- */

registerWidget('clock', {
  title: 'Clock',
  heading: false,
  width: false,
  render(el, ctx) {
  const id = `glc${++uid}`;
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const major = i % 5 === 0;
    return `<line class="gl-clock__tick${major ? ' gl-clock__tick--major' : ''}" x1="50" y1="${major ? 9.5 : 10}" x2="50" y2="${major ? 14 : 12}" transform="rotate(${i * 6} 50 50)"/>`;
  }).join('');
  const numerals = [12, 3, 6, 9]
    .map((n, i) => {
      const a = (i * Math.PI) / 2;
      return `<text class="gl-clock__numeral" x="${50 + 26 * Math.sin(a)}" y="${50 - 26 * Math.cos(a)}">${n}</text>`;
    })
    .join('');

  el.innerHTML = `
    <svg class="gl-clock" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style="stop-color:var(--gl-accent-hi)"/>
          <stop offset=".5" style="stop-color:var(--gl-accent)"/>
          <stop offset="1" style="stop-color:var(--gl-accent-edge)"/>
        </linearGradient>
        <radialGradient id="${id}f" cx=".5" cy=".35" r=".7">
          <stop offset="0" stop-color="#ffffff"/>
          <stop offset=".75" stop-color="#eef2f7"/>
          <stop offset="1" stop-color="#cfd7e2"/>
        </radialGradient>
        <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#fff" stop-opacity=".85"/>
          <stop offset="1" stop-color="#fff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="48" fill="url(#${id}b)" style="stroke:var(--gl-accent-edge)" stroke-width=".8"/>
      <circle cx="50" cy="50" r="42" fill="url(#${id}f)" stroke="rgba(0,0,0,.35)" stroke-width=".6"/>
      ${ticks}${numerals}
      <path class="gl-clock__hand" data-hand="h" d="M48.4 54 49.2 27h1.6l.8 27z"/>
      <path class="gl-clock__hand" data-hand="m" d="M48.9 55 49.5 16h1l.6 39z"/>
      <path class="gl-clock__hand gl-clock__hand--second" data-hand="s" d="M49.6 58h.8l.3-44h-1.4z"/>
      <circle class="gl-clock__cap" cx="50" cy="50" r="2.6"/>
      <ellipse cx="50" cy="24" rx="30" ry="14" fill="url(#${id}g)" opacity=".6"/>
    </svg>
    <div class="gl-clock__digital" role="timer" aria-live="off"></div>`;

  const hand = (k) => el.querySelector(`[data-hand="${k}"]`);
  const [h, m, s] = ['h', 'm', 's'].map(hand);
  const digital = el.querySelector('.gl-clock__digital');
  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

  ctx.every(1000, () => {
    const now = new Date();
    const sec = now.getSeconds();
    const min = now.getMinutes() + sec / 60;
    const hr = (now.getHours() % 12) + min / 60;
    h.setAttribute('transform', `rotate(${hr * 30} 50 50)`);
    m.setAttribute('transform', `rotate(${min * 6} 50 50)`);
    s.setAttribute('transform', `rotate(${sec * 6} 50 50)`);
    digital.innerHTML = `<b>${timeFmt.format(now)}</b><span>${dayFmt.format(now)}</span>`;
  }, { align: true });
  },
});

/* ---- Calendar ---------------------------------------------------------- */

registerWidget('calendar', {
  title: 'Calendar',
  render(el, ctx) {
  const box = document.createElement('div');
  el.append(box);

  let today = new Date();
  let view = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
  const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  const longFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
  // Locale's first day of the week where the browser knows it; Sunday otherwise.
  const locale = new Intl.Locale(navigator.language || 'en-US');
  const first = ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 7) % 7;

  const render = () => {
    const y = view.getFullYear();
    const mo = view.getMonth();
    const start = new Date(y, mo, 1 - ((new Date(y, mo, 1).getDay() - first + 7) % 7));
    const heads = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const name = dayFmt.format(d);
      return `<th scope="col" abbr="${name}">${name.slice(0, 2)}</th>`;
    }).join('');

    let rows = '';
    const d = new Date(start);
    for (let w = 0; w < 6; w++) {
      rows += '<tr>';
      for (let i = 0; i < 7; i++) {
        const cls = [d.getMonth() !== mo && 'is-other', (d.getDay() === 0 || d.getDay() === 6) && 'is-weekend']
          .filter(Boolean)
          .join(' ');
        const isToday = d.toDateString() === today.toDateString();
        rows += `<td class="${cls}"${isToday ? ' aria-current="date"' : ''}><span aria-label="${longFmt.format(d)}">${d.getDate()}</span></td>`;
        d.setDate(d.getDate() + 1);
      }
      rows += '</tr>';
    }

    box.innerHTML = `
      <div class="gl-calendar__head">
        <button class="gl-widget__button" type="button" data-step="-1" aria-label="Previous month">‹</button>
        <button class="gl-calendar__month" type="button" aria-live="polite" title="Go to today">${monthFmt.format(view)}</button>
        <button class="gl-widget__button" type="button" data-step="1" aria-label="Next month">›</button>
      </div>
      <table class="gl-calendar__grid"><caption class="gl-sr-only">${monthFmt.format(view)}</caption>
        <thead><tr>${heads}</tr></thead><tbody>${rows}</tbody></table>`;
  };

  box.addEventListener('click', (e) => {
    const step = e.target.closest('[data-step]')?.dataset.step;
    if (step) view = new Date(view.getFullYear(), view.getMonth() + Number(step), 1);
    else if (e.target.closest('.gl-calendar__month')) view = new Date(today.getFullYear(), today.getMonth(), 1);
    else return;
    const focused = document.activeElement?.dataset.step;
    render();
    if (focused) box.querySelector(`[data-step="${focused}"]`)?.focus();
    else box.querySelector('.gl-calendar__month').focus();
  });

  // Roll over to the new day if the page stays open past midnight.
  ctx.every(60_000, () => {
    const now = new Date();
    if (now.toDateString() === today.toDateString()) return;
    const onToday = view.getMonth() === today.getMonth() && view.getFullYear() === today.getFullYear();
    today = now;
    if (onToday) view = new Date(now.getFullYear(), now.getMonth(), 1);
    render();
  });
  render();
  },
});

/* ---- Sticky note ------------------------------------------------------- */

registerWidget('note', {
  title: 'Note',
  render(el, ctx, { source }) {
    const holder = document.createElement('div');
    holder.innerHTML = source;
    const area = document.createElement('textarea');
    area.className = 'gl-note__text';
    area.setAttribute('aria-label', ctx.title);
    area.spellcheck = false;
    // data-gl-readonly: a note for reading (the page's own text, not saved).
    if (ctx.data.glReadonly !== undefined && ctx.data.glReadonly !== 'false') {
      area.readOnly = true;
      area.value = holder.textContent.trim();
    } else {
      area.value = ctx.store.get('text', null) ?? holder.textContent.trim();
      area.addEventListener('input', () => ctx.store.set('text', area.value));
    }
    el.append(area);
  },
});

/* ---- Tip of the day ---------------------------------------------------- */

export const tips = [
  'Double-click a title bar to roll the window up like a window shade.',
  'Hold Alt and press an underlined letter to open that menu.',
  'Arrow keys work in menus, tabs and lists. The mouse is strictly optional.',
  'Tired of blue? The Scheme box in the toolbar has three other moods.',
  'Drag the desktop widgets wherever you like. They don’t mind.',
  'The status bar knows things. Keep half an eye on it.',
  'If a dialog asks whether you’re sure, you probably aren’t.',
  'Today’s forecast: 100% chance of gradients.',
  'Remember to defragment your feelings at least once a month.',
  'A sticky note on the desktop is worth two in the bin.',
  'Some say the default theme is the best one. They have never seen Ember.',
  'Uptime is a lifestyle.',
];

registerWidget('tip', {
  title: 'Did you know…',
  render(el, ctx, { source }) {
  // Tips from the markup's list items if it has any; the built-in set otherwise.
  const holder = document.createElement('div');
  holder.innerHTML = source;
  const list = [...holder.querySelectorAll('li')].map((li) => li.textContent.trim()).filter(Boolean);
  const items = list.length ? list : tips;
  const box = document.createElement('div');
  const base = new URL('../icons/tip.svg', import.meta.url);
  box.innerHTML = `
    <div class="gl-tip">
      <img class="gl-tip__icon" src="${base}" alt="">
      <p class="gl-tip__text" aria-live="polite"></p>
    </div>
    <div class="gl-tip__foot">
      <span class="gl-tip__count"></span>
      <button class="gl-widget__button" type="button">Next tip ›</button>
    </div>`;
  el.append(box);
  const text = box.querySelector('.gl-tip__text');
  const count = box.querySelector('.gl-tip__count');
  let i = new Date().getDate() % items.length; // a different tip each day
  const show = () => {
    text.textContent = items[i];
    count.textContent = `Tip ${i + 1} of ${items.length}`;
  };
  box.querySelector('button').addEventListener('click', () => {
    i = (i + 1) % items.length;
    show();
  });
  show();
  },
});

/* ---- System monitor ---------------------------------------------------- */

registerWidget('monitor', {
  title: 'System monitor',
  render(el, ctx) {
  const W = 180;
  const H = 62;
  const N = 60; // one sample a second
  const grid = [1, 2, 3].map((i) => `<line class="gl-monitor__grid" x1="0" x2="${W}" y1="${(H / 4) * i}" y2="${(H / 4) * i}"/>`).join('')
    + Array.from({ length: 5 }, (_, i) => `<line class="gl-monitor__grid" y1="0" y2="${H}" x1="${(W / 6) * (i + 1)}" x2="${(W / 6) * (i + 1)}"/>`).join('');
  const box = document.createElement('div');
  box.innerHTML = `
    <svg class="gl-monitor__screen" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Frame rate over the last minute">
      ${grid}<path class="gl-monitor__area"/><path class="gl-monitor__trace"/>
    </svg>
    <dl class="gl-monitor__readout">
      <dt>Frame rate</dt><dd data-k="fps">–</dd>
      <dt>Uptime</dt><dd data-k="up">0:00</dd>
    </dl>`;
  el.append(box);

  const trace = box.querySelector('.gl-monitor__trace');
  const area = box.querySelector('.gl-monitor__area');
  const fpsOut = box.querySelector('[data-k="fps"]');
  const upOut = box.querySelector('[data-k="up"]');
  const samples = [];
  const born = performance.now();
  let frames = 0;
  ctx.frames(() => frames++);

  const draw = () => {
    const max = Math.max(60, ...samples);
    const pts = samples.map((v, i) => [W - (samples.length - 1 - i) * (W / (N - 1)), H - 3 - (v / max) * (H - 8)]);
    if (pts.length < 2) return;
    const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
    trace.setAttribute('d', line);
    area.setAttribute('d', `${line}L${W} ${H}L${pts[0][0].toFixed(1)} ${H}z`);
  };

  const fmtUp = (ms) => {
    const t = Math.floor(ms / 1000);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = String(t % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  };

  let first = true;
  ctx.onShow(() => (first = true));
  ctx.every(1000, () => {
    // The first tick after showing covers no full second; background tabs
    // don't paint. Record nothing rather than a false low.
    if (first) first = false;
    else if (!document.hidden) {
      samples.push(frames);
      if (samples.length > N) samples.shift();
      fpsOut.textContent = `${frames} fps`;
      draw();
    }
    frames = 0;
    upOut.textContent = fmtUp(performance.now() - born);
  });
  },
});

/* ---- Card: any HTML, with the widget chrome ----------------------------- */

registerWidget('card', {
  title: 'Widget',
  keepContent: true,
  render() {},
});
