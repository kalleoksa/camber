/**
 * The real Laax park's outlines, from OpenStreetMap, in the game's frame:
 * `node scripts/import-osm.ts` writes parks/reference/laax.json.
 *
 * Reference only — nothing in the game loads it. scripts/build-laax.ts places the two pipes
 * from these outlines (their top ends and axes), and docs/laax-park-plan.md §3 is this file
 * as a table. Run it again to see whether the map has moved.
 *
 * © OpenStreetMap contributors, ODbL. Fetched from an Overpass API mirror.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { frame, LAAX_FRAME } from './swisstopo.ts';

/** The ways read, by OpenStreetMap id. */
const WAYS: Record<number, string> = {
  473080702: 'Superpipe',
  473080703: 'MiniPipe',
  334944005: 'Pipe Lift',
  29992713: 'Piste 60, Snowpark Curnius',
  29992715: 'Snowpark Curnius, park line',
  473080704: 'Snowpark Curnius, area',
  1102988551: 'Snowpark Ils Plauns, area',
  1102988552: 'Snowpark Ils Plauns, park line',
};
const MIRRORS = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

/** WGS84 → LV95, swisstopo's approximate formulas: good to about a metre. */
function lv95(lat: number, lon: number): [number, number] {
  const p = (lat * 3600 - 169028.66) / 10000;
  const l = (lon * 3600 - 26782.5) / 10000;
  const e = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l * l * l;
  const n = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p * p * p;
  return [e, n];
}

type Way = { type: string; id: number; geometry?: { lat: number; lon: number }[] };

async function fetchWays(): Promise<Way[]> {
  const query = `[out:json][timeout:50];way(id:${Object.keys(WAYS).join(',')});out geom;`;
  for (const url of MIRRORS) {
    try {
      const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'User-Agent': 'osm-outline-import/1.0' } });
      if (!res.ok) continue;
      const json = (await res.json()) as { elements?: Way[] };
      if (json.elements && json.elements.length > 0) return json.elements;
    } catch {
      // try the next mirror
    }
  }
  throw new Error('no Overpass mirror answered');
}

const toGame = frame(LAAX_FRAME).toGame;
const round = (v: number): number => Math.round(v * 10) / 10;
const features = (await fetchWays())
  .filter((w) => WAYS[w.id] !== undefined && w.geometry)
  .sort((a, b) => a.id - b.id)
  .map((w) => {
    const points = (w.geometry ?? []).map((g) => {
      const [x, z] = toGame(...lv95(g.lat, g.lon));
      return [round(x), round(z)] as [number, number];
    });
    const closed = points.length > 2 && points[0]?.[0] === points[points.length - 1]?.[0] && points[0]?.[1] === points[points.length - 1]?.[1];
    return { name: WAYS[w.id], way: w.id, closed, points };
  });

for (const f of features) {
  const xs = f.points.map((p) => p[0]);
  const zs = f.points.map((p) => p[1]);
  console.log(`${String(f.name).padEnd(32)} x ${Math.min(...xs).toFixed(0)}..${Math.max(...xs).toFixed(0)}  z ${Math.max(...zs).toFixed(0)}..${Math.min(...zs).toFixed(0)}  (${f.points.length} points${f.closed ? ', closed' : ''})`);
}

const out = {
  name: 'laax',
  source: '© OpenStreetMap contributors, ODbL; ways by id, via the Overpass API',
  frame: `x right of the centre line looking down the fall line, z down from the top (−); top LV95 ${LAAX_FRAME.top.join(' ')}, fall line ${LAAX_FRAME.bearing}°`,
  features,
};
mkdirSync(new URL('../parks/reference/', import.meta.url), { recursive: true });
writeFileSync(new URL('../parks/reference/laax.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(`wrote ${features.length} outlines -> parks/reference/laax.json`);
