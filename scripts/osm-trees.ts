/**
 * Trees where there is no surface model to find them in (scripts/import-scenery.ts finds real
 * ones): `plantTrees` fills OpenStreetMap's forest outlines (parks/reference/<site>.json,
 * scripts/import-osm.ts) with trees, and `writeTrees` writes them as parks/trees/<site>.json.
 * Called by the site's build script, which knows what has to stay clear — and writes the trees
 * only with the park that names them, so the two on disk are never out of step.
 *
 * The forest's edges are real, hand-traced from aerial photos; the trees in it are not. One
 * stands in each `spacing` m square, moved up to `jitter` m off its middle, `height` m tall, all
 * from the seeded PRNG, so the same call plants the same forest. None within `clear` m of a run
 * or a lift the map draws, or of what the caller lists (its own lines, its buildings).
 *
 * A site may plant more than one kind of growth (`area`: the map's woods, or its scrub) and stand
 * the trees the map marks one by one (`singleTrees`): `standTrees` gives each as a list, and
 * `treeFile` makes one file of them.
 *
 * © OpenStreetMap contributors, ODbL.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRng, next, nextSigned } from '../src/sim/rng.ts';
import { treesChecksum, type TreeFile } from '../src/sim/trees.ts';

export type Planting = {
  seed: number;
  x: [number, number]; // m, the ground planted: across
  z: [number, number]; // and from its top (z0) down to z1
  spacing: number; // m between trees
  jitter: number; // m a tree stands off its square's middle, at most
  height: [number, number]; // m
  clear: { run: number; lift: number }; // m off a run's line, a lift's line
  keepOff: { points: [number, number][]; by: number }[]; // the caller's own: m off each line
  also?: [number, number, number][]; // trees stood by hand, where a picture shows them and the map's outline doesn't reach: x, z, m tall
  area?: 'forest' | 'scrub'; // which of the map's outlines are planted: its woods (the default) or its scrub
};
/** A tree: x, z, m tall. */
export type Tree = [number, number, number];
type Ref = { frame: string; features: Feature[]; trees?: [number, number][] };
const refOf = (site: string): Ref => JSON.parse(readFileSync(new URL(`../parks/reference/${site}.json`, import.meta.url), 'utf8')) as Ref;

type Feature = { name: string; lift?: string; area?: 'forest' | 'scrub' | 'clearing'; closed: boolean; points: [number, number][] };

function inside(p: [number, number][], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, k = p.length - 1; i < p.length; k = i++) {
    const [ax = 0, az = 0] = p[i] ?? [];
    const [bx = 0, bz = 0] = p[k] ?? [];
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) c = !c;
  }
  return c;
}

function off(p: [number, number][], x: number, z: number): number {
  let near = Infinity;
  for (let i = 0; i + 1 < p.length; i++) {
    const [ax = 0, az = 0] = p[i] ?? [];
    const [bx = 0, bz = 0] = p[i + 1] ?? [];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)));
    near = Math.min(near, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
  }
  return near;
}

/** The map's lines trees are kept off: a lift, or a run (every open way that is not an area's). */
const mapLines = (ref: Ref, clear: Planting['clear']): Planting['keepOff'] => ref.features.filter((f) => !f.closed && !f.area).map((f) => ({ points: f.points, by: f.lift ? clear.lift : clear.run }));

/** The trees of one planting: one a square inside the map's outlines of `P.area`, and `P.also`. */
export function standTrees(site: string, P: Planting): Tree[] {
  const ref = refOf(site);
  const forests = ref.features.filter((f) => f.area === (P.area ?? 'forest'));
  const clearings = ref.features.filter((f) => f.area === 'clearing');
  const keepOff = [...mapLines(ref, P.clear), ...P.keepOff];
  const rng = createRng(P.seed);
  const out: Tree[] = [];
  for (let z = P.z[0] - P.spacing / 2; z > P.z[1]; z -= P.spacing) {
    for (let x = P.x[0] + P.spacing / 2; x < P.x[1]; x += P.spacing) {
      // Three numbers a square whether or not a tree stands in it, so moving a line moves no other tree.
      const tx = x + nextSigned(rng) * P.jitter;
      const tz = z + nextSigned(rng) * P.jitter;
      const h = P.height[0] + next(rng) * (P.height[1] - P.height[0]);
      if (!forests.some((f) => inside(f.points, tx, tz)) || clearings.some((f) => inside(f.points, tx, tz))) continue;
      if (keepOff.some((k) => off(k.points, tx, tz) < k.by)) continue;
      out.push([tx, tz, h]);
    }
  }
  out.push(...(P.also ?? []));
  return out;
}

/**
 * The trees the map marks one by one (parks/reference/<site>.json `trees`), where they stand:
 * those inside `x` and `z` and off `keepOff`. The map gives none a height: `height` m, seeded.
 */
export function singleTrees(site: string, P: Pick<Planting, 'seed' | 'x' | 'z' | 'height' | 'keepOff'>): Tree[] {
  const rng = createRng(P.seed);
  const out: Tree[] = [];
  for (const [x, z] of refOf(site).trees ?? []) {
    const h = P.height[0] + next(rng) * (P.height[1] - P.height[0]); // a number a tree, kept or not
    if (x < P.x[0] || x > P.x[1] || z > P.z[0] || z < P.z[1]) continue;
    if (P.keepOff.some((k) => off(k.points, x, z) < k.by)) continue;
    out.push([x, z, h]);
  }
  return out;
}

/** `trees` as a file, `what` saying where they are from. The last `brush` of them are bushes and grass, ridden through (sim/trees.ts). */
export function treeFile(site: string, trees: Tree[], what: string, brush = 0): TreeFile {
  const xs = trees.map((t) => t[0]);
  const zs = trees.map((t) => t[1]);
  const hs = trees.map((t) => t[2]);
  const count = xs.length;
  const xz = Buffer.alloc(count * 4);
  const th = Buffer.alloc(count);
  for (let k = 0; k < count; k++) {
    xz.writeInt16LE(Math.round((xs[k] ?? 0) / 0.5), 4 * k);
    xz.writeInt16LE(Math.round((zs[k] ?? 0) / 0.5), 4 * k + 2);
    th.writeUInt8(Math.round((hs[k] ?? 0) / 0.25), k);
  }
  const body = { count, xz: xz.toString('base64'), xzStep: 0.5, height: th.toString('base64'), heightStep: 0.25, ...(brush > 0 ? { brush } : {}) };
  return { name: site, source: `© OpenStreetMap contributors, ODbL: ${what}; ${refOf(site).frame.split('; ')[1] ?? ''}`, ...body, checksum: treesChecksum(body) };
}

export function plantTrees(site: string, P: Planting): TreeFile {
  const forests = refOf(site).features.filter((f) => f.area === (P.area ?? 'forest'));
  return treeFile(site, standTrees(site, P), `forest outlines (${forests.length} ways), planted by scripts/osm-trees.ts, seed ${P.seed} — the edges are the map's, the trees are not real ones`);
}

export function writeTrees(file: TreeFile): void {
  mkdirSync(new URL('../parks/trees/', import.meta.url), { recursive: true });
  writeFileSync(new URL(`../parks/trees/${file.name}.json`, import.meta.url), JSON.stringify(file) + '\n');
}
