import { writeFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { buildTake } from '../src/input/recorder.ts';
import { neutralInput, quantizeInput, type InputSnapshot } from '../src/input/snapshot.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { cloneParams, params } from '../src/sim/params.ts';
import { createContact, createSlope, type SlopeConfig } from '../src/sim/terrain.ts';
import { createTrickReader, describe } from '../src/render/tricks.ts';

/**
 * Scripted rail runs on two sticks for the determinism check, covering spins on and off a
 * rail: a spin on carried into the slide, a hop mid-rail that lands back on it, the rail's
 * end as a takeoff (RT held through it, the stick sent late), and a boardslide popped off
 * the other way round from the turn on — a pretzel. Its own script so regenerating it
 * doesn't re-record the other takes. `node scripts/make-rail-spin-take.ts`.
 */
const two = { ...cloneParams(params), input: { scheme: 1 } };
// Two rails down the fall line, each with a drop off its end.
const config: SlopeConfig = {
  length: 400,
  width: 120,
  pitch: 0.28,
  rails: [{ points: [[0, 0.6, -14], [0, 0.6, -34]] }, { points: [[0, 0.6, -80], [0, 0.6, -94]] }],
};
const terrain = createSlope(config);
const spawn = { position: { x: 0, y: terrain.sample(0, 0, createContact()).height + 0.2, z: 0 }, heading: Math.PI };
const state = createRiderState(spawn);
const reader = createTrickReader();
const frames: InputSnapshot[] = [];
const tricks: string[] = [];
let rails = 0; // rails caught so far
let onRail = 0; // s on the current rail
let sinceOff = 99; // s since leaving a rail
let hopped = false;
const OUT = -1; // stick X the second rail's spin is sent with: against the turn on
let ended = false; // off rail 1's end

for (let i = 0; i < 12 / TICK_DT; i++) {
  const frame = neutralInput();
  const z = state.position.z;
  const rail = state.mode === 'railed' ? terrain.rails[state.railIndex] : undefined;
  const toEnd = rail ? (rail.length - state.railS) / Math.max(state.railSpeed, 0.1) : 99;

  if (state.mode === 'grounded') {
    // Rail 1: a short squeeze with the stick wound, sent with the ollie — a spin on. Short,
    // because the wind-up is a carve too and the rail has to pass under the board: nothing
    // reaches for it (rail.lockModel). Rail 2: a plain ollie.
    if (rails === 0 && z < -11.6 && z > -12.6) {
      frame.rt = 1;
      frame.lx = 1;
    }
    if (rails === 0 && z <= -12.6) frame.lx = -1;
    // Rail 2: a short ollie, timed off the speed so it comes down on the rail's start.
    const lead = (z - -80) / Math.max(-state.velocity.z, 1);
    if (rails >= 1 && lead < 0.26 && lead > 0.16) frame.rt = 1;
    // The landing's skid leaves the line a little off the second rail's: steer back onto it.
    if (rails >= 1 && z < -42 && lead > 0.3) {
      // By the line of travel, not the heading: the 180 out lands switch.
      const target = Math.atan2(0 - state.position.x, -10);
      const off = target - Math.atan2(state.velocity.x, state.velocity.z);
      frame.lx = Math.max(-1, Math.min(1, -2 * Math.atan2(Math.sin(off), Math.cos(off))));
    }
  } else if (state.mode === 'airborne' && sinceOff > 1) {
    // (Not in the drop from the spawn: a stick held in a spinless air steers it, air.steerRate.)
    if (rails === 0) frame.lx = z < -5 ? -1 : 0;
    else frame.rx = 1; // shifty onto rail 2: a boardslide
  } else if (rail) {
    onRail += TICK_DT;
    // Balance: the stick against the lean, on whichever axis leans the board.
    const want = Math.max(-1, Math.min(1, 1.2 * state.balance + 0.5 * state.balanceVel));
    frame.lx = want * Math.cos(state.slide);
    frame.ly = -want * Math.sin(state.slide);
    if (rails === 1) {
      // A tap mid-rail: a hop that comes back down on the rail. (No flick with it: with no
      // wind-up, stick X at a pop is a side flip — air.sideFlips.)
      if (!hopped && onRail > 0.5 && onRail < 0.56) frame.rt = 1;
      // Then RT held through the end with the stick wound, sent just after it.
      if (hopped && toEnd < 0.55) {
        frame.rt = 1;
        frame.lx = 1;
      }
    } else {
      // Across the rail, turned a little further with the right stick; then a short squeeze
      // and a flick, let go just before the end: popped off the other way round.
      if (onRail < 0.2) frame.rx = 0.9;
      if (toEnd < 0.19 && toEnd > 0.04) {
        frame.rt = 1;
        frame.lx = -OUT;
      }
      if (toEnd <= 0.04) frame.lx = OUT;
    }
  }
  if (state.mode === 'airborne' && sinceOff < 0.25) {
    if (rails === 1 && ended) {
      frame.rt = sinceOff < 0.03 ? 1 : 0;
      frame.lx = sinceOff < 0.03 ? 1 : -1; // the send, a moment late
    } else if (rails === 2) frame.lx = OUT;
  }
  // Off rail 2 the stick stays toward the spin — tucked — until the board is nearly round.
  if (state.mode === 'airborne' && rails === 2 && sinceOff >= 0.25 && sinceOff < 0.8) {
    frame.lx = OUT;
  }

  const was = state.mode;
  const q = quantizeInput(frame);
  tick(state, q, two, terrain, TICK_DT);
  frames.push(q);
  const e = reader.step(state, TICK_DT, two);
  if (e) tricks.push(describe(e));
  if (was !== 'railed' && state.mode === 'railed') {
    if (sinceOff > 1) {
      rails++;
      onRail = 0;
    }
    sinceOff = 99;
  }
  if (was === 'railed' && state.mode === 'airborne') {
    sinceOff = 0;
    if (rails === 1 && !hopped && toEnd > 0.5) hopped = true;
    else if (rails === 1) ended = true;
  } else sinceOff += TICK_DT;
}

const take = buildTake({ seed: 3, dt: TICK_DT, spawn, terrain: config, params: two, frames });
writeFileSync(new URL('../takes/rail-spin.json', import.meta.url), JSON.stringify(take));
console.log(`wrote ${take.frames.length} ticks -> takes/rail-spin.json (${rails} rails; ${tricks.join(' · ')})`);

// takes/rail-flick.json — the flick out (rail.flickOut): a 50-50 with no crouch, the left stick
// thrown as the rail runs out and let go a moment into the air.
{
  const config: SlopeConfig = {
    length: 400,
    width: 120,
    pitch: 0.28,
    rails: [{ points: [[0, 0.6, -14], [0, 0.6, -26]] }],
  };
  const terrain = createSlope(config);
  const spawn = { position: { x: 0, y: terrain.sample(0, 0, createContact()).height + 0.2, z: 0 }, heading: Math.PI };
  const state = createRiderState(spawn);
  const reader = createTrickReader();
  const frames: InputSnapshot[] = [];
  const tricks: string[] = [];
  let left = -1; // s since the rail was left
  for (let i = 0; i < 8 / TICK_DT; i++) {
    const frame = neutralInput();
    const z = state.position.z;
    const rail = state.mode === 'railed' ? terrain.rails[state.railIndex] : undefined;
    if (state.mode === 'grounded' && left < 0 && z < -11.8 && z > -12.6) frame.rt = 1; // a short ollie on
    if (rail) {
      const want = Math.max(-1, Math.min(1, 1.2 * state.balance + 0.5 * state.balanceVel));
      frame.lx = want * Math.cos(state.slide);
      frame.ly = -want * Math.sin(state.slide);
      if ((rail.length - state.railS) / Math.max(state.railSpeed, 0.1) < 0.08) {
        frame.lx = 1;
        frame.ly = 0;
      }
    } else if (left >= 0 && left < 0.1 && state.mode === 'airborne') frame.lx = 1;
    const was = state.mode;
    const q = quantizeInput(frame);
    tick(state, q, two, terrain, TICK_DT);
    frames.push(q);
    const e = reader.step(state, TICK_DT, two);
    if (e) tricks.push(describe(e));
    if (was === 'railed' && state.mode !== 'railed') left = 0;
    else if (left >= 0) left += TICK_DT;
  }
  const take = buildTake({ seed: 3, dt: TICK_DT, spawn, terrain: config, params: two, frames });
  writeFileSync(new URL('../takes/rail-flick.json', import.meta.url), JSON.stringify(take));
  console.log(`wrote ${take.frames.length} ticks -> takes/rail-flick.json (${tricks.join(' · ')})`);
}
