import * as THREE from 'three';
import { camo, toon } from './toon.ts';

/**
 * The dressed rider, step 9a (docs/rider-look.md): a park silhouette from your references —
 * an olive ribbed slouchy beanie, goggles on and a black neck gaiter up to them, a boxy black raglan
 * shell ending just below the hips, wide straight-leg olive pants breaking softly over the
 * boot, oversized mitts.
 *
 * The cloth is skinned so it folds instead of opening seams: the jacket, one shell hem to
 * collar (`jacket`); each sleeve, one tube from the shoulder to the cuff (`sleeve`); each pant
 * leg, hip to boot (`pantLeg`). Their bones follow the rig's segments. Head, mitts, seat,
 * hood and pant cuffs are rigid meshes parented to their segment. Render only — nothing here
 * reaches the sim.
 *
 * Fit numbers are here rather than in params because they don't change feel and aren't
 * part of a take. Edit and let Vite reload.
 */
export const OUTFIT = {
  jacket: 0x30333a, // black body — a charcoal black, so the toon bands and the rim still read against the outline
  yoke: 0x30333a, // sleeves and hood: the same black
  pants: 0x5a6236, // olive drab ground of the camo — ref: wide straight-leg shell pant
  camo: [0x9a8a62, 0x6e8a3a, 0x434a2a], // khaki, light green, dark: the patches over it
  camoRepeat: [1.5, 2.4], // tiles round a leg, and per metre along it: patches about hand-sized
  beanie: 0x5f7431, // olive, ribbed — slouchy, no cuff, pulled down over the ears
  beanieRibs: 56, // ribs round the head
  // Mitts, from your reference: rust shell, black leather palm, long gauntlet over the sleeve.
  mitt: 0xb95b24,
  palm: 0x17181b,
  // Goggles, from your reference: white frame and strap with black edges, dark lens.
  goggleFrame: 0xf2f2f2,
  lens: 0x3b3d44,
  strap: 0xf0f0f0,
  strapEdge: 0x16171a,
  goggleWidth: 0.22, // m across the lens, round the head — wide, past the cheekbones
  goggleHeight: 0.08, // m, a big cylindrical lens
  goggleY: 0.022, // m above the head's centre: over the eyes, worn
  // Face covered, from your reference: goggles down, a black neck gaiter pulled up from the
  // collar to the goggles, a slouchy beanie over the ears. No skin shows.
  face: 0x1d1e21, // under everything: the gaiter's black, so a gap reads as more gaiter
  gaiter: 0x1d1e21,

  // Pants: baggy, but tucked in at the hip so the thigh tops stay under the jacket.
  thighTop: 0.085, // m radius at the hip joint — tucked, under the skirt and the seat
  thighFull: 0.115, // m radius the thigh opens out to a third of the way down
  knee: 0.124, // m radius through the knee — the thigh's and shin's domes meet here
  stackBase: 0.122, // m radius of the leg above the boot — straight, no taper
  stackAmp: 0.016, // m the bunches stand out — a clear break over the boot
  stacks: 3, // bunches between stackFrom and the hem
  stackFrom: 0.7, // fraction down the shin where the stack starts
  hem: 0.132, // m radius of the hem over the boot
  hemEnd: 0.03, // m above the ankle point the hem ends — at the boot, clear of the deck
  cuffTop: 0.22, // m up the boot shaft the pant cuff reaches, overlapping the shin tube
  shinEnd: 0.16, // m above the ankle the shin tube stops and domes into the cuff
  seat: [0.17, 0.15, 0.19], // m half-extents of the seat and crotch piece, over both hip joints

  // Jacket, one skinned shell hem to collar (`jacket`). Cross-sections up the body in the hips-up
  // frame, drawn for a 0.52 m spine and scaled to the rig's: [m up, m half-width across the
  // shoulders (Z), m half-depth front to back (X)]. Boxy and straight, a little flare at the hem
  // to clear the thighs, a shoulder line sloping into a stand-up collar outside the gaiter.
  jacketRings: [
    [-0.056, 0.282, 0.198], // hem, turned in a little: the bottom edge reads as cloth, not a cut
    [-0.06, 0.292, 0.206],
    [-0.03, 0.283, 0.2],
    [0.02, 0.265, 0.19],
    [0.09, 0.246, 0.179],
    [0.18, 0.237, 0.176],
    [0.26, 0.24, 0.179],
    [0.34, 0.246, 0.181],
    [0.42, 0.251, 0.178],
    [0.475, 0.246, 0.168],
    [0.51, 0.226, 0.152],
    [0.54, 0.185, 0.132],
    [0.565, 0.14, 0.114],
    [0.585, 0.112, 0.104],
    [0.6, 0.104, 0.1],
    [0.632, 0.102, 0.097], // collar top
    [0.626, 0.088, 0.084], // and its inside edge
  ] as [number, number, number][],
  jacketSquare: 2.6, // cross-section superellipse: 2 is an ellipse, higher is boxier
  jacketHem: 0.06, // m below the hips the hem hangs — the first rings above, kept in step
  sleeveTop: 0.078, // m radius at the shoulder
  sleeveOut: 0.15, // the hanging sleeve's lean out from the body, rise per drop
  elbow: 0.068, // m radius
  cuff: 0.08, // m radius, stacked at the mitt
};

/** The spine `OUTFIT.jacketRings` was drawn for; heights scale with the rig's. */
const REST_SPINE = 0.52;

type Profile = [number, number][]; // [radius, y] in metres along the segment

/** A dome of radius `r` centred at height `y`, facing up (+1) or down (−1). */
function dome(out: Profile, r: number, y: number, facing: 1 | -1): void {
  const steps = 5;
  for (let i = 0; i <= steps; i++) {
    const a = ((facing === -1 ? steps - i : i) / steps) * (Math.PI / 2); // pole-to-equator below, equator-to-pole above
    out.push([r * Math.cos(a), y + facing * r * Math.sin(a)]);
  }
}

/**
 * A segment's tube, built in metres for rest length `len` and then squashed to unit height,
 * because the rig draws a segment as a unit-tall mesh scaled by its length (rig.ts
 * placeBone). The domes come out round at that length; limb lengths only change when the
 * rig params are tuned.
 */
function tube(profile: Profile, len: number, material: THREE.Material): THREE.Mesh {
  const points = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0), y));
  const geometry = new THREE.LatheGeometry(points, 16);
  // Lathe UVs run by point count, so a stretch with few points smears a pattern along it.
  // V in metres up the segment instead: camo patches keep their size everywhere.
  const pos = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setY(i, pos.getY(i));
  uv.needsUpdate = true;
  geometry.scale(1, 1 / len, 1);
  return new THREE.Mesh(geometry, material);
}

/** Shared cloth materials: shells flutter (9c), the rest don't. Built once, on first dress. */
const cloth = (() => {
  let made: Record<'pants' | 'jacket' | 'yoke' | 'beanie' | 'gaiter' | 'mitt' | 'palm' | 'strap' | 'strapEdge' | 'frame' | 'lens' | 'face', THREE.Material> | null = null;
  return () => {
    if (made) return made;
    const o = OUTFIT;
    const pattern = camo({ ground: o.pants, blobs: o.camo });
    pattern.repeat.set(o.camoRepeat[0] ?? 1, o.camoRepeat[1] ?? 1);
    made = {
      pants: toon(0xffffff, { map: pattern, flutter: true }),
      jacket: toon(o.jacket, { flutter: true, rim: true }),
      yoke: toon(o.yoke, { flutter: true, rim: true }),
      beanie: toon(0xffffff, { map: ribs(o.beanie, o.beanieRibs) }),
      gaiter: toon(o.gaiter, { rim: true }),
      mitt: toon(o.mitt),
      palm: toon(o.palm),
      strap: toon(o.strap, { twoSided: true }),
      strapEdge: toon(o.strapEdge, { twoSided: true }),
      frame: toon(o.goggleFrame, { twoSided: true }),
      lens: toon(o.lens, { twoSided: true }),
      face: toon(o.face),
    };
    return made;
  };
})();

function blob(material: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}

/**
 * A pant leg from the hip to just above the boot, one tube skinned to two bones so it bends
 * at the knee like cloth instead of two tubes meeting in a ball. Built along +Y in metres:
 * hip at 0, knee at `thighLen`. The bones are posed from the rig's thigh and shin segments
 * each frame (`Outfit.poseLegs`); the band either side of the knee blends between them.
 */
function pantLeg(thighLen: number, shinLen: number): { mesh: THREE.SkinnedMesh; thigh: THREE.Bone; shin: THREE.Bone } {
  const o = OUTFIT;
  const k = thighLen;
  const p: Profile = [];
  dome(p, o.thighTop, 0, -1);
  p.push([o.thighTop * 1.1, k * 0.12], [o.thighFull, k * 0.35], [o.knee * 1.02, k * 0.75]);
  // Close rings through the knee so the bend has vertices to fold on; a little fuller there,
  // because a blended joint loses volume on the outside of the bend.
  for (const [dy, f] of [[-0.09, 1.02], [-0.06, 1.03], [-0.03, 1.05], [0, 1.06], [0.03, 1.05], [0.06, 1.02], [0.09, 1]] as const) {
    p.push([o.knee * f, k + dy]);
  }
  p.push([o.knee * 0.97, k + shinLen * 0.35]);
  dome(p, o.stackBase, k + shinLen - o.shinEnd, 1);

  const points = p.map(([r, y]) => new THREE.Vector2(Math.max(r, 0), y));
  const geometry = new THREE.LatheGeometry(points, 16);
  const pos = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const index = new Uint16Array(pos.count * 4);
  const weight = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    uv.setY(i, y); // metres, as `tube` does, so the camo keeps its size
    const t = Math.min(1, Math.max(0, (y - (k - KNEE_BLEND)) / (2 * KNEE_BLEND)));
    const w = t * t * (3 - 2 * t);
    index[i * 4 + 1] = 1;
    weight[i * 4] = 1 - w;
    weight[i * 4 + 1] = w;
  }
  uv.needsUpdate = true;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));

  // Bound at rest — straight leg, both bones unrotated — in a frame of their own. They are
  // posed in the rig root's space later, and the mesh's own transform cancels out (attached
  // bind mode), so where this frame sits doesn't matter.
  const thigh = new THREE.Bone();
  const shin = new THREE.Bone();
  shin.position.set(0, k, 0);
  const mesh = new THREE.SkinnedMesh(geometry, cloth().pants);
  const rest = new THREE.Group();
  rest.add(thigh, shin, mesh);
  rest.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([thigh, shin]));
  mesh.frustumCulled = false; // its bounds are the rest pose's, not where the leg is
  return { mesh, thigh, shin };
}

const legUp = new THREE.Vector3();
const legDown = new THREE.Vector3();
const legBend = new THREE.Quaternion();

/** m either side of the knee the leg blends from the thigh's bone to the shin's. */
const KNEE_BLEND = 0.07;

/**
 * The bottom of the leg: the stack and the hem, hung on the boot shaft rather than the
 * shin. Baggy pants bunch on the boot; they don't follow a steeply bent shin down through
 * the deck, and the boot's lean is capped (board.ts maxFlex), so neither does this. Built
 * in the shaft's frame: origin at the ankle, up the shin.
 */
function pantCuff(): THREE.Mesh {
  const o = OUTFIT;
  const p: Profile = [[0, o.hemEnd + 0.012], [o.hem * 0.85, o.hemEnd + 0.012], [o.hem, o.hemEnd]];
  const from = o.hemEnd + 0.03;
  const to = o.cuffTop - 0.02;
  const rings = o.stacks * 4;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const bunch = 0.5 - 0.5 * Math.cos(t * o.stacks * Math.PI * 2);
    p.push([o.stackBase + o.stackAmp * bunch * (1 - 0.4 * t), from + (to - from) * t]);
  }
  p.push([o.stackBase * 0.96, o.cuffTop], [0, o.cuffTop]);
  return tube(p, 1, cloth().pants);
}

/**
 * Mitt in the hand frame rig.ts sets: +y along the forearm to the fingertips, palm toward −z,
 * origin at the hand point. `thumb` is the side the thumb sits on: +x left hand, −x right.
 */
function mitten(thumb: 1 | -1): THREE.Group {
  const c = cloth();
  const g = new THREE.Group();
  // Chunky shell, and the leather palm proud of it on the palm side.
  g.add(blob(c.mitt, 0, 0.032, 0.004, 0.056, 0.076, 0.04));
  g.add(blob(c.palm, 0, 0.028, -0.012, 0.052, 0.07, 0.033));
  const t = blob(c.mitt, thumb * 0.05, 0.006, -0.016, 0.021, 0.04, 0.021);
  t.rotation.z = -thumb * 0.45;
  g.add(t);
  // Gauntlet, flaring back over the sleeve end: wider than the bunched sleeve cuff (OUTFIT.cuff).
  const p: Profile = [[0.088, -0.145], [0.095, -0.14], [0.093, -0.1], [0.089, -0.06], [0.076, -0.03], [0.06, -0.008], [0, -0.008]];
  g.add(tube(p, 1, c.mitt));
  // Wrist strap cinching the gauntlet.
  const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.093, 0.096, 0.02, 20, 1, true), c.palm);
  strap.position.y = -0.055;
  g.add(strap);
  return g;
}

/** Fraction up the spine of the mid-back joint the upper back curls on (rig.ts `spineCurl`). */
export const SPINE_CURL_AT = 0.45;

type Ring = [number, number, number]; // [m along the axis, m half-width (Z), m half-depth (X)]

/**
 * A closed tube of superellipse rings up +Y, open at both ends, with no seam: shared
 * vertices all the way round so the toon bands run smooth. `bones` gives each ring height
 * its two bone indices and the second's weight.
 */
function ringTube(rings: readonly Ring[], square: number, bones: (y: number) => [number, number, number]): THREE.BufferGeometry {
  const around = 40;
  const e = 2 / square;
  const pos: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  for (const [y, w, d] of rings) {
    const [i0, i1, t] = bones(y);
    for (let j = 0; j < around; j++) {
      const a = (j / around) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos.push(d * Math.sign(c) * Math.abs(c) ** e, y, w * Math.sign(s) * Math.abs(s) ** e);
      skinIndex.push(i0, i1, 0, 0);
      skinWeight.push(1 - t, t, 0, 0);
    }
  }
  const index: number[] = [];
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * around + j;
      const b = i * around + ((j + 1) % around);
      index.push(a, a + around, b, b, a + around, b + around); // wound to face out
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * More rings between the drawn ones, on a Catmull-Rom curve through them, no further apart
 * than `step` m: the toon ramp turns a coarse shell's facets into hard-edged patches.
 */
function smoothRings(rings: readonly Ring[], step: number): Ring[] {
  const out: Ring[] = [];
  const at = (i: number): Ring => rings[Math.min(rings.length - 1, Math.max(0, i))] ?? [0, 0, 0];
  for (let i = 0; i + 1 < rings.length; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const n = Math.max(1, Math.ceil(Math.abs(p2[0] - p1[0]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const c = (a: number, b: number, c2: number, d: number): number =>
        0.5 * (2 * b + (c2 - a) * t + (2 * a - 5 * b + 4 * c2 - d) * t * t + (3 * b - a - 3 * c2 + d) * t * t * t);
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1]), c(p0[2], p1[2], p2[2], p3[2])]);
    }
  }
  out.push(at(rings.length - 1));
  return out;
}

const smooth = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * A skinned mesh whose bones all rest at identity in one shared frame — the hips-up frame
 * the rings are drawn in — except where `inverses` say otherwise. Bound in attached mode with
 * an identity bind matrix, so a vertex lands at bone · inverse · rest, wherever the mesh
 * itself hangs.
 */
function skinned(geometry: THREE.BufferGeometry, material: THREE.Material, bones: THREE.Bone[], inverses: THREE.Matrix4[]): THREE.SkinnedMesh {
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
  mesh.frustumCulled = false; // its bounds are the rest pose's, not where the body is
  return mesh;
}

/**
 * The jacket, hem to collar, one skinned shell on three bones: the skirt pivot (so the cloth
 * spring still swings the hem), the lower spine, the upper back. Weights blend skirt → lower
 * spine just above the hips and lower → upper either side of the mid-back joint, so a bend
 * or a curl folds the shell instead of opening a seam between drums.
 */
function jacket(spine: number, skirtBone: THREE.Bone, torsoBone: THREE.Bone, chestBone: THREE.Bone): THREE.SkinnedMesh {
  const o = OUTFIT;
  const k = spine / REST_SPINE;
  const mid = spine * SPINE_CURL_AT;
  const rings = smoothRings(o.jacketRings.map(([y, w, d]): Ring => [y > 0 ? y * k : y, w, d]), 0.03);
  const geometry = ringTube(rings, o.jacketSquare, (y) => {
    if (y < 0.15) return [0, 1, smooth(0.02, 0.12, y)];
    return [1, 2, smooth(mid - 0.06, mid + 0.06, y)];
  });
  const id = (): THREE.Matrix4 => new THREE.Matrix4();
  return skinned(geometry, cloth().jacket, [skirtBone, torsoBone, chestBone], [id(), id(), id()]);
}

/** Jacket cross-section at a height, for the clip check: [half-width, half-depth]. */
function jacketAt(y: number, spine: number): [number, number] {
  const k = spine / REST_SPINE;
  const rings = OUTFIT.jacketRings.slice(1); // past the turned-in hem
  for (let i = 0; i + 1 < rings.length; i++) {
    const [y0, w0, d0] = rings[i] ?? [0, 0, 0];
    const [y1, w1, d1] = rings[i + 1] ?? [0, 0, 0];
    const a = y0 > 0 ? y0 * k : y0;
    const b = y1 > 0 ? y1 * k : y1;
    if (y >= a && y <= b) {
      const t = (y - a) / Math.max(b - a, 1e-6);
      return [w0 + (w1 - w0) * t, d0 + (d1 - d0) * t];
    }
  }
  return [0, 0];
}

/**
 * How far a point in the skirt bone's frame (hips-up, metres) stands outside the jacket's
 * cross-section at its height — negative inside. Approximate: the superellipse scaled to pass
 * through the point, measured along the ray from the axis.
 */
export function jacketOutside(x: number, y: number, z: number, spine: number): number {
  const [w, d] = jacketAt(y, spine);
  if (w <= 0) return -1;
  const n = OUTFIT.jacketSquare;
  const r = Math.sqrt(x * x + z * z);
  const f = (Math.abs(x) / d) ** n + (Math.abs(z) / w) ** n;
  const scale = f ** (1 / n); // 1 on the surface
  return scale > 1e-9 ? r - r / scale : -1;
}

/**
 * A sleeve, shoulder to cuff, one skinned tube on three bones: the upper back at the shoulder
 * (so the top of the sleeve stays part of the jacket as the arm lifts), the upper arm, the
 * forearm, blended either side of the elbow. Built hanging from shoulder `s` along `dir`; the
 * bones are posed each frame from the arm segments (`Outfit.pose`).
 */
function sleeve(s: THREE.Vector3, dir: THREE.Vector3, upper: number, fore: number, chestBone: THREE.Bone): { mesh: THREE.SkinnedMesh; upper: THREE.Bone; fore: THREE.Bone } {
  const o = OUTFIT;
  const rings: Ring[] = [];
  const ring = (at: number, r: number): void => {
    rings.push([at, r, r]);
  };
  // Shoulder cap, flattened so it blends into the shoulder line rather than standing on it.
  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * (Math.PI / 2);
    ring(-0.05 * Math.cos(a), o.sleeveTop * Math.sin(a) + 0.004);
  }
  ring(0.05, o.sleeveTop * 1.02);
  ring(upper * 0.5, o.sleeveTop * 0.96);
  for (let i = -3; i <= 3; i++) ring(upper + i * 0.03, o.elbow * (1.04 - 0.012 * Math.abs(i)));
  ring(upper + fore * 0.45, o.elbow * 0.97);
  // Sleeve bunched at the wrist, ending under the mitt's gauntlet.
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    ring(upper + fore * (0.55 + 0.27 * t), o.elbow + (o.cuff - o.elbow) * t + 0.006 * Math.sin(t * Math.PI * 4));
  }
  ring(upper + fore * 0.84, o.cuff * 0.6);
  ring(upper + fore * 0.841, 0.002);
  const geometry = ringTube(rings, 2, (y) => (y < upper - 0.1 ? [0, 1, smooth(-0.04, 0.06, y)] : [1, 2, smooth(upper - 0.07, upper + 0.07, y)]));
  // Down the sleeve's own +Y onto `dir`, from the shoulder.
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  geometry.applyMatrix4(new THREE.Matrix4().compose(s, turn, new THREE.Vector3(1, 1, 1)));
  geometry.computeVertexNormals();
  const upperBone = new THREE.Bone();
  const foreBone = new THREE.Bone();
  const elbowAt = s.clone().addScaledVector(dir, upper);
  const mesh = skinned(geometry, cloth().yoke, [chestBone, upperBone, foreBone], [
    new THREE.Matrix4(),
    new THREE.Matrix4().makeTranslation(-s.x, -s.y, -s.z),
    new THREE.Matrix4().makeTranslation(-elbowAt.x, -elbowAt.y, -elbowAt.z),
  ]);
  return { mesh, upper: upperBone, fore: foreBone };
}

const SKIRT_PIVOT = 0.02; // m up the spine from the hips: the waist the skirt hangs from

/**
 * Goggles pushed up on the beanie: a wide strap with dark edges right round the head, and a
 * cylindrical lens in a white frame wrapped round the front (−X). Built round the head's
 * axis, then tipped back as one piece.
 */
/** Rib knit: soft light-dark bands, one per rib, tiled round a beanie. */
function ribs(color: number, count: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 4;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  const base = new THREE.Color(color);
  for (let x = 0; x < 16; x++) {
    const k = 0.78 + 0.22 * Math.sin((x / 16) * Math.PI); // raised in the middle of each rib
    g.fillStyle = `#${base.clone().multiplyScalar(k).getHexString()}`;
    g.fillRect(x, 0, 1, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(count, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Goggles worn, from your reference: a wide cylindrical lens in a frame that stands off the
 * face, the strap round the beanie. The frame is a closed sector of a cylinder — its caps
 * are the goggle's top and bottom, filling the space back to the face, so from the side it
 * reads as a solid goggle rather than a curved sheet.
 */
function goggles(): THREE.Group {
  const o = OUTFIT;
  const c = cloth();
  const g = new THREE.Group();
  const R = 0.116; // m, strap radius round the beanie at eye height
  const ring = (r: number, h: number, y: number, m: THREE.Material): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24, 1, true), m);
    mesh.position.y = y;
    return mesh;
  };
  g.add(ring(R, 0.04, 0, c.strap), ring(R + 0.001, 0.004, 0.019, c.strapEdge), ring(R + 0.001, 0.004, -0.019, c.strapEdge));
  // Sectors centred on −X: Cylinder theta puts x = r·sin θ, so the front is θ = −π/2.
  const sector = (r: number, w: number, h: number, m: THREE.Material, open: boolean): THREE.Mesh => {
    const half = w / (2 * r);
    return new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24, 1, open, -Math.PI / 2 - half, 2 * half), m);
  };
  g.add(sector(R + 0.014, o.goggleWidth + 0.014, o.goggleHeight + 0.016, c.frame, false));
  g.add(sector(R + 0.018, o.goggleWidth, o.goggleHeight, c.lens, true));
  g.position.set(0, o.goggleY, 0);
  return g;
}

/**
 * Slouchy beanie: a crown taller than the head, slumped back, and a skirt that comes down
 * over the ears and the back of the neck. Open at the front, where the goggles sit.
 */
function beanie(): THREE.Group {
  const c = cloth();
  const g = new THREE.Group();
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), c.beanie);
  crown.position.set(0.012, 0.045, 0);
  crown.scale.set(1.04, 1.25, 1.02);
  crown.rotation.z = -0.22; // top tipped back
  g.add(crown);
  // The slouch: spare length folded over at the back of the crown.
  g.add(blob(c.beanie, 0.07, 0.12, 0, 0.075, 0.06, 0.085));
  // Skirt round the sides and back, from above the strap down over the ears; the front 140°
  // is left open for the goggles and the gaiter.
  const open = (140 * Math.PI) / 180;
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.111, 0.104, 0.13, 24, 1, true, -Math.PI / 2 + open / 2, Math.PI * 2 - open),
    c.beanie,
  );
  skirt.position.set(0.006, -0.015, 0);
  g.add(skirt);
  return g;
}

/**
 * Neck gaiter, pulled up from inside the collar to under the goggles: a tube round the jaw
 * and neck with a few soft bunches at the throat, a little forward of the head's centre so
 * it sits over the nose and chin.
 */
function gaiter(): THREE.Mesh {
  const p: Profile = [[0.084, -0.19], [0.086, -0.15]];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    p.push([0.088 + 0.006 * (0.5 - 0.5 * Math.cos(t * 3 * Math.PI * 2)), -0.14 + 0.08 * t]); // three bunches
  }
  p.push([0.094, -0.045], [0.102, -0.01], [0.101, 0.005], [0.06, 0.012], [0, 0.012]);
  const mesh = tube(p, 1, cloth().gaiter);
  mesh.position.x = -0.008;
  mesh.scale.set(1.04, 1, 0.97); // deeper front-to-back than across: a jaw, not a pipe
  return mesh;
}

/** The rig's segments, as rig.ts builds them. Limb meshes are unit-tall along +Y. */
export type Segments = {
  pelvis: THREE.Mesh;
  torso: THREE.Mesh; // hips to the mid-back joint
  chest: THREE.Mesh; // mid-back joint to the shoulders, origin on the joint
  head: THREE.Mesh;
  thighs: THREE.Mesh[];
  shins: THREE.Mesh[];
  upperArms: THREE.Mesh[];
  forearms: THREE.Mesh[];
  mitts: THREE.Mesh[];
  /** Boot shafts (board.ts), one per shin in the same order: the pant cuffs hang on these. */
  bootShafts: THREE.Object3D[];
};

/** `skirt` and `hood` are the pivots the cloth springs turn (scene.ts, from Secondary). */
export type Outfit = {
  pieces: THREE.Object3D[];
  skirt: THREE.Object3D;
  hood: THREE.Object3D;
  /**
   * For the clip check (scripts/clip-check.ts): the skirt bone, whose frame `jacketOutside`
   * measures in, and the pant legs and cuffs.
   */
  fit: { skirt: THREE.Object3D; thighs: THREE.Mesh[]; shins: THREE.Mesh[] };
  /** Pose the pant legs' and sleeves' bones from the limb segments. After the rig places them. */
  pose(): void;
};

/** Hang the outfit on the rig's segments. Rest lengths come from the rig params at load. */
export function dress(
  seg: Segments,
  lengths: { thigh: number; shin: number; upperArm: number; forearm: number; spine: number; shoulderWidth: number },
): Outfit {
  const pieces: THREE.Object3D[] = [];
  const hang = (parent: THREE.Object3D, piece: THREE.Object3D): void => {
    parent.add(piece);
    pieces.push(piece);
  };

  // The legs hang beside the segments, in the rig root, rather than on them: their bones are
  // posed from the segments' transforms, minus the length scale the segments carry.
  const legs = seg.thighs.map((m) => {
    const leg = pantLeg(lengths.thigh, lengths.shin);
    m.parent?.add(leg.thigh, leg.shin);
    hang(m.parent ?? m, leg.mesh);
    return leg;
  });
  const thighs: THREE.Mesh[] = legs.map((l) => l.mesh);
  const shins: THREE.Mesh[] = [];
  for (const shaft of seg.bootShafts) {
    const c = pantCuff();
    hang(shaft, c);
    shins.push(c);
  }
  const c = cloth();
  seg.mitts.forEach((m, i) => hang(m, mitten(i === 0 ? 1 : -1)));

  // Jacket bones, each resting at identity in the hips-up frame: the skirt's set back down
  // under its pivot, the upper back's under a group that undoes the mid-back joint's height.
  // Posed by the segments they hang on — nothing to do per frame.
  const skirtPivot = new THREE.Group();
  skirtPivot.position.y = SKIRT_PIVOT;
  hang(seg.pelvis, skirtPivot);
  const skirtBone = new THREE.Bone();
  skirtBone.position.y = -SKIRT_PIVOT;
  skirtPivot.add(skirtBone);
  const torsoBone = new THREE.Bone();
  seg.torso.add(torsoBone);
  const upper = new THREE.Group();
  upper.position.y = -lengths.spine * SPINE_CURL_AT;
  seg.chest.add(upper);
  const chestBone = new THREE.Bone();
  upper.add(chestBone);
  hang(seg.torso, jacket(lengths.spine, skirtBone, torsoBone, chestBone));

  // Sleeves, hanging a little out from the shoulders at rest. Their bones live in the rig
  // root beside the arm segments, like the legs'.
  const sleeves = seg.upperArms.map((m, i) => {
    const side = i === 0 ? 1 : -1; // front arm on +Z
    const s = new THREE.Vector3(0, lengths.spine, (side * lengths.shoulderWidth) / 2);
    const dir = new THREE.Vector3(0, -1, side * OUTFIT.sleeveOut).normalize();
    const sl = sleeve(s, dir, lengths.upperArm, lengths.forearm, chestBone);
    m.parent?.add(sl.upper, sl.fore);
    hang(seg.torso, sl.mesh);
    return { ...sl, dir };
  });

  const pose = (): void => {
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      const t = seg.thighs[i];
      const s = seg.shins[i];
      if (!leg || !t || !s) continue;
      leg.thigh.position.copy(t.position);
      leg.thigh.quaternion.copy(t.quaternion);
      leg.shin.position.copy(s.position);
      // The thigh's frame bent at the knee, not the shin segment's own: each segment is aimed
      // by the shortest turn from up, so the two can differ by a twist about the leg, and a
      // twist blended across the knee wrings the tube thin.
      legUp.set(0, 1, 0).applyQuaternion(t.quaternion);
      legDown.set(0, 1, 0).applyQuaternion(s.quaternion);
      legBend.setFromUnitVectors(legUp, legDown);
      leg.shin.quaternion.copy(legBend).multiply(t.quaternion);
    }
    // Sleeves the same way, from the upper back down: the shoulder is the chest's frame turned
    // from the rest hang onto the upper arm, the elbow that bent onto the forearm. No twist
    // about the arm, so the shoulder blend and the elbow fold without wringing.
    for (let i = 0; i < sleeves.length; i++) {
      const sl = sleeves[i];
      const u = seg.upperArms[i];
      const f = seg.forearms[i];
      if (!sl || !u || !f) continue;
      legUp.copy(sl.dir).applyQuaternion(seg.chest.quaternion);
      legDown.set(0, 1, 0).applyQuaternion(u.quaternion);
      legBend.setFromUnitVectors(legUp, legDown);
      sl.upper.position.copy(u.position);
      sl.upper.quaternion.copy(legBend).multiply(seg.chest.quaternion);
      legUp.copy(legDown);
      legDown.set(0, 1, 0).applyQuaternion(f.quaternion);
      legBend.setFromUnitVectors(legUp, legDown);
      sl.fore.position.copy(f.position);
      sl.fore.quaternion.copy(legBend).multiply(sl.upper.quaternion);
    }
  };

  // Seat of the pants, and the hood on a pivot at the back of the neck (+X is the heel side,
  // behind the rider, who faces −X). Seat and crotch in one piece, over both hip joints and
  // down between the legs.
  const [sx, sy, sz] = OUTFIT.seat;
  hang(seg.pelvis, blob(c.pants, 0, -0.03, 0, sx ?? 0.17, sy ?? 0.15, sz ?? 0.25));
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0.07, lengths.spine * 1.02, 0);
  hoodPivot.add(blob(c.yoke, 0.04, -0.02, 0, 0.09, 0.1, 0.14));
  hang(upper, hoodPivot);

  // Head, covered as in your reference: the head volume in the gaiter's black, the gaiter up
  // to the goggles, the goggles on, the beanie over the ears.
  hang(seg.head, blob(c.face, 0, 0, 0, 0.095, 0.11, 0.095));
  hang(seg.head, gaiter());
  hang(seg.head, beanie());
  hang(seg.head, goggles());

  for (const piece of pieces) piece.traverse((o) => (o.castShadow = true));
  return { pieces, skirt: skirtPivot, hood: hoodPivot, fit: { skirt: skirtBone, thighs, shins }, pose };
}
