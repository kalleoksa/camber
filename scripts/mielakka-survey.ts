/**
 * Mielakka's real numbers: `node scripts/mielakka-survey.ts <dir with the .xyz.zip tiles>` reads the
 * survey itself (the tiles scripts/nls-tiles.py wrote, unsoftened) along every run and lift
 * OpenStreetMap draws (parks/reference/mielakka.json) and prints each one's length, heights, drop
 * and pitch — the table in docs/mielakka-reference.md §3. Heights are metres above sea level (N2000).
 */
import { readFileSync } from 'node:fs';
import { eachPoint, frame, MIELAKKA_FRAME, tileFile, tileRange } from './swisstopo.ts';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node scripts/mielakka-survey.ts <dir with the .xyz.zip tiles>');

// The tiles round the hill, pasted into one grid: row 0 at the north edge, nodes at cell centres.
const E0 = 485000 + 1;
const N0 = 6749000 - 1;
const COLS = 1000;
const g = new Float64Array(COLS * 1000).fill(NaN);
for (const t of tileRange([485, 486], [6747, 6748])) {
  const file = tileFile(dir, t, '2');
  if (!file) throw new Error(`tile ${t}: no .xyz.zip in ${dir}`);
  eachPoint(file, (e, n, h) => {
    g[Math.round((N0 - n) / 2) * COLS + Math.round((e - E0) / 2)] = h;
  });
}
const { toLv95 } = frame(MIELAKKA_FRAME);
/** The survey's height under a game (x, z), bilinear. */
function at(x: number, z: number): number {
  const [e, n] = toLv95(x, z);
  const u = (e - E0) / 2;
  const v = (N0 - n) / 2;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const q = (a: number, b: number): number => g[(j + b) * COLS + i + a] ?? NaN;
  return q(0, 0) * (1 - (u - i)) * (1 - (v - j)) + q(1, 0) * (u - i) * (1 - (v - j)) + q(0, 1) * (1 - (u - i)) * (v - j) + q(1, 1) * (u - i) * (v - j);
}

// The hill's highest node within 150 m of OpenStreetMap's top, and the lowest ground a run or lift ends on.
let hi = -Infinity;
let hiAt: [number, number] = [0, 0];
for (let x = -150; x <= 150; x += 2) {
  for (let z = -450; z <= -150; z += 2) {
    const h = at(x, z);
    if (h > hi) {
      hi = h;
      hiAt = [x, z];
    }
  }
}
const [he, hn] = toLv95(...hiAt);
console.log(`highest ground ${hi.toFixed(1)} m at x ${hiAt[0]}, z ${hiAt[1]} (ETRS-TM35FIN ${he.toFixed(0)} ${hn.toFixed(0)}); OpenStreetMap's top (0, −300) ${at(0, -300).toFixed(1)} m; the frame's origin ${at(0, 0).toFixed(1)} m`);

type Feature = { name: string; way: number; lift?: string; closed: boolean; points: [number, number][] };
const ref = JSON.parse(readFileSync(new URL('../parks/reference/mielakka.json', import.meta.url), 'utf8')) as { features: Feature[] };
const deg = (rise: number, run: number): string => `${((Math.atan(rise / run) * 180) / Math.PI).toFixed(1)}°`;
let low = Infinity;
console.log('name                     length   high    low   drop   mean  steepest 50 m  20 m');
for (const f of ref.features) {
  if (f.closed || f.points.length < 2) continue;
  // The way, walked a metre at a time.
  const prof: number[] = [];
  let length = 0;
  for (let k = 0; k + 1 < f.points.length; k++) {
    const [ax = 0, az = 0] = f.points[k] ?? [];
    const [bx = 0, bz = 0] = f.points[k + 1] ?? [];
    const d = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s < d; s += 1) prof.push(at(ax + ((bx - ax) * s) / d, az + ((bz - az) * s) / d));
    length += d;
  }
  const a = prof[0] ?? 0;
  const b = prof[prof.length - 1] ?? 0;
  const high = Math.max(a, b);
  const lowEnd = Math.min(a, b);
  low = Math.min(low, lowEnd);
  const steepest = (w: number): string => {
    let most = 0;
    for (let i = 0; i + w < prof.length; i++) most = Math.max(most, Math.abs((prof[i] ?? 0) - (prof[i + w] ?? 0)));
    return prof.length > w ? deg(most, w) : '—';
  };
  console.log(`${(f.lift ? `${f.name} (${f.lift})` : f.name).padEnd(26)} ${length.toFixed(0).padStart(4)}  ${high.toFixed(1).padStart(5)}  ${lowEnd.toFixed(1).padStart(5)}  ${(high - lowEnd).toFixed(1).padStart(5)}  ${deg(high - lowEnd, length).padStart(5)}  ${steepest(50).padStart(6)}  ${steepest(20).padStart(11)}`);
}
console.log(`lowest end of a run or lift ${low.toFixed(1)} m: ${(hi - low).toFixed(1)} m under the highest ground`);
