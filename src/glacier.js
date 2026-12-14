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
import { initWindows, initLaunchers, focusWindow, openWindow, minimize } from './js/window.js';
import { initWidgets, tips, registerWidget, getWidget, widgetKinds, createWidget, destroyWidget } from './js/widgets.js';
import { initDashboards, openDashboard, closeDashboard, addToDashboard } from './js/dashboard.js';
import { initPanels } from './js/panel.js';
import { initDesktopIcons } from './js/desktop.js';
import { initSchemes, setScheme, getScheme, schemes } from './js/scheme.js';

export { focusWindow, openWindow, minimize, setScheme, getScheme, schemes };
// Widgets and the Dashboard: see the notes at the top of js/widgets.js.
export { registerWidget, getWidget, widgetKinds, createWidget, destroyWidget, tips };
export { openDashboard, closeDashboard, addToDashboard };

export function init(root = document) {
  initSchemes(root);
  initTabs(root);
  initMenus(root);
  initListviews(root);
  initSliders(root);
  initToggles(root);
  initWindows(root);
  initLaunchers(root);
  initPanels(root);
  initDesktopIcons(root);
  initWidgets(root);
  initDashboards(root);
}
