import type { Field } from './heightfield.ts';

/**
 * Real ground: a terrain model (scripts/import-dem.ts) already turned into the game's frame, fall
 * line toward −Z, stored as its own file in parks/ground/. A FieldConfig names it by `DemRef`
 * instead of carrying ~200 kB of heights, so parks and takes stay small; the checksum makes sure
 * a take replays on the exact ground it was recorded on.
 */
export type DemFile = {
  name: string;
  source: string; // where the heights come from, for people
  cols: number;
  rows: number;
  x0: number; // m, x of column 0
  z0: number; // m, z of row 0 (rows run downhill, −Z)
  cell: number; // m between nodes
  base: number; // m, height of a stored 0
  step: number; // m per stored unit
  data: string; // base64, little-endian Uint16 per node, row by row
  checksum: string;
};

export type DemRef = { name: string; checksum: string };

const loaded = new Map<string, Field>();

/** FNV-1a over everything that decides the heights. */
export function demChecksum(f: Omit<DemFile, 'checksum' | 'name' | 'source'>): string {
  return fnv64(`${f.cols},${f.rows},${f.x0},${f.z0},${f.cell},${f.base},${f.step},${f.data}`);
}

/** FNV-1a, twice with different seeds: 16 hex digits. */
export function fnv64(s: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

/** Decodes a ground file and keeps it for `demField`. Throws if its heights don't match its checksum. */
export function addDem(file: DemFile): void {
  const sum = demChecksum(file);
  if (sum !== file.checksum) throw new Error(`ground ${file.name}: checksum ${sum}, file says ${file.checksum}`);
  const bytes = atob(file.data);
  const n = file.cols * file.rows;
  if (bytes.length !== n * 2) throw new Error(`ground ${file.name}: ${bytes.length / 2} heights for ${file.cols} × ${file.rows}`);
  const h = new Float64Array(n);
  for (let i = 0; i < n; i++) h[i] = file.base + file.step * (bytes.charCodeAt(2 * i) | (bytes.charCodeAt(2 * i + 1) << 8));
  loaded.set(key(file), { cols: file.cols, rows: file.rows, x0: file.x0, z0: file.z0, cell: file.cell, h });
}

export function demField(ref: DemRef): Field {
  const f = loaded.get(key(ref));
  if (!f) throw new Error(`ground ${ref.name} (${ref.checksum}) is not loaded: a take or park names ground this build doesn't have`);
  return f;
}

const key = (r: DemRef): string => `${r.name}:${r.checksum}`;
