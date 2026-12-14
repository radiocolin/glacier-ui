/**
 * Bluesky profile viewer: one account's profile and posts, read live from
 * Bluesky's public API (no sign-in, no key).
 *
 *   <script type="module">
 *     import './glacier-ui/src/extras/bluesky/bluesky.js';
 *   </script>
 *   <div class="gl-window__body" data-gl-app="bluesky" data-gl-handle="alice.bsky.social"></div>
 *
 * - data-gl-handle: the account's handle or DID.
 * - data-gl-filter: posts_no_replies (default), posts_with_replies,
 *   posts_with_media or posts_and_author_threads.
 * - data-gl-limit: posts per page (default 25).
 * - Or from script: mountBluesky(el, { handle, filter, limit }).
 * Posts open on bsky.app (click one, or its timestamp). Emits `gl-bluesky` { profile } once the profile loads.
 */

const API = 'https://public.api.bsky.app/xrpc/';

const css = new URL('./bluesky.css', import.meta.url).href;
if (!document.querySelector(`link[href="${css}"]`)) {
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: css }));
}

const built = new WeakSet();

export function initBluesky(root = document) {
  for (const el of root.querySelectorAll('[data-gl-app="bluesky"]')) {
    if (built.has(el)) continue;
    const d = el.dataset;
    mountBluesky(el, { handle: d.glHandle, filter: d.glFilter, limit: d.glLimit && +d.glLimit });
  }
}

export function mountBluesky(el, { handle, filter = 'posts_no_replies', limit = 25 } = {}) {
  built.add(el);
  el.classList.add('gl-bluesky');
  el.innerHTML = `
    <header class="gl-bluesky__profile" aria-busy="true"></header>
    <ol class="gl-bluesky__feed" aria-label="Posts" aria-busy="true"></ol>
    <div class="gl-bluesky__more" hidden><button class="gl-button" type="button">More</button></div>`;
  const head = el.querySelector('.gl-bluesky__profile');
  const feed = el.querySelector('.gl-bluesky__feed');
  const more = el.querySelector('.gl-bluesky__more');
  const button = more.querySelector('button');
  let cursor;

  const get = async (method, params) => {
    const res = await fetch(`${API}${method}?${new URLSearchParams(params)}`);
    if (!res.ok) throw new Error(`${method}: ${res.status}`);
    return res.json();
  };

  const page = async () => {
    button.disabled = true;
    feed.setAttribute('aria-busy', 'true');
    try {
      const data = await get('app.bsky.feed.getAuthorFeed', { actor: handle, filter, limit, ...(cursor && { cursor }) });
      feed.insertAdjacentHTML('beforeend', data.feed.map(item).join(''));
      cursor = data.cursor;
      more.hidden = !cursor || !data.feed.length;
    } catch (err) {
      console.warn(err);
      more.hidden = false;
    } finally {
      button.disabled = false;
      feed.removeAttribute('aria-busy');
    }
  };

  // Load once the viewer is first shown.
  const io = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    io.disconnect();
    get('app.bsky.actor.getProfile', { actor: handle })
      .then((p) => {
        head.innerHTML = profile(p);
        head.removeAttribute('aria-busy');
        el.dispatchEvent(new CustomEvent('gl-bluesky', { bubbles: true, detail: { profile: p } }));
      })
      .catch((err) => console.warn(err));
    page();
  });
  io.observe(el);
  button.addEventListener('click', page);

  // A click anywhere on a post opens it on bsky.app (its own links, images
  // and selected text aside); the timestamp is the keyboard's way there.
  feed.addEventListener('click', (e) => {
    const post = e.target.closest('.gl-bluesky__post');
    if (!post || e.target.closest('a, button') || getSelection()?.toString()) return;
    window.open(post.dataset.href, '_blank', 'noopener');
  });
}

/* -- Rendering ------------------------------------------------------------ */

function profile(p) {
  const url = `https://bsky.app/profile/${p.handle}`;
  return `
    ${p.banner ? `<img class="gl-bluesky__banner" src="${attr(p.banner)}" alt="">` : '<div class="gl-bluesky__banner"></div>'}
    <div class="gl-bluesky__who">
      ${p.avatar ? `<img class="gl-bluesky__avatar gl-bluesky__avatar--big" src="${attr(p.avatar)}" alt="">` : ''}
      <div>
        <h2 class="gl-bluesky__name"><a href="${attr(url)}">${esc(p.displayName || p.handle)}</a></h2>
        <div class="gl-bluesky__handle">@${esc(p.handle)}</div>
      </div>
    </div>
    ${p.description ? `<p class="gl-bluesky__bio">${linkify(p.description)}</p>` : ''}
    <dl class="gl-bluesky__counts">
      <div><dt>Posts</dt><dd>${count(p.postsCount)}</dd></div>
      <div><dt>Followers</dt><dd>${count(p.followersCount)}</dd></div>
      <div><dt>Following</dt><dd>${count(p.followsCount)}</dd></div>
    </dl>`;
}

function item({ post, reason }) {
  const a = post.author;
  const rkey = post.uri.split('/').pop();
  const url = `https://bsky.app/profile/${a.handle}/post/${rkey}`;
  const when = new Date(post.record.createdAt ?? post.indexedAt);
  const repost = reason?.$type === 'app.bsky.feed.defs#reasonRepost';
  return `
    <li class="gl-bluesky__post" data-href="${attr(url)}">
      ${repost ? `<div class="gl-bluesky__reason">Reposted by ${esc(reason.by.displayName || reason.by.handle)}</div>` : ''}
      <img class="gl-bluesky__avatar" src="${attr(a.avatar ?? '')}" alt="">
      <div class="gl-bluesky__main">
        <div class="gl-bluesky__meta">
          <span class="gl-bluesky__author">${esc(a.displayName || a.handle)}</span>
          <span class="gl-bluesky__handle">@${esc(a.handle)}</span>
          <a class="gl-bluesky__time" href="${attr(url)}"><time datetime="${when.toISOString()}" title="${attr(when.toLocaleString())}">${ago(when)}</time></a>
        </div>
        ${post.record.text ? `<p class="gl-bluesky__text">${rich(post.record.text, post.record.facets)}</p>` : ''}
        ${embed(post.embed)}
        <div class="gl-bluesky__stats">
          <span class="gl-bluesky__stat gl-bluesky__stat--replies" title="Replies">${count(post.replyCount)}</span>
          <span class="gl-bluesky__stat gl-bluesky__stat--reposts" title="Reposts">${count(post.repostCount)}</span>
          <span class="gl-bluesky__stat gl-bluesky__stat--likes" title="Likes">${count(post.likeCount)}</span>
        </div>
      </div>
    </li>`;
}

function embed(e) {
  if (!e) return '';
  switch (e.$type) {
    case 'app.bsky.embed.images#view':
      return `<div class="gl-bluesky__images gl-bluesky__images--${Math.min(e.images.length, 4)}">${e.images
        .map(
          (i) =>
            `<a href="${attr(i.fullsize)}"><img src="${attr(i.thumb)}" alt="${attr(i.alt ?? '')}" loading="lazy"${
              i.aspectRatio && e.images.length === 1 ? ` style="aspect-ratio:${i.aspectRatio.width}/${i.aspectRatio.height}"` : ''
            }></a>`
        )
        .join('')}</div>`;
    case 'app.bsky.embed.video#view':
      return e.thumbnail
        ? `<div class="gl-bluesky__images gl-bluesky__images--1 gl-bluesky__video"><img src="${attr(e.thumbnail)}" alt="${attr(e.alt ?? '')}" loading="lazy"${
            e.aspectRatio ? ` style="aspect-ratio:${e.aspectRatio.width}/${e.aspectRatio.height}"` : ''
          }></div>`
        : '';
    case 'app.bsky.embed.external#view': {
      const x = e.external;
      let host = '';
      try {
        host = new URL(x.uri).hostname;
      } catch {}
      return `<a class="gl-bluesky__card" href="${attr(safe(x.uri))}">
        ${x.thumb ? `<img src="${attr(x.thumb)}" alt="" loading="lazy">` : ''}
        <span><b>${esc(x.title || host)}</b>${x.description ? `<span>${esc(x.description)}</span>` : ''}<small>${esc(host)}</small></span>
      </a>`;
    }
    case 'app.bsky.embed.record#view':
      return quote(e.record);
    case 'app.bsky.embed.recordWithMedia#view':
      return embed(e.media) + quote(e.record.record);
    default:
      return '';
  }
}

function quote(r) {
  if (r?.$type !== 'app.bsky.embed.record#viewRecord') return '';
  const url = `https://bsky.app/profile/${r.author.handle}/post/${r.uri.split('/').pop()}`;
  return `<a class="gl-bluesky__quote" href="${attr(url)}">
    <span class="gl-bluesky__meta"><span class="gl-bluesky__author">${esc(r.author.displayName || r.author.handle)}</span>
    <span class="gl-bluesky__handle">@${esc(r.author.handle)}</span></span>
    <span>${esc(r.value?.text ?? '')}</span>
  </a>`;
}

/** Post text with its facets (links, mentions, tags), which count UTF-8 bytes. */
function rich(text, facets = []) {
  const bytes = new TextEncoder().encode(text);
  const dec = new TextDecoder();
  let out = '';
  let at = 0;
  for (const f of [...facets].sort((a, b) => a.index.byteStart - b.index.byteStart)) {
    const { byteStart, byteEnd } = f.index;
    if (byteStart < at || byteEnd > bytes.length) continue;
    out += esc(dec.decode(bytes.slice(at, byteStart)));
    const label = esc(dec.decode(bytes.slice(byteStart, byteEnd)));
    const feat = f.features?.[0] ?? {};
    const href =
      feat.$type === 'app.bsky.richtext.facet#link' ? safe(feat.uri)
      : feat.$type === 'app.bsky.richtext.facet#mention' ? `https://bsky.app/profile/${feat.did}`
      : feat.$type === 'app.bsky.richtext.facet#tag' ? `https://bsky.app/hashtag/${encodeURIComponent(feat.tag)}`
      : '';
    out += href ? `<a href="${attr(href)}">${label}</a>` : label;
    at = byteEnd;
  }
  return out + esc(dec.decode(bytes.slice(at)));
}

/** Plain text (a bio) with its bare links made clickable. */
function linkify(text) {
  return esc(text).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)"'])/g, '<a href="$1">$1</a>');
}

function ago(d) {
  const s = (Date.now() - d) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(s > 300 * 86400 && { year: 'numeric' }) });
}

const nf = new Intl.NumberFormat(undefined, { notation: 'compact' });
const count = (n) => nf.format(n ?? 0);
const safe = (u) => (/^https?:\/\//i.test(u ?? '') ? u : '#');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const attr = esc;

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initBluesky());
else initBluesky();
