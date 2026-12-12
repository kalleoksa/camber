import type { Params } from './params.ts';
import { sampleField, type Field, type FieldSample } from './heightfield.ts';
import type { Contact } from './terrain.ts';
import * as dm from './dmath.ts';

/**
 * Where real ground is rock rather than snow, 0..1 — one rule for the sim (rock can't be ridden)
 * and the terrain mesh (it is drawn as rock), so what you see is what you ride.
 *
 * Snow holds on open slopes to ~50° and mostly sloughs off past ~60°; a hollow (a couloir's
 * floor, the foot of a wall) collects the slough and the wind's snow and stays white steeper,
 * a rib or an edge is scoured and shows rock sooner (docs/real-world-reference.md §4). Only
 * real ground (`field.real`) has rock; groomed piste never does, which the caller applies.
 *
 * Those angles are a continental snowpack's. Wet coastal snow sticks to far steeper ground — it
 * is what a spine wall is made of — so a ground can carry its own line (`field.rock`).
 */
const s: FieldSample = { h: 0, dx: 0, dz: 0 };
const DEG = 180 / Math.PI;

export function rockAt(f: Field, x: number, z: number, params: Params): number {
  if (!f.real) return 0;
  const R = params.rock;
  sampleField(f, x, z, s);
  const h = s.h;
  let slope = dm.atan(Math.sqrt(s.dx * s.dx + s.dz * s.dz)) * DEG + valueNoise(x / R.patch, z / R.patch) * R.noise;
  const r = R.hollowR;
  const ring = sampleField(f, x + r, z, s).h + sampleField(f, x - r, z, s).h + sampleField(f, x, z + r, s).h + sampleField(f, x, z - r, s).h;
  let held = Math.min(R.hollowMax, Math.max(-R.hollowMax, ((ring / 4 - h) / r) * R.hollow));
  // Under 0 on a rib or an edge: scoured, by the rule. A ground can say how much of that is so
  // on it — where snow builds on its ribs instead (a spine), none.
  if (held < 0 && f.rock && f.rock.scour !== undefined) held *= f.rock.scour;
  slope -= held;
  const from = f.rock ? f.rock.from : R.from;
  const to = f.rock ? f.rock.to : R.to;
  const t = Math.min(1, Math.max(0, (slope - from) / Math.max(to - from, 1e-6)));
  return t * t * (3 - 2 * t);
}

/**
 * Rock under a contact at (x, z). On stepped cliff (cliff.ts) the step's own face decides: a
 * ledge is level enough to hold snow and is ridden, a riser is rock. Elsewhere `rockAt`.
 */
export function rockUnder(f: Field, x: number, z: number, contact: Contact, params: Params): number {
  const r = rockAt(f, x, z, params);
  if (contact.cliff <= 0 || !f.real) return r;
  return r + (stoneAt(contact.normal.y, params) - r) * contact.cliff;
}

/** Rock, 0..1, of a face by its steepness alone: `ny`, the y of its unit normal. */
export function stoneAt(ny: number, params: Params): number {
  const R = params.rock;
  const slope = dm.acos(Math.min(1, Math.max(-1, ny))) * DEG;
  const t = Math.min(1, Math.max(0, (slope - R.from) / Math.max(R.to - R.from, 1e-6)));
  return t * t * (3 - 2 * t);
}

/** Integer hash of a lattice point to −1..1: no transcendentals, the same on every machine. */
function hash(i: number, j: number): number {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/** Smooth value noise in −1..1, so the rock line breaks up instead of following a contour. */
function valueNoise(u: number, v: number): number {
  const i = Math.floor(u);
  const j = Math.floor(v);
  const fu = u - i;
  const fv = v - j;
  const su = fu * fu * (3 - 2 * fu);
  const sv = fv * fv * (3 - 2 * fv);
  const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * su;
  const b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * su;
  return a + (b - a) * sv;
}
