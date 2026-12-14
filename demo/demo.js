import { init } from '../src/glacier.js';
// An optional widget kind, registered through the public API.
import '../src/extras/pixel-display.js';

init();

const $ = (sel) => document.querySelector(sel);
const gallery = $('#gallery');
const status = $('#status');
const icon = $('#gallery-icon');
let statusTimer;

function say(text) {
  status.textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => (status.textContent = 'Ready'), 3000);
}

const tabs = [...document.querySelectorAll('.gallery .gl-tab')];

function run(action, label) {
  if (!action) return;
  if (action.startsWith('tab:')) {
    tabs[Number(action.slice(4))]?.click();
  } else if (action === 'close') {
    gallery.querySelector('[data-gl-window="close"]').click();
  } else if (action === 'apply') {
    say('Settings applied.');
  } else {
    say(`${label ?? action} — not implemented in the gallery.`);
  }
}

// Toolbar, footer buttons and menu items all share data-action.
gallery.addEventListener('click', (e) => {
  const btn = e.target.closest('.gl-toolbar__button[data-action], .gl-window__footer > .gl-button[data-action]');
  if (btn) run(btn.dataset.action, btn.textContent.trim());
});

gallery.addEventListener('gl-activate', (e) => {
  if (e.detail.action) run(e.detail.action, e.detail.item.querySelector('span')?.textContent);
  else if (e.detail.row) say(`Launching ${e.detail.row.cells[0].textContent.trim()}…`);
});

gallery.addEventListener('gl-select', (e) => say(`Selected: ${e.detail.row.cells[0].textContent.trim()}`));
gallery.addEventListener('gl-tabchange', (e) => say(`${e.detail.tab.textContent.trim()} tab`));

// The message box is a demo inside a tab: closing it should not hide it.
$('.message-box').addEventListener('gl-close', (e) => {
  e.preventDefault();
  say('Message box closed.');
});
$('.message-box').addEventListener('click', (e) => {
  const b = e.target.closest('.gl-button');
  if (b) say(`You chose “${b.textContent.trim()}”.`);
});

document.addEventListener('gl-schemechange', (e) => {
  const name = e.detail.name;
  say(`Color scheme: ${name[0].toUpperCase()}${name.slice(1)}`);
});

// Closing the gallery leaves a desktop icon; double-click (or Enter) reopens it.
gallery.addEventListener('gl-close', () => {
  icon.focus();
});
const reopen = () => {
  gallery.hidden = false;
  gallery.classList.remove('is-shaded');
};
icon.addEventListener('dblclick', reopen);
icon.addEventListener('keydown', (e) => e.key === 'Enter' && reopen());
