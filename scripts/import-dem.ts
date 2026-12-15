/**
 * Real ground from swisstopo's swissALTI3D (2 m terrain model, open data):
 * `node scripts/import-dem.ts <dir> [site]` writes parks/ground/<name>.json for each of the site's
 * grounds (default laax) from the tiles' .xyz.zip files in <dir>.
 *
 * The tiles, 1 km each, named by their south-west corner in LV95 km:
 *   curl -O https://data.geo.admin.ch/ch.swisstopo.swissalti3d/swissalti3d_2019_2735-1188/swissalti3d_2019_2735-1188_2_2056_5728.xyz.zip
 * (the same for every tile in the site's tiles; the catalogue is at data.geo.admin.ch/api/stac/v0.9,
 * and each tile's year differs — take the newest).
 *
 * A site off the Swiss grid takes tiles of the same shape made from its own survey:
 * scripts/hrdem-tiles.py (montana), scripts/arcticdem-tiles.py (marushka), scripts/nls-tiles.py (mielakka, kuusankoski).
 *
 * The ground is cut out as a rectangle down the fall line, turned so that line points −Z, softened
 * for snow, and stored relative to its top. A park's FieldConfig names it (`dem`), and the bake
 * adds trails and features onto it as on any generated ground.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { demChecksum, type DemFile } from '../src/sim/dem.ts';
import { eachPoint, frame, HOCHWANG_FRAME, KUUSANKOSKI_FRAME, LAAX_FRAME, MARUSHKA_FRAME, MIELAKKA_FRAME, MONTANA_FRAME, tileFile, tileRange } from './swisstopo.ts';

// Each ground a rectangle in the game's frame: x across, z down (z0 its top, z1 its bottom).
type Ground = { name: string; x: [number, number]; z: [number, number]; cell: number; step: number };
// `sharp`: where the survey is clean and its detail is wanted — inside this outline (game frame,
// x across and z down) the softening is `snow` m instead of the site's, eased in over `fade` m
// from the outline's edge. `relief`: there, what stands out of the ground's shape `across` m wide
// (ribs, spines) is made that many times as tall — a 2 m survey of snow rounds an edge off, and
// softening less does not bring it back. 1 or left out: as surveyed.
// `fin`: a narrow crest of snow raised along the top of every rib that stands `from` m or more out
// of the ground's shape (eased in from there to twice that): `height` m at its edge, falling to
// nothing `width` m either side. The survey can't hold one — it is 2 m between heights — so they
// are drawn where the ribs' own crest lines are. Kept off ground under `slope[0]`° or over
// `slope[1]`° (the run-out, and what is too steep to carry one). `taper`: m a fin's end rises or
// falls away over.
type Fin = { height: number; width: number; from: number; taper: number; slope: [number, number] };
type Sharp = { snow: number; fade: number; relief?: number; across?: number; fin?: Fin; outline: [number, number][] };
type Site = { source: string; grid?: string; tiles: string[]; top: [number, number]; bearing: number; snow: number; rock?: [number, number]; sharp?: Sharp; grounds: Ground[] };

const SITES: Record<string, Site> = {
  laax: {
    source: 'swisstopo swissALTI3D 2019, 2 m: Laax, the slope south of the Crap Sogn Gion top station',
    tiles: ['2734-1187', '2734-1188', '2735-1187', '2735-1188', '2736-1187', '2736-1188'],
    ...LAAX_FRAME, // where it sits on the Swiss grid and which way it faces (swisstopo.ts)
    snow: 3, // m, Gaussian softening: snow cover and grooming fill what is smaller than this
    grounds: [
      {
        // The park's own: its 360 × 700 m plus 60 m past every side (the bake's margin and its stencil).
        name: 'laax',
        x: [-240, 240],
        z: [60, -760],
        cell: 2, // m between stored nodes, the source's own spacing
        step: 0.01, // m per stored unit
      },
      {
        // The open mountain round it, ridden past the park's edges (FieldConfig.around): coarser, as
        // nothing is built on it.
        name: 'laax-around',
        x: [-800, 800],
        z: [300, -1450],
        cell: 4,
        step: 0.02,
      },
    ],
  },
  hochwang: {
    source: 'swisstopo swissALTI3D 2023, 2 m: Hochwang (Schanfigg), the NW couloir and the glades of the Laubenzug valley below it',
    tiles: tileRange([2764, 2769], [1192, 1198]), // the grounds' corners, and the 3 m softening past them
    ...HOCHWANG_FRAME,
    snow: 3,
    // ° of softened slope over which the ground goes back to the survey's own 2 m: snow doesn't
    // hold on a cliff, so it keeps its steps and buttresses instead of a smooth face.
    rock: [50, 60],
    grounds: [
      // The zone's 1200 × 2250 m plus 60 m round it: the couloir from its col, the open bowl right
      // of it, the cliff band below both and the glades under that. ~1000 m of relief, so 2 cm a
      // unit to fit 16 bits.
      { name: 'hochwang', x: [-660, 660], z: [160, -2210], cell: 2, step: 0.02 },
      // The mountain round it at 8 m: ridden only by someone leaving the zone.
      { name: 'hochwang-around', x: [-1200, 1200], z: [800, -3000], cell: 8, step: 0.05 },
    ],
  },
  montana: {
    // Tiles from scripts/hrdem-tiles.py: the 1 m lidar averaged to this script's 2 m.
    source: 'NRCan HRDEM mosaic (CanElevation), 1 m lidar terrain model flown August 2021, averaged to 2 m: Montana Bowl, Mount Mackenzie (Revelstoke, BC). Contains information licensed under the Open Government Licence – Canada',
    grid: 'UTM 11N',
    tiles: tileRange([422, 425], [5642, 5646]),
    ...MONTANA_FRAME,
    snow: 3,
    rock: [50, 60],
    grounds: [
      // The zone's 1400 × 560 m plus 60 m round it: the back of the ridge, its crest, the north face
      // with its cliff band, and the flats under it.
      { name: 'montana', x: [-760, 760], z: [60, -620], cell: 2, step: 0.01 },
      // The bowl and the ridges round it at 8 m.
      { name: 'montana-around', x: [-1400, 1400], z: [900, -1500], cell: 8, step: 0.05 },
    ],
  },
  marushka: {
    // Tiles from scripts/arcticdem-tiles.py: the snow as a satellite pair saw it on one late-winter day.
    source: 'ArcticDEM strip of 28 March 2017 (Polar Geospatial Center), 2 m surface model, holes from the v4.1 mosaic: Marushka, north-east Tordrillo Mountains (Alaska). DEMs provided by the Polar Geospatial Center under NSF-OPP awards 1043681, 1559691, 1542736, 1810976, and 2129685',
    grid: 'UTM 5N',
    tiles: tileRange([554, 559], [6853, 6858]),
    ...MARUSHKA_FRAME,
    // The survey is of the snow already, so this is not snow cover but the survey's own noise
    // (speckle where the photo pair found little to match) taken off: the ribs are 55–100 m apart
    // and keep their shape. No `rock`: that would bring the speckle back on the steep sides.
    snow: 3,
    // The north-east fan, from the ridge's crest down: the survey is clean there (two surveys 24
    // days apart agree on its ribs), so it is softened 1 m, not 3. That alone changes little — 9–15
    // crests across it become 11–16, their sides 3–6° steeper: the survey is itself smooth. So the
    // ribs are also made half as tall again: 5–6 m from crest to trough becomes 6.5–8 m, the big
    // ones 12–17 m, their sides 45–56° where they were 36–46°. Twice as tall puts 12 % of the fan
    // over 50°, which is rock by the game's rule (`rock.from`); at 1.5 it is 6 %, from 2 % as surveyed.
    sharp: {
      snow: 1,
      relief: 1.5,
      across: 20,
      // A fin 8 m high and 12 m through its foot on every rib that stands 1.5 m out or more: 53°
      // sides, its ends tapered over 12 m. It stands 6.5–7 m on the game's 2 m ground. The survey
      // and a photo with a rider in it put the real ribs at 4–5 m from crest to trough, 9–11 m
      // the big ones: this is taller than that on purpose, as a spine wall reads in films.
      // Off ground over 42°, where its edge would be rock even on this zone's line.
      fin: { height: 8, width: 6, from: 1.5, taper: 12, slope: [24, 42] },
      fade: 40,
      outline: [[450, -380], [320, -600], [210, -900], [0, -1015], [-300, -1025], [-960, -1000], [-960, -2200], [960, -2200], [960, -380]],
    },
    grounds: [
      // The zone's 1700 × 2100 m plus 60 m round it: the west and north-west faces, the ridge, the
      // north-east fan to its foot. ~850 m of relief, so 2 cm a unit.
      { name: 'marushka', x: [-910, 910], z: [60, -2160], cell: 2, step: 0.02 },
      // The valleys and the next ridges at 8 m.
      { name: 'marushka-around', x: [-1700, 1700], z: [900, -3000], cell: 8, step: 0.05 },
    ],
  },
  mielakka: {
    // Tiles from scripts/nls-tiles.py: the survey's own 2 m cells, nothing resampled.
    source: 'National Land Survey of Finland, Elevation model 2 m (lidar, N2000), map sheet L4443D, retrieved 12/2026 from CSC\'s mirror (nic.funet.fi, dem2m/2008_latest), CC BY 4.0: Mielakka, Kouvola',
    grid: 'ETRS-TM35FIN',
    tiles: tileRange([484, 486], [6746, 6748]),
    ...MIELAKKA_FRAME,
    // As the other sites. The survey is of the bare, graded hill in summer; 3 m takes off its
    // ditches and stones and keeps the runs' banks and rolls, which are 10 m and more across.
    snow: 3,
    // The bank behind the restaurant, which the stairs to the kota climb (kodan hänkkä): 3.3 m in
    // 8 m as surveyed, 22°. Softened 3 m it is 16° over twice that, and a stair rail down it is a
    // different thing. Inside this outline the softening is 0.8 m.
    sharp: { snow: 0.8, fade: 5, outline: [[-100, -62], [-76, -62], [-76, -102], [-100, -102]] },
    grounds: [
      // The zone's 600 × 700 m plus 60 m round it: the car park and the base, the front side, the
      // top, the north side and the flat at its foot. 70 m of relief.
      { name: 'mielakka', x: [-360, 360], z: [60, -760], cell: 2, step: 0.01 },
      // The woods, the streets and the rail yard round the hill at 4 m.
      { name: 'mielakka-around', x: [-700, 700], z: [460, -1160], cell: 4, step: 0.02 },
    ],
  },
  kuusankoski: {
    source: 'National Land Survey of Finland, Elevation model 2 m (lidar, N2000), map sheet L4444A, retrieved 12/2026 from CSC\'s mirror (nic.funet.fi, dem2m/2008_latest), CC BY 4.0: Urheilupuisto, Kuusankoski (Kouvola)',
    grid: 'ETRS-TM35FIN',
    tiles: tileRange([478, 479], [6752, 6753]),
    ...KUUSANKOSKI_FRAME,
    // A street spot: graded fields, a car park, and banks 3–4 m high and 8 m across between
    // them, which 3 m of softening would halve. 1 m takes off the survey's grain and no more.
    snow: 1,
    grounds: [
      // The zone's 280 × 560 m plus 60 m round it: the athletics track, the bank and the
      // pesäpallo field north of it, the halls and their car park. 30 m of relief.
      { name: 'kuusankoski', x: [-200, 200], z: [60, -620], cell: 2, step: 0.01 },
      // The woods and streets round the park at 4 m, as far as the two tiles cut reach north.
      { name: 'kuusankoski-around', x: [-480, 480], z: [380, -780], cell: 4, step: 0.02 },
    ],
  },
};

const dir = process.argv[2];
const SOURCE = SITES[process.argv[3] ?? 'laax'];
if (!dir || !SOURCE) throw new Error(`usage: node scripts/import-dem.ts <dir with the .xyz.zip tiles> [${Object.keys(SITES).join(' | ')}]`);
const GROUNDS = SOURCE.grounds;

// The source grid: every tile pasted into one, row 0 at the north edge, nodes at cell centres.
const T = 1000;
const SRC = 2;
const es = SOURCE.tiles.map((t) => Number(t.split('-')[0]));
const ns = SOURCE.tiles.map((t) => Number(t.split('-')[1]));
const e0 = Math.min(...es) * T + SRC / 2;
const n0 = (Math.max(...ns) + 1) * T - SRC / 2;
const cols = ((Math.max(...es) - Math.min(...es) + 1) * T) / SRC;
const rows = ((Math.max(...ns) - Math.min(...ns) + 1) * T) / SRC;
const src = new Float64Array(cols * rows).fill(NaN);

for (const t of SOURCE.tiles) {
  const file = tileFile(dir, t, '2');
  if (!file) throw new Error(`tile ${t}: no .xyz.zip in ${dir}`);
  eachPoint(file, (e, n, h) => {
    src[Math.round((n0 - n) / SRC) * cols + Math.round((e - e0) / SRC)] = h;
  });
}

// Snow: a separable Gaussian over the source grid.
function soften(a: Float64Array, sigma: number): Float64Array {
  const r = Math.ceil((3 * sigma) / SRC);
  const k: number[] = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-0.5 * ((i * SRC) / sigma) ** 2));
  const sum = k.reduce((s, v) => s + v, 0);
  const pass = (from: Float64Array, di: number, dj: number): Float64Array => {
    const out = new Float64Array(from.length);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        let v = 0;
        for (let o = -r; o <= r; o++) {
          const ii = Math.min(cols - 1, Math.max(0, i + o * di));
          const jj = Math.min(rows - 1, Math.max(0, j + o * dj));
          v += (k[o + r] ?? 0) * (from[jj * cols + ii] ?? 0);
        }
        out[j * cols + i] = v / sum;
      }
    }
    return out;
  };
  return pass(pass(a, 1, 0), 0, 1);
}
const softened = soften(src, SOURCE.snow);

// Rock: where the softened ground is steep, snow isn't there to fill it, so the survey's own
// shape comes back — faded in by slope, and the fade itself softened so there is no seam.
function withRock(soft: Float64Array, [from, to]: [number, number]): Float64Array {
  const w = new Float64Array(soft.length);
  for (let j = 1; j < rows - 1; j++) {
    for (let i = 1; i < cols - 1; i++) {
      const gx = ((soft[j * cols + i + 1] ?? 0) - (soft[j * cols + i - 1] ?? 0)) / (2 * SRC);
      const gz = ((soft[(j + 1) * cols + i] ?? 0) - (soft[(j - 1) * cols + i] ?? 0)) / (2 * SRC);
      const t = Math.min(1, Math.max(0, ((Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI - from) / (to - from)));
      w[j * cols + i] = t * t * (3 - 2 * t);
    }
  }
  const fade = soften(w, SOURCE?.snow ?? 3);
  const out = new Float64Array(soft.length);
  for (let k = 0; k < out.length; k++) out[k] = (soft[k] ?? 0) + ((src[k] ?? 0) - (soft[k] ?? 0)) * (fade[k] ?? 0);
  return out;
}
// Sharp: inside the outline, the less softened ground, by how far in from the outline's edge.
function withSharp(soft: Float64Array, sharp: Sharp): Float64Array {
  const fine = sharp.snow > 0 ? soften(src, sharp.snow) : new Float64Array(src);
  // Relief: what stands out of the ground's own shape `across` m wide — the ribs — times `relief`.
  const broad = soften(src, sharp.across ?? 20);
  const relief = sharp.relief ?? 1;
  if (relief !== 1) for (let k = 0; k < fine.length; k++) fine[k] = (fine[k] ?? 0) + (relief - 1) * ((fine[k] ?? 0) - (broad[k] ?? 0));
  const fins = sharp.fin ? finsOn(fine, broad, sharp.fin) : undefined;
  const toGame = frame(SOURCE as Site).toGame;
  const pts = sharp.outline;
  const out = new Float64Array(soft);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const [x, z] = toGame(e0 + i * SRC, n0 - j * SRC);
      // Inside (a ray's crossings), and how far from the nearest edge.
      let inside = false;
      let near = Infinity;
      for (let k = 0; k < pts.length; k++) {
        const [ax = 0, az = 0] = pts[k] ?? [];
        const [bx = 0, bz = 0] = pts[(k + 1) % pts.length] ?? [];
        if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) inside = !inside;
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)));
        near = Math.min(near, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
      }
      if (!inside) continue;
      const t = Math.min(1, near / sharp.fade);
      const k = j * cols + i;
      out[k] = (soft[k] ?? 0) + ((fine[k] ?? 0) + (fins?.[k] ?? 0) - (soft[k] ?? 0)) * t * t * (3 - 2 * t);
    }
  }
  return out;
}

/**
 * Fins: m to add, over the whole source grid. A rib's crest line is where what stands out of the
 * broad ground (lightly smoothed, so it is the rib and not the survey's grain) is highest across
 * the rib — along the broad ground's contour, as ribs run down its fall line.
 */
function finsOn(fine: Float64Array, broad: Float64Array, fin: Fin): Float64Array {
  const stand = new Float64Array(fine.length);
  for (let k = 0; k < stand.length; k++) stand[k] = (fine[k] ?? 0) - (broad[k] ?? 0);
  const rib = soften(stand, 3);
  const ribAt = (u: number, v: number): number => {
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const g = (a: number, b: number): number => rib[(j + b) * cols + i + a] ?? 0;
    return g(0, 0) * (1 - fu) * (1 - fv) + g(1, 0) * fu * (1 - fv) + g(0, 1) * (1 - fu) * fv + g(1, 1) * fu * fv;
  };
  // First the crest lines, as points: every node within a few metres of a crest says where the
  // crest is (the top of a parabola through three points of the rib's cross-section, along the
  // contour) and how much of a fin the rib carries there (0..1). Then each point raises a cone
  // round itself. The points lie closer than the nodes, so the cones run together into one
  // ridge with straight sides. (Marking the highest nodes instead beads it: a row of cones.
  // Taking each node's distance from its own parabola gives a fin with a wall down one side
  // wherever a rib is lopsided, as the parabola stops fitting part-way down the steep side.)
  const cone = new Float64Array(fine.length); // 0..1 down the fin's side: 1 on the crest
  const strength = new Float64Array(fine.length); // of the crest point each node's cone came from
  const D = 2; // nodes either side the rib's cross-section is read over (4 m)
  const reach = Math.ceil(fin.width / SRC) + 1;
  const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  for (let j = reach + 4; j < rows - reach - 4; j++) {
    for (let i = reach + 4; i < cols - reach - 4; i++) {
      const k = j * cols + i;
      const r = rib[k] ?? 0;
      if (r < fin.from * 0.5) continue;
      const gx = ((broad[k + 1] ?? 0) - (broad[k - 1] ?? 0)) / (2 * SRC);
      const gy = ((broad[k + cols] ?? 0) - (broad[k - cols] ?? 0)) / (2 * SRC);
      const g = Math.hypot(gx, gy);
      const slope = (Math.atan(g) * 180) / Math.PI;
      if (slope < fin.slope[0] || slope > fin.slope[1]) continue;
      const cx = -gy / g;
      const cy = gx / g;
      const a = ribAt(i + cx * D, j + cy * D);
      const b = ribAt(i - cx * D, j - cy * D);
      const lean = (a - b) / (2 * D * SRC); // m per m across
      const curve = (a - 2 * r + b) / (D * SRC) ** 2; // 1/m: under 0 on a crest
      if (curve > -0.002) continue;
      const toCrest = -lean / curve; // m along the contour to the parabola's top
      if (Math.abs(toCrest) > 1.5 * SRC) continue; // only a node beside the crest knows where it is
      const peak = r + (lean * lean) / (-2 * curve); // the rib's height at its crest
      const st = ease((peak - fin.from) / fin.from) * ease((-curve - 0.002) / 0.006) * Math.min(1, (slope - fin.slope[0]) / 5, (fin.slope[1] - slope) / 5);
      if (st <= 0) continue;
      const u = i + (cx * toCrest) / SRC;
      const v = j + (cy * toCrest) / SRC;
      for (let dj = -reach; dj <= reach; dj++) {
        for (let di = -reach; di <= reach; di++) {
          const c = 1 - (Math.hypot(i + di - u, j + dj - v) * SRC) / fin.width;
          const n = k + dj * cols + di;
          if (c > (cone[n] ?? 0)) {
            cone[n] = c;
            strength[n] = st;
          }
        }
      }
    }
  }
  // Eased: the strength blurred `taper` m wide reads, well inside a fin, a known share of it (the
  // fin's band is 2 × width across), and half that at a fin's very end. From half to all of it,
  // nothing to full height: cut off where a rib stops qualifying, a fin's end is a wall as tall
  // as the fin.
  const eased = soften(strength, fin.taper);
  let within = 0;
  let all = 0;
  for (let d = -4 * fin.taper; d <= 4 * fin.taper; d += 0.25) {
    const w = Math.exp(-0.5 * (d / fin.taper) ** 2);
    all += w;
    if (Math.abs(d) <= fin.width) within += w;
  }
  const out = new Float64Array(fine.length);
  for (let k = 0; k < out.length; k++) {
    const st = strength[k] ?? 0;
    if (st > 0) out[k] = fin.height * st * ease((((eased[k] ?? 0) * all) / (within * st) - 0.5) * 2) * (cone[k] ?? 0);
  }
  return out;
}
const rocked = SOURCE.rock ? withRock(softened, SOURCE.rock) : softened;
const snow = SOURCE.sharp ? withSharp(rocked, SOURCE.sharp) : rocked;

/** Bilinear height at LV95 (e, n). */
function at(e: number, n: number): number {
  const u = (e - e0) / SRC;
  const v = (n0 - n) / SRC;
  const i = Math.floor(u);
  const j = Math.floor(v);
  if (i < 0 || j < 0 || i + 1 >= cols || j + 1 >= rows) throw new Error(`${e.toFixed(0)}, ${n.toFixed(0)} is off the tiles: add tiles`);
  const fu = u - i;
  const fv = v - j;
  const g = (a: number, b: number): number => snow[(j + b) * cols + i + a] ?? NaN;
  const h = g(0, 0) * (1 - fu) * (1 - fv) + g(1, 0) * fu * (1 - fv) + g(0, 1) * (1 - fu) * fv + g(1, 1) * fu * fv;
  if (!Number.isFinite(h)) throw new Error(`no height at ${e.toFixed(0)}, ${n.toFixed(0)}`);
  return h;
}

const [E, N] = SOURCE.top;
const lv95 = frame(SOURCE).toLv95;
const zero = at(E, N);
mkdirSync(new URL('../parks/ground/', import.meta.url), { recursive: true });

for (const g of GROUNDS) {
  const [x0 = 0, x1 = 0] = g.x;
  const [z0 = 0, z1 = 0] = g.z;
  const gc = Math.round((x1 - x0) / g.cell) + 1;
  const gr = Math.round((z0 - z1) / g.cell) + 1;
  const h = new Float64Array(gc * gr);
  for (let j = 0; j < gr; j++) for (let i = 0; i < gc; i++) h[j * gc + i] = at(...lv95(x0 + i * g.cell, z0 - j * g.cell)) - zero;

  let lo = Infinity;
  let hi = -Infinity;
  for (const v of h) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const base = Math.floor(lo);
  if ((hi - base) / g.step > 65535) throw new Error(`${g.name}: ${(hi - base).toFixed(0)} m of relief won't fit in 16 bits at ${g.step} m`);
  const bytes = Buffer.alloc(gc * gr * 2);
  for (let i = 0; i < h.length; i++) bytes.writeUInt16LE(Math.round(((h[i] ?? 0) - base) / g.step), i * 2);

  const body = { cols: gc, rows: gr, x0, z0, cell: g.cell, base, step: g.step, data: bytes.toString('base64') };
  const file: DemFile = { name: g.name, source: `${SOURCE.source}; top ${SOURCE.grid ?? 'LV95'} ${E} ${N}, fall line ${SOURCE.bearing}°`, ...body, checksum: demChecksum(body) };
  writeFileSync(new URL(`../parks/ground/${g.name}.json`, import.meta.url), JSON.stringify(file) + '\n');
  console.log(`${g.name}: ${gc} × ${gr} nodes at ${g.cell} m, ${(bytes.length / 1024).toFixed(0)} kB, relief ${(hi - lo).toFixed(0)} m, checksum ${file.checksum}`);
}
