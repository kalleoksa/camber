import * as dm from './dmath.ts';
import { createRng, next } from './rng.ts';
import { demField, type DemRef } from './dem.ts';
import type { CliffConfig } from './cliff.ts';

/**
 * Generated ground: a plane at `pitch` reshaped by band patches and smooth noise, baked into
 * a grid once at load and sampled bicubically, so height and slope are continuous everywhere.
 * Everything here is data a take stores, and the bake uses dmath and the seeded rng, so the
 * same config gives the same ground on every machine.
 */
export type FieldConfig = {
  pitch: number; // rad, the base grade; the fall line points toward -Z
  width: number; // m across, centred on x = 0
  length: number; // m down the hill from z = 0
  cell: number; // m between grid nodes
  bankWidth: number; // m over which the zone's edges roll up
  bankHeight: number; // m they roll up by
  noise: { seed: number; amp: number; wavelength: number; octaves: number }; // amp in m
  patches: PatchConfig[];
  forms?: FormConfig[];
  trails?: TrailConfig[];
  dem?: DemRef; // real ground (dem.ts) in place of the plane at `pitch`; noise, banks, forms and trails still add on top
  around?: DemRef; // real ground past the grid's edges, so a rider leaving the zone rides on (dem.ts); without it the ground runs on flat
  trees?: DemRef; // real trees standing on it, solid (trees.ts)
  lifts?: DemRef; // real lifts, their pylons and stations solid (lifts.ts)
  untracked?: boolean; // true: no piste anywhere, the whole ground is untracked powder — a backcountry zone
  cliff?: CliffConfig; // steep ground stepped into ledges and risers (cliff.ts)
  rock?: RockLine; // this ground's own rock line, in place of params.rock's (rock.ts)
};

/**
 * ° of slope where snow starts giving way to rock, and where it is all rock: a ground's own, where
 * its snow holds steeper than the rule's. `scour`: 0..1 of the rule's "a rib shows rock sooner"
 * (params.rock.hollow, on the convex side) that holds here; left out, all of it.
 */
export type RockLine = { from: number; to: number; scour?: number };

/**
 * A ridge or a gully laid along a path — what a tilted plane can't be. `points` are [x, z, height]
 * down the path (height in m over the ground, negative for a gully; it may change along the
 * way, so a crest can roll and fade out). The path is rounded through its points. Across it the
 * form holds its height for `halfWidth` m either side, then falls away to nothing over `skirt` m;
 * its ends are rounded the same way. Forms add up where they cross.
 */
export type FormConfig = { points: [number, number, number][]; halfWidth: number; skirt: number };

/**
 * A trail: a line's path cut into the hill, so a rider can traverse, turn and drop in instead of
 * only going down the fall line. Along the path it follows the ground as it is (after the forms),
 * averaged over `smooth` m so lumps don't come through; across it, it is level for `halfWidth` m
 * either side, then eases back into the ground over `skirt` m. Across a hill that leaves a bank
 * rising on the uphill side and a shoulder falling away on the other. Trails are laid in order,
 * each on the ground the ones before it left, so where two cross they meet at the same height.
 */
export type TrailConfig = { points: [number, number][]; halfWidth: number; skirt: number; smooth: number };

/**
 * A stretch of terrain at its own steepness. Starting at `z` and running downhill, the ground
 * follows `segs` ([length m, pitch rad] each) instead of the base pitch, eased between segments
 * over `blend` m. Across the slope it covers `halfWidth` either side of `x`, fading out over
 * `edge`. The segments must give back the height they take (a flat bench then a steeper roll),
 * or the patch leaves a step across the slope below it.
 */
export type PatchConfig = {
  x: number;
  z: number;
  yaw: number; // rad its axis turns off the fall line, so bands don't all run square across

  halfWidth: number;
  edge: number;
  blend: number;
  segs: [number, number][];
  natural?: boolean; // a steep natural zone (booters, drops): the generator builds those here; the bake ignores it
};

export type Field = {
  cols: number;
  rows: number;
  x0: number; // m, x of column 0
  z0: number; // m, z of row 0 (rows run downhill, -Z)
  cell: number;
  h: Float64Array;
  beyond?: Field; // the ground past the grid's edges (FieldConfig.around), handed over to across BLEND
  real?: boolean; // built on real ground (FieldConfig.dem): its steep faces can be rock (rock.ts)
  rock?: RockLine; // FieldConfig.rock
};

const MARGIN = 40; // m of grid past the zone on every side, for run-out and the bicubic stencil
const STEP = 0.5; // m, resolution of a patch's height profile
const BLEND = 20; // m inside the grid's edge over which it hands over to the ground beyond it

export function buildField(cfg: FieldConfig): Field {
  const cell = cfg.cell;
  const x0 = -cfg.width / 2 - MARGIN;
  const z0 = MARGIN;
  const cols = Math.ceil((cfg.width + 2 * MARGIN) / cell) + 1;
  const rows = Math.ceil((cfg.length + 2 * MARGIN) / cell) + 1;
  const h = new Float64Array(cols * rows);
  const slope = dm.tan(cfg.pitch);
  const profiles = cfg.patches.map((p) => patchProfile(p, slope));
  const cosYaw = cfg.patches.map((p) => dm.cos(p.yaw));
  const sinYaw = cfg.patches.map((p) => dm.sin(p.yaw));
  const noise = noiseLattice(cfg);
  const half = cfg.width / 2;
  const dem = cfg.dem ? demField(cfg.dem) : undefined;
  const around = dem && cfg.around ? demField(cfg.around) : undefined;
  const ds: FieldSample = { h: 0, dx: 0, dz: 0 };

  for (let j = 0; j < rows; j++) {
    const z = z0 - j * cell;
    for (let i = 0; i < cols; i++) {
      const x = x0 + i * cell;
      let y = (dem ? demHeight(dem, around, x, z, ds) : z * slope) + noise(x, z);
      // Banks: the zone's edges roll up so a run drifting wide is turned back in.
      const over = Math.abs(x) - (half - cfg.bankWidth);
      if (over > 0) {
        const t = Math.min(over / cfg.bankWidth, 1);
        y += cfg.bankHeight * t * t;
      }
      for (let k = 0; k < cfg.patches.length; k++) {
        const p = cfg.patches[k];
        const prof = profiles[k];
        if (!p || !prof) continue;
        // In the patch's own frame: `along` down its axis, `across` its width.
        const c = cosYaw[k] ?? 1;
        const sn = sinYaw[k] ?? 0;
        const along = (p.z - z) * c + (x - p.x) * sn;
        const across = (x - p.x) * c - (p.z - z) * sn;
        const dx = Math.abs(across) - p.halfWidth;
        if (dx >= p.edge) continue;
        let w = 1;
        if (dx > 0) {
          const t = 1 - dx / p.edge;
          w = t * t * (3 - 2 * t);
        }
        y += w * profileAt(prof, along);
      }
      h[j * cols + i] = y;
    }
  }
  for (const form of cfg.forms ?? []) addForm(h, cols, rows, x0, z0, cell, form);
  for (const trail of cfg.trails ?? []) addTrail(h, cols, rows, x0, z0, cell, trail);
  return { cols, rows, x0, z0, cell, h, ...(cfg.around ? { beyond: demField(cfg.around) } : {}), ...(dem ? { real: true } : {}), ...(cfg.rock ? { rock: cfg.rock } : {}) };
}

/**
 * The real ground at a node. Where the grid runs past its own ground file, the coarser one round
 * it (`around`) carries on, shifted to meet it at its edge and eased back to itself over BLEND m.
 */
function demHeight(dem: Field, around: Field | undefined, x: number, z: number, ds: FieldSample): number {
  const xa = dem.x0 + dem.cell;
  const xb = dem.x0 + (dem.cols - 2) * dem.cell;
  const za = dem.z0 - dem.cell;
  const zb = dem.z0 - (dem.rows - 2) * dem.cell;
  const cx = Math.min(xb, Math.max(xa, x));
  const cz = Math.min(za, Math.max(zb, z));
  if (!around || (cx === x && cz === z)) return sampleField(dem, x, z, ds).h;
  const off = sampleField(dem, cx, cz, ds).h - sampleField(around, cx, cz, ds).h;
  const t = Math.min(1, Math.sqrt((x - cx) * (x - cx) + (z - cz) * (z - cz)) / BLEND);
  return sampleField(around, x, z, ds).h + off * (1 - t * t * (3 - 2 * t));
}

const FORM_STEP = 1; // m between points of a form's rounded path: short, so the height a node takes from the path changes smoothly on the inside of a bend

/** Adds one form to the grid: each node takes the height of the nearest point on the path, faded by its distance from it. */
function addForm(h: Float64Array, cols: number, rows: number, x0: number, z0: number, cell: number, form: FormConfig): void {
  if (form.points.length < 2) return;
  const path = roundPath(form.points);
  blendAlong(h, cols, rows, x0, z0, cell, path, form.halfWidth, form.skirt, (old, w, height) => old + w * height);
}

/**
 * A path rounded through its points (Catmull-Rom), in pieces about FORM_STEP long: [x, z, value],
 * the value (a height) eased linearly between points.
 */
export function roundPath(pts: readonly (readonly number[])[]): [number, number, number][] {
  const path: [number, number, number][] = [];
  const at = (i: number): readonly number[] => pts[Math.max(0, Math.min(pts.length - 1, i))] ?? [0, 0, 0];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    const ax = a[0] ?? 0, az = a[1] ?? 0, bx = b[0] ?? 0, bz = b[1] ?? 0, cx = c[0] ?? 0, cz = c[1] ?? 0, dx = d[0] ?? 0, dz = d[1] ?? 0;
    const bv = b[2] ?? 0, cv = c[2] ?? 0;
    const n = Math.max(1, Math.ceil(Math.sqrt((cx - bx) ** 2 + (cz - bz) ** 2) / FORM_STEP));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const cr = (p0: number, p1: number, p2: number, p3: number): number => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
      path.push([cr(ax, bx, cx, dx), cr(az, bz, cz, dz), bv + (cv - bv) * t]);
    }
  }
  const last = at(pts.length - 1);
  path.push([last[0] ?? 0, last[1] ?? 0, last[2] ?? 0]);
  return path;
}

/** Cuts one trail into the grid: the ground along its path, averaged, held level across it. */
function addTrail(h: Float64Array, cols: number, rows: number, x0: number, z0: number, cell: number, trail: TrailConfig): void {
  if (trail.points.length < 2) return;
  const path = roundPath(trail.points);
  // The ground under the path as the grid has it now (bilinear is plenty: it is averaged next).
  const raw = new Float64Array(path.length);
  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    if (!p) continue;
    const u = Math.min(cols - 1.001, Math.max(0, (p[0] - x0) / cell));
    const v = Math.min(rows - 1.001, Math.max(0, (z0 - p[1]) / cell));
    const iu = Math.floor(u), iv = Math.floor(v);
    const fu = u - iu, fv = v - iv;
    const at = (a: number, b: number): number => h[(iv + b) * cols + iu + a] ?? 0;
    raw[i] = (at(0, 0) * (1 - fu) + at(1, 0) * fu) * (1 - fv) + (at(0, 1) * (1 - fu) + at(1, 1) * fu) * fv;
  }
  // Pieces are about FORM_STEP long, so a box `smooth` m wide is smooth / FORM_STEP samples.
  const r = Math.max(1, Math.round(trail.smooth / FORM_STEP / 2));
  const eased = boxFilter(boxFilter(raw, r), r);
  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    if (p) p[2] = eased[i] ?? 0;
  }
  blendAlong(h, cols, rows, x0, z0, cell, path, trail.halfWidth, trail.skirt, (old, w, height) => old + w * (height - old));
}

/**
 * Each node near `path` takes the value of the nearest point on it, weighted 1 within `halfWidth`
 * and easing to 0 over `skirt`; `mix` folds that into the node's height.
 */
function blendAlong(
  h: Float64Array,
  cols: number,
  rows: number,
  x0: number,
  z0: number,
  cell: number,
  path: [number, number, number][],
  halfWidth: number,
  skirt: number,
  mix: (old: number, w: number, value: number) => number,
): void {
  const reach = halfWidth + skirt;
  const near = new Float64Array(cols * rows).fill(Infinity); // distance to the path
  const high = new Float64Array(cols * rows); // the path's height at its nearest point
  for (let s = 0; s + 1 < path.length; s++) {
    const a = path[s], b = path[s + 1];
    if (!a || !b) continue;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len2 = dx * dx + dz * dz || 1;
    const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach - x0) / cell));
    const i1 = Math.min(cols - 1, Math.ceil((Math.max(a[0], b[0]) + reach - x0) / cell));
    const j0 = Math.max(0, Math.floor((z0 - Math.max(a[1], b[1]) - reach) / cell));
    const j1 = Math.min(rows - 1, Math.ceil((z0 - Math.min(a[1], b[1]) + reach) / cell));
    for (let j = j0; j <= j1; j++) {
      const z = z0 - j * cell;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + i * cell;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len2));
        const ex = x - (a[0] + dx * t), ez = z - (a[1] + dz * t);
        const dist = Math.sqrt(ex * ex + ez * ez);
        const k = j * cols + i;
        if (dist < (near[k] ?? Infinity)) {
          near[k] = dist;
          high[k] = a[2] + (b[2] - a[2]) * t;
        }
      }
    }
  }
  for (let k = 0; k < near.length; k++) {
    const dist = near[k] ?? Infinity;
    if (dist >= reach) continue;
    let w = 1;
    if (dist > halfWidth) {
      const t = 1 - (dist - halfWidth) / skirt;
      w = t * t * (3 - 2 * t);
    }
    h[k] = mix(h[k] ?? 0, w, high[k] ?? 0);
  }
}

/**
 * A patch's height over the base plane at each STEP down from its start: the integral of
 * (base grade − its own grade), with the grade eased between segments by a moving average.
 */
type Profile = { data: Float64Array; pad: number };

function patchProfile(p: PatchConfig, baseSlope: number): Profile {
  let total = 0;
  for (const [len] of p.segs) total += len;
  const pad = p.blend;
  const n = Math.ceil((total + 2 * pad) / STEP) + 1;
  // Grade (tan of pitch) at each step, from `pad` before the patch to `pad` after it.
  const grade = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const s = i * STEP - pad;
    let g = baseSlope;
    let at = 0;
    for (const [len, pitch] of p.segs) {
      if (s >= at && s < at + len) g = dm.tan(pitch);
      at += len;
    }
    grade[i] = g;
  }
  // Ease: two passes of a box filter `blend` wide (a triangle), which keeps the integral.
  const r = Math.max(1, Math.round(p.blend / STEP / 2));
  const eased = boxFilter(boxFilter(grade, r), r);
  const out = new Float64Array(n);
  for (let i = 1; i < n; i++) out[i] = (out[i - 1] ?? 0) + (baseSlope - ((eased[i] ?? 0) + (eased[i - 1] ?? 0)) / 2) * STEP;
  return { data: out, pad };
}

function boxFilter(src: Float64Array, r: number): Float64Array {
  const n = src.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[Math.min(n - 1, Math.max(0, i + k))] ?? 0;
    out[i] = sum / (2 * r + 1);
  }
  return out;
}

/** Profile height at s m downhill of the patch start; it begins `pad` uphill of that. */
function profileAt(prof: Profile, s: number): number {
  const u = (s + prof.pad) / STEP;
  if (u <= 0) return 0;
  const last = prof.data.length - 1;
  if (u >= last) return prof.data[last] ?? 0;
  const i = Math.floor(u);
  const f = u - i;
  return (prof.data[i] ?? 0) * (1 - f) + (prof.data[i + 1] ?? 0) * f;
}

/** Value noise: seeded lattice values, quintic-faded, a few octaves. */
function noiseLattice(cfg: FieldConfig): (x: number, z: number) => number {
  const { seed, amp, wavelength, octaves } = cfg.noise;
  if (amp <= 0 || octaves <= 0) return () => 0;
  const rng = createRng(seed);
  const size = 64; // lattice repeats every 64 wavelengths, far past any zone
  const lattice = new Float64Array(size * size * octaves);
  for (let i = 0; i < lattice.length; i++) lattice[i] = next(rng) * 2 - 1;
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, z) => {
    let sum = 0;
    let a = amp;
    let wl = wavelength;
    for (let o = 0; o < octaves; o++) {
      const u = x / wl + 1000;
      const v = -z / wl + 1000;
      const iu = Math.floor(u);
      const iv = Math.floor(v);
      const fu = fade(u - iu);
      const fv = fade(v - iv);
      const at = (p: number, q: number): number => lattice[o * size * size + (((q % size) + size) % size) * size + (((p % size) + size) % size)] ?? 0;
      const top = at(iu, iv) * (1 - fu) + at(iu + 1, iv) * fu;
      const bottom = at(iu, iv + 1) * (1 - fu) + at(iu + 1, iv + 1) * fu;
      sum += a * (top * (1 - fv) + bottom * fv);
      a *= 0.5;
      wl *= 0.5;
    }
    return sum;
  };
}

/** Height and slope written here by sampleField: module scratch, so the tick path never allocates. */
export type FieldSample = { h: number; dx: number; dz: number };

const beyondSample: FieldSample = { h: 0, dx: 0, dz: 0 };

/**
 * Height and slope at (x, z). Past the grid's edges the ground beyond it takes over, eased in
 * over BLEND m inside them; without one, the edge rows run on flat.
 */
export function sampleField(f: Field, x: number, z: number, out: FieldSample): FieldSample {
  const b = f.beyond;
  if (!b) return sampleGrid(f, x, z, out);
  // Distance inside the grid's usable part (where the bicubic stencil fits), and its gradient.
  let d = x - (f.x0 + f.cell);
  let ddx = 1;
  let ddz = 0;
  const right = f.x0 + (f.cols - 2) * f.cell - x;
  const top = f.z0 - f.cell - z;
  const bottom = z - (f.z0 - (f.rows - 2) * f.cell);
  if (right < d) {
    d = right;
    ddx = -1;
  }
  if (top < d) {
    d = top;
    ddx = 0;
    ddz = -1;
  }
  if (bottom < d) {
    d = bottom;
    ddx = 0;
    ddz = 1;
  }
  if (d >= BLEND) return sampleGrid(f, x, z, out);
  const o = sampleGrid(b, x, z, beyondSample);
  if (d <= 0) {
    out.h = o.h;
    out.dx = o.dx;
    out.dz = o.dz;
    return out;
  }
  sampleGrid(f, x, z, out);
  const t = d / BLEND;
  const w = t * t * (3 - 2 * t);
  const dw = (6 * t * (1 - t)) / BLEND; // dw/dd
  const diff = out.h - o.h;
  out.dx = o.dx + w * (out.dx - o.dx) + diff * dw * ddx;
  out.dz = o.dz + w * (out.dz - o.dz) + diff * dw * ddz;
  out.h = o.h + w * diff;
  return out;
}

/** Catmull-Rom bicubic: height plus its x and z derivatives, continuous across cells. */
function sampleGrid(f: Field, x: number, z: number, out: FieldSample): FieldSample {
  const u = (x - f.x0) / f.cell;
  const v = (f.z0 - z) / f.cell;
  const iu = Math.min(f.cols - 3, Math.max(1, Math.floor(u)));
  const iv = Math.min(f.rows - 3, Math.max(1, Math.floor(v)));
  const tu = Math.min(1, Math.max(0, u - iu));
  const tv = Math.min(1, Math.max(0, v - iv));
  let h = 0;
  let du = 0;
  let dv = 0;
  for (let b = -1; b <= 2; b++) {
    const wv = cr(tv, b);
    const dwv = crd(tv, b);
    let row = 0;
    let rowD = 0;
    for (let a = -1; a <= 2; a++) {
      const y = f.h[(iv + b) * f.cols + iu + a] ?? 0;
      row += cr(tu, a) * y;
      rowD += crd(tu, a) * y;
    }
    h += wv * row;
    du += wv * rowD;
    dv += dwv * row;
  }
  out.h = h;
  out.dx = du / f.cell;
  out.dz = -dv / f.cell; // rows run toward -Z
  return out;
}

/** Catmull-Rom weight of node k (−1..2) at t in [0, 1]. */
function cr(t: number, k: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  if (k === -1) return 0.5 * (-t3 + 2 * t2 - t);
  if (k === 0) return 0.5 * (3 * t3 - 5 * t2 + 2);
  if (k === 1) return 0.5 * (-3 * t3 + 4 * t2 + t);
  return 0.5 * (t3 - t2);
}

function crd(t: number, k: number): number {
  const t2 = t * t;
  if (k === -1) return 0.5 * (-3 * t2 + 4 * t - 1);
  if (k === 0) return 0.5 * (9 * t2 - 10 * t);
  if (k === 1) return 0.5 * (-9 * t2 + 8 * t + 1);
  return 0.5 * (3 * t2 - 2 * t);
}
