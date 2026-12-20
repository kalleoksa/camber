import { TICK_DT } from '../core/loop.ts';
import { neutralInput, quantizeInput, type InputSnapshot } from '../input/snapshot.ts';
import * as dm from '../sim/dmath.ts';
import { ridgeHipFoot } from '../sim/features.ts';
import type { Params } from '../sim/params.ts';
import { tick } from '../sim/rider.ts';
import { createRiderState, type RiderState } from '../sim/state.ts';
import { roundPath } from '../sim/heightfield.ts';
import { createContact, type Terrain } from '../sim/terrain.ts';
import type { FeatureSpec, Layout } from './layout.ts';

/**
 * The speed check: the sim's rider rides each line of a layout from the top, straight down its
 * line, never braking, popping at every lip and rail start — except that rails are scrubbed into
 * (L2) at their design speed. Per feature: the speed it got there with against the range it was
 * designed for, and how it went — landed (clean / sketchy / bail), on the rail and off it, or
 * missed. Shared by `scripts/talma-check.ts` and the park editor.
 */
// `air`, `out`, `past`: a ridge hip's only — s in the air off it, m out from its crest the rider
// came down (under 0: back on its own table, which is 'TABLE' and a failure — that is not the hip
// ridden), and m past its lip.
export type FeatureCheck = { feature: number; type: string; z: number; at: number; design: [number, number]; ok: boolean; how: string; air?: number; out?: number; past?: number };
export type LineCheck = { name: string; features: FeatureCheck[] };

const RIDGE_LINE = 45; // m before a ridge hip's lip the bot moves over to where its line up it starts
const RIDGE_POS = 0.6; // 1/s: how hard it closes on that line from beside it
const RIDGE_TURN = 8; // m before the takeoff's foot it turns onto that line
const RIDGE_IN = 1.5; // m in from the crest it rides up the takeoff
const RIDGE_ON = 0.5; // of the way down the landing wall, crest to foot, the bot means to come down
const HIP_TURN = 14; // m before a hip's lip the bot starts turning toward its landing
const HIP_AIM = 0.35; // rad off the hip's axis it leaves at: the middle of the angles the kit designs for (10–30°)
const RAIL_BALANCE = 3; // stick per unit of lean on a rail
const RAIL_BALANCE_RATE = 1; // stick per unit/s of the lean's rate
const RAIL_TAP_CLEARS = 0.55; // m: a rail this low is met with the tap; higher takes a pop sized to it
const RAIL_POP_OVER = 0.25; // m over the rail's top that pop peaks
const RAIL_POP_UNDER = 0.15; // m under its top the board may still be where the rail starts
const RAIL_POP_SHAPED = 0.2; // s before a shaped rail's start the bot begins its ollie

/** Where a feature is taken (z), and across the slope (x). */
function target(f: FeatureSpec): { x: number; z: number } {
  if (f.kind === 'rail') {
    const p = f.cfg.points[0] ?? [0, 0, 0];
    return { x: p[0], z: p[2] };
  }
  // The lip, along the feature's own axis: straight down the hill unless it is turned.
  const k = f.cfg as { x: number; z: number; yaw?: number };
  const lip = f.meta?.lip ?? 0;
  const yaw = k.yaw ?? 0;
  return yaw === 0 ? { x: k.x, z: k.z - lip } : { x: k.x + dm.sin(yaw) * lip, z: k.z - dm.cos(yaw) * lip };
}

/**
 * A line's path, rounded, with the distance along it to each point: what `follow` steers by and
 * measures progress on, so a line that traverses or turns is ridden and timed the way it goes.
 */
type Route = { x: Float64Array; z: Float64Array; s: Float64Array };

function routeOf(path: [number, number, number][]): Route {
  const pts = roundPath(path.map(([x, z]) => [x, z, 0]));
  const n = pts.length;
  const r: Route = { x: new Float64Array(n), z: new Float64Array(n), s: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    const p = pts[i] ?? [0, 0, 0];
    r.x[i] = p[0];
    r.z[i] = p[1];
    if (i > 0) r.s[i] = (r.s[i - 1] ?? 0) + Math.hypot(p[0] - (r.x[i - 1] ?? 0), p[1] - (r.z[i - 1] ?? 0));
  }
  return r;
}

/** Index of the route point nearest (x, z), searched from `from` to `to`. */
function nearest(r: Route, x: number, z: number, from: number, to: number): number {
  let best = from;
  let bestD = Infinity;
  for (let i = Math.max(0, from); i < Math.min(r.x.length, to); i++) {
    const d = ((r.x[i] ?? 0) - x) ** 2 + ((r.z[i] ?? 0) - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/**
 * Distance along the route of (x, z), given its nearest point i: that point's, plus how far
 * past it (or short of it) the place lies along the route there. The points are metres apart,
 * and a pop timed to the nearest one is early or late by a tenth of a second at rail speed.
 */
function distanceAlong(r: Route, i: number, x: number, z: number): number {
  const j = i + 1 < r.x.length ? i + 1 : i;
  const k = j === i ? i - 1 : i;
  const dx = (r.x[j] ?? 0) - (r.x[k] ?? 0);
  const dz = (r.z[j] ?? 0) - (r.z[k] ?? 0);
  const len = Math.hypot(dx, dz) || 1;
  return (r.s[i] ?? 0) + ((x - (r.x[i] ?? 0)) * dx + (z - (r.z[i] ?? 0)) * dz) / len;
}

/** The route point `ahead` m past index i. */
function along(r: Route, i: number, ahead: number): number {
  const want = (r.s[i] ?? 0) + ahead;
  let j = i;
  while (j + 1 < r.s.length && (r.s[j] ?? 0) < want) j++;
  return j;
}

/**
 * `brake`: on steep ground, scrub into every feature that has design speeds (not only rails), as a
 * rider would. `cruise`: m/s held between features the same way. `record`: the first line's
 * inputs are pushed here, one per tick, rounded as a take stores them, and the bot rides on those —
 * so the run can be saved as a take and watched in the game (scripts/bot-take.ts). `drop`: m above
 * the snow it starts (the game drops the rider from 1.5). `fromSpawn`: start at the park's spawn,
 * not above the first feature. `aim`: m before a feature the bot starts lining up on it; until
 * then it lets the ground carry it (down a ridge or a gully).
 */
export type CheckOptions = { brake?: boolean; cruise?: number; record?: InputSnapshot[]; recordLine?: number; drop?: number; fromSpawn?: boolean; aim?: number; follow?: boolean; enter?: number; watch?: (s: RiderState, tick: number) => void };
// `follow`: ride each line along its `path` from the path's start, the way it heads — steering on
// the path, timing each feature by the distance along it — instead of straight down the hill.
// `recordLine`: which line `record` takes (default the first).
// `watch`: called with the rider after every tick, for a script that wants more than the verdicts.
// `enter`: m/s the rider is already doing along the path where a followed line starts — a line
// that is the lower part of a run is come into at speed, not started from a standstill.

export function checkLines(layout: Layout, t: Terrain, given: Params, opt: CheckOptions = {}): LineCheck[] {
  // The bot rides four rules from before, so parks are checked and built as they were:
  // - the rail catch from before the lock model (docs/rail-lock-plan.md §8): it holds its line
  //   to about a metre, which that catch forgives and a rail landed on honestly does not;
  // - the snow holding the board over any rollover (`air.holdG` 0): the parks' speeds were
  //   found with it, and under the float the bot arrives up to 1.5 m/s off them;
  // - a rail catching a short pop again (`rail.popClear` 0) and RT let go in the air popping
  //   off the landing (`pop.airRelease` 0): the bot pops at every rail and lets go in the air,
  //   and without them it reaches the next feature up to 0.1 m/s off (flow's second rail, Laax).
  // All until the parks are checked again under what the player rides.
  const params: Params = { ...given, rail: { ...given.rail, lockModel: 0, popClear: 0 }, pop: { ...given.pop, airRelease: 0 }, air: { ...given.air, holdG: 0 } };
  const c = createContact();
  const out: LineCheck[] = [];
  for (const line of layout.lines) {
    const result: LineCheck = { name: line.name, features: [] };
    out.push(result);
    const indices = line.features.filter((i) => layout.features[i] !== undefined);
    const feats = indices.map((i) => layout.features[i] as FeatureSpec);
    const targets = feats.map(target);
    const route = opt.follow && line.path && line.path.length > 1 ? routeOf(line.path) : undefined;
    const x0 = route ? (route.x[0] ?? 0) : opt.fromSpawn ? layout.spawn.x : (targets[0]?.x ?? 0);
    const z0 = route ? (route.z[0] ?? 0) : layout.spawn.z;
    // Heading π is nose down the fall line; a route starts the way its path does.
    const heading = route ? Math.PI - dm.atan2((route.x[1] ?? 0) - x0, -((route.z[1] ?? 0) - z0)) : Math.PI;
    const s = createRiderState({ position: { x: x0, y: t.sample(x0, z0, c).height + (opt.drop ?? 0.05), z: z0 }, heading });
    if (route && opt.enter) {
      // Along the path and along the snow: a level velocity over falling ground is a launch.
      const dx = (route.x[1] ?? 0) - x0;
      const dz = (route.z[1] ?? 0) - z0;
      const len = Math.hypot(dx, dz) || 1;
      const fall = (t.sample(x0 + dx / len, z0 + dz / len, c).height - t.sample(x0, z0, c).height) / 1;
      const k = opt.enter / Math.sqrt(1 + fall * fall);
      s.velocity.x = (dx / len) * k;
      s.velocity.y = fall * k;
      s.velocity.z = (dz / len) * k;
    }
    // Where each feature's lip falls along the route, and where the rider is on it.
    const targetAt = route ? targets.map((tg) => distanceAlong(route, nearest(route, tg.x, tg.z, 0, route.x.length), tg.x, tg.z)) : [];
    let ri = 0;
    let fi = 0;
    let at = 0; // speed arriving at the current feature
    let railed = false;
    let off = true; // off every rail since this feature became the one ahead: the slide still going on the last one isn't this one's
    let flew = false;
    let flewAt = 0; // the tick it left this feature
    for (let i = 0; i < 120 * 120 && fi < feats.length && s.position.z > -layout.ground.length; i++) {
      const f = feats[fi];
      const tg = targets[fi];
      if (!f || !tg) break;
      const inp = neutralInput();
      const speed = Math.sqrt(s.velocity.x * s.velocity.x + s.velocity.y * s.velocity.y + s.velocity.z * s.velocity.z);
      if (route) ri = nearest(route, s.position.x, s.position.z, ri - 5, ri + 40);
      const toGo = route ? (targetAt[fi] ?? 0) - distanceAlong(route, ri, s.position.x, s.position.z) : s.position.z - tg.z;
      if (route && (route.s[ri] ?? 0) > (route.s[route.s.length - 1] ?? 0) - 2) break; // off the end of the path
      if (s.mode === 'grounded') {
        const vh = dm.atan2(s.velocity.x, -s.velocity.z);
        let time: number;
        if (route) {
          // Ride the path: aim at a point on it a little ahead, further the faster.
          const flat = Math.sqrt(s.velocity.x * s.velocity.x + s.velocity.z * s.velocity.z);
          const j = along(route, ri, Math.max(8, flat * 0.7));
          // A rail is met within 0.35 m, and the follower holds the path to no better than a
          // metre (across a side slope the board drifts down it). So over the last 45 m it
          // rides the rail's own line carried back up the hill: aiming 15 m ahead along it
          // (8 m swung it across the line and back).
          let ax = route.x[j] ?? 0;
          let steer: number | undefined; // rad of turn wanted, where it is not simply toward (ax, az)
          let az = route.z[j] ?? 0;
          if (f.kind === 'rail' && toGo < 45 && toGo > 0) {
            const p0 = f.cfg.points[0] ?? [0, 0, 0];
            const p1 = f.cfg.points[1] ?? p0;
            const len = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) || 1;
            const ux = (p1[0] - p0[0]) / len;
            const uz = (p1[2] - p0[2]) / len;
            const on = (s.position.x - p0[0]) * ux + (s.position.z - p0[2]) * uz + 15;
            ax = p0[0] + ux * on;
            az = p0[2] + uz * on;
          } else if (f.kind === 'corner' && f.cfg.hip && f.cfg.hip.side !== 0 && toGo < HIP_TURN && toGo > 0) {
            // A hip is left toward its landing, not straight off its end: over its last metres
            // the bot rides a line through the middle of the lip, turned HIP_AIM that way.
            const yaw = (f.cfg.yaw ?? 0) + f.cfg.hip.side * HIP_AIM;
            const ux = dm.sin(yaw);
            const uz = -dm.cos(yaw);
            const on = (s.position.x - tg.x) * ux + (s.position.z - tg.z) * uz + 8;
            ax = tg.x + ux * on;
            az = tg.z + uz * on;
          }
          if (f.kind === 'shape' && f.cfg.kind === 'ridgeHip' && toGo < RIDGE_LINE && toGo > 0) {
            // A ridge hip is ridden up beside its crest and left a little toward the landing:
            // its wall starts at the crest, so a rider straight up the takeoff's middle comes
            // down on the table.
            const k = f.cfg;
            const side = k.side || 1; // two landings: the bot takes the right-hand one
            // How far toward the landing to leave: enough to carry from its line up the takeoff
            // out onto the wall in the air it will get. That air, from the speed it will have
            // left at the lip (no more than it is braking to), the lip's true angle (the
            // shape's, on ground that falls) and the grade the table runs down: a short hop off
            // a small hip wants a wide angle, three seconds off a big one a narrow one.
            const g = params.world.gravity;
            const ux0 = dm.sin(k.yaw);
            const uz0 = -dm.cos(k.yaw);
            const lipH = t.sample(tg.x - ux0 * 0.05, tg.z - uz0 * 0.05, c).height;
            const rise = (lipH - t.sample(tg.x - ux0 * 0.55, tg.z - uz0 * 0.55, c).height) / 0.5;
            const fall = (lipH - t.sample(tg.x + ux0 * (k.crest + 0.05), tg.z + uz0 * (k.crest + 0.05), c).height) / Math.max(k.crest, 1);
            const free = Math.sqrt(Math.max(4, speed * speed - 2 * g * (lipH - s.position.y)));
            const vLip = opt.brake ? Math.min(free, (f.meta?.speed?.[1] ?? 99) - 1) : free;
            const air = (2 * vLip * (rise + fall)) / (g * Math.sqrt(1 + rise * rise));
            const sideways = RIDGE_IN + RIDGE_ON * ridgeHipFoot(k);
            const leave = dm.atan2(sideways, Math.max(sideways, vLip * air));
            // Its line: through the lip RIDGE_IN in from the crest, at that angle — and before
            // the turn onto it, straight up the hip's axis as far in as the line starts, so the
            // turn is only a turn. (The line carried all the way back lies metres off the path.)
            const turn = (f.meta?.lip ?? 0) + RIDGE_TURN;
            const crest = k.side === 0 ? k.width / 2 : 0; // the crest: the axis itself, or with two landings the table's edge
            const room = (k.side === 0 ? k.width / 2 : k.width) - 0.5; // m in from the crest there is takeoff to ride
            const lx0 = side * dm.cos(k.yaw); // across the axis, toward the landing
            const lz0 = side * dm.sin(k.yaw);
            if (toGo < turn) {
              // On the line, and up the takeoff, it holds a speed across the axis, not a
              // heading on the map: up a steep lip the same line's map heading doubles.
              const inNow = crest - ((s.position.x - tg.x) * lx0 + (s.position.z - tg.z) * lz0);
              const wantAcross = speed * dm.sin(leave) + RIDGE_POS * (inNow - (RIDGE_IN + toGo * dm.tan(leave)));
              steer = (side * (wantAcross - (s.velocity.x * lx0 + s.velocity.z * lz0))) / Math.max(1, speed);
            } else {
              const inFrom = Math.min(room, RIDGE_IN + turn * dm.tan(leave));
              const px = tg.x + (crest - inFrom) * lx0;
              const pz = tg.z + (crest - inFrom) * lz0;
              const on = (s.position.x - px) * ux0 + (s.position.z - pz) * uz0 + Math.max(8, speed);
              ax = px + ux0 * on;
              az = pz + uz0 * on;
            }
          }
          const want = dm.atan2(ax - s.position.x, -(az - s.position.z));
          const err = steer ?? dm.atan2(dm.sin(want - vh), dm.cos(want - vh));
          inp.lx = Math.max(-1, Math.min(1, err * 2.5));
          time = toGo / Math.max(1, flat);
        } else {
          // Hold the line: aim 10 m ahead on it.
          const want = dm.atan2(tg.x - s.position.x, 10);
          if (opt.aim === undefined || toGo < opt.aim) inp.lx = Math.max(-0.6, Math.min(0.6, (want - vh) * 2));
          time = toGo / Math.max(1, -s.velocity.z);
        }
        // A rail takes a light ollie (0.1 s of charge) to clear its 0.5 m and come down on it.
        // A shaped one (a rainbow, a double kink: more points than a flat-down's three) climbs
        // after its start, and the light ollie comes down under it: that takes a fuller pop.
        let lead = f.kind === 'rail' ? (f.cfg.points.length > 3 ? RAIL_POP_SHAPED : 0.12) : params.pop.chargeTime + 0.05;
        let release = 0.02; // s before the feature RT is let go
        // A rail stood higher than the tap clears takes a pop sized to it: charged for a peak
        // RAIL_POP_OVER above its top, and let go early enough to be nearly up to it where it
        // starts (a rail catches a board that is close and no longer climbing fast).
        const railTop = f.kind === 'rail' ? (f.cfg.points[0]?.[1] ?? 0) : 0;
        // (Not one reached off its own ramp: that is ridden off, and the air does the rest.)
        if (railTop > RAIL_TAP_CLEARS && f.meta?.type !== 'rampRail') {
          const g = params.world.gravity;
          const up = Math.sqrt(2 * g * (railTop + RAIL_POP_OVER));
          const charge = Math.max(0.1, Math.min(1, (up - params.pop.base) / params.pop.charged)) * params.pop.chargeTime;
          const reach = Math.max(0, railTop - RAIL_POP_UNDER);
          release = (up - Math.sqrt(Math.max(0, up * up - 2 * g * reach))) / g;
          lead = release + charge;
        }
        // (Nor a ridge hip: its lip is steep enough to be the pop.)
        if (time < lead && time > release && f.meta?.type !== 'rampRail' && !(f.kind === 'shape' && f.cfg.kind === 'ridgeHip')) inp.rt = 1;
        // Settled before the pop — but a ridge hip has none, and is steered up to its lip.
        if (time < 0.4 && !(f.kind === 'shape' && f.cfg.kind === 'ridgeHip')) inp.lx = 0;
        // Rails are taken at their design speed: scrub to it on the way in (kickers: never brake).
        const near = (f.kind === 'rail' || opt.brake === true) && toGo > 0 && toGo < (opt.brake ? 70 : 40) && time > 0.4;
        // Its design speed is at the lip: scrub to what still climbs a ramp to it at top − 1.
        const climb = near && f.kind !== 'rail' ? Math.max(0, t.sample(tg.x, tg.z, c).height - s.position.y) : 0;
        const top = near ? Math.sqrt(((f.meta?.speed?.[1] ?? 99) - 1) ** 2 + 2 * params.world.gravity * climb) : (opt.cruise ?? 99);
        // Not in the landing window: there the right stick is the revert and the save
        // (land.absorbTime), and a scrub thrown at touchdown spun the board round and took
        // 10 m/s off.
        if (speed > top && s.absorb <= 0) {
          // The speed check: LT on one stick, the right stick's skid on two (LT does nothing there).
          const scrub = Math.min(1, (speed - top) * 0.8);
          // A skid turns the rider toward one side (ground.skidTurn), and the bot only wants
          // the speed off: it throws the tail side to side, a few times a second, so the
          // turns cancel and the brake is all that is left.
          if (params.input.scheme > 0) inp.rx = ((i >> 4) & 1) === 0 ? scrub : -scrub;
          else inp.lt = scrub;
        }
      }
      // On a rail it keeps its balance, as a rider does: the stick by the lean and the lean's
      // rate (the sign is the trick model's, found by trying: the other way it is off in half
      // a second). Hands off, a lean runs away in a second or two, and whether a long rail
      // was ridden to its end was the luck of the entry.
      if (s.mode === 'railed') inp.lx = Math.max(-1, Math.min(1, s.balance * RAIL_BALANCE + s.balanceVel * RAIL_BALANCE_RATE));
      if (toGo > 0 && s.mode === 'grounded') at = speed; // run-in speed, not the pop
      const was = s.mode;
      if (opt.record && out.length === (opt.recordLine ?? 0) + 1) {
        quantizeInput(inp, inp);
        opt.record.push(inp);
      }
      tick(s, inp, params, t, TICK_DT);
      opt.watch?.(s, i);
      if (s.mode !== 'railed') off = true;
      else if (off) railed = true;
      if (s.mode === 'airborne' && toGo < 1 && !flew) {
        flew = true; // only off this feature, not a drop on the way
        flewAt = i;
      }
      // Past it — but a long air (an XL carries more than 30 m) is waited out, so its landing is read.
      const beyond = route ? -toGo : tg.z - s.position.z;
      const passed = beyond > (f.kind === 'rail' ? 14 : 30) && !(flew && s.mode === 'airborne' && f.kind !== 'rail');
      const landed = flew && was === 'airborne' && s.mode !== 'airborne' && f.kind !== 'rail';
      if (passed || landed || s.mode === 'bailed') {
        const design: [number, number] = [f.meta?.speed?.[0] ?? 0, f.meta?.speed?.[1] ?? 99];
        let how = s.mode === 'bailed' ? 'BAIL' : f.kind === 'rail' ? (railed ? 'railed' : 'MISSED') : s.landing || 'rode';
        const got: FeatureCheck = { feature: indices[fi] ?? -1, type: f.meta?.type ?? f.kind, z: tg.z, at, design, ok: at >= design[0] && at <= design[1], how };
        if (f.kind === 'shape' && f.cfg.kind === 'ridgeHip' && landed) {
          // Where it came down, in the hip's own frame: along its axis from the foot, and out
          // from the crest toward a landing.
          const k = f.cfg;
          const dx = s.position.x - k.x;
          const dz = s.position.z - k.z;
          const along = dx * dm.sin(k.yaw) - dz * dm.cos(k.yaw);
          const across = dx * dm.cos(k.yaw) + dz * dm.sin(k.yaw);
          got.out = k.side === 0 ? Math.abs(across) - k.width / 2 : across * k.side;
          got.air = (i - flewAt) * TICK_DT;
          got.past = along - (f.meta?.lip ?? 0);
          if (got.out <= 0 && along <= (f.meta?.lip ?? 0) + k.crest && s.mode !== 'bailed') how = got.how = 'TABLE';
        }
        result.features.push(got);
        if (s.mode === 'bailed') break;
        fi++;
        railed = false;
        off = s.mode !== 'railed';
        flew = false;
      }
    }
  }
  return out;
}

/** A check failed: arrived outside the design speed, bailed, or missed a rail. */
export const failed = (f: FeatureCheck): boolean => !f.ok || f.how === 'BAIL' || f.how === 'MISSED' || f.how === 'TABLE' || f.how === 'bail';
