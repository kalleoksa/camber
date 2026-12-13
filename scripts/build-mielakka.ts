/**
 * Mielakka: `node scripts/build-mielakka.ts` writes parks/mielakka.json (?park=mielakka), Kouvola's
 * ski hill on its real ground — parks/ground/mielakka.json, the National Land Survey of Finland's
 * 2 m lidar model (scripts/nls-tiles.py, then scripts/import-dem.ts mielakka). Where every number
 * is from: docs/mielakka-reference.md.
 *
 * One zone holds the whole hill (scripts/swisstopo.ts, MIELAKKA_FRAME): x is metres east of the
 * top, and z runs north — the car park at z 0, the front side climbing from z −60 to the top at
 * z −300, the north side falling from there to its foot at z −625, the rail yard beyond. Past the
 * zone's edges the rider rides on over parks/ground/mielakka-around.json. The three T-bars and the
 * children's carpet stand where OpenStreetMap draws them (parks/lifts/mielakka.json), solid.
 *
 * The ground is left as surveyed: nothing is graded or groomed. What is real and what is not:
 * - Real: the ground, the lifts' lines and pylons, and where each run goes (`runs`, OpenStreetMap's
 *   ways, ridden by the check bot with nothing on them).
 * - A guess: everything built. The north side has a Street line and a Snowpark; no photo or map
 *   of what stands on them was found, and the Street is rebuilt every winter anyway. Both are laid
 *   out here to rules (docs/park-flow-plan.md) on the ground's own shapes: a dead-level bench 25 m
 *   long across the whole north side at z −390 to −415 with a roll off its far edge, and a second
 *   roll at z −540 to −560.
 *
 * Every number is in MIELAKKA below.
 */
import { writeFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { GEN } from '../src/gen/config.ts';
import type { Size } from '../src/gen/kit.ts';
import { group, redesign } from '../src/gen/lines.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { checkLines, failed } from '../src/park/check.ts';
import { toSlopeConfig, type FeatureSpec, type Layout, type LineSpec, type Start } from '../src/park/layout.ts';
import { buildField, roundPath, type FieldConfig } from '../src/sim/heightfield.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope, type Terrain } from '../src/sim/terrain.ts';
import { loadGround } from './load-ground.ts';

const RAD = Math.PI / 180;

/** A feature on a line: between path points `at` and `at + 1`, `from` m past `at`, facing along that piece. */
type Spot = { at: number; from: number; size: Size; kind?: Parameters<typeof redesign>[0]['kind']; speed?: [number, number]; inputs?: Record<string, number>; tube?: boolean };
// `join`: after its own, the line rides on over another line's features, from that line's `from`th.
type LineDef = { name: string; cruise?: number; brake?: boolean; enter?: number; points: [number, number][]; spots: Spot[]; join?: { line: string; from: number } };
/**
 * A run as OpenStreetMap draws it: nothing built on it, ridden by the bot braked to `cruise`.
 * `enter`: m/s it starts with — the front side's runs begin on the level shelf the T-bars set a
 * rider down on, which is skated across, not slid.
 */
type RunDef = { name: string; way: number; cruise: number; enter?: number; points: [number, number][] };

// What a rail stands on, as at Laax (scripts/build-laax.ts): a snow shelf with a ramp up to it,
// the rail out past its face; or a small takeoff and a metre of gap.
const PLATFORM = { seat: 1, platform: 0.5, rise: 5, lead: 2, over: 2, seatWidth: 4, seatTaper: 1 };
const RAMP = { seat: 2, ramp: 0.8, rampAngle: 22, gap: 1, seatWidth: 3, seatTaper: 1 };

// The hill's rails, as filmed (docs/mielakka-reference.md §1): blood-orange steel with a black
// mesh skirt down to the snow, on orange posts. Most are a flat bar; the flat-down is a fat tube.
const STEEL = { size: 0.09, color: 0xe2471d, posts: 3, fence: true };
const TUBE = { ...STEEL, size: 0.17 };

const SKATE = 5; // m/s: a few pushes off the lift

const BIG: Spot = { at: 0, from: 78, size: 'L', kind: 'booter', inputs: { height: 3, angle: 30, width: 8, top: 20 } };

const MIELAKKA = {
  ground: { name: 'mielakka', checksum: '9823b937ece162ae' }, // parks/ground/mielakka.json; the import prints the checksum
  around: { name: 'mielakka-around', checksum: '2efe699ebe105555' }, // the woods, the streets and the rail yard round the hill, at 4 m
  lifts: { name: 'mielakka', checksum: 'c7d2cbdad7347dd5' }, // parks/lifts/mielakka.json, pylons and stations solid; scripts/import-osm-lifts.ts
  length: 700, // m, south to north: the car park, over the top, to the flat under the north side
  width: 600, // m, 300 either side of the top
  cell: 1, // m between heightfield nodes
  top: [0, -300] as [number, number], // OpenStreetMap's top; the highest ground is 30 m west of it
  northFoot: -625, // z where the north side's runs end
  // Where a run starts. North: on the top's north edge, 25 m clear of the front T-bars' top
  // stations (z −304 and −310), on the crest that runs north from the highest ground (x −10) —
  // the Street is down it to the right, the Snowpark to the left — where it already falls 9°:
  // set down on the top itself a rider doesn't move. Front: the runs' own tops are on a level
  // shelf 40 m across (51 m over the origin from x −50 to 0), so this is on its west edge, where
  // Kilparinne tips over at 15°, facing down it.
  starts: {
    north: { name: 'North side', at: [-8, -336] as [number, number], toward: [-8, -360] as [number, number] },
    jump: { name: 'Big jump', at: [-30, -313] as [number, number], toward: [-31, -350] as [number, number] },
    front: { name: 'Front side', at: [-58, -279] as [number, number], toward: [-75, -276] as [number, number] },
  },
  cruise: 14, // m/s the bot holds between features and down the plain runs (50 km/h)
  // The runs, from parks/reference/mielakka.json (scripts/import-osm.ts), to the nearest metre.
  runs: [
    { name: 'Pohjoisrinne', way: 343216647, cruise: 14, points: [[28, -296], [44, -309], [58, -331], [61, -357], [51, -378], [43, -397], [42, -419], [48, -432], [50, -470], [40, -490], [37, -529], [38, -593], [41, -614], [36, -627]] },
    { name: 'Turistirinne', enter: SKATE, way: 343216645, cruise: 14, points: [[1, -266], [21, -266], [44, -258], [53, -252], [62, -241], [59, -215], [43, -198], [24, -175], [8, -160], [-9, -157], [-44, -157], [-73, -157], [-90, -159], [-114, -154], [-128, -136], [-145, -124], [-161, -114], [-175, -112], [-195, -113]] },
    { name: 'Kilparinne', enter: SKATE, way: 343216644, cruise: 14, points: [[-45, -283], [-57, -282], [-75, -276], [-90, -261], [-97, -245], [-111, -240], [-133, -239], [-147, -232], [-158, -216], [-167, -195], [-184, -175], [-198, -160], [-204, -142], [-204, -131]] },
    { name: 'Vauhtirinne', enter: SKATE, way: 343216646, cruise: 14, points: [[-15, -260], [-13, -246], [-15, -227], [-21, -214], [-37, -203], [-60, -187], [-87, -170], [-114, -154]] },
  ] as RunDef[],
  // The big jump's in-run, groomed: from the highest ground straight down the top's north-west
  // shoulder to the bench. The shoulder falls away west at 20–25° as surveyed; the aerial shows a
  // built snow ramp down it. Level across, the lumps averaged out along it.
  inRun: { points: [[-30, -311], [-31, -350], [-32, -394]] as [number, number][], halfWidth: 6, skirt: 8, smooth: 12 },
  lines: [
    {
      // The rails, down the middle (x −10): where the two clips put the two rails they show.
      name: 'snowpark, rails',
      cruise: 12,
      brake: true,
      points: [
        [-8, -336],
        [-10, -352],
        [-10, -615],
      ],
      spots: [
        { at: 1, from: 18, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 16, height: 0.7, box: 0, flatDown: 0, shape: 8, kink: 0.3 } }, // the long down-flat-down: off the first pitch onto the bench
        { at: 1, from: 52, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 12, height: 0.5, box: 0, flatDown: 0, shape: 1, arch: 0.4 } }, // a rainbow over the bench's edge
        { at: 1, from: 148, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 10, height: 0.6, box: 0, flatDown: 0, shape: 5 }, tube: true }, // the tube
        { at: 1, from: 186, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 18, height: 0.6, box: 0, flatDown: 0, shape: 5 } }, // over the lower roll
        { at: 1, from: 236, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
      ],
    },
    {
      // The big jump, at the west edge.
      name: 'snowpark, big jump',
      cruise: 20,
      brake: false,
      points: [
        [-30, -313],
        [-33, -446],
        [-10, -486],
        [-10, -615],
      ],
      spots: [
        BIG,
      ],
      join: { line: 'snowpark, rails', from: 2 },
    },
    {
      // The Street, on the lift's side (x 14).
      name: 'street',
      cruise: 12,
      brake: true,
      points: [
        [-8, -336],
        [10, -350],
        [14, -364],
        [14, -402], // the S starts here and sets a rider down 1.7 m to its right
        [15.7, -418],
        [15.7, -558],
        [4, -582], // over to x 4 for the last one: under x 14 the T-bar track's bank tilts the snow 5–10° from here down
        [4, -615],
      ],
      spots: [
        { at: 2, from: 6, size: 'S', kind: 'rail', speed: [5, 11], inputs: { length: 10, height: 0.5, box: 0, flatDown: 0 } },
        { at: 3, from: 0, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 16, height: 0.6, box: 0, flatDown: 0, shape: 7, bend: 12 } }, // an S over the bench's edge
        { at: 4, from: 48, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 14, height: 0.6, box: 0, flatDown: 0, shape: 3, kink: 0.3 } }, // 48 m past the S: nearer, the bot was not back on its line (a bar catches 0.35 m either side)
        { at: 4, from: 88, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 12, height: 0.7, box: 0, flatDown: 0 } },
        { at: 6, from: 6, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
      ],
    },
  ] as LineDef[],
};

loadGround();
const contact = createContact();
const field: FieldConfig = {
  pitch: 0, // set below
  width: MIELAKKA.width,
  length: MIELAKKA.length,
  cell: MIELAKKA.cell,
  bankWidth: 1,
  bankHeight: 0,
  noise: { seed: 0, amp: 0, wavelength: 80, octaves: 1 },
  patches: [],
  trails: [MIELAKKA.inRun],
  dem: MIELAKKA.ground,
  around: MIELAKKA.around,
  lifts: MIELAKKA.lifts,
};
// The nominal grade, for anything that asks the ground for one: the north side's, top to foot.
// (Down the zone's middle from end to end, as the other parks take it, is the car park to the
// rail yard over the top: 14 m uphill.)
const plain = createSlope({ length: MIELAKKA.length, width: MIELAKKA.width, pitch: 0, field }, buildField(field));
const drop = plain.sample(...MIELAKKA.top, contact).height - plain.sample(MIELAKKA.top[0], MIELAKKA.northFoot, contact).height;
field.pitch = Math.atan(drop / (MIELAKKA.top[1] - MIELAKKA.northFoot));
const baked = buildField(field);

const ground = { length: MIELAKKA.length, width: MIELAKKA.width, pitch: field.pitch, field };
/** Heading (rad, π = nose toward −Z) from one point toward another. */
const facing = (from: [number, number], to: [number, number]): number => Math.PI - Math.atan2(to[0] - from[0], -(to[1] - from[1]));
const starts: Start[] = [MIELAKKA.starts.north, MIELAKKA.starts.jump, MIELAKKA.starts.front].map((s) => ({ name: s.name, spawn: { x: s.at[0], z: s.at[1], heading: facing(s.at, s.toward) } }));
const spawn = starts[0]?.spawn ?? { x: 0, z: 0, heading: Math.PI };
const layoutOf = (features: FeatureSpec[], lines: LineSpec[]): Layout => ({
  version: 1,
  name: 'mielakka',
  about: { title: 'Mielakka', line: "Kouvola's ski hill on its real ground: Street and Snowpark on the north side, the front runs, T-bars", group: 'park' },
  ground,
  spawn,
  starts,
  features,
  lines,
  links: [],
});
const terrainOf = (features: FeatureSpec[]): Terrain => createSlope(toSlopeConfig(layoutOf(features, [])), baked);
const bare = terrainOf([]);

const features: FeatureSpec[] = [];
const unbuilt: string[] = [];
function build(l: LineDef): number[] {
  const out: number[] = [];
  for (const s of l.spots) {
    const p = l.points[s.at] ?? [0, 0];
    const q = l.points[s.at + 1] ?? [0, 0];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ux = (q[0] - p[0]) / len;
    const uz = (q[1] - p[1]) / len;
    const place = { x: p[0] + ux * s.from, z: p[1] + uz * s.from, yaw: Math.atan2(ux, -uz) }; // yaw: off −Z toward +X
    const speed = s.speed ?? GEN.kicker.sizes[s.size].speed;
    const parts = redesign({ kind: s.kind ?? 'kicker', place, size: s.size, speed: [speed[0] ?? 0, speed[1] ?? 99], inputs: { ...(s.inputs ?? {}) } }, bare, GEN, params);
    if (parts.length === 0) {
      // Reported with the bot's verdicts below, and the park still written: what the ground
      // looks like there is the first thing to check.
      unbuilt.push(`${l.name}: the kit built nothing for a ${s.kind ?? 'kicker'} at ${place.x.toFixed(0)}, ${place.z.toFixed(0)}`);
      continue;
    }
    // A rail has no speeds of its own from the kit, nor a quarterpipe: the bot scrubs to these on the way in.
    const first = parts[0];
    if ((s.kind === 'rail' || s.kind === 'quarter') && s.speed && first) first.meta = { ...(first.meta ?? { type: s.kind }), speed: s.speed };
    // Park paint on every built takeoff's edges and lip: white on white, a kicker does not read.
    for (const part of parts) if (part.kind === 'shape' && part.cfg.kind === 'sideHit') part.cfg.paint = true;
    // The hill's own steel on every rail (a box stays a box).
    for (const part of parts) if (part.kind === 'rail' && part.cfg.width === undefined) part.cfg.look = s.tube ? TUBE : STEEL;
    // A takeoff the kit found a wide window for is held to the speeds asked.
    const found = first?.meta?.speed;
    if (s.kind === 'booter' && s.speed && first?.meta && found) first.meta.speed = [Math.max(found[0], s.speed[0]), Math.min(found[1], s.speed[1])];
    group(parts, features.length);
    out.push(features.length);
    features.push(...parts);
  }
  return out;
}
const path = (pts: [number, number][]): [number, number, number][] => pts.map(([x, z]) => [x, z, 0]);
// The built lines first, then the plain runs.
const lines: LineSpec[] = [...MIELAKKA.lines.map((l) => ({ name: l.name, features: build(l), speed: [] as number[], path: path(l.points) })), ...MIELAKKA.runs.map((r) => ({ name: r.name, features: [], speed: [], path: path(r.points) }))];
MIELAKKA.lines.forEach((l, li) => {
  const other = l.join ? lines[MIELAKKA.lines.findIndex((o) => o.name === l.join?.line)] : undefined;
  if (l.join && other) lines[li]?.features.push(...other.features.slice(l.join.from));
});

const layout = layoutOf(features, lines);
const built = terrainOf(features);

/**
 * Rides a plain run the way check.ts's `follow` does: from a standstill at its top, steering at a
 * point on the rounded path a little ahead, scrubbing to `cruise`. It passes when it reaches the
 * run's end without a crash (a pylon, a station) and without stopping on the way.
 */
function ride(r: RunDef): { ok: boolean; how: string; top: number; time: number; along: number; length: number } {
  const pts = roundPath(path(r.points));
  const s = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) s[i] = (s[i - 1] ?? 0) + Math.hypot((pts[i]?.[0] ?? 0) - (pts[i - 1]?.[0] ?? 0), (pts[i]?.[1] ?? 0) - (pts[i - 1]?.[1] ?? 0));
  const length = s[pts.length - 1] ?? 0;
  const [x0, z0] = pts[0] ?? [0, 0];
  const [x1, z1] = pts[4] ?? [0, -1];
  const rider = createRiderState({ position: { x: x0, y: built.sample(x0, z0, contact).height + 0.05, z: z0 }, heading: facing([x0, z0], [x1, z1]), speed: r.enter ?? 0 });
  let ri = 0;
  let top = 0;
  let stopped = 0;
  for (let i = 0; i < 120 * 300; i++) {
    let best = Infinity;
    for (let j = Math.max(0, ri - 5); j < Math.min(pts.length, ri + 40); j++) {
      const d = ((pts[j]?.[0] ?? 0) - rider.position.x) ** 2 + ((pts[j]?.[1] ?? 0) - rider.position.z) ** 2;
      if (d < best) {
        best = d;
        ri = j;
      }
    }
    const done = { top, time: i / 120, along: s[ri] ?? 0, length };
    if ((s[ri] ?? 0) > length - 3) return { ok: true, how: 'rode', ...done };
    if (best > 25 * 25) return { ok: false, how: 'LOST', ...done };
    const inp = neutralInput();
    const speed = Math.hypot(rider.velocity.x, rider.velocity.y, rider.velocity.z);
    top = Math.max(top, speed);
    if (rider.mode === 'grounded') {
      const want = (s[ri] ?? 0) + Math.max(8, Math.hypot(rider.velocity.x, rider.velocity.z) * 0.7);
      let j = ri;
      while (j + 1 < pts.length && (s[j] ?? 0) < want) j++;
      const vh = speed > 0.5 ? Math.atan2(rider.velocity.x, -rider.velocity.z) : Math.PI - rider.heading;
      const aim = Math.atan2((pts[j]?.[0] ?? 0) - rider.position.x, -((pts[j]?.[1] ?? 0) - rider.position.z));
      const err = Math.atan2(Math.sin(aim - vh), Math.cos(aim - vh));
      inp.lx = Math.max(-1, Math.min(1, err * 2.5));
      if (speed > r.cruise) {
        const scrub = Math.min(1, (speed - r.cruise) * 0.8);
        // Thrown side to side a few times a second: a skid held to one side turns the rider (ground.skidTurn).
        if (params.input.scheme > 0) inp.rx = ((i >> 4) & 1) === 0 ? scrub : -scrub;
        else inp.lt = scrub;
      }
    }
    tick(rider, inp, params, built, TICK_DT);
    if (process.env.TRACE === r.name && i % 60 === 0) console.log(`  ${(i / 120).toFixed(1)} s ${rider.mode} ${rider.position.x.toFixed(0)}, ${rider.position.z.toFixed(0)} ${speed.toFixed(1)} m/s, path ${(s[ri] ?? 0).toFixed(0)} m, off ${Math.sqrt(best).toFixed(1)} m`);
    if (rider.mode === 'bailed') return { ok: false, how: `BAIL at ${rider.position.x.toFixed(0)}, ${rider.position.z.toFixed(0)}`, ...done };
    stopped = speed < 0.3 ? stopped + 1 : 0;
    if (stopped > 360) return { ok: false, how: `STOPPED at ${rider.position.x.toFixed(0)}, ${rider.position.z.toFixed(0)}`, ...done };
  }
  return { ok: false, how: 'TIMEOUT', top, time: 300, along: s[ri] ?? 0, length };
}

// `ONLY='street;Kilparinne' npm run mielakka`: ride those alone and write nothing — for working on one.
const only = process.env.ONLY?.split(';');
let failures = unbuilt.length;
for (const u of unbuilt) console.log(u);
MIELAKKA.lines.forEach((def, li) => {
  const line = lines[li];
  if (!line || (only && !only.includes(line.name))) return;
  // One line at a time: each holds its own speed between features (`cruise`).
  const got = checkLines(layoutOf(features, [line]), built, params, { follow: true, brake: def.brake ?? true, cruise: def.cruise ?? MIELAKKA.cruise, enter: def.enter, drop: 0.05 })[0];
  console.log(line.name);
  if (!got) return;
  got.features.forEach((c, i) => {
    line.speed[i] = Math.round(c.at * 100) / 100;
    if (failed(c)) failures++;
    console.log(`  ${c.type} ${features[c.feature]?.meta?.size ?? ''} at z ${c.z.toFixed(0)}: ${c.at.toFixed(1)} m/s (${(c.at * 3.6).toFixed(0)} km/h, design ${c.design.join('–')}) ${c.ok ? 'ok' : 'OUT'}, ${c.how}`);
  });
  if (got.features.length < line.features.length) {
    failures++;
    console.log(`  stopped after ${got.features.length} of ${line.features.length}`);
  }
});
for (const r of MIELAKKA.runs) {
  if (only && !only.includes(r.name)) continue;
  const got = ride(r);
  if (!got.ok) failures++;
  const [ax, az] = r.points[0] ?? [0, 0];
  const [bx, bz] = r.points[r.points.length - 1] ?? [0, 0];
  const fall = built.sample(ax, az, contact).height - built.sample(bx, bz, contact).height;
  console.log(`${r.name}: ${got.how} ${got.along.toFixed(0)} of ${got.length.toFixed(0)} m in ${got.time.toFixed(0)} s, ${fall.toFixed(0)} m down, top ${got.top.toFixed(1)} m/s (${(got.top * 3.6).toFixed(0)} km/h), cruise ${r.cruise}`);
}
console.log(`north side ${(field.pitch / RAD).toFixed(1)}° mean, ${drop.toFixed(0)} m from the top to its foot · ${features.length} parts`);
console.log(failures ? `${failures} failed` : 'all passed');
if (failures) process.exitCode = 1;

if (only) console.log('ONLY: the park is not written');
else writeFileSync(new URL('../parks/mielakka.json', import.meta.url), JSON.stringify(layout, null, 1) + '\n');
