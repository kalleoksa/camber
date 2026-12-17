import { writeFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { buildTake } from '../src/input/recorder.ts';
import { neutralInput, quantizeInput, type InputSnapshot } from '../src/input/snapshot.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { cloneParams, params, type Params } from '../src/sim/params.ts';
import { createContact, createSlope, type SlopeConfig } from '../src/sim/terrain.ts';

/**
 * RT held off a kicker's lip and let go in the air (`pop.airRelease`): the crouch ends there
 * and the landing is ridden away from. Then RT held again on the snow and let go on it — a
 * pop as ever. Run under both rules to show the difference; the take is the new one.
 * `node scripts/make-air-release-take.ts`.
 */
const config: SlopeConfig = {
  length: 400,
  width: 120,
  pitch: 0.28,
  kicker: { z: -16, x: 0, width: 10, lipHeight: 2, lipAngle: 0.4, deckLength: 5, sideTaper: 3, landingAngle: 0.3, knuckleRadius: 5, runoutRadius: 18 },
};
const terrain = createSlope(config);
const spawn = { position: { x: 0, y: terrain.sample(0, 0, createContact()).height + 0.2, z: 0 }, heading: Math.PI };

/** Rides the script; returns the frames and the s of air each time the rider left the snow. */
function ride(p: Params): { frames: InputSnapshot[]; airs: string[] } {
  const state = createRiderState(spawn);
  const frames: InputSnapshot[] = [];
  const airs: string[] = [];
  let left = 0; // times off the snow
  let airT = 0;
  let landed = 0; // s on the snow since the first landing
  for (let i = 0; i < 9 / TICK_DT; i++) {
    const frame = neutralInput();
    // Crouched into the lip and through it, let go 0.2 s into the air.
    if (left === 0 && state.mode === 'grounded' && state.position.z < -8) frame.rt = 1;
    if (left === 1 && state.mode === 'airborne' && airT < 0.2) frame.rt = 1;
    // After the landing: a crouch on the snow, let go on the snow.
    if (landed > 1 && landed < 1.3) frame.rt = 1;
    const was = state.mode;
    const q = quantizeInput(frame);
    tick(state, q, p, terrain, TICK_DT);
    frames.push(q);
    if (state.mode === 'airborne') airT += TICK_DT;
    if (was !== 'airborne' && state.mode === 'airborne') {
      left++;
      airT = 0;
    }
    if (was === 'airborne' && state.mode !== 'airborne' && left > 0) airs.push(`${airT.toFixed(2)} s`);
    if (left > 0 && state.mode === 'grounded') landed += TICK_DT;
  }
  return { frames, airs };
}

const now = { ...cloneParams(params), input: { scheme: 1 } };
const older = cloneParams(now);
older.pop.airRelease = 0;
console.log(`older rule (pop.airRelease 0): airs of ${ride(older).airs.join(', ')}`);
const run = ride(now);
console.log(`now (pop.airRelease 1):        airs of ${run.airs.join(', ')}`);

const take = buildTake({ seed: 4, dt: TICK_DT, spawn, terrain: config, params: now, frames: run.frames });
writeFileSync(new URL('../takes/air-release.json', import.meta.url), JSON.stringify(take));
console.log(`wrote ${take.frames.length} ticks -> takes/air-release.json`);
