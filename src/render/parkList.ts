import type { About, Layout } from '../park/layout.ts';

/**
 * The park list (the fourth agreed exception to "no UI chrome", docs/plan.md §17): parks and
 * their starts, nothing else. Up at boot when the address names no park, and from Start or Esc,
 * which holds the game as the controls sheet does. Picking loads the page again with the park
 * in the address — the one way a park is ever loaded — so nothing is torn down in place.
 *
 * Plain DOM over the canvas. The pad's moves come in through `input` (main.ts reads them on the
 * frame); the keys are read here.
 */
export type ParkList = {
  toggle(): void;
  isOpen(): boolean;
  /** The pad this frame: `dx` / `dy` one step (−1, 0, 1), `pick` Cross / A, `back` Circle / B. */
  input(dx: number, dy: number, pick: boolean, back: boolean): void;
};

const GROUPS: [About['group'], string][] = [
  ['mountain', 'Mountains'],
  ['park', 'Parks'],
  ['street', 'Street'],
  ['test', 'Test parks'],
];

type Row = { key: string; title: string; line: string; group: About['group']; starts: string[] };

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** `parks` by the name ?park= takes; `current` is the one loaded, at start `currentStart`. */
export function createParkList(parks: Record<string, Layout>, current: string, currentStart: number, onChange: (open: boolean) => void): ParkList {
  const rows: Row[] = [];
  for (const [group] of GROUPS) {
    const inGroup: Row[] = [];
    for (const [key, layout] of Object.entries(parks)) {
      if ((layout.about?.group ?? 'test') !== group) continue;
      inGroup.push({ key, title: layout.about?.title ?? key, line: layout.about?.line ?? '', group, starts: (layout.starts ?? []).map((s) => s.name) });
    }
    rows.push(...inGroup.sort((a, b) => a.title.localeCompare(b.title)));
  }
  // The start each row would be picked at: the one being ridden, on the park that is loaded.
  const startOf = rows.map((r) => (r.key === current && currentStart < r.starts.length ? currentStart : 0));
  let at = Math.max(0, rows.findIndex((r) => r.key === current));

  const style = document.createElement('style');
  style.textContent = `
    #park-list { position: fixed; inset: 0; z-index: 1001; display: none; overflow: auto;
      background: rgba(10,14,20,0.82); color: #e8edf2; font: 14px/1.35 system-ui, sans-serif;
      padding: 24px 16px; box-sizing: border-box; }
    #park-list .wrap { max-width: 760px; margin: 0 auto; }
    #park-list h1 { font-size: 22px; font-weight: 600; letter-spacing: 0.08em; margin: 0 0 4px; color: #fff; }
    #park-list h2 { font-size: 13px; letter-spacing: 0.06em; text-transform: uppercase;
      color: #9fb2c4; margin: 16px 0 4px; padding: 0 10px; }
    #park-list .row { display: flex; align-items: baseline; gap: 12px; padding: 5px 10px;
      border-radius: 6px; cursor: pointer; }
    #park-list .row.at { background: rgba(255,255,255,0.14); }
    #park-list .title { flex: 0 0 190px; color: #fff; font-weight: 600; }
    #park-list .now { color: #9fb2c4; font-weight: 400; font-size: 12px; margin-left: 6px; }
    #park-list .line { flex: 1; color: #b9c6d2; }
    #park-list .start { margin-left: 6px; padding: 1px 8px; border-radius: 10px; white-space: nowrap;
      border: 1px solid rgba(255,255,255,0.25); color: #b9c6d2; }
    #park-list .start.on { border-color: #fff; color: #fff; }
    #park-list .hint { color: #9fb2c4; margin-top: 18px; padding: 0 10px; }
    @media (max-width: 620px) { #park-list .row { flex-wrap: wrap; } #park-list .line { flex-basis: 100%; } }
  `;
  document.head.appendChild(style);

  const sheet = document.createElement('div');
  sheet.id = 'park-list';
  sheet.innerHTML = `<div class="wrap"><h1>camber</h1><div id="park-rows"></div>
    <p class="hint">Stick, D-pad or ↑ ↓ picks a park, ← → its start. Cross / A or Enter rides it. Circle / B or Esc goes back.</p></div>`;
  document.body.appendChild(sheet);
  const list = sheet.querySelector('#park-rows') as HTMLElement;

  function draw(): void {
    let html = '';
    let group = '';
    rows.forEach((r, i) => {
      if (r.group !== group) {
        group = r.group;
        html += `<h2>${GROUPS.find((g) => g[0] === group)?.[1] ?? group}</h2>`;
      }
      const starts = r.starts.length > 1 ? r.starts.map((s, k) => `<span class="start${k === startOf[i] ? ' on' : ''}" data-start="${k}">${esc(s)}</span>`).join('') : '';
      const now = r.key === current ? '<span class="now">riding</span>' : '';
      html += `<div class="row${i === at ? ' at' : ''}" data-row="${i}"><span class="title">${esc(r.title)}${now}</span><span class="line">${esc(r.line)}</span>${starts}</div>`;
    });
    list.innerHTML = html;
    list.querySelector('.row.at')?.scrollIntoView({ block: 'nearest' });
  }

  function go(i: number): void {
    const r = rows[i];
    if (!r) return;
    // The rest of the address is kept (?spin=0 and the like); a start set in fly mode is the old park's.
    const q = new URLSearchParams(location.search);
    q.set('park', r.key);
    const start = startOf[i] ?? 0;
    if (start > 0) q.set('start', String(start));
    else q.delete('start');
    q.delete('at');
    q.delete('seed');
    location.search = `?${q.toString()}`;
  }

  let open = false;
  const toggle = (): void => {
    open = !open;
    if (open) draw();
    sheet.style.display = open ? 'block' : 'none';
    onChange(open);
  };

  function input(dx: number, dy: number, pick: boolean, back: boolean): void {
    if (!open) return;
    if (back) return toggle();
    if (pick) return go(at);
    if (dy !== 0) at = (at + dy + rows.length) % rows.length;
    const n = rows[at]?.starts.length ?? 0;
    if (dx !== 0 && n > 1) startOf[at] = ((startOf[at] ?? 0) + dx + n) % n;
    if (dx !== 0 || dy !== 0) draw();
  }

  sheet.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const row = t.closest<HTMLElement>('[data-row]');
    if (!row) return toggle(); // a click beside the list goes back, as on the controls sheet
    const i = Number(row.dataset.row);
    const start = t.closest<HTMLElement>('[data-start]');
    if (start) startOf[i] = Number(start.dataset.start);
    go(i);
  });

  // In the capture phase, and with the list up nothing else hears a key: the game is held, and
  // H, P or V must not open something under it. Opening on Esc is main.ts's, which knows what
  // else is up; this listener is added before that one, so one Esc is never both.
  addEventListener(
    'keydown',
    (ev) => {
      if (!open || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      ev.stopImmediatePropagation();
      const k = ev.key;
      const dy = k === 'ArrowUp' || k === 'w' || k === 'W' ? -1 : k === 'ArrowDown' || k === 's' || k === 'S' ? 1 : 0;
      const dx = k === 'ArrowLeft' || k === 'a' || k === 'A' ? -1 : k === 'ArrowRight' || k === 'd' || k === 'D' ? 1 : 0;
      const pick = k === 'Enter' || k === ' ';
      const back = k === 'Escape' || k === 'b' || k === 'B';
      if (dx !== 0 || dy !== 0 || pick || back) ev.preventDefault();
      if (!ev.repeat || dx !== 0 || dy !== 0) input(dx, dy, pick, back);
    },
    true,
  );

  return { toggle, isOpen: () => open, input };
}
