/**
 * Marushka: `node scripts/build-marushka.ts` writes parks/marushka.json (?park=marushka), a
 * big-mountain zone on real ground — parks/ground/marushka.json, a 1,355 m top in the north-east
 * Tordrillo Mountains of Alaska as its snow lay on 28 March 2017 (scripts/arcticdem-tiles.py, then
 * scripts/import-dem.ts marushka). How it was found and what the data holds: docs/plan.md §15.
 *
 * Nothing is built: no kit, no trails, no trees (it stands above them). All of it is untracked
 * powder (`untracked`). The zone crosses the mountain's north ridge:
 * - the ridge lies about 940 m down the zone, falling from the top (to the right) toward the north;
 * - beyond it, the north-east fan: 700 m of fall over a kilometre, 35° on average, in ribs 4–5 m
 *   high and 55–100 m apart that spread from the ridge like a hand;
 * - on the near side, the west and north-west faces, shorter and as steep — a guide's account of
 *   a run here gives 300 m at 40°.
 *
 * The lines are where the check bot rides, not marked runs: each drops off the ridge and follows a
 * fall line. The bot brakes to `cruise` the whole way, as a rider would on 40°, and passes a line
 * it gets to the end of without bailing, or that it rides until the ground is too flat to glide in
 * powder (`RUNOUT`).
 *
 * Every number is in MARUSHKA below.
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

// Built and checked with the snow holding the board over any rollover (`air.holdG` 0), as the
// check bot rides (src/park/check.ts): under the float this build comes out a different park.
// Until it is sized again on purpose.
params.air.holdG = 0;

const RUNOUT = (3 * Math.PI) / 180; // rad over the powder's glide angle still counted as run out

type LineDef = { name: string; cruise: number; join?: number; points: [number, number][] };

const MARUSHKA = {
  ground: { name: 'marushka', checksum: 'aa6fda439d5df63e' }, // parks/ground/marushka.json; the import prints the checksum
  around: { name: 'marushka-around', checksum: '3b626614ae60b90f' }, // the valleys and the next ridges, at 8 m
  length: 2100, // m along the zone: the west face's foot, over the ridge, to the fan's foot
  width: 1700, // m across: the top's south shoulder to the north ridge's end
  cell: 2, // m between heightfield nodes: the source's own, as nothing is built
  // Where snow gives way to rock here: 62–72°, not the rule's 50–60° (`params.rock`). This is
  // coastal Alaska, where snow holds on walls a continental range sheds it from — a spine is that
  // snow. Under the rule's line a rib's sides and its fin's edge are rock on the upper fan, and a
  // rider who slips off a crest crashes on what is, there, the steepest snow on the hill.
  // `scour: 0`: the rule also shows rock sooner on a rib or an edge, as wind-scoured — true of a
  // dry range, and the opposite of a spine, which is snow built up on a rib. With fins 3 m tall
  // their edges were rock in specks by that alone, and the bot crashed on one 250 m down a crest.
  // (58–68° held 3 m fins. With fins of 7 m, a trough line that crosses one crashes on its side
  // at that; at 62–72° all four lines ride.)
  rock: { from: 62, to: 72, scour: 0 },
  lines: [
    {
      // Off the ridge's middle and down the fan: 680 m of fall in 970 m, 35° on average and 49° at
      // its steepest, in the trough between two ribs (a fall line finds the troughs; the ribs'
      // crests either side are a rider's to take).
      name: 'north-east fan',
      cruise: 14, // m/s: braked to it the whole way, as on any 40°
      points: [
        [0, -1012], // the ridge's crest
        [0, -1030], [-2, -1078], [10, -1124], [25, -1170], [27, -1218], [24, -1264], [14, -1311], [-6, -1354],
        [-15, -1401], [-28, -1447], [-38, -1494], [-41, -1541], [-47, -1589], [-60, -1635], [-75, -1681], [-95, -1724],
        [-123, -1763], [-149, -1802], [-177, -1841], [-196, -1885], [-218, -1927],
      ],
    },
    {
      // The fan nearer the top: the longest way down, 690 m of fall in 1.2 km, to the valley floor.
      name: 'fan under the top',
      cruise: 14,
      points: [
        [140, -960],
        [150, -975], [187, -1005], [202, -1050], [228, -1090], [241, -1136], [257, -1181], [271, -1227], [286, -1272],
        [303, -1317], [318, -1362], [339, -1406], [357, -1450], [374, -1495], [394, -1538], [417, -1581], [438, -1623],
        [466, -1662], [475, -1709], [468, -1756], [462, -1803], [469, -1851], [454, -1896], [430, -1937], [404, -1978],
        [371, -2012], [340, -2048],
      ],
    },
    {
      // The other side of the ridge: north-west, 330 m of fall in 560 m onto a bench — a guide's
      // account of a run here on 20 March 2022 gives "1,000 ft at 40°". Their party was set down
      // at 203, −849 (their photos' GPS); the fall line from there crosses a 63° step 100 m down,
      // which is rock by the game's rule (`rock.from`), so this one starts 55 m nearer the top,
      // where the way down stays under 47°.
      name: 'north-west run',
      cruise: 14,
      points: [
        [224, -790], // just over the edge: the top itself is level, and a rider set down on it in powder stays there
        [216, -781], [210, -758], [176, -728], [130, -717], [86, -700], [38, -694], [-7, -679], [-52, -662],
        [-90, -634], [-135, -618], [-181, -605], [-227, -590], [-246, -575],
      ],
    },
    {
      // Down a rib's crest, along its fin: the biggest rib under the top, 10 m out of the face
      // where this joins it. Not a fall line — the snow falls away to both sides — so it is here
      // to show a fin's edge can be held and is snow all the way, not rock.
      name: 'down a fin',
      cruise: 12,
      points: [
        [310, -1253], [318, -1276], [325, -1300], [336, -1323], [346, -1345], [354, -1368], [363, -1390], [374, -1412],
        [384, -1434], [394, -1457], [408, -1477], [413, -1501], [424, -1522], [440, -1541], [446, -1576], [461, -1598],
        [464, -1633], [470, -1660], [472, -1685], [468, -1706],
      ],
    },
  ] as LineDef[],
};

loadGround();
const contact = createContact();
const field: FieldConfig = {
  pitch: 0, // set below from the ground's own drop
  width: MARUSHKA.width,
  length: MARUSHKA.length,
  cell: MARUSHKA.cell,
  bankWidth: 1,
  bankHeight: 0,
  noise: { seed: 0, amp: 0, wavelength: 80, octaves: 1 },
  patches: [],
  dem: MARUSHKA.ground,
  around: MARUSHKA.around,
  untracked: true,
  rock: MARUSHKA.rock,
};
// The nominal grade, for anything that asks the ground for one: its mean down the middle.
const plain = createSlope({ length: MARUSHKA.length, width: MARUSHKA.width, pitch: 0, field }, buildField(field));
const drop = plain.sample(0, 0, contact).height - plain.sample(0, -MARUSHKA.length, contact).height;
field.pitch = Math.atan(drop / MARUSHKA.length);
const baked = buildField(field);

const ground = { length: MARUSHKA.length, width: MARUSHKA.width, pitch: field.pitch, field };
const first = MARUSHKA.lines[0]?.points ?? [];
const [sx, sz] = first[0] ?? [0, 0];
const [nx, nz] = first[1] ?? [0, -1];
const spawn = { x: sx, z: sz, heading: Math.PI - Math.atan2(nx - sx, -(nz - sz)) }; // on the ridge, facing down the first line
const path = (pts: [number, number][]): [number, number, number][] => pts.map(([x, z]) => [x, z, 0]);
const lines: LineSpec[] = MARUSHKA.lines.map((l) => ({ name: l.name, features: [], speed: [], path: path(l.points) }));
// A late-March morning: the sun in the east-south-east (bearing ~120°, three hours up), across
// the north-east fan from a rider's right, so every rib is lit on one side and throws a shadow
// down the other. (The photos of the place are evening ones, from the north-west side, which is
// the lit one then; in the evening the fan is all shade and its ribs don't read.)
const SUN_BEARING = 120; // °
const light = { golden: 0, sunny: 1, sunElevation: 0.3, sunAzimuth: ((SUN_BEARING - 60) * Math.PI) / 180, exposure: 0.75 };
const layout: Layout = { version: 1, name: 'marushka', about: { title: 'Marushka', line: "Big mountain on real ground: spines off a 1,355 m top in Alaska's Tordrillo Mountains", group: 'mountain' }, ground, spawn, features: [], lines, links: [], light };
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
        // Thrown side to side a few times a second: a skid held to one side turns the rider (ground.skidTurn).
        if (params.input.scheme > 0) inp.rx = ((i >> 4) & 1) === 0 ? scrub : -scrub;
        else inp.lt = scrub;
      }
    }
    const was = r.mode;
    tick(r, inp, params, terrain, TICK_DT);
    if (process.env.TRACE === l.name && i % 60 === 0) console.log(`  ${(i / 120).toFixed(1)} s ${r.mode} ${r.position.x.toFixed(0)}, ${r.position.z.toFixed(0)} ${speed.toFixed(1)} m/s, path ${(s[ri] ?? 0).toFixed(0)} m, off ${Math.sqrt(best).toFixed(1)} m`);
    // On the snow the only crash is rock under the board (rock.ts); out of the air, a landing.
    if (r.mode === 'bailed') return { ok: false, how: `BAIL (${was === 'airborne' ? 'a landing' : 'rock'} at ${r.position.x.toFixed(0)}, ${r.position.z.toFixed(0)})`, top, along: s[ri] ?? 0, length };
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
for (const l of MARUSHKA.lines) {
  const got = ride(l);
  if (!got.ok) failures++;
  const [ax, az] = l.points[0] ?? [0, 0];
  const [bx, bz] = l.points[l.points.length - 1] ?? [0, 0];
  const fall = terrain.sample(ax, az, contact).height - terrain.sample(bx, bz, contact).height;
  console.log(`${l.name}: ${got.how} ${got.along.toFixed(0)} of ${got.length.toFixed(0)} m, ${fall.toFixed(0)} m down, top ${got.top.toFixed(1)} m/s (${(got.top * 3.6).toFixed(0)} km/h), cruise ${l.cruise}`);
}
console.log(`grade ${((field.pitch * 180) / Math.PI).toFixed(1)}° mean, drop ${drop.toFixed(0)} m`);
console.log(failures ? `${failures} failed` : 'all passed');
if (failures) process.exitCode = 1;

writeFileSync(new URL('../parks/marushka.json', import.meta.url), JSON.stringify(layout, null, 1) + '\n');
