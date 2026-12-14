# Glacier UI

A 2000s-era KDE-style widget toolkit for the web. The long-term goal is a full
retro desktop interface for the user's websites, and this repo is its foundation.

## Rules
- No dependencies and no build step. Plain CSS plus vanilla ES modules.
- Every class is prefixed `gl-`, uses BEM-ish naming (`gl-block__elem--mod`), and
  sits under the `.gl` root. State uses `is-*` classes or ARIA attributes
  (`aria-selected`, `aria-pressed`, `aria-expanded`, `hidden`).
- Colors come only from tokens in `src/css/tokens.css`. Never hard-code an accent
  color in a component; new schemes must work by overriding tokens alone.
- Prefer native elements (button, input, select, progress, fieldset, table) and
  style them. JS adds behaviour and emits `gl-*` CustomEvents that bubble.
- Era fidelity matters: lit 1px top edges, soft vertical gradients, dotted focus
  rectangles, mnemonic underlines. No flat or modern-material looks.
- Icons are original SVGs. Don't copy icons from existing icon themes.
- `index.html` (the Widget Gallery) is the visual reference. Check changes there
  with `npm run dev`.
