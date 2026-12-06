import { readdirSync, readFileSync } from 'node:fs';
import { addDem, type DemFile } from '../src/sim/dem.ts';
import { addLifts, type LiftFile } from '../src/sim/lifts.ts';
import { addTrees, type TreeFile } from '../src/sim/trees.ts';

/** Node's side of what src/park/parks.ts does in the browser: every parks/ground/, parks/trees/ and parks/lifts/ file. */
export function loadGround(): void {
  const dir = new URL('../parks/ground/', import.meta.url);
  for (const f of readdirSync(dir)) if (f.endsWith('.json')) addDem(JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as DemFile);
  const trees = new URL('../parks/trees/', import.meta.url);
  for (const f of readdirSync(trees)) if (f.endsWith('.json')) addTrees(JSON.parse(readFileSync(new URL(f, trees), 'utf8')) as TreeFile);
  const lifts = new URL('../parks/lifts/', import.meta.url);
  for (const f of readdirSync(lifts)) if (f.endsWith('.json')) addLifts(JSON.parse(readFileSync(new URL(f, lifts), 'utf8')) as LiftFile);
}
