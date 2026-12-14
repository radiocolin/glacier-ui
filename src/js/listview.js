import { once, emit } from './util.js';

/**
 * Single-selection list view on a <table class="gl-listview">.
 * Rows carry aria-selected. Emits `gl-select` { row, index } on selection
 * and `gl-activate` { row, index } on double-click or Enter.
 */
export function initListviews(root = document) {
  for (const table of root.querySelectorAll('table.gl-listview')) {
    if (!once(table, 'listview')) continue;
    const body = table.tBodies[0];
    if (!body) continue;

    table.setAttribute('role', 'grid');
    const rows = () => [...body.rows];
    for (const r of rows()) if (!r.hasAttribute('aria-selected')) r.setAttribute('aria-selected', 'false');

    const selected = () => rows().find((r) => r.getAttribute('aria-selected') === 'true');

    // Focus lives on the rows (one Tab stop), so screen readers announce each
    // row as the selection moves.
    const rove = () => {
      const cur = selected() ?? rows()[0];
      for (const r of rows()) r.tabIndex = r === cur ? 0 : -1;
    };
    rove();

    const select = (row, focus = false) => {
      if (!row) return;
      if (row !== selected()) {
        for (const r of rows()) r.setAttribute('aria-selected', String(r === row));
        rove();
        row.scrollIntoView({ block: 'nearest' });
        emit(table, 'gl-select', { row, index: rows().indexOf(row) });
      }
      if (focus) row.focus();
    };

    const activate = (row) => row && emit(table, 'gl-activate', { row, index: rows().indexOf(row) });

    table.addEventListener('click', (e) => select(e.target.closest('tbody tr')));
    table.addEventListener('dblclick', (e) => activate(e.target.closest('tbody tr')));

    table.addEventListener('keydown', (e) => {
      const list = rows();
      const i = list.indexOf(selected());
      const next = {
        ArrowDown: list[Math.min(i + 1, list.length - 1)],
        ArrowUp: list[Math.max(i - 1, 0)],
        Home: list[0],
        End: list[list.length - 1],
      }[e.key];
      if (next) {
        e.preventDefault();
        select(next, true);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        activate(selected());
      }
    });
  }
}
