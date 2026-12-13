/**
 * A site's lifts from OpenStreetMap, where there is no survey of them to read (scripts/import-lifts.ts
 * reads swisstopo's): `node scripts/import-osm-lifts.ts mielakka` writes parks/lifts/mielakka.json
 * from the lift ways in parks/reference/mielakka.json (scripts/import-osm.ts) and the site's own
 * ground (parks/ground/).
 *
 * A way's ends are its stations and the vertices between them its pylons: Mielakka's T-bars are
 * drawn that way, every vertex between the ends a node tagged aerialway=pylon. How tall a pylon
 * stands and how big a station is go by the kind of lift (KINDS) — typical sizes, not measured.
 *
 * © OpenStreetMap contributors, ODbL.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { addDem, demField, type DemFile } from '../src/sim/dem.ts';
import { sampleField, type FieldSample } from '../src/sim/heightfield.ts';
import { liftsChecksum, type LiftFile, type LiftKind } from '../src/sim/lifts.ts';

const KINDS: Record<string, LiftKind> = {
  tbar: { pylonHeight: 7, pylonRadius: 0.3, gauge: 3, station: [6, 3, 4] }, // as scripts/import-lifts.ts has them
  // A magic carpet: a belt on the snow between two low shelters. Drawn with what a lift has — two
  // lines knee-high and a box at each end — as there is no belt to draw.
  carpet: { pylonHeight: 0.4, pylonRadius: 0.1, gauge: 0.8, station: [3, 1.6, 2] },
};

const NAME = process.argv[2];
if (!NAME) throw new Error('usage: node scripts/import-osm-lifts.ts <site>');
type Feature = { name: string; way: number; lift?: string; points: [number, number][] };
const ref = JSON.parse(readFileSync(new URL(`../parks/reference/${NAME}.json`, import.meta.url), 'utf8')) as { frame: string; features: Feature[] };
const dem = JSON.parse(readFileSync(new URL(`../parks/ground/${NAME}.json`, import.meta.url), 'utf8')) as DemFile;
addDem(dem);
const ground = demField(dem);
const fs: FieldSample = { h: 0, dx: 0, dz: 0 };

const lifts: LiftFile['lifts'] = [];
for (const f of ref.features) {
  if (!f.lift) continue;
  if (!KINDS[f.lift]) throw new Error(`${f.name}: no kind ${f.lift}`);
  const points = f.points.map(([x, z]): [number, number, number] => [x, z, Math.round(sampleField(ground, x, z, fs).h * 100) / 100]);
  lifts.push({ name: f.name, kind: f.lift, points });
  console.log(`${f.lift} ${f.name}: ${Math.max(0, points.length - 2)} pylons, way ${f.way}`);
}

const body = { kinds: KINDS, lifts };
const file: LiftFile = { name: NAME, source: `© OpenStreetMap contributors, ODbL (ways ${ref.features.filter((f) => f.lift).map((f) => f.way).join(', ')}), on parks/ground/${NAME}.json; ${ref.frame.split('; ')[1] ?? ''}`, ...body, checksum: liftsChecksum(body) };
mkdirSync(new URL('../parks/lifts/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../parks/lifts/${NAME}.json`, import.meta.url), JSON.stringify(file) + '\n');
console.log(`${NAME}: ${lifts.length} lifts, checksum ${file.checksum}`);
