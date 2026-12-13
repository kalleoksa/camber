import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Params } from '../sim/params.ts';
import type { Obstacles } from '../sim/obstacles.ts';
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
};

export type Scenery = {
  /** What else stands out there (the lifts past the ridden ground): drawn in the far pass. */
  scene: THREE.Scene;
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
 * every other branch tip bare, the undersides and trunk none. Colour comes from `snowTrees`.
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
export function createTrees(t: Obstacles, snow: number): Trees {
  const near = spruce(12, 5); // ~380 triangles
  const far = spruce(7, 1); // ~70
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const tiles = new Map<string, number[]>();
  for (let k = 0; k < t.trees; k++) {
    const key = `${Math.floor((t.x[k] ?? 0) / TILE)},${Math.floor((t.z[k] ?? 0) / TILE)}`;
    const list = tiles.get(key) ?? [];
    list.push(k);
    tiles.set(key, list);
  }
  const group = new THREE.Group();
  group.matrixAutoUpdate = false; // trees stand still: no matrices to walk each frame
  group.matrixWorldAutoUpdate = false;
  const pairs: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; centre: THREE.Vector3 }[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const tint = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  for (const list of tiles.values()) {
    const a = new THREE.InstancedMesh(near, material, list.length);
    list.forEach((k, i) => {
      const h = t.h[k] ?? 0;
      // A fixed spread per tree (not random: the same trees every load). Narrower, never wider,
      // than the sim's cone allows for.
      const r = Math.sin(k * 12.9898) * 43758.5453;
      const f = r - Math.floor(r);
      q.setFromAxisAngle(up, f * Math.PI * 2);
      s.set(h * (0.85 + 0.15 * f), h, h * (0.85 + 0.15 * f));
      p.set(t.x[k] ?? 0, (t.base[k] ?? 0) - SINK, t.z[k] ?? 0);
      a.setMatrixAt(i, m.compose(p, q, s));
      a.setColorAt(i, tint.setRGB(0.85 + 0.3 * f, 0.88 + 0.24 * f, 0.92 + 0.16 * f)); // × the vertex colour: one tree a shade off the next
    });
    a.computeBoundingSphere();
    // The far tile shares the near one's placement.
    const b = new THREE.InstancedMesh(far, material, list.length);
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
      near.dispose();
      far.dispose();
      material.dispose();
      for (const pair of pairs) pair.near.dispose();
    },
  };
  trees.setSnow(snow);
  return trees;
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
  const ground = new THREE.MeshLambertMaterial({ vertexColors: true });
  grids.forEach((grid, i) => {
    const finer = grids[i + 1];
    const hole = finer ? finer.g.cols * 0.5 * finer.g.cell - grid.g.cell : 0;
    const mesh = gridMesh(grid, hole, ground);
    mesh.userData.backdrop = true; // its own, to dispose; the lifts added here belong to the scene view
    scene.add(mesh);
  });

  return {
    scene,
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
      sun.color.copy(light.sun.color);
      sun.intensity = light.sun.intensity;
      sun.position.copy(light.sun.position).sub(light.sun.target.position);
      fill.color.copy(light.fill.color);
      fill.groundColor.copy(light.fill.groundColor);
      fill.intensity = light.fill.intensity;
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
    },
  };
}
