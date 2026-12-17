import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Params } from '../sim/params.ts';
import type { Brush, Obstacles } from '../sim/obstacles.ts';
import { glow, pooled } from './lamps.ts';
import type { Light } from './light.ts';

/**
 * What stands round a park on real ground (parks/scenery/, scripts/import-scenery.ts): the
 * mountains out to the horizon, render only; and the trees, which are the sim's (sim/trees.ts).
 *
 * The mountains are drawn in a pass of its own before the park, with a camera that reaches tens of
 * kilometres; then the depth is cleared and the park is drawn over it as before. The park's own
 * camera keeps its short range and its depth precision, and the ridden ground always draws over the
 * mountains, which it is in front of anyway: the camera is over it. The trees go in the park's own
 * scene (createTrees), as they stand on the ridden ground.
 */
export type BackdropGrid = { cols: number; rows: number; x0: number; z0: number; cell: number; base: number; step: number; none: number; heights: string; forest: string };
export type SceneryFile = {
  name: string;
  source: string;
  backdrop: BackdropGrid[]; // coarse first, then finer ones over the middle of it
  built?: Built;
};

/**
 * What people built on the land round a park — a rail yard, a town (scripts/import-osm-backdrop.ts):
 * drawn, never solid, the sim knows nothing of it. `near`: the ridden ground round the park (its
 * `around` ground); what stands inside that is drawn in the park's own pass, on that ground, and
 * the rest in the far pass.
 */
export type Built = {
  near: { x: [number, number]; z: [number, number] };
  tracks: number[][]; // each a railway track: x, y, z, x, y, z, … along it
  boxes: number[]; // 8 a box — a building, a wagon: x, y (the ground under it), z, yaw, length, width, height, 0xRRGGBB
  masts: number[]; // 5 a mast: x, y, z, height, 1 for a floodlight (0: a pole, a chimney)
};

export type Scenery = {
  /** What else stands out there (the lifts past the ridden ground): drawn in the far pass. */
  scene: THREE.Scene;
  /** What was built on the ridden ground round the park (`Built.near`): for the park's own scene. */
  near: THREE.Group;
  /** The far pass from `camera`; the caller then clears depth and draws the park. */
  drawFar(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, params: Params): void;
  dispose(): void;
};

const SNOW = new THREE.Color(0xf3f6fb);
const ROCK = new THREE.Color(0x7f8798);
const FOREST = new THREE.Color(0x22332b);
const ROCK_FROM = 35; // ° of slope where snow starts giving way to rock
const ROCK_TO = 48; // ° where it is all rock
const SINK = 0.6; // m a tree stands into the ground, so a coarse mesh's error doesn't leave it floating

type Grid = { g: BackdropGrid; h: Float32Array }; // h: NaN where there is no data

function decode(g: BackdropGrid): Grid {
  const bytes = Uint8Array.from(atob(g.heights), (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const h = new Float32Array(g.cols * g.rows);
  for (let i = 0; i < h.length; i++) {
    const v = view.getUint16(2 * i, true);
    h[i] = v === g.none ? NaN : g.base + v * g.step;
  }
  return { g, h };
}

/**
 * One grid as a mesh, coloured by what's on the ground: snow, rock where it is too steep to hold
 * snow, forest as the data has it. `hole`: a square (half-side, m) round the origin left out,
 * where a finer grid is drawn.
 */
function gridMesh(grid: Grid, hole: number, material: THREE.Material): THREE.Mesh {
  const { g, h } = grid;
  const forest = Uint8Array.from(atob(g.forest), (c) => c.charCodeAt(0));
  const pos = new Float32Array(g.cols * g.rows * 3);
  const col = new Float32Array(g.cols * g.rows * 3);
  const c = new THREE.Color();
  for (let j = 0; j < g.rows; j++) {
    for (let i = 0; i < g.cols; i++) {
      const k = j * g.cols + i;
      const y = h[k] ?? NaN;
      pos[3 * k] = g.x0 + i * g.cell;
      pos[3 * k + 1] = Number.isFinite(y) ? y : 0;
      pos[3 * k + 2] = g.z0 - j * g.cell;
      // Slope from the neighbours.
      const hx = (h[j * g.cols + Math.min(g.cols - 1, i + 1)] ?? y) - (h[j * g.cols + Math.max(0, i - 1)] ?? y);
      const hz = (h[Math.min(g.rows - 1, j + 1) * g.cols + i] ?? y) - (h[Math.max(0, j - 1) * g.cols + i] ?? y);
      const slope = Number.isFinite(hx + hz) ? (Math.atan(Math.hypot(hx, hz) / (2 * g.cell)) * 180) / Math.PI : 0;
      const t = THREE.MathUtils.smoothstep(slope, ROCK_FROM, ROCK_TO);
      c.copy(SNOW).lerp(ROCK, t);
      c.lerp(FOREST, Math.min(1, ((forest[k] ?? 0) / 255) * 1.4) * (1 - t * 0.5));
      c.toArray(col, 3 * k);
    }
  }
  const index: number[] = [];
  const inHole = (i: number, j: number): boolean => Math.abs(g.x0 + i * g.cell) < hole && Math.abs(g.z0 - j * g.cell) < hole;
  for (let j = 0; j + 1 < g.rows; j++) {
    for (let i = 0; i + 1 < g.cols; i++) {
      const a = j * g.cols + i;
      const b = a + 1;
      const d = a + g.cols;
      const e = d + 1;
      if (![a, b, d, e].every((k) => Number.isFinite(h[k] ?? NaN))) continue;
      if (hole > 0 && inHole(i, j) && inHole(i + 1, j + 1)) continue;
      index.push(a, b, d, b, e, d); // counter-clockwise from above
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * A spruce one metre tall: three tiers, narrow, the way they grow up here. The lowest reaches 0.16
 * of the height out: a little past the solid cone the sim stops you at (params.tree.crown).
 * Each vertex keeps how much snow it can hold (`hold`, 0..1): a tier's top more than its rim,
 * every other branch tip bare, the undersides and trunk none. Colour comes from `snowGeometry`.
 * `sides` and `rings` set the detail: the near tree's lumpy snow needs rings, a far one doesn't.
 */
function spruce(sides: number, rings: number): THREE.BufferGeometry {
  const hold: number[] = [];
  const parts = [
    [0.16, 0.55, 0.3],
    [0.12, 0.45, 0.58],
    [0.075, 0.36, 0.82],
  ].map(([r = 0, h = 0, y = 0]) => {
    const g = new THREE.ConeGeometry(r, h, sides, rings).translate(0, y, 0).toNonIndexed();
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const u = (pos.getY(i) - (y - h / 2)) / h; // 0 at the rim, 1 at the tip
      if (nor.getY(i) < -0.5) {
        hold.push(0); // the underside, out of the snow
        continue;
      }
      const tip = u < 0.01 && Math.round(((Math.atan2(pz, px) / (Math.PI * 2)) * sides + sides) % sides) % 2 === 1;
      // A fixed lumpiness from the vertex's place, so shared corners agree and the snow sits in clumps.
      const n = Math.sin(px * 127.1 + pz * 311.7 + pos.getY(i) * 74.7) * 43758.5453;
      const lump = n - Math.floor(n);
      // Needles show through in gaps between the clumps, more of them low on a tier.
      hold.push(tip ? 0.1 : lump < 0.3 - 0.2 * u ? 0.15 : Math.min(1, 0.6 + 0.4 * u));
    }
    return g;
  });
  const trunk = new THREE.CylinderGeometry(0.02, 0.03, 0.2, 5).translate(0, 0.1, 0).toNonIndexed();
  for (let i = 0; i < trunk.getAttribute('position').count; i++) hold.push(-1);
  const merged = mergeGeometries([...parts, trunk]);
  if (!merged) throw new Error('tree geometry did not merge');
  merged.userData.hold = Float32Array.from(hold);
  merged.setAttribute('color', new THREE.BufferAttribute(new Float32Array(hold.length * 3), 3));
  return merged;
}

const NEEDLES = new THREE.Color(0.15, 0.25, 0.18);
const BARK = new THREE.Color(0.16, 0.12, 0.09);
const RIME = new THREE.Color(0.9, 0.92, 0.95);
const shade = new THREE.Color();

// Crown snow (Lapland tykky): a spruce buried whole, drawn as one lumpy tube swept up a spine.
// Each shape is spine points [y, x, r], in tree heights: a candle, a hooded head drooping over,
// an arch bent over sideways, a fat lumpy tower. The bend stays high up, where the sim's cone is
// thin anyway (an arch's head reaches ~0.3 h out at ~0.7 h up).
const TYKKY: number[][][] = [
  [[0, 0, 0.16], [0.3, 0, 0.14], [0.65, 0, 0.11], [0.88, 0, 0.07], [0.98, 0, 0.03]],
  [[0, 0, 0.16], [0.45, 0, 0.13], [0.7, 0.02, 0.12], [0.82, 0.07, 0.1], [0.86, 0.13, 0.08], [0.82, 0.19, 0.06], [0.74, 0.22, 0.04]],
  [[0, 0, 0.14], [0.4, 0.01, 0.11], [0.6, 0.04, 0.09], [0.72, 0.11, 0.075], [0.77, 0.19, 0.065], [0.72, 0.26, 0.055], [0.62, 0.3, 0.045], [0.52, 0.31, 0.035]],
  [[0, 0, 0.18], [0.35, 0, 0.17], [0.62, 0.01, 0.14], [0.84, 0, 0.1], [0.98, 0, 0.04]],
];

function frac(v: number): number {
  return v - Math.floor(v);
}

function tykky(spine: number[][], shape: number, rings: number, sides: number): THREE.BufferGeometry {
  // Arc length along the spine, to space the rings evenly.
  const len = [0];
  for (let i = 1; i < spine.length; i++) {
    const [y0 = 0, x0 = 0] = spine[i - 1] ?? [];
    const [y1 = 0, x1 = 0] = spine[i] ?? [];
    len.push((len[i - 1] ?? 0) + Math.hypot(y1 - y0, x1 - x0));
  }
  const total = len[len.length - 1] ?? 1;
  // Ring centres and radii, evenly along the spine.
  const cx = new Float64Array(rings);
  const cy = new Float64Array(rings);
  const cr = new Float64Array(rings);
  const lumpy = shape === 3 ? 0.2 : 0.12;
  let seg = 1;
  for (let ring = 0; ring < rings; ring++) {
    const d = (ring / (rings - 1)) * total;
    while (seg < spine.length - 1 && (len[seg] ?? 0) < d) seg++;
    const [y0 = 0, x0 = 0, r0 = 0] = spine[seg - 1] ?? [];
    const [y1 = 0, x1 = 0, r1 = 0] = spine[seg] ?? [];
    const l0 = len[seg - 1] ?? 0;
    const u = Math.min(1, (d - l0) / Math.max(1e-6, (len[seg] ?? 0) - l0));
    cy[ring] = y0 + (y1 - y0) * u;
    cx[ring] = x0 + (x1 - x0) * u;
    // Pillows: the snow bulges where branch tiers hold it, a few to a tree, never quite in line.
    const t = d / total;
    const pillow = 1 + lumpy * (0.7 * Math.sin(t * Math.PI * (5 + shape) + shape) + 0.3 * Math.sin(t * 31 + shape * 2.3));
    cr[ring] = (r0 + (r1 - r0) * u) * pillow;
  }
  const pos: number[] = [];
  let tx = 0;
  let ty = 1;
  for (let ring = 0; ring < rings; ring++) {
    // Each ring square to the spine through its neighbours, so a bend turns smoothly.
    const a = Math.max(0, ring - 1);
    const b = Math.min(rings - 1, ring + 1);
    const dx = (cx[b] ?? 0) - (cx[a] ?? 0);
    const dy = (cy[b] ?? 0) - (cy[a] ?? 0);
    const dl = Math.hypot(dx, dy) || 1;
    tx = dx / dl;
    ty = dy / dl;
    const r = cr[ring] ?? 0;
    const d = (ring / (rings - 1)) * 1.05;
    for (let side = 0; side < sides; side++) {
      const th = (side / sides) * Math.PI * 2;
      const k = 1 + 0.5 * lumpy * Math.sin(th * 2 + d * 23 + shape * 1.7) + 0.3 * lumpy * Math.sin(th * 3 - d * 37);
      const n = Math.cos(th) * r * k;
      // Ring across the spine: in-plane normal (ty, −tx), out of plane z.
      pos.push((cx[ring] ?? 0) + ty * n, (cy[ring] ?? 0) - tx * n, Math.sin(th) * r * k);
    }
  }
  const endX = cx[rings - 1] ?? 0;
  const endY = cy[rings - 1] ?? 0;
  const endR = cr[rings - 1] ?? 0;
  const top = pos.length / 3;
  pos.push(endX + tx * endR * 0.7, endY + ty * endR * 0.7, 0);
  const bottom = top + 1;
  pos.push(0, 0, 0);
  const index: number[] = [];
  for (let ring = 0; ring < rings - 1; ring++) {
    for (let side = 0; side < sides; side++) {
      const a = ring * sides + side;
      const b = ring * sides + ((side + 1) % sides);
      index.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  const last = (rings - 1) * sides;
  for (let side = 0; side < sides; side++) {
    const next = (side + 1) % sides;
    index.push(last + next, last + side, top, side, next, bottom);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const nor = geo.getAttribute('normal');
  const hold = new Float32Array(nor.count);
  for (let i = 0; i < nor.count; i++) {
    // All snow; a rare dark gap on a steep side, where a branch tip shows through.
    const peek = Math.abs(nor.getY(i)) < 0.4 && frac(Math.sin(i * 91.3 + shape * 47.9) * 24634.6345) < 0.06;
    hold[i] = peek ? 0.45 : 1;
  }
  geo.userData.hold = hold;
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nor.count * 3), 3));
  return geo;
}

function snowGeometry(g: THREE.BufferGeometry, snow: number): void {
  const hold = g.userData.hold as Float32Array;
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < hold.length; i++) {
    const h = hold[i] ?? 0;
    if (h < 0) shade.copy(BARK);
    else shade.copy(NEEDLES).lerp(RIME, Math.min(1, Math.max(0, h * snow * 1.4 - 0.2 * (1 - snow))));
    col.setXYZ(i, shade.r, shade.g, shade.b);
  }
  col.needsUpdate = true;
}

const TILE = 100; // m: trees go in square tiles, so the view and the shadow map skip the ones out of sight
const FAR = 220; // m from the camera past which a tile draws the plain tree

export type Trees = {
  group: THREE.Group;
  snow: number;
  /** Lay `snow` (params.light.treeSnow, 0 bare .. 1 rimed) on the trees' branches. */
  setSnow(snow: number): void;
  /** Near or far detail per tile, from the camera. */
  update(camera: THREE.Vector3): void;
  dispose(): void;
};

/** The terrain's trees (sim/obstacles.ts, the first `trees` of them) as drawn: where the sim has them, on the same ground. */
export function createTrees(t: Obstacles, snow: number, tykkyShare: number): Trees {
  const near = spruce(12, 5); // ~380 triangles
  const far = spruce(7, 1); // ~70
  // Crown snow (TYKKY), near ~440 triangles and far ~100. Snow whatever treeSnow is set to.
  const crownNear = TYKKY.map((spine, i) => tykky(spine, i, 22, 10));
  const crownFar = TYKKY.map((spine, i) => tykky(spine, i, 8, 6));
  for (const g of [...crownNear, ...crownFar]) snowGeometry(g, 1);
  const nears = [near, ...crownNear];
  const fars = [far, ...crownFar];
  const material = pooled(new THREE.MeshLambertMaterial({ vertexColors: true }));
  // Per tile, the trees of each kind: 0 spruce, 1.. a TYKKY shape. `tykkyShare` of them are
  // crown snow, picked by a fixed hash of each tree, so the same ones every load.
  const tiles = new Map<string, number[][]>();
  for (let k = 0; k < t.trees; k++) {
    const key = `${Math.floor((t.x[k] ?? 0) / TILE)},${Math.floor((t.z[k] ?? 0) / TILE)}`;
    const lists = tiles.get(key) ?? nears.map((): number[] => []);
    const crowned = frac(Math.sin(k * 78.233) * 43758.5453) < tykkyShare;
    const kind = crowned ? 1 + Math.floor(frac(Math.sin(k * 39.346) * 43758.5453) * TYKKY.length) : 0;
    lists[kind]?.push(k);
    tiles.set(key, lists);
  }
  const group = new THREE.Group();
  group.matrixAutoUpdate = false; // trees stand still: no matrices to walk each frame
  group.matrixWorldAutoUpdate = false;
  const pairs: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; centre: THREE.Vector3 }[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const tint = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3(1, 0, 0);
  for (const [kind, list] of [...tiles.values()].flatMap((lists) => lists.map((list, kind) => [kind, list] as const))) {
    if (list.length === 0) continue;
    const a = new THREE.InstancedMesh(nears[kind] ?? near, material, list.length);
    list.forEach((k, i) => {
      const h = t.h[k] ?? 0;
      // A fixed spread per tree (not random: the same trees every load). Narrower, never wider,
      // than the sim's cone allows for.
      const f = frac(Math.sin(k * 12.9898) * 43758.5453);
      q.setFromAxisAngle(up, f * Math.PI * 2);
      let bulk = 0.85 + 0.15 * f;
      if (kind > 0) {
        // Crown snow: each its own lean (up to ~5°) and bulk.
        const g = frac(Math.sin(k * 93.989) * 43758.5453);
        q.multiply(lean.setFromAxisAngle(side, (g - 0.5) * 0.17));
        bulk = 0.8 + 0.2 * g;
      }
      s.set(h * bulk, h, h * bulk);
      p.set(t.x[k] ?? 0, (t.base[k] ?? 0) - SINK, t.z[k] ?? 0);
      a.setMatrixAt(i, m.compose(p, q, s));
      a.setColorAt(i, tint.setRGB(0.85 + 0.3 * f, 0.88 + 0.24 * f, 0.92 + 0.16 * f)); // × the vertex colour: one tree a shade off the next
    });
    a.computeBoundingSphere();
    // The far tile shares the near one's placement.
    const b = new THREE.InstancedMesh(fars[kind] ?? far, material, list.length);
    b.instanceMatrix = a.instanceMatrix;
    b.instanceColor = a.instanceColor;
    b.boundingSphere = a.boundingSphere;
    for (const mesh of [a, b]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    b.visible = false;
    pairs.push({ near: a, far: b, centre: a.boundingSphere?.center.clone() ?? new THREE.Vector3() });
  }
  const trees: Trees = {
    group,
    snow,
    setSnow(n) {
      trees.snow = n;
      snowGeometry(near, n);
      snowGeometry(far, n);
    },
    update(camera) {
      for (const pair of pairs) {
        const isFar = Math.hypot(pair.centre.x - camera.x, pair.centre.z - camera.z) > FAR + TILE * 0.7;
        pair.near.visible = !isFar;
        pair.far.visible = isFar;
      }
    },
    dispose() {
      for (const g of [...nears, ...fars]) g.dispose();
      material.dispose();
      for (const pair of pairs) pair.near.dispose();
    },
  };
  trees.setSnow(snow);
  return trees;
}

const TWIG = new THREE.Color(0.3, 0.17, 0.13); // bare stems in winter: the red-brown of dogwood and willow
const STRAW = new THREE.Color(0.74, 0.66, 0.42); // last summer's grass
const STALK = new THREE.Color(0.5, 0.39, 0.25); // a dead weed's stem
const SEED = new THREE.Color(0.27, 0.18, 0.12); // and its seed head
// Brush (sim/obstacles.ts `Brush`): lower than `grassBelow` m it is a tuft of dry grass, from
// `bushFrom` m a leafless bush, between them last summer's weeds — bare stalks with seed heads.
// It is drawn in square tiles `tile` m a side, so the view skips those out of sight.
// It stands `sink` m into the snow. A board within `reach` ([m, m per m of its
// height]) of its foot lays it over by up to `lean` rad, the way the board goes and away from it;
// it comes back on a spring (`stiff` 1/s², `damp` 1/s), a little loose so it shakes.
const BRUSH = { grassBelow: 0.6, bushFrom: 1, tile: 50, sink: 0.06, reach: [0.45, 0.35], lean: 1.2, stiff: 110, damp: 7, over: 0.2 };

/**
 * Sweeps a tube along `path` ([x, y, z, radius] each) into the arrays, `from` at its foot shading
 * to `to` at its tip. Its rings lie flat: stems stand nearer upright than not. Two `sides` is a
 * flat blade, one face, across `turn` (rad).
 */
function sweepStem(pos: number[], col: number[], index: number[], path: number[][], sides: number, turn: number, from: THREE.Color, to: THREE.Color): void {
  const base = pos.length / 3;
  const n = path.length;
  for (let i = 0; i < n; i++) {
    const [x = 0, y = 0, z = 0, r = 0] = path[i] ?? [];
    shade.copy(from).lerp(to, i / (n - 1));
    for (let s = 0; s < sides; s++) {
      const th = turn + (s / sides) * Math.PI * 2;
      pos.push(x + Math.cos(th) * r, y, z + Math.sin(th) * r);
      col.push(shade.r, shade.g, shade.b);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s < (sides === 2 ? 1 : sides); s++) {
      const a = base + i * sides + s;
      const b = base + i * sides + ((s + 1) % sides);
      index.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
}

/** A lump of snow at (x, y, z), `r` wide and `flat` of that high. `round` takes its normals ([vertex, x, y, z] each): a ball's own, so it shades round. */
function snowLump(pos: number[], col: number[], index: number[], round: number[], x: number, y: number, z: number, r: number, flat: number, detail: number): void {
  const ball = new THREE.IcosahedronGeometry(1, detail);
  const p = ball.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const n = Math.hypot(p.getX(i), p.getY(i) / flat, p.getZ(i));
    round.push(pos.length / 3, p.getX(i) / n, p.getY(i) / flat / n, p.getZ(i) / n);
    index.push(pos.length / 3);
    pos.push(x + p.getX(i) * r, y + p.getY(i) * r * flat, z + p.getZ(i) * r);
    col.push(RIME.r, RIME.g, RIME.b);
  }
  ball.dispose();
}

function brushGeometry(pos: number[], col: number[], index: number[], round: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const normal = geo.getAttribute('normal');
  for (let i = 0; i < round.length; i += 4) normal.setXYZ(round[i] ?? 0, round[i + 1] ?? 0, round[i + 2] ?? 0, round[i + 3] ?? 0);
  return geo;
}

/** A leafless bush 1 m tall and about as wide: stems fanning up out of a snow hump, each forking, snow caught in the forks. */
function bush(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const round: number[] = [];
  const tip = TWIG.clone().lerp(RIME, 0.3);
  const STEMS = 17;
  for (let i = 0; i < STEMS; i++) {
    const f = frac(Math.sin((i + 1) * 12.9898) * 43758.5453);
    const g = i / (STEMS - 1); // 0 the middle stems, tall and upright; 1 the outer, short and leaning
    const az = i * 2.39996 + f; // the golden angle: no two stems the same way
    const out = 0.1 + 0.4 * g;
    const top = 1 - 0.4 * g;
    const at = (u: number): number[] => [Math.cos(az) * (0.03 + out * u ** 1.6), top * u, Math.sin(az) * (0.03 + out * u ** 1.6), 0.024 * (1 - 0.75 * u)];
    sweepStem(pos, col, index, [at(0), at(0.33), at(0.66), at(1)], 3, f * 6, TWIG, tip);
    for (const [u, sideways] of [[0.42 + 0.1 * f, 1.1], [0.68, -1.3]] as const) {
      if (sideways < 0 && i % 3 === 0) continue;
      const [x = 0, y = 0, z = 0, r = 0] = at(u);
      const a = az + sideways;
      const len = 0.2 * (1.2 - u);
      sweepStem(pos, col, index, [[x, y, z, r * 0.7], [x + Math.cos(a) * len * 0.6, y + 0.14 * top, z + Math.sin(a) * len * 0.6, r * 0.5], [x + Math.cos(a) * len, y + 0.3 * top * (1.15 - u), z + Math.sin(a) * len, r * 0.25]], 3, f * 4, TWIG, tip);
      if (sideways > 0 && i % 2 === 0) snowLump(pos, col, index, round, x, y + 0.015, z, 0.04 + 0.025 * f, 0.55, 0);
    }
  }
  snowLump(pos, col, index, round, 0, 0.02, 0, 0.3, 0.3, 1);
  return brushGeometry(pos, col, index, round);
}

/** A tuft of dry grass 1 m tall: blades fanning out of one foot, the outer ones bowed over. */
function grass(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const foot = STRAW.clone().multiplyScalar(0.7);
  const tip = STRAW.clone().lerp(RIME, 0.25);
  const BLADES = 18;
  for (let i = 0; i < BLADES; i++) {
    const f = frac(Math.sin((i + 1) * 12.9898) * 43758.5453);
    const g = i / (BLADES - 1);
    const az = i * 2.39996 + f;
    const out = 0.12 + 0.6 * g;
    const top = 1 - 0.55 * g;
    const at = (u: number): number[] => [Math.cos(az) * out * u * u, top * u * (1 - 0.2 * g * u), Math.sin(az) * out * u * u, 0.04 * (1 - u) + 0.005];
    sweepStem(pos, col, index, [at(0), at(0.4), at(0.75), at(1)], 2, az + Math.PI / 2, foot, tip);
  }
  return brushGeometry(pos, col, index, []);
}

/** Dry weeds 1 m tall: a few bare stalks, near upright, a seed head on each and on a side shoot or two. */
function weed(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const STALKS = 5;
  for (let i = 0; i < STALKS; i++) {
    const f = frac(Math.sin((i + 1) * 12.9898) * 43758.5453);
    const g = i / (STALKS - 1);
    const az = i * 2.39996 + f;
    const out = 0.05 + 0.3 * g;
    const top = 1 - 0.45 * g;
    const at = (u: number, r: number): number[] => [Math.cos(az) * (0.04 * g + out * u * u), top * u, Math.sin(az) * (0.04 * g + out * u * u), r];
    sweepStem(pos, col, index, [at(0, 0.016), at(0.45, 0.013), at(0.82, 0.01)], 3, f * 6, STALK, STALK);
    sweepStem(pos, col, index, [at(0.82, 0.01), at(0.88, 0.032), at(0.95, 0.026), at(1, 0.004)], 3, f * 6, SEED, SEED);
    if (i % 2 === 0) {
      const [x = 0, y = 0, z = 0] = at(0.55, 0);
      const a = az + 2 + f;
      const shoot = (u: number, r: number): number[] => [x + Math.cos(a) * 0.14 * u, y + 0.2 * top * u, z + Math.sin(a) * 0.14 * u, r];
      sweepStem(pos, col, index, [shoot(0, 0.01), shoot(0.7, 0.008)], 3, f * 4, STALK, STALK);
      sweepStem(pos, col, index, [shoot(0.7, 0.008), shoot(0.82, 0.024), shoot(1, 0.004)], 3, f * 4, SEED, SEED);
    }
  }
  return brushGeometry(pos, col, index, []);
}

export type BrushMeshes = {
  group: THREE.Group;
  /** Lays over what the board is in, and lets the rest swing back. `course`: the way it goes (rad, π toward −Z). */
  update(board: { x: number; y: number; z: number }, course: number, dt: number): void;
  dispose(): void;
};

/** The terrain's bushes and grass as drawn: where the terrain has them, giving way under the board. */
export function createBrush(b: Brush): BrushMeshes {
  const geos = [bush(), weed(), grass()];
  const material = pooled(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  // Per tile and kind (0 bush, 1 weeds, 2 grass), the brush in it.
  const lists = new Map<string, number[]>();
  for (let k = 0; k < b.count; k++) {
    const h = b.h[k] ?? 0;
    const key = `${h >= BRUSH.bushFrom ? 0 : h >= BRUSH.grassBelow ? 1 : 2},${Math.floor((b.x[k] ?? 0) / BRUSH.tile)},${Math.floor((b.z[k] ?? 0) / BRUSH.tile)}`;
    const list = lists.get(key) ?? [];
    list.push(k);
    lists.set(key, list);
  }
  const group = new THREE.Group();
  const meshes: THREE.InstancedMesh[] = [];
  const meshOf: THREE.InstancedMesh[] = [];
  const slot = new Int32Array(b.count);
  for (const [key, list] of lists) {
    const mesh = new THREE.InstancedMesh(geos[Number(key.split(',')[0])], material, list.length);
    meshes.push(mesh);
    list.forEach((k, i) => {
      meshOf[k] = mesh;
      slot[k] = i;
    });
  }
  // How far over each is (rad, as x and z of the way its top goes), and how fast that changes.
  const lean = new Float32Array(b.count * 2);
  const rate = new Float32Array(b.count * 2);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const over = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const tint = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const place = (k: number): void => {
    const h = b.h[k] ?? 0;
    // A fixed turn and spread per bush (not random: the same every load).
    const f = frac(Math.sin((k + 1) * 12.9898) * 43758.5453);
    const lx = lean[2 * k] ?? 0;
    const lz = lean[2 * k + 1] ?? 0;
    const angle = Math.hypot(lx, lz);
    q.setFromAxisAngle(up, f * Math.PI * 2);
    if (angle > 1e-4) q.premultiply(over.setFromAxisAngle(axis.set(lz / angle, 0, -lx / angle), angle));
    const bulk = 0.8 + 0.3 * f;
    s.set(h * bulk, h, h * bulk);
    p.set(b.x[k] ?? 0, (b.base[k] ?? 0) - BRUSH.sink, b.z[k] ?? 0);
    meshOf[k]?.setMatrixAt(slot[k] ?? 0, m.compose(p, q, s));
  };
  for (let k = 0; k < b.count; k++) {
    place(k);
    const f = frac(Math.sin((k + 1) * 78.233) * 43758.5453);
    meshOf[k]?.setColorAt(slot[k] ?? 0, tint.setRGB(0.85 + 0.3 * f, 0.85 + 0.3 * f, 0.85 + 0.3 * f));
  }
  for (const mesh of meshes) {
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return {
    group,
    update(board, course, dt) {
      const step = Math.min(dt, 0.05);
      const cx = Math.sin(course);
      const cz = Math.cos(course);
      for (let k = 0; k < b.count; k++) {
        const h = b.h[k] ?? 0;
        const dx = (b.x[k] ?? 0) - board.x;
        const dz = (b.z[k] ?? 0) - board.z;
        const reach = (BRUSH.reach[0] ?? 0) + (BRUSH.reach[1] ?? 0) * h;
        const d = Math.hypot(dx, dz);
        let tx = 0;
        let tz = 0;
        // Under the board: over the way the board goes, and aside from it.
        if (d < reach && board.y - (b.base[k] ?? 0) < h + BRUSH.over) {
          const wx = cx * reach + dx;
          const wz = cz * reach + dz;
          const w = Math.hypot(wx, wz) || 1;
          const push = (1 - d / reach) * BRUSH.lean;
          tx = (wx / w) * push;
          tz = (wz / w) * push;
        } else if ((lean[2 * k] ?? 0) === 0 && (lean[2 * k + 1] ?? 0) === 0) continue;
        for (let c = 0; c < 2; c++) {
          const i = 2 * k + c;
          const v = (rate[i] ?? 0) + (BRUSH.stiff * ((c === 0 ? tx : tz) - (lean[i] ?? 0)) - BRUSH.damp * (rate[i] ?? 0)) * step;
          rate[i] = v;
          lean[i] = (lean[i] ?? 0) + v * step;
        }
        // At rest again: stop there, so it is skipped until the next board.
        if (tx === 0 && tz === 0 && Math.hypot(lean[2 * k] ?? 0, lean[2 * k + 1] ?? 0) < 2e-3 && Math.hypot(rate[2 * k] ?? 0, rate[2 * k + 1] ?? 0) < 2e-2) {
          lean[2 * k] = lean[2 * k + 1] = rate[2 * k] = rate[2 * k + 1] = 0;
        }
        place(k);
        const mesh = meshOf[k];
        if (mesh) mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const g of geos) g.dispose();
      material.dispose();
      for (const mesh of meshes) mesh.dispose();
    },
  };
}

const TRACK = 0x47454a; // ballast and sleepers through the snow
const TRACK_WIDTH = 2.2; // m
const ROOF_SNOW = 0xf1f4f8;
const MAST = 0x8b939d;
// A rail yard's floodlights are sodium: orange, and they glow through any haze.
const SODIUM = new THREE.MeshBasicMaterial({ color: 0xffb162, toneMapped: false, fog: false });

/** `Built` as meshes: [what stands on the ridden ground, the rest]. A few instanced meshes each. */
function builtGroups(b: Built): [THREE.Group, THREE.Group] {
  const groups: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const isNear = (x: number, z: number): boolean => x > b.near.x[0] && x < b.near.x[1] && z < b.near.z[0] && z > b.near.z[1];
  const which = (x: number, z: number): 0 | 1 => (isNear(x, z) ? 0 : 1);

  // Tracks: a dark ribbon along each, a hand above the snow.
  const ribbons: [number[], number[]] = [[], []];
  for (const t of b.tracks) {
    for (let i = 0; i + 5 < t.length; i += 3) {
      const [ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0] = t.slice(i, i + 6);
      const d = Math.hypot(bx - ax, bz - az) || 1;
      const nx = (-(bz - az) / d) * (TRACK_WIDTH / 2);
      const nz = ((bx - ax) / d) * (TRACK_WIDTH / 2);
      const up = 0.12;
      ribbons[which((ax + bx) / 2, (az + bz) / 2)].push(ax - nx, ay + up, az - nz, ax + nx, ay + up, az + nz, bx + nx, by + up, bz + nz, ax - nx, ay + up, az - nz, bx + nx, by + up, bz + nz, bx - nx, by + up, bz - nz);
    }
  }
  const trackMaterial = pooled(new THREE.MeshLambertMaterial({ color: TRACK, side: THREE.DoubleSide }));
  ribbons.forEach((list, k) => {
    if (list.length === 0) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, trackMaterial);
    mesh.frustumCulled = false;
    groups[k]?.add(mesh);
  });

  // Boxes, and the snow on each one's top.
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const body = pooled(new THREE.MeshLambertMaterial());
  const snow = pooled(new THREE.MeshLambertMaterial({ color: ROOF_SNOW }));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  const place = (count: number, material: THREE.Material, group: THREE.Group): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(unit, material, count);
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  for (const k of [0, 1] as const) {
    const mine: number[] = [];
    for (let i = 0; i + 7 < b.boxes.length; i += 8) if (which(b.boxes[i] ?? 0, b.boxes[i + 2] ?? 0) === k) mine.push(i);
    if (mine.length === 0) continue;
    const walls = place(mine.length, body, groups[k]);
    const caps = place(mine.length, snow, groups[k]);
    mine.forEach((i, n) => {
      const [x = 0, y = 0, z = 0, yaw = 0, length = 1, width = 1, height = 1, paint = 0] = b.boxes.slice(i, i + 8);
      q.setFromAxisAngle(up, -yaw);
      walls.setMatrixAt(n, m.compose(new THREE.Vector3(x, y + height / 2, z), q, new THREE.Vector3(width, height, length)));
      walls.setColorAt(n, c.setHex(paint));
      caps.setMatrixAt(n, m.compose(new THREE.Vector3(x, y + height + 0.12, z), q, new THREE.Vector3(width + 0.3, 0.25, length + 0.3)));
    });
    walls.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    if (walls.instanceColor) walls.instanceColor.needsUpdate = true;
  }

  // Masts: a thin lattice's worth of steel; a floodlight's has a head frame and its lamps.
  const steel = pooled(new THREE.MeshLambertMaterial({ color: MAST }));
  for (const k of [0, 1] as const) {
    const mine: number[] = [];
    for (let i = 0; i + 4 < b.masts.length; i += 5) if (which(b.masts[i] ?? 0, b.masts[i + 2] ?? 0) === k) mine.push(i);
    const floods = mine.filter((i) => b.masts[i + 4] === 1);
    if (mine.length === 0) continue;
    const shafts = place(mine.length, steel, groups[k]);
    mine.forEach((i, n) => {
      const [x = 0, y = 0, z = 0, h = 20, flood = 0] = b.masts.slice(i, i + 5);
      const across = flood ? 0.9 : 0.35;
      shafts.setMatrixAt(n, m.compose(new THREE.Vector3(x, y + h / 2, z), q.identity(), new THREE.Vector3(across, h, across)));
    });
    shafts.instanceMatrix.needsUpdate = true;
    if (floods.length === 0) continue;
    const heads = place(floods.length, steel, groups[k]);
    const lamps = place(floods.length, SODIUM, groups[k]);
    floods.forEach((i, n) => {
      const [x = 0, y = 0, z = 0, h = 20] = b.masts.slice(i, i + 5);
      heads.setMatrixAt(n, m.compose(new THREE.Vector3(x, y + h, z), q.identity(), new THREE.Vector3(3.4, 0.5, 3.4)));
      lamps.setMatrixAt(n, m.compose(new THREE.Vector3(x, y + h - 0.6, z), q.identity(), new THREE.Vector3(2.8, 0.7, 2.8)));
    });
    heads.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = true;
    // And each one's glow, seen from across the yard.
    const stars = glow(floods.flatMap((i) => [b.masts[i] ?? 0, (b.masts[i + 1] ?? 0) + (b.masts[i + 3] ?? 20) - 0.6, b.masts[i + 2] ?? 0]), 0xffb162, 14);
    stars.userData.glow = true;
    groups[k].add(stars);
  }
  for (const g of groups) g.userData.dispose = [unit, body, snow, steel, trackMaterial];
  return groups;
}

export function createScenery(file: SceneryFile, light: Light): Scenery {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 1, 20000);
  const fog = new THREE.Fog(light.fog.color, 600, 26000);
  scene.fog = fog;
  // The sky moves here, behind the mountains.
  scene.add(light.sky);
  const sun = new THREE.DirectionalLight();
  const fill = new THREE.HemisphereLight();
  scene.add(sun, sun.target, fill);

  const grids = file.backdrop.map(decode);
  const ground = pooled(new THREE.MeshLambertMaterial({ vertexColors: true }));
  grids.forEach((grid, i) => {
    const finer = grids[i + 1];
    const hole = finer ? finer.g.cols * 0.5 * finer.g.cell - grid.g.cell : 0;
    const mesh = gridMesh(grid, hole, ground);
    mesh.userData.backdrop = true; // its own, to dispose; the lifts added here belong to the scene view
    scene.add(mesh);
  });

  const [near, far] = file.built ? builtGroups(file.built) : [new THREE.Group(), new THREE.Group()];
  scene.add(far);

  return {
    scene,
    near,
    drawFar(renderer, from, params) {
      camera.position.copy(from.position);
      camera.quaternion.copy(from.quaternion);
      if (camera.fov !== from.fov || camera.aspect !== from.aspect) {
        camera.fov = from.fov;
        camera.aspect = from.aspect;
        camera.updateProjectionMatrix();
      }
      fog.color.copy(light.fog.color);
      fog.near = params.light.hazeNear;
      fog.far = params.light.hazeFar;
      // At night the slope's floodlights don't reach the land beyond: it keeps a tenth of them.
      const dim = 1 - 0.9 * Math.min(1, Math.max(0, params.light.night));
      sun.color.copy(light.sun.color);
      sun.intensity = light.sun.intensity * dim;
      sun.position.copy(light.sun.position).sub(light.sun.target.position);
      fill.color.copy(light.fill.color);
      fill.groundColor.copy(light.fill.groundColor);
      fill.intensity = light.fill.intensity * dim;
      light.sky.position.copy(from.position);
      light.sky.scale.setScalar(camera.far * 0.95);
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh && o !== light.sky && o.userData.backdrop) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      near.removeFromParent();
      for (const g of [near, far]) {
        g.traverse((o) => {
          if (o instanceof THREE.InstancedMesh) o.dispose();
          else if (o instanceof THREE.Mesh) o.geometry.dispose();
          else if (o instanceof THREE.Points) {
            o.geometry.dispose();
            (o.material as THREE.PointsMaterial).map?.dispose();
            (o.material as THREE.Material).dispose();
          }
        });
        for (const d of (g.userData.dispose as { dispose(): void }[] | undefined) ?? []) d.dispose();
      }
    },
  };
}
