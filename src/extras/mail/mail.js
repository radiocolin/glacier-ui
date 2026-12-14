/**
 * Mail: a small mail client for writing to one person. Messages go to a
 * contact endpoint you run; replies come by ordinary email, so this app only
 * ever sends.
 *
 *   <div class="gl-window__body" data-gl-app="mail"
 *        data-gl-endpoint="https://example.com/contact" data-gl-to="Colin Weir"></div>
 *
 * - A toolbar (New, Send), a folder tree (Drafts, Sent) and either the
 *   message being written or the Sent list with a preview. Inside a window
 *   with a .gl-statusbar, progress and errors show there.
 * - The draft and everything sent are kept in this browser (localStorage).
 * - Send POSTs JSON { email, subject, message, website } to the endpoint.
 *   website is a hidden field people leave empty (bots don't). The endpoint
 *   answers { ok: true }, or { error } with one of rate, challenge, invalid,
 *   origin, server.
 * - Before sending it emits a cancelable `gl-mail-send` with
 *   { message, wait(promise) }: add fields (a CAPTCHA token, say) to
 *   message, and pass wait() a promise to hold the send until it settles;
 *   reject it with Error('challenge') (or another error name) to say why.
 *   Emits `gl-mail-sent` { message } after a send succeeds.
 * Labels can be changed with data-gl-*-label attributes (see LABELS).
 */

import { initListviews } from '../../js/listview.js';

const css = new URL('./mail.css', import.meta.url).href;
if (!document.querySelector(`link[href="${css}"]`)) {
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: css }));
}
const icon = (name) => new URL(`../../icons/${name}.svg`, import.meta.url).href;

const LABELS = {
  new: 'New',
  send: 'Send',
  drafts: 'Drafts',
  sent: 'Sent',
  to: 'To:',
  from: 'From:',
  subject: 'Subject:',
  date: 'Date:',
  subjectColumn: 'Subject',
  dateColumn: 'Date',
  sending: 'Sending…',
  done: 'Message sent.',
  rate: 'Too many messages. Try again in a minute.',
  challenge: "Couldn't check that you're a person. Try again.",
  invalid: 'Check your email address and the message.',
  failed: "Couldn't send. Check your connection and try again.",
};

const SENT = 'gl-mail-sent';
const DRAFT = 'gl-mail-draft';
const store = {
  get(k, fallback) {
    try {
      return JSON.parse(localStorage.getItem(k)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
};

const built = new WeakSet();
let uid = 0;

export function initMail(root = document) {
  for (const el of root.querySelectorAll('[data-gl-app="mail"]')) {
    if (built.has(el)) continue;
    built.add(el);
    mount(el);
  }
}

const h = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null));
  return n;
};
const img = (name, size = '') => h('img', { className: `gl-icon ${size}`, src: icon(name), alt: '' });

function mount(el) {
  const L = { ...LABELS };
  for (const k of Object.keys(L)) {
    const v = el.dataset[`gl${k[0].toUpperCase()}${k.slice(1)}Label`];
    if (v) L[k] = v;
  }
  const id = `gl-mail-${++uid}`;
  el.classList.add('gl-mail');

  // Toolbar
  const newBtn = h('button', { type: 'button', className: 'gl-toolbar__button' }, img('mail'), L.new);
  const sendBtn = h('button', { type: 'submit', className: 'gl-toolbar__button' }, img('send'), L.send);
  sendBtn.setAttribute('form', `${id}-form`);
  const toolbar = h('div', { className: 'gl-toolbar gl-mail__toolbar', role: 'toolbar', ariaLabel: 'Mail' }, newBtn, sendBtn);

  // Folders
  const folder = (name, label) => {
    const count = h('span', { className: 'gl-mail__count' });
    const b = h('button', { type: 'button', className: 'gl-mail__folder' }, img(name, 'gl-icon--16'), h('span', { textContent: label }), count);
    b.count = count;
    return b;
  };
  const draftsBtn = folder('drafts', L.drafts);
  const sentBtn = folder('send', L.sent);
  const folders = h('nav', { className: 'gl-mail__folders', ariaLabel: 'Folders' }, h('ul', {}, h('li', {}, draftsBtn), h('li', {}, sentBtn)));

  // Compose
  const row = (key, control) => {
    control.id = `${id}-${key}`;
    return [h('label', { htmlFor: control.id, textContent: L[key] }), control];
  };
  const to = h('span', { className: 'gl-mail__to', textContent: el.dataset.glTo ?? '' });
  const email = h('input', { className: 'gl-textfield', type: 'email', name: 'email', autocomplete: 'email', required: true, maxLength: 254 });
  const subject = h('input', { className: 'gl-textfield', name: 'subject', maxLength: 200 });
  const body = h('textarea', { className: 'gl-mail__body', name: 'message', required: true, maxLength: 5000, ariaLabel: 'Message' });
  const trap = h('input', { name: 'website', tabIndex: -1, autocomplete: 'off', className: 'gl-mail__trap', ariaHidden: 'true' });
  const form = h(
    'form',
    { className: 'gl-mail__compose', id: `${id}-form`, noValidate: true },
    h('div', { className: 'gl-mail__head' }, h('span', { className: 'gl-mail__label', textContent: L.to }), to, ...row('from', email), ...row('subject', subject)),
    body,
    trap,
  );

  // Sent: a list above a preview
  const tbody = h('tbody');
  const table = h(
    'table',
    { className: 'gl-listview' },
    h('thead', {}, h('tr', {}, h('th', { textContent: L.subjectColumn }), h('th', { textContent: L.dateColumn }))),
    tbody,
  );
  const reader = h('article', { className: 'gl-mail__reader', tabIndex: -1 });
  const sentView = h('div', { className: 'gl-mail__sentview', hidden: true }, h('div', { className: 'gl-listview-frame gl-mail__list' }, table), reader);

  el.append(toolbar, h('div', { className: 'gl-mail__main' }, folders, h('div', { className: 'gl-mail__pane' }, form, sentView)));
  initListviews(el);

  // Status: in the window's status bar when there is one.
  const status = h('span', { className: 'gl-statusbar__text gl-mail__status', role: 'status' });
  const progress = h('progress', { className: 'gl-progress gl-mail__progress', max: 100, value: 0, hidden: true });
  const bar = el.closest('.gl-window')?.querySelector('.gl-statusbar');
  if (bar) bar.prepend(status, progress);
  else el.append(h('div', { className: 'gl-statusbar' }, status, progress));
  const say = (text, bad = false) => {
    status.textContent = text;
    status.classList.toggle('is-error', bad);
  };

  // The draft: whatever's typed is kept until it's sent.
  const draft = store.get(DRAFT, {});
  email.value = draft.email ?? '';
  subject.value = draft.subject ?? '';
  body.value = draft.message ?? '';
  const saveDraft = () => store.set(DRAFT, { email: email.value, subject: subject.value, message: body.value });
  form.addEventListener('input', saveDraft);

  const open = (which) => {
    const composing = which === 'drafts';
    form.hidden = !composing;
    sentView.hidden = composing;
    sendBtn.disabled = !composing;
    draftsBtn.toggleAttribute('aria-current', composing);
    sentBtn.toggleAttribute('aria-current', !composing);
  };

  const show = (m) => {
    reader.replaceChildren(
      h('h2', { className: 'gl-mail__subject', textContent: m.subject || '—' }),
      h(
        'dl',
        { className: 'gl-mail__meta' },
        h('dt', { textContent: L.from }),
        h('dd', { textContent: m.email }),
        h('dt', { textContent: L.to }),
        h('dd', { textContent: m.to }),
        h('dt', { textContent: L.date }),
        h('dd', { textContent: new Date(m.date).toLocaleString() }),
      ),
      h('div', { className: 'gl-mail__text', textContent: m.message }),
    );
  };

  let sent = [];
  const renderSent = () => {
    sent = store.get(SENT, []).slice().reverse();
    sentBtn.count.textContent = sent.length ? `(${sent.length})` : '';
    tbody.replaceChildren(
      ...sent.map((m, i) =>
        h(
          'tr',
          { tabIndex: i ? -1 : 0 },
          h('td', { textContent: m.subject || m.message.slice(0, 60) }),
          h('td', { textContent: new Date(m.date).toLocaleDateString() }),
        ),
      ),
    );
    for (const [i, r] of [...tbody.rows].entries()) r.setAttribute('aria-selected', String(i === 0));
    if (sent[0]) show(sent[0]);
    else reader.replaceChildren();
  };
  table.addEventListener('gl-select', (e) => {
    e.stopPropagation();
    show(sent[e.detail.index]);
  });
  table.addEventListener('gl-activate', (e) => e.stopPropagation());

  const compose = () => {
    open('drafts');
    (email.value ? (subject.value ? body : subject) : email).focus();
  };
  newBtn.addEventListener('click', compose);
  draftsBtn.addEventListener('click', compose);
  sentBtn.addEventListener('click', () => open('sent'));

  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!email.checkValidity() || !body.value.trim()) {
      say(L.invalid, true);
      (email.checkValidity() ? body : email).focus();
      return;
    }
    const message = { email: email.value.trim(), subject: subject.value.trim(), message: body.value.trim(), website: trap.value };
    const waits = [];
    const ev = new CustomEvent('gl-mail-send', { bubbles: true, cancelable: true, detail: { message, wait: (p) => waits.push(p) } });
    if (!el.dispatchEvent(ev)) return;

    busy = true;
    sendBtn.disabled = true;
    progress.hidden = false;
    progress.value = 10;
    say(L.sending);
    const tick = setInterval(() => (progress.value = Math.min(90, progress.value + 8)), 120);
    let error = 'failed';
    try {
      await Promise.all(waits);
      const res = await fetch(el.dataset.glEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
      });
      const out = await res.json().catch(() => ({}));
      error = res.ok && out.ok ? null : (L[out.error] && out.error) || 'failed';
    } catch (err) {
      if (L[err?.message]) error = err.message;
    }
    clearInterval(tick);
    busy = false;
    sendBtn.disabled = form.hidden;

    if (error) {
      progress.hidden = true;
      say(L[error], true);
      return;
    }
    progress.value = 100;
    const record = { to: to.textContent, email: message.email, subject: message.subject, message: message.message, date: new Date().toISOString() };
    store.set(SENT, [...store.get(SENT, []), record]);
    // Keep their address for next time; clear the message itself.
    subject.value = '';
    body.value = '';
    saveDraft();
    renderSent();
    setTimeout(() => {
      progress.hidden = true;
      say(L.done);
      open('sent');
    }, 300);
    el.dispatchEvent(new CustomEvent('gl-mail-sent', { bubbles: true, detail: { message: record } }));
  });

  renderSent();
  open('drafts');
  el.mail = { compose };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initMail());
else initMail();
