/**
 * Real ground from swisstopo's swissALTI3D (2 m terrain model, open data):
 * `node scripts/import-dem.ts <dir> [site]` writes parks/ground/<name>.json for each of the site's
 * grounds (default laax) from the tiles' .xyz.zip files in <dir>.
 *
 * The tiles, 1 km each, named by their south-west corner in LV95 km:
 *   curl -O https://data.geo.admin.ch/ch.swisstopo.swissalti3d/swissalti3d_2019_2735-1188/swissalti3d_2019_2735-1188_2_2056_5728.xyz.zip
 * (the same for every tile in the site's tiles; the catalogue is at data.geo.admin.ch/api/stac/v0.9,
 * and each tile's year differs — take the newest).
 *
 * A site off the Swiss grid (montana) takes tiles of the same shape made from its own survey:
 * scripts/hrdem-tiles.py.
 *
 * The ground is cut out as a rectangle down the fall line, turned so that line points −Z, softened
 * for snow, and stored relative to its top. A park's FieldConfig names it (`dem`), and the bake
 * adds trails and features onto it as on any generated ground.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { demChecksum, type DemFile } from '../src/sim/dem.ts';
import { eachPoint, frame, HOCHWANG_FRAME, LAAX_FRAME, MONTANA_FRAME, tileFile, tileRange } from './swisstopo.ts';

// Each ground a rectangle in the game's frame: x across, z down (z0 its top, z1 its bottom).
type Ground = { name: string; x: [number, number]; z: [number, number]; cell: number; step: number };
type Site = { source: string; grid?: string; tiles: string[]; top: [number, number]; bearing: number; snow: number; rock?: [number, number]; grounds: Ground[] };

const SITES: Record<string, Site> = {
  laax: {
    source: 'swisstopo swissALTI3D 2019, 2 m: Laax, the slope south of the Crap Sogn Gion top station',
    tiles: ['2734-1187', '2734-1188', '2735-1187', '2735-1188', '2736-1187', '2736-1188'],
    ...LAAX_FRAME, // where it sits on the Swiss grid and which way it faces (swisstopo.ts)
    snow: 3, // m, Gaussian softening: snow cover and grooming fill what is smaller than this
    grounds: [
      {
        // The park's own: its 360 × 700 m plus 60 m past every side (the bake's margin and its stencil).
        name: 'laax',
        x: [-240, 240],
        z: [60, -760],
        cell: 2, // m between stored nodes, the source's own spacing
        step: 0.01, // m per stored unit
      },
      {
        // The open mountain round it, ridden past the park's edges (FieldConfig.around): coarser, as
        // nothing is built on it.
        name: 'laax-around',
        x: [-800, 800],
        z: [300, -1450],
        cell: 4,
        step: 0.02,
      },
    ],
  },
  hochwang: {
    source: 'swisstopo swissALTI3D 2023, 2 m: Hochwang (Schanfigg), the NW couloir and the glades of the Laubenzug valley below it',
    tiles: tileRange([2764, 2769], [1192, 1198]), // the grounds' corners, and the 3 m softening past them
    ...HOCHWANG_FRAME,
    snow: 3,
    // ° of softened slope over which the ground goes back to the survey's own 2 m: snow doesn't
    // hold on a cliff, so it keeps its steps and buttresses instead of a smooth face.
    rock: [50, 60],
    grounds: [
      // The zone's 1200 × 2250 m plus 60 m round it: the couloir from its col, the open bowl right
      // of it, the cliff band below both and the glades under that. ~1000 m of relief, so 2 cm a
      // unit to fit 16 bits.
      { name: 'hochwang', x: [-660, 660], z: [160, -2210], cell: 2, step: 0.02 },
      // The mountain round it at 8 m: ridden only by someone leaving the zone.
      { name: 'hochwang-around', x: [-1200, 1200], z: [800, -3000], cell: 8, step: 0.05 },
    ],
  },
  montana: {
    // Tiles from scripts/hrdem-tiles.py: the 1 m lidar averaged to this script's 2 m.
    source: 'NRCan HRDEM mosaic (CanElevation), 1 m lidar terrain model flown August 2021, averaged to 2 m: Montana Bowl, Mount Mackenzie (Revelstoke, BC). Contains information licensed under the Open Government Licence – Canada',
    grid: 'UTM 11N',
    tiles: tileRange([422, 425], [5642, 5646]),
    ...MONTANA_FRAME,
    snow: 3,
    rock: [50, 60],
    grounds: [
      // The zone's 1400 × 560 m plus 60 m round it: the back of the ridge, its crest, the north face
      // with its cliff band, and the flats under it.
      { name: 'montana', x: [-760, 760], z: [60, -620], cell: 2, step: 0.01 },
      // The bowl and the ridges round it at 8 m.
      { name: 'montana-around', x: [-1400, 1400], z: [900, -1500], cell: 8, step: 0.05 },
    ],
  },
};

const dir = process.argv[2];
const SOURCE = SITES[process.argv[3] ?? 'laax'];
if (!dir || !SOURCE) throw new Error(`usage: node scripts/import-dem.ts <dir with the .xyz.zip tiles> [${Object.keys(SITES).join(' | ')}]`);
const GROUNDS = SOURCE.grounds;

// The source grid: every tile pasted into one, row 0 at the north edge, nodes at cell centres.
const T = 1000;
const SRC = 2;
const es = SOURCE.tiles.map((t) => Number(t.split('-')[0]));
const ns = SOURCE.tiles.map((t) => Number(t.split('-')[1]));
const e0 = Math.min(...es) * T + SRC / 2;
const n0 = (Math.max(...ns) + 1) * T - SRC / 2;
const cols = ((Math.max(...es) - Math.min(...es) + 1) * T) / SRC;
const rows = ((Math.max(...ns) - Math.min(...ns) + 1) * T) / SRC;
const src = new Float64Array(cols * rows).fill(NaN);

for (const t of SOURCE.tiles) {
  const file = tileFile(dir, t, '2');
  if (!file) throw new Error(`tile ${t}: no .xyz.zip in ${dir}`);
  eachPoint(file, (e, n, h) => {
    src[Math.round((n0 - n) / SRC) * cols + Math.round((e - e0) / SRC)] = h;
  });
}

// Snow: a separable Gaussian over the source grid.
function soften(a: Float64Array, sigma: number): Float64Array {
  const r = Math.ceil((3 * sigma) / SRC);
  const k: number[] = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-0.5 * ((i * SRC) / sigma) ** 2));
  const sum = k.reduce((s, v) => s + v, 0);
  const pass = (from: Float64Array, di: number, dj: number): Float64Array => {
    const out = new Float64Array(from.length);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        let v = 0;
        for (let o = -r; o <= r; o++) {
          const ii = Math.min(cols - 1, Math.max(0, i + o * di));
          const jj = Math.min(rows - 1, Math.max(0, j + o * dj));
          v += (k[o + r] ?? 0) * (from[jj * cols + ii] ?? 0);
        }
        out[j * cols + i] = v / sum;
      }
    }
    return out;
  };
  return pass(pass(a, 1, 0), 0, 1);
}
const softened = soften(src, SOURCE.snow);

// Rock: where the softened ground is steep, snow isn't there to fill it, so the survey's own
// shape comes back — faded in by slope, and the fade itself softened so there is no seam.
function withRock(soft: Float64Array, [from, to]: [number, number]): Float64Array {
  const w = new Float64Array(soft.length);
  for (let j = 1; j < rows - 1; j++) {
    for (let i = 1; i < cols - 1; i++) {
      const gx = ((soft[j * cols + i + 1] ?? 0) - (soft[j * cols + i - 1] ?? 0)) / (2 * SRC);
      const gz = ((soft[(j + 1) * cols + i] ?? 0) - (soft[(j - 1) * cols + i] ?? 0)) / (2 * SRC);
      const t = Math.min(1, Math.max(0, ((Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI - from) / (to - from)));
      w[j * cols + i] = t * t * (3 - 2 * t);
    }
  }
  const fade = soften(w, SOURCE?.snow ?? 3);
  const out = new Float64Array(soft.length);
  for (let k = 0; k < out.length; k++) out[k] = (soft[k] ?? 0) + ((src[k] ?? 0) - (soft[k] ?? 0)) * (fade[k] ?? 0);
  return out;
}
const snow = SOURCE.rock ? withRock(softened, SOURCE.rock) : softened;

/** Bilinear height at LV95 (e, n). */
function at(e: number, n: number): number {
  const u = (e - e0) / SRC;
  const v = (n0 - n) / SRC;
  const i = Math.floor(u);
  const j = Math.floor(v);
  if (i < 0 || j < 0 || i + 1 >= cols || j + 1 >= rows) throw new Error(`${e.toFixed(0)}, ${n.toFixed(0)} is off the tiles: add tiles`);
  const fu = u - i;
  const fv = v - j;
  const g = (a: number, b: number): number => snow[(j + b) * cols + i + a] ?? NaN;
  const h = g(0, 0) * (1 - fu) * (1 - fv) + g(1, 0) * fu * (1 - fv) + g(0, 1) * (1 - fu) * fv + g(1, 1) * fu * fv;
  if (!Number.isFinite(h)) throw new Error(`no height at ${e.toFixed(0)}, ${n.toFixed(0)}`);
  return h;
}

const [E, N] = SOURCE.top;
const lv95 = frame(SOURCE).toLv95;
const zero = at(E, N);
mkdirSync(new URL('../parks/ground/', import.meta.url), { recursive: true });

for (const g of GROUNDS) {
  const [x0 = 0, x1 = 0] = g.x;
  const [z0 = 0, z1 = 0] = g.z;
  const gc = Math.round((x1 - x0) / g.cell) + 1;
  const gr = Math.round((z0 - z1) / g.cell) + 1;
  const h = new Float64Array(gc * gr);
  for (let j = 0; j < gr; j++) for (let i = 0; i < gc; i++) h[j * gc + i] = at(...lv95(x0 + i * g.cell, z0 - j * g.cell)) - zero;

  let lo = Infinity;
  let hi = -Infinity;
  for (const v of h) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const base = Math.floor(lo);
  if ((hi - base) / g.step > 65535) throw new Error(`${g.name}: ${(hi - base).toFixed(0)} m of relief won't fit in 16 bits at ${g.step} m`);
  const bytes = Buffer.alloc(gc * gr * 2);
  for (let i = 0; i < h.length; i++) bytes.writeUInt16LE(Math.round(((h[i] ?? 0) - base) / g.step), i * 2);

  const body = { cols: gc, rows: gr, x0, z0, cell: g.cell, base, step: g.step, data: bytes.toString('base64') };
  const file: DemFile = { name: g.name, source: `${SOURCE.source}; top ${SOURCE.grid ?? 'LV95'} ${E} ${N}, fall line ${SOURCE.bearing}°`, ...body, checksum: demChecksum(body) };
  writeFileSync(new URL(`../parks/ground/${g.name}.json`, import.meta.url), JSON.stringify(file) + '\n');
  console.log(`${g.name}: ${gc} × ${gr} nodes at ${g.cell} m, ${(bytes.length / 1024).toFixed(0)} kB, relief ${(hi - lo).toFixed(0)} m, checksum ${file.checksum}`);
}
