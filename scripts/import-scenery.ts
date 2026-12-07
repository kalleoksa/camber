/**
 * What stands round a site's ground, from swisstopo open data:
 * `node scripts/import-scenery.ts <dtm dir> <dsm dir> [site]` writes parks/scenery/<site>.json and
 * parks/trees/<site>.json (default laax).
 *
 * - <dtm dir>: swissALTI3D 2 m .xyz.zip tiles (the bare ground, as for import-dem.ts)
 * - <dsm dir>: swissSURFACE3D Raster 0.5 m .xyz.zip tiles (the surface, trees and roofs included):
 *     curl -O https://data.geo.admin.ch/ch.swisstopo.swisssurface3d-raster/swisssurface3d-raster_2020_2735-1188/swisssurface3d-raster_2020_2735-1188_0.5_2056_5728.xyz.zip
 *   (one per tile; the catalogue at data.geo.admin.ch/api/stac/v0.9 lists each tile's year).
 *
 * Two things come out, both in the game's frame:
 * - the backdrop (render only): the mountains for SCENERY.levels round the park, with how much of
 *   each cell is forest;
 * - trees (solid, in the sim: src/sim/trees.ts): every tree within `treeReach` m of the park,
 *   where the surface stands a crown above the ground (a peak: a roof is flat and is left out), with
 *   its height. A park names them with their checksum, which this prints. A built park keeps its
 *   ground clear of them (`field.clear`); a backcountry zone has none (`clear` undefined), as the
 *   trees are what it is ridden through.
 *
 * A site off the Swiss grid (montana) takes tiles of the same shape made from its own survey, both
 * kinds in one folder: scripts/hrdem-tiles.py.
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { treesChecksum, type TreeFile } from '../src/sim/trees.ts';
import { eachPoint, frame, HOCHWANG_FRAME, LAAX_FRAME, MONTANA_FRAME, tileFile } from './swisstopo.ts';

type Scenery = {
  name: string;
  source?: string; // where the tiles are from, when not swisstopo
  top: [number, number];
  bearing: number;
  levels: { extent: number; cell: number }[];
  bin: number;
  field: { width: number; length: number; clear?: number };
  treeReach: number;
  treeMin: number;
  crown: number;
  peak: number;
  glade?: number; // m: a tree stands only if no taller one is within this of it
  valley?: { from: number; to: number; glade: number }; // glade widening from `glade` at z `from` to this at z `to` and below
};
const SITES: Record<string, Scenery> = {
  laax: {
    name: 'laax',
    ...LAAX_FRAME,
    // The backdrop in two grids: coarse out to the far mountains, finer near, where it is seen up close.
    levels: [
      { extent: 4000, cell: 40 }, // m from the origin each way, across and down; m between nodes
      { extent: 1000, cell: 10 },
    ],
    bin: 10, // m: the ground and the forest are first averaged into bins this size
    field: { width: 360, length: 700, clear: 15 }, // the park's ground; no trees on it or within `clear` m of it
    treeReach: 600, // m round the park within which trees stand as trees; beyond, forest is the backdrop's colour
    treeMin: 3, // m above the ground a crown must stand to be a tree (and a bin's surface to count as forest)
    crown: 4, // px (0.5 m each) either side a crown's top must be the highest of
    peak: 0.7, // a crown's surface 3 m out from its top is below this × its height; a roof isn't
  },
  hochwang: {
    name: 'hochwang',
    ...HOCHWANG_FRAME,
    levels: [
      { extent: 4000, cell: 40 },
      { extent: 1600, cell: 10 }, // the zone runs 2250 m down from the origin
    ],
    bin: 10,
    field: { width: 1200, length: 2250 }, // no `clear`: the glades are the point
    treeReach: 150, // the zone's own trees and a strip round it; past that, the backdrop's forest
    treeMin: 3, // smaller ones are under the snow
    crown: 4,
    peak: 0.7,
  },
  montana: {
    name: 'montana',
    // Tiles from scripts/hrdem-tiles.py. The surface is 1 m at source, so a crown is found to 1 m.
    source: 'NRCan HRDEM mosaic (CanElevation), 1 m lidar terrain and surface models flown August 2021 (ground, trees, forest). Contains information licensed under the Open Government Licence – Canada; top UTM 11N',
    ...MONTANA_FRAME,
    levels: [
      { extent: 4000, cell: 40 },
      { extent: 1000, cell: 10 },
    ],
    bin: 10,
    field: { width: 1400, length: 560 }, // no `clear`: the face is ridden through its trees
    treeReach: 150,
    treeMin: 3,
    crown: 4,
    peak: 0.7,
    // The survey is older than the venue: the face was forest then, ~150 trees a hectare, too
    // tight to ride a line through. Taken to have been gladed since (unverified); which trees went
    // isn't in any open data, so the big ones stay and what stood close under them goes. A guess,
    // to be set from footage.
    glade: 12,
    // The flats at the foot of the face thinned harder, so the valley reads open (by eye, not data).
    valley: { from: -340, to: -420, glade: 24 },
  },
};

const [dtmDir, dsmDir, site = 'laax'] = process.argv.slice(2);
const SCENERY = SITES[site];
if (!dtmDir || !dsmDir || !SCENERY) throw new Error(`usage: node scripts/import-scenery.ts <dtm dir> <dsm dir> [${Object.keys(SITES).join(' | ')}]`);

const S = SCENERY;
const { toLv95, toGame } = frame(S);

// The tiles: every 2 m ground tile in the folder.
const tiles = [...new Set(readdirSync(dtmDir)
  .map((f) => /_(\d+-\d+)_2_/.exec(f)?.[1])
  .filter((t): t is string => t !== undefined))];
const es = tiles.map((t) => Number(t.split('-')[0]));
const ns = tiles.map((t) => Number(t.split('-')[1]));
const E0 = Math.min(...es) * 1000;
const N1 = (Math.max(...ns) + 1) * 1000; // north edge
const binCols = ((Math.max(...es) + 1) * 1000 - E0) / S.bin;
const binRows = (N1 - Math.min(...ns) * 1000) / S.bin;
const groundSum = new Float64Array(binCols * binRows);
const groundN = new Uint32Array(binCols * binRows);
const forestSum = new Float64Array(binCols * binRows);
const forestN = new Uint32Array(binCols * binRows);
const binOf = (e: number, n: number): number => Math.floor((N1 - n) / S.bin) * binCols + Math.floor((e - E0) / S.bin);

// Trees only where they stand: near the park, off its ground.
const F = S.field;
const nearPark = (x: number, z: number): boolean => Math.abs(x) < F.width / 2 + S.treeReach && z < S.treeReach && z > -F.length - S.treeReach;
const onPark = (x: number, z: number): boolean =>
  F.clear !== undefined && Math.abs(x) < F.width / 2 + F.clear && z < F.clear + 20 && z > -F.length - F.clear - 20;
const trees: number[] = []; // x, z, height

let zero = NaN;
const D = 500; // 2 m nodes a tile side
const P = 2000; // 0.5 m pixels a tile side
for (const [k, t] of tiles.entries()) {
  const te = (es[k] ?? 0) * 1000;
  const tn = (ns[k] ?? 0) * 1000;
  // The ground at 2 m, nodes at cell centres; row 0 at the north edge.
  const g = new Float32Array(D * D).fill(NaN);
  eachPoint(tileFile(dtmDir, t, '2') ?? '', (e, n, h) => {
    g[Math.floor((tn + 1000 - n) / 2) * D + Math.floor((e - te) / 2)] = h;
    const b = binOf(e, n);
    groundSum[b] = (groundSum[b] ?? 0) + h;
    groundN[b] = (groundN[b] ?? 0) + 1;
  });
  const groundAt = (e: number, n: number): number => {
    const u = Math.min(D - 1.001, Math.max(0, (e - te) / 2 - 0.5));
    const v = Math.min(D - 1.001, Math.max(0, (tn + 1000 - n) / 2 - 0.5));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const at = (a: number, c: number): number => g[(j + c) * D + i + a] ?? NaN;
    return at(0, 0) * (1 - fu) * (1 - fv) + at(1, 0) * fu * (1 - fv) + at(0, 1) * (1 - fu) * fv + at(1, 1) * fu * fv;
  };
  const [E, N] = S.top;
  if (E >= te && E < te + 1000 && N >= tn && N < tn + 1000) zero = groundAt(E, N);

  const dsm = tileFile(dsmDir, t, '0.5');
  if (!dsm) continue;
  // How far the surface stands above the ground, every 0.5 m.
  const c = new Float32Array(P * P);
  eachPoint(dsm, (e, n, h) => {
    const above = h - groundAt(e, n);
    c[Math.floor((tn + 1000 - n) * 2) * P + Math.floor((e - te) * 2)] = above;
    const b = binOf(e, n);
    forestN[b] = (forestN[b] ?? 0) + 1;
    if (above > S.treeMin) forestSum[b] = (forestSum[b] ?? 0) + 1;
  });

  // Trees: a crown's top is the highest point round it and stands clear of its own sides.
  const corners = [toGame(te, tn), toGame(te + 1000, tn), toGame(te, tn + 1000), toGame(te + 1000, tn + 1000)];
  if (!corners.some(([x, z]) => nearPark(x, z))) continue;
  const r = S.crown;
  const out = 6; // px: 3 m
  for (let j = out; j < P - out; j++) {
    for (let i = out; i < P - out; i++) {
      const h = c[j * P + i] ?? 0;
      if (h < S.treeMin) continue;
      let top = true;
      for (let b = -r; b <= r && top; b++) {
        for (let a = -r; a <= r; a++) {
          const o = c[(j + b) * P + i + a] ?? 0;
          // Ties go to the first in reading order, so a flat top yields one point at most.
          if (o > h || (o === h && (b < 0 || (b === 0 && a < 0)))) {
            top = false;
            break;
          }
        }
      }
      if (!top) continue;
      const sides = ((c[(j - out) * P + i] ?? 0) + (c[(j + out) * P + i] ?? 0) + (c[j * P + i - out] ?? 0) + (c[j * P + i + out] ?? 0)) / 4;
      if (sides > S.peak * h) continue;
      const [x, z] = toGame(te + (i + 0.5) / 2, tn + 1000 - (j + 0.5) / 2);
      if (!nearPark(x, z) || onPark(x, z)) continue;
      trees.push(x, z, h);
    }
  }
  console.log(`${t}: ${trees.length / 3} trees so far`);
}
if (!Number.isFinite(zero)) throw new Error('the park top is on no tile');

// The backdrop: sampled from the bins, in the game's frame, relative to the park's top.
const bin = (sum: Float64Array, n: Uint32Array, e: number, f: number): number => {
  // Bilinear over bin centres.
  const u = (e - E0) / S.bin - 0.5;
  const v = (N1 - f) / S.bin - 0.5;
  const i = Math.floor(u);
  const j = Math.floor(v);
  let w = 0;
  let s = 0;
  for (const [a, b, k] of [
    [0, 0, (1 - (u - i)) * (1 - (v - j))],
    [1, 0, (u - i) * (1 - (v - j))],
    [0, 1, (1 - (u - i)) * (v - j)],
    [1, 1, (u - i) * (v - j)],
  ] as [number, number, number][]) {
    const ii = i + a;
    const jj = j + b;
    if (ii < 0 || jj < 0 || ii >= binCols || jj >= binRows) continue;
    const cnt = n[jj * binCols + ii] ?? 0;
    if (!cnt) continue;
    s += k * ((sum[jj * binCols + ii] ?? 0) / cnt);
    w += k;
  }
  return w > 0.5 ? s / w : NaN;
};
const STEP = 0.1; // m per stored unit
const NONE = 65535; // no data there
function grid(extent: number, cell: number) {
  const cols = Math.round((2 * extent) / cell) + 1;
  const rows = cols;
  const x0 = -extent;
  const z0 = extent;
  const heights = new Float64Array(cols * rows);
  const forest = new Uint8Array(cols * rows);
  let lo = Infinity;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const [e, n] = toLv95(x0 + i * cell, z0 - j * cell);
      const h = bin(groundSum, groundN, e, n) - zero;
      heights[j * cols + i] = h;
      if (Number.isFinite(h)) lo = Math.min(lo, h);
      // Forest: the share of the surface standing above treeMin, over the cell round the node.
      let f = 0;
      let m = 0;
      for (let b = -1.5; b <= 1.5; b++) {
        for (let a = -1.5; a <= 1.5; a++) {
          const [fe, fn] = toLv95(x0 + i * cell + (a * cell) / 4, z0 - j * cell + (b * cell) / 4);
          const v = bin(forestSum, forestN, fe, fn);
          if (Number.isFinite(v)) {
            f += v;
            m++;
          }
        }
      }
      forest[j * cols + i] = m ? Math.round((f / m) * 255) : 0;
    }
  }
  const base = Math.floor(lo);
  const hbytes = Buffer.alloc(cols * rows * 2);
  heights.forEach((h, k) => hbytes.writeUInt16LE(Number.isFinite(h) ? Math.min(NONE - 1, Math.round((h - base) / STEP)) : NONE, k * 2));
  return { cols, rows, x0, z0, cell, base, step: STEP, none: NONE, heights: hbytes.toString('base64'), forest: Buffer.from(forest).toString('base64') };
}
const backdrop = S.levels.map((l) => grid(l.extent, l.cell));

// Glading: tallest first, a tree stays if none already standing is within `glade` of it.
if (S.glade !== undefined) {
  const order = Array.from({ length: trees.length / 3 }, (_, k) => k).sort((a, b) => (trees[3 * b + 2] ?? 0) - (trees[3 * a + 2] ?? 0) || a - b);
  const kept: number[] = [];
  const V = S.valley;
  for (const k of order) {
    const x = trees[3 * k] ?? 0;
    const z = trees[3 * k + 1] ?? 0;
    const f = V ? Math.min(1, Math.max(0, (V.from - z) / (V.from - V.to))) : 0;
    const g = S.glade + f * ((V?.glade ?? S.glade) - S.glade);
    let clear = true;
    for (let m = 0; m < kept.length && clear; m += 3) clear = ((kept[m] ?? 0) - x) ** 2 + ((kept[m + 1] ?? 0) - z) ** 2 >= g ** 2;
    if (clear) kept.push(x, z, trees[3 * k + 2] ?? 0);
  }
  console.log(`gladed to ${S.glade} m: ${kept.length / 3} of ${trees.length / 3} trees stand`);
  trees.length = 0;
  for (const v of kept) trees.push(v);
}

const count = trees.length / 3;
const xz = Buffer.alloc(count * 4);
const th = Buffer.alloc(count);
for (let k = 0; k < count; k++) {
  xz.writeInt16LE(Math.round((trees[3 * k] ?? 0) * 2), 4 * k);
  xz.writeInt16LE(Math.round((trees[3 * k + 1] ?? 0) * 2), 4 * k + 2);
  th.writeUInt8(Math.min(255, Math.round((trees[3 * k + 2] ?? 0) * 4)), k);
}

const source = `${S.source ?? 'swisstopo swissALTI3D 2 m (ground) and swissSURFACE3D Raster 0.5 m (trees, forest); top LV95'} ${S.top[0]} ${S.top[1]}, fall line ${S.bearing}°`;
mkdirSync(new URL('../parks/scenery/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../parks/scenery/${S.name}.json`, import.meta.url), JSON.stringify({ name: S.name, source, backdrop }) + '\n');
const body = { count, xz: xz.toString('base64'), xzStep: 0.5, height: th.toString('base64'), heightStep: 0.25 };
const treeFile: TreeFile = { name: S.name, source, ...body, checksum: treesChecksum(body) };
mkdirSync(new URL('../parks/trees/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../parks/trees/${S.name}.json`, import.meta.url), JSON.stringify(treeFile) + '\n');
console.log(`${S.name}: backdrop ${backdrop.map((b) => `${b.cols}² at ${b.cell} m`).join(' + ')}, ${count} trees, checksum ${treeFile.checksum}`);
