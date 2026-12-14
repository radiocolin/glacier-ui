/**
 * Glacier UI — behaviour layer.
 *
 *   import { init } from './src/glacier.js';
 *   init();            // wire up everything in the document
 *   init(someElement); // or just a subtree added later
 *
 * Styling lives entirely in glacier.css; this file only adds interaction.
 */
import { initTabs } from './js/tabs.js';
import { initMenus } from './js/menus.js';
import { initListviews } from './js/listview.js';
import { initSliders, initToggles } from './js/controls.js';
import { initWindows, focusWindow } from './js/window.js';
import { initWidgets, tips } from './js/widgets.js';
import { initDashboards, openDashboard, closeDashboard } from './js/dashboard.js';
import { initSchemes, setScheme, getScheme, schemes } from './js/scheme.js';

export { focusWindow, setScheme, getScheme, schemes, tips, openDashboard, closeDashboard };

export function init(root = document) {
  initSchemes(root);
  initTabs(root);
  initMenus(root);
  initListviews(root);
  initSliders(root);
  initToggles(root);
  initWindows(root);
  initWidgets(root);
  initDashboards(root);
}
