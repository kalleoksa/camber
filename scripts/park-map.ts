/**
 * A park from above: `node scripts/park-map.ts [park] [out.svg] [cell]` (default: laax,
 * docs/reference/<park>/map.svg, 2 m). The ground shaded as the sun would light it, what has
 * been built on it tinted (snow added blue, snow cut sand), every line's path, every obstacle
 * named, rails as black bars, lifts as dashed lines. For looking at a layout as a whole — how
 * much stands where, and which way the lines run (docs/laax-layout-plan.md).
 *
 * One SVG with the shading inside it as a PNG, written with node's own zlib: no dependency.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { toSlopeConfig, type Layout } from '../src/park/layout.ts';
import { createContact, createSlope } from '../src/sim/terrain.ts';
import { loadGround } from './load-ground.ts';

loadGround();
const park = process.argv[2] ?? 'laax';
const out = process.argv[3] ?? `docs/reference/${park}/map.svg`;
const cell = Number(process.argv[4] ?? 2);
const layout = JSON.parse(readFileSync(new URL(`../parks/${park}.json`, import.meta.url), 'utf8')) as Layout;
const built = createSlope(toSlopeConfig(layout));
const bare = createSlope(toSlopeConfig({ ...layout, features: [] }));
const c = createContact();

const W = layout.ground.width;
const L = layout.ground.length;
const x0 = -W / 2;
const cols = Math.floor(W / cell);
const rows = Math.floor(L / cell);

// Heights, then light from the upper left; a tint where the built snow differs from the ground.
const h = new Float32Array(cols * rows);
const d = new Float32Array(cols * rows);
for (let r = 0; r < rows; r++) {
  for (let q = 0; q < cols; q++) {
    const x = x0 + (q + 0.5) * cell;
    const z = -(r + 0.5) * cell;
    const hb = built.sample(x, z, c).height;
    h[r * cols + q] = hb;
    d[r * cols + q] = hb - bare.sample(x, z, c).height;
  }
}
const at = (q: number, r: number): number => h[Math.max(0, Math.min(rows - 1, r)) * cols + Math.max(0, Math.min(cols - 1, q))] ?? 0;
const rgb = Buffer.alloc(rows * (1 + cols * 3));
for (let r = 0; r < rows; r++) {
  const o = r * (1 + cols * 3);
  rgb[o] = 0; // PNG row filter: none
  for (let q = 0; q < cols; q++) {
    const hx = (at(q + 1, r) - at(q - 1, r)) / (2 * cell);
    const hz = (at(q, r - 1) - at(q, r + 1)) / (2 * cell);
    const shade = Math.max(0, Math.min(1, 0.55 + (0.9 * (hx * 0.6 + hz * 0.5)) / Math.sqrt(hx * hx + hz * hz + 1)));
    const v = 120 + 135 * shade;
    const dv = d[r * cols + q] ?? 0;
    const k = dv > 0.15 ? [0.72, 0.86, 1] : dv < -0.15 ? [1, 0.9, 0.75] : [1, 1, 1];
    rgb[o + 1 + q * 3] = Math.round(v * (k[0] ?? 1));
    rgb[o + 2 + q * 3] = Math.round(v * (k[1] ?? 1));
    rgb[o + 3 + q * 3] = Math.round(v * (k[2] ?? 1));
  }
}

/** A PNG from rows of 8-bit RGB, each led by its filter byte. */
function png(width: number, height: number, data: Buffer): Buffer {
  const table = new Uint32Array(256).map((_, n) => {
    let k = n;
    for (let i = 0; i < 8; i++) k = k & 1 ? 0xedb88320 ^ (k >>> 1) : k >>> 1;
    return k >>> 0;
  });
  const crc = (b: Buffer): number => {
    let k = 0xffffffff;
    for (const byte of b) k = (table[(k ^ byte) & 0xff] ?? 0) ^ (k >>> 8);
    return (k ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'ascii');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), body])), 0);
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bits per channel
  ihdr[9] = 2; // RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(data, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// Drawn in metres: x right, y down the hill.
const X = (x: number): string => (x - x0).toFixed(1);
const Y = (z: number): string => (-z).toFixed(1);
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const COLOURS = ['#d63c32', '#f08c1e', '#008ca0', '#1e8c46', '#7850c8', '#464646', '#b43c8c', '#2850c8'];
const svg: string[] = [];
svg.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${L}" width="${Math.round(W)}" height="${Math.round(L)}" font-family="Helvetica, Arial, sans-serif">`);
svg.push(`<image width="${W}" height="${L}" preserveAspectRatio="none" href="data:image/png;base64,${png(cols, rows, rgb).toString('base64')}"/>`);

const lifts = layout.ground.field?.lifts;
if (lifts) {
  const file = JSON.parse(readFileSync(new URL(`../parks/lifts/${lifts.name}.json`, import.meta.url), 'utf8')) as { lifts: { name: string; points: number[][] }[] };
  for (const l of file.lifts) svg.push(`<polyline fill="none" stroke="#000" stroke-width="1.5" stroke-dasharray="6 4" opacity="0.6" points="${l.points.map((p) => `${X(p[0] ?? 0)},${Y(p[1] ?? 0)}`).join(' ')}"><title>${esc(l.name)}</title></polyline>`);
}

(layout.lines ?? []).forEach((line, li) => {
  const colour = COLOURS[li % COLOURS.length] ?? '#000';
  const pts = line.path ?? [];
  if (pts.length > 1) svg.push(`<polyline fill="none" stroke="${colour}" stroke-width="2" points="${pts.map((p) => `${X(p[0])},${Y(p[1])}`).join(' ')}"/>`);
  const first = pts[0];
  if (first) svg.push(`<text x="${(first[0] - x0 + 6).toFixed(1)}" y="${(-first[1] - 6 - li * 13).toFixed(1)}" font-size="12" fill="${colour}" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(line.name)}</text>`);
});

for (const f of layout.features) {
  const name = `${f.meta?.type ?? f.kind}${f.meta?.size ? ' ' + f.meta.size : ''}`;
  if (f.kind === 'rail') {
    svg.push(`<polyline fill="none" stroke="#111" stroke-width="${f.cfg.width ? 3 : 2}" points="${f.cfg.points.map((p) => `${X(p[0])},${Y(p[2])}`).join(' ')}"><title>${esc(name)}</title></polyline>`);
    continue;
  }
  const k = f.cfg as { x?: number; z?: number };
  if (k.x === undefined || k.z === undefined) continue;
  svg.push(`<circle cx="${X(k.x)}" cy="${Y(k.z)}" r="2.5" fill="#fff" stroke="#000" stroke-width="0.8"><title>${esc(name)}</title></circle>`);
  // Named where a line counts it: the pieces under a rail (its platform, its ramp) are not.
  if (f.meta?.design) svg.push(`<text x="${(k.x - x0 + 5).toFixed(1)}" y="${(-k.z + 3).toFixed(1)}" font-size="9" fill="#000" stroke="#fff" stroke-width="2.5" paint-order="stroke">${esc(name)}</text>`);
}

svg.push(`<path d="M20 ${L - 20}h100" stroke="#000" stroke-width="3"/><text x="20" y="${L - 26}" font-size="12">100 m</text>`);
svg.push('</svg>');
mkdirSync(new URL(`../${out}`, import.meta.url).pathname.replace(/[^/]*$/, ''), { recursive: true });
writeFileSync(new URL(`../${out}`, import.meta.url), svg.join('\n') + '\n');
console.log(`${layout.features.length} parts, ${(layout.lines ?? []).length} lines → ${out}`);
