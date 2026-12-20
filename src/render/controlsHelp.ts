import { params } from '../sim/params.ts';

/**
 * The controls sheet (agreed exception to "no UI chrome", like the trick name): a small "?"
 * button, H, or the pad's touchpad opens it over the game, which pauses while it is open.
 * Plain DOM over the canvas, closed by any of the same or a click.
 */
export type ControlsHelp = { toggle(): void; isOpen(): boolean };

/** The same on either mapping: the face is steered by the edge, which is the left stick on both. */
const WALLRIDE: [string, string, string] = [
  'Wallride',
  'Come at a wall along it with speed and the board takes the face (square on, you bounce off). Left stick ← → steers the run on it, R2 / RT pops off. On a snow wall or quarter pipe, pop on the way up to drive up the face',
  'A / D, Space',
];

/** Fly mode (render/fly.ts), the same on either mapping: it is not riding. */
const MOVE_START: [string, string, string] = [
  'Move the start',
  'Click the right stick (R3) — the game holds and the camera flies over the park: left stick moves, right stick looks, R2 / L2 out / in (higher flies faster), L1 / R1 turn the arrow. Cross / A starts runs at the marker from then on; Circle / B leaves the start where it was',
  'V — W A S D, arrows, Space / Shift, Q / E. Enter sets it, Esc leaves',
];

/** One-stick mapping (input.scheme 0): the left stick edges, presses and flips. */
const ONE_STICK: [string, string, string][] = [
  ['Carve', 'Left stick ← →', 'A / D'],
  ['Nose / tail press', 'Left stick ↑ ↓', 'W / S'],
  ['Butter 180', 'Press nose or tail + edge (diagonal), hold ~1 s', 'W/S + A/D'],
  ['Speed check (board sideways)', 'L2 / LT', 'Shift'],
  ['Crouch, then pop', 'Hold R2 / RT, release', 'Space'],
  ['Wind up a spin', 'While crouching, left stick against the spin', 'A / D'],
  ['Send the spin', 'At the pop, left stick toward the spin (diagonal: cork). Let go to centre: a smaller spin', 'A / D'],
  ['Spin faster / slower', 'In the air, left stick toward / against the spin', 'A / D'],
  ['Turn slowly (no spin)', 'In the air with no spin on, left stick ← → held — lines a straight air up with the landing', 'A / D'],
  ['Flip', 'At the pop, left stick ↑ / ↓', 'W / S'],
  ['Shifty', 'L1 / R1 alone, in the air', 'Q / E'],
  ['Grab', 'Hold L1 (front hand) or R1 (back hand) + right stick', 'Q / E + arrows'],
  ['Tweak', 'Push the right stick all the way', '+ Shift'],
  ['Revert', 'Right after landing, flick the right stick the way you were spinning', '← / →'],
  ['Save a sketchy landing', 'Right after landing, push the right stick the way that lines the board up', '← / →'],
  ['Rail slide', 'L1 / R1 on a rail', 'Q / E'],
  ['Rail: flick out', 'Throw the left stick sideways as the rail runs out — the board turns out that way, no pop', 'A / D at the end'],
  ['Rail: spin out, popped', 'Wind up and send as off any pop — let go of R2 just before the end', 'Space + A / D'],
  WALLRIDE,
  ['Skate — push along on the flat', 'Cross / A, hold to keep pushing', 'C'],
  ['Winch: let go / hook on', 'Square / X, tap', 'F'],
  ['Plant the winch here', 'Hold Square / X, stopped', 'hold F'],
  ['Set the start here', 'Hold Circle / B, stopped', 'hold B'],
  ['Reset', 'Triangle / Y', 'R'],
  MOVE_START,
  ['Instant replay', 'Tap B / Circle — the last 8 s again, then back to riding where you were (again to skip)', 'I'],
  ['Park list', 'Options / Start — the game holds. Stick or D-pad picks a park and its start, Cross / A rides it, Circle / B goes back', 'Esc'],
  ['Hold the frame', '—', 'P (. steps a tick)'],
  ['Mark a moment', 'Create / View (D-pad: good, bad, bug, looks off)', 'M'],
  ['This sheet', 'Touchpad', 'H'],
];

/**
 * `air.loadToward`: the spin loads the way it goes, so these rows read differently; a row
 * mapped to null is dropped (the slow pre-rotation is gone — the load is the spin).
 */
const LOAD_TOWARD: Record<string, [string, string, string] | null> = {
  'Wind up a spin': ['Load a spin', 'While crouching, left stick the way you want to spin — longer is more', 'A / D'],
  'Send the spin': ['Send the spin', 'Let go of R2 / RT — the stick can stay or come back. Pushed the other way at the pop: no spin', 'Space'],
  'Slow spin (big jumps)': null,
  'Spin off the other edge': null,
  Cork: ['Cork', 'Spin loaded: at the pop (or just after) push the left stick ↑ / ↓ too. Let go and it carries round', 'W/S + A/D'],
};
const rowsFor = (rows: [string, string, string][]): [string, string, string][] =>
  params.air.spinModel > 0 && params.air.loadToward > 0
    ? rows.flatMap((r) => {
        const k = r[0];
        if (!(k in LOAD_TOWARD)) return [r];
        const sub = LOAD_TOWARD[k];
        return sub ? [sub] : [];
      })
    : rows;

/** Two sticks (input.scheme 1): left is the upper body, right the lower body. */
const TWO_STICK: [string, string, string][] = [
  ['Carve', 'Left stick ← →', 'A / D'],
  ['Tuck (carry speed)', 'Hold L2 / LT', 'Shift'],
  ['Skid — speed check', 'Right stick ← →', '← / →'],
  ['Nose / tail press', 'Left stick ↑ ↓', 'W / S'],
  ['Butter', 'Press, then right stick ← → — it turns on the pressed end as long as you hold it: 180, 360, more', 'W/S + ← / →'],
  ['Lock a butter', 'Hold R2 / RT while pressed — the press holds, the left stick winds up', 'Space'],
  ['Crouch, then pop', 'Hold R2 / RT, release', 'Space'],
  ['Ollie / nollie', 'Right stick ↓ / ↑ at the pop (ollie is higher)', '↓ / ↑'],
  ['Wind up a spin', 'While crouching, left stick against the spin', 'A / D'],
  ['Send the spin', 'At the pop, left stick toward the spin. Let go to centre: a smaller spin', 'A / D'],
  ['Spin off the other edge', 'Wound up, bring the left stick across before the lip and hold it — the board rolls onto that edge and carves into the spin, which goes further. Then let go of R2 / RT', 'A / D, then Space'],
  ['Slow spin (big jumps)', 'Hold the left stick the way of the spin through the crouch and the pop — let go of R2 only. Diagonal: slow cork', 'hold A / D through Space'],
  ['Wildcat / tamedog', 'At the pop, flick the left stick ↑ / ↓ (a flick — a held tuck pops straight). Hold toward it to keep flipping; let go as it comes round to spot the landing', 'W / S'],
  ['Barrel roll (heels / toes)', 'Crouch with the left stick centred, then flick it ← / → at the pop — over the heels or toes. Hold toward it to keep flipping; let go as it comes round and you spot the landing', 'A / D at the pop'],
  ['Cork', 'At the pop, flick the left stick diagonally — let go and it carries round, caught as it comes back', 'W/S + A/D'],
  ['Spin faster / slower', 'In the air, left stick toward / against the spin', 'A / D'],
  ['Turn slowly (no spin)', 'In the air with no spin on, left stick ← → held — lines a straight air up with the landing', 'A / D'],
  ['Shifty', 'Right stick ← → in the air, no bumper', '← / →'],
  ['Slash', 'Off a small air, keep holding the shifty through the landing — the board lands across as a skid. Ease the stick back and it comes in line', 'hold ← / →'],
  ['Nose / tail poke', 'Right stick ↑ ↓ in the air, no bumper — bring it back before you land', '↑ / ↓'],
  ['Grab', 'Hold L1 (front hand) or R1 (back hand) + right stick', 'Q / E + arrows'],
  ['Tweak', 'Push the right stick all the way', '+ Shift'],
  ['Revert', 'Right after landing, flick the right stick the way you were spinning', '← / →'],
  ['Save a sketchy landing', 'Right after landing, push the right stick the way that lines the board up', '← / →'],
  ['Rail: balance', 'Left stick, the way you are falling from', 'A / D (W / S across a slide)'],
  ['Rail: nose / tail press', 'Right stick ↑ ↓', '↑ / ↓'],
  ['Into a boardslide', 'Shifty (right stick ← →) as you land on the rail', '← / → in the air'],
  ['Rail slide', 'Right stick ← → or L1 / R1 on a rail — turns the board across', '← / → or Q / E'],
  ['Rail: flick out', 'Throw the left stick sideways as the rail runs out — the board turns out that way, no R2, no pop. A full throw is about a half turn, a small one a quarter', 'A / D at the end'],
  ['Rail: spin out, popped', 'Hold R2 and wind the left stick, then flick it the other way and let go of R2 — more air, more spin', 'Space + A / D'],
  ['Rail: out of a boardslide', 'Shifty (right stick ← →) in the air off the end brings the board straight', '← / → in the air'],
  ['Rail: spin on', 'Spin off the pop as anywhere — the board keeps turning a little on the rail', 'Space + A / D'],
  WALLRIDE,
  ['Skate — push along on the flat', 'Cross / A, hold to keep pushing', 'C'],
  ['Winch: let go / hook on', 'Square / X, tap', 'F'],
  ['Plant the winch here', 'Hold Square / X, stopped', 'hold F'],
  ['Set the start here', 'Hold Circle / B, stopped', 'hold B'],
  ['Reset', 'Triangle / Y', 'R'],
  MOVE_START,
  ['Instant replay', 'Tap B / Circle — the last 8 s again, then back to riding where you were (again to skip)', 'I'],
  ['Park list', 'Options / Start — the game holds. Stick or D-pad picks a park and its start, Cross / A rides it, Circle / B goes back', 'Esc'],
  ['Hold the frame', '—', 'P (. steps a tick)'],
  ['Mark a moment', 'Create / View (D-pad: good, bad, bug, looks off)', 'M'],
  ['This sheet', 'Touchpad', 'H'],
];

const GRABS: [string, string, string][] = [
  ['↑', 'nosegrab', 'crail'],
  ['→ toes', 'mute (full push: japan)', 'indy'],
  ['↓', 'seatbelt', 'tailgrab'],
  ['↙', 'chicken salad', '—'],
  ['← heels', 'melon', 'stalefish'],
  ['↖', 'method', 'roast beef'],
];

const table = (head: string[], rows: string[][]): string =>
  `<table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</table>`;

/** `onEdit`: the sheet's "edit this park" button (the park editor; ?edit=1 opens it too). */
export function createControlsHelp(onChange: (open: boolean) => void, onEdit: () => void): ControlsHelp {
  const style = document.createElement('style');
  style.textContent = `
    #controls-btn { position: fixed; left: 12px; top: 12px; z-index: 1; width: 32px; height: 32px;
      border-radius: 16px; border: 0; background: rgba(10,14,20,0.45); color: #fff;
      font: 600 17px system-ui, sans-serif; cursor: pointer; }
    #controls-sheet { position: fixed; inset: 0; z-index: 1000; display: none; overflow: auto;
      background: rgba(10,14,20,0.82); color: #e8edf2; font: 14px/1.35 system-ui, sans-serif;
      padding: 24px 16px; box-sizing: border-box; }
    #controls-sheet .wrap { max-width: 760px; margin: 0 auto; }
    #controls-sheet h2 { font-size: 15px; letter-spacing: 0.06em; text-transform: uppercase;
      color: #9fb2c4; margin: 18px 0 6px; }
    #controls-sheet table { border-collapse: collapse; width: 100%; }
    #controls-sheet th { text-align: left; color: #9fb2c4; font-weight: 600; padding: 4px 8px; }
    #controls-sheet td { padding: 4px 8px; border-top: 1px solid rgba(255,255,255,0.08); vertical-align: top; }
    #controls-sheet td:first-child { white-space: nowrap; color: #fff; }
    #controls-sheet .hint { color: #9fb2c4; margin-top: 18px; }
    #controls-sheet button { font: 14px system-ui, sans-serif; padding: 6px 12px; border-radius: 6px;
      border: 1px solid rgba(255,255,255,0.3); background: transparent; color: #e8edf2; cursor: pointer; }
  `;
  document.head.appendChild(style);

  const button = document.createElement('button');
  button.id = 'controls-btn';
  button.textContent = '?';
  button.title = 'Controls (H)';
  // Never takes focus: Space is the pop, and a focused button would turn it into a click.
  button.tabIndex = -1;
  button.addEventListener('mousedown', (ev) => ev.preventDefault());
  document.body.appendChild(button);

  const sheet = document.createElement('div');
  sheet.id = 'controls-sheet';
  sheet.innerHTML = `<div class="wrap">
    <h2>Controls — paused</h2>
    <div id="controls-rows"></div>
    <h2>Grabs — L1 / R1 + right stick</h2>
    ${table(['Stick', 'L1 · left (front) hand', 'R1 · right (back) hand'], GRABS)}
    <p class="hint">Riding switch, same buttons give the switch grab (a switch method off the method input). Click, H, Esc or the touchpad to close.</p>
    <p><button id="controls-edit">Edit this park</button> <span class="hint">Tab switches between editing and riding once it's open.</span></p>
  </div>`;
  document.body.appendChild(sheet);

  let open = false;
  const toggle = (): void => {
    open = !open;
    // Built on open, so it shows the mapping the sim is on (input.scheme is on the panel).
    const rows = sheet.querySelector('#controls-rows');
    if (open && rows) rows.innerHTML = table(['', 'Gamepad', 'Keyboard'], rowsFor(params.input.scheme > 0 ? TWO_STICK : ONE_STICK));
    sheet.style.display = open ? 'block' : 'none';
    onChange(open);
  };
  button.addEventListener('click', toggle);
  sheet.addEventListener('click', toggle);
  sheet.querySelector('#controls-edit')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    toggle();
    onEdit();
  });
  addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (ev.key === 'h' || ev.key === 'H' || (open && ev.key === 'Escape')) toggle();
  });
  return { toggle, isOpen: () => open };
}
