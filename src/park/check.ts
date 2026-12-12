import { TICK_DT } from '../core/loop.ts';
import { neutralInput, quantizeInput, type InputSnapshot } from '../input/snapshot.ts';
import * as dm from '../sim/dmath.ts';
import type { Params } from '../sim/params.ts';
import { tick } from '../sim/rider.ts';
import { createRiderState } from '../sim/state.ts';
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
export type FeatureCheck = { feature: number; type: string; z: number; at: number; design: [number, number]; ok: boolean; how: string };
export type LineCheck = { name: string; features: FeatureCheck[] };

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
export type CheckOptions = { brake?: boolean; cruise?: number; record?: InputSnapshot[]; recordLine?: number; drop?: number; fromSpawn?: boolean; aim?: number; follow?: boolean };
// `follow`: ride each line along its `path` from the path's start, the way it heads — steering on
// the path, timing each feature by the distance along it — instead of straight down the hill.
// `recordLine`: which line `record` takes (default the first).

export function checkLines(layout: Layout, t: Terrain, params: Params, opt: CheckOptions = {}): LineCheck[] {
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
    // Where each feature's lip falls along the route, and where the rider is on it.
    const targetAt = route ? targets.map((tg) => route.s[nearest(route, tg.x, tg.z, 0, route.x.length)] ?? 0) : [];
    let ri = 0;
    let fi = 0;
    let at = 0; // speed arriving at the current feature
    let railed = false;
    let flew = false;
    for (let i = 0; i < 120 * 120 && fi < feats.length && s.position.z > -layout.ground.length; i++) {
      const f = feats[fi];
      const tg = targets[fi];
      if (!f || !tg) break;
      const inp = neutralInput();
      const speed = Math.sqrt(s.velocity.x * s.velocity.x + s.velocity.y * s.velocity.y + s.velocity.z * s.velocity.z);
      if (route) ri = nearest(route, s.position.x, s.position.z, ri - 5, ri + 40);
      const toGo = route ? (targetAt[fi] ?? 0) - (route.s[ri] ?? 0) : s.position.z - tg.z;
      if (route && (route.s[ri] ?? 0) > (route.s[route.s.length - 1] ?? 0) - 2) break; // off the end of the path
      if (s.mode === 'grounded') {
        const vh = dm.atan2(s.velocity.x, -s.velocity.z);
        let time: number;
        if (route) {
          // Ride the path: aim at a point on it a little ahead, further the faster.
          const flat = Math.sqrt(s.velocity.x * s.velocity.x + s.velocity.z * s.velocity.z);
          const j = along(route, ri, Math.max(8, flat * 0.7));
          const want = dm.atan2((route.x[j] ?? 0) - s.position.x, -((route.z[j] ?? 0) - s.position.z));
          const err = dm.atan2(dm.sin(want - vh), dm.cos(want - vh));
          inp.lx = Math.max(-1, Math.min(1, err * 2.5));
          time = toGo / Math.max(1, flat);
        } else {
          // Hold the line: aim 10 m ahead on it.
          const want = dm.atan2(tg.x - s.position.x, 10);
          if (opt.aim === undefined || toGo < opt.aim) inp.lx = Math.max(-0.6, Math.min(0.6, (want - vh) * 2));
          time = toGo / Math.max(1, -s.velocity.z);
        }
        // A rail takes a light ollie (0.1 s of charge) to clear its 0.5 m and come down on it.
        const lead = f.kind === 'rail' ? 0.12 : params.pop.chargeTime + 0.05;
        if (time < lead && time > 0.02) inp.rt = 1;
        if (time < 0.4) inp.lx = 0;
        // Rails are taken at their design speed: scrub to it on the way in (kickers: never brake).
        const near = (f.kind === 'rail' || opt.brake === true) && toGo > 0 && toGo < (opt.brake ? 70 : 40) && time > 0.4;
        // Its design speed is at the lip: scrub to what still climbs a ramp to it at top − 1.
        const climb = near && f.kind !== 'rail' ? Math.max(0, t.sample(tg.x, tg.z, c).height - s.position.y) : 0;
        const top = near ? Math.sqrt(((f.meta?.speed?.[1] ?? 99) - 1) ** 2 + 2 * params.world.gravity * climb) : (opt.cruise ?? 99);
        if (speed > top) {
          // The speed check: LT on one stick, the right stick's skid on two (LT does nothing there).
          const scrub = Math.min(1, (speed - top) * 0.8);
          // A skid turns the rider toward one side (ground.skidTurn), and the bot only wants
          // the speed off: it throws the tail side to side, a few times a second, so the
          // turns cancel and the brake is all that is left.
          if (params.input.scheme > 0) inp.rx = ((i >> 4) & 1) === 0 ? scrub : -scrub;
          else inp.lt = scrub;
        }
      }
      if (toGo > 0 && s.mode === 'grounded') at = speed; // run-in speed, not the pop
      const was = s.mode;
      if (opt.record && out.length === (opt.recordLine ?? 0) + 1) {
        quantizeInput(inp, inp);
        opt.record.push(inp);
      }
      tick(s, inp, params, t, TICK_DT);
      if (s.mode === 'railed') railed = true;
      if (s.mode === 'airborne' && toGo < 1) flew = true; // only off this feature, not a drop on the way
      // Past it — but a long air (an XL carries more than 30 m) is waited out, so its landing is read.
      const beyond = route ? -toGo : tg.z - s.position.z;
      const passed = beyond > (f.kind === 'rail' ? 14 : 30) && !(flew && s.mode === 'airborne' && f.kind !== 'rail');
      const landed = flew && was === 'airborne' && s.mode !== 'airborne' && f.kind !== 'rail';
      if (passed || landed || s.mode === 'bailed') {
        const design: [number, number] = [f.meta?.speed?.[0] ?? 0, f.meta?.speed?.[1] ?? 99];
        const how = s.mode === 'bailed' ? 'BAIL' : f.kind === 'rail' ? (railed ? 'railed' : 'MISSED') : s.landing || 'rode';
        result.features.push({ feature: indices[fi] ?? -1, type: f.meta?.type ?? f.kind, z: tg.z, at, design, ok: at >= design[0] && at <= design[1], how });
        if (s.mode === 'bailed') break;
        fi++;
        railed = false;
        flew = false;
      }
    }
  }
  return out;
}

/** A check failed: arrived outside the design speed, bailed, or missed a rail. */
export const failed = (f: FeatureCheck): boolean => !f.ok || f.how === 'BAIL' || f.how === 'MISSED' || f.how === 'bail';
