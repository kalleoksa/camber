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

// Light poles: a lift file's other kind of thing on posts (LiftKind.lamp). 9 m poles with a lit
// head, a wire strung from one to the next. Their end "stations" are a pole's own size, so the
// sim stops a rider on every pole of a row.
const LIGHTS: LiftKind = { pylonHeight: 9, pylonRadius: 0.14, gauge: 0.6, station: [0.3, 0.3, 9], lamp: 1.2 };
/**
 * Rows of light poles, by site: not on OpenStreetMap (its lighting masts here are the rail
 * yard's). Mielakka's runs are lit, and poles show in every picture of it — a row beside the
 * north T-bar, more down the north side's west edge, two by the big jump, one behind the kota,
 * and by night the whole front side under them. Where each one stands is not known: these are
 * set by eye. A row is its poles' places, or `along` a run the map draws: one every `every` m,
 * `side` m to the right of the way down it (so off the run by that much).
 */
type Row = { name: string; points: [number, number][] } | { name: string; along: string; every: number; side: number };
const POLES: Record<string, Row[]> = {
  mielakka: [
    { name: 'north side, lift side', points: [[23, -345], [23, -392], [23, -438], [23, -484], [22, -530], [21, -575], [20, -618]] },
    { name: 'north side, west edge', points: [[-47, -455], [-50, -510], [-50, -565], [-46, -612]] },
    { name: 'the big jump', points: [[-20, -326], [-20, -358], [-21, -386]] }, // down its in-run's east side
    { name: 'the top', points: [[10, -324], [44, -316]] },
    { name: 'front side, by the T-bars', points: [[-23, -276], [-61, -243], [-99, -210], [-137, -177], [-175, -144]] },
    { name: 'Kilparinne', along: 'Kilparinne', every: 48, side: 13 },
    { name: 'Turistirinne', along: 'Turistirinne', every: 52, side: -13 },
    { name: 'Vauhtirinne', along: 'Vauhtirinne', every: 50, side: -12 },
    { name: 'Pohjoisrinne', along: 'Pohjoisrinne', every: 60, side: -12 },
    { name: 'the base', points: [[-78, -98.5], [-106, -96], [-140, -98], [-150, -38], [-98, -22]] },
  ],
};

/**
 * What stands alone on a post where the map marks it as a node (parks/reference/<site>.json's
 * `masts` and `flagpoles`, scripts/import-osm.ts): each a "lift" of one point, so nothing is
 * strung from it. Heights are guesses — a field's floodlight mast, a flagpole. A mast is a pole
 * with a lit head (`lamp`); a flagpole has no head, so it is drawn as its own "station", a slim box.
 */
const SINGLE: Record<string, Record<string, LiftKind>> = {
  kuusankoski: {
    masts: { pylonHeight: 26, pylonRadius: 0.3, gauge: 1.6, station: [0.6, 0.6, 26], lamp: 2.6 },
    flagpoles: { pylonHeight: 9, pylonRadius: 0.07, gauge: 0, station: [0.14, 0.14, 9] },
    // A street lamp: a slim post with one lantern. A pole's arm is drawn `gauge` + 1 m long, so
    // −0.45 makes the head a 0.55 m lantern and no arm. 3.8 m by eye from the user's pictures.
    lamps: { pylonHeight: 3.8, pylonRadius: 0.06, gauge: -0.45, station: [0.12, 0.12, 3.8], lamp: 0.5 },
    // The newer kind, a flat disc on a taller post: 7 m from the user's picture down the kinky
    // stairs (its head 1.9 m over a camera 2.5 m up, its foot 3.4 m below the car park) and
    // from the length of one's shadow on the aerial.
    'path lamps': { pylonHeight: 7, pylonRadius: 0.08, gauge: -0.3, station: [0.16, 0.16, 7], lamp: 0.7 },
  },
};
/**
 * Single ones the map does not mark, by site and kind (game x, z), each where the city's
 * aerial has it. Kuusankoski's lamps by the kinky stairs: an older one beside the grit bin west
 * of the stairs' head (its shadow's foot at E 478701.1, N 6753656.25), and two of the newer
 * kind — at the stairs' foot on the urheilutalo's side (E 478702.95, N 6753641.5: the one the
 * user's picture down the stairs shows beside the rail) and in the bed before the urheilutalo
 * (E 478717.95, N 6753645.0).
 */
const PLACED: Record<string, Record<string, [number, number][]>> = {
  kuusankoski: {
    lamps: [[-58.9, -456.2]],
    'path lamps': [
      [-57.05, -441.5],
      [-42.05, -445],
    ],
  },
};

const NAME = process.argv[2];
if (!NAME) throw new Error('usage: node scripts/import-osm-lifts.ts <site>');
type Feature = { name: string; way: number; lift?: string; points: [number, number][] };
const ref = JSON.parse(readFileSync(new URL(`../parks/reference/${NAME}.json`, import.meta.url), 'utf8')) as { frame: string; features: Feature[] } & Record<string, [number, number][] | undefined>;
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

const poles = POLES[NAME] ?? [];
/** A row's poles: its own, or set out along the run it follows. */
function placesOf(row: Row): [number, number][] {
  if ('points' in row) return row.points;
  const run = ref.features.find((f) => f.name === row.along)?.points ?? [];
  const out: [number, number][] = [];
  let next = row.every / 2;
  let gone = 0;
  for (let i = 0; i + 1 < run.length; i++) {
    const [ax = 0, az = 0] = run[i] ?? [];
    const [bx = 0, bz = 0] = run[i + 1] ?? [];
    const d = Math.hypot(bx - ax, bz - az) || 1;
    for (; next <= gone + d; next += row.every) {
      const f = (next - gone) / d;
      // Right of the way down is (−dz, dx) for a heading (dx, dz): +X is right of −Z.
      out.push([Math.round((ax + (bx - ax) * f + (-(bz - az) / d) * row.side) * 10) / 10, Math.round((az + (bz - az) * f + ((bx - ax) / d) * row.side) * 10) / 10]);
    }
    gone += d;
  }
  return out;
}
let count = 0;
for (const row of poles) {
  const places = placesOf(row);
  if (places.length < 2) throw new Error(`lights, ${row.name}: a row needs two poles`);
  count += places.length;
  lifts.push({ name: `lights, ${row.name}`, kind: 'lights', points: places.map(([x, z]): [number, number, number] => [x, z, Math.round(sampleField(ground, x, z, fs).h * 100) / 100]) });
}
if (poles.length) console.log(`lights: ${count} poles in ${poles.length} rows`);

// The single ones: those the 2 m ground reaches.
const single = SINGLE[NAME] ?? {};
for (const kind of Object.keys(single)) {
  const at = [...(ref[kind] ?? []), ...(PLACED[NAME]?.[kind] ?? [])].filter(([x, z]) => x > dem.x0 + 2 && x < dem.x0 + (dem.cols - 1) * dem.cell - 2 && z < dem.z0 - 2 && z > dem.z0 - (dem.rows - 1) * dem.cell + 2);
  at.forEach(([x, z], i) => lifts.push({ name: `${kind} ${i + 1}`, kind, points: [[x, z, Math.round(sampleField(ground, x, z, fs).h * 100) / 100]] }));
  console.log(`${kind}: ${at.length}`);
}

const body = { kinds: { ...KINDS, ...(poles.length ? { lights: LIGHTS } : {}), ...single }, lifts };
const ways = ref.features.filter((f) => f.lift).map((f) => f.way);
const file: LiftFile = { name: NAME, source: `© OpenStreetMap contributors, ODbL (${ways.length ? `ways ${ways.join(', ')}` : 'nodes'}), on parks/ground/${NAME}.json${poles.length ? '; light poles set by eye, not mapped' : ''}${Object.keys(single).length ? '; masts and flagpoles where the map marks them, heights guessed' : ''}${PLACED[NAME] ? '; street lamps where the City of Kouvola aerial has them, not mapped' : ''}; ${ref.frame.split('; ')[1] ?? ''}`, ...body, checksum: liftsChecksum(body) };
mkdirSync(new URL('../parks/lifts/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../parks/lifts/${NAME}.json`, import.meta.url), JSON.stringify(file) + '\n');
console.log(`${NAME}: ${lifts.length} lifts, checksum ${file.checksum}`);
