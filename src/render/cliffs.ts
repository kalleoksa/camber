import type { Params } from '../sim/params.ts';

/**
 * Rock drawn as cliff rather than as a grey ramp: where the ground is rock (sim/rock.ts), its
 * height is snapped into steps — a near-level ledge, then a riser — the way strata weather out
 * of a face. Noise moves the steps off the contours so the bands wander and break. Render only:
 * the sim rides the unstepped ground, and on rock that is a crash anyway.
 */
export function cliffHeight(x: number, z: number, h: number, rock: number, p: Params): number {
  const C = p.cliff;
  if (rock <= C.from || C.mix <= 0 || C.step <= 0) return h;
  const u = (rock - C.from) / (1 - C.from);
  const w = u * u * (3 - 2 * u) * C.mix;
  const warp = (noise(x / C.warpSize, z / C.warpSize) + 0.5 * noise(x / (C.warpSize * 0.37) + 31, z / (C.warpSize * 0.37) - 17)) * C.warp;
  const f = (h + warp) / C.step;
  const band = Math.floor(f);
  const t = f - band;
  const k = C.sharp * (0.7 + 0.6 * hash(band, 7)); // each band its own ledge-to-riser shape
  // t^k is flat for most of the step, then rises: a ledge, then a riser. Centred on the ground.
  const stepped = (band + Math.pow(t, k) + 0.5 - 1 / (k + 1)) * C.step - warp;
  return h + (stepped - h) * w;
}

/** The sliders that change the cliff's shape (not its snow): a change rebuilds the terrain mesh. */
export function cliffKey(p: Params): string {
  const C = p.cliff;
  return `${C.mix},${C.from},${C.step},${C.sharp},${C.warp},${C.warpSize}`;
}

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
