import * as dm from './dmath.ts';

/**
 * Cliff on real ground: where the ground is steep enough to be rock, its height is stepped into
 * ledges and risers — a near-level ledge, then a near-vertical riser — the way strata weather
 * out of a face. It is ridden as well as drawn: a ledge is level enough to hold snow and to
 * land on, a riser is rock (rock.ts `rockUnder`). Noise moves the steps off the contours so the
 * bands wander and break. Terrain data (FieldConfig.cliff), so a take keeps the ground it was
 * ridden on.
 */
export type CliffConfig = {
  step: number; // m, the height of one ledge and its riser
  sharp: number; // how much of a step is ledge: 1 an even ramp, higher a flatter ledge and a steeper riser
  warp: number; // m the steps wander off the contours by
  warpSize: number; // m, the size of that wander
  from: number; // ° of the ground's slope where the steps start fading in
  to: number; // ° where they are full
};

/** How stepped the ground is, 0..1, from its slope as rise over run. `gFrom`, `gTo`: the config's from and to as tangents. */
export function cliffWeight(grade: number, gFrom: number, gTo: number): number {
  const u = Math.min(1, Math.max(0, (grade - gFrom) / Math.max(gTo - gFrom, 1e-6)));
  return u * u * (3 - 2 * u);
}

/** The ground's height `h` at (x, z), stepped by `w` (cliffWeight). */
export function cliffStep(c: CliffConfig, x: number, z: number, h: number, w: number): number {
  if (w <= 0 || c.step <= 0) return h;
  const s = c.warpSize;
  const warp = (noise(x / s, z / s) + 0.5 * noise(x / (s * 0.37) + 31, z / (s * 0.37) - 17)) * c.warp;
  const f = (h + warp) / c.step;
  const band = Math.floor(f);
  const t = f - band;
  const k = c.sharp * (0.7 + 0.6 * hash(band, 7)); // each band its own ledge-to-riser shape
  // t^k is flat for most of the step, then rises: a ledge, then a riser. Centred on the ground.
  const stepped = (band + dm.pow(t, k) + 0.5 - 1 / (k + 1)) * c.step - warp;
  return h + (stepped - h) * w;
}

/** Integer hash of a lattice point to 0..1: no transcendentals, the same on every machine. */
function hash(i: number, j: number): number {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Smooth value noise, −0.5..0.5. */
function noise(u: number, v: number): number {
  const i = Math.floor(u);
  const j = Math.floor(v);
  const fu = u - i;
  const fv = v - j;
  const su = fu * fu * (3 - 2 * fu);
  const sv = fv * fv * (3 - 2 * fv);
  const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * su;
  const b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * su;
  return a + (b - a) * sv - 0.5;
}
