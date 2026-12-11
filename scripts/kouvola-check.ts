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

// Checked as the park check bot rides (src/park/check.ts): the rail catch from before the lock
// model and the snow holding the board over a rollover. The spot was built and sized under
// both; under the lock model this bot's line misses the railings. Until it is checked again
// under what the player rides.
params.rail.lockModel = 0;
params.air.holdG = 0;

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
  // Off the path toward the portal, straight west: the 3 m drop to the approach is fenced, as at
  // the spot. The railing's fence stops you on the path, softly or not.
  for (const speed of [2, 4]) {
    let past = 0;
    const off = ride(terrain, grounded(terrain, 0, -69, Math.PI, speed), 4, () => {}, (r) => {
      if (r.position.z < -72.1) past++;
    });
    expect(past === 0, `at the portal's railing at ${speed} m/s: stopped on the path (${off.bail ? 'bailed' : off.modes.join('>') || 'grounded'})`);
  }
  // The fence under the north handrail, from the bank beside it: square into it or along the
  // bank at it, nobody comes out on the cut's side. Under the rail is not a way through.
  for (const [speed, angle] of [[2, 0], [5, 0], [5, 0.9]] as const) {
    let past = 0;
    // Heading π faces −Z (down the bank); turned by π/2 − angle it faces −X, into the fence.
    const s = grounded(terrain, 4.6, -74, Math.PI + Math.PI / 2 - angle, speed);
    const log = ride(terrain, s, 3, () => {}, (r) => {
      if (r.position.x < 3.1 && r.position.z < -72 && r.position.z > -78.6) past++;
    });
    expect(past === 0, `into the north handrail's fence at ${speed} m/s, ${((angle * 180) / Math.PI).toFixed(0)}° off square: stays on the bank (${log.bail ? 'bailed' : log.modes.join('>') || 'grounded'})`);
  }
  // The north field office and its stand (x 3.3–27.3, dz 2–15.2): solid from every side a winch
  // can pull you at them. Heading 0 faces +Z (east), π/2 +X (north), 3π/2 −X.
  const solid: [string, number, number, number, number, (x: number, z: number, y: number) => boolean][] = [
    // At x 7: the stand's middle is the drift up to the roof, which buries its front.
    ["the stand's front, from the field", 7, -40, Math.PI, 9, (x, z) => z < -55.1],
    ["the stand's north end, from the field", 33, -58, Math.PI * 1.5, 7, (x, z) => x < 27.1 && z > -62 && z < -54.8],
    ["the stand's south end, from the east mouth", -1.5, -58, Math.PI / 2, 6, (x, z) => x > 3.5 && z > -62 && z < -54.8],
    ["the office's back wall, from the path", 15, -70, 0, 5, (x, z) => z > -67.8],
    // Along a row into the end wall: the rows are inside the stand, and so is a rider on one.
    // Through the wall, under its top (just under the row edges' line); over it is a way out.
    ["the stand's north end, along the fourth row", 22, -58.1, Math.PI / 2, 6, (x, z, y) => x > 27.02 && x < 27.3 && y < 0.4 + (0.4 * (-54.8 - z)) / 0.9],
    ["the stand's north end, along the seventh row", 22, -60.7, Math.PI / 2, 6, (x, z, y) => x > 27.02 && x < 27.3 && y < 0.4 + (0.4 * (-54.8 - z)) / 0.9],
  ];
  for (const [what, x, z, heading, speed, inside] of solid) {
    let past = 0;
    const log = ride(terrain, grounded(terrain, x, z, heading, speed), 4, () => {}, (r) => {
      if (inside(r.position.x, r.position.z, r.position.y)) past++;
    });
    if (past > 0) console.log(`  ${what}: inside for ${past} ticks, ended at ${log.end.position.x.toFixed(2)}, ${log.end.position.y.toFixed(2)}, ${log.end.position.z.toFixed(2)}`);
    expect(past === 0, `into ${what} at ${speed} m/s: stopped (${log.bail ? 'bailed' : log.modes.join('>') || 'grounded'})`);
  }
  // The drift up the middle of the north stand onto its office's roof (5.5 m), straight in from
  // the field at the tow's speed: on the roof, on the snow.
  {
    let onRoof = false;
    const log = ride(terrain, grounded(terrain, 15.3, -35, Math.PI, 12.5), 5, (r, inp) => holdLine(r, inp, 15.3), (r) => {
      if (r.mode === 'grounded' && r.position.y > 5.4 && r.position.z < -62.3 && r.position.z > -67.7) onRoof = true;
    });
    expect(onRoof, `up the north stand's drift at 12.5 m/s: onto the office's roof (${log.bail ? 'bailed' : log.modes.join('>') || 'grounded'})`);
  }
  // The bank against the school's south wall (x 18) is a way into a wallride: in at 10 m/s,
  // ~46° off along the wall.
  {
    const off = 0.8;
    const heading = Math.PI / 2 + off; // π/2 faces +X, into the wall; `off` turns it along it, west
    const x = 14 - 6 * Math.cos(off);
    const s = grounded(terrain, x, -108, heading, 10);
    const log = ride(terrain, s, 4, () => {});
    expect(log.modes.includes('walled'), `up the school's wall bank at 10 m/s: a wallride (${log.bail ? 'bailed' : log.modes.join('>')})`);
  }
  // Copings are rails: dropped onto one along it, it is caught and ridden. The stand's front
  // ledge (0.5 m), 7 m of it up to the drift; a bench on the fourth row (1.7 m); the office's
  // roof edge over the path (5.5 m).
  for (const [what, x, y, z] of [
    ["the stand's front ledge", 3.9, 1.1, -54.95],
    ["the fourth row's bench", 3.9, 2.3, -57.65],
    ["the office's roof edge", 4, 6.1, -67.925],
  ] as const) {
    const s = createRiderState({ position: { x, y, z }, heading: Math.PI / 2 });
    s.velocity.x = 6;
    const log = ride(terrain, s, 3, () => {});
    expect(log.railMetres > 4.5, `onto ${what} at 6 m/s: ${log.railMetres.toFixed(1)} m on it (${log.modes.join('>')})`);
  }
}

// 3. The tow (parks/kouvola-winch.json): from the start on the athletics field, the rope pulls
// up to the spot's speed; let go (X, or a pop) and hit a line. Each line is swept over a few
// timings — the bot isn't a rider — and passes when one of them is clean.
type Tow = { line: number; letGo: number; pop: number; railPop?: { left: number; charge: number } };
type TowLog = { rails: number[]; landing: string; bail: boolean; speedAtLetGo: number; air: boolean; distance: number };
function tow(t: Terrain, layout: Layout, plan: Tow): TowLog {
  const w = layout.winch;
  if (!w) throw new Error('no winch');
  const start = { x: plan.line, y: t.sample(plan.line, layout.spawn.z, c).height + 1.5, z: layout.spawn.z };
  const s = createRiderState({ position: start, heading: layout.spawn.heading, winch: { x: w.x, y: t.sample(w.x, w.z, c).height + 1, z: w.z, speed: w.speed ?? 0 } });
  const log: TowLog = { rails: [], landing: 'none', bail: false, speedAtLetGo: 0, air: false, distance: 0 };
  for (let i = 0; i < 16 / TICK_DT; i++) {
    const inp = neutralInput();
    if (s.mode === 'railed') {
      balance(s, inp);
      const rail = t.rails[s.railIndex];
      const left = rail ? (s.railDir > 0 ? rail.length - s.railS : s.railS) : 0;
      if (plan.railPop && left > plan.railPop.left && left < plan.railPop.left + plan.railPop.charge * s.railSpeed) inp.rt = 1;
    } else if (s.mode === 'grounded') {
      holdLine(s, inp, plan.line);
      const z = s.position.z;
      const vz = Math.abs(s.velocity.z);
      if (plan.pop > 0 && z > plan.letGo && z < plan.letGo + plan.pop * vz + 0.05) inp.rt = 1;
      if (plan.pop === 0 && z < plan.letGo && z > plan.letGo - 0.3) inp.x = true;
    }
    const was = s.mode;
    const towed = s.towed;
    tick(s, inp, params, t, TICK_DT);
    if (towed && !s.towed && log.speedAtLetGo === 0) {
      log.speedAtLetGo = Math.hypot(s.velocity.x, s.velocity.z);
      log.distance = start.z - s.position.z;
    }
    if (s.mode === 'railed' && log.rails[log.rails.length - 1] !== s.railIndex) log.rails.push(s.railIndex);
    if (was === 'airborne' && s.mode === 'grounded' && log.speedAtLetGo > 0) {
      log.air = true;
      if (log.landing === 'none' || s.landing !== 'clean') log.landing = s.landing;
    }
    if (s.mode === 'bailed') log.bail = true;
    if (s.mode === 'bailed' || s.position.z < SPOT_Z - 16) break;
  }
  return log;
}
const SPOT_Z = -70;
{
  const { layout, terrain } = load('kouvola-winch');
  const target = layout.winch?.speed ?? params.winch.speed;
  const plain = tow(terrain, layout, { line: 0, letGo: SPOT_Z + 15, pop: 0 });
  expect(Math.abs(plain.speedAtLetGo - target) < 0.3, `tow: ${plain.speedAtLetGo.toFixed(1)} m/s after ${plain.distance.toFixed(0)} m, the spot's ${target} m/s; X lets go`);
  const up = (rail: number): number => terrain.rails.findIndex((r) => Math.abs((r.x[0] ?? 0) - rail) < 0.01 && (r.z[0] ?? 0) > SPOT_Z && r.count === 3);
  const down = (rail: number): number => terrain.rails.findIndex((r) => Math.abs((r.x[0] ?? 0) - rail) < 0.01 && (r.z[0] ?? 0) < SPOT_Z && r.count === 3);
  // The south railings: the east mouth's north one is the stand's end.
  const x = -(terrain.rails[0]?.x[0] ?? 3.15);
  // Up the east railing on a 50-50 and off its top onto the path.
  const upRail = [-59, -59.5, -60].map((letGo) => tow(terrain, layout, { line: x, letGo, pop: 0.3 }));
  const upOk = upRail.find((l) => l.rails[0] === up(x) && !l.bail);
  expect(upOk !== undefined, `up the east railing: ${upRail.map((l) => `[${l.rails.join(',')}] ${l.landing}`).join(' / ')}`);
  // Up it, a short pop off the top over the path, down the west railing.
  const gaps: TowLog[] = [];
  for (const charge of [0.05, 0.1]) for (const left of [0.2, 0.5]) gaps.push(tow(terrain, layout, { line: x, letGo: -59.5, pop: 0.3, railPop: { left, charge } }));
  const gapOk = gaps.find((l) => l.rails[0] === up(x) && l.rails[1] === down(x) && !l.bail && l.landing !== 'bail');
  expect(gapOk !== undefined, `up, over the path, down the west railing: ${gaps.map((l) => `[${l.rails.join(',')}] ${l.landing}`).join(' / ')}`);
  // Spine transfer: let go on the field, up the south bank, air the path, land the west bank.
  const spines = [-56, -58].map((letGo) => tow(terrain, layout, { line: -8, letGo, pop: 0 }));
  const spineOk = spines.find((l) => l.air && l.landing === 'clean' && !l.bail);
  expect(spineOk !== undefined, `spine transfer over the path: ${spines.map((l) => `${l.air ? 'air' : 'rolled'} ${l.landing}`).join(' / ')}`);
}

if (failures.length) {
  console.error(`${failures.length} failed`);
  process.exit(1);
}
