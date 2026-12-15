# Changelog

## Unreleased

- Desktop: `data-gl-cascade` steps each newly opened window down and right of
  the ones already open; `gl-window--fill` fills the desktop's padding box.
- Dashboard: a full-screen layer you summon over the desktop (in the spirit
  of Mac OS X Tiger) holding desktop widgets: analog clock, calendar, sticky
  note, tip of the day and a KSysGuard-style monitor (real frame rate, page
  uptime). Widgets drag but never leave the screen; a widget bar shows or hides
  them; layout, choices and notes persist. Phones get a scrolling column.
- Widgets are built from a registry: `registerWidget()` adds a kind or replaces
  a built-in; `ctx` gives timers and animation loops that pause while unseen,
  per-widget storage and cleanup. `addToDashboard()` and `el.remove()` change
  a Dashboard at runtime. New `card` kind for plain HTML; tips can come from
  the markup.
- Optional `src/extras/pixel-display.js`: an LED-matrix widget that rotates
  through 64x32 renders, for showcasing Tidbyt apps.
- Plastik scrollbars, always shown, on the browser's own scrolling (full
  styling in Chromium and Safari, colours in Firefox; touch keeps native).
- Apps: desktop icons launch windows with `data-gl-launch`; `openWindow()`.
- Optional `src/extras/pebble/`: PebbleOS (WebAssembly) running real `.pbw`
  watchfaces in a window, with the page as the phone (buttons, time zone,
  AppMessage, PebbleKit JS). The demo's StoneFruit app runs its watchfaces.
- The desktop is fixed to the viewport and never scrolls; windows can't be
  dragged or resized off it.
- Bigger, bolder minimize/maximize/close glyphs in title bars.
- Fix: dragging a window or widget no longer jumps when the page scrolls.
- `npm run check` covers the widgets and a wide-desktop size.
- Live demo on GitHub Pages, deployed from `main`.

## v0.1.0 — 2026-12-14

First release.

- Widgets: window, title bar, menu bar and menus, toolbar, status bar, push and
  toggle buttons, check boxes, radios, tabs, group boxes, text fields, combo
  boxes, sliders, progress bars, list view.
- Four color schemes: Glacier, Graphite, Meadow, Ember.
- Glossy icon set built from Material Icons.
- Phone layout, touch sizing, WCAG AA contrast, keyboard support,
  reduced-motion and forced-colors support.
- `npm run check`: cross-browser and accessibility check.
