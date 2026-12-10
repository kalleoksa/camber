/**
 * The Kouvola tunnel stairs ridden (parks/kouvola*.json, scripts/build-kouvola.ts):
 * `npm run kouvola`. A bot with a thumb for the balance rides each line; prints what happened
 * and exits non-zero when one doesn't do what the spot is for.
 */
import { readFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput, type InputSnapshot } from '../src/input/snapshot.ts';
import { toSlopeConfig, type Layout } from '../src/park/layout.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState, type RiderState } from '../src/sim/state.ts';
import { createContact, createSlope, type Terrain } from '../src/sim/terrain.ts';

const load = (name: string): { layout: Layout; terrain: Terrain } => {
  const layout = JSON.parse(readFileSync(new URL(`../parks/${name}.json`, import.meta.url), 'utf8')) as Layout;
  return { layout, terrain: createSlope(toSlopeConfig(layout)) };
};
const c = createContact();
const failures: string[] = [];
const expect = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

/** The thumb on a rail: lean back against the fall, split onto the board by the slide angle. */
export function balance(s: RiderState, inp: InputSnapshot): void {
  const u = 1.2 * s.balance + 0.5 * s.balanceVel;
  inp.lx = Math.max(-1, Math.min(1, Math.cos(s.slide) * u));
  inp.ly = Math.max(-1, Math.min(1, -Math.sin(s.slide) * u));
}

/** Steer along x = `line` heading west (−Z): the toe edge (+) turns the nose toward +X. */
export function holdLine(s: RiderState, inp: InputSnapshot, line: number): void {
  const err = Math.atan2(Math.sin(Math.PI - s.heading), Math.cos(Math.PI - s.heading));
  inp.lx = Math.max(-1, Math.min(1, 1.5 * (line - s.position.x) * 0.5 - 2 * err));
}

type Log = { modes: string[]; railMetres: number; offSpeed: number; landing: string; maxY: number; bail: boolean; end: RiderState };

function ride(t: Terrain, s: RiderState, seconds: number, drive: (s: RiderState, inp: InputSnapshot) => void, watch?: (s: RiderState) => void): Log {
  const log: Log = { modes: [], railMetres: 0, offSpeed: 0, landing: 'none', maxY: -Infinity, bail: false, end: s };
  for (let i = 0; i < seconds / TICK_DT; i++) {
    const inp = neutralInput();
    if (s.mode === 'railed') balance(s, inp);
    else drive(s, inp);
    const was = s.mode;
    tick(s, inp, params, t, TICK_DT);
    watch?.(s);
    if (s.mode !== was) log.modes.push(s.mode);
    if (s.mode === 'railed') log.railMetres += s.railSpeed * TICK_DT;
    if (was === 'railed' && s.mode !== 'railed') log.offSpeed = Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z);
    if (was === 'airborne' && s.mode !== 'airborne' && log.landing === 'none') log.landing = s.landing;
    if (s.mode === 'bailed') log.bail = true;
    log.maxY = Math.max(log.maxY, s.position.y);
    if (s.mode === 'bailed' || (i > 240 && Math.hypot(s.velocity.x, s.velocity.z) < 0.2)) break;
  }
  return log;
}

function grounded(t: Terrain, x: number, z: number, heading: number, speed: number): RiderState {
  const s = createRiderState({ position: { x, y: t.sample(x, z, c).height + 0.02, z }, heading });
  s.mode = 'grounded';
  s.velocity.x = Math.sin(heading) * speed;
  s.velocity.z = Math.cos(heading) * speed;
  return s;
}

// 1. The drop-in: off each pile's top, straight down it onto the railing, off the bottom end.
{
  const { layout, terrain } = load('kouvola');
  for (const side of [1, -1]) {
    const x = side * (layout.spawn.x - 0.05);
    const log = ride(terrain, grounded(terrain, x, layout.spawn.z, Math.PI, layout.spawn.speed ?? 1), 10, (s, inp) => holdLine(s, inp, x));
    const name = side > 0 ? 'north' : 'south';
    console.log(`  ${name} drop-in: ${log.modes.join('>')}, ${log.railMetres.toFixed(1)} m on the rail, off at ${log.offSpeed.toFixed(1)} m/s, landed ${log.landing}`);
    expect(log.railMetres > 6.5 && log.landing === 'clean' && !log.bail, `${name} railing from the pile: whole rail, clean off the end`);
  }
}

// 2. The cut: riding into a wing wall from the approach never lifts you onto the bank (the
// heightfield's vertical edge); off the bank's edge into the cut is a drop, not a wall.
{
  const { terrain } = load('kouvola');
  for (const [speed, angle] of [[4, 0.5], [7, 0.5], [5, 1.2]] as const) {
    let lifted = 0;
    const s = grounded(terrain, 0, -72.3, Math.PI - angle, speed);
    const log = ride(terrain, s, 4, () => {}, (r) => {
      if (Math.abs(r.position.x) < 2.9 && r.position.z < -72.2 && r.position.z > -78.6 && r.mode === 'grounded' && r.position.y > 0.3) lifted++;
    });
    expect(lifted === 0, `into the north wall at ${speed} m/s, ${((angle * 180) / Math.PI).toFixed(0)}°: stays in the cut (${log.modes.join('>') || 'grounded'})`);
  }
  // Off the path over the portal, straight west: a 3 m drop to the approach.
  const off = ride(terrain, grounded(terrain, 0, -69, Math.PI, 4), 4, () => {});
  expect(off.modes[0] === 'airborne' && off.landing !== 'bail' && !off.bail, `off the portal at 4 m/s: a drop into the approach (${off.modes.join('>')}, ${off.landing})`);
}

if (failures.length) {
  console.error(`${failures.length} failed`);
  process.exit(1);
}
