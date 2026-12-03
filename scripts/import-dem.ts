/**
 * Real ground from swisstopo's swissALTI3D (2 m terrain model, open data):
 * `node scripts/import-dem.ts <dir>` writes parks/ground/<name>.json from the tiles' .xyz.zip files in <dir>.
 *
 * The tiles, 1 km each, named by their south-west corner in LV95 km:
 *   curl -O https://data.geo.admin.ch/ch.swisstopo.swissalti3d/swissalti3d_2019_2735-1188/swissalti3d_2019_2735-1188_2_2056_5728.xyz.zip
 * (the same for every tile in GROUND.tiles; the catalogue is at data.geo.admin.ch/api/stac/v0.9).
 *
 * The ground is cut out as a rectangle down the fall line, turned so that line points −Z, softened
 * for snow, and stored relative to its top. A park's FieldConfig names it (`dem`), and the bake
 * adds trails and features onto it as on any generated ground.
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { demChecksum, type DemFile } from '../src/sim/dem.ts';

const GROUND = {
  name: 'laax',
  source: 'swisstopo swissALTI3D 2019, 2 m: Laax, the slope south of the Crap Sogn Gion top station',
  tiles: ['2734-1187', '2734-1188', '2735-1187', '2735-1188', '2736-1187', '2736-1188'],
  top: [2735540, 1188563], // LV95 E, N (m) of the game's origin, top centre of the ground
  bearing: 175, // ° compass bearing of the fall line, which becomes −Z
  width: 360, // m across
  length: 700, // m down
  margin: 60, // m past every side: the bake's own margin plus its bicubic stencil
  cell: 2, // m between stored nodes, the source's own spacing
  snow: 3, // m, Gaussian softening: snow cover and grooming fill what is smaller than this
  step: 0.01, // m per stored unit
};

const dir = process.argv[2];
if (!dir) throw new Error('usage: node scripts/import-dem.ts <dir with the .xyz.zip tiles>');

// The source grid: every tile pasted into one, row 0 at the north edge, nodes at cell centres.
const T = 1000;
const SRC = 2;
const es = GROUND.tiles.map((t) => Number(t.split('-')[0]));
const ns = GROUND.tiles.map((t) => Number(t.split('-')[1]));
const e0 = Math.min(...es) * T + SRC / 2;
const n0 = (Math.max(...ns) + 1) * T - SRC / 2;
const cols = ((Math.max(...es) - Math.min(...es) + 1) * T) / SRC;
const rows = ((Math.max(...ns) - Math.min(...ns) + 1) * T) / SRC;
const src = new Float64Array(cols * rows).fill(NaN);

/** The one file in a tile's zip (stored or deflated, no data descriptor: what swisstopo serves). */
function unzip(buf: Buffer): string {
  if (buf.readUInt32LE(0) !== 0x04034b50) throw new Error('not a zip');
  const method = buf.readUInt16LE(8);
  const size = buf.readUInt32LE(18);
  const start = 30 + buf.readUInt16LE(26) + buf.readUInt16LE(28);
  const body = buf.subarray(start, start + size);
  return (method === 8 ? inflateRawSync(body) : body).toString('latin1');
}

const files = readdirSync(dir);
for (const t of GROUND.tiles) {
  const file = files.find((f) => f.includes(`_${t}_2_`) && f.endsWith('.xyz.zip'));
  if (!file) throw new Error(`tile ${t}: no .xyz.zip in ${dir}`);
  const text = unzip(readFileSync(join(dir, file)));
  for (const line of text.split('\n')) {
    const [e, n, h] = line.trim().split(/\s+/).map(Number);
    if (e === undefined || n === undefined || h === undefined || !Number.isFinite(e + n + h)) continue; // the header
    src[Math.round((n0 - n) / SRC) * cols + Math.round((e - e0) / SRC)] = h;
  }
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
const snow = soften(src, GROUND.snow);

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

// The game's frame: −Z down the bearing, +X to the right looking down it.
const b = (GROUND.bearing * Math.PI) / 180;
const down = [Math.sin(b), Math.cos(b)];
const right = [Math.cos(b), -Math.sin(b)];
const [E, N] = GROUND.top as [number, number];
const lv95 = (x: number, z: number): [number, number] => [E + (down[0] ?? 0) * -z + (right[0] ?? 0) * x, N + (down[1] ?? 0) * -z + (right[1] ?? 0) * x];

const g = GROUND;
const x0 = -g.width / 2 - g.margin;
const z0 = g.margin;
const gc = Math.round((g.width + 2 * g.margin) / g.cell) + 1;
const gr = Math.round((g.length + 2 * g.margin) / g.cell) + 1;
const zero = at(E, N);
const h = new Float64Array(gc * gr);
for (let j = 0; j < gr; j++) for (let i = 0; i < gc; i++) h[j * gc + i] = at(...lv95(x0 + i * g.cell, z0 - j * g.cell)) - zero;

let lo = Infinity;
let hi = -Infinity;
for (const v of h) {
  lo = Math.min(lo, v);
  hi = Math.max(hi, v);
}
const base = Math.floor(lo);
if ((hi - base) / g.step > 65535) throw new Error(`${(hi - base).toFixed(0)} m of relief won't fit in 16 bits at ${g.step} m`);
const bytes = Buffer.alloc(gc * gr * 2);
for (let i = 0; i < h.length; i++) bytes.writeUInt16LE(Math.round(((h[i] ?? 0) - base) / g.step), i * 2);

const body = { cols: gc, rows: gr, x0, z0, cell: g.cell, base, step: g.step, data: bytes.toString('base64') };
const file: DemFile = { name: g.name, source: `${g.source}; top LV95 ${E} ${N}, fall line ${g.bearing}°`, ...body, checksum: demChecksum(body) };
mkdirSync(new URL('../parks/ground/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../parks/ground/${g.name}.json`, import.meta.url), JSON.stringify(file) + '\n');

const mid = (z: number): number => h[Math.round((z0 - z) / g.cell) * gc + Math.round(-x0 / g.cell)] ?? 0;
console.log(`${g.name}: ${gc} × ${gr} nodes, ${(bytes.length / 1024).toFixed(0)} kB, checksum ${file.checksum}`);
console.log(`drop ${(-mid(-g.length)).toFixed(0)} m over ${g.length} m (${((Math.atan(-mid(-g.length) / g.length) * 180) / Math.PI).toFixed(1)}° mean), relief ${(hi - lo).toFixed(0)} m`);
