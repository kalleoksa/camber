import { readdirSync, readFileSync } from 'node:fs';
import { addDem, type DemFile } from '../src/sim/dem.ts';
import { addTrees, type TreeFile } from '../src/sim/trees.ts';

/** Node's side of what src/park/parks.ts does in the browser: every parks/ground/*.json and parks/trees/*.json. */
export function loadGround(): void {
  const dir = new URL('../parks/ground/', import.meta.url);
  for (const f of readdirSync(dir)) if (f.endsWith('.json')) addDem(JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as DemFile);
  const trees = new URL('../parks/trees/', import.meta.url);
  for (const f of readdirSync(trees)) if (f.endsWith('.json')) addTrees(JSON.parse(readFileSync(new URL(f, trees), 'utf8')) as TreeFile);
}
