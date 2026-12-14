import { once } from './util.js';

/**
 * Sliders: <input type="range" class="gl-slider" data-gl-output="#vol-out"
 *                 data-gl-format="{value}%">
 * Keeps the linked <output> in sync and exposes --gl-fill (0–100%) for styling.
 */
export function initSliders(root = document) {
  for (const input of root.querySelectorAll('input.gl-slider')) {
    if (!once(input, 'slider')) continue;
    const out = input.dataset.glOutput ? document.querySelector(input.dataset.glOutput) : null;
    const format = input.dataset.glFormat ?? '{value}';
    const update = () => {
      const min = Number(input.min || 0);
      const max = Number(input.max || 100);
      const pct = ((Number(input.value) - min) / (max - min)) * 100;
      input.style.setProperty('--gl-fill', `${pct}%`);
      if (out) out.textContent = format.replace('{value}', input.value);
    };
    input.addEventListener('input', update);
    update();
  }
}

/**
 * Toggle buttons: any .gl-button or .gl-toolbar__button with aria-pressed.
 * Buttons sharing a data-gl-group act like radio buttons.
 */
export function initToggles(root = document) {
  for (const btn of root.querySelectorAll('[aria-pressed]:is(.gl-button, .gl-toolbar__button)')) {
    if (!once(btn, 'toggle')) continue;
    btn.addEventListener('click', () => {
      const group = btn.dataset.glGroup;
      if (group) {
        for (const other of document.querySelectorAll(`[data-gl-group="${CSS.escape(group)}"]`)) {
          other.setAttribute('aria-pressed', String(other === btn));
        }
      } else {
        btn.setAttribute('aria-pressed', String(btn.getAttribute('aria-pressed') !== 'true'));
      }
    });
  }
}
