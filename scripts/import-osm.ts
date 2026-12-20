/**
 * A real place's outlines, from OpenStreetMap, in the game's frame:
 * `node scripts/import-osm.ts [laax | mielakka | kuusankoski]` writes parks/reference/<site>.json.
 *
 * Reference only — nothing in the game loads it. scripts/build-laax.ts places the two pipes
 * from Laax's outlines (their top ends and axes), and docs/laax-park-plan.md §3 is that file
 * as a table. Mielakka's are its runs, its lifts and its buildings (docs/mielakka-reference.md);
 * scripts/import-osm-lifts.ts makes parks/lifts/mielakka.json from the lifts among them.
 * Kuusankoski's are its woods and scrub, its fields and stands, and every tree the map marks by
 * itself, with its floodlight masts, flagpoles and fence gates (`trees`, `masts`, `flagpoles`,
 * `gates`: nodes inside a box, not ways).
 * Run it again to see whether the map has moved.
 *
 * © OpenStreetMap contributors, ODbL. Fetched from an Overpass API mirror, or from
 * OpenStreetMap's own API when none answers.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { frame, KUUSANKOSKI_FRAME, LAAX_FRAME, MIELAKKA_FRAME, tm35fin } from './swisstopo.ts';

/**
 * A way read: its name here; for a lift, which kind it is (scripts/import-osm-lifts.ts); for
 * woodland, `area` — 'forest' an outline trees stand inside, 'scrub' one of low growth,
 * 'clearing' a hole in either (scripts/osm-trees.ts).
 */
type WayDef = string | { name: string; lift?: string; area?: 'forest' | 'scrub' | 'clearing' };
const FOREST: WayDef = { name: 'forest', area: 'forest' };
const SCRUB: WayDef = { name: 'scrub', area: 'scrub' };
const CLEARING: WayDef = { name: 'clearing', area: 'clearing' };
// `trees`: a box (south, west, north, east, °) whose single mapped trees, masts, flagpoles and gates are read too.
type Site = { frame: { top: [number, number]; bearing: number }; grid: string; project: (lat: number, lon: number) => [number, number]; ways: Record<number, WayDef>; trees?: [number, number, number, number] };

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
  kuusankoski: {
    frame: KUUSANKOSKI_FRAME,
    grid: 'ETRS-TM35FIN',
    project: tm35fin,
    trees: [60.9115, 26.6, 60.919, 26.6185],
    ways: {
      343018304: 'Urheilupuisto, area',
      162559205: 'Running track',
      162559361: 'Football pitch',
      162559439: 'Pesäpallo field',
      162559354: 'Tennis court, west',
      162559484: 'Tennis court, east',
      784811516: 'Bleachers, grandstand',
      784811515: 'Bleachers, between the fields',
      784811517: 'Bleachers, pesäpallo, 1',
      784811518: 'Bleachers, pesäpallo, 2',
      784811519: 'Bleachers, pesäpallo, home',
      162559363: 'Grandstand roof',
      162559381: 'Pesäpallo stand roof',
      162559166: 'Kiosk',
      162559219: 'Swimming hall',
      162559162: 'Urheilutalo',
      162559228: 'Ice hall',
      162559371: 'Tennis hall',
      162559210: 'Store',
      162559373: 'School',
      162559456: 'Steps, south',
      162559409: 'Steps, east',
      162559279: 'Retaining wall, 1',
      162559384: 'Retaining wall, 2',
      // Fences: open ways, which scripts/osm-trees.ts keeps trees off as it does a run's line.
      ...Object.fromEntries([162559273, 162559326, 162559330, 162559392, 162559438, 162559528, 343018287].map((id): [number, WayDef] => [id, 'Fence'])),
      // Every natural=wood and landuse=forest outline that reaches the 2 m ground, and the scrub.
      ...Object.fromEntries([162559179, 162559252, 162559336, 162559362, 162559462, 162559466, 162559583, 195733606, 195736601, 195738343, 197502133].map((id): [number, WayDef] => [id, FOREST])),
      ...Object.fromEntries([162559245, 195736654, 789880821, 1215769308].map((id): [number, WayDef] => [id, SCRUB])),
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

/**
 * The single things the map marks as nodes inside a box: trees, floodlight masts, flagpoles and
 * the gates in fences. From an Overpass mirror, or OpenStreetMap's own map call.
 */
const NODES: Record<string, [string, string]> = { trees: ['natural', 'tree'], masts: ['man_made', 'mast'], flagpoles: ['man_made', 'flagpole'], gates: ['barrier', 'gate'] };
type Node = { type: string; lat: number; lon: number; tags?: Record<string, string> };
async function fetchNodes([s, w, n, e]: [number, number, number, number]): Promise<Node[]> {
  const wanted = (el: Node): boolean => el.type === 'node' && Object.values(NODES).some(([k, v]) => el.tags?.[k] === v);
  const query = `[out:json][timeout:50];(${Object.values(NODES).map(([k, v]) => `node[${k}=${v}](${s},${w},${n},${e});`).join('')});out;`;
  for (const url of MIRRORS) {
    try {
      const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'User-Agent': 'osm-outline-import/1.0' } });
      if (!res.ok) continue;
      const json = (await res.json()) as { elements?: Node[] };
      if (json.elements) return json.elements.filter(wanted);
    } catch {
      // try the next mirror
    }
  }
  const res = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${w},${s},${e},${n}`, { headers: { 'User-Agent': 'osm-outline-import/1.0' } });
  if (!res.ok) throw new Error(`nodes: no Overpass mirror answered, and OpenStreetMap's map call says ${res.status}`);
  return (((await res.json()) as { elements?: Node[] }).elements ?? []).filter(wanted);
}
// Each kind's places, sorted, so the file is the same whichever source answered. `trees` is read by scripts/osm-trees.ts.
const nodes = SITE.trees ? await fetchNodes(SITE.trees) : undefined;
const placed = nodes
  ? Object.fromEntries(
      Object.entries(NODES).map(([name, [k, v]]) => [
        name,
        nodes
          .filter((el) => el.tags?.[k] === v)
          .map((t): [number, number] => {
            const [x, z] = toGame(...SITE.project(t.lat, t.lon));
            return [round(x), round(z)];
          })
          .sort((p, q) => p[0] - q[0] || p[1] - q[1]),
      ]),
    )
  : {};
if (nodes) console.log(Object.entries(placed).map(([name, list]) => `${list.length} ${name}`).join(', '));

const out = {
  name: NAME,
  source: '© OpenStreetMap contributors, ODbL; ways by id, via the Overpass API',
  frame: `x right of the centre line looking down the fall line, z down from the top (−); top ${SITE.grid} ${SITE.frame.top.join(' ')}, fall line ${SITE.frame.bearing}°`,
  features,
  ...placed,
};
mkdirSync(new URL('../parks/reference/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../parks/reference/${NAME}.json`, import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(`wrote ${features.length} outlines -> parks/reference/${NAME}.json`);
