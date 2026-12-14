import { once, emit } from './util.js';
import { float, drag, narrow } from './window.js';

/**
 * Desktop widgets.
 *
 *   <div class="gl-widgets">
 *     <section class="gl-widget" data-gl-widget="clock" data-gl-draggable></section>
 *     <section class="gl-widget" data-gl-widget="calendar" data-gl-draggable></section>
 *     <section class="gl-widget" data-gl-widget="note" data-gl-note-id="home">Default text</section>
 *     <section class="gl-widget" data-gl-widget="tip"></section>
 *     <section class="gl-widget" data-gl-widget="monitor"></section>
 *   </div>
 *
 * Every widget gets a remove button (emits a cancelable `gl-widget-close`).
 * data-gl-draggable lets it be dragged anywhere on the desktop (not on phones).
 * Optional data-gl-title overrides the widget's heading.
 */

const kinds = { clock, calendar, note, tip, monitor };
let uid = 0;

export function initWidgets(root = document) {
  for (const el of root.querySelectorAll('[data-gl-widget]')) {
    if (!once(el, 'widget')) continue;
    const kind = kinds[el.dataset.glWidget];
    if (!kind) continue;
    el.classList.add('gl-widget', `gl-widget--${el.dataset.glWidget}`);
    const label = kind(el);
    chrome(el, el.dataset.glTitle ?? label);
  }
}

/* ---- Shared chrome: label, close button, dragging ---------------------- */

function chrome(el, label) {
  el.setAttribute('aria-label', label);
  if (!el.hasAttribute('role')) el.setAttribute('role', 'region');

  const close = document.createElement('button');
  close.className = 'gl-widget__close';
  close.type = 'button';
  close.setAttribute('aria-label', `Remove ${label}`);
  close.title = 'Remove';
  close.addEventListener('click', () => {
    if (emit(el, 'gl-widget-close', { kind: el.dataset.glWidget }, true)) el.hidden = true;
  });
  el.prepend(close);

  if (!el.hasAttribute('data-gl-draggable')) return;
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || narrow.matches) return;
    if (e.target.closest('button, input, textarea, select, a, [contenteditable]')) return;
    float(el);
    el.classList.add('is-dragging');
    const x0 = el.offsetLeft;
    const y0 = el.offsetTop;
    drag(
      e,
      (dx, dy) => {
        el.style.left = `${x0 + dx}px`;
        el.style.top = `${Math.max(0, y0 + dy)}px`;
      },
      () => el.classList.remove('is-dragging')
    );
  });
}

function heading(el, text) {
  const h = document.createElement('h2');
  h.className = 'gl-widget__title';
  h.textContent = el.dataset.glTitle ?? text;
  el.append(h);
  return h.textContent;
}

/** Run fn now and then at the start of every following second. */
function everySecond(fn) {
  fn();
  const tick = () => {
    fn();
    setTimeout(tick, 1000 - (Date.now() % 1000));
  };
  setTimeout(tick, 1000 - (Date.now() % 1000));
}

/* ---- Clock ------------------------------------------------------------- */

function clock(el) {
  const id = `glc${++uid}`;
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const major = i % 5 === 0;
    return `<line class="gl-clock__tick${major ? ' gl-clock__tick--major' : ''}" x1="50" y1="${major ? 9.5 : 10}" x2="50" y2="${major ? 15 : 12.5}" transform="rotate(${i * 6} 50 50)"/>`;
  }).join('');
  const numerals = [12, 3, 6, 9]
    .map((n, i) => {
      const a = (i * Math.PI) / 2;
      return `<text class="gl-clock__numeral" x="${50 + 28 * Math.sin(a)}" y="${50 - 28 * Math.cos(a)}">${n}</text>`;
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
      <ellipse cx="50" cy="28" rx="34" ry="20" fill="url(#${id}g)"/>
    </svg>
    <div class="gl-clock__digital" role="timer" aria-live="off"></div>`;

  const hand = (k) => el.querySelector(`[data-hand="${k}"]`);
  const [h, m, s] = ['h', 'm', 's'].map(hand);
  const digital = el.querySelector('.gl-clock__digital');
  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

  everySecond(() => {
    const now = new Date();
    const sec = now.getSeconds();
    const min = now.getMinutes() + sec / 60;
    const hr = (now.getHours() % 12) + min / 60;
    h.setAttribute('transform', `rotate(${hr * 30} 50 50)`);
    m.setAttribute('transform', `rotate(${min * 6} 50 50)`);
    s.setAttribute('transform', `rotate(${sec * 6} 50 50)`);
    digital.innerHTML = `<b>${timeFmt.format(now)}</b><span>${dayFmt.format(now)}</span>`;
  });
  return 'Clock';
}

/* ---- Calendar ---------------------------------------------------------- */

function calendar(el) {
  const label = heading(el, 'Calendar');
  const box = document.createElement('div');
  el.append(box);

  const today = new Date();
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

  render();
  return label;
}

/* ---- Sticky note ------------------------------------------------------- */

function note(el) {
  const initial = el.textContent.trim();
  el.textContent = '';
  const label = heading(el, 'Note');
  const key = `gl-note:${el.dataset.glNoteId ?? 'default'}`;
  const area = document.createElement('textarea');
  area.className = 'gl-note__text';
  area.setAttribute('aria-label', label);
  area.spellcheck = false;
  let saved = null;
  try {
    saved = localStorage.getItem(key);
  } catch {}
  area.value = saved ?? initial;
  area.addEventListener('input', () => {
    try {
      localStorage.setItem(key, area.value);
    } catch {}
  });
  el.append(area);
  return label;
}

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

function tip(el) {
  const label = heading(el, 'Did you know…');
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
  let i = new Date().getDate() % tips.length; // a different tip each day
  const show = () => {
    text.textContent = tips[i];
    count.textContent = `Tip ${i + 1} of ${tips.length}`;
  };
  box.querySelector('button').addEventListener('click', () => {
    i = (i + 1) % tips.length;
    show();
  });
  show();
  return label;
}

/* ---- System monitor ---------------------------------------------------- */

function monitor(el) {
  const label = heading(el, 'System monitor');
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
  const count = () => {
    frames++;
    requestAnimationFrame(count);
  };
  requestAnimationFrame(count);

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

  setInterval(() => {
    // Background tabs don't paint; record nothing rather than a false zero.
    if (!document.hidden) {
      samples.push(frames);
      if (samples.length > N) samples.shift();
      fpsOut.textContent = `${frames} fps`;
      draw();
    }
    frames = 0;
    upOut.textContent = fmtUp(performance.now() - born);
  }, 1000);
  return label;
}
