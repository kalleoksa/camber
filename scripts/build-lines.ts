/**
 * The lines test park: `node scripts/build-lines.ts` writes parks/lines.json (?park=lines).
 * Two designed lines on a plain 15° hill, each cut into the ground as a trail (heightfield.ts
 * `trails`): level across, following the hill along itself, so a rider traverses and turns instead
 * of only riding the fall line. Every kicker is turned to its line's heading where it stands.
 *
 * Line A starts left of centre and traverses left, turns back right through a switchback, crosses
 * line B in the middle of the hill and finishes out to the right; line B is its mirror. Where they
 * cross, both trails are at the same height, so a rider can switch: the two switched lines (A's top
 * half into B's bottom half, and back) are checked as lines of their own.
 *
 * Every number is in LINES below. The check bot rides each line along its path (check.ts `follow`).
 */
import { writeFileSync } from 'node:fs';
import { GEN } from '../src/gen/config.ts';
import type { Size } from '../src/gen/kit.ts';
import { group, redesign } from '../src/gen/lines.ts';
import { checkLines, failed } from '../src/park/check.ts';
import { toSlopeConfig, type FeatureSpec, type Layout, type LineSpec } from '../src/park/layout.ts';
import { buildField, type FieldConfig } from '../src/sim/heightfield.ts';
import { params } from '../src/sim/params.ts';
import { createSlope, type Terrain } from '../src/sim/terrain.ts';

const RAD = Math.PI / 180;

/** A kicker on a line: between path points `at` and `at + 1`, `from` m past `at`, facing along that piece. */
type Spot = { at: number; from: number; size: Size };
type LineDef = { name: string; points: [number, number][]; spots: Spot[] };

const LINES = {
  length: 420, // m down the hill
  width: 320, // m across
  pitch: 15, // ° of the hill
  cell: 1, // m between heightfield nodes
  bank: { width: 70, height: 26 }, // the zone's sides
  noise: { amp: 1.2, wavelength: 80, octaves: 3 },
  trail: { halfWidth: 8, skirt: 10, smooth: 24 }, // m: flat either side of the path, ease back to the hill, averaging along it
  cruise: 17, // m/s the bot holds between features
  // Line A, top to bottom: [x, z]. Straight where a kicker stands (run-in, deck and landing on one
  // heading), rounded between. Line B is A mirrored across x = 0; they cross at CROSS.
  a: {
    name: 'A',
    points: [
      [-6, -2], // drop in down the fall line, for speed
      [-8, -40],
      [-22, -62], // traverse left, ~55° off the fall line
      [-84, -105],
      [-96, -124], // switchback
      [-92, -146],
      [-78, -162], // back right, ~40° off
      [-42, -205],
      [-14, -240], // in toward the crossing
      [0, -262],
      [14, -284], // out of it
      [30, -306], // out right, ~50° off
      [72, -341],
      [88, -356],
    ],
    spots: [
      { at: 2, from: 18, size: 'M' },
      { at: 6, from: 10, size: 'M' },
      { at: 11, from: 6, size: 'M' },
    ],
  } as LineDef,
};
const CROSS = 9; // index of the crossing point in both lines

const mirror = (l: LineDef, name: string): LineDef => ({ name, points: l.points.map(([x, z]) => [-x, z]), spots: l.spots });
const A = LINES.a;
const B = mirror(A, 'B');

function field(): FieldConfig {
  const L = LINES;
  return {
    pitch: L.pitch * RAD,
    width: L.width,
    length: L.length,
    cell: L.cell,
    bankWidth: L.bank.width,
    bankHeight: L.bank.height,
    noise: { seed: 5, ...L.noise },
    patches: [],
    trails: [A, B].map((l) => ({ points: l.points, ...L.trail })),
  };
}

const f = field();
const baked = buildField(f);
const ground = { length: LINES.length, width: LINES.width, pitch: f.pitch, field: f };
const spawn = { x: A.points[0]?.[0] ?? 0, z: A.points[0]?.[1] ?? 0, heading: Math.PI };
const layoutOf = (features: FeatureSpec[], lines: LineSpec[]): Layout => ({ version: 1, name: 'lines', about: { title: 'Lines', line: 'Two trails that traverse and cross on a plain 15° hill', group: 'test' }, ground, spawn, features, lines, links: [] });
const terrainOf = (features: FeatureSpec[]): Terrain => createSlope(toSlopeConfig(layoutOf(features, [])), baked);
const bare = terrainOf([]);

const features: FeatureSpec[] = [];
/** Builds a line's kickers onto `features`; returns their indices in riding order. */
function build(l: LineDef): number[] {
  const out: number[] = [];
  for (const s of l.spots) {
    const p = l.points[s.at] ?? [0, 0];
    const q = l.points[s.at + 1] ?? [0, 0];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ux = (q[0] - p[0]) / len;
    const uz = (q[1] - p[1]) / len;
    // yaw: off the fall line (−Z) toward +X.
    const yaw = Math.atan2(ux, -uz);
    const x = p[0] + ux * s.from;
    const z = p[1] + uz * s.from;
    const speed = GEN.kicker.sizes[s.size].speed;
    const parts = redesign({ kind: 'kicker', place: { x, z, yaw }, size: s.size, speed: [speed[0] ?? 0, speed[1] ?? 99], inputs: {} }, bare, GEN, params);
    if (parts.length === 0) throw new Error(`line ${l.name}: the kit built nothing at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    group(parts, features.length);
    out.push(features.length);
    features.push(...parts);
  }
  return out;
}
const aFeatures = build(A);
const bFeatures = build(B);

// The lip of each kicker, by the point it is built after: which half of a line it is on.
const before = (l: LineDef, ids: number[]): number[] => ids.filter((_, i) => (l.spots[i]?.at ?? 0) < CROSS);
const after = (l: LineDef, ids: number[]): number[] => ids.filter((_, i) => (l.spots[i]?.at ?? 0) >= CROSS);
const path = (pts: [number, number][]): [number, number, number][] => pts.map(([x, z]) => [x, z, 0]);
const lines: LineSpec[] = [
  { name: 'A', features: aFeatures, speed: [], path: path(A.points) },
  { name: 'B', features: bFeatures, speed: [], path: path(B.points) },
  // Switching at the crossing: one line's top half, the other's bottom half.
  { name: 'A into B', features: [...before(A, aFeatures), ...after(B, bFeatures)], speed: [], path: path([...A.points.slice(0, CROSS + 1), ...B.points.slice(CROSS + 1)]) },
  { name: 'B into A', features: [...before(B, bFeatures), ...after(A, aFeatures)], speed: [], path: path([...B.points.slice(0, CROSS + 1), ...A.points.slice(CROSS + 1)]) },
];

const layout = layoutOf(features, lines);
const checks = checkLines(layout, terrainOf(features), params, { follow: true, brake: true, cruise: LINES.cruise, drop: 0.05 });
let failures = 0;
checks.forEach((got, li) => {
  const line = lines[li];
  if (!line) return;
  console.log(line.name);
  got.features.forEach((c, i) => {
    line.speed[i] = Math.round(c.at * 100) / 100;
    if (failed(c)) failures++;
    const yaw = ((features[c.feature]?.cfg as { yaw?: number }).yaw ?? 0) / RAD;
    console.log(`  ${c.type} ${features[c.feature]?.meta?.size ?? ''} facing ${yaw.toFixed(0)}°: ${c.at.toFixed(1)} m/s (${(c.at * 3.6).toFixed(0)} km/h, design ${c.design.join('–')}) ${c.ok ? 'ok' : 'OUT'}, ${c.how}`);
  });
  if (got.features.length < line.features.length) {
    failures++;
    console.log(`  stopped after ${got.features.length} of ${line.features.length}`);
  }
});
console.log(`${features.length} parts`);
console.log(failures ? `${failures} failed` : 'all passed');
if (failures) process.exitCode = 1;

writeFileSync(new URL('../parks/lines.json', import.meta.url), JSON.stringify(layout, null, 1) + '\n');
