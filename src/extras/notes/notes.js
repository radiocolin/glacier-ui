/**
 * Notes: a list of documents beside a reading pane, for a blog or any set of
 * pages. Every note is a real page, so links, search engines and reloads
 * work; inside the app, choosing one swaps it in without leaving the page.
 *
 *   <div class="gl-window__body" data-gl-app="notes">
 *     <nav class="gl-notes__list" aria-label="Notes">
 *       <ul>
 *         <li><a href="/blog/first/" aria-current="page">First <time datetime="2026-03-20">Mar 20</time></a></li>
 *         <li><a href="/blog/second/">Second <time datetime="2026-01-30">Jan 30</time></a></li>
 *       </ul>
 *     </nav>
 *     <article class="gl-notes__doc">…the current note, rendered by the server…</article>
 *   </div>
 *
 * - A note's page must contain the same app; its .gl-notes__doc is what's
 *   swapped in. With none current, the first note loads when the app is shown.
 * - The address bar follows the open note (history.pushState); Back works.
 * - On narrow screens the list and the note take turns, with a Back button.
 * Emits `gl-note` { href, title } when a note is shown.
 */

const css = new URL('./notes.css', import.meta.url).href;
if (!document.querySelector(`link[href="${css}"]`)) {
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: css }));
}

const built = new WeakSet();

export function initNotes(root = document) {
  for (const el of root.querySelectorAll('[data-gl-app="notes"]')) {
    if (built.has(el)) continue;
    built.add(el);
    mount(el);
  }
}

function mount(el) {
  el.classList.add('gl-notes');
  const list = el.querySelector('.gl-notes__list');
  const doc = el.querySelector('.gl-notes__doc');
  const links = () => [...list.querySelectorAll('a[href]')];
  doc.tabIndex = -1;

  const back = Object.assign(document.createElement('button'), {
    type: 'button',
    className: 'gl-button gl-notes__back',
    textContent: el.dataset.glBack ?? 'Back',
  });
  back.addEventListener('click', () => {
    el.classList.remove('is-reading');
    list.querySelector('[aria-current="page"]')?.focus();
  });
  doc.before(back);

  const mark = (href) => {
    for (const a of links()) {
      if (a.href === href) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
  };

  let loading;
  const show = async (href, push = true) => {
    const target = new URL(href, location.href).href;
    mark(target);
    el.classList.add('is-reading');
    const job = (loading = fetch(target).then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.text();
    }));
    doc.setAttribute('aria-busy', 'true');
    try {
      const html = await job;
      if (job !== loading) return;
      const page = new DOMParser().parseFromString(html, 'text/html');
      const next = page.querySelector('[data-gl-app="notes"] .gl-notes__doc, .gl-notes__doc');
      if (!next) throw new Error('no .gl-notes__doc');
      doc.replaceChildren(...[...next.childNodes].map((n) => document.importNode(n, true)));
      // Relative links and images in the note resolve against its own page.
      for (const n of doc.querySelectorAll('[src], [href]')) {
        for (const at of ['src', 'href']) {
          const v = n.getAttribute(at);
          if (v && !/^(#|[a-z]+:)/i.test(v)) n.setAttribute(at, new URL(v, target).href);
        }
      }
      doc.scrollTop = 0;
      if (push && location.href !== target) history.pushState({ glNote: target }, '', target);
      if (page.title) document.title = page.title;
      el.dispatchEvent(new CustomEvent('gl-note', { bubbles: true, detail: { href: target, title: page.title } }));
    } catch (err) {
      console.warn(err);
      if (push) location.href = target;
    } finally {
      if (job === loading) doc.removeAttribute('aria-busy');
    }
  };

  list.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    show(a.href).then(() => doc.focus({ preventScroll: true }));
  });

  addEventListener('popstate', () => {
    if (links().some((a) => a.href === location.href)) show(location.href, false);
  });

  // Nothing current: open the first note once the app is shown.
  const current = list.querySelector('[aria-current="page"]');
  if (current) el.classList.add('is-reading');
  else {
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      if (!list.querySelector('[aria-current="page"]') && links()[0]) show(links()[0].href);
    });
    io.observe(el);
  }

  el.notes = { show };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initNotes());
else initNotes();
