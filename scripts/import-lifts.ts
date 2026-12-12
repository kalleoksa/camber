/**
 * The lifts round the Laax ground, from swisstopo's swissTLM3D (open data):
 * `node scripts/import-lifts.ts <TLM_UEBRIGE_BAHN.shp> <.dbf> <dtm dir>` writes parks/lifts/laax.json.
 *
 * - The .shp and .dbf: the TLM_OEV/swissTLM3D_TLM_UEBRIGE_BAHN layer of swissTLM3D's shapefile zip,
 *   data.geo.admin.ch/ch.swisstopo.swisstlm3d/swisstlm3d_2026-02/swisstlm3d_2026-02_2056_5728.shp.zip.
 *   That zip is 3.6 GB for all of Switzerland; the server takes range requests, so the two files
 *   (about 0.6 MB compressed) can be read out of it alone, from the zip's central directory.
 * - <dtm dir>: swissALTI3D 2 m .xyz.zip tiles under every lift (as for import-scenery.ts).
 *
 * Each lift is a 3D line whose vertices are its stations (the ends) and pylons. Kept: every lift
 * with a vertex within REACH m of the park's top, in the game's frame, each point with the ground
 * under it. How tall a pylon stands, how wide the cables run and how big a station is go by the
 * kind of lift (KINDS), and travel in the file, so the sim and the drawing agree on them.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { liftsChecksum, type LiftFile, type LiftKind } from '../src/sim/lifts.ts';
import { eachPoint, frame, LAAX_FRAME, tileFile } from './swisstopo.ts';

const NAME = 'laax';
const REACH = 2500; // m from the top within which a lift with any vertex there is kept
const STATION_MERGE = 10; // m: vertices this close to an end are the station's own, not pylons
const PYLON_MERGE = 3; // m: vertices this close together are one pylon

// By swissTLM3D's OBJEKTART. Heights and widths are typical for the kind, in m.
const KINDS: Record<string, LiftKind> = {
  tbar: { pylonHeight: 7, pylonRadius: 0.3, gauge: 3, station: [6, 3, 4] },
  chair: { pylonHeight: 11, pylonRadius: 0.45, gauge: 5, station: [18, 8, 8] },
  gondola: { pylonHeight: 14, pylonRadius: 0.6, gauge: 6, station: [30, 14, 10] },
  tram: { pylonHeight: 30, pylonRadius: 1.5, gauge: 8, station: [30, 16, 14] },
};
const KIND_OF: Record<string, string> = { Skilift: 'tbar', Sesselbahn: 'chair', Gondelbahn: 'gondola', Kabinenbahn: 'gondola', Luftseilbahn: 'tram' };

const [shpPath, dbfPath, dtmDir] = process.argv.slice(2);
if (!shpPath || !dbfPath || !dtmDir) throw new Error('usage: node scripts/import-lifts.ts <.shp> <.dbf> <dtm dir>');

/** The attribute table: one record of trimmed strings per shape. */
function readDbf(path: string): Record<string, string>[] {
  const b = readFileSync(path);
  const n = b.readUInt32LE(4);
  const head = b.readUInt16LE(8);
  const size = b.readUInt16LE(10);
  const fields: [string, number][] = [];
  for (let p = 32; b[p] !== 0x0d; p += 32) fields.push([b.toString('latin1', p, p + 11).replace(/\0.*$/, ''), b[p + 16] ?? 0]);
  const rows: Record<string, string>[] = [];
  for (let i = 0; i < n; i++) {
    let q = head + i * size + 1;
    const row: Record<string, string> = {};
    for (const [name, len] of fields) {
      row[name] = b.toString('utf8', q, q + len).trim();
      q += len;
    }
    rows.push(row);
  }
  return rows;
}

/** The shapes' vertices (LV95 E, N), one list per shape; PolyLine(Z), first part only. */
function readShp(path: string): [number, number][][] {
  const b = readFileSync(path);
  const out: [number, number][][] = [];
  for (let p = 100; p < b.length; ) {
    const len = b.readUInt32BE(p + 4) * 2;
    const c = p + 8;
    p = c + len;
    if (b.readInt32LE(c) === 0) {
      out.push([]);
      continue;
    }
    const parts = b.readInt32LE(c + 36);
    const count = b.readInt32LE(c + 40);
    const end = parts > 1 ? b.readInt32LE(c + 48) : count;
    const xy = c + 44 + 4 * parts;
    const pts: [number, number][] = [];
    for (let i = 0; i < end; i++) pts.push([b.readDoubleLE(xy + 16 * i), b.readDoubleLE(xy + 16 * i + 8)]);
    out.push(pts);
  }
  return out;
}

// The ground at any LV95 point: its 2 m tile, read once, bilinear.
const tiles = new Map<string, Float32Array>();
function ground(e: number, n: number): number {
  const id = `${Math.floor(e / 1000)}-${Math.floor(n / 1000)}`;
  let g = tiles.get(id);
  if (!g) {
    const file = tileFile(dtmDir ?? '', id, '2');
    if (!file) throw new Error(`no 2 m tile ${id} in ${dtmDir}`);
    const grid = new Float32Array(500 * 500).fill(NaN);
    const te = Math.floor(e / 1000) * 1000;
    const tn = Math.floor(n / 1000) * 1000;
    eachPoint(file, (pe, pn, h) => {
      grid[Math.floor((tn + 1000 - pn) / 2) * 500 + Math.floor((pe - te) / 2)] = h;
    });
    tiles.set(id, grid);
    g = grid;
  }
  const u = Math.min(498.999, Math.max(0, ((e % 1000) - 1) / 2));
  const v = Math.min(498.999, Math.max(0, ((1000 - (n % 1000)) - 1) / 2));
  const i = Math.floor(u);
  const j = Math.floor(v);
  const at = (a: number, b: number): number => g[(j + b) * 500 + i + a] ?? NaN;
  const fu = u - i;
  const fv = v - j;
  return at(0, 0) * (1 - fu) * (1 - fv) + at(1, 0) * fu * (1 - fv) + at(0, 1) * (1 - fu) * fv + at(1, 1) * fu * fv;
}

const { toGame } = frame(LAAX_FRAME);
const [E, N] = LAAX_FRAME.top;
const zero = ground(E, N);
const rows = readDbf(dbfPath);
const shapes = readShp(shpPath);
const r1 = (v: number): number => Math.round(v * 10) / 10;
const lifts: LiftFile['lifts'] = [];
rows.forEach((row, i) => {
  const kind = KIND_OF[row.OBJEKTART ?? ''];
  const pts = shapes[i] ?? [];
  if (!kind || row.AUSSER_BET === 'Wahr' || pts.length < 2) return;
  if (!pts.some(([e, n]) => Math.hypot(e - E, n - N) < REACH)) return;
  // Stations at the ends; the vertices between are pylons, less those inside a station.
  const first = pts[0] ?? [0, 0];
  const last = pts[pts.length - 1] ?? [0, 0];
  const near = (a: [number, number], b: [number, number], d: number): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < d;
  const pylons: [number, number][] = [];
  for (const p of pts.slice(1, -1)) {
    if (near(p, first, STATION_MERGE) || near(p, last, STATION_MERGE)) continue;
    const prev = pylons[pylons.length - 1];
    if (prev && near(p, prev, PYLON_MERGE)) {
      pylons[pylons.length - 1] = [(prev[0] + p[0]) / 2, (prev[1] + p[1]) / 2];
      continue;
    }
    pylons.push(p);
  }
  const points = [first, ...pylons, last].map(([e, n]): [number, number, number] => {
    const [x, z] = toGame(e, n);
    return [r1(x), r1(z), Math.round((ground(e, n) - zero) * 100) / 100];
  });
  lifts.push({ name: row.NAME ?? '', kind, points });
  console.log(`${row.OBJEKTART} ${row.NAME}: ${pylons.length} pylons`);
});

const body = { kinds: KINDS, lifts };
const file: LiftFile = {
  name: NAME,
  source: `swisstopo swissTLM3D 2026-02 (TLM_UEBRIGE_BAHN) and swissALTI3D 2 m; top LV95 ${E} ${N}, fall line ${LAAX_FRAME.bearing}°`,
  ...body,
  checksum: liftsChecksum(body),
};
mkdirSync(new URL('../parks/lifts/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../parks/lifts/${NAME}.json`, import.meta.url), JSON.stringify(file) + '\n');
console.log(`${NAME}: ${lifts.length} lifts, checksum ${file.checksum}`);
