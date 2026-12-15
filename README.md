# Glacier UI

A widget toolkit for the web in the style of a mid-2000s KDE desktop: glossy
gradients, 1px lit edges, dotted focus rectangles, mnemonic underlines, and
title bars you can double-click to shade.

It is the foundation for restyling websites as that kind of desktop. The end
goal is a full desktop shell with a panel, a taskbar and multiple windows.

- **No dependencies and no build step.** Link one CSS file and import one JS module.
- **Theme-able.** Every color comes from custom properties in `src/css/tokens.css`.
  It ships four schemes: Glacier, Graphite, Meadow and Ember.
- **Semantic HTML first.** Widgets are real `<button>`, `<input>`, `<select>`,
  `<progress>`, `<fieldset>` and `<table>` elements, so they work without JS
  and with assistive tech. The JS only adds behaviour.

## Try it

**Live demo:** <https://radiocolin.github.io/glacier-ui/>. It's redeployed from
`main` on every push by `.github/workflows/pages.yml`.

To run it locally:

```bash
npm run dev     # or: python3 -m http.server 8417
```

Then open <http://localhost:8417>. The page is the *Widget Gallery*, which is
also the visual reference for the toolkit.

(ES modules don't load from `file://`, so you need a local server.)

## Using it on a site

Sites pull Glacier UI in as a **git submodule pinned to a release tag**, so the
toolkit and the site are versioned separately. A site only changes when you move
its pin.

**Add it to a site** (once):

```bash
git submodule add https://github.com/radiocolin/glacier-ui.git assets/glacier-ui
git -C assets/glacier-ui checkout v0.1.0
git commit -am "Add Glacier UI v0.1.0"
```

```html
<link rel="stylesheet" href="/assets/glacier-ui/src/glacier.css">
<body class="gl">
  …
  <script type="module">
    import { init } from '/assets/glacier-ui/src/glacier.js';
    init();
  </script>
</body>
```

Everything is scoped under `.gl` and prefixed `gl-`, so it won't restyle the
rest of a page.

**Release a new version** (in this repo): commit, add a line to
`CHANGELOG.md`, then tag and push:

```bash
git tag v0.2.0 && git push origin main v0.2.0
```

**Move a site to the new version** (in the site's repo):

```bash
git -C assets/glacier-ui fetch --tags && git -C assets/glacier-ui checkout v0.2.0
git commit -am "Glacier UI v0.2.0"
```

A fresh clone of a site needs `git clone --recurse-submodules` (or
`git submodule update --init` afterwards). GitHub Pages fetches public
submodules on its own.

## Widgets

| Widget | Markup | Behaviour (JS) |
| --- | --- | --- |
| Desktop | `.gl-desktop`, `.gl-desktop-icon` | — |
| Window | `.gl-window` › `.gl-titlebar`, `.gl-window__body`, `.gl-window__footer` | shade, maximize, close (`gl-close`, cancelable); `data-gl-draggable` to move and resize |
| Menu bar | `.gl-menubar` › `.gl-menubar__item` › `.gl-menubar__button` + `.gl-menu` | click/hover, arrow keys, Esc, Alt+mnemonic (`data-gl-mnemonic`); emits `gl-activate` |
| Toolbar | `.gl-toolbar`, `.gl-toolbar__button`, `.gl-toolbar__separator` | — |
| Status bar | `.gl-statusbar`, `.gl-statusbar__text`, `.gl-statusbar__panel`, `.gl-sizegrip` | grip resizes a draggable window |
| Push button | `.gl-button`, `.gl-button--default` | — |
| Toggle button | `.gl-button[aria-pressed]` | toggles; `data-gl-group` makes them exclusive |
| Check box / radio | `label.gl-check > input` | native |
| Tabs | `.gl-tabs` › `.gl-tabs__list[role=tablist]` › `.gl-tab`, `.gl-tabs__panel` | click, arrow keys; emits `gl-tabchange` |
| Group box | `fieldset.gl-group > legend` | — |
| Text field | `input.gl-textfield`, `textarea.gl-textfield` | native |
| Combo box | `.gl-combo > select` (`.gl-combo--swatch` + `.gl-combo__swatch`) | native |
| Slider | `input[type=range].gl-slider` | `data-gl-output` / `data-gl-format` keep a label in sync |
| Progress bar | `progress.gl-progress` | native |
| List view | `.gl-listview-frame > table.gl-listview` | single selection, arrow keys; emits `gl-select`, `gl-activate` |
| Dashboard + widgets | `div.gl-dashboard#id[hidden]` › `section[data-gl-widget=clock\|calendar\|note\|tip\|monitor]`; any `[data-gl-dashboard-toggle="#id"]` opens it | a full-screen layer over the desktop (Tiger-style): Done, Escape or a backdrop click closes it; widgets drag but stay on screen; "+" opens a widget bar; positions, hidden widgets and notes persist; stacks in a scrolling column on phones |
| Layout helpers | `.gl-form`, `.gl-grid`, `.gl-stack`, `.gl-row`, `.gl-meter-row`, `.gl-spacer` | — |

Color schemes: `setScheme('graphite')` from `glacier.js`, or any
`<select>` / radio group marked `data-gl-scheme-select`. The choice is saved
in `localStorage`.

## Making your own widgets

The Dashboard is just markup, so swapping what's on it means editing that
markup. Built-in kinds and your own are made the same way, through a registry.

**Without JavaScript:**

```html
<div class="gl-dashboard" id="dashboard" hidden aria-label="Dashboard">
  <section data-gl-widget="card" data-gl-title="Now playing">Any <b>HTML</b></section>
  <section data-gl-widget="tip"><ul><li>Your own tips</li><li>…one per item</li></ul></section>
  <section data-gl-widget="note" data-gl-id="todo">Starting text</section>
</div>
<button data-gl-dashboard-toggle="#dashboard">Dashboard</button>
```

**A new kind** (or replace a built-in by registering its name again):

```js
import { init, registerWidget } from './glacier-ui/src/glacier.js';

registerWidget('weather', {
  title: 'Weather',   // heading + accessible name; data-gl-title overrides
  width: 208,         // card width; false = no card (draw your own shape)
  render(el, ctx) {
    const p = el.appendChild(document.createElement('p'));
    // Runs now and every 10 minutes, but only while the widget can be seen.
    ctx.every(600_000, async () => { p.textContent = await getForecast(ctx.data.glCity); });
    return () => { /* cleanup when the widget is removed */ };
  },
});
init();
```

`ctx` also has `frames(fn)` (an animation loop that pauses when unseen),
`onShow`/`onHide`, `store.get/set` (saved per widget, named by `data-gl-id`),
`data` (the element's `data-*`) and `signal` (aborts on removal). To wrap a
built-in, start from `getWidget('tip')`. Kinds can register before or after
`init()`.

**From script:** `addToDashboard(dash, 'weather', { title, id, data, html })`
adds a widget in free space; `el.remove()` takes one away. The widget bar keeps
up with both.

### Showcasing Tidbyt apps

`src/extras/pixel-display.js` is an optional kind, written only against the
public API (a good template for your own). It shows 64×32 renders on an LED
panel and rotates through them:

```bash
pixlet render my_app.star -o apps/my_app.webp
```

```html
<script type="module">
  import { init } from './glacier-ui/src/glacier.js';
  import './glacier-ui/src/extras/pixel-display.js';
  init();
</script>

<section data-gl-widget="pixels" data-gl-title="My Tidbyt apps" data-gl-interval="8">
  <img src="apps/my_app.webp" alt="My app" data-gl-caption="What it does">
  <img src="apps/other.webp" alt="Other app">
</section>
```

Each `<img>` is one app (animated WebP or GIF play as they are). It holds still
while hovered or focused, and ‹ › step through by hand. The demo's sample apps
come from `tools/build-pixel-samples.py`.

## Framework and content

Everything under `src/` is the framework and holds no site content: what a
widget shows, which apps a window runs, and the icons and files for them come
from the page that uses it, as markup, a JSON file or script. `demo/` is the
gallery's own content (its sample apps, the StoneFruit faces and icon) and
is not needed by a site.

## Apps

A window is an app: give a desktop icon `data-gl-launch="#window-id"` and
double-click (tap on touch screens, Enter on the keyboard) opens it. On a
phone, opening one closes the others. With `data-gl-cascade` on the desktop,
windows opened over others step down and right of them; `gl-window--fill`
makes a window fill the desktop inside its padding. `openWindow(win)` does the same from
script.

### Pebble watch app

`src/extras/pebble/` runs real PebbleOS (its WebAssembly build, v4.48.2,
Emery) in a window and plays the phone's part, so `.pbw` watchfaces and apps
run as on a watch: buttons, the time zone, AppMessage, and each app's own
PebbleKit JS (its weather and so on fetch for real).

```html
<script type="module">
  import { init } from './glacier-ui/src/glacier.js';
  import './glacier-ui/src/extras/pebble/app.js';
  init();
</script>

<div class="gl-window__body" data-gl-app="pebble" data-gl-location="40.71,-74.01">
  <ul>
    <li><a href="faces/Solar.pbw">Solar</a></li>
    <li><a href="faces/Luna.pbw">Luna</a></li>
  </ul>
</div>
```

- Or keep the list with your content: `data-gl-src="faces.json"` (a list of
  `{ "name", "href" }`, hrefs relative to the file), or
  `mountPebbleApp(el, { apps, location, … })` from script.
- `data-gl-location`: what apps get for the location; visitors can switch to
  their own. `data-gl-skin`: `pt2-br`, `pt2-bg`, `pt2-sb` or `pt2-sg`.
  `data-gl-heading` and `data-gl-location-button` set the two labels (an
  empty button label removes the button).
- PebbleOS (about 5 MB) loads when the app is first shown and stops when it's
  closed. Configuration pages aren't supported.
- For a page of your own, `PebbleWatch` in `pebble.js` is the engine on its
  own: `install()`, `press()`, `sendAppMessage()`.
- The firmware is Apache-2.0 (Core Devices); see
  `src/extras/pebble/firmware/README.md` to update it.

### Mail

`src/extras/mail/` is a compose window for writing to one person: Send, To,
From (their email address), Subject and the message. Replies come by
ordinary email. Inside a window with a status bar, progress and errors show
there.

```html
<script type="module">
  import { init } from './glacier-ui/src/glacier.js';
  import './glacier-ui/src/extras/mail/mail.js';
  init();
</script>

<div class="gl-window__body" data-gl-app="mail"
     data-gl-endpoint="https://example.com/contact" data-gl-to="Colin"></div>
```

- Send POSTs JSON `{ email, subject, message, website }` to
  `data-gl-endpoint`; `website` is a hidden field people leave empty. The
  endpoint answers `{ ok: true }` or `{ error }`: `rate`, `challenge`,
  `invalid`, `origin` or `server`.
- `gl-mail-send` (cancelable) fires first with `{ message, wait(promise) }`,
  to add a CAPTCHA token or anything else (reject the promise with
  `Error('challenge')` if the check fails); `gl-mail-sent` fires after.
- What's typed is kept in the browser until it's sent.
- Labels: `data-gl-send-label`, `data-gl-sent-label` and so on.

## Small screens and accessibility

- **Phones (≤640px):** a draggable window fills the screen, its title bar
  sticks to the top, form grids drop to one column, toolbars and button rows
  wrap, and popup menus stay on screen.
- **Touch (`pointer: coarse`):** the same look with bigger targets. Controls,
  rows, menu items and title-bar buttons grow to about 40–44px. The sizes are
  tokens in `tokens.css`.
- **Contrast:** white text reaches 4.5:1 on every scheme's accent and title
  colours, and control borders reach 3:1 (WCAG AA).
- **Keyboard:** the menu bar, tab bar and list view are each a single Tab stop
  with arrow-key navigation. Focus shows as the classic dotted rectangle.
- **Screen readers:** native elements throughout, ARIA roles and states on
  menus, tabs, toggles and list rows, and a `role="status"` status bar.
- **Preferences:** `prefers-reduced-motion` disables transitions, and Windows
  high-contrast (`forced-colors`) falls back to system-drawn controls.

## Cross-browser check

`tools/browser-check.mjs` drives the gallery in Chromium, WebKit (Safari) and
Firefox at desktop and phone sizes. It exercises every widget, checks for
overflow and small touch targets, runs an axe accessibility audit, and saves
screenshots to `.check/`.

```bash
npm install && npx playwright install chromium webkit firefox
npm run dev &
npm run check
```

## Layout

```
index.html          Widget Gallery: the demo and visual reference
demo/               CSS/JS for the gallery only (not part of the toolkit)
src/glacier.css     CSS entry point (imports src/css/*)
src/glacier.js      JS entry point: init(), setScheme(), focusWindow()
src/css/tokens.css  colors, gradients, fonts and color schemes
src/css/*.css       one file per widget family
src/css/adaptive.css  narrow screens, reduced motion, forced colors
src/js/*.js         one module per behaviour (widgets.js holds the registry)
src/extras/         optional add-ons, imported separately (pixel-display, pebble, notes, mail)
src/icons/*.svg     glossy 24px icons (generated — edit tools/build-icons.py)
tools/              build-icons.py: renders the icon set; build-pixel-samples.py: demo LED apps
```

## Icons

The icon shapes come from Google's [Material Icons](https://github.com/google/material-design-icons)
(Apache License 2.0, copy in `src/icons/LICENSE-material.txt`).
`tools/build-icons.py` adds the 2000s treatment: a gradient fill, a darker rim,
a glass highlight and a drop shadow, plus extra layers for two-tone icons. To
add an icon, paste its path into the script and run:

```bash
python3 tools/build-icons.py
```

## Roadmap toward the desktop

- [ ] Desktop shell: a Kicker-style panel (K menu, taskbar, clock) as site navigation
- [ ] Custom combo-box popup (styled list instead of the native one)
- [ ] Spin box, tree view, splitter, scroll bars, tooltips, context menus
- [ ] Modal dialogs: message box and file dialog
- [ ] Larger icon set; a 16px menu variant of each icon
