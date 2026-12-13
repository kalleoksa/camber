import { fnv64, type DemRef } from './dem.ts';

/**
 * Real lifts (scripts/import-lifts.ts, parks/lifts/): stations and pylons, solid in the sim
 * (obstacles.ts) and drawn by render/lifts.ts. Named by a FieldConfig with a checksum, like the
 * ground and the trees.
 */
export type LiftKind = {
  pylonHeight: number; // m, ground to the cables
  pylonRadius: number; // m, solid at the foot
  gauge: number; // m between the up and the down cable
  station: [number, number, number]; // m: length along the line, width across, height
  lamp?: number; // render only: a row of light poles, not a lift — m across the lit head on each pole's arm, and no station drawn at its ends
};
export type Lift = {
  name: string;
  kind: string; // a key of LiftFile.kinds
  points: [number, number, number][]; // x, z, ground (m, game frame): a station, the pylons, a station
};
export type LiftFile = {
  name: string;
  source: string;
  kinds: Record<string, LiftKind>;
  lifts: Lift[];
  checksum: string;
};

const loaded = new Map<string, LiftFile>();
const key = (r: DemRef): string => `${r.name}:${r.checksum}`;

export function liftsChecksum(f: Pick<LiftFile, 'kinds' | 'lifts'>): string {
  return fnv64(JSON.stringify({ kinds: f.kinds, lifts: f.lifts }));
}

/** Keeps a lift file for `liftFile`. Throws if it doesn't match its checksum. */
export function addLifts(file: LiftFile): void {
  const sum = liftsChecksum(file);
  if (sum !== file.checksum) throw new Error(`lifts ${file.name}: checksum ${sum}, file says ${file.checksum}`);
  loaded.set(key(file), file);
}

export function liftFile(ref: DemRef): LiftFile {
  const f = loaded.get(key(ref));
  if (!f) throw new Error(`lifts ${ref.name} (${ref.checksum}) are not loaded: a take or park names lifts this build doesn't have`);
  return f;
}
