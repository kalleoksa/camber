import type { FieldConfig } from './heightfield.ts';
import { liftFile, type LiftKind } from './lifts.ts';
import type { Params } from './params.ts';
import { dropGrab, type RiderState } from './state.ts';
import { treeData } from './trees.ts';

/**
 * What stands on real ground and stops a rider: trees (trees.ts), lift pylons and stations
 * (lifts.ts). Riding into one stops the part of the velocity that goes into it; faster into it
 * than `obstacle.bailSpeed` is a crash. Above one's top it isn't there — small trees can be jumped.
 *
 * Three shapes. A tree is a cone: a trunk core and branches widest at the foot, narrowing to the
 * top. A pylon is a post. A station is a box along its line.
 */
const CONE = 0;
const POST = 1;
const BOX = 2;
const BIN = 8; // m per bin side

export type Obstacles = {
  count: number;
  trees: number; // the first `trees` are trees, the rest pylons and stations
  shape: Uint8Array;
  x: Float64Array;
  z: Float64Array;
  h: Float64Array; // m, height
  base: Float64Array; // m, the ground at its foot
  a: Float64Array; // m: a post's radius, a box's half-length
  b: Float64Array; // m: a box's half-width
  ux: Float64Array; // a box's axis, unit
  uz: Float64Array;
  treeMax: number; // m, the tallest tree
  extent: number; // m, the widest post or box from its centre
  // Bins: a uniform grid, the obstacles of bin c at items[start[c] .. start[c + 1]).
  x0: number;
  z0: number; // the grid's uphill edge; rows run toward −Z
  cols: number;
  rows: number;
  start: Int32Array;
  items: Int32Array;
};

/** Bushes and grass (trees.ts `brush`) on the ridden ground: where each stands, how tall. Drawn, never solid. */
export type Brush = { count: number; x: Float64Array; z: Float64Array; h: Float64Array; base: Float64Array };

/** A lift as drawn: each point on the ground under it, the ridden ground's where it is ridden. */
export type PlacedLift = {
  name: string;
  kindName: string; // tbar, chair, gondola, tram: the file's key for `kind`
  kind: LiftKind;
  points: { x: number; z: number; y: number; ridden: boolean }[]; // a station, the pylons, a station
};

/**
 * Everything the field config names, stood on `groundAt`. Only what stands on ground that is
 * ridden (`ridden`) is solid — and only trees there are kept at all: past it the ground isn't
 * the real one. Lifts are kept whole for drawing, on the real ground the file carries.
 */
export function placeObstacles(
  cfg: FieldConfig,
  groundAt: (x: number, z: number) => number,
  ridden: (x: number, z: number) => boolean,
): { obstacles: Obstacles | undefined; lifts: PlacedLift[]; brush: Brush | undefined } {
  const items: { shape: number; x: number; z: number; h: number; a: number; b: number; ux: number; uz: number }[] = [];
  const soft: [number, number, number][] = [];
  if (cfg.trees) {
    const t = treeData(cfg.trees);
    for (let k = 0; k < t.count - t.brush; k++) {
      const x = t.x[k] ?? 0;
      const z = t.z[k] ?? 0;
      if (ridden(x, z)) items.push({ shape: CONE, x, z, h: t.h[k] ?? 0, a: 0, b: 0, ux: 1, uz: 0 });
    }
    for (let k = t.count - t.brush; k < t.count; k++) {
      const x = t.x[k] ?? 0;
      const z = t.z[k] ?? 0;
      if (ridden(x, z)) soft.push([x, z, t.h[k] ?? 0]);
    }
  }
  const brush: Brush | undefined =
    soft.length > 0
      ? {
          count: soft.length,
          x: Float64Array.from(soft, (s) => s[0]),
          z: Float64Array.from(soft, (s) => s[1]),
          h: Float64Array.from(soft, (s) => s[2]),
          base: Float64Array.from(soft, (s) => groundAt(s[0], s[1])),
        }
      : undefined;
  const trees = items.length;
  const lifts: PlacedLift[] = [];
  if (cfg.lifts) {
    const f = liftFile(cfg.lifts);
    for (const l of f.lifts) {
      const kind = f.kinds[l.kind];
      if (!kind) throw new Error(`lift ${l.name}: no kind ${l.kind}`);
      const points = l.points.map(([x, z, y]) => (ridden(x, z) ? { x, z, y: groundAt(x, z), ridden: true } : { x, z, y, ridden: false }));
      lifts.push({ name: l.name, kindName: l.kind, kind, points });
      points.forEach((p, i) => {
        if (!p.ridden) return;
        const end = i === 0 || i === points.length - 1;
        if (!end) {
          items.push({ shape: POST, x: p.x, z: p.z, h: kind.pylonHeight, a: kind.pylonRadius, b: 0, ux: 1, uz: 0 });
          return;
        }
        // A station lies along its line, toward the next point in. One point alone (a mast, a
        // flagpole: no line) lies along +X: a box needs an axis, and (0, 0) is none.
        const q = points[i === 0 ? 1 : i - 1] ?? p;
        const len = Math.sqrt((q.x - p.x) ** 2 + (q.z - p.z) ** 2);
        const [sl, sw, sh] = kind.station;
        items.push({ shape: BOX, x: p.x, z: p.z, h: sh, a: sl / 2, b: sw / 2, ux: len > 0 ? (q.x - p.x) / len : 1, uz: len > 0 ? (q.z - p.z) / len : 0 });
      });
    }
  }
  if (items.length === 0) return { obstacles: undefined, lifts, brush };

  const n = items.length;
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = -Infinity;
  let z1 = Infinity;
  let treeMax = 0;
  let extent = 0;
  for (const [k, it] of items.entries()) {
    x0 = Math.min(x0, it.x);
    x1 = Math.max(x1, it.x);
    z0 = Math.max(z0, it.z);
    z1 = Math.min(z1, it.z);
    if (k < trees) treeMax = Math.max(treeMax, it.h);
    else extent = Math.max(extent, Math.sqrt(it.a * it.a + it.b * it.b));
  }
  const cols = Math.floor((x1 - x0) / BIN) + 1;
  const rows = Math.floor((z0 - z1) / BIN) + 1;
  const binOf = (it: { x: number; z: number }): number => Math.floor((z0 - it.z) / BIN) * cols + Math.floor((it.x - x0) / BIN);
  const start = new Int32Array(cols * rows + 1);
  for (const it of items) {
    const b = binOf(it) + 1;
    start[b] = (start[b] ?? 0) + 1;
  }
  for (let c = 0; c < cols * rows; c++) start[c + 1] = (start[c + 1] ?? 0) + (start[c] ?? 0);
  const fill = start.slice(0, cols * rows);
  const binned = new Int32Array(n);
  items.forEach((it, k) => {
    const b = binOf(it);
    const at = fill[b] ?? 0;
    binned[at] = k;
    fill[b] = at + 1;
  });
  const col = (pick: (it: (typeof items)[number]) => number): Float64Array => Float64Array.from(items, pick);
  return {
    obstacles: {
      count: n,
      trees,
      shape: Uint8Array.from(items, (it) => it.shape),
      x: col((it) => it.x),
      z: col((it) => it.z),
      h: col((it) => it.h),
      base: col((it) => groundAt(it.x, it.z)),
      a: col((it) => it.a),
      b: col((it) => it.b),
      ux: col((it) => it.ux),
      uz: col((it) => it.uz),
      treeMax,
      extent,
      x0,
      z0,
      cols,
      rows,
      start,
      items: binned,
    },
    lifts,
    brush,
  };
}

/** Keeps the rider out of every obstacle, after the step; a hit fast enough takes them down. */
export function collideObstacles(state: RiderState, o: Obstacles, params: Params): void {
  const P = params.obstacle;
  const T = params.tree;
  const p = state.position;
  const v = state.velocity;
  const R = P.rider;
  const reach = R + Math.max(T.core + T.crown * o.treeMax, o.extent);
  const i0 = Math.max(0, Math.floor((p.x - reach - o.x0) / BIN));
  const i1 = Math.min(o.cols - 1, Math.floor((p.x + reach - o.x0) / BIN));
  const j0 = Math.max(0, Math.floor((o.z0 - p.z - reach) / BIN));
  const j1 = Math.min(o.rows - 1, Math.floor((o.z0 - p.z + reach) / BIN));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const c = j * o.cols + i;
      const end = o.start[c + 1] ?? 0;
      for (let m = o.start[c] ?? 0; m < end; m++) {
        const k = o.items[m] ?? 0;
        const h = o.h[k] ?? 0;
        const above = p.y - (o.base[k] ?? 0);
        if (above >= h) continue;
        const ox = o.x[k] ?? 0;
        const oz = o.z[k] ?? 0;
        const dx = p.x - ox;
        const dz = p.z - oz;
        // The way out (nx, nz), and the rider moved there.
        let nx = 1;
        let nz = 0;
        if (o.shape[k] === BOX) {
          const ux = o.ux[k] ?? 1;
          const uz = o.uz[k] ?? 0;
          const u = dx * ux + dz * uz;
          const w = dz * ux - dx * uz;
          const inA = (o.a[k] ?? 0) + R - Math.abs(u);
          const inB = (o.b[k] ?? 0) + R - Math.abs(w);
          if (inA <= 0 || inB <= 0) continue;
          // Out through the nearer side.
          if (inA < inB) {
            const s = u < 0 ? -1 : 1;
            nx = s * ux;
            nz = s * uz;
            p.x += nx * inA;
            p.z += nz * inA;
          } else {
            const s = w < 0 ? -1 : 1;
            nx = -s * uz;
            nz = s * ux;
            p.x += nx * inB;
            p.z += nz * inB;
          }
        } else {
          // A cone's radius at the rider's feet; a post's all the way up.
          const r = R + (o.shape[k] === CONE ? T.core + T.crown * h * (1 - Math.max(0, above) / h) : (o.a[k] ?? 0));
          const d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          const d = Math.sqrt(d2);
          if (d > 1e-6) {
            nx = dx / d;
            nz = dz / d;
          } else {
            // Dead centre (never in practice): back the way it came.
            const s = Math.sqrt(v.x * v.x + v.z * v.z);
            if (s > 1e-6) {
              nx = -v.x / s;
              nz = -v.z / s;
            }
          }
          p.x = ox + nx * r;
          p.z = oz + nz * r;
        }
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
          if (params.bail.dropGrab > 0) dropGrab(state);
        }
      }
    }
  }
}
