/**
 * Mielakka's backdrop — the land, the rail yard and the town round the hill, drawn and never
 * solid: `node scripts/import-osm-backdrop.ts <dir with the .xyz.zip tiles> <dir to keep the map in>`
 * writes parks/scenery/mielakka.json (src/render/scenery.ts). docs/mielakka-reference.md §8 is
 * what it is drawn from.
 *
 * - The land: the whole 6 × 6 km map sheet of the National Land Survey's 2 m model (all 36 tiles
 *   of scripts/nls-tiles.py) at 20 m, coloured forest where OpenStreetMap draws forest.
 * - From OpenStreetMap, a band 5.4 km wide through the yard and the town centre: every railway
 *   track, every building as a box on its outline, every mast and chimney.
 * - Made up, by the seeded PRNG: the trains. Rakes of wagons stand on about half the yard's
 *   tracks, each rake one colour, as the yard looks from the hill; and a catenary pole every
 *   60 m along the main line. Which track holds what on any day is nobody's data.
 *
 * The map is read from OpenStreetMap's own API in seven boxes and kept in the second directory,
 * so a second run asks for nothing. © OpenStreetMap contributors, ODbL; National Land Survey of
 * Finland, Elevation model 2 m, CC BY 4.0.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addDem, demField, type DemFile } from '../src/sim/dem.ts';
import { sampleField, type FieldSample } from '../src/sim/heightfield.ts';
import { createRng, next } from '../src/sim/rng.ts';
import { eachPoint, frame, MIELAKKA_FRAME, tileFile, tileRange, tm35fin } from './swisstopo.ts';

const B = {
  name: 'mielakka',
  // The map, as lon0, lat0, lon1, lat1: the first is the hill's own, the rest the yard west and east of it.
  boxes: ['26.7265,60.8580,26.7505,60.8696', '26.690,60.8696,26.715,60.880', '26.715,60.8696,26.740,60.880', '26.740,60.8696,26.765,60.880', '26.765,60.8696,26.790,60.880', '26.690,60.858,26.7265,60.8696', '26.7505,60.858,26.790,60.8696'],
  sheet: { e: [482, 487] as [number, number], n: [6744, 6749] as [number, number] }, // km, the tiles
  cell: 20, // m between the land's nodes
  seed: 1875, // the year the railway reached Kouvola
  // Buildings already standing in the park as boxes (scripts/build-mielakka.ts): not drawn twice.
  inPark: [155135092, 155135122, 155135115, 1555900946, 1555900947, 155135227, 155135194],
  storey: 3.2, // m, where the map gives levels and no height
  // m tall where the map gives neither, by its `building` value.
  tall: { apartments: 16, house: 5.5, detached: 5.5, residential: 9, industrial: 7, warehouse: 8, retail: 6, commercial: 10, office: 12, garage: 3, garages: 3, shed: 3, service: 2.5, hut: 3, roof: 4, church: 12, school: 9 } as Record<string, number>,
  otherwise: 6,
  // Walls, where the map names no colour: pale renders, brick, the wood colours of Finnish
  // houses; grey sheet for industry. And the sheds along the yard's far side, which the map has
  // grey and the clips show red.
  walls: { homes: [0xe9e4d6, 0xd9c9a3, 0xb5473a, 0xe6d27a, 0x9fb0a6, 0xf0efe9, 0xc98b5e], flats: [0xeeeae0, 0xe2d6bf, 0xb7654a, 0xd9dcd9, 0xcfc3a8], works: [0xa9adb0, 0x8d9296, 0xc3c6c2, 0x7f8589] },
  redSheds: { x: [-520, 420] as [number, number], z: [-770, -960] as [number, number], color: 0x9c2f26 },
  // The trains: a yard or siding track at least `min` m long holds a rake with chance `full`,
  // over `cover` of its length. A rake is one kind of wagon: [m long, m tall, colour].
  trains: {
    min: 70,
    full: 0.55,
    cover: [0.45, 0.95] as [number, number],
    gap: 1.2,
    width: 3,
    kinds: [
      [26, 4.2, 0x2f7d4f], // VR's green coaches and vans
      [26, 4.2, 0x2f7d4f],
      [18, 4, 0x3c8f8a], // blue-green covered wagons
      [14, 3.4, 0x7a4a36], // brown open wagons, timber
      [14, 3.4, 0x55585c], // grey
      [16, 3.8, 0xdfe2de], // white
      [13, 3.6, 0x2b2d30], // tank wagons
      [13, 2.9, 0xb8472a], // containers
    ] as [number, number, number][],
  },
  catenary: { every: 60, height: 7.5, side: 3 }, // m: a pole along the main line, beside the track
  mast: 20, // m, a floodlight mast the map gives no height
};

const [tiles, cache] = process.argv.slice(2);
if (!tiles || !cache) throw new Error('usage: node scripts/import-osm-backdrop.ts <dir with the .xyz.zip tiles> <dir to keep the map in>');

// ---- The map ----
type Tags = Record<string, string>;
type Node = { lat: number; lon: number; tags?: Tags };
type Way = { id: number; nodes: number[]; tags?: Tags };
const nodes = new Map<number, Node>();
const ways = new Map<number, Way>();
mkdirSync(cache, { recursive: true });
for (const [i, box] of B.boxes.entries()) {
  const file = join(cache, `osm-${i}.json`);
  if (!existsSync(file)) {
    const res = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${box}`, { headers: { 'User-Agent': 'osm-outline-import/1.0' } });
    if (!res.ok) throw new Error(`OpenStreetMap says ${res.status} for box ${box}`);
    writeFileSync(file, await res.text());
    console.log(`fetched box ${i}`);
  }
  const json = JSON.parse(readFileSync(file, 'utf8')) as { elements: ({ type: string; id: number } & Partial<Node> & Partial<Way>)[] };
  for (const e of json.elements) {
    if (e.type === 'node' && e.lat !== undefined && e.lon !== undefined) nodes.set(e.id, { lat: e.lat, lon: e.lon, ...(e.tags ? { tags: e.tags } : {}) });
    else if (e.type === 'way' && e.nodes) ways.set(e.id, { id: e.id, nodes: e.nodes, ...(e.tags ? { tags: e.tags } : {}) });
  }
}
const { toGame } = frame(MIELAKKA_FRAME);
const at = (n: Node): [number, number] => toGame(...tm35fin(n.lat, n.lon));
const outline = (w: Way): [number, number][] => w.nodes.flatMap((id) => (nodes.has(id) ? [at(nodes.get(id) as Node)] : []));
// Where the map was read: outside it nothing is known.
const corners = B.boxes.flatMap((b) => {
  const [lon0 = 0, lat0 = 0, lon1 = 0, lat1 = 0] = b.split(',').map(Number);
  return [toGame(...tm35fin(lat0, lon0)), toGame(...tm35fin(lat1, lon1))];
});
const known = { x: [Math.min(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[0]))], z: [Math.max(...corners.map((c) => c[1])), Math.min(...corners.map((c) => c[1]))] };

// ---- The ground ----
const [E0, N0] = [B.sheet.e[0] * 1000, (B.sheet.n[1] + 1) * 1000];
const COLS = (B.sheet.e[1] - B.sheet.e[0] + 1) * 500;
const ROWS = (B.sheet.n[1] - B.sheet.n[0] + 1) * 500;
const raw = new Float32Array(COLS * ROWS).fill(NaN);
for (const t of tileRange(B.sheet.e, B.sheet.n)) {
  const file = tileFile(tiles, t, '2');
  if (!file) throw new Error(`tile ${t}: no .xyz.zip in ${tiles}`);
  eachPoint(file, (e, n, h) => {
    raw[Math.floor((N0 - n) / 2) * COLS + Math.floor((e - E0) / 2)] = h;
  });
}
const [OE, ON] = MIELAKKA_FRAME.top;
/** The survey's height (m above sea level) under a game (x, z); NaN off the sheet. */
function survey(x: number, z: number): number {
  const i = Math.floor((OE + x - E0) / 2);
  const j = Math.floor((N0 - (ON - z)) / 2);
  return i < 0 || j < 0 || i >= COLS || j >= ROWS ? NaN : (raw[j * COLS + i] ?? NaN);
}
// The ridden ground round the park: what stands on it stands on its heights, not the survey's.
const aroundFile = JSON.parse(readFileSync(new URL(`../parks/ground/${B.name}-around.json`, import.meta.url), 'utf8')) as DemFile;
addDem(aroundFile);
const around = demField(aroundFile);
const fs: FieldSample = { h: 0, dx: 0, dz: 0 };
const near = { x: [aroundFile.x0 + 2 * aroundFile.cell, aroundFile.x0 + (aroundFile.cols - 3) * aroundFile.cell], z: [aroundFile.z0 - 2 * aroundFile.cell, aroundFile.z0 - (aroundFile.rows - 3) * aroundFile.cell] };
const zero = survey(0, 0) - sampleField(around, 0, 0, fs).h; // m above sea level of the game's 0
const inNear = (x: number, z: number): boolean => x > (near.x[0] ?? 0) && x < (near.x[1] ?? 0) && z < (near.z[0] ?? 0) && z > (near.z[1] ?? 0);
/** Height in the game's frame, or NaN off the sheet. */
const ground = (x: number, z: number): number => (inNear(x, z) ? sampleField(around, x, z, fs).h : survey(x, z) - zero);
const r1 = (v: number): number => Math.round(v * 10) / 10;

// ---- The land, as one backdrop grid ----
function inside(p: [number, number][], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, k = p.length - 1; i < p.length; k = i++) {
    const [ax = 0, az = 0] = p[i] ?? [];
    const [bx = 0, bz = 0] = p[k] ?? [];
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) c = !c;
  }
  return c;
}
type Area = { pts: [number, number][]; x0: number; x1: number; z0: number; z1: number };
const area = (w: Way): Area => {
  const pts = outline(w);
  return { pts, x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), z0: Math.min(...pts.map((p) => p[1])), z1: Math.max(...pts.map((p) => p[1])) };
};
const within = (a: Area, x: number, z: number): boolean => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1 && inside(a.pts, x, z);
const woods: Area[] = [];
const built: Area[] = [];
for (const w of ways.values()) {
  const t = w.tags ?? {};
  if (t.landuse === 'forest' || t.natural === 'wood') woods.push(area(w));
  else if (/^(residential|industrial|commercial|retail|railway|construction)$/.test(t.landuse ?? '') || t.natural === 'water') built.push(area(w));
}
const gx0 = E0 - OE;
const gz0 = ON - (N0 - 6000); // the sheet's south edge: row 0, as a backdrop grid's rows run toward −Z
const gc = Math.floor(6000 / B.cell) + 1;
const heights = new Float32Array(gc * gc);
const forest = Buffer.alloc(gc * gc);
let lo = Infinity;
let hi = -Infinity;
for (let j = 0; j < gc; j++) {
  for (let i = 0; i < gc; i++) {
    const x = gx0 + i * B.cell;
    const z = gz0 - j * B.cell;
    // The node's height: the survey averaged over its cell, so a 20 m mesh doesn't alias a 2 m one.
    let sum = 0;
    let n = 0;
    for (let dz = -8; dz <= 8; dz += 4) {
      for (let dx = -8; dx <= 8; dx += 4) {
        const h = survey(x + dx, z + dz);
        if (Number.isFinite(h)) {
          sum += h;
          n++;
        }
      }
    }
    const y = n ? sum / n - zero : NaN;
    heights[j * gc + i] = y;
    if (n) {
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    // Forest where the map draws it; little in a town or on the yard; some anywhere else. Past
    // what was read of the map this is Finland: mostly forest.
    const read = x > (known.x[0] ?? 0) && x < (known.x[1] ?? 0) && z < (known.z[0] ?? 0) && z > (known.z[1] ?? 0);
    forest[j * gc + i] = !read ? 190 : woods.some((a) => within(a, x, z)) ? 255 : built.some((a) => within(a, x, z)) ? 20 : 90;
  }
}
const base = Math.floor(lo);
const step = 0.02;
const packed = Buffer.alloc(gc * gc * 2);
for (let k = 0; k < gc * gc; k++) packed.writeUInt16LE(Number.isFinite(heights[k] ?? NaN) ? Math.round(((heights[k] ?? 0) - base) / step) : 65535, 2 * k);
const backdrop = { cols: gc, rows: gc, x0: gx0, z0: gz0, cell: B.cell, base, step, none: 65535, heights: packed.toString('base64'), forest: forest.toString('base64') };

// ---- What stands on it ----
const rng = createRng(B.seed);
const pick = <T>(list: readonly T[]): T => list[Math.floor(next(rng) * list.length)] as T;
const NAMED: Record<string, number> = { white: 0xf0efe9, grey: 0x9a9c9e, gray: 0x9a9c9e, lightgray: 0xc8cacb, lightgrey: 0xc8cacb, dimgrey: 0x6a6c6e, silver: 0xbfc2c4, khaki: 0xc9bd8c, red: 0xa63a2e, brown: 0x7a5238, yellow: 0xe0c860, beige: 0xdccfb0, black: 0x2b2c2e };
const colour = (v: string | undefined): number | undefined => (v === undefined ? undefined : /^#[0-9a-f]{6}$/i.test(v) ? parseInt(v.slice(1), 16) : NAMED[v.toLowerCase()]);

// Boxes: x, y (the ground under it), z, yaw, length, width, height, colour — a building or a wagon.
const boxes: number[] = [];
let buildings = 0;
for (const w of ways.values()) {
  const t = w.tags ?? {};
  if (!t.building || B.inPark.includes(w.id) || w.nodes[0] !== w.nodes[w.nodes.length - 1]) continue;
  const pts = outline(w);
  if (pts.length < 4) continue;
  // The outline's own rectangle: along its longest side.
  let ux = 1;
  let uz = 0;
  let longest = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const dx = (pts[i + 1]?.[0] ?? 0) - (pts[i]?.[0] ?? 0);
    const dz = (pts[i + 1]?.[1] ?? 0) - (pts[i]?.[1] ?? 0);
    const d = Math.hypot(dx, dz);
    if (d > longest) [longest, ux, uz] = [d, dx / d, dz / d];
  }
  const along = pts.map((p) => p[0] * ux + p[1] * uz);
  const across = pts.map((p) => -p[0] * uz + p[1] * ux);
  const [a0, a1, c0, c1] = [Math.min(...along), Math.max(...along), Math.min(...across), Math.max(...across)];
  if (a1 - a0 < 3 || c1 - c0 < 2) continue;
  const cx = ((a0 + a1) / 2) * ux - ((c0 + c1) / 2) * uz;
  const cz = ((a0 + a1) / 2) * uz + ((c0 + c1) / 2) * ux;
  const y = ground(cx, cz);
  if (!Number.isFinite(y)) continue;
  const height = parseFloat(t.height ?? '') || (parseFloat(t['building:levels'] ?? '') || 0) * B.storey || (B.tall[t.building] ?? B.otherwise);
  const shed = /^(industrial|warehouse|yes)$/.test(t.building) && cx > (B.redSheds.x[0] ?? 0) && cx < (B.redSheds.x[1] ?? 0) && cz < (B.redSheds.z[0] ?? 0) && cz > (B.redSheds.z[1] ?? 0) && a1 - a0 > 30;
  const paint = shed ? B.redSheds.color : (colour(t['building:colour']) ?? pick(/^(apartments|residential|office|commercial|hotel|dormitory)$/.test(t.building) ? B.walls.flats : /^(industrial|warehouse|retail|garages|service|manufacture)$/.test(t.building) ? B.walls.works : B.walls.homes));
  boxes.push(r1(cx), r1(y), r1(cz), Math.round(Math.atan2(ux, -uz) * 1000) / 1000, r1(a1 - a0), r1(c1 - c0), r1(height), paint);
  buildings++;
}

// Tracks: every one as a line on the ground. And the trains standing on the yard's.
const tracks: number[][] = [];
let wagons = 0;
let metres = 0;
const poles: [number, number][] = [];
for (const w of ways.values()) {
  const t = w.tags ?? {};
  if (t.railway !== 'rail' || t.tunnel === 'yes') continue;
  const pts = outline(w).filter(([x, z]) => Number.isFinite(ground(x, z)));
  if (pts.length < 2) continue;
  tracks.push(pts.flatMap(([x, z]) => [r1(x), r1(ground(x, z)), r1(z)]));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push((cum[i - 1] ?? 0) + Math.hypot((pts[i]?.[0] ?? 0) - (pts[i - 1]?.[0] ?? 0), (pts[i]?.[1] ?? 0) - (pts[i - 1]?.[1] ?? 0)));
  const length = cum[cum.length - 1] ?? 0;
  metres += length;
  /** The point `s` m along the track, and its direction there. */
  const on = (s: number): [number, number, number, number] => {
    let i = 1;
    while (i + 1 < pts.length && (cum[i] ?? 0) < s) i++;
    const [ax = 0, az = 0] = pts[i - 1] ?? [];
    const [bx = 0, bz = 0] = pts[i] ?? [];
    const d = (cum[i] ?? 0) - (cum[i - 1] ?? 0) || 1;
    const f = (s - (cum[i - 1] ?? 0)) / d;
    return [ax + (bx - ax) * f, az + (bz - az) * f, (bx - ax) / d, (bz - az) / d];
  };
  if (t.usage === 'main' && t.electrified === 'contact_line') {
    for (let s = B.catenary.every / 2; s < length; s += B.catenary.every) {
      const [x, z, dx, dz] = on(s);
      poles.push([x - dz * B.catenary.side, z + dx * B.catenary.side]);
    }
  }
  // Three numbers a track whether or not a rake stands on it, so one track's change moves no other train.
  const [roll, from, kind] = [next(rng), next(rng), pick(B.trains.kinds)];
  if (!/^(yard|siding)$/.test(t.service ?? '') || length < B.trains.min || roll > B.trains.full) continue;
  const [len, tall, paint] = kind;
  const covered = ((B.trains.cover[0] ?? 0) + from * ((B.trains.cover[1] ?? 1) - (B.trains.cover[0] ?? 0))) * length;
  for (let s = (length - covered) / 2 + len / 2; s + len / 2 < (length + covered) / 2; s += len + B.trains.gap) {
    const [x, z, dx, dz] = on(s);
    boxes.push(r1(x), r1(ground(x, z) + 0.9), r1(z), Math.round(Math.atan2(dx, -dz) * 1000) / 1000, len, B.trains.width, tall, paint);
    wagons++;
  }
}

// Masts: x, y, z, height, and 1 for a floodlight (a lit head), 0 for anything else that is tall and thin.
const masts: number[] = [];
let lit = 0;
for (const n of nodes.values()) {
  const t = n.tags;
  if (!t || !/^(mast|tower|chimney)$/.test(t.man_made ?? '')) continue;
  const [x, z] = at(n);
  const y = ground(x, z);
  if (!Number.isFinite(y)) continue;
  const flood = t['tower:type'] === 'lighting';
  masts.push(r1(x), r1(y), r1(z), parseFloat(t.height ?? '') || (flood ? B.mast : 30), flood ? 1 : 0);
  if (flood) lit++;
}
for (const [x, z] of poles) if (Number.isFinite(ground(x, z))) masts.push(r1(x), r1(ground(x, z)), r1(z), B.catenary.height, 0);

const file = {
  name: B.name,
  source: `National Land Survey of Finland, Elevation model 2 m, sheet L4443D, 12/2026, CC BY 4.0 (the land, at ${B.cell} m); © OpenStreetMap contributors, ODbL (tracks, buildings, masts, forest); the trains and the catenary poles are made up, seed ${B.seed}`,
  backdrop: [backdrop],
  built: { near, tracks, boxes, masts },
};
mkdirSync(new URL('../parks/scenery/', import.meta.url), { recursive: true });
const text = JSON.stringify(file) + '\n';
writeFileSync(new URL(`../parks/scenery/${B.name}.json`, import.meta.url), text);
console.log(`${B.name}: land ${gc} × ${gc} at ${B.cell} m (${lo.toFixed(0)} to ${hi.toFixed(0)} m), ${tracks.length} tracks (${(metres / 1000).toFixed(1)} km), ${buildings} buildings, ${wagons} wagons, ${masts.length / 5} masts and poles (${lit} floodlights), ${(text.length / 1024).toFixed(0)} kB`);
