import { fnv64 } from './dem.ts';
import type { DemRef } from './dem.ts';
import type { Params } from './params.ts';
import type { RiderState } from './state.ts';

/**
 * Real trees (scripts/import-scenery.ts, parks/trees/): solid. Each is a cone standing on the
 * ground — a trunk core, and branches widest at the foot narrowing to the top — so a rider who
 * rides into one is stopped, and taken down if it was fast. Named by a FieldConfig like its
 * ground, with a checksum, so a take replays among the exact trees it was ridden in.
 */
export type TreeFile = {
  name: string;
  source: string;
  count: number;
  xz: string; // base64, little-endian Int16 x then z per tree, in xzStep m
  xzStep: number;
  height: string; // base64, Uint8 per tree, in heightStep m
  heightStep: number;
  checksum: string;
};

/** The trees of one terrain, standing on its ground, binned for the per-tick query. */
export type Trees = {
  count: number;
  x: Float64Array;
  z: Float64Array;
  h: Float64Array; // m, height
  base: Float64Array; // m, the ground at its foot
  hMax: number;
  // Bins: a uniform grid, the trees of bin c at items[start[c] .. start[c + 1]).
  x0: number;
  z0: number; // the grid's uphill edge; rows run toward −Z
  cell: number;
  cols: number;
  rows: number;
  start: Int32Array;
  items: Int32Array;
};

type Decoded = { count: number; x: Float64Array; z: Float64Array; h: Float64Array };
const loaded = new Map<string, Decoded>();
const key = (r: DemRef): string => `${r.name}:${r.checksum}`;
const BIN = 8; // m per bin side

export function treesChecksum(f: Omit<TreeFile, 'checksum' | 'name' | 'source'>): string {
  return fnv64(`${f.count},${f.xzStep},${f.heightStep},${f.xz},${f.height}`);
}

/** Decodes a tree file and keeps it for `placeTrees`. Throws if it doesn't match its checksum. */
export function addTrees(file: TreeFile): void {
  const sum = treesChecksum(file);
  if (sum !== file.checksum) throw new Error(`trees ${file.name}: checksum ${sum}, file says ${file.checksum}`);
  const xz = atob(file.xz);
  const hb = atob(file.height);
  if (xz.length !== file.count * 4 || hb.length !== file.count) throw new Error(`trees ${file.name}: data for ${xz.length / 4}, says ${file.count}`);
  const x = new Float64Array(file.count);
  const z = new Float64Array(file.count);
  const h = new Float64Array(file.count);
  const i16 = (o: number): number => ((xz.charCodeAt(o) | (xz.charCodeAt(o + 1) << 8)) << 16) >> 16;
  for (let k = 0; k < file.count; k++) {
    x[k] = i16(4 * k) * file.xzStep;
    z[k] = i16(4 * k + 2) * file.xzStep;
    h[k] = hb.charCodeAt(k) * file.heightStep;
  }
  loaded.set(key(file), { count: file.count, x, z, h });
}

/** The named trees, each stood on `groundAt`. Throws if they aren't loaded. */
export function placeTrees(ref: DemRef, groundAt: (x: number, z: number) => number): Trees {
  const d = loaded.get(key(ref));
  if (!d) throw new Error(`trees ${ref.name} (${ref.checksum}) are not loaded: a take or park names trees this build doesn't have`);
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = -Infinity;
  let z1 = Infinity;
  let hMax = 0;
  const base = new Float64Array(d.count);
  for (let k = 0; k < d.count; k++) {
    const x = d.x[k] ?? 0;
    const z = d.z[k] ?? 0;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.max(z0, z);
    z1 = Math.min(z1, z);
    hMax = Math.max(hMax, d.h[k] ?? 0);
    base[k] = groundAt(x, z);
  }
  if (d.count === 0) x0 = x1 = z0 = z1 = 0;
  const cols = Math.floor((x1 - x0) / BIN) + 1;
  const rows = Math.floor((z0 - z1) / BIN) + 1;
  const binOf = (k: number): number => Math.floor((z0 - (d.z[k] ?? 0)) / BIN) * cols + Math.floor(((d.x[k] ?? 0) - x0) / BIN);
  const start = new Int32Array(cols * rows + 1);
  for (let k = 0; k < d.count; k++) {
    const b = binOf(k) + 1;
    start[b] = (start[b] ?? 0) + 1;
  }
  for (let c = 0; c < cols * rows; c++) start[c + 1] = (start[c + 1] ?? 0) + (start[c] ?? 0);
  const fill = start.slice(0, cols * rows);
  const items = new Int32Array(d.count);
  for (let k = 0; k < d.count; k++) {
    const b = binOf(k);
    const at = fill[b] ?? 0;
    items[at] = k;
    fill[b] = at + 1;
  }
  return { count: d.count, x: d.x, z: d.z, h: d.h, base, hMax, x0, z0, cell: BIN, cols, rows, start, items };
}

/**
 * Keeps the rider out of every tree, after the step. Riding into one stops the part of the
 * velocity that goes into it; faster into it than `tree.bailSpeed` is a crash. Above a tree's
 * top it isn't there — small ones can be jumped.
 */
export function collideTrees(state: RiderState, t: Trees, params: Params): void {
  const P = params.tree;
  const p = state.position;
  const v = state.velocity;
  const reach = P.rider + P.core + P.crown * t.hMax;
  const i0 = Math.max(0, Math.floor((p.x - reach - t.x0) / t.cell));
  const i1 = Math.min(t.cols - 1, Math.floor((p.x + reach - t.x0) / t.cell));
  const j0 = Math.max(0, Math.floor((t.z0 - p.z - reach) / t.cell));
  const j1 = Math.min(t.rows - 1, Math.floor((t.z0 - p.z + reach) / t.cell));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const c = j * t.cols + i;
      const end = t.start[c + 1] ?? 0;
      for (let n = t.start[c] ?? 0; n < end; n++) {
        const k = t.items[n] ?? 0;
        const h = t.h[k] ?? 0;
        const above = p.y - (t.base[k] ?? 0);
        if (above >= h) continue;
        // The cone's radius at the rider's feet, plus the rider's own.
        const r = P.rider + P.core + P.crown * h * (1 - Math.max(0, above) / h);
        const tx = t.x[k] ?? 0;
        const tz = t.z[k] ?? 0;
        const dx = p.x - tx;
        const dz = p.z - tz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        const d = Math.sqrt(d2);
        // Out along the line from its trunk; dead centre (never in practice), back the way it came.
        let nx = 1;
        let nz = 0;
        if (d > 1e-6) {
          nx = dx / d;
          nz = dz / d;
        } else {
          const s = Math.sqrt(v.x * v.x + v.z * v.z);
          if (s > 1e-6) {
            nx = -v.x / s;
            nz = -v.z / s;
          }
        }
        p.x = tx + nx * r;
        p.z = tz + nz * r;
        const into = -(v.x * nx + v.z * nz);
        if (into <= 0) continue;
        v.x += into * nx;
        v.z += into * nz;
        if (into > P.bailSpeed && state.mode !== 'bailed') {
          v.x *= P.keep;
          v.y *= P.keep;
          v.z *= P.keep;
          state.mode = 'bailed';
          state.landing = 'bail';
          state.bailTime = 0;
          state.spinRate = 0;
          state.skid = 0;
          state.headingTarget = state.heading;
        }
      }
    }
  }
}
