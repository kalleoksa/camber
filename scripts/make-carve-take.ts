import { writeFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { buildTake } from '../src/input/recorder.ts';
import { neutralInput, type InputSnapshot } from '../src/input/snapshot.ts';
import { cloneParams, params } from '../src/sim/params.ts';
import { createContact, createSlope, type SlopeConfig } from '../src/sim/terrain.ts';
import { dampScalar } from '../src/sim/vec3.ts';

/**
 * A scripted carving take on two sticks, so the determinism check covers the carve's g cap
 * and the skid that turns the board (docs/carving-plan.md): a tucked run to speed, S-turns
 * long (tucked), neutral and sharp (stood back), then a speed check at each posture — the
 * small tucked check, the neutral skid, the straight brake — and last a charged pop and its
 * landing, for the flex springs (docs/flex-reference.md). `node scripts/make-carve-take.ts`.
 */
const SECONDS = 33;
const slopeConfig: SlopeConfig = { length: 1200, width: 600, pitch: 0.28 };

// [from s, left X, left Y, right X, RT] — held until the next row, eased like a thumb.
const SCRIPT: [number, number, number, number, number?][] = [
  [0, 0, 1, 0], // tuck to speed
  [4, 1, 1, 0], // long carves, tucked
  [5.5, -1, 1, 0],
  [7, 1, 0, 0], // neutral carves
  [8.2, -1, 0, 0],
  [9.4, 1, -1, 0], // sharp carves, stood back
  [10.4, -1, -1, 0],
  [11.4, 0, 1, 0], // straighten, tuck back up to speed
  [15, 0, 1, 1], // the small tucked check
  [16.5, 0, 1, 0],
  [18, 0, 0, -1], // neutral skid, the other way
  [19.5, 0, 0, 0],
  [21, 0, -1, 1], // the straight brake
  [24, 0, 0, 0],
  [25, 0, 1, 0], // back up to speed
  [29, 0, 0, 0, 1], // charge
  [29.4, 0, 0, 0, 0], // pop, and ride out the landing
];

const frames: InputSnapshot[] = [];
const s = { lx: 0, ly: 0, rx: 0 };
let rt = 0;
for (let i = 0; i < SECONDS / TICK_DT; i++) {
  const t = i * TICK_DT;
  let row = SCRIPT[0];
  for (const r of SCRIPT) if (r[0] <= t) row = r;
  if (!row) break;
  s.lx = dampScalar(s.lx, row[1], 8, TICK_DT);
  s.ly = dampScalar(s.ly, row[2], 10, TICK_DT);
  s.rx = dampScalar(s.rx, row[3], 10, TICK_DT);
  rt = row[4] ?? 0;
  const frame = neutralInput();
  frame.lx = s.lx;
  frame.ly = s.ly;
  frame.rx = s.rx;
  frame.rt = rt;
  frames.push(frame);
}

const take = buildTake({
  seed: 7,
  dt: TICK_DT,
  spawn: {
    position: { x: 0, y: createSlope(slopeConfig).sample(0, 0, createContact()).height + 0.05, z: 0 },
    heading: Math.PI,
  },
  terrain: slopeConfig,
  params: { ...cloneParams(params), input: { ...params.input, scheme: 1 } },
  frames,
});

writeFileSync(new URL('../takes/carve-skid.json', import.meta.url), JSON.stringify(take));
console.log(`wrote ${take.frames.length} ticks -> takes/carve-skid.json`);
