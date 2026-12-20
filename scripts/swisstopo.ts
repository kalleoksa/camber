/**
 * Shared by scripts/import-dem.ts (the ground) and scripts/import-scenery.ts (what's around it):
 * reading swisstopo's .xyz.zip tiles and the game's frame on the Swiss grid (LV95).
 *
 * A site outside Switzerland comes through the same door: its survey written as tiles of this shape
 * on its own metric, north-up grid (scripts/hrdem-tiles.py, for Canada), where "LV95" below reads
 * as that grid.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

/** Where the Laax ground sits: its top centre (LV95 E, N, m) and the compass bearing of its fall line (−Z). */
export const LAAX_FRAME = { top: [2735540, 1188563] as [number, number], bearing: 175 };

/**
 * Hochwang's NW couloir (SAC route 4886) and the glades below it. The origin is 150 m right of the
 * col the couloir drops from, so the zone is centred between the couloir and the easy way round the
 * cliff band; the fall line is the couloir's, on down to the glades.
 */
export const HOCHWANG_FRAME = { top: [2767758, 1194385] as [number, number], bearing: 325 };

/**
 * Montana Bowl, Mount Mackenzie (Revelstoke, BC), on UTM zone 11N (NAD83(CSRS), EPSG:2955): the
 * north face of the ridge that closes the bowl on its south side, just outside Revelstoke Mountain
 * Resort's southern boundary. The origin is 200 m behind the crest's middle, so the crest (the
 * drop-ins) and the back of the ridge are on the zone. The bearing is square to the ridge, which
 * keeps the 1.3 km face in one rectangle; the face's own fall line swings from 329° at its west end
 * to 343° at its east.
 */
export const MONTANA_FRAME = { top: [424152, 5644395] as [number, number], bearing: 345 };

/**
 * Marushka, in the north-east Tordrillo Mountains (Alaska), on UTM zone 5N (WGS 84, EPSG:32605): a
 * 1,355 m top with a ridge running north from it and ribbed faces off both sides of that ridge
 * (docs/plan.md §15). The origin is below the west face's foot and the bearing crosses the ridge,
 * so the zone is the west and north-west faces climbing to the ridge and then the big north-east
 * fan falling from it: the ridge lies about 940 m down the zone.
 */
export const MARUSHKA_FRAME = { top: [556080, 6855450] as [number, number], bearing: 60 };

/**
 * Mielakka, Kouvola's ski hill, on ETRS-TM35FIN (EPSG:3067): one wooded top with two faces — the
 * front side falling south-west to the base, and the north side (Pohjoisrinne, the Street, the
 * Snowpark) falling due north toward the rail yard (docs/mielakka-reference.md). The bearing is
 * the north side's fall line (its three runs bear 0–2° on OpenStreetMap), since that is where the
 * park is built. The origin is 300 m due south of the top (OpenStreetMap's, E 485797 N 6747641),
 * at the car park's latitude, so one zone holds both faces: the front side climbs from z −60 to
 * the top at z −300, and the north side falls from there to its foot at z −625. With the top's
 * easting kept, a game x is metres east of the top.
 */
export const MIELAKKA_FRAME = { top: [485797, 6747341] as [number, number], bearing: 0 };

/**
 * Kuusankoski's Urheilupuisto (the sports park, 9 km north-west of Mielakka), on ETRS-TM35FIN: a
 * street spot on its real ground (docs/street-spots-reference.md, "Kuusankoski — urheilukenttä").
 * North is −Z, so a game x is metres east of E 478760 and a game z is metres south of N 6753200,
 * less: z −200 is N 6753400. The origin is south of the athletics track; the zone runs north over
 * the track, the bank between the fields and the pesäpallo field to the swimming hall, the
 * urheilutalo and their car park.
 */
export const KUUSANKOSKI_FRAME = { top: [478760, 6753200] as [number, number], bearing: 0 };

/** Every km tile from `e[0]`–`e[1]` × `n[0]`–`n[1]`, named like '2735-1188'. */
export function tileRange(e: [number, number], n: [number, number]): string[] {
  const out: string[] = [];
  for (let i = e[0]; i <= e[1]; i++) for (let j = n[0]; j <= n[1]; j++) out.push(`${i}-${j}`);
  return out;
}

/** The one file in a tile's zip (stored or deflated, no data descriptor: what swisstopo serves). */
export function unzip(buf: Buffer): string {
  if (buf.readUInt32LE(0) !== 0x04034b50) throw new Error('not a zip');
  const method = buf.readUInt16LE(8);
  const size = buf.readUInt32LE(18);
  const start = 30 + buf.readUInt16LE(26) + buf.readUInt16LE(28);
  const body = buf.subarray(start, start + size);
  return (method === 8 ? inflateRawSync(body) : body).toString('latin1');
}

/** The .xyz.zip in `dir` for tile `tile` ('2735-1188') at `res` ('2', '0.5'), or undefined. */
export function tileFile(dir: string, tile: string, res: string): string | undefined {
  const f = readdirSync(dir).find((n) => n.includes(`_${tile}_${res}_`) && n.endsWith('.xyz.zip'));
  return f ? join(dir, f) : undefined;
}

/** Every point of a tile: e, n, height. Skips the header. */
export function eachPoint(file: string, visit: (e: number, n: number, h: number) => void): void {
  const text = unzip(readFileSync(file));
  let i = text.indexOf('\n') + 1; // past the header
  while (i < text.length) {
    let end = text.indexOf('\n', i);
    if (end < 0) end = text.length;
    const a = text.indexOf(' ', i);
    const b = text.indexOf(' ', a + 1);
    if (a > 0 && b > a && b < end) visit(Number(text.slice(i, a)), Number(text.slice(a + 1, b)), Number(text.slice(b + 1, end)));
    i = end + 1;
  }
}

/** Game frame <-> LV95: −Z down the bearing, +X to the right looking down it, origin at `top`. */
export function frame(f: { top: [number, number]; bearing: number }) {
  const b = (f.bearing * Math.PI) / 180;
  const dx = Math.sin(b);
  const dn = Math.cos(b);
  const [E, N] = f.top;
  return {
    toLv95: (x: number, z: number): [number, number] => [E - dx * z + dn * x, N - dn * z - dx * x],
    toGame: (e: number, n: number): [number, number] => {
      const de = e - E;
      const nn = n - N;
      return [dn * de - dx * nn, -(dx * de + dn * nn)];
    },
  };
}

/**
 * WGS84 → ETRS-TM35FIN (EPSG:3067): transverse Mercator on GRS80, central meridian 27° E, scale
 * 0.9996, false easting 500 km (Krüger's series to n³: millimetres at this width).
 */
export function tm35fin(lat: number, lon: number): [number, number] {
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
