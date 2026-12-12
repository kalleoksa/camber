import * as THREE from 'three';

/**
 * Rider and board materials (docs/rider-look.md): soft, matte, lit like everything else in
 * the scene. Cloth gets a sheen — the soft pale edge real fabric shows toward grazing light,
 * which is what lets a near-black jacket keep its form — and a generated fold texture in its
 * normals. A flutter chunk moves the shells with speed (9c). Render only.
 */

/**
 * Cloth flutter, shared by every fluttering material: a normal offset from sim time and
 * speed only — no accumulated state — so a replay flutters exactly as the take did.
 * `scene.ts` writes these each frame from the interpolated sim state.
 */
export const flutter = {
  uTime: { value: 0 }, // s of sim time, (tick + alpha) · dt
  uAmp: { value: 0 }, // m of normal offset at the current speed
};

function addFlutter(shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }): void {
  shader.uniforms.uTime = flutter.uTime;
  shader.uniforms.uAmp = flutter.uAmp;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uAmp;')
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float flutterPhase = position.y * 23.0 + position.x * 17.0 + position.z * 13.0;
      float flutterWave = sin(flutterPhase + uTime * 31.0) * 0.6 + sin(flutterPhase * 1.7 - uTime * 47.0) * 0.4;
      transformed += normal * flutterWave * uAmp;`,
    );
}

const SHEEN = 0x8d9bb3; // sky-tinted: the edge light comes from the sky and the snow

export type Finish = {
  map?: THREE.Texture;
  flutter?: boolean;
  twoSided?: boolean;
  roughness?: number; // default 0.9: cloth
  metalness?: number;
  /** 0..1 fabric sheen; cloth only. */
  sheen?: number;
  /** Fold and weave texture in the normals, m: UV v runs in metres up a piece. */
  folds?: boolean;
  /** A normal map of the piece's own, instead of the generic folds. */
  normalMap?: THREE.Texture;
};

/** A matte material for the rider's kit, the board and the bindings. */
export function fabric(color: number, f: Finish = {}): THREE.MeshStandardMaterial {
  const params = {
    color,
    roughness: f.roughness ?? 0.9,
    metalness: f.metalness ?? 0,
    side: f.twoSided ? THREE.DoubleSide : THREE.FrontSide,
  };
  const m = f.sheen ? new THREE.MeshPhysicalMaterial({ ...params, sheen: f.sheen, sheenRoughness: 0.6, sheenColor: SHEEN }) : new THREE.MeshStandardMaterial(params);
  if (f.map) m.map = f.map;
  if (f.normalMap) m.normalMap = f.normalMap;
  else if (f.folds) {
    m.normalMap = folds();
    m.normalScale.set(FOLD_DEPTH, FOLD_DEPTH);
  }
  if (f.flutter) {
    m.onBeforeCompile = addFlutter;
    m.customProgramCacheKey = () => 'flutter';
  }
  return m;
}

const FOLD_DEPTH = 0.5; // normal-map strength of the folds

/**
 * Tileable fold texture, as normals: long soft drape lines down the cloth, shorter
 * compression wrinkles across it, a fine weave. Built once from a seeded hash so it is the
 * same every load. Tiles 1.2 times per metre (`repeat`), with UV v in metres up a piece.
 */
const folds = (() => {
  let made: THREE.DataTexture | null = null;
  return (): THREE.DataTexture => {
    if (made) return made;
    const N = 256;
    const rnd = lcg(11);
    // Value noise on a wrapping lattice, `cu` cells across and `cv` along: tiles over the texture.
    const lattice = (cu: number, cv: number): Float32Array => Float32Array.from({ length: cu * cv }, () => rnd());
    const noise = (grid: Float32Array, cu: number, cv: number, u: number, v: number): number => {
      const x = u * cu;
      const y = v * cv;
      const i = Math.floor(x);
      const j = Math.floor(y);
      const sx = (x - i) * (x - i) * (3 - 2 * (x - i));
      const sy = (y - j) * (y - j) * (3 - 2 * (y - j));
      const at = (a: number, b: number): number => grid[(b % cv) * cu + (a % cu)] ?? 0;
      const top = at(i, j) + (at(i + 1, j) - at(i, j)) * sx;
      const bottom = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * sx;
      return top + (bottom - top) * sy;
    };
    const drape = lattice(10, 2); // fine across, long along: lines that run down the cloth
    const wrinkle = lattice(5, 14); // short across the drape: compression where it bunches
    const h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const u = x / N;
        const v = y / N;
        const weave = 0.01 * Math.sin(u * Math.PI * 2 * 96) * Math.sin(v * Math.PI * 2 * 96);
        h[y * N + x] = noise(drape, 10, 2, u, v) + 0.4 * noise(wrinkle, 5, 14, u, v) + weave;
      }
    }
    const data = new Uint8Array(N * N * 4);
    const slope = 6; // height units to normal tilt
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const hx = (h[y * N + ((x + 1) % N)] ?? 0) - (h[y * N + ((x + N - 1) % N)] ?? 0);
        const hy = (h[((y + 1) % N) * N + x] ?? 0) - (h[((y + N - 1) % N) * N + x] ?? 0);
        const nx = -hx * slope;
        const ny = -hy * slope;
        const len = Math.sqrt(nx * nx + ny * ny + 1);
        const k = (y * N + x) * 4;
        data[k] = Math.round((nx / len) * 127.5 + 127.5);
        data[k + 1] = Math.round((ny / len) * 127.5 + 127.5);
        data[k + 2] = Math.round((1 / len) * 127.5 + 127.5);
        data[k + 3] = 255;
      }
    }
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1.2, 1.2);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    made = t;
    return t;
  };
})();

/** Seeded LCG so generated textures come out the same every load. Render-only. */
export function lcg(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

/**
 * Tileable camo after your pants reference: olive ground with khaki, light-green and dark
 * blobs. Each blob is drawn at every wrapped offset so the texture tiles seamlessly.
 */
export function camo(colors: { ground: number; blobs: number[] }, seed = 3): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  const hex = (v: number): string => `#${v.toString(16).padStart(6, '0')}`;
  g.fillStyle = hex(colors.ground);
  g.fillRect(0, 0, size, size);
  const rnd = lcg(seed);
  for (let layer = 0; layer < colors.blobs.length; layer++) {
    g.fillStyle = hex(colors.blobs[layer] ?? colors.ground);
    for (let i = 0; i < 9; i++) {
      // A blob is a few overlapping ellipses, which reads as an organic camo patch.
      const cx = rnd() * size;
      const cy = rnd() * size;
      const parts = 3 + Math.floor(rnd() * 3);
      for (let k = 0; k < parts; k++) {
        const ex = cx + (rnd() - 0.5) * 40;
        const ey = cy + (rnd() - 0.5) * 40;
        const rx = 10 + rnd() * 22;
        const ry = 8 + rnd() * 16;
        const rot = rnd() * Math.PI;
        for (const ox of [-size, 0, size]) {
          for (const oy of [-size, 0, size]) {
            g.beginPath();
            g.ellipse(ex + ox, ey + oy, rx, ry, rot, 0, Math.PI * 2);
            g.fill();
          }
        }
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
