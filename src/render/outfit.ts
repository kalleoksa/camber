import * as THREE from 'three';
import { camo, fabric, lcg } from './fabric.ts';
import { loadModel, piece } from './model.ts';
import gogglesUrl from './models/goggles.glb?url';
import mittUrl from './models/mitt.glb?url';

/**
 * The dressed rider, step 9a (docs/rider-look.md): a park silhouette from your references —
 * the hood up over goggles and a black face mask, a cropped colour-blocked shell (stone body,
 * burgundy yoke, sleeves and hood),
 * wide straight-leg olive shell pants breaking softly over the boot, oversized mitts.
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
  // Colour-blocked shell from your reference: a stone body and a burgundy yoke, sleeves and
  // hood, stone cuffs and underarm panels. Colours are judged in the game's light (light.ts:
  // strong sun, Neutral tone map), not on a swatch.
  jacket: 0xa39c8e, // stone: the body, cuffs and underarm panels
  yoke: 0x4a1832, // burgundy, toward wine: the warm sun browns it: yoke, collar, sleeves, hood
  cord: 0xd8c6c0, // hood and hem drawcords, pale against the burgundy as in the reference
  toggle: 0x1d1e21, // cord locks and the zip's puller
  // Pants from your reference: olive shell, big angled cargo zips on the front of the thighs,
  // articulated knees, darker scuff guards inside the hem.
  pants: 0x47472a, // olive
  pantsGuard: 0x352d1d, // scuff guards: darker, browner
  pantsCamo: false, // camo over the pants instead, on an olive ground
  camoGround: 0x5a6236, // olive drab
  camo: [0x9a8a62, 0x6e8a3a, 0x434a2a], // khaki, light green, dark: the patches over it
  camoRepeat: [1.5, 2.4], // tiles round a leg, and per metre along it: patches about hand-sized
  beanie: 0x5f7431, // olive, ribbed — slouchy, no cuff, pulled down over the ears
  beanieRibs: 56, // ribs round the head
  hoodUp: true, // the hood over the head (and no beanie), or down on the back
  hoodBrim: 0.06, // m the stiffened peak stands out at the brow, long and flat as in the reference
  // Mitts, from your reference: rust shell, black leather palm, long gauntlet over the sleeve.
  mitt: 0x8c3f17, // burnt orange, a step darker than it looks on a swatch: the sun warms it
  palm: 0x17181b,
  // Goggles, from your reference: a matte white frame with a nose cutout, a big cylindrical
  // rose-mirror lens over it, white strap with black edges. Their shape is a modelled mesh
  // (scripts/model-gear.py); these are its colours and where it sits.
  goggleFrame: 0xeeeeec,
  lens: ['#2a1620', '#7c3550', '#a8566f', '#4a1c2c'] as const, // top to bottom: shade, mirror, sky glint, chin
  strap: 0xf0f0f0,
  strapEdge: 0x16171a,
  goggleY: 0.022, // m above the head's centre: over the eyes, worn
  // Face covered, from your reference: goggles down and a black face mask up under them, the nose
  // into the goggles' cutout. No skin shows.
  face: 0x1d1e21, // under everything: the mask's black, so a gap reads as more mask
  gaiter: 0x1d1e21,

  // Pants: baggy through the thigh and knee, narrowing to a hem that sits on the boot.
  thighTop: 0.09, // m radius at the hip joint, under the jacket
  thighFull: 0.128, // m radius the thigh opens out to a third of the way down
  knee: 0.13, // m radius through the knee — the thigh's and shin's domes meet here
  stackBase: 0.106, // m radius of the leg above the boot: in from the knee, so it isn't a tube
  stackAmp: 0.013, // m the bunches stand out — a clear break over the boot
  stacks: 3, // bunches between stackFrom and the hem
  stackWander: 0.06, // of the radius: how far each bunch wanders in and out round the leg
  stackFrom: 0.7, // fraction down the shin where the stack starts
  hem: 0.112, // m radius of the hem: on the boot, clear of the straps and highback
  hemEnd: 0.042, // m above the ankle point the hem ends — at the boot, clear of the deck
  cuffTop: 0.22, // m up the boot shaft the pant cuff reaches, overlapping the shin tube
  shinEnd: 0.16, // m above the ankle the shin tube stops and domes into the cuff
  seat: [0.13, 0.14, 0.17], // m half-extents of the seat and crotch piece, over both hip joints

  // Jacket, one skinned shell hem to collar (`jacket`), cut 90s: short and roomy, the body
  // bloused out over a cinched band at the hips. Cross-sections up the body in the hips-up frame,
  // drawn for a 0.52 m spine and scaled to the rig's above the hips: [m up, m half-width across
  // the shoulders (Z), m in front of the spine (−X), m behind it (+X)]. The body hangs off the
  // chest and the shoulder blades, dropped shoulders carry the sleeve tops, low collar.
  jacketRings: [
    [-0.026, 0.222, 0.155, 0.143], // band, turned in at its edge: it reads as cloth, not a cut
    [-0.03, 0.23, 0.162, 0.15],
    [0.012, 0.233, 0.164, 0.151], // band top, where the drawcord pulls it in
    [0.022, 0.248, 0.175, 0.161], // the blouse coming out over it
    [0.045, 0.264, 0.187, 0.17],
    [0.1, 0.268, 0.19, 0.17],
    [0.18, 0.258, 0.184, 0.162],
    [0.26, 0.25, 0.18, 0.158],
    [0.35, 0.248, 0.18, 0.158], // chest
    [0.42, 0.252, 0.176, 0.162], // shoulder blades
    [0.49, 0.258, 0.16, 0.156], // dropped shoulder: the sleeve tops sit inside it
    [0.53, 0.244, 0.14, 0.144],
    [0.555, 0.2, 0.121, 0.126],
    [0.575, 0.15, 0.106, 0.111],
    [0.588, 0.12, 0.098, 0.102],
    [0.598, 0.112, 0.095, 0.1],
    [0.612, 0.11, 0.094, 0.098], // collar top: low, the gaiter shows above it
    [0.606, 0.097, 0.083, 0.087], // and its inside edge
  ] as [number, number, number, number][],
  jacketSquare: 2.6, // cross-section superellipse: 2 is an ellipse, higher is boxier
  jacketHem: 0.03, // m below the hips the band ends — the first rings above, kept in step
  // The lower body rides up on the thighs: tilted until the band clears the top of each thigh
  // where it leaves the band's outline, by this much. A crouch's thighs came up through it.
  hemClear: 0.02, // m
  waistInset: 0.96, // of the band's outline the bibs fill at the band, so they stay inside it
  bibInset: 0.9, // of the jacket's outline the bibs fill above the band
  bibTop: 0.35, // m above the hips (rest spine) the bibs reach under the jacket: the chest
  sleeveTop: 0.084, // m radius at the shoulder
  sleeveOut: 0.15, // the hanging sleeve's lean out from the body, rise per drop
  elbow: 0.074, // m radius
  cuff: 0.054, // m radius at the end, cinched at the wrist onto the mitt: its gauntlet is 0.048 half across
  sleeveEnd: 0.9, // fraction of the forearm the sleeve reaches: over the wrist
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
function tube(profile: Profile, len: number, material: THREE.Material, segments = 16): THREE.Mesh {
  const points = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0), y));
  const geometry = new THREE.LatheGeometry(points, segments);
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
  let made: Record<'pants' | 'jacket' | 'hood' | 'hoodSeam' | 'cord' | 'toggle' | 'yoke' | 'beanie' | 'gaiter' | 'mitt' | 'mittSeam' | 'palm' | 'strap' | 'strapEdge' | 'frame' | 'lens' | 'face', THREE.Material> | null = null;
  return () => {
    if (made) return made;
    const o = OUTFIT;
    const pattern = o.pantsCamo ? camo({ ground: o.camoGround, blobs: o.camo }) : undefined;
    pattern?.repeat.set(o.camoRepeat[0] ?? 1, o.camoRepeat[1] ?? 1);
    made = {
      pants: pattern ? fabric(0xffffff, { map: pattern, flutter: true, sheen: 0.35, folds: true }) : fabric(o.pants, { flutter: true, sheen: 0.25, folds: true }),
      jacket: fabric(0xffffff, { map: jacketLook().map, normalMap: jacketLook().normal, flutter: true, sheen: 0.2 }),
      yoke: fabric(o.yoke, { flutter: true, sheen: 0.2, folds: true }),
      hood: fabric(o.yoke, { sheen: 0.2, twoSided: true, folds: true }),
      hoodSeam: fabric(new THREE.Color(o.yoke).multiplyScalar(0.62).getHex(), { sheen: 0.2 }),
      cord: fabric(o.cord, { roughness: 0.8 }),
      toggle: fabric(o.toggle, { roughness: 0.5 }),
      beanie: fabric(0xffffff, { map: ribs(o.beanie, o.beanieRibs), sheen: 0.4 }),
      gaiter: fabric(o.gaiter, { sheen: 0.3, folds: true }),
      mitt: fabric(o.mitt, { roughness: 0.75, sheen: 0.3 }),
      mittSeam: fabric(new THREE.Color(o.mitt).multiplyScalar(0.6).getHex(), { roughness: 0.8 }),
      palm: fabric(o.palm, { roughness: 0.5 }), // leather
      strap: fabric(o.strap, { twoSided: true }),
      strapEdge: fabric(o.strapEdge, { twoSided: true }),
      frame: fabric(o.goggleFrame, { roughness: 0.65 }),
      lens: fabric(0xffffff, { map: lensMap(), roughness: 0.15, metalness: 0.15 }),
      face: fabric(o.face),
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
 * Bibs: the pants carried up to the chest under the jacket, so however a crouch lifts or a twist
 * turns the hem, what shows under it is pants. Above the band they are skinned as the jacket is,
 * a fraction of its outline, so they move with it and stay inside; the band's height and below
 * ride the hips (`hips`, not the swinging skirt), narrowing at the bottom into the seat.
 */
function bibs(spine: number, b: JacketBones, hips: THREE.Bone, material: THREE.Material): THREE.SkinnedMesh {
  const o = OUTFIT;
  const k = spine / REST_SPINE;
  const mid = spine * SPINE_CURL_AT;
  const band = o.jacketRings[1] ?? [0, 0.23, 0.162, 0.15];
  const [sx, , sz] = o.seat;
  const i = o.waistInset;
  const at = (y: number, s: number): Ring => [y, band[1] * s, band[2] * s, band[3] * s];
  const rings: Ring[] = [[band[0] - 0.05, sz ?? 0.17, sx ?? 0.13, sx ?? 0.13], at(band[0] - 0.01, i - 0.02), at(0.012, i)];
  for (const [y, w, f, bk] of o.jacketRings) {
    if (y < 0.022 || y > o.bibTop) continue;
    const s = y < 0.05 ? i : o.bibInset;
    rings.push([y * k, Math.min(w * s, w - 0.02), Math.min(f * s, f - 0.02), Math.min(bk * s, bk - 0.02)]);
  }
  const geometry = ringTube(smoothRings(rings, 0.015), o.jacketSquare, JACKET_CIRC, 48, (_x, y, z): Weights => {
    if (y >= 0.012) return jacketWeights(y, z, mid, 1);
    // Hips → the jacket's skinning up the band, so above it the bibs move as the blouse does.
    // Its lower spine is nothing this low, so the four influences hold.
    const g = smooth(band[0] - 0.005, 0.012, y);
    const h = 1 - smooth(0.04, 0.3, y);
    const f = smooth(-0.04, 0.04, z);
    return [0, 1 - g, 1, g * (1 - h), 4, g * h * f, 5, g * h * (1 - f)];
  });
  const id = (): THREE.Matrix4 => new THREE.Matrix4();
  return skinned(geometry, material, [hips, b.skirt, b.torso, b.chest, b.hems[0], b.hems[1]], [id(), id(), id(), id(), id(), id()]);
}

/** Bend folds: rad of bend where they start to show and where they are full; past `FOLD_SHUT` the joint closes on them and they ease off. */
const FOLD_FROM = 0.15;
const FOLD_FULL = 1.0;
const FOLD_SHUT = 1.7;

/**
 * Folds that come and go with a joint, on a tube along +Y bent at `at`: cloth rucks into
 * rolls across the inside of a bend and pulls taut over the outside. The paint and the fold
 * texture are the cloth at rest; this is the part that only exists while the joint is bent.
 * Four morph targets, one for a bend toward each of ±X and ±Z, so `setBend` can mix the
 * two nearest for whichever way the joint actually folds. `radius` is the tube's at the joint,
 * `wave` the rolls' spacing; `seam` pairs the vertices the tube's UV seam doubles.
 */
function bendFolds(geometry: THREE.BufferGeometry, at: number, radius: number, wave: number, seam: readonly (readonly [number, number])[]): void {
  const base = geometry.getAttribute('position');
  const rest = geometry.clone();
  rest.computeVertexNormals();
  const n0 = rest.getAttribute('normal');
  const positions: THREE.BufferAttribute[] = [];
  const normals: THREE.BufferAttribute[] = [];
  for (let lobe = 0; lobe < 4; lobe++) {
    const phi = (lobe * Math.PI) / 2;
    const bent = geometry.clone();
    const p = bent.getAttribute('position');
    const dp = new Float32Array(base.count * 3);
    for (let i = 0; i < base.count; i++) {
      const x = base.getX(i);
      const z = base.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 1e-5) continue;
      const round = Math.atan2(z, x) - phi;
      const c = Math.cos(round);
      const y = base.getY(i) - at + 0.25 * wave * Math.sin(2 * round); // the rolls wander round the limb
      const inside = c > 0 ? c ** 1.5 : 0;
      const rolls = inside * Math.exp(-((y / (1.7 * wave)) ** 2)) * (Math.cos((2 * Math.PI * y) / wave) - 0.35);
      const taut = c < 0 ? -c * Math.exp(-((y / (2 * wave)) ** 2)) : 0;
      const d = radius * (0.3 * rolls - 0.05 * taut);
      dp[i * 3] = (d * x) / r;
      dp[i * 3 + 2] = (d * z) / r;
      p.setXYZ(i, x + (d * x) / r, base.getY(i), z + (d * z) / r);
    }
    bent.computeVertexNormals();
    const n = bent.getAttribute('normal');
    const dn = new Float32Array(base.count * 3);
    for (let i = 0; i < base.count; i++) {
      dn[i * 3] = n.getX(i) - n0.getX(i);
      dn[i * 3 + 1] = n.getY(i) - n0.getY(i);
      dn[i * 3 + 2] = n.getZ(i) - n0.getZ(i);
    }
    for (const [a, b] of seam) {
      for (let k = 0; k < 3; k++) dn[a * 3 + k] = dn[b * 3 + k] = ((dn[a * 3 + k] ?? 0) + (dn[b * 3 + k] ?? 0)) / 2;
    }
    positions.push(new THREE.Float32BufferAttribute(dp, 3));
    normals.push(new THREE.Float32BufferAttribute(dn, 3));
  }
  geometry.morphAttributes.position = positions;
  geometry.morphAttributes.normal = normals;
  geometry.morphTargetsRelative = true;
}

/** Show a tube's bend folds for a joint bent so its far segment points along `v`, in the tube's own frame (+Y straight). */
function setBend(mesh: THREE.Mesh, v: THREE.Vector3): void {
  const influence = mesh.morphTargetInfluences;
  if (!influence) return;
  const flat = Math.hypot(v.x, v.z);
  const angle = Math.atan2(flat, v.y);
  const t = Math.min(1, Math.max(0, (angle - FOLD_FROM) / (FOLD_FULL - FOLD_FROM)));
  // A joint folded right up has the two halves of the tube through each other on the inside:
  // full rolls there stick out of the crease as shards.
  const amount = t * t * (3 - 2 * t) * (1 - 0.6 * Math.min(1, Math.max(0, (angle - FOLD_SHUT) / 0.7)));
  for (let lobe = 0; lobe < 4; lobe++) {
    const c = flat > 1e-5 ? (lobe % 2 === 0 ? v.x : v.z) * (lobe < 2 ? 1 : -1) / flat : 0;
    influence[lobe] = c > 0 ? amount * c * c : 0;
  }
}

/**
 * A pant leg from the hip to just above the boot, one tube skinned to two bones so it bends
 * at the knee like cloth instead of two tubes meeting in a ball. Built along +Y in metres:
 * hip at 0, knee at `thighLen`. The bones are posed from the rig's thigh and shin segments
 * each frame (`Outfit.poseLegs`); the band either side of the knee blends between them.
 */
function pantLeg(thighLen: number, shinLen: number, side: number): { mesh: THREE.SkinnedMesh; thigh: THREE.Bone; shin: THREE.Bone } {
  const o = OUTFIT;
  const k = thighLen;
  const p: Profile = [];
  dome(p, o.thighTop, 0, -1);
  p.push([o.thighTop * 1.1, k * 0.12], [o.thighFull, k * 0.35], [o.knee * 1.02, k * 0.75]);
  // Close rings through the knee so the bend has vertices to fold on; a little fuller there,
  // because a blended joint loses volume on the outside of the bend.
  // The same outline as seven rings 3 cm apart gave, at 7.5 mm: the bend folds need the vertices.
  const full = [[-0.09, 1.02], [-0.06, 1.03], [-0.03, 1.05], [0, 1.06], [0.03, 1.05], [0.06, 1.02], [0.09, 1]] as const;
  for (let i = 0; i <= 24; i++) {
    const at = (i / 24) * (full.length - 1);
    const [d0, f0] = full[Math.floor(at)] ?? [0, 1];
    const [d1, f1] = full[Math.min(full.length - 1, Math.floor(at) + 1)] ?? [0, 1];
    const t = at - Math.floor(at);
    p.push([o.knee * (f0 + (f1 - f0) * t), k + d0 + (d1 - d0) * t]);
  }
  p.push([o.knee * 0.97, k + shinLen * 0.35]);
  dome(p, o.stackBase, k + shinLen - o.shinEnd, 1);

  const points = p.map(([r, y]) => new THREE.Vector2(Math.max(r, 0), y));
  const geometry = new THREE.LatheGeometry(points, 32);
  const pos = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const index = new Uint16Array(pos.count * 4);
  const weight = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    uv.setXY(i, uv.getX(i) * LEG_CIRC, y); // metres both ways, as the painted maps are
    const t = Math.min(1, Math.max(0, (y - (k - KNEE_BLEND)) / (2 * KNEE_BLEND)));
    const w = t * t * (3 - 2 * t);
    index[i * 4 + 1] = 1;
    weight[i * 4] = 1 - w;
    weight[i * 4 + 1] = w;
  }
  uv.needsUpdate = true;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  // The lathe lays its vertices out a column at a time; the last column repeats the first.
  const seam = points.map((_, j): [number, number] => [j, 32 * points.length + j]);
  bendFolds(geometry, k, o.knee, 0.05, seam);

  // Bound at rest — straight leg, both bones unrotated — in a frame of their own. They are
  // posed in the rig root's space later, and the mesh's own transform cancels out (attached
  // bind mode), so where this frame sits doesn't matter.
  const thigh = new THREE.Bone();
  const shin = new THREE.Bone();
  shin.position.set(0, k, 0);
  const mesh = new THREE.SkinnedMesh(geometry, o.pantsCamo ? cloth().pants : legLook(thighLen, side));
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
const foldInv = new THREE.Quaternion();
const hemInv = new THREE.Quaternion();
const hemHip = new THREE.Vector3();
const hemDir = new THREE.Vector3();
const hemAt = new THREE.Vector3();
const hemAxis = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Where a point sits against the band's outline in plan: 1 on it, more outside (ringTube's superellipse). */
function outsideBand(x: number, z: number): number {
  const band = OUTFIT.jacketRings[1] ?? [0, 1, 1, 1];
  const e = OUTFIT.jacketSquare;
  return Math.abs(x / (x < 0 ? band[2] : band[3])) ** e + Math.abs(z / band[1]) ** e;
}

/** Offsets across the leg, of its radius: the axis first (it sets the radius), then each side. */
const HEM_SIDES = [0, 0.7, -0.7] as const;

/** m down a line in plan from (x0, z0) to where it leaves the band's outline; −1 if it doesn't within `len`. */
function bandExit(x0: number, z0: number, dx: number, dz: number, len: number): number {
  if (outsideBand(x0, z0) > 1 || outsideBand(x0 + len * dx, z0 + len * dz) <= 1) return -1;
  let lo = 0;
  let hi = len;
  for (let k = 0; k < 12; k++) {
    const m = (lo + hi) / 2;
    if (outsideBand(x0 + m * dx, z0 + m * dz) > 1) hi = m;
    else lo = m;
  }
  return hi;
}

/**
 * Tilt the jacket's lower body up over one thigh. In the pelvis frame (the jacket's rest frame):
 * where the thigh's axis leaves the band's outline in plan, the top of the baggy pant leg there
 * against the bottom of the band is how far that side of the hem has to come up. It hinges on
 * the far side, so the hem rides up where the thigh pushes and stays where it doesn't. A thigh
 * that hangs inside the outline tilts nothing.
 */
function poseHem(hem: THREE.Object3D, thigh: THREE.Object3D, pelvis: THREE.Object3D, thighLen: number): void {
  const o = OUTFIT;
  const band = o.jacketRings[1] ?? [0, 0, 0, 0];
  hem.position.set(0, 0, 0);
  hem.quaternion.identity();
  hemInv.copy(pelvis.quaternion).invert();
  hemHip.subVectors(thigh.position, pelvis.position).applyQuaternion(hemInv);
  hemDir.set(0, 1, 0).applyQuaternion(thigh.quaternion).applyQuaternion(hemInv);
  const flat = Math.hypot(hemDir.x, hemDir.z);
  if (flat < 0.1) return;
  const ex = hemDir.x / flat;
  const ez = hemDir.z / flat;
  const span = 2 * Math.max(band[1], band[2], band[3]);
  // The axis, then a line down each side of the leg: a side leaves the outline somewhere else,
  // nearer the hinge, where the same tilt lifts the hem less. The steepest tilt any needs wins.
  let angle = 0;
  let r = o.thighTop;
  for (const side of HEM_SIDES) {
    const x0 = hemHip.x - ez * side * r;
    const z0 = hemHip.z + ex * side * r;
    const s = bandExit(x0, z0, hemDir.x, hemDir.z, thighLen);
    if (s < 0) continue;
    if (side === 0) {
      // The pant leg's radius that far down (pantLeg's profile), for the side lines too.
      const f = s / thighLen;
      r = f < 0.12 ? o.thighTop * (1 + (0.1 * f) / 0.12) : f < 0.35 ? o.thighTop * 1.1 + (o.thighFull - o.thighTop * 1.1) * ((f - 0.12) / 0.23) : o.thighFull;
    }
    // The top of the leg's section in a vertical plane: a tube leaning by `dir` stands
    // r / |dir in plan| tall over its axis there, less off to the side.
    const top = hemHip.y + s * hemDir.y + Math.sqrt(1 - side * side) * Math.min(r / flat, 2 * r);
    const lift = top + o.hemClear - band[0];
    // Lever from the hinge, across the far side of the band, to where this line leaves.
    const lever = (x0 + s * hemDir.x) * ex + (z0 + s * hemDir.z) * ez + span / 2;
    if (lift > 0 && lever > 0) angle = Math.max(angle, Math.atan2(lift, lever));
  }
  if (angle <= 0) return;
  hemAt.set(ex, 0, ez);
  hemAxis.crossVectors(hemAt, UP);
  hem.quaternion.setFromAxisAngle(hemAxis, angle);
  hemAt.multiplyScalar(-span / 2).setY(band[0]);
  hem.position.copy(hemAt).applyQuaternion(hem.quaternion).negate().add(hemAt);
}

/** m the cuff sits back (+X) of the ankle point: about where the boot shaft's axis sits (SHAFT in scripts/model-gear.py). */
const CUFF_BACK = 0.015;

/** m either side of the knee the leg blends from the thigh's bone to the shin's. */
const KNEE_BLEND = 0.07;

/**
 * The bottom of the leg: the stack and the hem, hung on the boot shaft rather than the
 * shin. Baggy pants bunch on the boot; they don't follow a steeply bent shin down through
 * the deck, and the boot's lean is capped (board.ts maxFlex), so neither does this. Built
 * in the shaft's frame: origin at the ankle, up the shin.
 */
function pantCuff(side: number): THREE.Mesh {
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
  // The top tucks inside the leg, so the two never meet at the same radius and cut a sawtooth.
  p.push([o.stackBase * 0.9, o.cuffTop - 0.006], [o.stackBase * 0.86, o.cuffTop], [0, o.cuffTop]);
  const mesh = tube(p, 1, o.pantsCamo ? cloth().pants : cuffLook(side), 48);
  const uv = mesh.geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * CUFF_CIRC);
  // Stacks aren't rings: each bunch wanders round the leg, deeper on one side than the other.
  const pos = mesh.geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + o.stackWander * Math.sin(2 * a + y * 70) * Math.min(1, Math.max(0, (y - o.hemEnd) / 0.03));
    pos.setXYZ(i, x * k, y, z * k);
  }
  // Centred on the boot shaft rather than the ankle point, so the highback behind it stays inside.
  mesh.geometry.translate(CUFF_BACK, 0, 0);
  mesh.geometry.computeVertexNormals();
  return mesh;
}

// The mitt is a modelled mesh (model.ts): boxy shell, leather palm wrapping over the fingertips,
// a thumb, a diagonal zip and seams on the back, a short undercuff that runs up inside the sleeve.
const mittModel = await loadModel(mittUrl);

/**
 * Mitt in the hand frame rig.ts sets: +y along the forearm to the fingertips, palm toward −z,
 * origin at the hand point. `thumb` is the side the thumb sits on: +x left hand, −x right.
 */
function mitten(thumb: 1 | -1): THREE.Object3D {
  const c = cloth();
  const materials: Record<string, THREE.Material> = { mitt: c.mitt, palm: c.palm, mittSeam: c.mittSeam };
  const g = piece(mittModel, 'mitt', (name) => materials[name]);
  g.scale.x = thumb;
  return g;
}

/** Fraction up the spine of the mid-back joint the upper back curls on (rig.ts `spineCurl`). */
export const SPINE_CURL_AT = 0.45;

type Ring = [number, number, number, number]; // [m along the axis, m half-width (Z), m to the front (−X), m to the back (+X)]

/** Up to four [bone, weight] pairs, flat. */
type Weights = [number, number, number, number, number, number, number, number];

/**
 * A tube of superellipse rings up +Y, open at both ends. UV u runs round it in metres of a
 * `circ`-metre circumference, v in metres up it, for the fold texture. The seam's two columns
 * share their normals, so the shading runs smooth across it. `weigh` skins each vertex from
 * its rest position.
 */
function ringTube(
  rings: readonly Ring[],
  square: number,
  circ: number,
  around: number,
  weigh: (x: number, y: number, z: number) => Weights,
  bump?: (u: number, v: number) => number,
): THREE.BufferGeometry {
  const cols = around + 1; // the last column repeats the first, for the UV seam
  const e = 2 / square;
  const pos: number[] = [];
  const uv: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  for (const [y, w, front, back] of rings) {
    for (let j = 0; j < cols; j++) {
      const a = (j / around) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const x = (c < 0 ? front : back) * Math.sign(c) * Math.abs(c) ** e;
      const z = w * Math.sign(s) * Math.abs(s) ** e;
      const u = (j / around) * circ;
      // Folds in the shape itself: out (or in) from the axis by the painted fold height.
      const r = Math.sqrt(x * x + z * z);
      const out = bump && r > 1e-4 ? (bump(u, y) * FOLD_RELIEF) / r : 0;
      pos.push(x + x * out, y, z + z * out);
      uv.push(u, y);
      const k = weigh(x, y, z);
      skinIndex.push(k[0], k[2], k[4], k[6]);
      skinWeight.push(k[1], k[3], k[5], k[7]);
    }
  }
  const index: number[] = [];
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * cols + j;
      index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); // wound to face out
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  joinSeam(geometry, rings.length, cols);
  geometry.userData.cols = cols; // for the clip check
  return geometry;
}

/** Each ring's first and last vertex are one point: give both the sum of their normals. */
function joinSeam(geometry: THREE.BufferGeometry, rows: number, cols: number): void {
  const n = geometry.getAttribute('normal');
  const v = new THREE.Vector3();
  for (let i = 0; i < rows; i++) {
    const a = i * cols;
    const b = a + cols - 1;
    v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  n.needsUpdate = true;
}

/**
 * More rings between the drawn ones, on a Catmull-Rom curve through them, no further apart
 * than `step` m, so the shell curves rather than facets.
 */
function smoothRings(rings: readonly Ring[], step: number): Ring[] {
  const out: Ring[] = [];
  const at = (i: number): Ring => rings[Math.min(rings.length - 1, Math.max(0, i))] ?? [0, 0, 0, 0];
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
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1]), c(p0[2], p1[2], p2[2], p3[2]), c(p0[3], p1[3], p2[3], p3[3])]);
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
 * A skinned mesh bound in attached mode with an identity bind matrix, so a vertex lands at
 * bone · inverse · rest wherever the mesh itself hangs. Bones resting at identity in the
 * hips-up frame the rings are drawn in take an identity inverse.
 */
function skinned(geometry: THREE.BufferGeometry, material: THREE.Material, bones: THREE.Bone[], inverses: THREE.Matrix4[]): THREE.SkinnedMesh {
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
  mesh.frustumCulled = false; // its bounds are the rest pose's, not where the body is
  return mesh;
}

/** The jacket's bones, as `jacket` binds them. */
type JacketBones = { skirt: THREE.Bone; torso: THREE.Bone; chest: THREE.Bone; hems: [THREE.Bone, THREE.Bone] };

/**
 * The jacket, hem to collar, one skinned shell. It folds between the lower spine and the upper
 * back either side of the mid-back joint; the band and the blouse over it hang from the skirt
 * pivot, so the cloth spring still swings them.
 */
/**
 * The jacket's skinning, bones in `JacketBones` order (skirt, torso, chest, hems) from index
 * `at`. The lower body rides up on the thighs (the hems, each tilting its own side, front leg on
 * +Z), less and less up to the chest, so the cloth bunches rather than shears.
 */
function jacketWeights(y: number, z: number, mid: number, at: number): Weights {
  const h = 1 - smooth(0.04, 0.3, y);
  const f = smooth(-0.04, 0.04, z);
  if (y >= 0.15) {
    const t = smooth(mid - 0.06, mid + 0.06, y);
    return [at + 1, (1 - t) * (1 - h), at + 2, t * (1 - h), at + 3, h * f, at + 4, h * (1 - f)];
  }
  const t = smooth(0.04, 0.14, y); // skirt → lower spine
  return [at, (1 - t) * (1 - h), at + 1, t * (1 - h), at + 3, h * f, at + 4, h * (1 - f)];
}

function jacket(spine: number, b: JacketBones): THREE.SkinnedMesh {
  const o = OUTFIT;
  const k = spine / REST_SPINE;
  const mid = spine * SPINE_CURL_AT;
  const rings = smoothRings(o.jacketRings.map(([y, w, f, b]): Ring => [y > 0 ? y * k : y, w, f, b]), 0.012);
  const look = jacketLook();
  const geometry = ringTube(rings, o.jacketSquare, JACKET_CIRC, 72, (_x, y, z) => jacketWeights(y, z, mid, 0), look.bump);
  const id = (): THREE.Matrix4 => new THREE.Matrix4();
  return skinned(geometry, cloth().jacket, [b.skirt, b.torso, b.chest, b.hems[0], b.hems[1]], [id(), id(), id(), id(), id()]);
}

/**
 * A sleeve, shoulder to wrist, one skinned tube on three bones: the upper back at the shoulder
 * (so the top of the sleeve stays part of the jacket as the arm lifts), the upper arm, the
 * forearm, blended either side of the elbow. Built hanging from shoulder `s` along `dir`; the
 * bones are posed each frame from the arm segments (`Outfit.pose`).
 */
function sleeve(s: THREE.Vector3, dir: THREE.Vector3, side: number, upper: number, fore: number, chestBone: THREE.Bone): { mesh: THREE.SkinnedMesh; upper: THREE.Bone; fore: THREE.Bone; unturn: THREE.Quaternion } {
  const o = OUTFIT;
  const rings: Ring[] = [];
  const ring = (at: number, r: number): void => {
    rings.push([at, r, r, r]);
  };
  // Shoulder cap, flat and low: it stays inside the jacket's dropped shoulder.
  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * (Math.PI / 2);
    ring(0.01 - 0.03 * Math.cos(a), o.sleeveTop * Math.sin(a) + 0.004);
  }
  ring(0.05, o.sleeveTop * 1.02);
  ring(upper * 0.5, o.sleeveTop * 0.96);
  for (let i = -3; i <= 3; i++) ring(upper + i * 0.03, o.elbow * (1.04 - 0.012 * Math.abs(i)));
  ring(upper + fore * 0.4, o.elbow * 0.98);
  // Loose down the forearm, bunching toward the wrist, open at the end over the glove.
  const end = fore * o.sleeveEnd;
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    ring(upper + fore * 0.5 + (end - fore * 0.5) * t, o.elbow + (o.cuff - o.elbow) * t + 0.005 * Math.sin(t * Math.PI * 3));
  }
  ring(upper + end - 0.006, o.cuff * 0.92); // turned in
  const t = sleeveMap(upper, upper + end, side);
  const fine = smoothRings(rings, 0.008);
  const geometry = ringTube(fine, 2, SLEEVE_CIRC, 36, (_x, y): Weights => {
    if (y < upper - 0.1) {
      const b = smooth(-0.04, 0.06, y);
      return [0, 1 - b, 1, b, 0, 0, 0, 0];
    }
    const b = smooth(upper - 0.07, upper + 0.07, y);
    return [1, 1 - b, 2, b, 0, 0, 0, 0];
  }, t.bump);
  bendFolds(geometry, upper, o.elbow, 0.04, fine.map((_, i): [number, number] => [i * 37, i * 37 + 36]));
  // Down the sleeve's own +Y onto `dir`, from the shoulder. The folds' offsets turn with it.
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  geometry.applyMatrix4(new THREE.Matrix4().compose(s, turn, new THREE.Vector3(1, 1, 1)));
  const turned = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(turn));
  for (const morph of [...(geometry.morphAttributes.position ?? []), ...(geometry.morphAttributes.normal ?? [])]) {
    if (morph instanceof THREE.BufferAttribute) morph.applyMatrix3(turned);
  }
  const upperBone = new THREE.Bone();
  const foreBone = new THREE.Bone();
  const elbowAt = s.clone().addScaledVector(dir, upper);
  const material = fabric(0xffffff, { map: t.map, normalMap: t.normal, flutter: true, sheen: 0.2 });
  const mesh = skinned(geometry, material, [chestBone, upperBone, foreBone], [
    new THREE.Matrix4(),
    new THREE.Matrix4().makeTranslation(-s.x, -s.y, -s.z),
    new THREE.Matrix4().makeTranslation(-elbowAt.x, -elbowAt.y, -elbowAt.z),
  ]);
  return { mesh, upper: upperBone, fore: foreBone, unturn: turn.clone().invert() };
}

const SKIRT_PIVOT = 0.02; // m up the spine from the hips: the waist the skirt hangs from

const HOOD_PIVOT = 1.12; // fraction of the spine up the back of the collar the hood swings from

/** A hood ring: [y, half-width Z, depth to the front −X, depth to the back +X, face opening in degrees either side of the front, centre offset toward +X]. */
type HoodRing = [number, number, number, number, number, number];

/** `smoothRings` for hood rings: the same Catmull-Rom, every column. */
function smoothHood(rings: readonly HoodRing[], step: number): HoodRing[] {
  const out: HoodRing[] = [];
  const at = (i: number): HoodRing => rings[Math.min(rings.length - 1, Math.max(0, i))] ?? [0, 0, 0, 0, 0, 0];
  for (let i = 0; i + 1 < rings.length; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const n = Math.max(1, Math.ceil(Math.abs(p2[0] - p1[0]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const c = (j: number): number => {
        const [a, b, c2, d] = [p0[j] ?? 0, p1[j] ?? 0, p2[j] ?? 0, p3[j] ?? 0];
        return 0.5 * (2 * b + (c2 - a) * t + (2 * a - 5 * b + 4 * c2 - d) * t * t + (3 * b - a - 3 * c2 + d) * t * t * t);
      };
      out.push([c(0), c(1), c(2), c(3), Math.max(0, c(4)), c(5)]);
    }
  }
  out.push(at(rings.length - 1));
  return out;
}

/**
 * A rigid cloth shell from hood rings, bottom up: each ring an ellipse round Y from one side of
 * its face opening, round the back, to the other. Where the opening is zero the ring closes.
 * `bend` pulls the sides toward −X by bend·z², to lie on a curved back. `ruck` moves each point
 * out from its ring (m, by height and angle from straight behind). Returns the opening's
 * edge, one side up and the other down, for a rolled rim.
 */
function shell(rings: readonly HoodRing[], around: number, bend: number, ruck?: (y: number, a: number) => number): { geometry: THREE.BufferGeometry; edge: THREE.Vector3[] } {
  const cols = around + 1;
  const pos: number[] = [];
  const uv: number[] = [];
  const left: THREE.Vector3[] = [];
  const right: THREE.Vector3[] = [];
  for (const [y, w, front, back, open, cx] of rings) {
    const span = Math.PI - (open * Math.PI) / 180; // 0 is straight behind (+X)
    for (let j = 0; j < cols; j++) {
      const a = -span + (2 * span * j) / around;
      const c = Math.cos(a);
      const d = ruck && w > 0 ? ruck(y, a) : 0; // m out from the ring: the cloth's folds
      const z = w * Math.sin(a) + d * Math.sin(a);
      const x = cx + (c < 0 ? front : back) * c - bend * z * z + d * c;
      pos.push(x, y, z);
      uv.push(((j / around) * 2 * span * (w + back)) / 2, y);
    }
    if (open > 0.5) {
      const i = pos.length - 3 * cols;
      left.push(new THREE.Vector3(pos[i] ?? 0, pos[i + 1] ?? 0, pos[i + 2] ?? 0));
      const k = pos.length - 3;
      right.push(new THREE.Vector3(pos[k] ?? 0, pos[k + 1] ?? 0, pos[k + 2] ?? 0));
    }
  }
  const index: number[] = [];
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * cols + j;
      index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); // wound to face out, as ringTube
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Closed rings meet themselves at the front: one normal there, as joinSeam.
  const n = geometry.getAttribute('normal');
  const v = new THREE.Vector3();
  rings.forEach((r, i) => {
    if (r[4] > 0.5) return;
    const a = i * cols;
    const b = a + cols - 1;
    v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  });
  return { geometry, edge: [...left, ...right.reverse()] };
}

/**
 * The hood up, in the head's frame: roomy enough to go over a helmet, its opening framing the
 * goggles and gaiter from the brow down, its neck tucked into the collar. The strap runs under it.
 */
const HOOD_UP: HoodRing[] = [
  [-0.16, 0.098, 0.088, 0.094, 40, 0], // inside the collar
  [-0.11, 0.102, 0.092, 0.098, 40, 0],
  [-0.068, 0.108, 0.098, 0.115, 42, 0], // inside the storm collar
  [-0.035, 0.126, 0.114, 0.15, 50, 0.004], // the back comes out over the collar
  [0, 0.142, 0.13, 0.168, 62, 0.01],
  [0.035, 0.149, 0.138, 0.176, 68, 0.014], // widest, beside the lens
  [0.07, 0.148, 0.14, 0.18, 62, 0.018],
  [0.09, 0.143, 0.138, 0.178, 40, 0.02], // brow, over the goggle frame
  [0.115, 0.134, 0.13, 0.168, 0, 0.022],
  [0.145, 0.112, 0.11, 0.148, 0, 0.024],
  [0.172, 0.074, 0.075, 0.108, 0, 0.026],
  [0.188, 0.032, 0.034, 0.045, 0, 0.026],
  [0.193, 0, 0, 0, 0, 0.026],
];
/**
 * Where the hood up meets the back, in the hips-up frame on the upper back: from under the yoke,
 * over the back of the collar and the sides of the neck, up inside the hood's own neck. On the
 * chest rather than the head, so the head turns inside it and the hood still slopes onto the back.
 */
const HOOD_DRAPE: HoodRing[] = [
  [0.5, 0.19, 0.1, 0.14, 110, 0], // inside the jacket's back
  [0.535, 0.19, 0.1, 0.14, 100, 0], // its edges still inside, behind the shoulders
  [0.57, 0.15, 0.092, 0.122, 40, 0], // sloping in over the collar's back, never proud of it
  [0.6, 0.124, 0.088, 0.108, 0, 0], // closed round the neck, the front inside the gaiter
  [0.635, 0.112, 0.086, 0.102, 0, 0],
  [0.67, 0.106, 0.084, 0.098, 0, 0], // inside the hood
];
/**
 * The storm collar, from your reference: a funnel standing up from the shoulders round the chin
 * to just under the nose. On the upper back, so the head turns inside it; round enough that the
 * face clears it at any turn. Heights from the head's centre.
 */
const STORM_COLLAR: HoodRing[] = [
  [-0.125, 0.15, 0.112, 0.118, 0, 0], // inside the jacket's shoulders
  [-0.1, 0.133, 0.121, 0.12, 0, 0],
  [-0.06, 0.13, 0.128, 0.124, 0, 0],
  [-0.025, 0.132, 0.133, 0.127, 0, 0],
  [-0.012, 0.134, 0.135, 0.128, 0, 0], // its top, under the nose
  [-0.017, 0.127, 0.128, 0.121, 0, 0], // turned in
];
function stormCollar(head: number): THREE.Mesh {
  const rings = STORM_COLLAR.map(([y, ...r]): HoodRing => [head + y, ...r]);
  // Zipped up it stands, but it is cloth: a few soft rolls round it.
  const ruck = (y: number, a: number): number => 0.003 * Math.sin((y - head) * 150 + 1.3 * Math.sin(2 * a) + 0.7 * Math.sin(3 * a + 1));
  return new THREE.Mesh(shell(smoothHood(rings, 0.006), 48, 0, ruck).geometry, cloth().hood);
}

const ramp = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * What makes the hood cloth and not a helmet. It billows where it comes out over the collar
 * and gathers there in rolls, deepest at the back of the neck; above, the gather pulls it into
 * soft drapes up the back of the head that fade out over the crown, which the head holds taut.
 * `a` is the angle from straight behind.
 */
function hoodRuck(y: number, a: number): number {
  const behind = 0.5 + 0.5 * Math.cos(a);
  const gather = ramp((y + 0.05) / 0.03) * ramp((0.075 - y) / 0.05);
  const rolls = Math.sin(y * 165 + 1.2 * Math.sin(2 * a) + 0.7 * Math.sin(5 * a + 0.5));
  const drape = ramp((y - 0.01) / 0.05) * ramp((0.165 - y) / 0.09);
  const pulls = Math.sin(7 * a + 16 * y + 0.8 * Math.sin(3 * a));
  return (0.0065 * gather * rolls + 0.004 * drape * pulls) * (0.35 + 0.65 * behind);
}
const HOOD_RIM = 0.012; // m, the turned edge round the face opening

/** A shell, with its opening's edge rolled unless `rim` is false. */
function rimmed(rings: readonly HoodRing[], around: number, bend: number, rim = true, brim = 0, ruck?: (y: number, a: number) => number): THREE.Group {
  const material = cloth().hood;
  const g = new THREE.Group();
  const s = shell(smoothHood(rings, ruck ? 0.006 : 0.01), around, bend, ruck);
  g.add(new THREE.Mesh(s.geometry, material));
  if (rim && s.edge.length > 1) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(s.edge), 64, HOOD_RIM, 8, false), material));
  if (brim > 0 && s.edge.length > 1) g.add(visor(s.edge, brim, material));
  if (brim > 0) for (const side of [1, -1]) g.add(hoodSeam(rings, side * HOOD_PANEL, ruck));
  return g;
}

/**
 * A seam of the hood's centre panel, from your reference: from the brow over the crown and down
 * the back to the collar, `z` m off the centre line, standing just proud of the shell.
 */
const HOOD_PANEL = 0.04; // m half-width of the centre panel
function hoodSeam(rings: readonly HoodRing[], z: number, ruck?: (y: number, a: number) => number): THREE.Mesh {
  const fine = smoothHood(rings, 0.005);
  const front: THREE.Vector3[] = [];
  const back: THREE.Vector3[] = [];
  for (const [y, w, f, b, open, cx] of fine) {
    if (w < Math.abs(z) + 0.004 || y < -0.02) continue;
    const c = Math.sqrt(1 - (z / w) ** 2);
    // Riding the cloth's folds, as the shell under it does (`a` from straight behind).
    const a = Math.asin(z / w);
    const out = (at: number): number => 0.002 + (ruck ? ruck(y, at) : 0);
    back.push(new THREE.Vector3(cx + (b + out(a)) * c, y, z));
    // The front of a ring is only cloth above the face opening.
    if (open < 0.5) front.push(new THREE.Vector3(cx - (f + out(Math.PI - a)) * c, y, z));
  }
  const path = [...front, ...back.reverse()];
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 64, 0.0028, 6, false), cloth().hoodSeam);
}

/** A drawcord through `points`, with a cord lock at its end. */
function drawcord(points: THREE.Vector3[]): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.003, 6, false), cloth().cord));
  const end = points[points.length - 1] ?? new THREE.Vector3();
  const lock = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0075, 0.022, 10), cloth().toggle);
  lock.position.copy(end).add(new THREE.Vector3(0, -0.008, 0));
  g.add(lock);
  return g;
}

/**
 * A point on the jacket's rest surface, from the built geometry: on the front (−X) nearest
 * (y, z), or (`side`) the widest point toward the sign of `z` within 1 cm of height `y`.
 */
function coatAt(coat: THREE.BufferGeometry, y: number, z: number, side: 'front' | 'side'): THREE.Vector3 {
  const p = coat.getAttribute('position');
  const v = new THREE.Vector3();
  const best = new THREE.Vector3();
  let d = Infinity;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    if (side === 'front' ? v.x > 0 : Math.abs(v.y - y) > 0.01) continue;
    const e = side === 'front' ? (v.y - y) ** 2 + (v.z - z) ** 2 : -v.z * Math.sign(z);
    if (e < d) {
      d = e;
      best.copy(v);
    }
  }
  return best;
}

/**
 * Trims from the jacket reference, rigid on the bones they move with: the hood's drawcords out
 * of the collar front and the zip's puller (upper back), the hem's cord locks at each hip (its side's hem bone).
 */
function coatTrims(coat: THREE.BufferGeometry, spine: number, head: number, upper: THREE.Object3D, hems: readonly THREE.Object3D[]): THREE.Object3D[] {
  const k = spine / REST_SPINE;
  const out = new THREE.Vector3(-1, 0, 0);
  const pieces: THREE.Object3D[] = [];
  for (const side of [1, -1]) {
    // Out of the storm collar's front either side of the zip, down over it and the yoke.
    const pts = [
      new THREE.Vector3(-0.124, head - 0.03, side * 0.055),
      new THREE.Vector3(-0.137, head - 0.065, side * 0.058),
      ...[0.555, 0.53].map((y) => coatAt(coat, y * k, side * 0.064, 'front').addScaledVector(out, 0.011)),
    ];
    const cord = drawcord(pts);
    upper.add(cord);
    pieces.push(cord);
    // A short loop out of the hem's side, its lock hanging below.
    const at = coatAt(coat, -0.02, side, 'side');
    const hem = drawcord([at.clone().add(new THREE.Vector3(0, 0, side * 0.004)), at.clone().add(new THREE.Vector3(-0.004, -0.02, side * 0.012)), at.clone().add(new THREE.Vector3(-0.006, -0.04, side * 0.014))]);
    hems[side > 0 ? 0 : 1]?.add(hem); // the hem bone that side's band is skinned to
    pieces.push(hem);
  }
  // The zip up the storm collar's front, and its puller hanging from the top.
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.1, 0.007), cloth().toggle);
  zip.position.set(-0.134, head - 0.065, 0);
  zip.rotation.z = 0.12; // the collar flares a little toward its top
  upper.add(zip);
  pieces.push(zip);
  const puller = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.034, 0.011), cloth().toggle);
  puller.position.set(-0.14, head - 0.035, 0);
  upper.add(puller);
  pieces.push(puller);
  return pieces;
}

/**
 * The hood's stiffened brim, from your reference: a peak standing out from the top of the face
 * opening, `length` m at the brow and none where the opening turns down the sides.
 */
const BRIM_FROM = 0.04; // m above the head's centre where the brim starts, each side
const BRIM_FULL = 0.085; // m where it has its full length
const BRIM_DROOP = 0.25; // of its length, how far the peak tips down
function visor(edge: readonly THREE.Vector3[], length: number, material: THREE.Material): THREE.Group {
  const top = edge.filter((p) => p.y > BRIM_FROM);
  const out = top.map((p) => {
    const d = new THREE.Vector3(p.x, 0, p.z).normalize();
    // A peak: full over the brow, none by the time the opening turns down the sides.
    const k = smooth(BRIM_FROM, BRIM_FULL, p.y) * smooth(0.55, 0.95, -d.x) * length;
    return p.clone().addScaledVector(d, k).add(new THREE.Vector3(0, -k * BRIM_DROOP, 0));
  });
  const pos: number[] = [];
  for (let i = 0; i < top.length; i++) {
    const a = top[i];
    const b = out[i];
    if (a && b) pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
  const index: number[] = [];
  for (let i = 0; i + 1 < top.length; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geometry, material));
  // Its bound front edge.
  if (out.length > 1) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(out), 48, HOOD_RIM * 0.6, 6, false), material));
  return g;
}

/**
 * The hood down, in the hips-up frame: a soft pouch lying on the upper back, widest under the
 * collar and tapering to a rounded point between the shoulder blades, and a thick rim round the
 * back and sides of the collar where its opening has folded over. Its rings run down the back:
 * "front" is toward the body.
 */
const HOOD_DOWN: HoodRing[] = [
  [0.34, 0.01, 0.008, 0.006, 0, 0.172], // the point
  [0.37, 0.055, 0.016, 0.016, 0, 0.176],
  [0.42, 0.095, 0.02, 0.024, 0, 0.18],
  [0.48, 0.125, 0.022, 0.03, 0, 0.18],
  [0.54, 0.135, 0.024, 0.034, 0, 0.17],
  [0.585, 0.12, 0.026, 0.03, 0, 0.156],
  [0.61, 0.07, 0.02, 0.018, 0, 0.14], // under the rim
];

function hoodDown(spine: number, pivot: THREE.Vector3): THREE.Group {
  const k = spine / REST_SPINE;
  const material = cloth().hood;
  const g = new THREE.Group();
  const rings = HOOD_DOWN.map(([y, ...r]): HoodRing => [y * k, ...r]);
  g.add(new THREE.Mesh(shell(smoothHood(rings, 0.01), 32, 0.9).geometry, material));
  // The rim: round the collar from one side of the neck, behind it, to the other, dropping a
  // little toward its ends where it runs into the zip.
  const path: THREE.Vector3[] = [];
  const ends = (100 * Math.PI) / 180;
  for (let i = 0; i <= 16; i++) {
    const a = -ends + (2 * ends * i) / 16; // 0 is straight behind (+X)
    const side = Math.abs(a) / ends;
    path.push(new THREE.Vector3(0.128 * Math.cos(a), (0.6 - 0.025 * side * side) * k, 0.136 * Math.sin(a)));
  }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 48, 0.026, 12, false), material));
  for (const end of [path[0], path[path.length - 1]]) {
    if (end) g.add(blob(material, end.x, end.y, end.z, 0.026, 0.026, 0.026));
  }
  g.position.set(-pivot.x, -pivot.y, -pivot.z);
  const wrap = new THREE.Group();
  wrap.add(g);
  return wrap;
}

/**
 * Goggles pushed up on the beanie: a wide strap with dark edges right round the head, and a
 * cylindrical lens in a white frame wrapped round the front (−X). Built round the head's
 * axis, then tipped back as one piece.
 */
/** Jacket map frame: UV u in metres round a `JACKET_CIRC` circumference, v in metres up from the hem. */
const JACKET_CIRC = 1.6;
const JACKET_V: [number, number] = [-0.04, 0.62];
const SLEEVE_CIRC = 0.5;
const SLEEVE_V: [number, number] = [-0.03, 0.7];

type Frame = { circ: number; v: [number, number]; px: number };

/** A canvas over a tube's UVs: `draw` paints in metres, u round and v up. */
function paint(f: Frame, draw: (g: CanvasRenderingContext2D, m: number) => void): HTMLCanvasElement {
  const [v0, v1] = f.v;
  const c = document.createElement('canvas');
  c.width = Math.round(f.circ * f.px);
  c.height = Math.round((v1 - v0) * f.px);
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  g.setTransform(f.px, 0, 0, -f.px, 0, v1 * f.px); // metres, v up: canvas y runs down from v1
  draw(g, 1 / f.px);
  return c;
}

/** A painted canvas as a texture laid over the tube's metre UVs. */
function tubeTexture(c: HTMLCanvasElement, f: Frame, colour: boolean): THREE.CanvasTexture {
  const [v0, v1] = f.v;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(1 / f.circ, 1 / (v1 - v0));
  t.offset.set(0, -v0 / (v1 - v0));
  t.anisotropy = 4;
  return t;
}

/** A fold: a ridge (h > 0) or a valley (h < 0) along a line, `w` m wide. */
type Fold = { pts: [number, number][]; w: number; h: number };

/** A fold height field over a tube's UVs: −1 deepest valley … 0 flat … 1 highest ridge, row 0 at v1. */
type Field = { data: Float32Array; W: number; H: number };

/**
 * Structural folds — the drape under the arms, bunching above a hem, compression at an elbow —
 * as a height field over the tube's UVs, and the normals it implies. This is the code-side
 * stand-in for the sculpted fold bake a garment gets in production.
 *
 * Built in floats, not on a canvas: an 8-bit height map steps every 1/255, and normals taken
 * from it show each step as a contour line across the cloth. Each fold is a soft ridge (a
 * stroke `w` wide blurred by `blur`, as a Gaussian of the same area) along its polyline;
 * overlapping folds add and roll off toward ±1.
 */
function foldMaps(f: Frame, folds: readonly Fold[], blur: number): { height: Field; normal: THREE.CanvasTexture } {
  const [, v1] = f.v;
  const W = Math.round(f.circ * f.px);
  const H = Math.round((f.v[1] - f.v[0]) * f.px);
  const sum = new Float32Array(W * H);
  for (const fold of folds) {
    const s = Math.sqrt((fold.w * fold.w) / 12 + blur * blur);
    const amp = (fold.h * fold.w) / (s * Math.sqrt(2 * Math.PI));
    const reach = 3 * s;
    for (const shift of [-f.circ, 0, f.circ]) {
      const pts = fold.pts.map(([u, v]): [number, number] => [u + shift, v]);
      let u0 = Infinity, u1 = -Infinity, va = Infinity, vb = -Infinity;
      for (const [u, v] of pts) {
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); va = Math.min(va, v); vb = Math.max(vb, v);
      }
      const x0 = Math.max(0, Math.floor((u0 - reach) * f.px));
      const x1 = Math.min(W - 1, Math.ceil((u1 + reach) * f.px));
      const y0 = Math.max(0, Math.floor((v1 - vb - reach) * f.px));
      const y1 = Math.min(H - 1, Math.ceil((v1 - va + reach) * f.px));
      for (let y = y0; y <= y1; y++) {
        const v = v1 - (y + 0.5) / f.px;
        for (let x = x0; x <= x1; x++) {
          const u = (x + 0.5) / f.px;
          let d2 = Infinity;
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i];
            const b = pts[Math.min(i + 1, pts.length - 1)];
            if (!a || !b) continue;
            const dx = b[0] - a[0], dy = b[1] - a[1];
            const len2 = dx * dx + dy * dy;
            const t = len2 > 0 ? Math.min(1, Math.max(0, ((u - a[0]) * dx + (v - a[1]) * dy) / len2)) : 0;
            const ex = u - a[0] - t * dx, ey = v - a[1] - t * dy;
            d2 = Math.min(d2, ex * ex + ey * ey);
          }
          const k = y * W + x;
          if (d2 < reach * reach) sum[k] = (sum[k] ?? 0) + amp * Math.exp(-d2 / (2 * s * s));
        }
      }
    }
  }
  for (let i = 0; i < sum.length; i++) sum[i] = Math.tanh(sum[i] ?? 0);
  const height: Field = { data: sum, W, H };

  const at = (x: number, y: number): number => sum[Math.min(H - 1, Math.max(0, y)) * W + ((x + W) % W)] ?? 0;
  const normal = document.createElement('canvas');
  normal.width = W;
  normal.height = H;
  const ng = normal.getContext('2d');
  if (!ng) throw new Error('2d canvas unavailable');
  const out = ng.createImageData(W, H);
  // Height per pixel to tilt, independent of resolution; the 0.5 keeps the strength the
  // canvas version had, whose heights ran 0 … 1 rather than −1 … 1.
  const slope = FOLD_SLOPE * f.px * 0.01 * 0.5;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const nx = -(at(x + 1, y) - at(x - 1, y)) * slope;
      const ny = (at(x, y + 1) - at(x, y - 1)) * slope; // rows run down, v up
      const len = Math.sqrt(nx * nx + ny * ny + 1);
      const k = (y * W + x) * 4;
      out.data[k] = (nx / len) * 127.5 + 127.5;
      out.data[k + 1] = (ny / len) * 127.5 + 127.5;
      out.data[k + 2] = (1 / len) * 127.5 + 127.5;
      out.data[k + 3] = 255;
    }
  }
  ng.putImageData(out, 0, 0);
  return { height, normal: tubeTexture(normal, f, false) };
}

const FOLD_SLOPE = 1.8; // normal tilt per unit of fold height per cm: the crisp part, on top of the relief
const CAVITY = 0.18; // how far a fold's valley darkens the cloth: painted occlusion
const FOLD_RELIEF = 0.03; // m the shape moves out per unit of fold height (−1 deepest valley … 1 highest ridge)

/** The fold height at a tube's UV, −1 … 1, 0 flat: bilinear over the field. */
function heightAt(height: Field, f: Frame): (u: number, v: number) => number {
  const { data, W, H } = height;
  const at = (x: number, y: number): number => data[Math.min(H - 1, Math.max(0, y)) * W + (((x % W) + W) % W)] ?? 0;
  return (u, v) => {
    const x = u * f.px - 0.5;
    const y = (f.v[1] - v) * f.px - 0.5;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const top = at(i, j) * (1 - fx) + at(i + 1, j) * fx;
    const bottom = at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

/** Darken a painted colour canvas where the fold height dips below flat. */
function cavity(colour: HTMLCanvasElement, height: Field): void {
  const g = colour.getContext('2d');
  if (!g || colour.width !== height.W || colour.height !== height.H) return;
  const c = g.getImageData(0, 0, colour.width, colour.height);
  for (let i = 0; i < height.data.length; i++) {
    const k = 1 - CAVITY * Math.max(0, -(height.data[i] ?? 0)); // 0 flat or ridge, 1 deepest valley
    c.data[i * 4] = (c.data[i * 4] ?? 0) * k;
    c.data[i * 4 + 1] = (c.data[i * 4 + 1] ?? 0) * k;
    c.data[i * 4 + 2] = (c.data[i * 4 + 2] ?? 0) * k;
  }
  g.putImageData(c, 0, 0);
}

/** A fold line with a valley either side, so it reads as a crease and not a bump. */
function crease(out: Fold[], pts: [number, number][], w: number, h: number): void {
  out.push({ pts, w, h });
  for (const s of [-1, 1]) {
    out.push({ pts: pts.map(([u, v]) => [u + s * w, v]), w, h: -h * 0.5 });
  }
}

/** The jacket's folds: drapes from each armpit, from the shoulder blades and off the chest; bunching above the hem. */
function jacketFolds(): Fold[] {
  const C = JACKET_CIRC;
  const out: Fold[] = [];
  const rnd = lcg(21);
  for (const side of [C / 4, (3 * C) / 4]) {
    for (const k of [-1.6, 0, 1.6]) {
      const len = 0.18 + 0.08 * rnd();
      crease(out, [[side + k * 0.012, 0.45], [side + k * 0.05 + 0.01, 0.45 - len * 0.5], [side + k * 0.075, 0.45 - len]], 0.045, 0.4);
    }
  }
  // Off the shoulder blades and the chest, long and soft.
  for (const u of [0.14, C - 0.14]) crease(out, [[u, 0.4], [u + 0.01 * rnd(), 0.2], [u + 0.02, 0.06]], 0.06, 0.18);
  for (const s of [-1, 1]) crease(out, [[C / 2 + s * 0.09, 0.32], [C / 2 + s * 0.11, 0.16], [C / 2 + s * 0.11, 0.06]], 0.05, 0.18);
  // Gathers where the drawcord pulls the band in: short pleats standing up from it, all round.
  for (let i = 0; i < 22; i++) {
    const u = (i / 22) * C + 0.02 * rnd();
    crease(out, [[u, 0.02], [u + 0.01 * (rnd() - 0.5), 0.06 + 0.03 * rnd()]], 0.022, 0.4);
  }
  // The band itself: a few soft rucks round it.
  for (let i = 0; i < 12; i++) {
    const u = (i / 12) * C + 0.04 * rnd();
    crease(out, [[u, -0.025], [u + 0.005, 0.008]], 0.018, 0.25);
  }
  return out;
}

/** A sleeve's folds: compression rings round the elbow, drapes off the armpit, twist down the forearm. */
function sleeveFolds(upper: number, end: number): Fold[] {
  const C = SLEEVE_CIRC;
  const out: Fold[] = [];
  const rnd = lcg(7);
  for (let i = -2; i <= 2; i++) {
    const v = upper + i * 0.035 + 0.01 * rnd();
    crease(out, [[0.05, v], [C / 4, v - 0.015], [C / 2 - 0.05, v]], 0.022, 0.45);
  }
  for (const k of [-1, 1]) crease(out, [[C / 2 + k * 0.04, 0.03], [C / 2 + k * 0.07, 0.17]], 0.035, 0.3);
  for (let i = 0; i < 4; i++) {
    const v = upper + 0.12 + i * 0.045;
    if (v > end - 0.06) break;
    crease(out, [[0.05 + 0.1 * rnd(), v], [0.3, v - 0.04]], 0.025, 0.3);
  }
  return out;
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
const shade = (c: number, k: number): string => `#${new THREE.Color(c).multiplyScalar(k).getHexString()}`;

/**
 * What makes the shell read as a jacket rather than a sack: a centre-front zip on a placket,
 * a yoke seam across the shoulders, side seams, a chest pocket zip, hand-warmer welts, a hem
 * band and a collar band. Round the tube, u = 0 is the centre back (+X) and the centre front
 * is half way (−X); the front leg's side (+Z) comes first.
 */
type Look = { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; bump: (u: number, v: number) => number };

function jacketMap(): Look {
  const o = OUTFIT;
  const C = JACKET_CIRC;
  const front = C / 2;
  const f: Frame = { circ: C, v: JACKET_V, px: 640 };
  const colour = paint(f, (g, px) => {
    const [v0, v1] = JACKET_V;
    const line = (color: string, width: number, pts: [number, number][]): void => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      pts.forEach(([u, v], i) => (i === 0 ? g.moveTo(u, v) : g.lineTo(u, v)));
      g.stroke();
    };
    const fill = (color: string, pts: [number, number][]): void => {
      g.fillStyle = color;
      g.beginPath();
      pts.forEach(([u, v], i) => (i === 0 ? g.moveTo(u, v) : g.lineTo(u, v)));
      g.closePath();
      g.fill();
    };
    const seam = shade(o.jacket, 0.62);
    const yokeSeam = shade(o.yoke, 0.6);
    g.fillStyle = hex(o.jacket);
    g.fillRect(0, v0, C, v1 - v0);
    // The yoke: low across the back, dropping round under the arms, level across the chest and
    // stepped up beside the zip to the collar, so the stone front reaches the chin.
    const zipTab = 0.075;
    const yoke: [number, number][] = [
      [0, 0.47], [0.2, 0.455], [C / 4, 0.4], [front - 0.2, 0.425], [front - zipTab, 0.44], [front - zipTab, 0.585],
      [front + zipTab, 0.585], [front + zipTab, 0.44], [front + 0.2, 0.425], [(3 * C) / 4, 0.4], [C - 0.2, 0.455], [C, 0.47],
    ];
    fill(hex(o.yoke), [...yoke, [C, v1], [0, v1]]);
    line(yokeSeam, 2.5 * px, yoke);
    // Collar band in the yoke colour, the hem band a touch darker stone; a seam along each.
    g.fillStyle = shade(o.yoke, 0.9);
    g.fillRect(0, 0.585, C, v1 - 0.585);
    line(yokeSeam, 2 * px, [[0, 0.585], [C, 0.585]]);
    g.fillStyle = shade(o.jacket, 0.88);
    g.fillRect(0, v0, C, 0.016 - v0);
    line(seam, 2 * px, [[0, 0.016], [C, 0.016]]);
    // Side seams, under the arms, up to the yoke.
    for (const u of [C / 4, (3 * C) / 4]) line(seam, 2 * px, [[u, v0], [u, 0.4]]);
    // The zip: stone tape the whole way up, through the collar.
    line(shade(o.jacket, 0.8), 5 * px, [[front, v0], [front, v1]]);
    line(shade(o.jacket, 0.5), 1.2 * px, [[front, v0], [front, v1]]);
    // Chest pocket on the front leg's side: a near-vertical zip under the yoke, and a big
    // angled flap below it.
    line(shade(o.jacket, 0.78), 4 * px, [[front - 0.1, 0.43], [front - 0.115, 0.26]]);
    line(shade(o.jacket, 0.45), 1.2 * px, [[front - 0.1, 0.43], [front - 0.115, 0.26]]);
    const flap: [number, number][] = [[front - 0.035, 0.255], [front - 0.19, 0.255], [front - 0.19, 0.19], [front - 0.12, 0.165], [front - 0.035, 0.19]];
    fill(shade(o.jacket, 0.95), flap);
    line(seam, 2 * px, [...flap, flap[0] ?? [0, 0]]);
    // Under the arms, where the sleeves hang against the body.
    for (const u of [C / 4, (3 * C) / 4]) shadePatch(g, u, 0.34, 0.13, 0.17, 0.75);
  });
  const folds = foldMaps(f, jacketFolds(), 0.022);
  cavity(colour, folds.height);
  return { map: tubeTexture(colour, f, true), normal: folds.normal, bump: heightAt(folds.height, f) };
}

/** The jacket's painted maps, built once: its material and its shape both read them. */
const jacketLook = (() => {
  let made: Look | null = null;
  return (): Look => (made ??= jacketMap());
})();

/**
 * Sleeve, from your reference: burgundy, with a stone panel down the underside of the arm from
 * the armpit (where it meets the body's stone side) to a stone cuff `len` m down it. The
 * underside is three quarters of the way round on the back arm and a quarter on the front arm
 * (`side` +1), the sleeve being turned from hanging up to hanging down.
 */
function sleeveMap(upper: number, len: number, side: number): Look {
  const o = OUTFIT;
  const C = SLEEVE_CIRC;
  const f: Frame = { circ: C, v: SLEEVE_V, px: 640 };
  const colour = paint(f, (g, px) => {
    const [v0, v1] = SLEEVE_V;
    const seam = shade(o.yoke, 0.6);
    g.fillStyle = hex(o.yoke);
    g.fillRect(0, v0, C, v1 - v0);
    const stroke = (color: string, width: number, pts: [number, number][]): void => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      pts.forEach(([u, v], i) => (i === 0 ? g.moveTo(u, v) : g.lineTo(u, v)));
      g.stroke();
    };
    // Underarm panel: widest at the armpit, narrowing to the cuff.
    const mid = C * (side > 0 ? 0.25 : 0.75);
    const top = 0.075; // m half-width at the armpit
    const low = 0.035; // m half-width at the cuff
    const panel: [number, number][] = [[mid - top, v0], [mid + top, v0], [mid + low, len - 0.05], [mid - low, len - 0.05]];
    g.fillStyle = hex(o.jacket);
    g.beginPath();
    panel.forEach(([u, v], i) => (i === 0 ? g.moveTo(u, v) : g.lineTo(u, v)));
    g.closePath();
    g.fill();
    stroke(seam, 2 * px, [[mid - top, v0], [mid - low, len - 0.05]]);
    stroke(seam, 2 * px, [[mid + top, v0], [mid + low, len - 0.05]]);
    // Stone cuff, and its adjuster tab on the outside.
    g.fillStyle = hex(o.jacket);
    g.fillRect(0, len - 0.05, C, 0.06);
    stroke(shade(o.jacket, 0.62), 2 * px, [[0, len - 0.05], [C, len - 0.05]]);
    const out = C * (side > 0 ? 0.75 : 0.25);
    g.fillStyle = shade(o.jacket, 0.9);
    g.fillRect(out - 0.03, len - 0.04, 0.06, 0.035);
    stroke(shade(o.jacket, 0.6), 1.5 * px, [[out - 0.03, len - 0.04], [out + 0.03, len - 0.04], [out + 0.03, len - 0.005], [out - 0.03, len - 0.005], [out - 0.03, len - 0.04]]);
    // The armpit: the inside of the sleeve where it lies against the body.
    for (const w of [-C, 0, C]) shadePatch(g, out + C / 2 + w, 0.05, C / 4, 0.17, 0.8);
  });
  const folds = foldMaps(f, sleeveFolds(upper, len), 0.014);
  cavity(colour, folds.height);
  return { map: tubeTexture(colour, f, true), normal: folds.normal, bump: heightAt(folds.height, f) };
}

/**
 * Pant maps, from your reference. Leg UVs: u in metres round `LEG_CIRC`, v in metres down from
 * the hip (knee at `thighLen`). The front of the thigh is at 3/8 of the way round on the front
 * leg (`side` +1) and 7/8 on the back leg; the outside lies toward lower u on the front leg and
 * higher u on the back one.
 */
const LEG_CIRC = 0.8;
const LEG_V: [number, number] = [-0.1, 0.9];
/**
 * Painted occlusion: how dark cloth gets where another piece sits over or against it — under
 * the jacket's hem, between the thighs, in the armpit. The shadow map is too coarse and too
 * hard for these, and without them the pieces read as assembled rather than worn.
 */
const OCCLUSION = 0.42;

/** A soft dark patch centred on (u, v), `ru` by `rv` m, darkest in the middle. */
function shadePatch(g: CanvasRenderingContext2D, u: number, v: number, ru: number, rv: number, strength: number): void {
  g.save();
  g.translate(u, v);
  g.scale(ru, rv);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  grad.addColorStop(0, `rgba(0,0,0,${OCCLUSION * strength})`);
  grad.addColorStop(0.45, `rgba(0,0,0,${OCCLUSION * strength * 0.6})`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

/** A dark band right round a tube, darkest at `from` and gone by `to` (m up the piece). */
function shadeBand(g: CanvasRenderingContext2D, circ: number, from: number, to: number, strength: number, end: number): void {
  const grad = g.createLinearGradient(0, from, 0, to);
  grad.addColorStop(0, `rgba(0,0,0,${OCCLUSION * strength})`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, Math.min(end, to), circ, Math.abs(to - end));
}

/** Cuff UVs: u in metres round `CUFF_CIRC` from +Z, back (+X) a quarter round; v in metres up from the ankle. */
const CUFF_CIRC = 0.86;
const CUFF_V: [number, number] = [-0.01, 0.24];

type Pen = { line(color: string, width: number, pts: [number, number][]): void; fill(color: string, pts: [number, number][]): void };
function pen(g: CanvasRenderingContext2D): Pen {
  const path = (pts: [number, number][]): void => {
    g.beginPath();
    pts.forEach(([u, v], i) => (i === 0 ? g.moveTo(u, v) : g.lineTo(u, v)));
  };
  return {
    line(color, width, pts) {
      g.strokeStyle = color;
      g.lineWidth = width;
      path(pts);
      g.stroke();
    },
    fill(color, pts) {
      g.fillStyle = color;
      path(pts);
      g.closePath();
      g.fill();
    },
  };
}

function legLook(thighLen: number, side: number): THREE.Material {
  const o = OUTFIT;
  const C = LEG_CIRC;
  const f: Frame = { circ: C, v: LEG_V, px: 512 };
  const front = C * (side > 0 ? 0.375 : 0.875);
  const out = side > 0 ? -1 : 1; // toward the outside of the leg, in u
  const k = thighLen;
  const colour = paint(f, (g, px) => {
    const [v0, v1] = LEG_V;
    const seam = shade(o.pants, 0.6);
    g.fillStyle = hex(o.pants);
    g.fillRect(0, v0, C, v1 - v0);
    // Drawn once and again a turn either way, so anything crossing u = 0 wraps.
    for (const w of [-C, 0, C]) {
      const F = front + w;
      const at = (du: number, v: number): [number, number] => [F + out * du, v];
      const { line, fill } = pen(g);
      // Out- and inseams.
      line(seam, 2 * px, [at(C / 4, v0), at(C / 4, v1)]);
      line(seam, 2 * px, [at(-C / 4, v0), at(-C / 4, v1)]);
      // Cargo pocket: a panel on the front of the thigh, its big zip angled down its inner edge.
      const pocket: [number, number][] = [at(0.07, 0.08), at(0.035, 0.29), at(0.1, 0.285), at(0.19, 0.26), at(0.19, 0.08)];
      fill(shade(o.pants, 0.88), pocket);
      line(seam, 2 * px, [...pocket.slice(1), at(0.19, 0.08)]);
      line(shade(o.pants, 0.55), 9 * px, [at(0.07, 0.075), at(0.035, 0.285)]); // zip tape
      line(shade(o.pants, 0.25), 2.5 * px, [at(0.07, 0.075), at(0.035, 0.285)]); // teeth
      fill(shade(o.pants, 0.3), [at(0.03, 0.272), at(0.044, 0.272), at(0.044, 0.3), at(0.03, 0.3)]); // puller
      // Bellows cargo pocket on the side of the thigh, just behind the outseam, under a flap with
      // two snaps.
      const cargo: [number, number][] = [at(0.2, 0.15), at(0.33, 0.15), at(0.33, 0.32), at(0.2, 0.32)];
      fill(shade(o.pants, 0.9), cargo);
      line(seam, 2 * px, [...cargo, at(0.2, 0.15)]);
      line(shade(o.pants, 0.7), 1.5 * px, [at(0.205, 0.31), at(0.325, 0.31)]); // the bellows' fold at its foot
      const cargoFlap: [number, number][] = [at(0.195, 0.14), at(0.335, 0.14), at(0.335, 0.2), at(0.195, 0.2)];
      fill(shade(o.pants, 1.04), cargoFlap);
      line(shade(o.pants, 0.4), 3 * px, [at(0.195, 0.202), at(0.335, 0.202)]); // its shadow
      line(seam, 1.5 * px, [at(0.195, 0.14), at(0.195, 0.2), at(0.335, 0.2), at(0.335, 0.14)]);
      for (const du of [0.23, 0.3]) fill(shade(o.pants, 0.45), [at(du - 0.006, 0.182), at(du + 0.006, 0.182), at(du + 0.006, 0.192), at(du - 0.006, 0.192)]);
      // Hip yoke seam above it, dropping toward the outside.
      line(seam, 2 * px, [at(-C / 4, 0.05), at(0, 0.06), at(C / 4, 0.09)]);
      // Articulated knee: curved seams above and below the kneecap, rising to the sides, and a
      // dart off each.
      line(seam, 2 * px, [at(-0.18, k - 0.11), at(-0.08, k - 0.07), at(0, k - 0.06), at(0.08, k - 0.07), at(0.18, k - 0.11)]);
      line(seam, 2 * px, [at(-0.18, k + 0.02), at(-0.08, k + 0.07), at(0, k + 0.08), at(0.08, k + 0.07), at(0.18, k + 0.02)]);
      line(seam, 1.5 * px, [at(-0.07, k - 0.07), at(-0.05, k - 0.02)]);
      line(seam, 1.5 * px, [at(0.07, k - 0.07), at(0.05, k - 0.02)]);
      // Across the back of the knee.
      line(seam, 2 * px, [at(C / 4, k + 0.02), at(C / 2, k + 0.025), at((3 * C) / 4, k + 0.02)]);
      // Between the thighs, and the hollow behind the knee.
      shadePatch(g, at(-C / 4, 0.1)[0], 0.1, C / 5, 0.36, 0.8);
      shadePatch(g, at(C / 2, k)[0], k + 0.01, C / 5, 0.08, 0.5);
    }
    shadeBand(g, C, 0.03, 0.17, 1, v0); // under the jacket's hem
  });
  return fabric(0xffffff, { map: tubeTexture(colour, f, true), flutter: true, sheen: 0.25, folds: true });
}

/** The cuff: plain olive with a darker scuff guard round the inside and back of the hem, where the other boot's edge wears it. */
function cuffLook(side: number): THREE.Material {
  const o = OUTFIT;
  const C = CUFF_CIRC;
  const f: Frame = { circ: C, v: CUFF_V, px: 512 };
  const mid = C * (side > 0 ? 0.4 : 0.1); // between the inside and the back
  const back = side > 0 ? -1 : 1; // toward the back, in u
  const half = 0.15 * C;
  const colour = paint(f, (g, px) => {
    const [v0, v1] = CUFF_V;
    g.fillStyle = hex(o.pants);
    g.fillRect(0, v0, C, v1 - v0);
    g.fillStyle = shade(o.pants, 0.8); // hem binding
    g.fillRect(0, v0, C, 0.052 - v0);
    for (const w of [-C, 0, C]) {
      const { line, fill } = pen(g);
      const at = (du: number, v: number): [number, number] => [mid + w + back * du, v];
      // Tall at the back, low toward the instep, a soft curve between.
      const top: [number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        top.push(at(-half + 2 * half * t, 0.06 + 0.08 * t * t));
      }
      const guard: [number, number][] = [at(-half, v0), ...top, at(half, v0)];
      fill(hex(o.pantsGuard), guard);
      line(shade(o.pantsGuard, 0.55), 2 * px, top);
      line(shade(o.pantsGuard, 0.55), 2 * px, [at(-half, v0), at(-half, 0.06)]);
      line(shade(o.pantsGuard, 0.55), 2 * px, [at(half, v0), at(half, 0.14)]);
    }
    shadeBand(g, C, o.cuffTop - 0.01, o.cuffTop - 0.07, 0.9, v1); // under the leg's end
  });
  return fabric(0xffffff, { map: tubeTexture(colour, f, true), flutter: true, sheen: 0.25, folds: true });
}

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

/** The lens tint top to bottom, on a strip the lens's UVs (0 bottom, 1 top) read. */
function lensMap(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 64;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  const [shade, mirror, glint, chin] = OUTFIT.lens;
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, shade);
  grad.addColorStop(0.3, mirror);
  grad.addColorStop(0.55, glint);
  grad.addColorStop(0.62, mirror);
  grad.addColorStop(1, chin);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Goggles are a modelled mesh (model.ts), in the head's frame about the goggles' centre.
const goggleModel = await loadModel(gogglesUrl);

/**
 * Goggles worn, from your reference: a matte-white frame bent round the face with a cutout
 * over the nose, a big cylindrical lens standing just proud of it, the strap round the head
 * (under the hood when it's up).
 */
function goggles(): THREE.Object3D {
  const c = cloth();
  const materials: Record<string, THREE.Material> = { frame: c.frame, lens: c.lens, face: c.face, goggleStrap: c.strap, strapEdge: c.strapEdge };
  const g = piece(goggleModel, 'goggles', (name) => materials[name]);
  g.position.set(0, OUTFIT.goggleY, 0);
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
  g.add(blob(c.beanie, 0.06, 0.105, 0, 0.06, 0.05, 0.075));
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
 * Face mask, from your reference: smooth and close, from inside the collar up under the goggles,
 * forward over the chin and the nose, which shows in the goggles' cutout. In the head's frame.
 */
const MASK: HoodRing[] = [
  [-0.2, 0.09, 0.09, 0.088, 0, -0.004], // inside the collar
  [-0.12, 0.088, 0.094, 0.088, 0, -0.006], // neck
  [-0.075, 0.092, 0.104, 0.09, 0, -0.008], // chin
  [-0.04, 0.098, 0.11, 0.094, 0, -0.008],
  [-0.01, 0.1, 0.114, 0.096, 0, -0.008], // nose
  [0.014, 0.099, 0.106, 0.096, 0, -0.006], // under the goggles
  [0.02, 0.09, 0.09, 0.09, 0, 0], // turned in
];

function mask(): THREE.Mesh {
  return new THREE.Mesh(shell(smoothHood(MASK, 0.01), 40, 0).geometry, cloth().gaiter);
}

/**
 * The balaclava's crown, worn under the hood: the head from the mask's top up, as thick as the
 * beanie it stands in for, so the goggle strap lies on it instead of ringing an empty hood.
 */
const CROWN: HoodRing[] = [
  [-0.015, 0.096, 0.098, 0.094, 0, -0.004], // inside the mask
  [0.004, 0.108, 0.1, 0.104, 0, 0],
  [0.022, 0.113, 0.1, 0.112, 0, 0.002], // under the strap
  [0.045, 0.113, 0.1, 0.114, 0, 0.004],
  [0.08, 0.106, 0.097, 0.11, 0, 0.006],
  [0.11, 0.09, 0.084, 0.096, 0, 0.008],
  [0.134, 0.062, 0.058, 0.068, 0, 0.01],
  [0.148, 0.028, 0.026, 0.03, 0, 0.01],
  [0.152, 0, 0, 0, 0, 0.01],
];

function crown(): THREE.Mesh {
  return new THREE.Mesh(shell(smoothHood(CROWN, 0.01), 40, 0).geometry, cloth().gaiter);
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
  /** For the clip check (scripts/clip-check.ts): the jacket, the pant legs and the cuffs. */
  fit: { jacket: THREE.SkinnedMesh; thighs: THREE.Mesh[]; shins: THREE.Mesh[] };
  /** Pose the pant legs' and sleeves' bones from the limb segments. After the rig places them. */
  pose(): void;
};

/** Hang the outfit on the rig's segments. Rest lengths come from the rig params at load. */
export function dress(
  seg: Segments,
  lengths: { thigh: number; shin: number; upperArm: number; forearm: number; spine: number; neck: number; shoulderWidth: number },
): Outfit {
  const pieces: THREE.Object3D[] = [];
  const hang = (parent: THREE.Object3D, piece: THREE.Object3D): void => {
    parent.add(piece);
    pieces.push(piece);
  };

  // The legs hang beside the segments, in the rig root, rather than on them: their bones are
  // posed from the segments' transforms, minus the length scale the segments carry.
  const legs = seg.thighs.map((m, i) => {
    const leg = pantLeg(lengths.thigh, lengths.shin, i === 0 ? 1 : -1);
    m.parent?.add(leg.thigh, leg.shin);
    hang(m.parent ?? m, leg.mesh);
    return leg;
  });
  const thighs: THREE.Mesh[] = legs.map((l) => l.mesh);
  const shins: THREE.Mesh[] = [];
  for (const [i, shaft] of seg.bootShafts.entries()) {
    const c = pantCuff(i === 0 ? 1 : -1);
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
  // One per hip, under the skirt so the cloth spring still swings them; posed from the thighs.
  const hems: [THREE.Bone, THREE.Bone] = [new THREE.Bone(), new THREE.Bone()];
  skirtBone.add(...hems);
  const coat = jacket(lengths.spine, { skirt: skirtBone, torso: torsoBone, chest: chestBone, hems });
  hang(seg.torso, coat);
  // Bibs under it: a crouch's thighs lift the hem (poseHem), and without them the gap between
  // hem and legs showed straight through to the jacket's inside.
  const hipsBone = new THREE.Bone();
  seg.pelvis.add(hipsBone);
  hang(seg.torso, bibs(lengths.spine, { skirt: skirtBone, torso: torsoBone, chest: chestBone, hems }, hipsBone, c.pants));
  pieces.push(...coatTrims(coat.geometry, lengths.spine, lengths.spine + lengths.neck, upper, hems));

  // Sleeves, hanging a little out from the shoulders at rest. Their bones live in the rig
  // root beside the arm segments, like the legs'.
  const sleeves = seg.upperArms.map((m, i) => {
    const side = i === 0 ? 1 : -1; // front arm on +Z
    const s = new THREE.Vector3(0, lengths.spine, (side * lengths.shoulderWidth) / 2);
    const dir = new THREE.Vector3(0, -1, side * OUTFIT.sleeveOut).normalize();
    const sl = sleeve(s, dir, side, lengths.upperArm, lengths.forearm, chestBone);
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
      setBend(leg.mesh, legDown.applyQuaternion(foldInv.copy(t.quaternion).invert()));
      const hem = hems[i];
      if (hem) poseHem(hem, t, seg.pelvis, lengths.thigh);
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
      // The forearm in the frame the sleeve was drawn in: back through the upper arm's bone, then the rest hang.
      setBend(sl.mesh, legDown.applyQuaternion(foldInv.copy(sl.upper.quaternion).invert()).applyQuaternion(sl.unturn));
    }
  };

  // Seat of the pants, and the hood on a pivot at the back of the neck (+X is the heel side,
  // behind the rider, who faces −X). Seat and crotch in one piece, over both hip joints and
  // down between the legs.
  const [sx, sy, sz] = OUTFIT.seat;
  hang(seg.pelvis, blob(c.pants, 0, -0.03, 0, sx ?? 0.17, sy ?? 0.15, sz ?? 0.25));
  // Up, the hood is on the head and doesn't swing: its pivot is left out of the scene.
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0.1, lengths.spine * HOOD_PIVOT, 0);
  if (!OUTFIT.hoodUp) {
    hoodPivot.add(hoodDown(lengths.spine, hoodPivot.position));
    hang(upper, hoodPivot);
  } else {
    const k = lengths.spine / REST_SPINE;
    hang(upper, rimmed(HOOD_DRAPE.map(([y, ...r]): HoodRing => [y * k, ...r]), 40, 0, false));
    hang(upper, stormCollar(lengths.spine + lengths.neck));
  }

  // Head, covered as in your reference: the head volume in the mask's black, the mask up to
  // the goggles, the goggles on, the hood up (or the beanie).
  hang(seg.head, blob(c.face, 0, 0, 0, 0.095, 0.11, 0.095));
  hang(seg.head, mask());
  if (OUTFIT.hoodUp) hang(seg.head, crown());
  hang(seg.head, OUTFIT.hoodUp ? rimmed(HOOD_UP, 64, 0, true, OUTFIT.hoodBrim, hoodRuck) : beanie());
  hang(seg.head, goggles());

  for (const piece of pieces) piece.traverse((o) => (o.castShadow = true));
  return { pieces, skirt: skirtPivot, hood: hoodPivot, fit: { jacket: coat, thighs, shins }, pose };
}
