/**
 * Determinism takes for the Kouvola tunnel stairs: `node scripts/make-kouvola-take.ts` writes
 * takes/kouvola.json — off the north pile, down the railing balancing with a thumb, out across
 * the flat and back into the cut against the wing wall — so the gate covers the embankment, the
 * sloped wall faces and the railings.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { buildTake } from '../src/input/recorder.ts';
import { neutralInput, type InputSnapshot } from '../src/input/snapshot.ts';
import { toSlopeConfig, type Layout } from '../src/park/layout.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState, type Spawn } from '../src/sim/state.ts';
import { createContact, createSlope } from '../src/sim/terrain.ts';

const layout = JSON.parse(readFileSync(new URL('../parks/kouvola.json', import.meta.url), 'utf8')) as Layout;
const terrain = toSlopeConfig(layout);
const t = createSlope(terrain);
const { x, z, heading, speed } = layout.spawn;
const spawn: Spawn = { position: { x, y: t.sample(x, z, createContact()).height + 1.5, z }, heading, ...(speed ? { speed } : {}) };
const s = createRiderState(spawn);
const frames: InputSnapshot[] = [];
for (let i = 0; i < 9 / TICK_DT; i++) {
  const f = neutralInput();
  if (s.mode === 'railed') {
    const u = 1.2 * s.balance + 0.5 * s.balanceVel + 0.3 * Math.sin(i * 0.11); // a wobbly thumb
    f.lx = Math.max(-1, Math.min(1, Math.cos(s.slide) * u));
    f.ly = Math.max(-1, Math.min(1, -Math.sin(s.slide) * u));
  } else if (s.position.z > -72) {
    const err = Math.atan2(Math.sin(Math.PI - s.heading), Math.cos(Math.PI - s.heading));
    f.lx = Math.max(-1, Math.min(1, 0.75 * (x - 0.05 - s.position.x) - 2 * err));
  } else if (s.position.z < -82) f.lx = -0.8; // carve back round toward the cut
  f.rt = s.mode === 'grounded' && i % 240 > 200 ? 1 : 0; // a pop now and then
  frames.push(f);
  tick(s, f, params, t, TICK_DT);
}
const take = buildTake({ seed: 1, dt: TICK_DT, spawn, terrain, params, frames });
writeFileSync(new URL('../takes/kouvola.json', import.meta.url), JSON.stringify(take));
console.log(`wrote ${take.frames.length} ticks -> takes/kouvola.json, ended ${s.mode} at ${s.position.x.toFixed(1)}, ${s.position.z.toFixed(1)}`);
