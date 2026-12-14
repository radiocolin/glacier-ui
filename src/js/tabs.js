import { once, emit } from './util.js';

/**
 * Tab widget.
 *   <div class="gl-tabs__list" role="tablist">
 *     <button role="tab" class="gl-tab" aria-controls="panel-id">…</button>
 *   </div>
 *   <div class="gl-tabs__panel" role="tabpanel" id="panel-id">…</div>
 * Emits `gl-tabchange` with { tab, panel }.
 */
export function initTabs(root = document) {
  for (const list of root.querySelectorAll('.gl-tabs__list')) {
    if (!once(list, 'tabs')) continue;
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    if (!tabs.length) continue;

    for (const tab of tabs) {
      if (!tab.dataset.label) tab.dataset.label = tab.textContent.trim();
    }

    const select = (tab, { focus = false, notify = true } = {}) => {
      let panel = null;
      for (const t of tabs) {
        const on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        const p = document.getElementById(t.getAttribute('aria-controls'));
        if (p) p.hidden = !on;
        if (on) panel = p;
      }
      if (focus) tab.focus();
      if (notify) emit(list, 'gl-tabchange', { tab, panel });
    };

    list.addEventListener('click', (e) => {
      const tab = e.target.closest('[role="tab"]');
      if (tab && tabs.includes(tab)) select(tab);
    });

    list.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      const next = {
        ArrowRight: tabs[(i + 1) % tabs.length],
        ArrowLeft: tabs[(i - 1 + tabs.length) % tabs.length],
        Home: tabs[0],
        End: tabs[tabs.length - 1],
      }[e.key];
      if (next) {
        e.preventDefault();
        select(next, { focus: true });
      }
    });

    select(tabs.find((t) => t.getAttribute('aria-selected') === 'true') ?? tabs[0], { notify: false });
  }
}
