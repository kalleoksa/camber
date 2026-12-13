import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { params } from '../src/sim/params.ts';
import { axisZ } from '../src/sim/quat.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState, type RiderState } from '../src/sim/state.ts';
import { createContact, createSlope, type Terrain } from '../src/sim/terrain.ts';
import { length, vec3 } from '../src/sim/vec3.ts';
import { createTrickReader, describe } from '../src/render/tricks.ts';

/**
 * Slashes, headless: `npm run slash`. A scripted rider pops (or rides off a step, or a
 * kicker), holds the shifty on the right stick through the landing, and lets go `HOLD` s
 * after. Prints how the landing was judged, the board's angle across the travel at contact
 * and after, and the speed against the same air landed straight. Asserts nothing: whether a
 * slash feels right is for a person with a pad. `TRACE=1` prints the ticks round contact.
 * `OLD=1` runs it under the rule from before slashes (`land.slashAir` 0).
 */
const HOLD = 0.6; // s the stick stays held after touchdown
const tracing = process.env.TRACE !== undefined;
if (process.env.OLD !== undefined && 'slashAir' in params.land) (params.land as { slashAir: number }).slashAir = 0;

const slope = createSlope({ length: 600, width: 120, pitch: 0.28 });

// The same slope with a 1.5 m step down 60 m in: a small drop to ride straight off.
const DROP_Z = -60;
const drop: Terrain = {
  rails: [],
  panels: [],
  sample(x, z, out) {
    slope.sample(x, z, out);
    if (z < DROP_Z) out.height -= 1.5;
    return out;
  },
};

// The kicker probe.ts rides: a 6 m lip, a big air.
const KICKER = { z: -90, x: 0, width: 10, lipHeight: 6, lipAngle: 0.5, deckLength: 5, sideTaper: 3, landingAngle: 0.3, knuckleRadius: 5, runoutRadius: 18 };
const kickerSlope = createSlope({ length: 600, width: 120, pitch: 0.28, kicker: KICKER });

const forward = vec3();
const deg = (r: number): string => `${Math.round((r * 180) / Math.PI)}°`;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The drawn board against the travel, signed, folded so riding switch reads as in line. */
function across(s: RiderState): number {
  // On the snow the frame is rebuilt from `heading` a tick late, so read the heading itself.
  axisZ(forward, s.spinFrame);
  const board = s.mode === 'airborne' ? Math.atan2(forward.x, forward.z) + s.shifty : s.heading + s.skidOffset;
  let a = wrap(board - Math.atan2(s.velocity.x, s.velocity.z));
  if (a > Math.PI / 2) a -= Math.PI;
  if (a < -Math.PI / 2) a += Math.PI;
  return a;
}

type Case = {
  name: string;
  terrain: Terrain;
  /** s of RT before the pop; 0 rides off whatever the terrain has. */
  charge: number;
  press?: number; // right stick Y at the pop: −1 ollie, +1 nollie
  rx: number; // the shifty, held from takeoff
  switchRide?: boolean;
  runIn?: number; // s ridden before the pop
  letGoAbove?: number; // m above the snow, coming down, at which the shifty is let go early
  flick?: number; // right stick X pushed from 0.05 s after touchdown: a revert, if the landing window takes it
};

type Result = { named: string; reverted: boolean; landing: string; after: string; airTime: number; impact: number; inAir: number; atContact: number; held: number; back: number; speedIn: number; speedHeld: number; mode: string; skidded: boolean };

function ride(c: Case, trace: boolean): Result {
  const y = c.terrain.sample(0, 0, createContact()).height + 0.2;
  const s = createRiderState({ position: { x: 0, y, z: 0 }, heading: c.switchRide ? 0 : Math.PI });
  const input = neutralInput();
  const reader = createTrickReader();
  let named = '';
  const step = (): void => {
    tick(s, input, params, c.terrain, TICK_DT);
    const e = reader.step(s, TICK_DT, params);
    if (e) named = describe(e);
  };
  for (let i = 0; i < (c.runIn ?? 3) / TICK_DT; i++) step();
  if (c.charge > 0) {
    input.rt = 1;
    input.ry = c.press ?? 0;
    for (let i = 0; i < Math.max(1, Math.round(c.charge / TICK_DT)); i++) step();
    input.rt = 0;
    step();
    input.ry = 0;
  }
  for (let i = 0; i < 20 / TICK_DT && s.mode !== 'airborne'; i++) step();
  // In the air: the shifty, held.
  input.rx = c.rx;
  let airTime = 0;
  let speedIn = 0;
  let inAir = 0;
  for (let i = 0; i < 10 / TICK_DT && s.mode === 'airborne'; i++) {
    airTime = s.airTime + TICK_DT;
    speedIn = length(s.velocity);
    inAir = across(s);
    if (c.letGoAbove !== undefined && s.velocity.y < 0 && s.clearance < c.letGoAbove) input.rx = 0;
    if (trace && s.clearance < 0.3 && s.velocity.y < 0 && i % 3 === 0) row(s, -1);
    step();
  }
  const landing = s.landing;
  const impact = s.impact;
  const atContact = across(s);
  let held = atContact;
  let speedHeld = 0;
  let skidded = false;
  let reverted = false;
  const ticks = Math.round(HOLD / TICK_DT);
  for (let i = 0; i < ticks * 2; i++) {
    if (i === ticks) {
      held = across(s);
      speedHeld = length(s.velocity);
      input.rx = 0;
    }
    if (trace && i % 6 === 0) row(s, i * TICK_DT);
    if (c.flick !== undefined && i >= 6 && i < ticks) input.rx = c.flick;
    step();
    if (s.reverted) reverted = true;
    if (s.mode === 'grounded' && s.brake !== 0 && i < 12) skidded = true;
  }
  return { named, reverted, landing, after: s.landing, airTime, impact, inAir, atContact, held, back: across(s), speedIn, speedHeld, mode: s.mode, skidded };
}

function row(s: RiderState, t: number): void {
  console.log(
    `    ${t < 0 ? ' air ' : t.toFixed(2).padStart(5)} ${s.mode.padEnd(8)} ${s.landing.padEnd(7)} ${length(s.velocity).toFixed(1).padStart(5)} m/s  across ${deg(across(s)).padStart(4)}  brake ${s.brake.toFixed(2).padStart(5)}`,
  );
}

function show(c: Case): void {
  if (tracing) console.log(`  ${c.name}:`);
  const r = ride(c, tracing);
  const straight = ride({ ...c, rx: 0 }, false);
  if (r.landing === 'bail') {
    console.log(`${c.name.padEnd(30)} air ${r.airTime.toFixed(2)} s  impact ${r.impact.toFixed(1).padStart(4)}  BAIL    board ${deg(r.inAir).padStart(4)} across coming down  ${(r.speedIn * 3.6).toFixed(0)} km/h in  "${r.named}"`);
    return;
  }
  console.log(
    `${c.name.padEnd(30)} air ${r.airTime.toFixed(2)} s  impact ${r.impact.toFixed(1).padStart(4)}  ${(r.after === r.landing ? r.landing : `${r.landing}→${r.after}`).padEnd(7)} ` +
      `board ${deg(r.inAir).padStart(4)} across coming down, ${deg(r.atContact).padStart(4)} on the snow, ${deg(r.held).padStart(4)} held, ${deg(r.back).padStart(4)} let go  ` +
      `${(r.speedIn * 3.6).toFixed(0)} → ${(r.speedHeld * 3.6).toFixed(0)} km/h (straight: ${(straight.speedHeld * 3.6).toFixed(0)})  ` +
      `${r.skidded ? 'skidding from touchdown' : 'no skid in the first 0.1 s'}  "${r.named}"`,
  );
}

console.log(`land.slashAir ${'slashAir' in params.land ? (params.land as { slashAir: number }).slashAir : '(none yet)'} — stick held ${HOLD} s after touchdown, then let go\n`);
const small: Case[] = [
  { name: 'tap pop, shifty →', terrain: slope, charge: 0.02, rx: 1 },
  { name: 'tap pop, shifty ←', terrain: slope, charge: 0.02, rx: -1 },
  { name: 'ollie, shifty →', terrain: slope, charge: 0.3, press: -1, rx: 1 },
  { name: 'ollie, shifty ←', terrain: slope, charge: 0.3, press: -1, rx: -1 },
  { name: 'nollie, shifty →', terrain: slope, charge: 0.3, press: 1, rx: 1 },
  { name: 'nollie, shifty ←', terrain: slope, charge: 0.3, press: 1, rx: -1 },
  { name: 'ollie, half shifty →', terrain: slope, charge: 0.3, press: -1, rx: 0.5 },
  { name: 'ollie, quarter shifty →', terrain: slope, charge: 0.3, press: -1, rx: 0.25 },
  { name: 'switch ollie, shifty →', terrain: slope, charge: 0.3, press: -1, rx: 1, switchRide: true },
  { name: 'switch ollie, shifty ←', terrain: slope, charge: 0.3, press: -1, rx: -1, switchRide: true },
  { name: '1.5 m step, shifty →', terrain: drop, charge: 0, rx: 1, runIn: 1 },
  { name: '1.5 m step, shifty ←', terrain: drop, charge: 0, rx: -1, runIn: 1 },
  { name: 'fast ollie (6 s in), shifty →', terrain: slope, charge: 0.3, press: -1, rx: 1, runIn: 6 },
];
for (const c of small) show(c);

// The same right stick, after touchdown, is the revert: told apart by whether it was let go.
console.log('\nslash or revert (ollie; right stick → pushed again 0.05 s after touchdown):');
for (const c of [
  { name: 'straight air, then the flick', terrain: slope, charge: 0.3, press: -1, rx: 0, flick: 1 },
  { name: 'shifty let go 1 m up, flick', terrain: slope, charge: 0.3, press: -1, rx: 1, letGoAbove: 1, flick: 1 },
  { name: 'shifty held through', terrain: slope, charge: 0.3, press: -1, rx: 1, flick: 1 },
] as Case[]) {
  const r = ride(c, false);
  console.log(`${c.name.padEnd(30)} ${r.landing.padEnd(7)} board ${deg(r.inAir).padStart(4)} across coming down  ${r.reverted ? 'REVERT' : r.skidded ? 'slash: skidding from touchdown, no revert' : 'no revert, no skid'}  "${r.named}"`);
}

console.log('\nbetween small and big (a 1.5 m kicker, taken faster and faster):');
for (const z of [-25, -40, -60]) {
  const terrain = createSlope({ length: 600, width: 120, pitch: 0.28, kicker: { ...KICKER, lipHeight: 1.5, z } });
  show({ name: `${-z} m run-in, shifty →`, terrain, charge: 0, rx: 1, runIn: 1 });
  show({ name: `${-z} m run-in, half shifty →`, terrain, charge: 0, rx: 0.5, runIn: 1 });
}

console.log('\nbig air (6 m kicker):');
show({ name: 'kicker, shifty →', terrain: kickerSlope, charge: 0, rx: 1, runIn: 1 });
show({ name: 'kicker, shifty ←', terrain: kickerSlope, charge: 0, rx: -1, runIn: 1 });
show({ name: 'kicker, half shifty →', terrain: kickerSlope, charge: 0, rx: 0.5, runIn: 1 });
show({ name: 'kicker, quarter shifty →', terrain: kickerSlope, charge: 0, rx: 0.25, runIn: 1 });
