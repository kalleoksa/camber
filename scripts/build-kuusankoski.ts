/**
 * Kuusankoski's sports park as a street spot: `node scripts/build-kuusankoski.ts` writes
 * parks/kuusankoski.json (?park=kuusankoski) on its real ground — parks/ground/kuusankoski.json,
 * the National Land Survey of Finland's 2 m lidar model (scripts/nls-tiles.py, then
 * scripts/import-dem.ts kuusankoski). Where every number is from:
 * docs/street-spots-reference.md, "Kuusankoski — urheilukenttä".
 *
 * Frame (scripts/swisstopo.ts, KUUSANKOSKI_FRAME): x is metres east of E 478760, −z metres north
 * of N 6753200. The athletics track is at z −54…−189, the bank between the fields north of it,
 * the pesäpallo field past that, and the swimming hall, the urheilutalo and their car park at
 * z −400…−480.
 *
 * Three stair rails, each a start of its own on a winch (the user's account, the city's aerial,
 * the survey):
 * - the kinky rail, down the stairs from the car park into the lane between the swimming hall
 *   and the urheilutalo;
 * - the two white rails, "about 1 m flat and then down", one down each flight of steps from the
 *   bank to the pesäpallo field.
 * What is real and what is not:
 * - Real: the ground, where each flight is and how long, which side its rail is on, each
 *   bank's height, the buildings' outlines.
 * - Guesses, marked where they are set: every rail's height over its steps and its section,
 *   how the kinky rail's 12.1 m divide into flights and landing, step counts, the buildings'
 *   heights and colours, the snow kickers (a crew shovels one; none is in any picture).
 * - From OpenStreetMap (parks/reference/kuusankoski.json, scripts/import-osm.ts): the woods'
 *   and the scrub's edges, planted (scripts/osm-trees.ts), and every tree the map marks by
 *   itself, where it stands. Heights are guesses, and all are drawn as the game's one conifer —
 *   most of the single ones are broadleaved on the map.
 * - From the pictures: the shrubs along the car park's kerb and beside the kinky stairs, and
 *   by the kinky stairs a bench, a grit bin and three lamp posts, each where the city's aerial
 *   has it, and the stairs up to the door on the urheilutalo's end wall.
 * - Also the map's: the fences (a top rail over solid mesh, open at the gates it marks), the
 *   floodlight masts and the flagpoles (parks/lifts/kuusankoski.json, each a pole on its own), and the stands' outlines — bench rows
 *   on the bank between the fields and under the grandstand's roof, stepped rows for the two
 *   bleachers by the pesäpallo field. Every height and row count among them is a guess.
 * - Left out: the kiosk that stands 3.5 m from the south flight's head today, square in the
 *   rail's line (a run-in cannot pass it: whether it was there is a question for the user); the
 *   bench stand along the track, and the rails "between the fields" the user has not yet placed.
 *
 * Every number is in SPOT below.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { toSlopeConfig, type FeatureSpec, type Layout, type Start } from '../src/park/layout.ts';
import { demField } from '../src/sim/dem.ts';
import { buildField, sampleField, type FieldConfig, type FieldSample } from '../src/sim/heightfield.ts';
import { params } from '../src/sim/params.ts';
import type { RailConfig } from '../src/sim/rails.ts';
import { tick } from '../src/sim/rider.ts';
import { createRng, next, nextSigned } from '../src/sim/rng.ts';
import { createRiderState } from '../src/sim/state.ts';
import { addTrees } from '../src/sim/trees.ts';
import { createContact, createSlope, type Terrain } from '../src/sim/terrain.ts';
import { loadGround } from './load-ground.ts';
import { singleTrees, standTrees, treeFile, writeTrees, type Tree } from './osm-trees.ts';

const RAD = Math.PI / 180;
/** ETRS-TM35FIN to the game's frame. */
const g = (e: number, n: number): [number, number] => [e - 478760, -(n - 6753200)];

/**
 * A flight of stairs with handrails. `head`: the middle of the stairs where its first part
 * starts; `foot`: a point down its line (only the direction is taken). `parts`: going down, each
 * `run` m in plan taking `fall` of the bank's height (shares, summing to 1; 0 is level: a landing)
 * in `steps` steps. `rails`: m right of the stairs' middle, looking down, each one stands;
 * `ride`: which of them the start, the kicker and the check line up with.
 */
type Flight = {
  name: string;
  head: [number, number];
  foot: [number, number];
  width: number;
  parts: { run: number; fall: number; steps: number }[];
  rails: number[];
  ride: number;
  height: number; // m the rail stands over the steps
  wide?: number; // m across the rails' tops, when they are flat bars and not tubes
  weeds?: boolean; // dry weeds stand in the snow either side of it (SPOT.trees.weeds)
  look: NonNullable<RailConfig['look']>;
  // The run: `back` m before the rail's head the tow starts, the winch `past` m beyond its foot,
  // pulling to `speed` m/s. `ridden`: m of the rail the check's rider must slide.
  tow: { back: number; past: number; speed: number; ridden: number };
  // Snow banked up to the head: `by` m over the surveyed ground there, the run-in rising to it
  // over `over` m. Past the survey on purpose — it makes the flights steeper than the ground has them.
  raise?: { by: number; over: number };
};

// The white rails, by the user's account about a metre level and then down, and from the user's
// own three pictures of them being ridden (18 Dec 2026; looked at, not kept): white square tube
// about as wide as a glove (WHITE_WIDE, read off the pictures against a board and a glove — not
// measured), a second, thinner bar a foot under it, square posts at the head, at the kink, about
// half-way down and at the foot. First a 5 cm tube; the user: "White rails in kuusankoski should
// be wider". Height is a guess, a handrail's 0.9 m: the pictures have it knee- to hip-high over
// a winter's snow. No `posts`: a post at each of the rail's points, so the flight down is two parts.
const WHITE_WIDE = 0.1;
const WHITE = { size: WHITE_WIDE, color: 0xf1f1ec, mid: 0.32 };
// The kinky rail's, from the street-level picture: dark steel tube on thin posts, waist-high.
const DARK = { size: 0.045, color: 0x34383d, posts: 1.6 };

const SPOT = {
  ground: { name: 'kuusankoski', checksum: '606e8a3bfd88b906' }, // parks/ground/kuusankoski.json; the import prints the checksum
  around: { name: 'kuusankoski-around', checksum: 'fde00d4f11db2870' },
  // parks/lifts/kuusankoski.json: no lifts — the floodlight masts and flagpoles the map marks, each
  // a pole on its own, solid (scripts/import-osm-lifts.ts kuusankoski prints the checksum).
  poles: { name: 'kuusankoski', checksum: '158b5d401f4374ff' },
  length: 560, // m, south to north: the track's south end to the car park behind the halls
  width: 280,
  cell: 0.5, // m between heightfield nodes: a landing is 2.5 m
  // The ground under a flight is shaped to it (as kodan hänkkä's is, scripts/build-mielakka.ts):
  // level for `level` m before its head and past its foot, each part one grade between, level
  // across. `beside`: m either side of the stairs shaped with them; `ease`: m the shaping fades
  // over; `piece`: m each piece of the profile is.
  shape: { level: 2, beside: 0.8, ease: 2, piece: 0.5 },
  // A snow kicker before the ridden rail's head, as a crew shovels one: low, the pop does the
  // rest. It ends `short` m before the rail.
  kicker: { height: 0.35, length: 3, width: 2.2, taper: 0.8, short: 0.3 },
  flights: [
    {
      // From the car park's kerb down into the lane: 12.1 m in plan and 1.65 m wide on the
      // aerial, 3.3 m of drop on the survey (the car park level at 74.1–74.2 m right up to the
      // kerb, the lane 70.9 m). Two handrails, one on each edge of the stairs (the user's
      // street-level pictures from the foot and from the head; "There is 2 rails").
      // The aerial at full zoom, counting its treads (0.40 m each): a level slab of 1 m at the
      // kerb, then 13 treads, a landing of 2.4 m, 9 treads. The rails start where the steps do,
      // so `head` is 1 m down the line from the kerb (E 478706.5, N 6753652.5). The drop is
      // shared by the treads: risers of 13–14 cm, the flights at 21°. (First built as two equal
      // flights of 4.8 m from the kerb, at 19°; the user: "kinky rail seems a bit too shallow".)
      name: 'Kinky rail',
      head: g(478706.0, 6753651.635),
      foot: g(478700.4, 6753642.0),
      width: 1.65,
      parts: [
        { run: 5.2, fall: 0.6, steps: 13 },
        { run: 2.4, fall: 0, steps: 0 },
        { run: 3.5, fall: 0.4, steps: 9 },
      ],
      rails: [0.78, -0.78],
      ride: 0,
      height: 0.9,
      look: DARK,
      tow: { back: 26, past: 22, speed: 6.5, ridden: 6 },
      // The user, told the survey gives 21°: "Yes, steeper". The head stands on half a metre of
      // banked snow, the car park's last 16 m rising to it: 3.8 m of drop, the flights at 24°.
      // Not the survey's: it has the car park level at 74.2 m to the kerb.
      raise: { by: 0.5, over: 16 },
    },
    {
      // The south flight, going down north: 7.1 m of treads 1.7 m wide under a concrete landing
      // (aerial), the white rail down its east side 8.1 m long — the landing's metre level, then
      // the flight. 18 steps counted from above.
      name: 'White rail, south stairs',
      head: g(478798.05, 6753396.5),
      foot: g(478797.6, 6753404.6),
      width: 1.7,
      parts: [
        { run: 1, fall: 0, steps: 0 },
        { run: 3.55, fall: 0.5, steps: 9 },
        { run: 3.55, fall: 0.5, steps: 9 },
      ],
      weeds: true,
      rails: [0.85],
      ride: 0,
      height: 0.9,
      wide: WHITE_WIDE,
      look: WHITE,
      tow: { back: 16, past: 22, speed: 5.5, ridden: 5 }, // 16 m: the row of flagpoles stands 20 m back
    },
    {
      // The east flight, going down west-south-west: the white rail down its north side 8.3 m
      // long, the stairs about 2 m wide beside it. Step count a guess at the same riser.
      name: 'White rail, east stairs',
      head: g(478837.2, 6753463.9),
      foot: g(478829.6, 6753460.5),
      width: 1.9,
      parts: [
        { run: 1, fall: 0, steps: 0 },
        { run: (7.3 * 10) / 19, fall: 10 / 19, steps: 10 },
        { run: (7.3 * 9) / 19, fall: 9 / 19, steps: 9 },
      ],
      weeds: true,
      rails: [0.95],
      ride: 0,
      height: 0.9,
      wide: WHITE_WIDE,
      look: WHITE,
      tow: { back: 18, past: 22, speed: 5.5, ridden: 5 },
    },
  ] as Flight[],
  // The buildings, each a plain box on the smallest rectangle round OpenStreetMap's outline.
  // Heights: OpenStreetMap's for the grandstand's roof; the rest guesses for two storeys and a
  // hall. Colours by eye from the aerial and the street-level pictures. `yaw` in °.
  buildings: [
    { name: 'swimming hall', way: 162559219, x: -84.0, z: -441.8, yaw: 30, length: 35.3, width: 36.8, height: 8, color: 0x9a4b3b }, // red brick
    { name: 'urheilutalo', way: 162559162, x: -38.9, z: -415.7, yaw: 30, length: 34.6, width: 44.9, height: 8, color: 0x8f4636 }, // red brick under a grey band (the user's street-level pictures)
    { name: 'ice hall', way: 162559228, x: 8.7, z: -354.8, yaw: 30, length: 37.3, width: 71.9, height: 10, color: 0xb7b5ae },
    { name: 'tennis hall', way: 162559371, x: -114.2, z: -226.4, yaw: 29, length: 37.7, width: 42.4, height: 9, color: 0xd6d8da },
    { name: 'store', way: 162559210, x: -43.3, z: -380.1, yaw: 121, length: 15.5, width: 7.6, height: 3.5, color: 0x8a8c8e },
    { name: 'pesäpallo stand', way: 162559381, x: -20.4, z: -216.9, yaw: 119.5, length: 46.2, width: 9.2, height: 4, color: 0x4a4d52 },
  ],
  roof: 0xf1f4f8, // snow on every roof
  // The covered grandstand along the track's south-west straight, on the rectangle round its
  // roof's outline (way 162559363, tagged 8 m): a back wall, a roof over it (drawn, not solid),
  // and bench rows on the surveyed slope under it, which climbs 4.8 m from the track. No end
  // walls: a wall down a slope stands skewed. Wall height, the roof's pitch and the rows are guesses.
  grandstand: { x: -8.1, z: -75.8, yaw: 120, length: 93.1, width: 15.7, wall: 5.5, thick: 0.5, color: 0x8e9094, roof: { base: 7.4, rise: 1.2, overhang: 0.6 }, rows: 9, first: 1.2, between: 1.5 },
  // A bench: a plank a row, a box rail `width` across, `height` m over the ground under it,
  // a vertex every `span` m so it follows the bank.
  bench: { height: 0.45, width: 0.3, span: 8, color: 0x8f6a45 },
  // The stand between the fields (way 784811515): its front edge from `west` to `east`, 84 m
  // along the bank's track side; `parts` of it, m along the front, each `rows` deep at
  // `between` m a row from `first` m behind the front (the outline is 2.5 m deep west of the
  // aisle and 5.3 m east of it). `railing`: the post-and-rail line the aerial shows along its
  // front, `ahead` m before it: `height` a guess.
  stand: {
    west: [-9.4, -197.5] as [number, number],
    east: [63.2, -156] as [number, number],
    first: 0.5,
    between: 1.3,
    parts: [
      { from: 0, to: 28.5, rows: 2 },
      { from: 32, to: 83.8, rows: 4 },
    ],
    railing: { ahead: 0.8, height: 1, look: { size: 0.05, color: 0x8f9499, posts: 2 } },
  },
  // Free-standing bleachers on the pesäpallo field's apron (ways 784811517 and 784811518), each
  // on its outline's rectangle: `front` the middle of the long side toward the field, `back` the
  // middle of the other. Stepped rows, a bench on each. Tread and riser are guesses.
  bleachers: {
    tread: 0.85,
    riser: 0.35,
    color: 0xa8a59d,
    at: [
      { front: [30.4, -229.5], back: [33, -225.1], long: 12.3 },
      { front: [40.5, -246.7], back: [47.05, -246.55], long: 11.9 },
    ] as { front: [number, number]; back: [number, number]; long: number }[],
  },
  // The fences the map draws: a top rail at `height` (a guess) with mesh under it, solid from
  // both sides (two hidden faces, `under` m short of the rail so a board on the rail is not in
  // the fence). Laid in pieces of `piece` m so it follows the ground. Open `gate` m either side
  // of a gate the map marks, within `clear` m of a flight's line, and inside a building.
  fence: { height: 1.5, under: 0.2, piece: 6, gate: 1.8, clear: 3, look: { size: 0.05, color: 0x8f9499, posts: 3, fence: true } },
  // Street furniture on the pavement west of the kinky stairs' head, each where the city's
  // aerial has it and as the user's 2019 street-level picture shows it, set along the kerb
  // (`yaw`, °): a slatted bench with a back, 1.9 m long on the aerial, its back to the shrubs,
  // and a green grit bin, about 1 m long. Everything but those two lengths is a guess. The lamp
  // posts beside them are in parks/lifts/kuusankoski.json. `clear`: m the shrubs keep off each.
  street: {
    yaw: 120,
    clear: 1.2,
    bench: { x: -63.2, z: -458.6, length: 1.9, seat: 0.45, depth: 0.45, back: 0.85, board: 0.3, color: 0x8f6a45 },
    bin: { x: -58.7, z: -454.9, length: 1, width: 0.7, height: 0.8, color: 0x3f6e52 },
    lamps: [[-58.9, -456.2], [-57.05, -441.5], [-42.05, -445]] as [number, number][], // as scripts/import-osm-lifts.ts places them
  },
  // The door stairs on the urheilutalo's end wall (the user: "there's a door on the wall and
  // stairs to that door"). In the wall's own frame: `from`..`to` m down the lane from the
  // building's car-park corner, `out` m from the wall — the outline the city's aerial draws,
  // 6.5 m long and 3 m out. From the user's picture down the kinky stairs: a double door with
  // its sill about 2 m over the lane (`rise`: read off the picture, good to a metre at best), a
  // landing at it, one flight going down along the wall away from the car park, and a handrail
  // with bars down the outer edge. The landing's length, the step count, the door's size, the
  // rail's height and the railing across the landing's end are guesses.
  doorStairs: {
    building: 'urheilutalo',
    from: 9,
    to: 15.5,
    out: 2.9,
    landing: 2,
    steps: 15,
    rise: 2,
    concrete: 0xb9b6ae,
    door: { width: 1.8, height: 2.1, thick: 0.08, color: 0x8d8f8c },
    rail: { height: 1, inset: 0.06, under: 0.2, look: { size: 0.045, color: 0x8f9499, posts: 1.5, fence: true, sheetDrop: 0.9 } },
  },
  // What grows there. The edges and the single trees' places are the map's; heights are by eye
  // from the street-level picture (tall pines behind the halls) and nothing else.
  trees: {
    x: [-200, 200] as [number, number], // the 2 m ground
    z: [60, -620] as [number, number],
    woods: { seed: 1921, spacing: 6, jitter: 2.4, height: [14, 24] as [number, number] },
    scrub: { seed: 1922, spacing: 3.2, jitter: 1.3, height: [1.5, 4.5] as [number, number] },
    single: { seed: 1923, height: [7, 13] as [number, number] },
    // Shrubs, from the aerial and the street-level picture: leafless bushes waist- to
    // chest-high along the kerb between the car park and the halls and down both sides of the
    // kinky stairs. Bands in the kinky stairs' own frame: m down its line from the head, m
    // right of its middle. Brush (sim/trees.ts): drawn as bare bushes and ridden through — they
    // were small spruces, and solid, until the user asked for bushes "which can be ride through".
    shrubs: {
      seed: 1924,
      spacing: 1.4,
      jitter: 0.5,
      height: [1, 1.5] as [number, number], // from 1 m brush is drawn as a bush (render/scenery.ts BRUSH)
      bands: [
        { t: [-0.6, 5], side: [-26, -2.4] }, // the kerb, in front of the urheilutalo
        { t: [-0.6, 5], side: [2.4, 13] }, // and of the swimming hall
        { t: [5, 10.5], side: [-7, -2.4] }, // down the stairs' east side
      ] as { t: [number, number]; side: [number, number] }[],
    },
    // Weeds, from the user's pictures of the white rails: last summer's stalks standing knee-
    // to waist-high out of the snow on the banks either side, right up to the rail. Brush too,
    // the lower ones drawn as dry grass. Either side of a flight with `weeds`, from `beside[0]`
    // to `beside[1]` m outside its stairs and rails, `along` m before its head to as far past
    // its foot; `share` of the grid's places have one. Where each stands is not the pictures'.
    // And on across the banks (the user: "We should have more bushes across the field. At least
    // close to white rails same bushes continue across the bank"): within `reach` m of such a
    // flight's middle, wherever the surveyed ground is steeper than `bank` (rise over run) — the
    // banks round the fields, which nobody mows — in patches `patch` m across, each with from
    // none to twice the usual share. That weeds grow on all of those banks is a guess.
    weeds: { seed: 1925, spacing: 1.1, jitter: 0.5, height: [0.3, 0.87] as [number, number], beside: [0.45, 3.6] as [number, number], along: 1.5, share: 0.42, reach: 110, bank: 0.2, patch: 6 },
    // m everything is kept off a fence the map draws, a flight's line from its start to its
    // winch, and a building's walls.
    clear: { fence: 2, line: 6, building: 3 },
  },
};

/** Heading (rad, π = nose toward −Z) from one point toward another. */
const facing = (from: [number, number], to: [number, number]): number => Math.PI - Math.atan2(to[0] - from[0], -(to[1] - from[1]));

/** A flight's own frame: `t` m down its line from the head, `side` m to the right looking down. */
function frameOf(f: Flight): { at: (t: number, side: number) => [number, number]; yaw: number; length: number; d: [number, number] } {
  const len = Math.hypot(f.foot[0] - f.head[0], f.foot[1] - f.head[1]);
  const d: [number, number] = [(f.foot[0] - f.head[0]) / len, (f.foot[1] - f.head[1]) / len];
  const n: [number, number] = [-d[1], d[0]]; // right of the way down
  return {
    at: (t, side) => [f.head[0] + d[0] * t + n[0] * side, f.head[1] + d[1] * t + n[1] * side],
    yaw: Math.atan2(d[0], -d[1]), // off −Z toward +X
    length: f.parts.reduce((s, p) => s + p.run, 0),
    d,
  };
}

// What grows there, off everything ridden or standing. Kept in hand, and written with the park.
const T = SPOT.trees;
const keepOff: { points: [number, number][]; by: number }[] = [
  ...SPOT.flights.map((f) => {
    const F = frameOf(f);
    const side = f.rails[f.ride] ?? 0;
    return { points: [F.at(-f.tow.back - 4, side), F.at(F.length + f.tow.past + 4, side)], by: T.clear.line };
  }),
  // A building as the line down its long middle, kept off by half its short side: its rectangle, near enough.
  ...SPOT.buildings.map((b) => {
    const long = Math.max(b.length, b.width);
    const short = Math.min(b.length, b.width);
    const yaw = b.yaw * RAD + (b.width > b.length ? Math.PI / 2 : 0);
    const h = (long - short) / 2;
    return { points: [[b.x - Math.sin(yaw) * h, b.z + Math.cos(yaw) * h], [b.x + Math.sin(yaw) * h, b.z - Math.cos(yaw) * h]] as [number, number][], by: short / 2 + T.clear.building };
  }),
];
const planting = { x: T.x, z: T.z, clear: { run: T.clear.fence, lift: 0 }, keepOff };
/** Inside a building, or within `margin` m of its walls. */
const inBuilding = (x: number, z: number, margin: number): boolean =>
  SPOT.buildings.some((b) => {
    const [bx, bz] = [x - b.x, z - b.z];
    const yaw = b.yaw * RAD;
    return Math.abs(bx * Math.sin(yaw) - bz * Math.cos(yaw)) < b.length / 2 + margin && Math.abs(bx * Math.cos(yaw) + bz * Math.sin(yaw)) < b.width / 2 + margin;
  });
const shrubs: Tree[] = [];
{
  const kinky = SPOT.flights[0];
  if (kinky) {
    const F = frameOf(kinky);
    const S = T.shrubs;
    const rng = createRng(S.seed);
    for (const band of S.bands) {
      for (let t = band.t[0] + S.spacing / 2; t < band.t[1]; t += S.spacing) {
        for (let side = band.side[0] + S.spacing / 2; side < band.side[1]; side += S.spacing) {
          const [x, z] = F.at(t + nextSigned(rng) * S.jitter, side + nextSigned(rng) * S.jitter);
          const h = S.height[0] + next(rng) * (S.height[1] - S.height[0]);
          // Off the buildings and the street furniture: the bands are already clear of the stairs and the run-in.
          const walled = inBuilding(x, z, 0.6);
          const U = SPOT.street;
          const stood = [[U.bench.x, U.bench.z], [U.bin.x, U.bin.z], ...U.lamps].some(([fx = 0, fz = 0]) => Math.hypot(x - fx, z - fz) < U.clear);
          if (!walled && !stood) shrubs.push([x, z, h]);
        }
      }
    }
  }
}
const weeds: Tree[] = [];
loadGround();
{
  const W = T.weeds;
  const rng = createRng(W.seed);
  const survey = demField(SPOT.ground);
  const fs: FieldSample = { h: 0, dx: 0, dz: 0 };
  const by = SPOT.flights.filter((f) => f.weeds).map((f) => {
    const F = frameOf(f);
    return { f, F, edge: Math.max(f.width / 2, ...f.rails.map((r) => Math.abs(r))), mid: F.at(F.length / 2, 0) };
  });
  const xs = by.map((b) => b.mid[0]);
  const zs = by.map((b) => b.mid[1]);
  for (let gx = Math.min(...xs) - W.reach; by.length > 0 && gx < Math.max(...xs) + W.reach; gx += W.spacing) {
    for (let gz = Math.min(...zs) - W.reach; gz < Math.max(...zs) + W.reach; gz += W.spacing) {
      // Every place draws the same numbers whether or not it is kept, so a change of rule moves nothing else.
      const x = gx + nextSigned(rng) * W.jitter;
      const z = gz + nextSigned(rng) * W.jitter;
      const h = W.height[0] + next(rng) * (W.height[1] - W.height[0]);
      const roll = next(rng);
      let stairs = false;
      let beside = false;
      let near = false;
      for (const b of by) {
        const [dx, dz] = [x - b.f.head[0], z - b.f.head[1]];
        const t = dx * b.F.d[0] + dz * b.F.d[1];
        const side = Math.abs(-dx * b.F.d[1] + dz * b.F.d[0]);
        const along = t > -W.along && t < b.F.length + W.along;
        if (along && side < b.edge + W.beside[0]) stairs = true;
        else if (along && side < b.edge + W.beside[1]) beside = true;
        if (Math.hypot(x - b.mid[0], z - b.mid[1]) < W.reach) near = true;
      }
      if (stairs || !near) continue;
      sampleField(survey, x, z, fs);
      // A patch's own share: from none to twice the usual, the same for everything in it.
      const u = Math.sin(Math.floor(x / W.patch) * 127.1 + Math.floor(z / W.patch) * 311.7) * 43758.5453;
      const share = beside ? W.share : Math.hypot(fs.dx, fs.dz) >= W.bank ? W.share * 2 * (u - Math.floor(u)) : 0;
      if (roll < share && !inBuilding(x, z, 0.6)) weeds.push([x, z, h]);
    }
  }
}
const grown = {
  woods: standTrees('kuusankoski', { ...planting, ...T.woods }),
  scrub: standTrees('kuusankoski', { ...planting, ...T.scrub, area: 'scrub' }),
  single: singleTrees('kuusankoski', { ...planting, ...T.single }),
  shrubs,
  weeds,
};
const treesFile = treeFile(
  'kuusankoski',
  [...grown.woods, ...grown.scrub, ...grown.single, ...grown.shrubs, ...grown.weeds],
  `wood and scrub outlines planted by scripts/osm-trees.ts (${grown.woods.length} and ${grown.scrub.length} trees: the edges are the map's, the trees are not real ones), ${grown.single.length} trees the map marks one by one, where it marks them, and ${grown.shrubs.length} bushes and ${grown.weeds.length} weeds set by scripts/build-kuusankoski.ts from pictures, ridden through; heights are guesses`,
  grown.shrubs.length + grown.weeds.length,
);
console.log(`trees: ${grown.woods.length} in the woods, ${grown.scrub.length} in the scrub, ${grown.single.length} the map marks singly, ${grown.shrubs.length} shrubs, ${grown.weeds.length} weeds`);

addTrees(treesFile);
const contact = createContact();
const field: FieldConfig = {
  pitch: 0, // a street spot: nothing here has a fall line
  width: SPOT.width,
  length: SPOT.length,
  cell: SPOT.cell,
  bankWidth: 1,
  bankHeight: 0,
  noise: { seed: 0, amp: 0, wavelength: 80, octaves: 1 },
  patches: [],
  trails: [],
  dem: SPOT.ground,
  around: SPOT.around,
  trees: { name: treesFile.name, checksum: treesFile.checksum },
  lifts: SPOT.poles,
};
const plain = createSlope({ length: SPOT.length, width: SPOT.width, pitch: 0, field }, buildField(field));

// Each flight's incline. A patch adds (the nominal grade − its own) along its axis to whatever
// ground is there; so each piece's own is the wanted grade there less what the ground has.
for (const f of SPOT.flights) {
  const F = frameOf(f);
  const S = SPOT.shape;
  const y = (t: number): number => plain.sample(...F.at(t, 0), contact).height;
  const lift = f.raise?.by ?? 0;
  const rise = f.raise?.over ?? 0;
  const drop = y(-S.level) - y(F.length + S.level) + lift;
  /** The wanted fall per metre at `t`: up the run-in to a raised head, level at it, then each part's. */
  const want = (t: number): number => {
    if (t < -S.level) return (y(-S.level - rise) - y(-S.level) - lift) / rise;
    let from = 0;
    for (const p of f.parts) {
      if (t >= from && t < from + p.run) return (p.fall * drop) / p.run;
      from += p.run;
    }
    return 0;
  };
  const segs: [number, number][] = [];
  for (let t = -S.level - rise; t < F.length + S.level - 1e-6; t += S.piece) segs.push([S.piece, Math.atan(want(t + S.piece / 2) - (y(t) - y(t + S.piece)) / S.piece)]);
  const [px, pz] = F.at(-S.level - rise, 0);
  const half = Math.max(f.width / 2, ...f.rails.map((r) => Math.abs(r))) + S.beside;
  field.patches.push({ x: px, z: pz, yaw: F.yaw, halfWidth: half, edge: S.ease, blend: 1, segs });
  field.trails?.push({ points: [F.at(-S.level, 0), F.at(F.length / 2, 0), F.at(F.length + S.level, 0)], halfWidth: half, skirt: S.ease, smooth: 0.5 });
  const steep = Math.max(...f.parts.map((p) => (p.fall * drop) / p.run));
  console.log(`${f.name}: ${drop.toFixed(2)} m of drop over ${F.length.toFixed(1)} m (survey: ${y(-S.level).toFixed(1)} to ${y(F.length + S.level).toFixed(1)} m${lift ? `, the head raised ${lift} m over it` : ''}), its flights at ${(Math.atan(steep) / RAD).toFixed(0)}°`);
  if (process.env.PROFILE) console.log(`  the ground down its line, every metre from 6 m before: ${Array.from({ length: Math.round(F.length) + 13 }, (_, i) => y(i - 6).toFixed(1)).join(' ')}`);
}
const baked = buildField(field);

const ground = { length: SPOT.length, width: SPOT.width, pitch: 0, field };
const features: FeatureSpec[] = [];
const starts: Start[] = [];
/** What the check needs of a flight's ridden rail: its points along the line, and its run. */
type Ridden = { f: Flight; at: (t: number) => [number, number]; length: number; start: Start };
const ridden: Ridden[] = [];

SPOT.flights.forEach((f, fi) => {
  const F = frameOf(f);
  const group = fi + 1;
  // The rails: a vertex at every change of grade, each `height` over the shaped ground there
  // (`ground`: whatever snow is piled at the head), so parallel to the steps all the way.
  for (const side of f.rails) {
    const points: [number, number, number][] = [];
    let t = 0;
    for (const p of [{ run: 0 }, ...f.parts]) {
      t += p.run;
      const [x, z] = F.at(t, side);
      points.push([x, f.height, z]);
    }
    features.push({ kind: 'rail', cfg: { points, ground: true, look: f.look, ...(f.wide ? { width: f.wide } : {}) }, meta: { type: 'handrail', group } });
  }
  // The steps under the snow: one prop a flight.
  let t = 0;
  for (const p of f.parts) {
    const [x, z] = F.at(t, 0);
    if (p.steps > 0) features.push({ kind: 'prop', cfg: { kind: 'stairs', x, z, yaw: F.yaw, width: f.width, run: p.run, steps: p.steps }, meta: { type: 'stairs', group } });
    t += p.run;
  }
  const side = f.rails[f.ride] ?? 0;
  const onRail = (s: number): [number, number] => F.at(s, side);
  const { short, ...kicker } = SPOT.kicker;
  const [kx, kz] = onRail(-short);
  features.push({ kind: 'shape', cfg: { kind: 'drift', x: kx, z: kz, yaw: F.yaw + Math.PI, ...kicker, form: 'ramp' }, meta: { type: 'snow kicker', group } });
  const from = onRail(-f.tow.back);
  const [wx, wz] = onRail(F.length + f.tow.past);
  const start: Start = { name: f.name, spawn: { x: from[0], z: from[1], heading: facing(from, onRail(0)) }, winch: { x: wx, z: wz, speed: f.tow.speed } };
  starts.push(start);
  ridden.push({ f, at: onRail, length: F.length, start });
});

for (const b of SPOT.buildings) features.push({ kind: 'block', cfg: { x: b.x, z: b.z, yaw: b.yaw * RAD, length: b.length, width: b.width, height: b.height, ground: true, color: b.color, roof: SPOT.roof }, meta: { type: b.name } });

/** A bench from `a` to `b`: a box rail over the ground, a vertex every `span` m. */
function bench(a: [number, number], b: [number, number], group: number, type = 'bench'): void {
  const B = SPOT.bench;
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / B.span));
  const points = Array.from({ length: n + 1 }, (_, i): [number, number, number] => [a[0] + ((b[0] - a[0]) * i) / n, B.height, a[1] + ((b[1] - a[1]) * i) / n]);
  features.push({ kind: 'rail', cfg: { points, width: B.width, ground: true, look: { color: B.color, coping: true } }, meta: { type, group } });
}

// The grandstand: walls, roof, rows.
{
  const G = SPOT.grandstand;
  const group = 20;
  const yaw = G.yaw * RAD;
  const a: [number, number] = [Math.sin(yaw), -Math.cos(yaw)]; // along it
  const c: [number, number] = [Math.cos(yaw), Math.sin(yaw)]; // across it, toward its back (the track is the other way)
  const at = (along: number, across: number): [number, number] => [G.x + a[0] * along + c[0] * across, G.z + a[1] * along + c[1] * across];
  const wall = (x: number, z: number, length: number, width: number): void => void features.push({ kind: 'block', cfg: { x, z, yaw, length, width, height: G.wall, ground: true, color: G.color, roof: SPOT.roof }, meta: { type: 'grandstand wall', group } });
  wall(...at(0, G.width / 2 - G.thick / 2), G.length, G.thick);
  // The roof's axis points at its low end: the back.
  features.push({ kind: 'prop', cfg: { kind: 'shedRoof', x: G.x, z: G.z, yaw: Math.atan2(c[0], -c[1]), length: G.width, width: G.length, ...G.roof }, meta: { type: 'grandstand roof', group } });
  for (let k = 0; k < G.rows; k++) {
    const across = -G.width / 2 + G.first + k * G.between;
    bench(at(-G.length / 2 + 1.5, across), at(G.length / 2 - 1.5, across), group);
  }
}

// The stand between the fields: bench rows up the bank from its front edge, and the railing before it.
{
  const S = SPOT.stand;
  const group = 21;
  const len = Math.hypot(S.east[0] - S.west[0], S.east[1] - S.west[1]);
  const u: [number, number] = [(S.east[0] - S.west[0]) / len, (S.east[1] - S.west[1]) / len];
  const up: [number, number] = [u[1], -u[0]]; // up the bank, away from the track
  const at = (along: number, back: number): [number, number] => [S.west[0] + u[0] * along + up[0] * back, S.west[1] + u[1] * along + up[1] * back];
  for (const part of S.parts) {
    for (let k = 0; k < part.rows; k++) bench(at(part.from, S.first + k * S.between), at(part.to, S.first + k * S.between), group);
    const n = Math.max(1, Math.round((part.to - part.from) / SPOT.bench.span));
    const points = Array.from({ length: n + 1 }, (_, i): [number, number, number] => {
      const [x, z] = at(part.from + ((part.to - part.from) * i) / n, -S.railing.ahead);
      return [x, S.railing.height, z];
    });
    features.push({ kind: 'rail', cfg: { points, ground: true, look: S.railing.look }, meta: { type: 'stand railing', group } });
  }
}

// The bleachers: rows stepping up from the front, each a block from its edge to the back,
// only its riser a face (`foot`), ridden on from behind (`retaining`); a bench on every row.
SPOT.bleachers.at.forEach((b, bi) => {
  const B = SPOT.bleachers;
  const group = 22 + bi;
  const depth = Math.hypot(b.back[0] - b.front[0], b.back[1] - b.front[1]);
  const d: [number, number] = [(b.back[0] - b.front[0]) / depth, (b.back[1] - b.front[1]) / depth]; // front to back
  const yaw = Math.atan2(d[0], -d[1]);
  const rows = Math.max(1, Math.round(depth / B.tread));
  for (let k = 0; k < rows; k++) {
    const from = (k * depth) / rows;
    const mid = (from + depth) / 2;
    features.push({
      kind: 'block',
      cfg: { x: b.front[0] + d[0] * mid, z: b.front[1] + d[1] * mid, yaw, length: depth - from, width: b.long, height: (k + 1) * B.riser, ...(k > 0 ? { foot: k * B.riser } : {}), ground: true, retaining: true, color: B.color, roof: SPOT.roof },
      meta: { type: 'bleacher row', group },
    });
    const [ex, ez] = [b.front[0] + d[0] * (from + 0.2), b.front[1] + d[1] * (from + 0.2)];
    const h = b.long / 2 - 0.3;
    const y = (k + 1) * B.riser + 0.03;
    // Across the rows is (cos yaw, sin yaw).
    features.push({ kind: 'rail', cfg: { points: [[ex - Math.cos(yaw) * h, y, ez - Math.sin(yaw) * h], [ex + Math.cos(yaw) * h, y, ez + Math.sin(yaw) * h]], width: SPOT.bench.width, ground: true, look: { color: SPOT.bench.color, coping: true } }, meta: { type: 'bench', group } });
  }
});

// The bench and the grit bin on the pavement by the kinky stairs.
{
  const U = SPOT.street;
  const group = 26;
  const yaw = U.yaw * RAD;
  const u: [number, number] = [Math.sin(yaw), -Math.cos(yaw)]; // along the kerb
  const away: [number, number] = [-u[1], u[0]]; // from the car park toward the shrubs
  const B = U.bench;
  const line = (off: number, y: number): [number, number, number][] => [-1, 1].map((e): [number, number, number] => [B.x + (u[0] * e * B.length) / 2 + away[0] * off, y, B.z + (u[1] * e * B.length) / 2 + away[1] * off]);
  features.push({ kind: 'rail', cfg: { points: line(0, B.seat), width: B.depth, ground: true, look: { color: B.color, coping: true } }, meta: { type: 'street bench', group } });
  // Its back: a rail along the seat's far edge with a board under it.
  features.push({ kind: 'rail', cfg: { points: line(B.depth / 2, B.back), ground: true, look: { size: 0.04, color: B.color, posts: B.length, sheet: B.color, sheetDrop: B.board } }, meta: { type: 'street bench back', group } });
  features.push({ kind: 'block', cfg: { x: U.bin.x, z: U.bin.z, yaw, length: U.bin.length, width: U.bin.width, height: U.bin.height, ground: true, color: U.bin.color, roof: SPOT.roof }, meta: { type: 'grit bin', group } });
}

// The door stairs on the urheilutalo's end wall: rows of concrete stepping up from the lane to
// the landing, as the bleachers' rows do (each a block from its front edge to the back, only
// its riser a face); the handrail on the outer edge, solid under it; the door.
{
  const D = SPOT.doorStairs;
  const group = 27;
  const b = SPOT.buildings.find((x) => x.name === D.building);
  if (!b) throw new Error(`no building ${D.building}`);
  const yaw = b.yaw * RAD;
  const north: [number, number] = [Math.sin(yaw), -Math.cos(yaw)];
  const east: [number, number] = [Math.cos(yaw), Math.sin(yaw)];
  /** `a` m down the lane from the wall's car-park corner, `out` m from the wall. */
  const at = (a: number, out: number): [number, number] => [b.x + north[0] * (b.length / 2 - a) - east[0] * (b.width / 2 + out), b.z + north[1] * (b.length / 2 - a) - east[1] * (b.width / 2 + out)];
  const ground = (a: number): number => plain.sample(...at(a, D.out / 2), contact).height;
  const tread = (D.to - D.from - D.landing) / D.steps;
  const top = ground(D.from + D.landing / 2) + D.rise;
  const riser = (top - ground(D.to)) / (D.steps + 1);
  // Row k: its front edge k treads up from the foot; row `steps` is the landing. Its top is
  // level at (k + 1) risers over the foot, so its height is that less the ground under its tread.
  const front = (k: number): number => D.to - k * tread;
  const level = (k: number): number => ground(D.to) + (k + 1) * riser;
  const over = (k: number): number => level(k) - ground(k === D.steps ? D.from + D.landing / 2 : front(k) - tread / 2);
  for (let k = 0; k <= D.steps; k++) {
    const [x, z] = at((front(k) + D.from) / 2, D.out / 2);
    features.push({
      kind: 'block',
      cfg: { x, z, yaw, length: front(k) - D.from, width: D.out, height: over(k), ...(k > 0 ? { foot: Math.max(0, level(k - 1) - ground(front(k))) } : {}), ground: true, retaining: true, color: D.concrete, roof: SPOT.roof },
      meta: { type: k === D.steps ? 'door landing' : 'door step', group },
    });
  }
  // The handrail: level along the landing, then down the nosings to the foot; and the railing
  // across the landing's far end. Heights are from the ground, so over each row's own.
  const R = D.rail;
  const edge = D.out - R.inset;
  const high = over(D.steps) + R.height;
  const p = (a: number, out: number, y: number): [number, number, number] => [at(a, out)[0], y, at(a, out)[1]];
  features.push({ kind: 'rail', cfg: { points: [p(D.from, edge, high), p(front(D.steps), edge, high), p(D.to, edge, riser + R.height)], ground: true, look: R.look }, meta: { type: 'door handrail', group } });
  features.push({ kind: 'rail', cfg: { points: [p(D.from, R.inset, high), p(D.from, edge, high)], ground: true, look: R.look }, meta: { type: 'door landing railing', group } });
  // Solid under the rails: two hidden faces a piece, standing on the row they edge.
  const faces = (a: number, out: number, toward: number, length: number, foot: number): void => {
    const [x, z] = at(a, out);
    const face = { x, z, yaw: toward, length, height: R.height - R.under, lean: 0, foot, ground: true, retaining: true, hidden: true };
    features.push({ kind: 'panel', cfg: { ...face, side: 1 }, meta: { type: 'door handrail', group } }, { kind: 'panel', cfg: { ...face, side: -1 }, meta: { type: 'door handrail', group } });
  };
  faces(D.from, edge, yaw + Math.PI, D.landing, over(D.steps)); // down the lane, along the landing
  for (let k = 0; k < D.steps; k++) faces(front(k) - tread, edge, yaw + Math.PI, tread, over(k));
  faces(D.from, 0, yaw - Math.PI / 2, D.out, over(D.steps)); // across the landing's end, out from the wall
  // The door: a slab on the wall over the landing.
  const [dx, dz] = at(D.from + D.landing / 2, D.door.thick / 2);
  features.push({ kind: 'block', cfg: { x: dx, z: dz, yaw, length: D.door.width, width: D.door.thick, height: over(D.steps) + D.door.height, foot: over(D.steps), ground: true, color: D.door.color, roof: D.door.color }, meta: { type: 'door', group } });
  console.log(`door stairs: landing ${over(D.steps).toFixed(2)} m over the lane, ${D.steps + 1} risers of ${(riser * 100).toFixed(0)} cm, treads of ${(tread * 100).toFixed(0)} cm, ${(top - ground(D.to)).toFixed(2)} m in all`);
}

// What the map marks one by one, and its fences (parks/reference/kuusankoski.json).
type MapRef = { features: { name: string; way: number; closed: boolean; points: [number, number][] }[]; masts?: [number, number][]; flagpoles?: [number, number][]; gates?: [number, number][] };
const map = JSON.parse(readFileSync(new URL('../parks/reference/kuusankoski.json', import.meta.url), 'utf8')) as MapRef;
const inZone = (x: number, z: number, margin: number): boolean => Math.abs(x) < SPOT.width / 2 - margin && z < -margin && z > -SPOT.length + margin;
{
  const X = SPOT.fence;
  // Each flight's line, from its start to its winch: a fence stops short of it.
  const lines = ridden.map((r) => [r.at(-r.f.tow.back - 2), r.at(r.length + r.f.tow.past + 2)] as const);
  const offLine = (x: number, z: number): number =>
    Math.min(
      ...lines.map(([a, b]) => {
        const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2)));
        return Math.hypot(x - a[0] - t * (b[0] - a[0]), z - a[1] - t * (b[1] - a[1]));
      }),
    );
  let pieces = 0;
  let metres = 0;
  map.features
    .filter((f) => f.name === 'Fence')
    .forEach((f, fi) => {
      const group = 30 + fi;
      // The way in pieces; a run of kept pieces is one rail.
      let run: [number, number][] = [];
      const close = (): void => {
        if (run.length > 1) features.push({ kind: 'rail', cfg: { points: run.map(([x, z]): [number, number, number] => [x, X.height, z]), ground: true, look: X.look }, meta: { type: 'fence', group } });
        run = [];
      };
      for (let i = 0; i + 1 < f.points.length; i++) {
        const [a, b] = [f.points[i] ?? [0, 0], f.points[i + 1] ?? [0, 0]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.max(1, Math.ceil(len / X.piece));
        for (let k = 0; k < n; k++) {
          const p: [number, number] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
          const q: [number, number] = [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n];
          const [mx, mz] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          const open = !inZone(mx, mz, 3) || inBuilding(mx, mz, 0.3) || offLine(mx, mz) < X.clear || (map.gates ?? []).some(([gx, gz]) => Math.hypot(gx - mx, gz - mz) < X.gate);
          if (open) {
            close();
            continue;
          }
          if (run.length === 0) run.push(p);
          run.push(q);
          const yaw = Math.atan2(q[0] - p[0], -(q[1] - p[1]));
          const face = { x: p[0], z: p[1], yaw, length: len / n, height: X.height - X.under, lean: 0, foot: 0, retaining: true, hidden: true };
          features.push({ kind: 'panel', cfg: { ...face, side: 1 }, meta: { type: 'fence', group } }, { kind: 'panel', cfg: { ...face, side: -1 }, meta: { type: 'fence', group } });
          pieces++;
          metres += len / n;
        }
        // A corner ends a rail: each straight is its own.
        if (run.length > 1) {
          const last = run[run.length - 1];
          close();
          if (last) run = [last];
        }
      }
      close();
    });
  console.log(`fences: ${metres.toFixed(0)} m in ${pieces} pieces`);
}

const first = starts[0];
if (!first) throw new Error('no starts');
const layout: Layout = {
  version: 1,
  name: 'kuusankoski',
  about: { title: 'Kuusankoski', line: "Kuusankoski's sports park on its real ground: the kinky rail between the halls, the white flat-down rails to the pesäpallo field", group: 'street' },
  ground,
  spawn: first.spawn,
  ...(first.winch ? { winch: first.winch } : {}),
  starts,
  features,
  lines: [],
  links: [],
};
const built: Terrain = createSlope(toSlopeConfig(layout), baked);

/**
 * One run as a rider makes it: towed down the rail's line, a pop off the kicker (which lets go of
 * the rope), the board turned across in the air to come down on the rail in a boardslide, a thumb
 * for the balance, off the end. As kodan hänkkä's check (scripts/build-mielakka.ts): the rail is
 * caught only by a board coming down onto it (`rail.lockModel`).
 */
function run(r: Ridden, letGo: number): { railed: number; onAt: number; how: string; landing: string; top: number } {
  const { f, at, length, start } = r;
  const [hx, hz] = at(0);
  const [fx, fz] = at(length);
  const tx = (fx - hx) / length;
  const tz = (fz - hz) / length;
  const w = start.winch;
  if (!w) throw new Error(`${f.name}: no winch`);
  const { x, z, heading } = start.spawn;
  const rider = createRiderState({ position: { x, y: built.sample(x, z, contact).height + 0.05, z }, heading, winch: { x: w.x, y: built.sample(w.x, w.z, contact).height + 1, z: w.z, speed: w.speed ?? params.winch.speed } });
  const rise = f.height - SPOT.kicker.height;
  let railed = 0;
  let onAt = 0;
  let top = 0;
  let landing = 'none';
  let after = 0;
  for (let i = 0; i < 30 / TICK_DT; i++) {
    const inp = neutralInput();
    const speed = Math.hypot(rider.velocity.x, rider.velocity.y, rider.velocity.z);
    top = Math.max(top, speed);
    const along = (rider.position.x - hx) * tx + (rider.position.z - hz) * tz; // m past the rail's head
    const right = (rider.position.x - hx) * -tz + (rider.position.z - hz) * tx; // m right of its line
    if (rider.mode === 'grounded' && railed === 0) {
      // The line itself is held: along it, turned toward it by how far off it the rider is.
      const vh = speed > 0.5 ? Math.atan2(rider.velocity.x, -rider.velocity.z) : Math.PI - rider.heading;
      const aim = Math.atan2(tx, -tz) - Math.atan2(1.5 * right, Math.max(3, speed));
      inp.lx = Math.max(-1, Math.min(1, Math.atan2(Math.sin(aim - vh), Math.cos(aim - vh)) * 2.5));
      // The pop: charged for a peak a hand over the rail, let go `letGo` m before its head.
      if (speed > 1) {
        const up = Math.sqrt(2 * params.world.gravity * (rise + 0.25));
        const charge = Math.max(0.1, Math.min(1, (up - params.pop.base) / params.pop.charged)) * params.pop.chargeTime;
        if (along < -letGo && along > -letGo - charge * speed) inp.rt = 1;
      }
    }
    if (rider.mode === 'airborne' && railed === 0) inp.rx = 1;
    if (rider.mode === 'railed') {
      const u = 1.2 * rider.balance + 0.5 * rider.balanceVel;
      inp.lx = Math.max(-1, Math.min(1, Math.cos(rider.slide) * u));
      inp.ly = Math.max(-1, Math.min(1, -Math.sin(rider.slide) * u));
      if (railed === 0) onAt = speed;
      railed += speed * TICK_DT;
    }
    const was = rider.mode;
    tick(rider, inp, params, built, TICK_DT);
    if (was === 'airborne' && rider.mode === 'grounded' && railed > 0 && landing === 'none') landing = rider.landing;
    if (process.env.TRACE === `${f.name}@${letGo}` && along > -5 && i % 4 === 0) {
      // Against the rail: m along it from its head, m to its side, m over the snow.
      console.log(`  ${(i / 120).toFixed(2)} s ${rider.mode.padEnd(8)} along ${along.toFixed(2)} side ${right.toFixed(2)} over ${(rider.position.y - built.sample(rider.position.x, rider.position.z, contact).height).toFixed(2)} vy ${rider.velocity.y.toFixed(1)} v ${speed.toFixed(1)}`);
    }
    const done = { railed, onAt, landing, top };
    if (rider.mode === 'bailed') return { ...done, how: `BAIL ${along.toFixed(1)} m past the rail's head` };
    if (railed > 0 && rider.mode === 'grounded' && ++after > 180) return { ...done, how: 'rode' };
    if (railed === 0 && along > length + 4) return { ...done, how: 'MISSED the rail' };
    if (i > 600 && speed < 0.2) return { ...done, how: `STOPPED ${along.toFixed(1)} m past the rail's head` };
  }
  return { railed, onAt, landing, top, how: 'TIMEOUT' };
}

// The bot is not a rider: each rail is tried over a spread of places to let the pop go (m before
// the rail's head), and passes when one of them slides `ridden` m of it and rides away. How many
// of them do is how forgiving the rail is.
const LET_GO = [0.4, 0.7, 1.0, 1.3, 1.6, 1.9, 2.2, 2.5, 2.8, 3.1];
let failures = 0;
for (const r of ridden) {
  const tries = LET_GO.map((letGo) => ({ letGo, ...run(r, letGo) }));
  const good = tries.filter((t) => t.how === 'rode' && t.railed >= r.f.tow.ridden);
  const best = [...(good.length ? good : tries)].sort((a, b) => b.railed - a.railed)[0];
  if (!good.length) failures++;
  console.log(`${r.f.name}: ${good.length ? 'ok' : 'FAILED'}, ${good.length} of ${tries.length} timings (${tries.map((t) => `${t.letGo}: ${t.how === 'rode' ? t.railed.toFixed(1) : t.how.split(' ')[0]}`).join(', ')})`);
  if (best) console.log(`  best, the pop let go ${best.letGo} m before the rail: ${best.how}, on the rail for ${best.railed.toFixed(1)} of ${r.length.toFixed(1)} m, onto it at ${(best.onAt * 3.6).toFixed(0)} km/h (tow ${((r.start.winch?.speed ?? 0) * 3.6).toFixed(0)} km/h), landed ${best.landing}`);
}
console.log(`${features.length} parts, ${starts.length} starts`);
console.log(failures ? `${failures} failed` : 'all passed');
if (failures) process.exitCode = 1;

// `DRY=1`: ride and write nothing — for working on it while the page is open.
if (process.env.DRY) console.log('DRY: nothing is written');
else {
  // The trees and the park that names them, together: a page loaded between the two would find one without the other.
  writeTrees(treesFile);
  writeFileSync(new URL('../parks/kuusankoski.json', import.meta.url), JSON.stringify(layout, null, 1) + '\n');
}
