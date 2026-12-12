/**
 * Laax: `node scripts/build-laax.ts` writes parks/laax.json (?park=laax), on real ground —
 * parks/ground/laax.json, the slope south of the Crap Sogn Gion top station (scripts/import-dem.ts).
 *
 * Past the park's edges the rider rides on, over parks/ground/laax-around.json: 1.6 × 1.75 km of
 * the real mountain at 4 m, among its real trees and lifts (parks/trees/, parks/lifts/), which are solid.
 *
 * The ground is left as it is. Beside the superpipe's trench (x ≈ −135, the top 150 m) the park's
 * jump line is shaped into the hill: four tables down the fall line, each a near-flat deck about
 * 40 m long ending in a ~30° landing some 17 m high. Each deck gets a kit kicker whose own
 * landing runs out onto the table's. The meadow beside it has no shaping; its corners are kit
 * kickers too. The check bot rides both lines.
 *
 * Every number is in LAAX below.
 */
import { writeFileSync } from 'node:fs';
import { GEN } from '../src/gen/config.ts';
import type { Size } from '../src/gen/kit.ts';
import { group, redesign } from '../src/gen/lines.ts';
import { checkLines, failed } from '../src/park/check.ts';
import { toSlopeConfig, type FeatureSpec, type Layout, type LineSpec } from '../src/park/layout.ts';
import { buildField, type FieldConfig } from '../src/sim/heightfield.ts';
import { params } from '../src/sim/params.ts';
import { createContact, createSlope, type Terrain } from '../src/sim/terrain.ts';
import { loadGround } from './load-ground.ts';

const RAD = Math.PI / 180;

/** A feature on a line: between path points `at` and `at + 1`, `from` m past `at`, facing along that piece. */
type Spot = { at: number; from: number; size: Size; kind?: 'kicker' | 'corner' | 'booter'; inputs?: Record<string, number> };
type LineDef = { name: string; points: [number, number][]; spots: Spot[] };

const LAAX = {
  ground: { name: 'laax', checksum: '087ab10c168b2a87' }, // parks/ground/laax.json; the import prints the checksum
  around: { name: 'laax-around', checksum: '5bb0e6a6007bb92b' }, // the mountain round the park, ridden past its edges
  trees: { name: 'laax', checksum: 'd25074050e7d4b4c' }, // parks/trees/laax.json, solid; scripts/import-scenery.ts prints the checksum
  lifts: { name: 'laax', checksum: 'a5e8c0a2613f32dd' }, // parks/lifts/laax.json, pylons and stations solid; scripts/import-lifts.ts
  length: 1340, // m down the fall line: the park's 700 on its own ground file, the backcountry below on `around`
  width: 480, // m across: the ground file's whole width, so the backcountry glade's right bend is in it
  cell: 1, // m between heightfield nodes
  cruise: 17, // m/s the bot holds between features
  lines: [
    {
      name: 'tables',
      // Starts 175 m down. Above that the hill falls 40–70° left, toward the pipe, so a rider
      // dropping in from the top drifts off the tables. From here, hands off, the ground runs
      // straight at the first booter and arrives inside its speed window (11–13 m/s) unbraked.
      points: [
        [-74, -175],
        [-75, -215],
        [-75, -640],
      ],
      // A kicker on each table, about 25 m up its deck, with its own deck and landing built over
      // the rest of it. Ridden too fast, the air carries on past that landing onto the table's own
      // ~30° landing below, so between them the landing is long. (Booters, a takeoff only, stood
      // at the deck's edge and sent a fast rider over the table's landing onto the next deck.)
      spots: [
        { at: 1, from: 32, size: 'M' }, // set forward from 13: from there every air came down on the flat deck short of the table's landing
        { at: 1, from: 113, size: 'M' },
        { at: 1, from: 205, size: 'M' },
        { at: 1, from: 313, size: 'M' },
      ],
    },
    {
      // The open meadow right of the tables: no shaping, gentle rolls. Traversed, back and forth,
      // with a corner (a kicker facing across the hill, level across) on each leg.
      name: 'meadow',
      // The ground here falls ~30° right of −Z, so a leg 'right' runs ~65° and one 'left' ~−20°:
      // each about 45° off the real fall line.
      points: [
        [-10, -5],
        [0, -30], // drop in
        [91, -72], // right
        [100, -95], // turn
        [62, -198], // left
        [60, -220], // turn
        [151, -262], // right
        [158, -285], // turn
        [127, -401], // left
        [120, -440],
      ],
      spots: [
        { at: 1, from: 55, size: 'M', kind: 'corner' },
        { at: 3, from: 60, size: 'M', kind: 'corner' },
        { at: 5, from: 55, size: 'M', kind: 'corner' },
        { at: 7, from: 60, size: 'M', kind: 'corner' },
      ],
    },
    {
      // Off the bottom of the tables into the mountain below the park: two booters on its own
      // rolls, then down a real glade (trees 4–8 m either side) with small kickers where it is
      // gentle — size follows pitch — and out onto the flat at its foot. docs/backcountry-reference.md.
      name: 'backcountry',
      points: [
        [-75, -590], // on the last table's landing
        [-80, -650],
        [-79, -675], // lined up, 25 m out, on the bank's edge
        [-24, -714], // over it, ~55° right: it falls that way, 30–35°
        [-10, -745],
        [85, -820], // lined up, 50 m out, on a bench above a roll to 33°
        [100, -890],
        [97, -905], // landed: cut right along the top of the trees
        [120, -909],
        [150, -911],
        [152, -931], // down through the one gap in their band, 4–6 m either side
        [164, -951],
        [183, -971],
        [193, -981],
        [197, -991],
        [205, -1001],
        [207, -1011],
        [209, -1031],
        [209, -1041],
        [207, -1051], // the glade
        [207, -1121],
        [200, -1131],
        [190, -1141],
        [189, -1171],
        [182, -1191],
        [152, -1251],
        [152, -1281],
        [155, -1291],
        [155, -1320], // the flat at its foot
      ],
      spots: [
        { at: 2, from: 28, size: 'L', kind: 'booter', inputs: { height: 2.5 } },
        { at: 5, from: 50, size: 'L', kind: 'booter', inputs: { height: 2.5 } },
        { at: 19, from: 24, size: 'S' },
        { at: 24, from: 10, size: 'M' },
      ],
    },
  ] as LineDef[],
};

loadGround();
const contact = createContact();
const field: FieldConfig = {
  pitch: 0, // set below from the ground's own drop
  width: LAAX.width,
  length: LAAX.length,
  cell: LAAX.cell,
  bankWidth: 1,
  bankHeight: 0,
  noise: { seed: 0, amp: 0, wavelength: 80, octaves: 1 },
  patches: [],
  dem: LAAX.ground,
  around: LAAX.around,
  trees: LAAX.trees,
  lifts: LAAX.lifts,
};
// The nominal grade, for anything that asks the ground for one: its mean down the middle.
const plain = createSlope({ length: LAAX.length, width: LAAX.width, pitch: 0, field }, buildField(field));
const drop = plain.sample(0, 0, contact).height - plain.sample(0, -LAAX.length, contact).height;
field.pitch = Math.atan(drop / LAAX.length);
const baked = buildField(field);

const ground = { length: LAAX.length, width: LAAX.width, pitch: field.pitch, field };
const first = LAAX.lines[0]?.points[0] ?? [0, 0];
const spawn = { x: first[0], z: first[1], heading: Math.PI };
const layoutOf = (features: FeatureSpec[], lines: LineSpec[]): Layout => ({ version: 1, name: 'laax', ground, spawn, features, lines, links: [] });
const terrainOf = (features: FeatureSpec[]): Terrain => createSlope(toSlopeConfig(layoutOf(features, [])), baked);
const bare = terrainOf([]);

const features: FeatureSpec[] = [];
function build(l: LineDef): number[] {
  const out: number[] = [];
  for (const s of l.spots) {
    const p = l.points[s.at] ?? [0, 0];
    const q = l.points[s.at + 1] ?? [0, 0];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ux = (q[0] - p[0]) / len;
    const uz = (q[1] - p[1]) / len;
    const place = { x: p[0] + ux * s.from, z: p[1] + uz * s.from, yaw: Math.atan2(ux, -uz) }; // yaw: off the fall line (−Z) toward +X
    const speed = GEN.kicker.sizes[s.size].speed;
    // A corner turns itself off the fall line by its `turn` and `left` inputs: given here so it
    // faces its leg, and so the editor re-solves it facing the same way.
    const inputs: Record<string, number> = { ...(s.inputs ?? {}) };
    if (s.kind === 'corner') {
      const n = bare.sample(place.x, place.z, contact).normal;
      const off = (place.yaw - Math.atan2(n.x, -n.z)) / RAD;
      inputs.turn = Math.abs(off);
      inputs.left = off < 0 ? 1 : 0;
    }
    const parts = redesign({ kind: s.kind ?? 'kicker', place, size: s.size, speed: [speed[0] ?? 0, speed[1] ?? 99], inputs }, bare, GEN, params);
    if (parts.length === 0) throw new Error(`line ${l.name}: the kit built nothing at ${place.x.toFixed(0)}, ${place.z.toFixed(0)}`);
    group(parts, features.length);
    out.push(features.length);
    features.push(...parts);
  }
  return out;
}
const path = (pts: [number, number][]): [number, number, number][] => pts.map(([x, z]) => [x, z, 0]);
const lines: LineSpec[] = LAAX.lines.map((l) => ({ name: l.name, features: build(l), speed: [], path: path(l.points) }));

const layout = layoutOf(features, lines);
const checks = checkLines(layout, terrainOf(features), params, { follow: true, brake: true, cruise: LAAX.cruise, drop: 0.05 });
let failures = 0;
checks.forEach((got, li) => {
  const line = lines[li];
  if (!line) return;
  console.log(line.name);
  got.features.forEach((c, i) => {
    line.speed[i] = Math.round(c.at * 100) / 100;
    if (failed(c)) failures++;
    const yaw = ((features[c.feature]?.cfg as { yaw?: number }).yaw ?? 0) / RAD;
    console.log(`  ${c.type} ${features[c.feature]?.meta?.size ?? ''} at z ${c.z.toFixed(0)} facing ${yaw.toFixed(0)}°: ${c.at.toFixed(1)} m/s (${(c.at * 3.6).toFixed(0)} km/h, design ${c.design.join('–')}) ${c.ok ? 'ok' : 'OUT'}, ${c.how}`);
  });
  if (got.features.length < line.features.length) {
    failures++;
    console.log(`  stopped after ${got.features.length} of ${line.features.length}`);
  }
});
console.log(`grade ${(field.pitch / RAD).toFixed(1)}° mean, drop ${drop.toFixed(0)} m · ${features.length} parts`);
console.log(failures ? `${failures} failed` : 'all passed');
if (failures) process.exitCode = 1;

writeFileSync(new URL('../parks/laax.json', import.meta.url), JSON.stringify(layout, null, 1) + '\n');
