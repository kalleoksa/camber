import * as dm from '../sim/dmath.ts';
import { shapeLip, type RidgeHipConfig, type ShapeConfig, type ShelfConfig, type SideHitConfig, type WedgeConfig } from '../sim/features.ts';
import type { Params } from '../sim/params.ts';
import type { RailConfig } from '../sim/rails.ts';
import { hipTakeoff } from '../sim/hip.ts';
import { createContact, createSlope, type HipConfig, type KickerConfig, type QuarterConfig, type Terrain, type WallConfig } from '../sim/terrain.ts';
import { normalize } from '../sim/vec3.ts';
import { next, type Rng } from '../sim/rng.ts';
import type { FeatureSpec } from '../park/layout.ts';
import type { GenConfig } from './config.ts';
import { fly, launch, popRange, type Grade } from './flight.ts';
import { rideArc, rideKicker } from './ride.ts';
import { RAD, range } from './ground.ts';

/**
 * The feature kit: parameters in, a feature (terrain config + metadata) out. Every feature
 * sits at (x, z) on the ground and faces `yaw` off the fall line. Kicker landings are solved
 * from the flight at the design speeds; the rest are sized from config ranges.
 */
export type Size = 'S' | 'M' | 'L' | 'XL';
export type Place = { x: number; z: number; yaw: number };

/**
 * A design's random inputs, by name. Each is drawn from the rng the first time the design asks
 * for it, in the order it asks — so a seed gives what it always gave — or taken as given, which
 * is how the editor re-solves a feature with one of them changed. With no rng, a missing input
 * takes the middle of its range (a chance, the likelier side).
 */
export type Inputs = Record<string, number>;
/** `ranges`, when given, collects each input's [min, max] as drawn, for the editor's sliders. */
export type Draw = { rng?: Rng; inputs: Inputs; ranges?: Record<string, readonly number[]> };

export function pick(d: Draw, key: string, r: readonly number[]): number {
  if (d.ranges) d.ranges[key] = r;
  const have = d.inputs[key];
  if (have !== undefined) return have;
  const v = d.rng ? range(d.rng, r) : ((r[0] ?? 0) + (r[1] ?? 0)) / 2;
  d.inputs[key] = v;
  return v;
}

/** 1 with odds `odds`, else 0, as an input. */
export function chance(d: Draw, key: string, odds: number): number {
  if (d.ranges) d.ranges[key] = [0, 1, 1];
  const have = d.inputs[key];
  if (have !== undefined) return have;
  const v = (d.rng ? next(d.rng) < odds : odds >= 0.5) ? 1 : 0;
  d.inputs[key] = v;
  return v;
}

/** One designed air, for overlays and checks. */
export type ArcCheck = { speed: number; pop: number; grade: Grade; impact: number; past: number }; // past: m beyond the knuckle

/**
 * The real ground seen from a feature at `place`: local (0, 0) is the place, local −Z its axis
 * and +X across it — the frame every solve here works in. Heights are the ground's own; normals
 * turn with the frame. No rails: a solve flies and rides over snow.
 */
export function groundFrame(world: Terrain, place: Place): Terrain {
  const sn = dm.sin(place.yaw);
  const cs = dm.cos(place.yaw);
  return {
    rails: [],
    panels: [],
    sample(x, z, out) {
      world.sample(place.x - z * sn + x * cs, place.z + z * cs + x * sn, out);
      const nx = out.normal.x;
      const nz = out.normal.z;
      out.normal.x = nx * cs + nz * sn;
      out.normal.z = -nx * sn + nz * cs;
      return out;
    },
  };
}

/** Features built on flat ground (pitch 0) set onto `ground`: heights add, and so do slopes. */
export function stack(ground: Terrain, features: Terrain): Terrain {
  const f = createContact();
  return {
    rails: [],
    panels: [],
    sample(x, z, out) {
      features.sample(x, z, f);
      ground.sample(x, z, out);
      const dx = out.normal.x / out.normal.y + f.normal.x / f.normal.y;
      const dz = out.normal.z / out.normal.y + f.normal.z / f.normal.y;
      out.height += f.height;
      out.normal.x = dx;
      out.normal.y = 1;
      out.normal.z = dz;
      normalize(out.normal);
      if (f.height > 0) {
        out.surface = f.surface;
        out.faceX = f.faceX;
        out.faceZ = f.faceZ;
      }
      return out;
    },
  };
}

/** The ground a feature at `place` is solved on: the real one when given, else a plane at `pitch`. */
function baseFor(place: Place, pitch: number, ground?: Terrain): Terrain {
  return ground ? groundFrame(ground, place) : createSlope({ length: 600, width: 600, pitch });
}

const onBase = (base: Terrain, kickers: KickerConfig[]): Terrain => stack(base, createSlope({ length: 600, width: 600, pitch: 0, kickers }));

/**
 * A kicker solved for the speeds of its size. On `ground` (the real ground, features left out)
 * the flights and the ride run over it as it is — a landing that falls away steepens under
 * them — otherwise over a plane at `groundPitch`, the grade under the landing.
 */
export function designKicker(place: Place, size: Size, groundPitch: number, cfg: GenConfig, params: Params, ground?: Terrain, tilt = 0): FeatureSpec {
  const k = cfg.kicker;
  const preset = k.sizes[size];
  const H = preset.lip;
  const [vMin, vMax] = preset.speed as [number, number];
  const vMid = (vMin + vMax) / 2;
  const [popMin, popMax] = popRange(params);
  const popMid = (popMin + popMax) / 2;
  const theta = k.lipAngle * RAD;
  const phi = groundPitch;

  // The kicker at the origin facing straight down its axis, on the ground it will stand on: the
  // sim's own height function, so the solve and the ride agree.
  // On a plane the kicker is built on it directly, as it always was, so plane solves stay
  // bit-identical (parks built from them, like Talma, rebuild byte for byte).
  const base = baseFor(place, phi, ground);
  const on = (kickers: KickerConfig[]): Terrain => (ground ? onBase(base, kickers) : createSlope({ length: 600, width: 600, pitch: phi, kickers }));
  const under = createContact();
  const build = (deckLength: number, knuckleHeight: number, landingAngle: number): KickerConfig => {
    const [knuckleRadius, runoutRadius] = fitRadii(knuckleHeight, landingAngle, k.knuckleRadius, k.runoutRadius);
    return {
    x: 0,
    z: 0,
    width: k.width,
    lipHeight: H,
    lipAngle: theta,
    deckLength,
    knuckleHeight,
    sideTaper: k.sideTaper,
    deckWidth: k.width + k.landingExtra,
    deckTaper: k.deckTaper,
    landingAngle,
    knuckleRadius,
    runoutRadius,
    ...(tilt !== 0 ? { tilt } : {}),
    };
  };
  const radius = H / (1 - dm.cos(theta));
  const runIn = radius * dm.sin(theta);
  const air = (kc: KickerConfig, speed: number, pop: number): ReturnType<typeof fly> => {
    const t = on([kc]);
    const lipZ = -runIn + 0.02;
    const l = launch(t, 0, lipZ, 0, -1, speed, pop);
    return fly(t, params, 0, l.y, lipZ, l.vx, l.vy, l.vz, 6, false);
  };

  // Knuckle: where the slowest, unpopped air comes down to knuckle height — on a plane with
  // nothing on it past the lip, so the landing doesn't get in the way of finding it.
  let hk = H * k.knuckleFraction;
  let alphaAbs = ((k.landing[0] ?? 28) + (k.landing[1] ?? 35)) * 0.5 * RAD;
  let deck = 0;
  for (let it = 0; it < k.iterations; it++) {
    const probe = on([{ ...build(0.01, H, 0.5), deckWidth: k.width, knuckleHeight: undefined, landingAngle: undefined, deckLength: 0, landingLength: 0 }]);
    const lipZ = -runIn + 0.02;
    const l = launch(probe, 0, lipZ, 0, -1, vMin, popMin);
    // Step the flight until it is at knuckle height above the plane, coming down.
    let py = l.y;
    let pz = lipZ;
    let vy = l.vy;
    const dt = 1 / 240;
    for (let t = 0; t < 6; t += dt) {
      vy -= params.world.gravity * dt;
      py += vy * dt;
      pz += l.vz * dt;
      const below = ground ? base.sample(0, pz, under).height : pz * dm.tan(phi); // the ground under the point
      if (vy < 0 && py - below <= hk) break;
    }
    deck = Math.max(2, -pz - runIn - k.knuckleClear);

    // Landing angle from the sweet-spot air, then lengthen (raise the knuckle) until the
    // fastest air lands on the straight with margin.
    const alphaRel = Math.max(0.05, alphaAbs - phi);
    const kc = build(deck, hk, alphaRel);
    const mid = air(kc, vMid, popMid);
    // Arc angle at touchdown, from horizontal: back out the velocity from the drop over the last step.
    const fall = mid.descent;
    alphaAbs = Math.min((k.landing[1] ?? 35) * RAD, Math.max((k.landing[0] ?? 28) * RAD, fall - k.sweetOffset * RAD));
    const far = air(kc, vMax, popMid);
    const knuckleDrop = (kc.knuckleRadius ?? 0) * (1 - dm.cos(alphaRel));
    const runoutRise = (kc.runoutRadius ?? 0) * (1 - dm.cos(alphaRel));
    const straightEnd = deck + (kc.knuckleRadius ?? 0) * dm.sin(alphaRel) + Math.max(0, hk - knuckleDrop - runoutRise) / dm.tan(alphaRel);
    const reach = -far.z - runIn; // m past the lip
    if (straightEnd < deck + (1 + k.landingMargin) * (reach - deck) && hk < H * k.knuckleMax) hk = Math.min(H * k.knuckleMax, hk + H * 0.1);
  }

  // Against the sim: the real rider at vMin without a pop lands short of the closed-form
  // flight (what the lip does to it isn't in that model). Move the knuckle so it clears it.
  const alphaRel = Math.max(0.05, alphaAbs - phi);
  const slow = rideKicker(on([build(deck, hk, alphaRel)]), params, 0, runIn, deck, vMin, false);
  if (slow.landing && slow.past < k.knuckleClear * 0.5) deck = Math.max(2, deck + slow.past - k.knuckleClear * 0.5);
  const local = build(deck, hk, alphaRel);
  const checks: ArcCheck[] = [];
  for (const [speed, pop] of [
    [vMin, popMin],
    [vMid, popMid],
    [vMax, popMid],
    [vMax, popMax],
    [vMin, popMax],
  ] as [number, number][]) {
    const f = air(local, speed, pop);
    checks.push({ speed, pop, grade: f.grade, impact: f.impact, past: -f.z - runIn - deck });
  }
  const placed: KickerConfig = { ...local, x: place.x, z: place.z, yaw: place.yaw };
  return { kind: 'kicker', cfg: placed, meta: { type: 'kicker', size, speed: [vMin, vMax], lip: runIn, checks } };
}

/**
 * Step-up: a kicker whose landing is a table higher than its lip. The slowest air with a
 * medium pop comes down onto the top `landingOnTop` m past its edge; the top runs on past the
 * fastest air with a full pop, then drops away as a landing. Too much rise for the speed and
 * the air never reaches the top: the rise comes down until it does.
 */
export function designStepUp(place: Place, d: Draw, groundPitch: number, cfg: GenConfig, params: Params): FeatureSpec {
  const k = cfg.kicker;
  const st = cfg.stepUp;
  const size = st.size as Size;
  const H = k.sizes[size].lip;
  const [vMin, vMax] = k.sizes[size].speed as [number, number];
  const [popMin, popMax] = popRange(params);
  const popMid = (popMin + popMax) / 2;
  const theta = k.lipAngle * RAD;
  const radius = H / (1 - dm.cos(theta));
  const runIn = radius * dm.sin(theta);
  const probe = createSlope({ length: 600, width: 600, pitch: groundPitch, kickers: [{ x: 0, z: 0, width: k.width, lipHeight: H, lipAngle: theta, deckLength: 0, sideTaper: k.sideTaper, landingLength: 0 }] });
  // Where an air comes back down to `h` above the ground plane, m past the lip; −1 if it never gets that high.
  const downTo = (speed: number, pop: number, h: number): number => {
    const lipZ = -runIn + 0.02;
    const l = launch(probe, 0, lipZ, 0, -1, speed, pop);
    let py = l.y;
    let pz = lipZ;
    let vy = l.vy;
    let high = false;
    const dt = 1 / 240;
    for (let t = 0; t < 6; t += dt) {
      vy -= params.world.gravity * dt;
      py += vy * dt;
      pz += l.vz * dt;
      const above = py - pz * dm.tan(groundPitch);
      if (above > h) high = true;
      if (vy < 0 && above <= h) return high ? -pz - runIn : -1;
    }
    return -1;
  };
  let rise = pick(d, 'rise', st.rise);
  let near = downTo(vMin, popMid, H + rise);
  while (near < 0 && rise > 0.3) {
    rise -= 0.3;
    near = downTo(vMin, popMid, H + rise);
  }
  const deck = Math.max(st.face, near - st.landingOnTop);
  const far = downTo(vMax, popMax, H + rise);
  const top = Math.max(4, far - deck + st.topMargin);
  const c: KickerConfig = {
    x: place.x,
    z: place.z,
    yaw: place.yaw,
    width: k.width,
    lipHeight: H,
    lipAngle: theta,
    deckLength: deck,
    knuckleHeight: H + rise,
    topLength: top,
    sideTaper: k.sideTaper,
    deckWidth: k.width + k.landingExtra,
    deckTaper: k.deckTaper,
    landingAngle: Math.max(0.05, ((k.landing[0] ?? 28) + (k.landing[1] ?? 35)) * 0.5 * RAD - groundPitch),
  };
  [c.knuckleRadius, c.runoutRadius] = fitRadii(H + rise, c.landingAngle ?? 0.5, k.knuckleRadius, k.runoutRadius);
  return { kind: 'kicker', cfg: c, meta: { type: 'stepUp', size, speed: [vMin, vMax], lip: runIn } };
}

/**
 * A landing turns through its angle twice — over the knuckle and into the run-out — and each
 * arc costs height. When the two radii need more height than the landing has, the profile
 * has no straight left and steps up where the run-out begins; shrink both so they fit with
 * a fifth of the height left for the straight.
 */
function fitRadii(height: number, angle: number, knuckle: number, runout: number): [number, number] {
  const need = (knuckle + runout) * (1 - dm.cos(angle));
  const room = height * 0.8;
  if (need <= room) return [knuckle, runout];
  const f = room / need;
  return [knuckle * f, runout * f];
}

/**
 * A hip sized from flight. The takeoff comes from its size's preset; the lip stands `lip` m (or
 * `stepDown`) above the deck. On our ground a side landing can only fall as far as the deck
 * stands above the ground, so that height is solved, with the landing's grades: flown across the
 * aim range at the slowest, middle and top speeds over the real ground (or a plane at `pitch`),
 * the lowest deck whose medium airs at the middle speed all land clean, scoring the rest. The
 * table ends short of where the middle air at the lowest aim comes down, so the hip side or the
 * second landing takes it.
 */
export function designHip(place: Place, size: Size, d: Draw, cfg: GenConfig, params: Params, pitch = 0, ground?: Terrain, stepDown?: number): FeatureSpec {
  const C = cfg.hip;
  const P = C.sizes[size];
  const side: -1 | 0 | 1 = chance(d, 'single', C.single) ? (chance(d, 'left', 0.5) ? -1 : 1) : 0;
  // `lipOver` (an input, when given — a placed park's): m the lip stands above the table. 0 is
  // a table level with the lip, the reference's big hip (docs/hip-reference.md).
  const lipAboveDeck = d.inputs.lipOver ?? stepDown ?? P.lip;
  const [vMin = 8, vMax = 11] = P.speed;
  const vMid = (vMin + vMax) / 2;
  const [popMin, popMax] = popRange(params);
  const popMid = (popMin + popMax) / 2;
  const aims = [P.aim[0] ?? 10, ((P.aim[0] ?? 10) + (P.aim[1] ?? 30)) / 2, P.aim[1] ?? 30].map((a) => a * RAD);
  const toward = side === 0 ? 1 : side; // a double hip is symmetric: fly to one side
  const base = baseFor(place, pitch, ground);
  const build = (deck: number, deckLength: number, a0: number, a1: number): HipConfig => ({
    x: 0,
    z: 0,
    width: P.width,
    lipHeight: deck,
    lipAngle: P.lipAngle * RAD,
    deckLength,
    deckWidth: P.width,
    sideTaper: 0.5,
    deckTaper: 0.5,
    landingAngle: a1, // unused by a hip; the hip shape below sets the landing
    knuckleRadius: P.knuckleRadius,
    runoutRadius: C.bottomRadius,
    hip: { side, straightLip: P.straightLip, landingStart: a0, landingEnd: a1, knuckleRadius: P.knuckleRadius, bottomRadius: C.bottomRadius, stepDown: lipAboveDeck },
  });
  const terrain = (c: HipConfig): Terrain => stack(base, createSlope({ length: 600, width: 600, pitch: 0, corners: [c] }));
  const flight = (t: Terrain, c: HipConfig, aim: number, v: number, pop: number): ReturnType<typeof fly> => {
    const hip = c.hip;
    const runIn = hip ? hipTakeoff(c, hip).runIn : 0;
    const dx = toward * dm.sin(aim);
    const dz = -dm.cos(aim);
    const lipZ = -runIn + 0.02;
    const l = launch(t, 0, lipZ, dx, dz, v, pop);
    return fly(t, params, 0, l.y, lipZ, l.vx, l.vy, l.vz, 6, false);
  };

  // Table: a long one at any height catches the middle air at the lowest aim; end it short of that.
  const probe = build(4, 80, 30 * RAD, 30 * RAD);
  const runIn = probe.hip ? hipTakeoff(probe, probe.hip).runIn : 0;
  const caught = flight(terrain(probe), probe, aims[0] ?? 0, vMid, popMid);
  const reach = -caught.z - runIn;
  const deckLength = Math.max(0, Math.min(pick(d, 'table', P.table), reach - C.knuckleClear));

  const under = createContact();
  let best: { c: HipConfig; ok: boolean; score: number } | undefined;
  const [g0 = 15, g1 = 50, gStep = 5] = C.grades;
  // `deck` (an input, when given): the table's height over the ground, held — the search for
  // the lowest deck that lands clean builds a tower where the ground falls away ahead.
  const [d0 = 1.5, d1 = 10, dStep = 1] = d.inputs.deck !== undefined ? [d.inputs.deck, d.inputs.deck, 1] : C.deck;
  for (let deck = d0; deck <= d1 + 1e-9; deck += dStep) {
    for (let a0 = g0; a0 <= g1 + 1e-9; a0 += gStep) {
      for (let a1 = a0; a1 <= Math.min(g1, a0 + C.spread) + 1e-9; a1 += gStep) {
        const c = build(deck, deckLength, a0 * RAD, a1 * RAD);
        const t = terrain(c);
        let ok = true;
        let score = 0;
        for (let i = 0; i < aims.length; i++) {
          const aim = aims[i] ?? 0;
          for (const [v, pop] of [[vMin, popMin], [vMid, popMid], [vMax, popMid], [vMax, popMax]] as const) {
            const f = flight(t, c, aim, v, pop);
            score += f.grade === 'clean' ? 2 : f.grade === 'sketchy' ? 0 : -4;
            if (v === vMid && f.grade !== 'clean') ok = false;
            // The landing has to be long enough to take them: a medium air at the middle and top
            // speed, at the middle and high aim, comes down on it — not on the ground past it.
            if (i > 0 && pop === popMid && t.sample(f.x, f.z, under).height - base.sample(f.x, f.z, under).height < 0.05) ok = false;
          }
        }
        if (!best || (ok && !best.ok) || (ok === best.ok && score > best.score)) best = { c, ok, score };
      }
    }
    if (best?.ok && best.score === aims.length * 8) break; // every air clean: the lowest deck that does it
    if (best?.ok && deck >= d0 + 2 * dStep) break; // middle airs clean, and a taller deck isn't helping much
  }
  const c: HipConfig = { ...(best?.c ?? build(d0, deckLength, 30 * RAD, 45 * RAD)), x: place.x, z: place.z, yaw: place.yaw };
  const type = side === 0 ? 'double hip' : side < 0 ? 'hip left' : 'hip right';
  return { kind: 'corner', cfg: c, meta: { type, size, speed: [vMin, vMax], lip: c.hip ? hipTakeoff(c, c.hip).runIn : 0 } };
}

export function designQuarter(place: Place, d: Draw, cfg: GenConfig): FeatureSpec {
  const q = cfg.quarter;
  const c: QuarterConfig = {
    x: place.x,
    z: place.z,
    yaw: place.yaw,
    width: pick(d, 'width', q.width),
    height: pick(d, 'height', q.height),
    angle: q.angle * RAD,
    radius: pick(d, 'radius', q.radius),
    deck: q.deck,
    sideTaper: q.sideTaper,
  };
  return { kind: 'quarter', cfg: c, meta: { type: 'quarter' } };
}

/**
 * Hip quarter: two quarter-pipe sections meeting at an inside corner at `place`, facing back up
 * its axis. The first runs off to one side; the second turns toward the rider by `angle`, so an
 * air along the first one's coping comes down on the second's face. Each section turns about
 * its own origin, so the origins go at the turned offsets and the pair turns as one.
 */
/**
 * Two quarter sections meeting at a corner (cx, cz) where their transitions start: the ends
 * there run on and are cut along the corner's bisector, so they make one wall — a convex
 * corner (outside hip) has no gap to ride through, a concave one a clean valley.
 * `aEnd`/`bEnd` are the across-sides (±1) of each section that face the corner.
 */
export function joinQuarters(a: QuarterConfig, aEnd: 1 | -1, b: QuarterConfig, bEnd: 1 | -1, cx: number, cz: number): [QuarterConfig, QuarterConfig] {
  // Into each section from the corner, along its width (across is (cos yaw, sin yaw)).
  const ya = a.yaw ?? 0;
  const yb = b.yaw ?? 0;
  const dax = -aEnd * dm.cos(ya), daz = -aEnd * dm.sin(ya);
  const dbx = -bEnd * dm.cos(yb), dbz = -bEnd * dm.sin(yb);
  // Each is cut on the other's side of the bisector.
  return [
    { ...a, joinEnd: aEnd, mitre: [cx, cz, dbx - dax, dbz - daz] },
    { ...b, joinEnd: bEnd, mitre: [cx, cz, dax - dbx, daz - dbz] },
  ];
}

export function designHipQuarter(place: Place, d: Draw, cfg: GenConfig): FeatureSpec[] {
  const H = cfg.hipQuarter;
  const q = cfg.quarter;
  const m = chance(d, 'left', 0.5) ? -1 : 1; // which side the first section runs off to
  const W = pick(d, 'width', H.width);
  // Inside (the second section bends toward the rider) or outside (away): joined at the corner,
  // both transfer — the outside one needs the air over the corner, the inside one is a bowl corner.
  const b = pick(d, 'angle', H.angle) * RAD * (chance(d, 'outside', H.outside) ? -1 : 1);
  const shape = { width: W, height: pick(d, 'height', q.height), angle: q.angle * RAD, radius: pick(d, 'radius', q.radius), deck: q.deck, sideTaper: q.sideTaper };
  const cs = dm.cos(place.yaw);
  const sn = dm.sin(place.yaw);
  // Offsets in the pair's own frame (x across, z back up the axis), turned with it.
  const at = (x: number, z: number, yaw: number): QuarterConfig => ({ ...shape, x: place.x + x * cs - z * sn, z: place.z + x * sn + z * cs, yaw: place.yaw + yaw });
  const [a, bq] = joinQuarters(at((-m * W) / 2, 0, 0), m, at((m * W * dm.cos(b)) / 2, (W * dm.sin(b)) / 2, m * b), -m as 1 | -1, place.x, place.z);
  return [
    { kind: 'quarter', cfg: a, meta: { type: 'hipQuarter' } },
    { kind: 'quarter', cfg: bq, meta: { type: 'hipQuarter' } },
  ];
}

export function designShape(kind: 'roller' | 'spine' | 'sideHit', place: Place, d: Draw, cfg: GenConfig): FeatureSpec {
  let shape: ShapeConfig;
  if (kind === 'spine') {
    const p = cfg.spine;
    const height = pick(d, 'height', p.height);
    const [knuckleRadius, footRadius] = fitRadii(height, p.angle * RAD, p.knuckleRadius, p.footRadius);
    shape = { kind, ...place, height, angle: p.angle * RAD, knuckleRadius, footRadius, width: pick(d, 'width', p.width), taper: p.taper };
  } else if (kind === 'roller') {
    const p = cfg.roller;
    shape = { kind, ...place, height: pick(d, 'height', p.height), length: pick(d, 'length', p.length), width: pick(d, 'width', p.width), taper: p.taper };
  } else {
    const p = cfg.sideHit;
    shape = { kind, ...place, height: pick(d, 'height', p.height), angle: p.angle * RAD, back: p.back, width: pick(d, 'width', p.width), taper: p.taper };
  }
  return { kind: 'shape', cfg: shape, meta: { type: kind } };
}

/**
 * A rail or box laid along `yaw` from (x, z): straight, or flat-down (a flat section, then
 * down with the slope). Heights are above the snow, as the sim's rails take them. Ridden
 * from either end: nothing here makes it one-way.
 */
export function designRail(place: Place, d: Draw, cfg: GenConfig, ground?: Terrain): FeatureSpec {
  const r = cfg.rail;
  const len = pick(d, 'length', r.length);
  const h = pick(d, 'height', r.height);
  const box = chance(d, 'box', 0.4) === 1;
  const flatDown = chance(d, 'flatDown', 0.4) === 1;
  const dx = dm.sin(place.yaw);
  const dz = -dm.cos(place.yaw);
  const at = (along: number, height: number, side = 0): [number, number, number] => [place.x + dx * along - dz * side, height, place.z + dz * along + dx * side];
  let points = flatDown ? [at(0, h), at(len * 0.45, h + r.kink), at(len, h)] : [at(0, h), at(len, h)];
  // `shape` (an input, when given — a placed park's, never a seed's): the jibs a straight bar
  // isn't. Every one starts at `h`, so it is ridden onto like the others; its numbers are
  // inputs too. Curves are short straight pieces (rails.ts).
  const shape = d.inputs.shape ?? 0;
  const steps = 8;
  let type = box ? 'box' : 'rail';
  if (shape === 1) {
    // Rainbow: an arch `arch` m higher in the middle.
    const arch = d.inputs.arch ?? 0;
    points = [];
    for (let i = 0; i <= steps; i++) points.push(at((len * i) / steps, h + arch * dm.sin((Math.PI * i) / steps)));
    type = 'rainbow';
  } else if (shape === 2) {
    // C: turns `bend`° in all (+ toward the rider's right), on a circular arc.
    const bend = (d.inputs.bend ?? 0) * RAD;
    points = [];
    for (let i = 0; i <= steps; i++) {
      const a = (bend * i) / steps;
      points.push(bend === 0 ? at((len * i) / steps, h) : at((len / bend) * dm.sin(a), h, (len / bend) * (1 - dm.cos(a))));
    }
    type = 'cRail';
  } else if (shape === 3) {
    // Double kink (flat-down-flat-down): two steps of `kink` m against the ground.
    const k = d.inputs.kink ?? r.kink;
    points = [at(0, h), at(len * 0.25, h + k), at(len * 0.5, h), at(len * 0.75, h + k), at(len, h)];
    type = 'kinked';
  } else if (shape === 5) {
    // Over a knuckle: the same height above the snow all the way, in short pieces, so it lies
    // along a deck and bends down the landing with the ground — a flat-down the hill shapes.
    points = [];
    for (let i = 0; i <= steps; i++) points.push(at((len * i) / steps, h));
    type = 'flatDown';
  } else if (shape === 6 && ground) {
    // Into space: along a deck for `deck` m, then straight on at the deck's own grade while
    // the ground falls away under it, so it ends in the air over the landing.
    const c = createContact();
    const deck = d.inputs.deck ?? len;
    const y = (along: number): number => ground.sample(place.x + dx * along, place.z + dz * along, c).height;
    const grade = (y(deck) - y(0)) / deck;
    points = [at(0, h), at(deck, h)];
    for (let i = 1; i <= steps; i++) {
      const along = deck + ((len - deck) * i) / steps;
      points.push(at(along, y(0) + h + grade * along - y(along)));
    }
    type = 'railToDrop';
  } else if (shape === 4) {
    // Up rail (a cannon): climbs `rise` m off the ground and ends in the air.
    points = [at(0, h), at(len, h + (d.inputs.rise ?? 0))];
    type = 'upRail';
  } else if (shape === 7) {
    // S: turns `bend`° one way over its first half and back over its second, so it ends
    // heading as it started, a little to that side.
    const bend = (d.inputs.bend ?? 0) * RAD;
    const half = steps / 2;
    points = [at(0, h)];
    let along = 0;
    let side = 0;
    for (let i = 1; i <= steps; i++) {
      // Heading at the middle of piece i: up to `bend` at the S's middle, back to 0 at its end.
      const a = (bend * (i <= half ? i - 0.5 : steps - i + 0.5)) / half;
      along += (len / steps) * dm.cos(a);
      side += (len / steps) * dm.sin(a);
      points.push(at(along, h, side));
    }
    type = 'sRail';
  } else if (shape === 8) {
    // Down-flat-down: a quarter of it falling `kink` m against the ground, half of it climbing
    // twice that (flatter than the hill), a quarter falling back to where it started.
    const k = d.inputs.kink ?? r.kink;
    points = [at(0, h), at(len * 0.25, h - k), at(len * 0.75, h + k), at(len, h)];
    type = 'downFlatDown';  } else if (shape === 9) {
    // Flat-up-flat: a kinked handrail ridden the wrong way — along its low end, up the kink
    // `rise` m, along its high end and off that into the air.
    const rise = d.inputs.rise ?? 0;
    points = [at(0, h), at(len * 0.3, h), at(len * 0.7, h + rise), at(len, h + rise)];
    type = 'flatUpFlat';
  }
  const rail: RailConfig = box ? { points, width: r.boxWidth } : { points };
  return { kind: 'rail', cfg: rail, meta: { type } };
}

// Obstacles from docs/obstacles-plan.md. Each returns its parts — one, or a takeoff and its
// rail — or none when the spot or the speed can't make it work. The caller gives parts of one
// obstacle a shared `meta.group`.

/** A park side hit: the small painted kicker that fills between bigger features. */
/**
 * A rail stood on something, so it is popped onto and not stepped onto (docs/laax-layout-plan.md
 * §3a). For a placed park: every number is an input. `seat`:
 *
 * 1 — a platform. A low shelf `platform` m high, `rise` m of ramp up to it; the rail starts
 *     `lead` m onto its top, `height` above it, and runs `over` m out past its face, level, so
 *     it ends over a drop (a shaped rail stands wholly on it instead). `place` is where the
 *     rail starts.
 * 2 — a ramp. A small takeoff `ramp` m high at `rampAngle`°, then a gap: the rail starts `gap` m
 *     past the ramp's back, where the air ridden off it unpopped at `speed` is, less `over`.
 *     `place` is the ramp's foot. Nothing built if that air is too low or meets the rail too
 *     steeply to catch.
 *
 * The rail comes first of the parts: it is the feature a line counts.
 */
export function designRailOn(place: Place, d: Draw, cfg: GenConfig, params: Params, ground: Terrain, speed: number): FeatureSpec[] {
  const i = d.inputs;
  const dx = dm.sin(place.yaw);
  const dz = -dm.cos(place.yaw);
  const at = (along: number, height: number): [number, number, number] => [place.x + dx * along, height, place.z + dz * along];
  const len = i.length ?? 0;
  const h = i.height ?? 0;
  const box = (i.box ?? 0) > 0;
  const width = (i.seatWidth ?? 0) || 4;
  const taper = i.seatTaper ?? 1;
  if (i.seat === 1) {
    const rise = i.rise ?? 0;
    const lead = i.lead ?? 0;
    const over = Math.min(i.over ?? 0, len);
    const top = i.platform ?? 0;
    const shelf: ShelfConfig = { kind: 'shelf', x: place.x - dx * (rise + lead), z: place.z - dz * (rise + lead), yaw: place.yaw, height: top, rise, top: lead + len - over, face: cfg.drop.face * RAD, width, taper };
    // Heights are above the snow under each point, the platform included: past its face the
    // snow is `top` lower, so the rail's last point is that much higher to stay level.
    if ((i.shape ?? 0) > 0) {
      // A shaped rail (a rainbow, a kink) stands wholly on the platform, which runs a little
      // past its end: off the rail, then off the platform.
      shelf.top = lead + len + over;
      return [designRail(place, d, cfg, ground), { kind: 'shape', cfg: shelf, meta: { type: 'platform' } }];
    }
    const points = [at(0, h), at(len - over, h), at(len, h + top)];
    return [
      { kind: 'rail', cfg: box ? { points, width: cfg.rail.boxWidth } : { points }, meta: { type: box ? 'box' : 'rail' } },
      { kind: 'shape', cfg: shelf, meta: { type: 'platform' } },
    ];
  }
  if (i.seat === 2) {
    const G = cfg.gapToRail;
    const hit: SideHitConfig = { kind: 'sideHit', x: 0, z: 0, yaw: 0, height: i.ramp ?? 0, angle: (i.rampAngle ?? G.angle) * RAD, back: G.back, width, taper, paint: true };
    const runIn = shapeLip(hit);
    const t = stack(groundFrame(ground, place), createSlope({ length: 600, width: 600, pitch: 0, shapes: [hit] }));
    const air = rideArc(t, params, 0, runIn, speed, 0);
    const start = G.back + (i.gap ?? 0);
    let k = 0;
    while (k < air.length && (air[k]?.[0] ?? 0) < start) k++;
    const p = air[k];
    if (!p) return [];
    const height = p[1] - (i.over ?? G.rail.over);
    if (height < (cfg.rail.height[0] ?? 0.4)) return [];
    const end = i.end ?? height;
    if (p[2] - dm.atan((height - end) / len) > params.rail.captureAngle * G.rail.steep) return [];
    const points = [at(runIn + start, height), at(runIn + start + len, end)];
    return [
      { kind: 'rail', cfg: box ? { points, width: cfg.rail.boxWidth } : { points }, meta: { type: 'rampRail', lip: runIn } },
      { kind: 'shape', cfg: { ...hit, ...place }, meta: { type: 'ramp', lip: runIn } },
    ];
  }
  return [designRail(place, d, cfg, ground)];
}

/**
 * A hip as a ridge (docs/hip-reference.md; `RidgeHipConfig`): a transition takeoff, a crest, a
 * landing wall off one side. For a placed park: every number is an input — `height` m,
 * `lipAngle`°, `wallAngle`°, `wallRadius` m, `crest` m, `hipAngle`°, `width` m, `left` for a
 * landing to the left — as settled on the shape sheet, and the speeds are the ones asked for.
 */
export function designRidgeHip(place: Place, d: Draw, speed: readonly [number, number]): FeatureSpec[] {
  const i = d.inputs;
  // `double`: a landing off both sides, the table between them.
  const side: 1 | -1 | 0 = (i.double ?? 0) > 0 ? 0 : (i.left ?? 0) > 0 ? -1 : 1;
  const shape: RidgeHipConfig = {
    kind: 'ridgeHip',
    ...place,
    height: i.height ?? 0,
    lipAngle: (i.lipAngle ?? 0) * RAD,
    width: i.width ?? 0,
    crest: i.crest ?? 0,
    side,
    hipAngle: (i.hipAngle ?? 90) * RAD,
    wallAngle: (i.wallAngle ?? 0) * RAD,
    wallRadius: i.wallRadius ?? 0,
    taper: i.taper ?? 1,
    paint: true,
  };
  return [{ kind: 'shape', cfg: shape, meta: { type: side === 0 ? 'double hip' : side < 0 ? 'hip left' : 'hip right', speed: [speed[0], speed[1]], lip: shapeLip(shape) } }];
}

export function designMini(place: Place, d: Draw, cfg: GenConfig): FeatureSpec[] {
  const m = cfg.mini;
  const shape: SideHitConfig = { kind: 'sideHit', ...place, height: pick(d, 'height', m.height), angle: pick(d, 'angle', m.angle) * RAD, back: m.back, width: pick(d, 'width', m.width), taper: m.taper, paint: true };
  return [{ kind: 'shape', cfg: shape, meta: { type: 'mini', speed: m.speed as [number, number], lip: shapeLip(shape) } }];
}

export function designKnoll(place: Place, d: Draw, cfg: GenConfig): FeatureSpec[] {
  const k = cfg.knoll;
  const radius = pick(d, 'radius', k.radius);
  return [{ kind: 'shape', cfg: { kind: 'knoll', ...place, height: pick(d, 'height', k.height), radius, back: radius * pick(d, 'back', k.back) }, meta: { type: 'knoll', lip: 0 } }];
}

/** A round rail lying along `yaw` on a low mound — ollie it or bonk it. */
export function designLog(place: Place, d: Draw, cfg: GenConfig): FeatureSpec[] {
  const L = cfg.log;
  const len = pick(d, 'length', L.length);
  const h = pick(d, 'height', L.height);
  const ax = dm.sin(place.yaw);
  const az = -dm.cos(place.yaw);
  const rail: RailConfig = { points: [[place.x, h, place.z], [place.x + ax * len, h, place.z + az * len]] };
  // The mound is a roller turned across the log, its crest under the log's middle.
  const midX = place.x + (ax * len) / 2;
  const midZ = place.z + (az * len) / 2;
  const across = place.yaw + Math.PI / 2;
  const mound: ShapeConfig = {
    kind: 'roller',
    x: midX - (dm.sin(across) * L.moundLength) / 2,
    z: midZ + (dm.cos(across) * L.moundLength) / 2,
    yaw: across,
    height: L.mound,
    length: L.moundLength,
    width: len,
    taper: 1.5,
  };
  return [
    { kind: 'rail', cfg: rail, meta: { type: 'log' } },
    { kind: 'shape', cfg: mound, meta: { type: 'log' } },
  ];
}

/**
 * Two low quarter pipes facing across a flat bottom, running down the hill from `place` along
 * `yaw`: ridden wall to wall at park speed. Each wall turns about its own origin, so placing
 * the origins at the turned offsets turns the pipe as one. Only on the grade it was made for.
 */
export function designMiniPipe(place: Place, groundPitch: number, d: Draw, cfg: GenConfig): FeatureSpec[] {
  const P = cfg.miniPipe;
  // `fixed` (an input): a pipe placed by hand on ground cut for it — Laax's two, in their own
  // trenches — keeps the axis and the grade it is given.
  const fixed = (d.inputs.fixed ?? 0) > 0;
  if (!fixed && (groundPitch < (P.grade[0] ?? 0) * RAD || groundPitch > (P.grade[1] ?? 90) * RAD)) return [];
  const length = pick(d, 'length', P.length);
  const flat = pick(d, 'flat', P.flat);
  const height = pick(d, 'height', P.height);
  const angle = pick(d, 'angle', P.angle) * RAD;
  const radius = pick(d, 'radius', P.radius);
  const ax = dm.sin(place.yaw);
  const az = -dm.cos(place.yaw);
  const cx = place.x + (ax * length) / 2;
  const cz = place.z + (az * length) / 2;
  const wall = (side: 1 | -1): FeatureSpec => {
    const off = (side * flat) / 2;
    const q: QuarterConfig = {
      x: cx + off * dm.cos(place.yaw),
      z: cz + off * dm.sin(place.yaw),
      yaw: place.yaw,
      side,
      width: length,
      height,
      angle,
      radius,
      deck: P.deck,
      backAngle: P.backAngle * RAD,
      sideTaper: P.sideTaper,
    };
    return { kind: 'quarter', cfg: q, meta: { type: 'miniPipe' } };
  };
  return [wall(-1), wall(1)];
}

/**
 * A flight off a takeoff at the origin facing down −Z on plane `t` (pitch `pitch`): metres
 * past the lip and height above the plane, every few ticks until it comes down.
 */
function arc(t: Terrain, runIn: number, speed: number, pop: number, pitch: number, params: Params): [number, number][] {
  const lipZ = -runIn + 0.02;
  const l = launch(t, 0, lipZ, 0, -1, speed, pop);
  const f = fly(t, params, 0, l.y, lipZ, l.vx, l.vy, l.vz, 6, true);
  const tanP = dm.tan(pitch);
  const out: [number, number][] = [];
  for (let i = 0; i + 2 < f.points.length; i += 3) {
    const y = f.points[i + 1] ?? 0;
    const z = f.points[i + 2] ?? 0;
    out.push([-z - runIn, y - z * tanP]);
  }
  return out;
}

/** Metres past the lip where an arc, coming down, passes `h` above the plane; −1 if it never does. */
function downThrough(a: [number, number][], h: number): number {
  let top = 0;
  for (let i = 1; i < a.length; i++) if ((a[i]?.[1] ?? 0) > (a[top]?.[1] ?? 0)) top = i;
  for (let i = top; i < a.length; i++) if ((a[i]?.[1] ?? 0) <= h) return a[i]?.[0] ?? -1;
  return -1;
}

/** Lowest point of an arc above the plane between `from` and `to` m past the lip. */
function lowestOver(a: [number, number][], from: number, to: number): number {
  let low = Infinity;
  for (const [past, above] of a) if (past >= from && past <= to) low = Math.min(low, above);
  return low;
}

/**
 * Euro gap: a tabletop (table at lip height) with a rail along the table to air over. The
 * landing comes from the kicker solve; the knuckle moves to where the slowest unpopped air
 * comes down to table height. The rail sits between the lip and the knuckle, low enough that
 * the slowest air with a medium pop clears its top by `clear` — a rider short of that lands on
 * it, which is a real jib.
 */
export function designEuroGap(place: Place, size: Size, groundPitch: number, d: Draw, cfg: GenConfig, params: Params): FeatureSpec[] {
  const E = cfg.euroGap;
  const base = designKicker({ x: 0, z: 0, yaw: 0 }, size, groundPitch, cfg, params);
  const k = base.cfg as KickerConfig;
  const H = k.lipHeight;
  const runIn = (H / (1 - dm.cos(k.lipAngle))) * dm.sin(k.lipAngle);
  const [vMin, vMax] = base.meta?.speed ?? [0, 0];
  const [popMin, popMax] = popRange(params);
  const popMid = (popMin + popMax) / 2;
  const probe = createSlope({ length: 600, width: 600, pitch: groundPitch, kickers: [{ x: 0, z: 0, width: k.width, lipHeight: H, lipAngle: k.lipAngle, deckLength: 0, sideTaper: k.sideTaper, landingLength: 0 }] });
  const reach = downThrough(arc(probe, runIn, vMin, popMin, groundPitch, params), H);
  if (reach < 0) return [];
  const deck = Math.min(E.table[1] ?? 18, Math.max(E.table[0] ?? 8, reach - cfg.kicker.knuckleClear));
  const landingAngle = k.landingAngle ?? 0.5;
  const [knuckleRadius, runoutRadius] = fitRadii(H, landingAngle, cfg.kicker.knuckleRadius, cfg.kicker.runoutRadius);
  const table: KickerConfig = {
    x: place.x,
    z: place.z,
    yaw: place.yaw,
    width: k.width,
    lipHeight: H,
    lipAngle: k.lipAngle,
    deckLength: deck,
    sideTaper: k.sideTaper,
    deckWidth: k.deckWidth ?? k.width,
    deckTaper: k.deckTaper ?? k.sideTaper,
    landingAngle,
    knuckleRadius,
    runoutRadius,
  };
  const R = E.rail;
  const from = R.start;
  const to = deck - R.setBack;
  if (to - from < (R.length[0] ?? 4)) return [];
  const len = Math.min(pick(d, 'railLength', R.length), to - from);
  const r0 = from + (to - from - len) / 2;
  const over = lowestOver(arc(probe, runIn, vMin, popMid, groundPitch, params), r0, r0 + len) - H - R.clear;
  const railH = Math.min(R.height[1] ?? 1, over);
  if (railH < (R.height[0] ?? 0.3)) return [];
  const ax = dm.sin(place.yaw);
  const az = -dm.cos(place.yaw);
  const at = (along: number): [number, number, number] => [place.x + ax * along, railH, place.z + az * along];
  return [
    { kind: 'kicker', cfg: table, meta: { type: 'euroGap', size, speed: [vMin, vMax], lip: runIn } },
    { kind: 'rail', cfg: { points: [at(runIn + r0), at(runIn + r0 + len)] }, meta: { type: 'euroGap' } },
  ];
}

/**
 * Gap to rail: a small painted takeoff, a gap, then a down rail — high where the air reaches
 * it, falling to `rail.end` above the snow, steeper than the slope. Placed from the real rider
 * (a small lip launches lower than the flight model has it) with a half charge: the rail starts
 * where the air, coming down, is `over` above its top, and the air must meet it within
 * `rail.steep` of the capture angle — a rail dropped onto steeply doesn't catch. The design
 * speed is the one in range whose gap from the takeoff's back comes nearest the middle of
 * `gap`; none in range → nothing here.
 */
export function designGapToRail(place: Place, groundPitch: number, d: Draw, cfg: GenConfig, params: Params): FeatureSpec[] {
  const G = cfg.gapToRail;
  const R = G.rail;
  const hit: SideHitConfig = { kind: 'sideHit', x: 0, z: 0, yaw: 0, height: pick(d, 'height', G.height), angle: G.angle * RAD, back: G.back, width: G.width, taper: G.taper, paint: true };
  const runIn = shapeLip(hit);
  const t = createSlope({ length: 600, width: 600, pitch: groundPitch, shapes: [hit] });
  const len = pick(d, 'railLength', R.length);
  const want = ((G.gap[0] ?? 1) + (G.gap[1] ?? 4)) / 2;
  let best: { v: number; start: number; height: number } | undefined;
  for (let v = G.speed[0] ?? 3; v <= (G.speed[1] ?? 8) + 1e-9; v += 0.5) {
    const air = rideArc(t, params, 0, runIn, v, 0.5);
    let top = 0;
    for (let i = 1; i < air.length; i++) if ((air[i]?.[1] ?? 0) > (air[top]?.[1] ?? 0)) top = i;
    // First point coming down that's low enough for the tallest start.
    let i = top;
    while (i < air.length && (air[i]?.[1] ?? 0) > (R.height[1] ?? 2) + R.over) i++;
    const p = air[i];
    if (!p) continue;
    const height = p[1] - R.over;
    if (height < (R.height[0] ?? 0.5)) continue;
    const railAngle = groundPitch + dm.atan((height - R.end) / len);
    const meetAngle = air[Math.min(air.length - 1, i + 6)]?.[2] ?? 0; // where it actually meets the rail, a few ticks on
    if (meetAngle - railAngle > params.rail.captureAngle * R.steep) continue;
    const gap = p[0] - G.back;
    if (gap < (G.gap[0] ?? 1) || gap > (G.gap[1] ?? 4)) continue;
    if (!best || Math.abs(gap - want) < Math.abs(best.start - G.back - want)) best = { v, start: p[0], height };
  }
  if (!best) return [];
  const ax = dm.sin(place.yaw);
  const az = -dm.cos(place.yaw);
  const at = (along: number, h: number): [number, number, number] => [place.x + ax * along, h, place.z + az * along];
  return [
    { kind: 'shape', cfg: { ...hit, ...place }, meta: { type: 'gapToRail', speed: [best.v - 1, best.v + 1], lip: runIn } },
    { kind: 'rail', cfg: { points: [at(runIn + best.start, best.height), at(runIn + best.start + len, R.end)] }, meta: { type: 'gapToRail' } },
  ];
}

/** A jib table — low lip, long flat deck, gentle landing — with a rail or box along the deck. */
export function designJibTable(place: Place, d: Draw, cfg: GenConfig): FeatureSpec[] {
  const J = cfg.jibTable;
  const theta = J.lipAngle * RAD;
  const runIn = (J.lip / (1 - dm.cos(theta))) * dm.sin(theta);
  const deck = pick(d, 'deck', J.deck);
  const landingAngle = J.landingAngle * RAD;
  const [knuckleRadius, runoutRadius] = fitRadii(J.lip, landingAngle, J.knuckleRadius, J.runoutRadius);
  const table: KickerConfig = {
    x: place.x,
    z: place.z,
    yaw: place.yaw,
    width: J.width,
    deckWidth: J.width,
    lipHeight: J.lip,
    lipAngle: theta,
    deckLength: deck,
    sideTaper: J.sideTaper,
    landingAngle,
    knuckleRadius,
    runoutRadius,
  };
  const R = J.rail;
  const len = Math.min(pick(d, 'railLength', R.length), deck - R.start - R.end);
  const h = pick(d, 'railHeight', R.height);
  const box = chance(d, 'box', 0.5) === 1;
  const ax = dm.sin(place.yaw);
  const az = -dm.cos(place.yaw);
  const at = (along: number): [number, number, number] => [place.x + ax * along, h, place.z + az * along];
  const points = [at(runIn + R.start), at(runIn + R.start + len)];
  return [
    { kind: 'kicker', cfg: table, meta: { type: 'jibTable', speed: cfg.lines.railSpeed as [number, number], lip: runIn } },
    { kind: 'rail', cfg: box ? { points, width: J.box } : { points }, meta: { type: box ? 'box' : 'rail' } },
  ];
}

// Build step 3: obstacles solved over the real ground. `ground` is the ground alone (no
// features), as the generator has it.

/** m the ground falls away below the run-in's grade, `probe` m along `place`'s axis. */
export function dropAhead(ground: Terrain, place: Place, probe: number): number {
  const base = groundFrame(ground, place);
  const c = createContact();
  const h0 = base.sample(0, 0, c).height;
  const grade = (h0 - base.sample(0, -8, c).height) / 8; // the run-in's fall per metre
  return h0 - grade * probe - base.sample(0, -probe, c).height;
}

/** Step-down: a kicker where the ground falls away below it, solved over that ground. */
export function designStepDown(place: Place, size: Size, groundPitch: number, ground: Terrain, cfg: GenConfig, params: Params): FeatureSpec[] {
  const drop = dropAhead(ground, place, cfg.stepDown.probe);
  if (drop < (cfg.stepDown.drop[0] ?? 1) || drop > (cfg.stepDown.drop[1] ?? 6)) return [];
  const f = designKicker(place, size, groundPitch, cfg, params, ground);
  f.meta = { ...(f.meta ?? { type: 'stepDown' }), type: 'stepDown' };
  return [f];
}

/**
 * Booter: a big natural kicker with nothing built after it — the ground below is the landing.
 * Only where, over a run of speeds `span` m/s wide, a medium air comes down clean on ground
 * that is `landing`° steep; then the real rider rides it once at the middle speed.
 */
export function designBooter(place: Place, ground: Terrain, d: Draw, cfg: GenConfig, params: Params): FeatureSpec[] {
  const B = cfg.booter;
  const hit: SideHitConfig = { kind: 'sideHit', x: 0, z: 0, yaw: 0, height: pick(d, 'height', B.height), angle: pick(d, 'angle', B.angle) * RAD, back: B.back, width: pick(d, 'width', B.width), taper: B.taper };
  const runIn = shapeLip(hit);
  const base = groundFrame(ground, place);
  const t = stack(base, createSlope({ length: 600, width: 600, pitch: 0, shapes: [hit] }));
  const [popMin, popMax] = popRange(params);
  const c = createContact();
  const good: number[] = [];
  // `top` (an input, when given): search faster than the kit's own booters go — a takeoff
  // sized to a real table (Laax's kicker line) is ridden at 15–19 m/s.
  const top = Math.max(B.speed[1] ?? 18, d.inputs.top ?? 0);
  for (let v = B.speed[0] ?? 10; v <= top + 1e-9; v += 1) {
    const lipZ = -runIn + 0.02;
    const l = launch(t, 0, lipZ, 0, -1, v, (popMin + popMax) / 2);
    const f = fly(t, params, 0, l.y, lipZ, l.vx, l.vy, l.vz, 6, false);
    const steep = dm.acos(base.sample(f.x, f.z, c).normal.y) / RAD;
    if (f.grade === 'clean' && steep >= (B.landing[0] ?? 28) && steep <= (B.landing[1] ?? 38)) good.push(v);
    else if (good.length) break;
  }
  const lo = good[0];
  const hi = good[good.length - 1];
  if (lo === undefined || hi === undefined || hi - lo < B.span) return [];
  const mid = (lo + hi) / 2;
  if (rideKicker(t, params, 0, runIn, 0, mid, false).landing !== 'clean') return [];
  return [{ kind: 'shape', cfg: { ...hit, ...place }, meta: { type: 'booter', speed: [lo, hi], lip: runIn } }];
}

/**
 * Cliff drop, built as a shelf the ground rises onto (the ground can't be cut). The tallest
 * height in range whose edge, ridden off without a pop or with a medium one at the slowest,
 * middle and top speed, lands clean on the ground below; then the real rider rides it once.
 */
export function designDrop(place: Place, ground: Terrain, d: Draw, cfg: GenConfig, params: Params): FeatureSpec[] {
  const D = cfg.drop;
  const base = groundFrame(ground, place);
  const [vMin = 6, vMax = 14] = D.speed;
  const [popMin, popMax] = popRange(params);
  const rise = pick(d, 'rise', D.rise);
  const top = pick(d, 'top', D.top);
  const width = pick(d, 'width', D.width);
  const edge = rise + top;
  for (let height = D.height[1] ?? 6; height >= (D.height[0] ?? 2) - 1e-9; height -= 0.5) {
    const shelf: ShelfConfig = { kind: 'shelf', x: 0, z: 0, yaw: 0, height, rise, top, face: D.face * RAD, width, taper: D.taper };
    const t = stack(base, createSlope({ length: 600, width: 600, pitch: 0, shapes: [shelf] }));
    let ok = true;
    for (const v of [vMin, (vMin + vMax) / 2, vMax]) {
      for (const pop of [0, (popMin + popMax) / 2]) {
        const lipZ = -edge + 0.02;
        const l = launch(t, 0, lipZ, 0, -1, v, pop);
        if (fly(t, params, 0, l.y, lipZ, l.vx, l.vy, l.vz, 6, false).grade !== 'clean') ok = false;
      }
    }
    if (!ok) continue;
    if (rideKicker(t, params, 0, edge, 0, (vMin + vMax) / 2, false).landing !== 'clean') continue;
    return [{ kind: 'shape', cfg: { ...shelf, ...place }, meta: { type: 'drop', speed: [vMin, vMax], lip: edge } }];
  }
  return [];
}

/**
 * Corner: a kicker whose takeoff faces across the slope; the landing lines up with the flight
 * and the ground turns the rider back down the hill after it. Built level across (`tilt`),
 * solved over the real ground.
 */
export function designCorner(place: Place, size: Size, ground: Terrain, cfg: GenConfig, params: Params): FeatureSpec[] {
  const base = groundFrame(ground, place);
  const c = createContact();
  // The ground's fall across the axis and along it, a little way down the landing.
  const n = base.sample(0, -15, c).normal;
  const tilt = dm.atan(n.x / n.y);
  const h0 = base.sample(0, -8, c).height;
  const along = dm.atan(Math.max(0, (h0 - base.sample(0, -26, c).height) / 18));
  const f = designKicker(place, size, along, cfg, params, ground, tilt);
  f.meta = { ...(f.meta ?? { type: 'corner' }), type: 'corner' };
  return [f];
}

// Build step 4: new shapes.

function wedgeShape(place: Place, faces: 2 | 4, top: number, d: Draw, cfg: GenConfig): WedgeConfig {
  const W = cfg.wedge;
  return { kind: 'wedge', ...place, faces, height: pick(d, 'height', W.height), faceAngle: pick(d, 'faceAngle', W.faceAngle) * RAD, baseRadius: W.baseRadius, top, width: pick(d, 'width', W.width), taper: W.taper };
}

/** Wedge / pyramid: 4 faces with a deck, or 2 with a crest — a kicker, a hip or a spine by approach. */
export function designWedge(place: Place, d: Draw, cfg: GenConfig): FeatureSpec[] {
  const W = cfg.wedge;
  const four = chance(d, 'four', W.four) === 1;
  const shape = wedgeShape(place, four ? 4 : 2, pick(d, 'top', four ? W.top4 : W.top2), d, cfg);
  return [{ kind: 'shape', cfg: shape, meta: { type: four ? 'pyramid' : 'wedge', lip: shapeLip(shape) } }];
}

/** Fun box: a pyramid with a box along its deck and a rail down its downhill face. */
export function designFunBox(place: Place, d: Draw, cfg: GenConfig): FeatureSpec[] {
  const F = cfg.funBox;
  const shape = wedgeShape(place, 4, pick(d, 'top', F.top), d, cfg);
  const lip = shapeLip(shape); // the uphill face's top edge: the deck starts here
  const deckEnd = lip + shape.top;
  const base = deckEnd + lip; // the downhill face's foot
  const ax = dm.sin(place.yaw);
  const az = -dm.cos(place.yaw);
  const at = (along: number, h: number): [number, number, number] => [place.x + ax * along, h, place.z + az * along];
  return [
    { kind: 'shape', cfg: shape, meta: { type: 'funBox', lip } },
    { kind: 'rail', cfg: { points: [at(lip + F.box.inset, F.box.height), at(deckEnd - F.box.inset, F.box.height)], width: F.box.width }, meta: { type: 'box' } },
    { kind: 'rail', cfg: { points: [at(deckEnd + 0.3, F.rail), at(base - 0.5, F.rail)] }, meta: { type: 'rail' } },
  ];
}

/** Berm: a banked turn either way, starting at `place` along its axis. */
export function designBerm(place: Place, d: Draw, cfg: GenConfig): FeatureSpec[] {
  const B = cfg.berm;
  const side: 1 | -1 = chance(d, 'left', 0.5) ? -1 : 1;
  return [{ kind: 'shape', cfg: { kind: 'berm', ...place, radius: pick(d, 'radius', B.radius), sweep: pick(d, 'sweep', B.sweep) * RAD, side, bank: pick(d, 'bank', B.bank) * RAD, height: pick(d, 'height', B.height), taper: B.taper }, meta: { type: 'berm' } }];
}

/**
 * Wall ride: a steep wall beside the approach, turned with it, rising away from it on one side.
 * The wall turns about its own origin, so that goes at the turned offset from the approach.
 */
export function designWallRide(place: Place, d: Draw, cfg: GenConfig): FeatureSpec[] {
  const R = cfg.wallRide;
  const side: 1 | -1 = chance(d, 'left', 0.5) ? -1 : 1;
  const off = side * R.offset;
  const wall: WallConfig = {
    x: place.x + off * dm.cos(place.yaw),
    z: place.z + off * dm.sin(place.yaw),
    yaw: place.yaw,
    side,
    length: pick(d, 'length', R.length),
    height: pick(d, 'height', R.height),
    angle: pick(d, 'angle', R.angle) * RAD,
    radius: pick(d, 'radius', R.radius),
    top: R.top,
    taper: R.taper,
  };
  return [{ kind: 'wall', cfg: wall, meta: { type: 'wallRide' } }];
}

/** Step-down hip: a hip whose table and side landings sit below its lip. */
export function designStepDownHip(place: Place, size: Size, d: Draw, cfg: GenConfig, params: Params, pitch = 0, ground?: Terrain): FeatureSpec[] {
  const f = designHip(place, size, d, cfg, params, pitch, ground, pick(d, 'stepDown', cfg.stepDownHip.drop));
  f.meta = { ...(f.meta ?? { type: 'stepDownHip' }), type: `step-down ${f.meta?.type ?? 'hip'}` };
  return [f];
}
