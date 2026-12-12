import { readFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { params, type Params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope, type SlopeConfig } from '../src/sim/terrain.ts';
import { loadGround } from './load-ground.ts';

/**
 * Powder off the laax piste: a straight run with no input should be slower with
 * powder.mix 1 than 0, and a run on the piste should not change at all.
 */
loadGround();
const ground = (JSON.parse(readFileSync(new URL('../parks/laax.json', import.meta.url), 'utf8')) as { ground: SlopeConfig }).ground;
const terrain = createSlope(ground);
const c = createContact();
const SECONDS = 3;

function run(x: number, z: number, mix: number): { speed: number; groomed: number; mode: string } {
  terrain.sample(x, z, c);
  const heading = Math.atan2(c.normal.x, c.normal.z); // straight down the fall line
  const groomed = c.groomed;
  const p: Params = structuredClone(params);
  p.powder.mix = mix;
  const s = createRiderState({ position: { x, y: c.height + 0.05, z }, heading, speed: 8 });
  const input = neutralInput();
  for (let i = 0; i < SECONDS / TICK_DT; i++) tick(s, input, p, terrain, TICK_DT);
  return { speed: Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z), groomed, mode: s.mode };
}

let ok = true;
for (const [name, x, z, offPiste] of [
  ['piste', -74, -200, false],
  ['powder east', 300, -300, true],
  ['powder west', -300, -400, true],
] as const) {
  const a = run(x, z, 0);
  const b = run(x, z, 1);
  const pass = offPiste ? b.speed < a.speed * 0.95 : a.speed === b.speed;
  ok &&= pass;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name.padEnd(12)} groomed ${a.groomed.toFixed(2)}  mix0 ${a.speed.toFixed(2)} m/s (${a.mode})  mix1 ${b.speed.toFixed(2)} m/s (${b.mode})`);
}
if (!ok) process.exit(1);
