import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope } from '../src/sim/terrain.ts';

/**
 * Does the board leave the snow where the ground falls away: `npm run rollover`. A rider is
 * set going straight down a gentle run that rolls over into a steep one, at a chosen speed,
 * over a rollover of a chosen length. Prints what a board in free flight would need (v²/R
 * against gravity), how high the board got above the snow, how long it was off it, and how it
 * came down. Asserts nothing. `OLD=1` runs the rule from before (`air.holdG` 0).
 */
if (process.env.OLD !== undefined) (params.air as { holdG: number }).holdG = 0;

const FLAT = 0.06; // rad, the run in
const ROLL_Z = -60; // where the grade starts to change

function ride(steep: number, blend: number, speed: number): string {
  const terrain = createSlope({ length: 600, width: 120, pitch: FLAT, grades: [{ z: ROLL_Z, pitch: steep, blend }] });
  const c = createContact();
  const z0 = ROLL_Z + 12;
  const state = createRiderState({ position: { x: 0, y: terrain.sample(0, z0, c).height, z: z0 }, heading: Math.PI });
  state.mode = 'grounded';
  state.velocity.z = -speed * Math.cos(FLAT);
  state.velocity.y = -speed * Math.sin(FLAT);
  let high = 0;
  let off = 0;
  let air = 0;
  let landed = '';
  for (let i = 0; i < 5 / TICK_DT; i++) {
    const mode = state.mode;
    tick(state, neutralInput(), params, terrain, TICK_DT);
    const up = state.position.y - terrain.sample(state.position.x, state.position.z, c).height;
    if (up > high) high = up;
    if (up > 0.005) off += TICK_DT;
    if (state.mode === 'airborne') air += TICK_DT;
    if (mode === 'airborne' && state.mode !== 'airborne' && !landed) landed = state.mode === 'bailed' ? 'bail' : state.landing;
    if (state.position.z < ROLL_Z - blend - 40) break;
  }
  // The rollover as an arc: the grade's angle changes by (steep − FLAT) over about `blend` m.
  const radius = blend / (steep - FLAT);
  const need = (speed * speed) / radius / params.world.gravity;
  const name = `${Math.round((steep * 180) / Math.PI)}° over ${blend} m at ${speed} m/s`;
  return `${name.padEnd(26)} needs ${need.toFixed(1)} g to follow · ${(high * 100).toFixed(0).padStart(4)} cm off the snow at most, ${off.toFixed(2)} s off it, ${air.toFixed(2)} s as an air${landed ? `, landed ${landed}` : ''}`;
}

// A kicker's side: ridden straight up its flank, beside the lip, and over the corner where the
// block ends — the ground there turns away in a metre or two.
const KICKER = { z: -40, x: 0, width: 10, lipHeight: 3, lipAngle: 0.5, deckLength: 5, sideTaper: 3, landingAngle: 0.3, knuckleRadius: 5, runoutRadius: 18 };

function flank(x: number, speed: number): string {
  const terrain = createSlope({ length: 600, width: 120, pitch: 0.2, kicker: KICKER });
  const c = createContact();
  const z0 = KICKER.z + 14;
  const state = createRiderState({ position: { x, y: terrain.sample(x, z0, c).height, z: z0 }, heading: Math.PI });
  state.mode = 'grounded';
  state.velocity.z = -speed * Math.cos(0.2);
  state.velocity.y = -speed * Math.sin(0.2);
  let high = 0;
  let air = 0;
  let landed = '';
  let turned = 0; // rad the travel swung off straight down the hill, at most
  let steepest = 0; // rad the snow under a board still on it tipped, at most
  for (let i = 0; i < 6 / TICK_DT; i++) {
    const mode = state.mode;
    tick(state, neutralInput(), params, terrain, TICK_DT);
    const under = terrain.sample(state.position.x, state.position.z, c);
    const up = state.position.y - under.height;
    if (up > high) high = up;
    if (state.mode === 'airborne') air += TICK_DT;
    else if (state.mode === 'grounded' && up < 0.01) steepest = Math.max(steepest, Math.acos(Math.min(1, under.normal.y)));
    turned = Math.max(turned, Math.abs(Math.atan2(state.velocity.x, -state.velocity.z)));
    if (mode === 'airborne' && state.mode !== 'airborne' && !landed) landed = state.mode === 'bailed' ? 'bail' : state.landing;
    if (state.position.z < KICKER.z - 45) break;
  }
  const deg = (r: number): string => `${Math.round((r * 180) / Math.PI)}°`;
  return `${`${(x - KICKER.width / 2).toFixed(1)} m outside the lip's end, ${speed} m/s`.padEnd(40)} ${(high * 100).toFixed(0).padStart(4)} cm off the snow at most, ${air.toFixed(2)} s as an air${landed ? `, landed ${landed}` : ''} · rode snow tipped up to ${deg(steepest)} · travel swung ${deg(turned)}`;
}

console.log(`air.holdG ${(params.air as { holdG?: number }).holdG ?? '—'}`);
for (const [steep, blend] of [[0.5, 12], [0.5, 6], [0.5, 2], [0.3, 6]] as const) {
  for (const speed of [4, 8, 12, 16]) console.log(ride(steep, blend, speed));
  console.log('');
}
console.log("A kicker's side, ridden straight up its flank:");
for (const out of [0.5, 1.5, 2.5]) for (const speed of [8, 12]) console.log(flank(KICKER.width / 2 + out, speed));
