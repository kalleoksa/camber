import type { SceneryFile } from '../render/scenery.ts';
import { addDem, type DemFile } from '../sim/dem.ts';
import { addLifts, type LiftFile } from '../sim/lifts.ts';
import { addTrees, type TreeFile } from '../sim/trees.ts';
import { layoutFromSlope, type Layout } from './layout.ts';
import { PARK } from './park.ts';
import { SLOPESTYLE } from './slopestyle.ts';
import { SOCHI } from './sochi.ts';

const DOWN = Math.PI; // nose down the fall line (-Z)

/** The old home park, the fallback: starts lined up in the jump line, straight at the first kicker. */
export const HOME: Layout = {
  ...layoutFromSlope('home', PARK, { x: PARK.kickers?.[0]?.x ?? 0, z: 0, heading: DOWN }),
  about: { title: 'Home', line: 'The old home park: gap jumps three lanes wide, a short halfpipe and a rail lane', group: 'test' },
};

/** The hand-built parks as layouts, by the name ?park= takes. */
export const PARKS: Record<string, Layout> = {
  home: HOME,
  slopestyle: {
    ...layoutFromSlope('slopestyle', SLOPESTYLE, { x: 0, z: 0, heading: DOWN }),
    about: { title: 'Slopestyle', line: 'The first park: one small slopestyle line, hand placed', group: 'test' },
  },
  sochi: {
    ...layoutFromSlope('sochi', SOCHI, { x: 0, z: 0, heading: DOWN }),
    about: { title: 'Sochi 2014', line: 'The Olympic slopestyle course from the FIS plans: three jib sections, three twin kickers', group: 'park' },
  },
};

// Real ground (parks/ground/, scripts/import-dem.ts) its trees (parks/trees/) and lifts (parks/lifts/) first: a layout or a take on it bakes from these.
const grounds = import.meta.glob<DemFile>('../../parks/ground/*.json', { eager: true, import: 'default' });
for (const g of Object.values(grounds)) addDem(g);
const trees = import.meta.glob<TreeFile>('../../parks/trees/*.json', { eager: true, import: 'default' });
for (const t of Object.values(trees)) addTrees(t);
const lifts = import.meta.glob<LiftFile>('../../parks/lifts/*.json', { eager: true, import: 'default' });
for (const l of Object.values(lifts)) addLifts(l);

// What stands round real ground (parks/scenery/, scripts/import-scenery.ts), by the ground's name.
// Render only, and fetched when a park on that ground is opened.
const scenery = import.meta.glob<SceneryFile>('../../parks/scenery/*.json', { import: 'default' });
export function sceneryFor(layout: Layout): Promise<SceneryFile> | undefined {
  const name = layout.ground.field?.dem?.name;
  return name ? scenery[`../../parks/scenery/${name}.json`]?.() : undefined;
}

// Every layout in parks/ (the park editor's exports, scripts/build-talma.ts), by its name.
const files = import.meta.glob<Layout>('../../parks/*.json', { eager: true, import: 'default' });
for (const layout of Object.values(files)) PARKS[layout.name] = layout;
