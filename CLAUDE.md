# Glacier UI

A 2000s-era KDE-style widget toolkit for the web. The long-term goal is a full
retro desktop interface for the user's websites, and this repo is its foundation.

## Scope
The bar is a solid web experience in every browser and on every device:
desktop, phone, touch, keyboard and screen reader. KDE fidelity is about the
*look*, not re-creating desktop-environment machinery. Skip features like
keyboard window move/resize or a full window manager unless asked.

## Rules
- No runtime dependencies and no build step. Plain CSS plus vanilla ES modules.
  (Playwright and axe-core are dev-only, for `npm run check`.)
- Every class is prefixed `gl-`, uses BEM-ish naming (`gl-block__elem--mod`), and
  sits under the `.gl` root. State uses `is-*` classes or ARIA attributes
  (`aria-selected`, `aria-pressed`, `aria-expanded`, `hidden`).
- Colors come only from tokens in `src/css/tokens.css`. Never hard-code an accent
  color in a component; new schemes must work by overriding tokens alone.
- Prefer native elements (button, input, select, progress, fieldset, table) and
  style them. JS adds behaviour and emits `gl-*` CustomEvents that bubble.
- Era fidelity matters: lit 1px top edges, soft vertical gradients, dotted focus
  rectangles, mnemonic underlines. No flat or modern-material looks.
- Icons are built by `tools/build-icons.py` from Material Icons shapes (Apache-2.0)
  with a glossy 2000s treatment. Add icons there and re-run it; keep
  `src/icons/LICENSE-material.txt` alongside them.
- Accessibility is required, not optional: white text must reach 4.5:1 on
  `--gl-accent` and `--gl-title` in every scheme; control borders 3:1. Composite
  widgets get one Tab stop with arrow-key navigation. Size controls with the
  touch tokens (`--gl-control-height`, `--gl-check-size`, `--gl-row-height`, …),
  never fixed px, so `pointer: coarse` can enlarge them.
- `src/` is the framework and never holds site content (no StoneFruit, Tidbyt
  or other site-specific names, files, icons or copy). Content comes from the
  page as markup, JSON or script; example content lives in `demo/`.
- Widgets go through the registry in `src/js/widgets.js` (`registerWidget`);
  built-ins use the same public API as site code. Optional kinds live in
  `src/extras/` and load their own CSS, so a site opts in with one import.
- Narrow-screen and preference overrides live in `src/css/adaptive.css`.
  Check the gallery at 375px wide as well as desktop, and run `npm run check`
  (Chromium, WebKit, Firefox) before calling a UI change done.
- `index.html` (the Widget Gallery) is the visual reference. Check changes there
  with `npm run dev`.
