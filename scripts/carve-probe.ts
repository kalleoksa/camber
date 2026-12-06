import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope } from '../src/sim/terrain.ts';

/**
 * Headless carve readout: straight run to a speed, then edge held, posture and skid
 * varied. Prints speed, turn rate, the lateral g it pulls and the radius — what the
 * reference's carves are compared against (docs/carving-reference.md).
 */
const slope = createSlope({ length: 2000, width: 2000, pitch: 0.28 });
const kmh = (v: number): string => `${Math.round(v * 3.6)}`;

function ride(label: string, startSpeed: number, lx: number, ly: number, rx: number, seconds: number): void {
  const y = slope.sample(0, 0, createContact()).height + 0.05;
  const s = createRiderState({ position: { x: 0, y, z: 0 }, heading: Math.PI });
  const input = neutralInput();
  // Straight down the fall line on the snow until the speed is there — set by hand, the
  // rider leaves the slope.
  input.ly = 1;
  for (let i = 0; i < 60 / TICK_DT && Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z) < startSpeed; i++) tick(s, input, params, slope, TICK_DT);
  if (s.mode !== 'grounded') throw new Error(`${label}: not on the snow at the start (${s.mode})`);
  input.lx = lx;
  input.ly = ly;
  input.rx = rx;
  const rows: string[] = [];
  let maxG = 0;
  let prevH = Math.atan2(s.velocity.x, s.velocity.z);
  for (let i = 0; i <= seconds / TICK_DT; i++) {
    tick(s, input, params, slope, TICK_DT);
    const h = Math.atan2(s.velocity.x, s.velocity.z);
    let dh = h - prevH;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    prevH = h;
    const v = Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z);
    const w = dh / TICK_DT;
    const g = Math.abs(v * w) / params.world.gravity;
    maxG = Math.max(maxG, g);
    if (i % Math.round(0.25 / TICK_DT) === 0) rows.push(`${kmh(v)}km/h ${(Math.abs(w)).toFixed(2)}rad/s ${g.toFixed(2)}g r${Math.abs(w) > 1e-3 ? (v / Math.abs(w)).toFixed(0) : '∞'}m`);
  }
  const end = Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z);
  console.log(`${label.padEnd(26)} ${s.mode.padEnd(8)} max ${maxG.toFixed(2)}g end ${kmh(end)}km/h | ${rows.slice(1, 9).join(' | ')}`);
}

for (const v0 of [8, 14, 20]) {
  console.log(`\n— from ${kmh(v0)} km/h —`);
  ride('half edge', v0, 0.5, 0, 0, 2);
  ride('full edge', v0, 1, 0, 0, 2);
  ride('full edge, tuck (ly +1)', v0, 1, 1, 0, 2);
  ride('full edge, back (ly -1)', v0, 1, -1, 0, 2);
  ride('skid rx 1, flat', v0, 0, 0, 1, 2);
  ride('skid rx 1, back (ly -1)', v0, 0, -1, 1, 2);
  ride('skid rx 1, tuck (ly +1)', v0, 0, 1, 1, 2);
}
