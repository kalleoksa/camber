/**
 * A real place's outlines, from OpenStreetMap, in the game's frame:
 * `node scripts/import-osm.ts [laax | mielakka]` writes parks/reference/<site>.json.
 *
 * Reference only — nothing in the game loads it. scripts/build-laax.ts places the two pipes
 * from Laax's outlines (their top ends and axes), and docs/laax-park-plan.md §3 is that file
 * as a table. Mielakka's are its runs, its lifts and its buildings (docs/mielakka-reference.md);
 * scripts/import-osm-lifts.ts makes parks/lifts/mielakka.json from the lifts among them.
 * Run it again to see whether the map has moved.
 *
 * © OpenStreetMap contributors, ODbL. Fetched from an Overpass API mirror, or from
 * OpenStreetMap's own API when none answers.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { frame, LAAX_FRAME, MIELAKKA_FRAME } from './swisstopo.ts';

/**
 * A way read: its name here; for a lift, which kind it is (scripts/import-osm-lifts.ts); for
 * woodland, `area` — 'forest' an outline trees stand inside, 'clearing' a hole in one
 * (scripts/osm-trees.ts).
 */
type WayDef = string | { name: string; lift?: string; area?: 'forest' | 'clearing' };
const FOREST: WayDef = { name: 'forest', area: 'forest' };
const CLEARING: WayDef = { name: 'clearing', area: 'clearing' };
type Site = { frame: { top: [number, number]; bearing: number }; grid: string; project: (lat: number, lon: number) => [number, number]; ways: Record<number, WayDef> };

/** The ways read, by OpenStreetMap id. */
const SITES: Record<string, Site> = {
  laax: {
    frame: LAAX_FRAME,
    grid: 'LV95',
    project: lv95,
    ways: {
      473080702: 'Superpipe',
      473080703: 'MiniPipe',
      334944005: 'Pipe Lift',
      29992713: 'Piste 60, Snowpark Curnius',
      29992715: 'Snowpark Curnius, park line',
      473080704: 'Snowpark Curnius, area',
      1102988551: 'Snowpark Ils Plauns, area',
      1102988552: 'Snowpark Ils Plauns, park line',
    },
  },
  mielakka: {
    frame: MIELAKKA_FRAME,
    grid: 'ETRS-TM35FIN',
    project: tm35fin,
    ways: {
      144870143: 'Mielakan Rinnekeskus, area',
      343216644: 'Kilparinne',
      343216645: 'Turistirinne',
      343216646: 'Vauhtirinne',
      343216653: 'Harjoitusrinne',
      343216652: 'Lastenmaa, slope',
      343217735: 'Pulkkamäki',
      343216647: 'Pohjoisrinne',
      343216649: 'Street',
      343216650: 'Snowpark',
      343216648: 'Siirtymäreitti',
      263232460: { name: 'Front T-bar, south', lift: 'tbar' },
      263232463: { name: 'Front T-bar, north', lift: 'tbar' },
      144870145: { name: 'North T-bar', lift: 'tbar' },
      343216651: { name: 'Lastenmaa', lift: 'carpet' },
      155135122: 'Suksivuokraamo (rental)',
      155135115: 'Lift station building',
      155135092: 'Restaurant',
      155135194: 'Kota',
      1182526150: 'Steps to the kota',
      // Every landuse=forest and natural=wood outline that reaches the 2 m ground, and the holes
      // of the one that is a multipolygon (relation 7297349, outer way 40350850).
      ...Object.fromEntries([40350832, 40350843, 40350850, 144883110, 144979643, 144979658, 147397090, 155135079, 155135100, 155135248, 155135258, 155135266, 155136387, 155145352, 155145353, 155146289, 164480395, 164480396, 184128319, 184128320, 223378713, 1274272664, 1274272665, 1275043516].map((id) => [id, FOREST])),
      232527929: CLEARING,
      232528090: CLEARING,
    },
  },
};
const NAME = process.argv[2] ?? 'laax';
const SITE = SITES[NAME];
if (!SITE) throw new Error(`usage: node scripts/import-osm.ts [${Object.keys(SITES).join(' | ')}]`);
const WAYS = SITE.ways;
const MIRRORS = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

/** WGS84 → LV95, swisstopo's approximate formulas: good to about a metre. */
function lv95(lat: number, lon: number): [number, number] {
  const p = (lat * 3600 - 169028.66) / 10000;
  const l = (lon * 3600 - 26782.5) / 10000;
  const e = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l * l * l;
  const n = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p * p * p;
  return [e, n];
}

/**
 * WGS84 → ETRS-TM35FIN (EPSG:3067): transverse Mercator on GRS80, central meridian 27° E, scale
 * 0.9996, false easting 500 km (Krüger's series to n³: millimetres at this width).
 */
function tm35fin(lat: number, lon: number): [number, number] {
  const f = 1 / 298.257222101;
  const n = f / (2 - f);
  const A = (6378137 / (1 + n)) * (1 + (n * n) / 4 + n ** 4 / 64);
  const alpha = [n / 2 - (2 * n * n) / 3 + (5 * n ** 3) / 16, (13 * n * n) / 48 - (3 * n ** 3) / 5, (61 * n ** 3) / 240];
  const phi = (lat * Math.PI) / 180;
  const dl = ((lon - 27) * Math.PI) / 180;
  const c = (2 * Math.sqrt(n)) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - c * Math.atanh(c * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(dl));
  const eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let e = eta;
  let nn = xi;
  alpha.forEach((a, j) => {
    e += a * Math.cos(2 * (j + 1) * xi) * Math.sinh(2 * (j + 1) * eta);
    nn += a * Math.sin(2 * (j + 1) * xi) * Math.cosh(2 * (j + 1) * eta);
  });
  return [500000 + 0.9996 * A * e, 0.9996 * A * nn];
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
  return fromOsm();
}

/** The same ways from OpenStreetMap's own API: the ways' node lists, then the nodes. */
async function fromOsm(): Promise<Way[]> {
  const api = 'https://api.openstreetmap.org/api/0.6';
  const get = async <T>(url: string): Promise<T[]> => {
    const res = await fetch(url, { headers: { 'User-Agent': 'osm-outline-import/1.0' } });
    if (!res.ok) throw new Error(`no Overpass mirror answered, and ${url.split('?')[0]} says ${res.status}`);
    return ((await res.json()) as { elements?: T[] }).elements ?? [];
  };
  const ways = await get<{ id: number; nodes: number[] }>(`${api}/ways.json?ways=${Object.keys(WAYS).join(',')}`);
  const at = new Map<number, { lat: number; lon: number }>();
  const ids = [...new Set(ways.flatMap((w) => w.nodes))];
  for (let i = 0; i < ids.length; i += 200) for (const n of await get<{ id: number; lat: number; lon: number }>(`${api}/nodes.json?nodes=${ids.slice(i, i + 200).join(',')}`)) at.set(n.id, n);
  return ways.map((w) => ({ type: 'way', id: w.id, geometry: w.nodes.map((id) => at.get(id) ?? { lat: NaN, lon: NaN }) }));
}

const toGame = frame(SITE.frame).toGame;
const round = (v: number): number => Math.round(v * 10) / 10;
const features = (await fetchWays())
  .filter((w) => WAYS[w.id] !== undefined && w.geometry)
  .sort((a, b) => a.id - b.id)
  .map((w) => {
    const points = (w.geometry ?? []).map((g) => {
      const [x, z] = toGame(...SITE.project(g.lat, g.lon));
      return [round(x), round(z)] as [number, number];
    });
    const closed = points.length > 2 && points[0]?.[0] === points[points.length - 1]?.[0] && points[0]?.[1] === points[points.length - 1]?.[1];
    const def = WAYS[w.id];
    return typeof def === 'object' ? { name: def.name, way: w.id, ...(def.lift ? { lift: def.lift } : {}), ...(def.area ? { area: def.area } : {}), closed, points } : { name: def, way: w.id, closed, points };
  });

for (const f of features) {
  const xs = f.points.map((p) => p[0]);
  const zs = f.points.map((p) => p[1]);
  console.log(`${String(f.name).padEnd(32)} x ${Math.min(...xs).toFixed(0)}..${Math.max(...xs).toFixed(0)}  z ${Math.max(...zs).toFixed(0)}..${Math.min(...zs).toFixed(0)}  (${f.points.length} points${f.closed ? ', closed' : ''})`);
}

const out = {
  name: NAME,
  source: '© OpenStreetMap contributors, ODbL; ways by id, via the Overpass API',
  frame: `x right of the centre line looking down the fall line, z down from the top (−); top ${SITE.grid} ${SITE.frame.top.join(' ')}, fall line ${SITE.frame.bearing}°`,
  features,
};
mkdirSync(new URL('../parks/reference/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../parks/reference/${NAME}.json`, import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(`wrote ${features.length} outlines -> parks/reference/${NAME}.json`);
