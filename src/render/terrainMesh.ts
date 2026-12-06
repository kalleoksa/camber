import * as THREE from 'three';
import { demField } from '../sim/dem.ts';
import { sampleField, type Field, type FieldSample } from '../sim/heightfield.ts';
import { createContact, groomedAt, type SlopeConfig, type Terrain } from '../sim/terrain.ts';

/**
 * The terrain as chunks, each drawn at the detail its distance from the camera needs: fine near
 * (where cut takeoff sides and knuckles have to read), coarse far. Normals come from the
 * terrain itself rather than from each mesh, so chunks at different detail shade the same where
 * they meet, and a short skirt round every chunk hides the cracks between them. Coarse chunks
 * are built up front; finer ones as the camera nears them, a few rows per frame, so building
 * never stalls a frame; fine chunks far behind are dropped again.
 */
export type TerrainMesh = {
  group: THREE.Group;
  /** Choose each chunk's detail for a camera there, and spend up to `budget` ms building. */
  update(camera: THREE.Vector3, budget: number): void;
  /** Triangles currently drawn — a diagnostic. */
  triangles(): number;
  /**
   * The terrain changed under `rects` (everywhere when omitted): rebuild the chunks there from
   * `next`, coarse at once. A chunk on screen keeps its old mesh until the detail it wants is built.
   */
  invalidate(next: Terrain, rects?: readonly Rect[]): void;
  dispose(): void;
};

/** A world-space box on the ground, x0 < x1, z0 < z1. */
export type Rect = { x0: number; x1: number; z0: number; z1: number };

const CHUNK = 64; // m
const CELLS = [0.5, 1.25, 3, 8]; // m per level, finest first; the last only off the park, on the mountain round it
const NEAR = [90, 220, 500]; // m from the camera within which level 0, 1, then 2 is wanted
const DROP = 260; // m beyond which a fine (level 0) chunk is freed
const SKIRT = 1.5; // m the skirt hangs below a chunk's edge
const RUN_OUT = 20; // m of terrain above the start (z > 0)
// Rock by slope and shape, on the real ground under the features (already softened for snow
// cover). Snow holds on open slopes to ~50° and mostly sluffs off past ~60° (Avalanche Canada;
// snow-cover models drop snow past 50–60°). Shape moves that line: a hollow — a couloir's floor,
// the foot of a wall — collects the sluff and the wind's snow and stays white steeper, while a rib
// or an edge is scoured and shows rock sooner.
const ROCK_FROM = 50; // °, where snow starts giving way to rock on an open slope
const ROCK_TO = 60; // °, all rock
const HOLLOW_R = 12; // m, the reach a hollow or a rib is read over (a couloir's floor is 12–20 m wide)
const HOLLOW = 15; // ° the rock line moves per unit of hollowness (ring's mean rise over its radius)
const HOLLOW_MAX = 10; // °, the most it moves either way
const ROCK_NOISE = 4; // ° the rock line wanders by, so it breaks up instead of following a contour
const ROCK_PATCH = 9; // m, the size of that wander

/** Smooth value noise in −1..1 from position only, so chunks at every detail agree. */
function noise(x: number, z: number): number {
  const hash = (i: number, j: number): number => {
    const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return (h - Math.floor(h)) * 2 - 1;
  };
  const u = x / ROCK_PATCH;
  const v = z / ROCK_PATCH;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const fu = u - i;
  const fv = v - j;
  const su = fu * fu * (3 - 2 * fu);
  const sv = fv * fv * (3 - 2 * fv);
  const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * su;
  const b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * su;
  return a + (b - a) * sv;
}

type Chunk = {
  x0: number;
  z0: number; // the chunk's uphill edge (larger z)
  cx: number;
  cz: number;
  coarse: number; // the coarsest level it is drawn at
  levels: (THREE.Mesh | undefined)[];
  shown: THREE.Mesh | undefined;
  building: { level: number; rows: Generator<void, THREE.Mesh, void> } | undefined;
  /** `shown` was built from terrain since changed; it stays up until its replacement is built. */
  stale: boolean;
};

export function createTerrainMesh(cfg: SlopeConfig, initial: Terrain, material: THREE.Material): TerrainMesh {
  let terrain = initial;
  const group = new THREE.Group();
  const contact = createContact();
  const chunks: Chunk[] = [];
  // The park, or the whole mountain round it when the ground goes on past it (FieldConfig.around).
  const around = cfg.field?.around ? demField(cfg.field.around) : undefined;
  const half = cfg.width / 2;
  const zTop = around ? around.z0 - around.cell : RUN_OUT;
  const zBottom = around ? around.z0 - (around.rows - 2) * around.cell : -cfg.length - RUN_OUT;
  const xStart = around ? around.x0 + around.cell : -half;
  const xEnd = around ? around.x0 + (around.cols - 2) * around.cell : half;
  const last = CELLS.length - 1;

  // What the snow is like, per vertex (the `ground` attribute: rock, groomed), from the real
  // ground under the features — a kicker's face is snow however steep. Generated ground is all
  // groomed piste; on real ground, the park's own ground file is groomed and the mountain round
  // it untracked (a backcountry zone: all of it), and its steep faces show rock.
  const dem = cfg.field?.dem ? demField(cfg.field.dem) : undefined;
  const untracked = cfg.field?.untracked === true;
  const ds: FieldSample = { h: 0, dx: 0, dz: 0 };
  const outside = (f: Field, x: number, z: number): number => {
    const dx = Math.max(f.x0 + f.cell - x, x - (f.x0 + (f.cols - 2) * f.cell), 0);
    const dz = Math.max(z - (f.z0 - f.cell), f.z0 - (f.rows - 2) * f.cell - z, 0);
    return Math.hypot(dx, dz);
  };
  const groundAt = (x: number, z: number, out: Float32Array, k: number): void => {
    if (!dem) {
      out[k * 2] = 0;
      out[k * 2 + 1] = 1;
      return;
    }
    const off = outside(dem, x, z);
    const f = off > 0 && around ? around : dem;
    const s = sampleField(f, x, z, ds);
    const h = s.h;
    let slope = (Math.atan(Math.hypot(s.dx, s.dz)) * 180) / Math.PI + noise(x, z) * ROCK_NOISE;
    // Hollowness: how far the ground HOLLOW_R round stands above this point, over HOLLOW_R.
    const ring =
      sampleField(f, x + HOLLOW_R, z, ds).h + sampleField(f, x - HOLLOW_R, z, ds).h + sampleField(f, x, z + HOLLOW_R, ds).h + sampleField(f, x, z - HOLLOW_R, ds).h;
    slope -= THREE.MathUtils.clamp(((ring / 4 - h) / HOLLOW_R) * HOLLOW, -HOLLOW_MAX, HOLLOW_MAX);
    out[k * 2] = THREE.MathUtils.smoothstep(slope, ROCK_FROM, ROCK_TO);
    out[k * 2 + 1] = untracked ? 0 : around ? groomedAt(dem, x, z) : 1; // as the sim rides it
  };
  for (let z0 = zTop; z0 > zBottom; z0 -= CHUNK) {
    for (let x0 = xStart; x0 < xEnd; x0 += CHUNK) {
      const off = x0 + CHUNK <= -half || x0 >= half || z0 - CHUNK >= RUN_OUT || z0 <= -cfg.length - RUN_OUT;
      chunks.push({ x0, z0, cx: x0 + CHUNK / 2, cz: z0 - CHUNK / 2, coarse: off ? last : last - 1, levels: [], shown: undefined, building: undefined, stale: false });
    }
  }

  /** One chunk at one level, yielding after each row so the caller can stop on its budget. */
  function* build(c: Chunk, level: number): Generator<void, THREE.Mesh, void> {
    const cell = CELLS[level] ?? 3;
    const w = Math.min(CHUNK, xEnd - c.x0);
    const d = Math.min(CHUNK, c.z0 - zBottom);
    const nx = Math.max(1, Math.round(w / cell));
    const nz = Math.max(1, Math.round(d / cell));
    const cols = nx + 1;
    const rows = nz + 1;
    const ring = 2 * (nx + nz); // border vertices, once each, for the skirt
    const count = cols * rows + ring;
    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const ground = new Float32Array(count * 2);
    for (let j = 0; j < rows; j++) {
      const z = c.z0 - (d * j) / nz;
      for (let i = 0; i < cols; i++) {
        const x = c.x0 + (w * i) / nx;
        const k = j * cols + i;
        // The snow alone: a block's roof is drawn with the block, not smeared into the mesh.
        if (terrain.snow) terrain.snow(x, z, contact);
        else terrain.sample(x, z, contact);
        pos[k * 3] = x;
        pos[k * 3 + 1] = contact.height;
        pos[k * 3 + 2] = z;
        nor[k * 3] = contact.normal.x;
        nor[k * 3 + 1] = contact.normal.y;
        nor[k * 3 + 2] = contact.normal.z;
        uv[k * 2] = x / 4; // one texture tile per 4 m, whatever the detail
        uv[k * 2 + 1] = z / 4;
        groundAt(x, z, ground, k);
      }
      yield;
    }
    const index: number[] = [];
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * cols + i;
        const b = a + cols;
        index.push(a, a + 1, b, a + 1, b + 1, b); // counter-clockwise seen from above
      }
    }
    // Skirt: the border walked round once, each vertex copied SKIRT lower, quads between.
    const border: number[] = [];
    for (let i = 0; i < nx; i++) border.push(i);
    for (let j = 0; j < nz; j++) border.push(j * cols + nx);
    for (let i = nx; i > 0; i--) border.push(nz * cols + i);
    for (let j = nz; j > 0; j--) border.push(j * cols);
    const base = cols * rows;
    border.forEach((v, n) => {
      const k = base + n;
      pos[k * 3] = pos[v * 3] ?? 0;
      pos[k * 3 + 1] = (pos[v * 3 + 1] ?? 0) - SKIRT;
      pos[k * 3 + 2] = pos[v * 3 + 2] ?? 0;
      nor[k * 3] = nor[v * 3] ?? 0;
      nor[k * 3 + 1] = nor[v * 3 + 1] ?? 1;
      nor[k * 3 + 2] = nor[v * 3 + 2] ?? 0;
      uv[k * 2] = uv[v * 2] ?? 0;
      uv[k * 2 + 1] = uv[v * 2 + 1] ?? 0;
      ground[k * 2] = ground[v * 2] ?? 0;
      ground[k * 2 + 1] = ground[v * 2 + 1] ?? 1;
    });
    for (let n = 0; n < border.length; n++) {
      const a = border[n] ?? 0;
      const b = border[(n + 1) % border.length] ?? 0;
      const a2 = base + n;
      const b2 = base + ((n + 1) % border.length);
      index.push(a, a2, b, b, a2, b2, a, b, a2, b, b2, a2); // both windings: seen from either side
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('ground', new THREE.BufferAttribute(ground, 2));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = true; // lips, rolls and ridges shade the snow below them
    return mesh;
  }

  const finish = (c: Chunk, level: number, rows: Generator<void, THREE.Mesh, void>): void => {
    for (;;) {
      const r = rows.next();
      if (r.done) {
        c.levels[level] = r.value;
        return;
      }
    }
  };
  // The coarsest level everywhere, now: nothing is ever missing.
  for (const c of chunks) finish(c, c.coarse, build(c, c.coarse));

  const show = (c: Chunk, mesh: THREE.Mesh | undefined): void => {
    if (c.shown === mesh) return;
    if (c.shown) group.remove(c.shown);
    if (mesh) group.add(mesh);
    c.shown = mesh;
  };
  const want = (c: Chunk, camera: THREE.Vector3): number => {
    const d = Math.hypot(c.cx - camera.x, c.cz - camera.z);
    const l = d < (NEAR[0] ?? 90) ? 0 : d < (NEAR[1] ?? 220) ? 1 : d < (NEAR[2] ?? 500) ? 2 : last;
    return Math.min(l, c.coarse);
  };

  return {
    group,
    update(camera, budget) {
      const until = performance.now() + budget;
      // Nearest first, so what's under the rider sharpens before the distance does.
      const order = chunks.slice().sort((a, b) => Math.hypot(a.cx - camera.x, a.cz - camera.z) - Math.hypot(b.cx - camera.x, b.cz - camera.z));
      for (const c of order) {
        const level = want(c, camera);
        // Build what's wanted, in slices, within the budget.
        if (!c.levels[level] && performance.now() < until) {
          if (!c.building || c.building.level !== level) c.building = { level, rows: build(c, level) };
          for (;;) {
            const r = c.building.rows.next();
            if (r.done) {
              c.levels[level] = r.value;
              c.building = undefined;
              break;
            }
            if (performance.now() >= until) break;
          }
        }
        // Show the finest built at or coarser than what's wanted.
        let shown: THREE.Mesh | undefined;
        for (let l = level; l <= c.coarse && !shown; l++) shown = c.levels[l];
        if (c.stale) {
          if (!c.levels[level]) continue; // the old mesh until the wanted detail is rebuilt
          c.shown?.geometry.dispose();
          c.stale = false;
        }
        show(c, shown);
        // Free fine detail left far behind.
        const fine = c.levels[0];
        if (fine && fine !== c.shown && Math.hypot(c.cx - camera.x, c.cz - camera.z) > DROP) {
          fine.geometry.dispose();
          c.levels[0] = undefined;
        }
      }
    },
    invalidate(next, rects) {
      terrain = next;
      for (const c of chunks) {
        if (rects && !rects.some((r) => r.x0 <= c.x0 + CHUNK && r.x1 >= c.x0 && r.z0 <= c.z0 && r.z1 >= c.z0 - CHUNK)) continue;
        for (const m of c.levels) if (m && m !== c.shown) m.geometry.dispose();
        c.levels = [];
        c.building = undefined;
        if (c.shown) c.stale = true;
        finish(c, c.coarse, build(c, c.coarse));
      }
    },
    dispose() {
      for (const c of chunks) {
        for (const m of c.levels) if (m && m !== c.shown) m.geometry.dispose();
        c.shown?.geometry.dispose();
        c.levels = [];
        c.shown = undefined;
      }
      group.clear();
    },
    triangles() {
      let n = 0;
      for (const c of chunks) n += (c.shown?.geometry.getIndex()?.count ?? 0) / 3;
      return n;
    },
  };
}
