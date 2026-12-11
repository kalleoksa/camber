import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope, type SlopeConfig } from '../src/sim/terrain.ts';

/**
 * The rail lock model's step 1, headless (docs/rail-lock-plan.md): `npm run rail-lock`. A rider
 * is dropped from just above a rail or a box at a chosen offset, angle of travel and board
 * angle, and balances with the stick as the check bot does. Prints whether the board touched,
 * where across the rail, how long it stayed and how it left. Asserts nothing: whether aiming
 * a rail feels right is for a person with a pad. `OLD=1` runs the catch from before
 * (`rail.lockModel` 0).
 */
if (process.env.OLD !== undefined) params.rail.lockModel = 0;

const PITCH = 0.28;
const RAIL_Z0 = -14;
const RAIL_Z1 = -40;
const HEIGHT = 0.6; // m, rail top above the snow
const SPEED = 8; // m/s at the drop
const DROP = 0.25; // m the board starts above the rail's top
const DEG = Math.PI / 180;

/** `hands`: 'bot' holds the lean as the check bot does; 'off' touches nothing. `press`: right stick Y held on the rail (+ the nose). */
/** `shifty`: right stick X held on the way down, so the board comes onto the rail turned by the shifty, not with the rider. `out`: right stick X held in the air after the rail. */
type Case = { name: string; width: number; offset: number; travel: number; board: number; hands?: 'bot' | 'off'; press?: number; shifty?: number; out?: number };

function ride(k: Case): string {
  const cfg: SlopeConfig = { length: 400, width: 120, pitch: PITCH, rails: [{ points: [[0, HEIGHT, RAIL_Z0], [0, HEIGHT, RAIL_Z1]], width: k.width || undefined }] };
  const terrain = createSlope(cfg);
  const z = RAIL_Z0 - 3;
  const top = terrain.sample(0, z, createContact()).height + HEIGHT;
  // Travel `travel` rad off the rail's line (+ toward +x), the board a further `board` rad
  // round from the travel. Heading π is straight down the rail.
  const state = createRiderState({ position: { x: k.offset, y: top + DROP, z }, heading: Math.PI - k.travel - k.board });
  state.mode = 'airborne';
  if (k.shifty) state.shifty = k.shifty * params.air.shiftyMax;
  const run = Math.cos(PITCH);
  state.velocity.x = SPEED * Math.sin(k.travel);
  state.velocity.z = -SPEED * Math.cos(k.travel) * run;
  state.velocity.y = -SPEED * Math.cos(k.travel) * Math.sin(PITCH);

  const rail = terrain.rails[0];
  let touched = false;
  let at = 0;
  let widest = 0;
  let on = 0;
  let left = '';
  let locked = 0;
  let lockedAt = -1;
  let crossing = 0;
  let across = false; // the board as it left the rail: the probe never turns it back for the landing
  for (let i = 0; i < 6 / TICK_DT; i++) {
    const inp = neutralInput();
    if (state.mode === 'railed') inp.ry = k.press ?? 0;
    if (state.mode === 'airborne') inp.rx = touched ? (k.out ?? 0) : (k.shifty ?? 0);
    if (state.mode === 'railed' && k.hands !== 'off') {
      // Hold the lean, as the check bot does: the stick across the board, by the lean and its rate.
      const want = -Math.max(-1, Math.min(1, state.balance * 3 + state.balanceVel));
      inp.lx = -Math.cos(state.slide) * want;
      inp.ly = Math.sin(state.slide) * want;
    }
    const was = state.mode;
    const s = state.railS;
    tick(state, inp, params, terrain, TICK_DT);
    if (state.mode === 'railed') {
      if (!touched) at = state.railX;
      touched = true;
      on += TICK_DT;
      widest = Math.max(widest, Math.abs(state.railX));
      if (state.railLock > 0) {
        locked += TICK_DT;
        if (lockedAt < 0) lockedAt = on;
      }
      crossing = (-state.railX * Math.sin(state.slide)) / params.rail.boardHalf;
    } else if (was === 'railed' && !left) {
      across = Math.abs(Math.sin(state.slide)) > 0.5;
      left = state.mode === 'bailed' ? 'fell' : rail && s > rail.length - 0.5 ? 'off the end' : 'off the side';
    }
    if (touched && left && (state.mode === 'grounded' || state.mode === 'bailed')) break;
    if (!touched && state.mode !== 'airborne') break;
  }
  const cm = (m: number): string => `${(m * 100).toFixed(0)} cm`;
  if (!touched) return `${k.name.padEnd(44)} missed (${state.mode === 'bailed' ? 'bail' : state.landing || state.mode})`;
  const lock = params.rail.lockModel < 0.5 ? '' : lockedAt < 0 ? ', never locked' : `, locked ${locked.toFixed(2)} s from ${lockedAt.toFixed(2)} s`;
  const where = Math.abs(Math.sin(state.slide)) > 0.5 || crossing !== 0 ? `, rail at ${crossing.toFixed(2)} of the board` : '';
  return `${k.name.padEnd(48)} touched at ${cm(at).padStart(6)}, widest ${cm(widest).padStart(6)}, ${on.toFixed(2)} s on it${lock}${where}, ${left || 'still on'}; then ${left === 'fell' ? 'down' : state.mode === 'bailed' ? (across ? 'bail (landed across: the probe does not turn the board back)' : 'bail') : state.landing || state.mode}`;
}

const cases: Case[] = [];
for (const cm of [0, 10, 17, 25, 33]) cases.push({ name: `50-50, ${cm} cm beside the rail`, width: 0, offset: cm / 100, travel: 0, board: 0 });
for (const deg of [5, 10, 20, 35, 50]) {
  // Started so the board is over the rail about when it reaches its top.
  cases.push({ name: `50-50, travelling ${deg}° across the rail`, width: 0, offset: -Math.sin(deg * DEG) * SPEED * 0.2, travel: deg * DEG, board: 0 });
}
for (const cm of [0, 30, 60, 90]) cases.push({ name: `boardslide, rail ${cm} cm from the middle`, width: 0, offset: cm / 100, travel: 0, board: 90 * DEG });
for (const deg of [0, 5, 10, 20]) {
  cases.push({ name: `box 0.6 m, from its left edge, ${deg}° across`, width: 0.6, offset: -0.3, travel: deg * DEG, board: 0 });
}
// The lock: nobody on the sticks, then a press and nothing else.
cases.push({ name: '50-50, hands off', width: 0, offset: 0, travel: 0, board: 0, hands: 'off' });
for (const deg of [90, 75, 60]) cases.push({ name: `hands off, board ${deg}° across, rail in the middle`, width: 0, offset: 0, travel: 0, board: deg * DEG, hands: 'off' });
for (const cm of [15, 40]) cases.push({ name: `hands off, boardslide, rail ${cm} cm from the middle`, width: 0, offset: cm / 100, travel: 0, board: 90 * DEG, hands: 'off' });
cases.push({ name: 'press toward it, boardslide, rail 40 cm off', width: 0, offset: 0.4, travel: 0, board: 90 * DEG, hands: 'off', press: -1 });
cases.push({ name: 'press away from it, lean held, rail 40 cm off', width: 0, offset: 0.4, travel: 0, board: 90 * DEG, press: 1 });
cases.push({ name: 'press ↑, hands off the lean, rail in the middle', width: 0, offset: 0, travel: 0, board: 90 * DEG, hands: 'off', press: 1 });
cases.push({ name: 'press ↑, lean held, rail in the middle', width: 0, offset: 0, travel: 0, board: 90 * DEG, press: 1 });
// Off the end of a boardslide: the board turned by the whole rider, and by a shifty.
cases.push({ name: 'off a boardslide, rider turned, nothing held', width: 0, offset: 0, travel: 0, board: 90 * DEG, hands: 'off' });
cases.push({ name: 'off a boardslide, rider turned, shifty → in the air', width: 0, offset: 0, travel: 0, board: 90 * DEG, out: 1, hands: 'off' });
cases.push({ name: 'off a boardslide, rider turned, shifty ← in the air', width: 0, offset: 0, travel: 0, board: 90 * DEG, out: -1, hands: 'off' });
cases.push({ name: 'off a boardslide, by shifty, stick let go', width: 0, offset: 0, travel: 0, board: 0, shifty: 1, hands: 'off' });
cases.push({ name: 'off a boardslide, by shifty, stick held', width: 0, offset: 0, travel: 0, board: 0, shifty: 1, out: 1, hands: 'off' });
cases.push({ name: 'off a boardslide, by shifty ←, stick let go', width: 0, offset: 0, travel: 0, board: 0, shifty: -1, hands: 'off' });

console.log(`rail.lockModel ${params.rail.lockModel}, ${SPEED} m/s, dropped ${DROP} m onto a ${HEIGHT} m rail`);
for (const k of cases) console.log(ride(k));
