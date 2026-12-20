import { fnv64 } from './dem.ts';
import type { DemRef } from './dem.ts';

/**
 * Real trees (scripts/import-scenery.ts, parks/trees/), solid in the sim (obstacles.ts). Named by
 * a FieldConfig like its ground, with a checksum, so a take replays among the exact trees it was
 * ridden in.
 */
export type TreeFile = {
  name: string;
  source: string;
  count: number;
  xz: string; // base64, little-endian Int16 x then z per tree, in xzStep m
  xzStep: number;
  height: string; // base64, Uint8 per tree, in heightStep m
  heightStep: number;
  // The last `brush` of them are bushes and grass: they stand where the file has them and are
  // ridden through — drawn (render/scenery.ts), never solid.
  brush?: number;
  checksum: string;
};

export type TreeData = { count: number; brush: number; x: Float64Array; z: Float64Array; h: Float64Array };
const loaded = new Map<string, TreeData>();
const key = (r: DemRef): string => `${r.name}:${r.checksum}`;

export function treesChecksum(f: Omit<TreeFile, 'checksum' | 'name' | 'source'>): string {
  return fnv64(`${f.count},${f.xzStep},${f.heightStep},${f.xz},${f.height}${f.brush ? `,brush ${f.brush}` : ''}`);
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
  const brush = file.brush ?? 0;
  if (brush < 0 || brush > file.count) throw new Error(`trees ${file.name}: ${brush} brush of ${file.count}`);
  loaded.set(key(file), { count: file.count, brush, x, z, h });
}

/** The named trees' positions and heights. Throws if they aren't loaded. */
export function treeData(ref: DemRef): TreeData {
  const d = loaded.get(key(ref));
  if (!d) throw new Error(`trees ${ref.name} (${ref.checksum}) are not loaded: a take or park names trees this build doesn't have`);
  return d;
}
