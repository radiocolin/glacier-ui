/**
 * Mail: a compose window for writing to one person. Messages go to a contact
 * endpoint you run; replies come by ordinary email.
 *
 *   <div class="gl-window__body" data-gl-app="mail"
 *        data-gl-endpoint="https://example.com/contact" data-gl-to="Colin Weir"></div>
 *
 * - A Send button, To (fixed), From (their email address, checked as they
 *   leave the field), Subject and the message. data-gl-from-placeholder sets
 *   the From field's placeholder. Inside a window with a .gl-statusbar, progress and errors show
 *   there. What's typed is kept in this browser until it's sent.
 * - After a send the window shows the done message and OK, which closes
 *   the window (gl-close, as its close button does). Closed, it's ready for
 *   a new message.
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

const css = new URL('./mail.css', import.meta.url).href;
if (!document.querySelector(`link[href="${css}"]`)) {
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: css }));
}
const icon = (name) => new URL(`../../icons/${name}.svg`, import.meta.url).href;

const LABELS = {
  send: 'Send',
  to: 'To:',
  from: 'From:',
  subject: 'Subject:',
  sending: 'Sending…',
  done: 'Message sent successfully.',
  ok: 'OK',
  rate: 'Too many messages. Try again in a minute.',
  challenge: "Couldn't check that you're a person. Try again.",
  badEmail: 'Enter a valid email address.',
  empty: 'Write a message before sending.',
  invalid: 'Check your email address and the message.',
  failed: "Couldn't send. Check your connection and try again.",
};

const DRAFT = 'gl-mail-draft';
// Same rule as the endpoint should use: something@something.tld, no spaces.
const EMAIL = /^[^\s@<>",]+@[^\s@<>",.]+(\.[^\s@<>",.]+)+$/;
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

  const sendBtn = h('button', { type: 'submit', className: 'gl-toolbar__button' }, img('send'), L.send);
  sendBtn.setAttribute('form', `${id}-form`);
  const toolbar = h('div', { className: 'gl-toolbar gl-mail__toolbar', role: 'toolbar', ariaLabel: 'Message' }, sendBtn);

  const row = (key, control) => {
    control.id = `${id}-${key}`;
    return [h('label', { htmlFor: control.id, textContent: L[key] }), control];
  };
  const to = h('span', { className: 'gl-mail__to', textContent: el.dataset.glTo ?? '' });
  const email = h('input', {
    className: 'gl-textfield',
    type: 'email',
    name: 'email',
    autocomplete: 'email',
    required: true,
    maxLength: 254,
    placeholder: el.dataset.glFromPlaceholder ?? 'you@example.com',
  });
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
  const okBtn = h('button', { type: 'button', className: 'gl-button gl-button--default' }, L.ok);
  const doneView = h('div', { className: 'gl-mail__done', hidden: true }, h('p', { textContent: L.done }), okBtn);
  el.append(toolbar, form, doneView);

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

  // What's typed is kept until it's sent.
  const draft = store.get(DRAFT, {});
  email.value = draft.email ?? '';
  subject.value = draft.subject ?? '';
  body.value = draft.message ?? '';
  const saveDraft = () => store.set(DRAFT, { email: email.value, subject: subject.value, message: body.value });
  form.addEventListener('input', () => {
    saveDraft();
    if (!busy && !status.classList.contains('is-error')) say('');
  });

  // From: checked when they leave the field, then as they fix it.
  const validEmail = () => EMAIL.test(email.value.trim());
  const markEmail = () => {
    const bad = email.value.trim() !== '' && !validEmail();
    email.setAttribute('aria-invalid', String(bad));
    if (bad) say(L.badEmail, true);
    else if (status.textContent === L.badEmail) say('');
    return !bad;
  };
  email.addEventListener('blur', markEmail);
  email.addEventListener('input', () => {
    if (email.getAttribute('aria-invalid') === 'true') markEmail();
  });
  body.addEventListener('input', () => {
    if (status.textContent === L.empty && body.value.trim()) say('');
  });

  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!validEmail()) {
      email.setAttribute('aria-invalid', 'true');
      say(L.badEmail, true);
      email.focus();
      return;
    }
    if (!body.value.trim()) {
      say(L.empty, true);
      body.focus();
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
    sendBtn.disabled = false;

    if (error) {
      progress.hidden = true;
      say(L[error], true);
      return;
    }
    progress.value = 100;
    // Keep their address for next time; clear the message itself.
    subject.value = '';
    body.value = '';
    saveDraft();
    setTimeout(() => {
      progress.hidden = true;
      say('');
      toolbar.hidden = true;
      form.hidden = true;
      doneView.hidden = false;
      okBtn.focus();
    }, 300);
    el.dispatchEvent(new CustomEvent('gl-mail-sent', { bubbles: true, detail: { message } }));
  });

  // Back to a new message: after OK, or once the window is closed.
  const reset = () => {
    doneView.hidden = true;
    toolbar.hidden = false;
    form.hidden = false;
  };
  const win = el.closest('.gl-window');
  okBtn.addEventListener('click', () => {
    const close = win?.querySelector('[data-gl-window="close"]');
    if (close) close.click();
    else reset();
  });
  if (win) {
    new MutationObserver(() => {
      if (win.hidden && !doneView.hidden) reset();
    }).observe(win, { attributes: true, attributeFilter: ['hidden'] });
  }

  el.mail = { focus: () => (email.value ? (subject.value ? body : subject) : email).focus() };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initMail());
else initMail();
