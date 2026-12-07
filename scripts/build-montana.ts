/**
 * Montana Bowl: `node scripts/build-montana.ts` writes parks/montana.json (?park=montana), a
 * backcountry zone on real ground — parks/ground/montana.json, the north face of the ridge that
 * closes Montana Bowl on its south side, on Mount Mackenzie just outside Revelstoke Mountain
 * Resort's south boundary (scripts/import-dem.ts montana), among its trees
 * (parks/trees/montana.json, scripts/import-scenery.ts montana — thinned there, on the guess that
 * the venue was gladed after the survey). A freeride contest has been held on this face since
 * 2024; the resort's closure map for it is how the face was found.
 *
 * Nothing is built: the contest's kickers and platforms aren't in any survey, and the survey
 * (August 2021) is older than the venue. All of it is untracked powder (`untracked`). The ridge
 * runs across the zone, its crest 130–200 m below the top edge on the west side and in the
 * middle, rising to the top edge on the right (east):
 * - the west side (x −700 … −280): 110–170 m of face at 35–46°, onto flats at its foot. From
 *   x −450 east a cliff band crosses it part way down, 7–30 m high: no way round it there but over;
 * - the middle (x −280 … 300): a headwall, up to 85 m of rock at 55–75° straight under the crest,
 *   broken once, by a gully at x ≈ 50. Under the wall, 34–40° to the flats;
 * - east of it (x 300 … 650), above the trees and outside the contest's venue: an open bowl at
 *   28–40° from a crest 100 m higher, onto a bench.
 *
 * The lines are where the check bot rides, not marked runs: each drops in off the crest and keeps
 * 2.4 m clear of every tree's solid cone and off rock (src/sim/rock.ts), which can't be ridden.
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
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope, type Terrain } from '../src/sim/terrain.ts';
import { loadGround } from './load-ground.ts';

const RUNOUT = (3 * Math.PI) / 180; // rad over the powder's glide angle still counted as run out

type LineDef = { name: string; cruise: number; join?: number; points: [number, number][] };

const MONTANA = {
  ground: { name: 'montana', checksum: 'c5b813d3ad5e665c' }, // parks/ground/montana.json; the import prints the checksum
  around: { name: 'montana-around', checksum: 'b9b3553022397c93' }, // the bowl and the ridges round the zone, at 8 m
  trees: { name: 'montana', checksum: '2552d5a13b4231cc' }, // parks/trees/montana.json, solid
  length: 560, // m down the frame: the back of the ridge, its crest, the face, the flats under it
  width: 1400, // m along the ridge
  cell: 2, // m between heightfield nodes: the source's own, as nothing is built
  // Each routed on the 2 m grid, off rock and through the trees' gaps, a point every 16 m.
  lines: [
    {
      // The west side where its cliff band is thinnest: off the crest, past the band's west end.
      name: 'west',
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
        [-664, -332], [-654, -342], [-652, -352], [-659, -362], [-660, -372], [-652, -382], [-646, -392], [-646, -402],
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
      name: 'east',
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
// A March afternoon, when the contest is held: the sun low in the west-south-west (bearing ~255°),
// along the ridge from the left looking down, so this north face is lit at a grazing angle and
// every roll and cliff throws a shadow. (Before noon the ridge itself shades the face.)
const SUN_BEARING = 255; // °
const light = { golden: 1, sunElevation: 0.2, sunAzimuth: ((SUN_BEARING - 345) * Math.PI) / 180, exposure: 0.7, treeSnow: 0.9 };
const layout: Layout = { version: 1, name: 'montana', ground, spawn, features: [], lines, links: [], light };
const terrain: Terrain = createSlope(toSlopeConfig(layout), baked);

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
console.log(`grade ${((field.pitch * 180) / Math.PI).toFixed(1)}° mean, drop ${drop.toFixed(0)} m, ${terrain.obstacles?.trees ?? 0} trees on it`);
console.log(failures ? `${failures} failed` : 'all passed');
if (failures) process.exitCode = 1;

writeFileSync(new URL('../parks/montana.json', import.meta.url), JSON.stringify(layout, null, 1) + '\n');
