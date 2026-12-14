import { once } from './util.js';

const KEY = 'gl-scheme';

export const schemes = ['glacier', 'graphite', 'meadow', 'ember'];

export function getScheme() {
  return document.documentElement.dataset.glScheme ?? 'glacier';
}

/** Switch the color scheme for the whole page and remember it. */
export function setScheme(name) {
  document.documentElement.dataset.glScheme = name;
  try {
    localStorage.setItem(KEY, name);
  } catch {}
  for (const el of document.querySelectorAll('[data-gl-scheme-select]')) {
    if (el.matches('select')) el.value = name;
    else if (el.matches('input[type="radio"]')) el.checked = el.value === name;
  }
  document.dispatchEvent(new CustomEvent('gl-schemechange', { detail: { name } }));
}

/** Wires up <select data-gl-scheme-select> and radio inputs with the same attribute. */
export function initSchemes(root = document) {
  let saved = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {}
  for (const el of root.querySelectorAll('[data-gl-scheme-select]')) {
    if (!once(el, 'scheme')) continue;
    el.addEventListener('change', () => {
      if (el.matches('select') || el.checked) setScheme(el.value);
    });
  }
  setScheme(saved && schemes.includes(saved) ? saved : getScheme());
}
