/**
 * Montana Bowl: `node scripts/build-montana.ts` writes parks/montana.json (?park=montana), a
 * backcountry zone on real ground — parks/ground/montana.json, the north face of the ridge that
 * closes Montana Bowl on its south side, on Mount Mackenzie just outside Revelstoke Mountain
 * Resort's south boundary (scripts/import-dem.ts montana), among its trees
 * (parks/trees/montana.json, scripts/import-scenery.ts montana — thinned there, on the guess that
 * the venue was gladed after the survey). A freeride contest has been held on this face since
 * 2024; the resort's closure map for it is how the face was found.
 *
 * The venue is the 400 m of the face between x ≈ −470 and −70, placed from the 2026 broadcast's
 * course graphics and preview flight (docs/real-world-reference.md §1), to ±30 m along the ridge:
 * - the east start gate on the crest at x ≈ −108, the west one 115 m along and 20 m lower, at
 *   x ≈ −222, on a shoulder at the top of the closed rib between the two sides;
 * - that rib (x −300 … −235): rock from the crest to the cliff band, ridden by nobody;
 * - a cliff band across both sides two thirds of the way down (z −220 … −300), 7–30 m high, with
 *   two ways through that aren't a drop: a hallway 10 m wide at x ≈ −115 and a gap at x ≈ −420;
 * - the finish in the flat meadow at the foot, x −400 … −300, z ≈ −380, under the rib.
 *
 * What the contest builds on it is in none of the surveys (August 2021, before the venue): log
 * platforms the winter's snow settles on as pillows, a metre and a half to three metres of drop
 * each, in staggered rows down both sides. Here they are `shelf` drops (src/sim/features.ts) in
 * three sizes, placed by rule rather than from the footage, which shows what they are and
 * roughly how many, not where each one stands: a jittered staggered grid over each side, a site
 * kept where the ground under its edge is 30–47°, its run-in and landing are clear of rock and of
 * every tree, and the rider dropped onto it at `speed` rides away (`dropsClean`).
 *
 * Four nests, two each side of the rib (the first under the east gate, 30 m to the rider's right
 * of the spawn): a small kicker, a gap, and a deck standing out of the slope to land on, press
 * across and drop off the end of (`nests`; the deck is a `table`, src/sim/features.ts, drawn as a
 * cap of snow on a pallet on posts). The contest's are about 2 m across; these are 5 × 4.5 m.
 *
 * All of it is untracked powder (`untracked`). The ridge runs across the zone, its crest
 * 130–200 m below the top edge on the west side and in the middle, rising to the top edge on the
 * right (east):
 * - the west side (x −700 … −280): 110–170 m of face at 35–46°, onto flats at its foot;
 * - the middle (x −280 … 300): east of the venue a headwall, up to 85 m of rock at 55–75°
 *   straight under the crest, broken once, by a gully at x ≈ 50. Under the wall, 34–40° to the flats;
 * - east of it (x 300 … 650), above the trees: an open bowl at 28–40° from a crest 100 m higher,
 *   onto a bench.
 *
 * The lines are where the check bot rides, not marked runs: each drops in off the crest, keeps
 * 2.4 m clear of every tree's solid cone and off rock (src/sim/rock.ts), which can't be ridden,
 * and passes beside the pillows, which are the rider's to take.
 * The bot brakes to `cruise` the whole way and passes a line it gets to the end of without
 * bailing, or that it rides until the ground is too flat to glide in powder (`RUNOUT`).
 *
 * The bot (`ride`) is build-hochwang.ts's, copied: two scripts, so not yet a shared file.
 *
 * Every number is in MONTANA below.
 */
import { writeFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { toSlopeConfig, type Layout, type LineSpec } from '../src/park/layout.ts';
import { buildField, roundPath, type FieldConfig } from '../src/sim/heightfield.ts';
import type { ShelfConfig, SideHitConfig, TableConfig } from '../src/sim/features.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRng, next } from '../src/sim/rng.ts';
import { rockAt } from '../src/sim/rock.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope, type Terrain } from '../src/sim/terrain.ts';
import { treeData } from '../src/sim/trees.ts';
import { loadGround } from './load-ground.ts';

// Built and checked with the snow holding the board over any rollover (`air.holdG` 0), as the
// check bot rides (src/park/check.ts): under the float this build comes out a different park.
// Until it is sized again on purpose.
params.air.holdG = 0;

const RUNOUT = (3 * Math.PI) / 180; // rad over the powder's glide angle still counted as run out

type LineDef = { name: string; cruise: number; join?: number; points: [number, number][] };

const MONTANA = {
  ground: { name: 'montana', checksum: 'c5b813d3ad5e665c' }, // parks/ground/montana.json; the import prints the checksum
  around: { name: 'montana-around', checksum: 'b9b3553022397c93' }, // the bowl and the ridges round the zone, at 8 m
  trees: { name: 'montana', checksum: 'ecca85f2ab1c6fa7' }, // parks/trees/montana.json, solid
  length: 560, // m down the frame: the back of the ridge, its crest, the face, the flats under it
  width: 1400, // m along the ridge
  cell: 2, // m between heightfield nodes: the source's own, as nothing is built
  // Each routed on the 2 m grid, never uphill, off rock and through the trees' gaps, a point every 10 or 16 m.
  lines: [
    {
      // From the east gate, started where the crest rolls over (on its flat top powder doesn't
      // let go of a standing rider): the lane under it, the hallway through the cliff band, then across
      // the foot of the east side to the meadow.
      name: 'east gate',
      cruise: 10,
      points: [
        [-108, -196], [-108, -206], [-111, -215], [-113, -225], [-116, -234], [-117, -244], [-121, -253],
        [-119, -262], [-116, -271], [-115, -281], [-119, -289], [-127, -296], [-134, -302], [-141, -309], [-148, -316],
        [-156, -324], [-163, -329], [-173, -328], [-182, -331], [-191, -335], [-200, -340], [-209, -344], [-217, -350],
        [-225, -356], [-235, -358], [-244, -361], [-253, -365], [-262, -370], [-271, -374], [-280, -379], [-289, -383],
        [-298, -387], [-307, -388], [-317, -388], [-327, -388], [-337, -388], [-345, -388],
      ],
    },
    {
      // From the west gate: behind the crest over the top of the closed rib, down the west side,
      // through the band's gap and to the meadow.
      name: 'west gate',
      cruise: 10,
      points: [
        [-222, -166], [-232, -165], [-241, -161], [-249, -156], [-258, -151], [-267, -149], [-276, -145], [-286, -142],
        [-296, -142], [-305, -144], [-314, -148], [-323, -153], [-332, -156], [-342, -156], [-351, -160], [-360, -164],
        [-370, -166], [-379, -169], [-388, -174], [-397, -178], [-402, -185], [-406, -194], [-410, -203], [-415, -212],
        [-418, -221], [-417, -231], [-411, -239], [-406, -247], [-398, -252], [-389, -257], [-384, -265], [-384, -275],
        [-384, -285], [-384, -295], [-383, -305], [-379, -314], [-376, -323], [-375, -333], [-371, -342], [-367, -351],
        [-363, -360], [-357, -368], [-354, -377], [-354, -379],
      ],
    },
    {
      // The venue's west edge, where the cliff band is thinnest: off the crest, past the band's end.
      name: 'west side',
      cruise: 11, // m/s: braked to it from the top, as at 40° nothing else holds a line
      points: [
        [-450, -150], [-457, -166], [-459, -182], [-470, -198], [-483, -214], [-486, -230], [-477, -246], [-471, -262],
        [-474, -278], [-481, -294], [-484, -310], [-485, -326], [-486, -342], [-494, -358], [-511, -374], [-522, -390],
        [-529, -406], [-546, -420],
      ],
    },
    {
      // The ridge's low west end: the shortest face, no rock on the way.
      name: 'west end',
      cruise: 11,
      points: [
        [-590, -172], [-610, -182], [-625, -192], [-643, -202], [-653, -212], [-664, -222], [-667, -232], [-675, -242],
        [-678, -252], [-688, -262], [-694, -272], [-696, -282], [-691, -292], [-694, -302], [-684, -312], [-674, -322],
        [-664, -332], [-659, -342], [-660, -352], [-660, -362], [-660, -372], [-652, -382], [-646, -392], [-646, -402],
        [-644, -412], [-646, -420],
      ],
    },
    {
      // The one way through the headwall: the gully at x ≈ 50, 45° at its neck.
      name: 'gully',
      cruise: 10,
      points: [
        [54, -180], [47, -196], [44, -212], [40, -228], [43, -244], [55, -260], [58, -276], [60, -292],
        [60, -308], [60, -324], [60, -340], [60, -356], [60, -372], [60, -388], [54, -404], [38, -420],
        [26, -436], [26, -440],
      ],
    },
    {
      // East of the headwall's end: 35–40° to the bench.
      name: 'east shoulder',
      cruise: 12,
      points: [
        [356, -122], [350, -138], [358, -154], [366, -170], [368, -186], [370, -202], [371, -218], [376, -234],
        [388, -250], [390, -266], [392, -282], [398, -298], [402, -314], [402, -330],
      ],
    },
    {
      // From the crest's high east end, 100 m above the west side's: the open bowl, 28–36°.
      name: 'east bowl',
      cruise: 13,
      points: [
        [522, -12], [527, -28], [541, -44], [544, -60], [544, -76], [544, -92], [544, -108], [544, -124],
        [534, -140], [518, -156], [502, -172], [489, -188], [488, -204], [480, -220], [464, -236], [450, -252],
        [448, -268], [448, -284], [448, -300], [448, -316], [448, -332], [448, -340],
      ],
    },
  ] as LineDef[],
  pillows: {
    seed: 2026,
    // The two sides of the venue, either side of the closed rib.
    fields: [
      { x: [-232, -70], z: [-196, -392] },
      { x: [-480, -305], z: [-176, -344] },
    ] as { x: [number, number]; z: [number, number] }[],
    rows: 24, // m down the face between rows
    cols: 18, // m across between sites of a row, every other row shifted half of it
    jitter: 5, // m a site is moved off the grid, each way, before the search
    search: 6, // m round that, searched on the 2 m grid for the nearest spot that is clear
    slope: [30, 50] as [number, number], // ° of ground under the edge: steep enough to land on, not a cliff
    // The platform's rise to its edge is a smoothstep `rise` m long, steepest 1.5 · height / rise
    // half way up; `level` is how much of the ground's own fall there that takes out (1: level).
    level: 0.85,
    sizes: [
      { width: 2.6, rise: 3.5, top: 0.6, height: 1.8 }, // a pallet on two posts and its cap of snow
      { width: 5, rise: 5, top: 1, height: 2.6 }, // a platform
      { width: 9, rise: 6, top: 1, height: 3.2 }, // a long cribbed shelf
    ],
    face: 80, // ° of the snow's face under the edge
    taper: 0.8, // m over which its sides fall away
    runIn: 10, // m above the platform kept clear of trees and rock
    landing: 18, // m below the edge kept clear
    clear: 1.5, // m from the strip's side to a tree's solid cone
    apart: 12, // m at least between two platforms' middles
    off: 6, // m kept between a platform and a bot line
    speed: 8, // m/s the check rider is braked to on the way in
  },
  // A nest: a small kicker, a gap, and a deck standing out of the slope to land on, press across
  // and drop off the end of. (Off a platform's edge the flight hugs the slope: no gap to clear.)
  // The deck is sized from the flight: where the rider off the kicker at `speed` is `aim` of the
  // way along it, its top is `under` m below them.
  nests: {
    at: [[-78, -204], [-200, -330], [-350, -285], [-430, -270]] as [number, number][], // each one's kicker, moved like a platform to the nearest clear spot
    kicker: { height: 1.2, angle: 25, back: 1.5, width: 4, taper: 1.5 }, // m, ° at the lip off the ground's own fall, m of roll-off behind it
    gap: 8, // m of air from the lip to the deck
    length: 5, // m of deck
    width: 4.5, // m
    tilt: 12, // ° the deck tips downhill off level: level, its far end on this face would be 5 m up
    face: 80, // ° of its sides
    speed: 9, // m/s it is sized for and checked at; 1 m/s either side is reported
    aim: 0.3,
    under: 0.2, // m
    landing: 38, // m below the lip kept clear: the gap, the deck and the drop off its end
  },
};

loadGround();
const contact = createContact();
const field: FieldConfig = {
  pitch: 0, // set below from the ground's own drop
  width: MONTANA.width,
  length: MONTANA.length,
  cell: MONTANA.cell,
  bankWidth: 1,
  bankHeight: 0,
  noise: { seed: 0, amp: 0, wavelength: 80, octaves: 1 },
  patches: [],
  dem: MONTANA.ground,
  around: MONTANA.around,
  trees: MONTANA.trees,
  untracked: true,
  // Its rock faces stepped into ledges and risers (src/sim/cliff.ts): snow on the ledges, ridden.
  cliff: { step: 10, sharp: 5, warp: 5, warpSize: 25, from: 55, to: 62 },
};
// The nominal grade, for anything that asks the ground for one: its mean down the middle.
const plain = createSlope({ length: MONTANA.length, width: MONTANA.width, pitch: 0, field }, buildField(field));
const drop = plain.sample(0, 0, contact).height - plain.sample(0, -MONTANA.length, contact).height;
field.pitch = Math.atan(drop / MONTANA.length);
const baked = buildField(field);

const ground = { length: MONTANA.length, width: MONTANA.width, pitch: field.pitch, field };
const first = MONTANA.lines[0]?.points ?? [];
const [sx, sz] = first[0] ?? [0, 0];
const [nx, nz] = first[1] ?? [0, -1];
const spawn = { x: sx, z: sz, heading: Math.PI - Math.atan2(nx - sx, -(nz - sz)) }; // on the crest, facing down the first line
const path = (pts: [number, number][]): [number, number, number][] => pts.map(([x, z]) => [x, z, 0]);
const lines: LineSpec[] = MONTANA.lines.map((l) => ({ name: l.name, features: [], speed: [], path: path(l.points) }));
// A clear March afternoon, when the contest is held (yellow sun, blue shadows; `sunny`, render/light.ts):
// the sun low in the west-south-west (bearing ~255°),
// along the ridge from the left looking down, so this north face is lit at a grazing angle and
// every roll and cliff throws a shadow. (Before noon the ridge itself shades the face.)
const SUN_BEARING = 255; // °
const light = { golden: 0, sunny: 1, sunElevation: 0.3, sunAzimuth: ((SUN_BEARING - 345) * Math.PI) / 180, exposure: 0.75, treeSnow: 0.9 };
/** A platform site: a shelf from (x, z) along the ground's fall line there, (ax, az); `edge` m on, its drop. */
type Site<C = ShelfConfig> = { cfg: C; ax: number; az: number; edge: number };
const P = MONTANA.pillows;
const DEG = Math.PI / 180;
const base: Layout = { version: 1, name: 'montana', about: { title: 'Montana Bowl', line: 'The freeride contest face on Mount Mackenzie, beside Revelstoke, on real lidar ground', group: 'mountain' }, ground, spawn, features: [], lines, links: [], light };
const bare: Terrain = createSlope(toSlopeConfig(base), baked);
const trees = treeData(MONTANA.trees);

let sites: Site[] = [];
const taken: [number, number][] = []; // the middle of everything placed so far
const mid = (o: Site): [number, number] => [o.cfg.x + (o.ax * o.edge) / 2, o.cfg.z + (o.az * o.edge) / 2];

/** The ground's slope (°) at a point and, into `out`, the unit fall line there. */
function fall(x: number, z: number, out: { x: number; z: number }): number {
  bare.sample(x, z, contact);
  const flat = Math.hypot(contact.normal.x, contact.normal.z);
  out.x = flat > 0 ? contact.normal.x / flat : 0; // the normal leans downhill
  out.z = flat > 0 ? contact.normal.z / flat : -1;
  return Math.atan2(flat, contact.normal.y) / DEG;
}

function siteAt(x: number, z: number, size: (typeof P.sizes)[number], landing = P.landing): Site | undefined {
  const a = { x: 0, z: 0 };
  const edge = size.rise + size.top;
  if (fall(x, z, a) < P.slope[0]) return undefined;
  const ax = a.x;
  const az = a.z;
  const under = fall(x + ax * edge, z + az * edge, a);
  const below = fall(x + ax * (edge + P.landing / 2), z + az * (edge + P.landing / 2), a);
  if (under < P.slope[0] || under > P.slope[1] || below < P.slope[0] || below > P.slope[1]) return undefined;
  // Across the axis (ax, az) is (−az, ax). The strip: run-in, platform and landing, its own width.
  const half = size.width / 2;
  for (let s = -P.runIn; s <= edge + landing; s += 2) {
    for (const w of [-half, 0, half]) if (rockAt(baked, x + ax * s - az * w, z + az * s + ax * w, params) > 0.1) return undefined;
  }
  for (let k = 0; k < trees.count; k++) {
    const dx = (trees.x[k] ?? 0) - x;
    const dz = (trees.z[k] ?? 0) - z;
    const s = dx * ax + dz * az;
    const w = Math.abs(-dx * az + dz * ax);
    if (s > -P.runIn && s < edge + landing && w < half + P.clear + params.tree.core + params.tree.crown * (trees.h[k] ?? 0)) return undefined;
  }
  const mx = x + (ax * edge) / 2;
  const mz = z + (az * edge) / 2;
  for (const [ox, oz] of taken) if (Math.hypot(ox - mx, oz - mz) < P.apart) return undefined;
  // Beside the bot's lines, not on them.
  for (const l of MONTANA.lines) {
    for (let i = 1; i < l.points.length; i++) {
      const [px, pz] = l.points[i - 1] ?? [0, 0];
      const [qx, qz] = l.points[i] ?? [0, 0];
      const t = Math.max(0, Math.min(1, ((mx - px) * (qx - px) + (mz - pz) * (qz - pz)) / ((qx - px) ** 2 + (qz - pz) ** 2)));
      if (Math.hypot(px + (qx - px) * t - mx, pz + (qz - pz) * t - mz) < P.off + half) return undefined;
    }
  }
  const height = Math.min(size.height, (P.level * size.rise * Math.tan(under * DEG)) / 1.5);
  const r1 = (v: number): number => Math.round(v * 10) / 10;
  const cfg: ShelfConfig = { kind: 'shelf', x: r1(x), z: r1(z), yaw: Math.round(Math.atan2(ax, -az) * 1000) / 1000, height: r1(height), rise: size.rise, top: size.top, face: P.face * DEG, width: size.width, taper: P.taper };
  return { cfg, ax: Math.sin(cfg.yaw), az: -Math.cos(cfg.yaw), edge };
}

/**
 * Drops a rider onto a platform from `runIn` above it, moving at `speed` and braked to it,
 * steering down its axis.
 * `ok` if it rides away below `from` m along — 0.75 s on the snow there, or `past` reached —
 * without a bail. `touch`: where each touchdown was, [m along, m across]; `air`, if given, is
 * filled with the flight, [m along, m across, height] a tick.
 */
function dropIn(t: Terrain, site: Site<{ x: number; z: number; yaw: number }>, speed: number, from: number, past: number, air?: number[]): { ok: boolean; touch: [number, number][] } {
  const { cfg, ax, az } = site;
  const x0 = cfg.x - ax * P.runIn;
  const z0 = cfg.z - az * P.runIn;
  const r = createRiderState({ position: { x: x0, y: t.sample(x0, z0, contact).height + 0.05, z: z0 }, heading: Math.PI - cfg.yaw, speed });
  const touch: [number, number][] = [];
  let down = 0; // ticks on the snow below `from`
  for (let i = 0; i < 120 * 20; i++) {
    const s = (r.position.x - cfg.x) * ax + (r.position.z - cfg.z) * az;
    const w = -(r.position.x - cfg.x) * az + (r.position.z - cfg.z) * ax;
    const inp = neutralInput();
    const v = Math.hypot(r.velocity.x, r.velocity.y, r.velocity.z);
    const was = r.mode;
    if (r.mode === 'grounded') {
      // Aim at the axis 10 m ahead.
      const vh = Math.atan2(r.velocity.x, -r.velocity.z);
      const aim = Math.atan2(ax * 10 + az * w, -(az * 10 - ax * w));
      const err = Math.atan2(Math.sin(aim - vh), Math.cos(aim - vh));
      inp.lx = Math.max(-1, Math.min(1, err * 2.5));
      if (v > speed) {
        const scrub = Math.min(1, (v - speed) * 0.8);
        if (params.input.scheme > 0) inp.rx = scrub;
        else inp.lt = scrub;
      }
      down = s > from ? down + 1 : 0;
    } else {
      down = 0;
      if (s > 0) air?.push(s, w, r.position.y);
    }
    tick(r, inp, params, t, TICK_DT);
    if (was === 'airborne' && r.mode !== 'airborne' && s > 0) touch.push([s, w]);
    if (r.mode === 'bailed') return { ok: false, touch };
    if (down > 90 || s > past) return { ok: true, touch };
  }
  return { ok: false, touch };
}
const dropsClean = (t: Terrain, site: Site): boolean => dropIn(t, site, P.speed, site.edge, site.edge + P.landing).ok;

const N = MONTANA.nests;
type Nest = { take: Site<SideHitConfig>; table: TableConfig; from: number; to: number; side: number }; // the deck runs from `from` to `to` m along the kicker's axis, its middle `side` m across it
const shape = (o: Site<ShelfConfig | SideHitConfig>): Layout['features'][number] => ({ kind: 'shape', cfg: o.cfg, meta: { type: o.cfg.kind === 'shelf' ? 'drop' : 'sideHit', lip: o.edge } });

function nestAt(x: number, z: number): Nest | undefined {
  const K = N.kicker;
  // The kicker's run up to its lip (features.ts): placed as a platform that long would be.
  const lip = (K.height / (1 - Math.cos(K.angle * DEG))) * Math.sin(K.angle * DEG);
  const spot = siteAt(x, z, { width: K.width, rise: lip, top: 0, height: K.height }, N.landing);
  if (!spot) return undefined;
  const take: Site<SideHitConfig> = { ...spot, cfg: { kind: 'sideHit', x: spot.cfg.x, z: spot.cfg.z, yaw: spot.cfg.yaw, height: K.height, angle: K.angle * DEG, back: K.back, width: K.width, taper: K.taper } };
  const from = take.edge + N.gap;
  const to = from + N.length;
  // The flight off the takeoff with nothing under it yet.
  const air: number[] = [];
  if (!dropIn(createSlope(toSlopeConfig({ ...base, features: [shape(take)] }), baked), take, N.speed, to, to + 20, air).ok) return undefined;
  const at = from + N.aim * N.length;
  let y = NaN;
  let side = 0; // the lip doesn't throw dead along its axis on ground that also falls across it
  for (let i = 3; i < air.length && y !== y; i += 3) {
    const s0 = air[i - 3] ?? 0;
    const s1 = air[i] ?? 0;
    if (s0 > at || s1 <= at) continue;
    const f = (at - s0) / (s1 - s0);
    side = (air[i - 2] ?? 0) + ((air[i + 1] ?? 0) - (air[i - 2] ?? 0)) * f;
    y = (air[i - 1] ?? 0) + ((air[i + 2] ?? 0) - (air[i - 1] ?? 0)) * f;
  }
  if (y !== y) return undefined; // it comes down short of there
  const spotAt = (m: number): [number, number] => [take.cfg.x + take.ax * m - take.az * side, take.cfg.z + take.az * m + take.ax * side];
  const snow = (m: number): number => bare.sample(...spotAt(m), contact).height;
  const grade = Math.atan((snow(from) - snow(to)) / N.length) - N.tilt * DEG;
  const height = y - N.under - snow(at) - N.aim * N.length * Math.tan(grade);
  if (height < 0.5) return undefined;
  const r1 = (v: number): number => Math.round(v * 10) / 10;
  const table: TableConfig = { kind: 'table', x: r1(spotAt(from)[0]), z: r1(spotAt(from)[1]), yaw: take.cfg.yaw, height: r1(height), length: N.length, width: N.width, grade: Math.round(grade * 1000) / 1000, face: N.face * DEG };
  return { take, table, from, to, side };
}

const nests: Nest[] = [];
for (const [x, z] of N.at) {
  let best: Nest | undefined;
  let near = Infinity;
  for (let dx = -P.search; dx <= P.search; dx += 2) {
    for (let dz = -P.search; dz <= P.search; dz += 2) {
      if (dx * dx + dz * dz >= near) continue;
      const nest = nestAt(x + dx, z + dz);
      if (!nest) continue;
      best = nest;
      near = dx * dx + dz * dz;
    }
  }
  if (!best) throw new Error(`no clear spot for the nest at ${x}, ${z}`);
  nests.push(best);
  // Its run-in, its kicker, its deck and where the drop off the deck comes down: no platform near any of it.
  const { take, to } = best;
  for (let m = -P.runIn; m <= to + 18; m += 6) taken.push([take.cfg.x + take.ax * m, take.cfg.z + take.az * m]);
}

const rng = createRng(P.seed);
for (const f of P.fields) {
  let row = 0;
  for (let z = f.z[0]; z >= f.z[1]; z -= P.rows, row++) {
    for (let x = f.x[0] + (row % 2 ? P.cols / 2 : 0); x <= f.x[1]; x += P.cols) {
      const jx = (next(rng) * 2 - 1) * P.jitter;
      const jz = (next(rng) * 2 - 1) * P.jitter;
      const pick = Math.floor(next(rng) * P.sizes.length);
      // The nearest clear spot to the jittered one, the drawn size first and then the smaller ones.
      let best: Site | undefined;
      let near = Infinity;
      for (let k = pick; k >= 0 && !best; k--) {
        const size = P.sizes[k];
        for (let dx = -P.search; size && dx <= P.search; dx += 2) {
          for (let dz = -P.search; dz <= P.search; dz += 2) {
            if (dx * dx + dz * dz >= near) continue;
            const site = siteAt(x + jx + dx, z + jz + dz, size);
            if (!site) continue;
            best = site;
            near = dx * dx + dz * dz;
          }
        }
      }
      if (best) {
        sites.push(best);
        taken.push(mid(best));
      }
    }
  }
}
const placed = sites.length;
const build = (): Layout => ({
  ...base,
  features: [...nests.flatMap((n): Layout['features'] => [shape(n.take), { kind: 'shape', cfg: n.table, meta: { type: 'drop', lip: n.table.length } }]), ...sites.map(shape)],
});
let layout = build();
let terrain: Terrain = createSlope(toSlopeConfig(layout), baked);
// Until every platform left is one the rider drops clean: taking one out changes the ground only there.
for (;;) {
  const keep = sites.filter((s) => dropsClean(terrain, s));
  if (keep.length === sites.length) break;
  sites = keep;
  layout = build();
  terrain = createSlope(toSlopeConfig(layout), baked);
}

/**
 * Rides a line the way check.ts's `follow` does: steers at a point on the rounded path a little
 * ahead, and scrubs to `cruise` (LT on one stick, the right stick's skid on two).
 */
function ride(l: LineDef): { ok: boolean; how: string; top: number; along: number; length: number } {
  const pts = roundPath(path(l.points));
  const s = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) s[i] = (s[i - 1] ?? 0) + Math.hypot((pts[i]?.[0] ?? 0) - (pts[i - 1]?.[0] ?? 0), (pts[i]?.[1] ?? 0) - (pts[i - 1]?.[1] ?? 0));
  const length = s[pts.length - 1] ?? 0;
  const [x0, z0] = pts[0] ?? [0, 0];
  const [x1, z1] = pts[1] ?? [0, -1];
  // A line that starts part way down is joined moving, as it would be from above: in powder the
  // gentle ground doesn't get a rider going from a standstill.
  const r = createRiderState({ position: { x: x0, y: terrain.sample(x0, z0, contact).height + 0.05, z: z0 }, heading: Math.PI - Math.atan2(x1 - x0, -(z1 - z0)), speed: l.join ?? 0 });
  let ri = 0;
  let top = 0;
  let stopped = 0;
  for (let i = 0; i < 120 * 600; i++) {
    let best = Infinity;
    for (let j = Math.max(0, ri - 5); j < Math.min(pts.length, ri + 40); j++) {
      const d = ((pts[j]?.[0] ?? 0) - r.position.x) ** 2 + ((pts[j]?.[1] ?? 0) - r.position.z) ** 2;
      if (d < best) {
        best = d;
        ri = j;
      }
    }
    if ((s[ri] ?? 0) > length - 3) return { ok: true, how: 'rode', top, along: length, length };
    if (best > 30 * 30) return { ok: false, how: 'LOST', top, along: s[ri] ?? 0, length };
    const inp = neutralInput();
    const speed = Math.hypot(r.velocity.x, r.velocity.y, r.velocity.z);
    top = Math.max(top, speed);
    if (r.mode === 'grounded') {
      const flat = Math.hypot(r.velocity.x, r.velocity.z);
      const want = s[ri] + Math.max(8, flat * 0.7);
      let j = ri;
      while (j + 1 < pts.length && (s[j] ?? 0) < want) j++;
      const vh = Math.atan2(r.velocity.x, -r.velocity.z);
      const aim = Math.atan2((pts[j]?.[0] ?? 0) - r.position.x, -((pts[j]?.[1] ?? 0) - r.position.z));
      const err = Math.atan2(Math.sin(aim - vh), Math.cos(aim - vh));
      inp.lx = Math.max(-1, Math.min(1, err * 2.5));
      if (speed > l.cruise) {
        const scrub = Math.min(1, (speed - l.cruise) * 0.8);
        if (params.input.scheme > 0) inp.rx = scrub;
        else inp.lt = scrub;
      }
    }
    tick(r, inp, params, terrain, TICK_DT);
    if (process.env.TRACE === l.name && i % 60 === 0) console.log(`  ${(i / 120).toFixed(1)} s ${r.mode} ${r.position.x.toFixed(0)}, ${r.position.z.toFixed(0)} ${speed.toFixed(1)} m/s, path ${(s[ri] ?? 0).toFixed(0)} m, off ${Math.sqrt(best).toFixed(1)} m`);
    if (r.mode === 'bailed') return { ok: false, how: 'BAIL', top, along: s[ri] ?? 0, length };
    stopped = speed < 0.3 ? stopped + 1 : 0;
    if (stopped > 240) {
      // Run out of hill: stopped on ground too flat to glide in powder is the line's natural end;
      // anywhere steeper something held it (a tree it rode into slowly, a hollow).
      terrain.sample(r.position.x, r.position.z, contact);
      const flat = Math.acos(Math.min(1, contact.normal.y)) < Math.atan(params.ground.friction * params.powder.friction) + RUNOUT;
      return { ok: flat, how: flat ? 'ran out' : 'STOPPED', top, along: s[ri] ?? 0, length };
    }
  }
  return { ok: false, how: 'TIMEOUT', top, along: s[ri] ?? 0, length };
}

let failures = 0;
for (const l of MONTANA.lines) {
  const got = ride(l);
  if (!got.ok) failures++;
  const [ax, az] = l.points[0] ?? [0, 0];
  const [bx, bz] = l.points[l.points.length - 1] ?? [0, 0];
  const fall = terrain.sample(ax, az, contact).height - terrain.sample(bx, bz, contact).height;
  console.log(`${l.name}: ${got.how} ${got.along.toFixed(0)} of ${got.length.toFixed(0)} m, ${fall.toFixed(0)} m down, top ${got.top.toFixed(1)} m/s (${(got.top * 3.6).toFixed(0)} km/h), cruise ${l.cruise}`);
}
for (const n of nests) {
  const t = n.table;
  console.log(`nest at ${n.take.cfg.x}, ${n.take.cfg.z}: deck ${t.length} × ${t.width} m, ${t.height} m up at its near end, ${(t.height + t.length * Math.tan(t.grade)).toFixed(1)} m at the far one`);
  for (const v of [N.speed - 1, N.speed, N.speed + 1]) {
    const got = dropIn(terrain, n.take, v, n.to, n.to + 25);
    const on = got.touch.some(([m, w]) => m >= n.from && m <= n.to && Math.abs(w - n.side) <= t.width / 2);
    console.log(`  at ${v} m/s: ${got.ok ? 'rode away' : 'BAIL'}, ${on ? 'on the deck' : 'missed the deck'}; touchdowns ${got.touch.map(([m]) => m.toFixed(1)).join(', ')} m along (deck ${n.from.toFixed(1)}–${n.to.toFixed(1)})`);
    if (v === N.speed && !(got.ok && on)) failures++;
  }
}
console.log(`${sites.length} platforms (${placed} sites clear of rock, trees and lines; ${placed - sites.length} the rider didn't drop clean)`);
console.log(`grade ${((field.pitch * 180) / Math.PI).toFixed(1)}° mean, drop ${drop.toFixed(0)} m, ${terrain.obstacles?.trees ?? 0} trees on it`);
console.log(failures ? `${failures} failed` : 'all passed');
if (failures) process.exitCode = 1;

writeFileSync(new URL('../parks/montana.json', import.meta.url), JSON.stringify(layout, null, 1) + '\n');
