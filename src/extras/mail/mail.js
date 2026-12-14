/**
 * Mail: a small mail client for writing to one person. Messages go to a
 * contact endpoint you run; replies come by ordinary email, so this app only
 * ever sends.
 *
 *   <div class="gl-window__body" data-gl-app="mail"
 *        data-gl-endpoint="https://example.com/contact" data-gl-to="Colin Weir"></div>
 *
 * - Folders: New Message and Sent. What you've sent is kept in this browser
 *   (localStorage), and an unsent message is kept as a draft.
 * - Send POSTs JSON { name, email, subject, message, website } to the
 *   endpoint. website is a hidden field people leave empty (bots don't).
 *   The endpoint answers { ok: true }, or { error } with one of rate,
 *   challenge, invalid, origin, server.
 * - Before sending it emits a cancelable `gl-mail-send` with
 *   { message, wait(promise) }: add fields (a CAPTCHA token, say) to
 *   message, and pass wait() a promise to hold the send until it settles;
 *   reject it with Error('challenge') (or another error name) to say why.
 *   Emits `gl-mail-sent` { message } after a send succeeds.
 * Labels can be changed with data-gl-* attributes (see LABELS).
 */

const css = new URL('./mail.css', import.meta.url).href;
if (!document.querySelector(`link[href="${css}"]`)) {
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: css }));
}

const LABELS = {
  compose: 'New Message',
  sent: 'Sent',
  send: 'Send',
  to: 'To',
  name: 'From',
  email: 'Email',
  subject: 'Subject',
  sending: 'Sending…',
  done: 'Message sent.',
  rate: 'Too many messages. Try again in a minute.',
  challenge: "Couldn't check that you're a person. Try again.",
  invalid: 'Check the email address and the message.',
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

function mount(el) {
  const L = { ...LABELS };
  for (const k of Object.keys(L)) {
    const v = el.dataset[`gl${k[0].toUpperCase()}${k.slice(1)}Label`];
    if (v) L[k] = v;
  }
  const id = `gl-mail-${++uid}`;
  el.classList.add('gl-mail');

  // Folders
  const folders = h('nav', { className: 'gl-mail__folders', ariaLabel: 'Folders' });
  const composeBtn = h('button', { type: 'button', className: 'gl-mail__folder' }, h('span', { textContent: L.compose }));
  const sentList = h('ul', { className: 'gl-mail__sent' });
  const sentHead = h('div', { className: 'gl-mail__folder-head' });
  folders.append(composeBtn, sentHead, sentList);

  // Compose
  const field = (key, props = {}) => {
    const input = h(props.tag ?? 'input', { className: 'gl-textfield', id: `${id}-${key}`, name: key, ...props });
    delete input.tag;
    return [h('label', { htmlFor: input.id, textContent: L[key] }), input];
  };
  const [toLabel, to] = field('to', { readOnly: true, value: el.dataset.glTo ?? '', tabIndex: -1 });
  const [nameLabel, name] = field('name', { autocomplete: 'name', maxLength: 100 });
  const [emailLabel, email] = field('email', { type: 'email', autocomplete: 'email', required: true, maxLength: 254 });
  const [subjectLabel, subject] = field('subject', { maxLength: 200 });
  const body = h('textarea', { className: 'gl-textfield gl-mail__body', name: 'message', required: true, maxLength: 5000, ariaLabel: 'Message' });
  const trap = h('input', { name: 'website', tabIndex: -1, autocomplete: 'off', className: 'gl-mail__trap', ariaHidden: 'true' });
  const send = h('button', { type: 'submit', className: 'gl-button gl-button--default gl-mail__send' }, L.send);
  const status = h('p', { className: 'gl-mail__status', role: 'status' });
  const progress = h('progress', { className: 'gl-progress gl-mail__progress', max: 100, value: 0, hidden: true });

  const form = h(
    'form',
    { className: 'gl-mail__compose', noValidate: true },
    h('div', { className: 'gl-mail__toolbar' }, send, progress, status),
    h('div', { className: 'gl-form gl-mail__head' }, toLabel, to, nameLabel, name, emailLabel, email, subjectLabel, subject),
    body,
    trap,
  );

  // Reading a sent message
  const reader = h('article', { className: 'gl-mail__reader', hidden: true, tabIndex: -1 });

  el.append(folders, h('div', { className: 'gl-mail__pane' }, form, reader));

  // Drafts: whatever's typed is kept until it's sent.
  const draft = store.get(DRAFT, {});
  name.value = draft.name ?? '';
  email.value = draft.email ?? '';
  subject.value = draft.subject ?? '';
  body.value = draft.message ?? '';
  form.addEventListener('input', () =>
    store.set(DRAFT, { name: name.value, email: email.value, subject: subject.value, message: body.value }),
  );

  const showCompose = () => {
    reader.hidden = true;
    form.hidden = false;
    composeBtn.setAttribute('aria-current', 'page');
    for (const b of sentList.querySelectorAll('[aria-current]')) b.removeAttribute('aria-current');
  };

  const showSent = (m, btn) => {
    form.hidden = true;
    composeBtn.removeAttribute('aria-current');
    for (const b of sentList.querySelectorAll('button')) b.toggleAttribute('aria-current', b === btn);
    btn?.setAttribute('aria-current', 'page');
    const when = new Date(m.date);
    reader.replaceChildren(
      h('h2', { className: 'gl-mail__subject', textContent: m.subject || '—' }),
      h(
        'dl',
        { className: 'gl-mail__meta' },
        h('dt', { textContent: L.to }),
        h('dd', { textContent: m.to }),
        h('dt', { textContent: L.name }),
        h('dd', { textContent: m.name ? `${m.name} <${m.email}>` : m.email }),
        h('dt', { textContent: 'Date' }),
        h('dd', { textContent: when.toLocaleString() }),
      ),
      h('div', { className: 'gl-mail__text', textContent: m.message }),
    );
    reader.hidden = false;
  };

  const renderSent = () => {
    const sent = store.get(SENT, []);
    sentHead.textContent = sent.length ? `${L.sent} (${sent.length})` : L.sent;
    sentList.replaceChildren(
      ...sent
        .slice()
        .reverse()
        .map((m) => {
          const b = h(
            'button',
            { type: 'button', className: 'gl-mail__item' },
            h('b', { textContent: m.subject || m.message.slice(0, 40) }),
            h('time', { dateTime: m.date, textContent: new Date(m.date).toLocaleDateString() }),
          );
          b.addEventListener('click', () => showSent(m, b));
          return h('li', {}, b);
        }),
    );
  };

  composeBtn.addEventListener('click', () => {
    showCompose();
    (email.value ? body : name).focus();
  });

  const say = (text, bad = false) => {
    status.textContent = text;
    status.classList.toggle('is-error', bad);
  };

  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!email.checkValidity() || !body.value.trim()) {
      say(L.invalid, true);
      (email.checkValidity() ? body : email).focus();
      return;
    }
    const message = {
      name: name.value.trim(),
      email: email.value.trim(),
      subject: subject.value.trim(),
      message: body.value.trim(),
      website: trap.value,
    };
    const waits = [];
    const ev = new CustomEvent('gl-mail-send', {
      bubbles: true,
      cancelable: true,
      detail: { message, wait: (p) => waits.push(p) },
    });
    if (!el.dispatchEvent(ev)) return;

    busy = true;
    send.disabled = true;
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
      // A wait() promise can reject with Error('challenge') and so on.
      if (L[err?.message]) error = err.message;
    }
    clearInterval(tick);
    busy = false;
    send.disabled = false;

    if (error) {
      progress.hidden = true;
      say(L[error], true);
      return;
    }
    progress.value = 100;
    const record = { to: to.value, name: message.name, email: message.email, subject: message.subject, message: message.message, date: new Date().toISOString() };
    store.set(SENT, [...store.get(SENT, []), record]);
    // Keep who they are for next time; clear the message itself.
    subject.value = '';
    body.value = '';
    store.set(DRAFT, { name: name.value, email: email.value });
    renderSent();
    setTimeout(() => {
      progress.hidden = true;
      say(L.done);
      showSent(record, sentList.querySelector('button'));
    }, 300);
    el.dispatchEvent(new CustomEvent('gl-mail-sent', { bubbles: true, detail: { message: record } }));
  });

  renderSent();
  showCompose();
  el.mail = { compose: showCompose };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initMail());
else initMail();
