import { readdirSync, readFileSync } from 'node:fs';
import { addDem, type DemFile } from '../src/sim/dem.ts';

/** Node's side of what src/park/parks.ts does in the browser: every parks/ground/*.json, ready for the bake. */
export function loadGround(): void {
  const dir = new URL('../parks/ground/', import.meta.url);
  for (const f of readdirSync(dir)) if (f.endsWith('.json')) addDem(JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as DemFile);
}
