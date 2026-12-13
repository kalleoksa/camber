import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fabric, lcg } from './fabric.ts';
import { loadModel, piece } from './model.ts';

/**
 * Board and bindings, drawn only. Board local: +Z nose, +Y up, +X heel side; the rider
 * faces −X. The sim never sees any of this — edges and contact live in the sim's own
 * numbers — so shape is free to look right.
 */
export const BOARD = {
  // A directional freeride shape from your spec sheet, sized up past the 160W to suit the
  // rider's height and bulk. Board Z is centred on the stance, not the board: the setback
  // puts the nose further out than the tail.
  length: 1.62, // m tip to tip
  setback: 0.04, // m the stance sits back from the board's middle
  waist: 0.264, // m wide at the waist, the middle of the sidecut
  sidecutDepth: 0.0222, // m per edge, waist to contact points
  runningLength: 1.17, // m between contact points, centred on the stance
  noseWidth: 0.316, // m, widest point of the nose
  tailWidth: 0.304, // m, widest point of the tail — the taper
  noseRise: 0.07, // m of rocker at the nose tip
  noseRiseFrom: 0.3, // m ahead of stance centre where the rocker starts
  tailRise: 0.045, // m of kick at the tail end
  camber: 0.004, // m the base arches between the contact points, unweighted
  bottom: 0.015, // m base above the board origin
  thickness: 0.013, // m
  top: 0x0f6e5c, // green topsheet
  topLine: 0x5fae9c, // its contour lines
  base: 0xa9a7a8, // grey base — light against the topsheet, so a tweak's roll reads
  side: 0x111316,
  edge: 0xc4c9ce, // the steel edge round the base
  edgeHeight: 0.002, // m of steel showing at the foot of the sidewall, and round the base
  bevel: 0.003, // m the topsheet's rim is chamfered down to the sidewall

  // The stance the poses were authored at (rad); the live one is params.rig.stanceFront/Back,
  // and the knees aim off the difference (rig.ts). Also where the contact shadows are painted.
  stanceFront: Math.PI / 12, // rad (15°) of duck on the front binding, toe toward the nose
  stanceBack: -Math.PI / 12, // rad on the back, toe toward the tail
  // m heelward of the board centreline to the ankle. The boot sole runs 0.025 m toeward of
  // the ankle, so this centres the boot: toe and heel overhang the edges about equally.
  bootSetback: 0.025,
  // Binding and boot, from your references: white chassis and highback, black straps with
  // white ratchets, dark footbed. Boot: black lower and toe, cream cuff panel, black collar,
  // cream midsole, black sole with mint lugs. The black toe ends the foot against the white
  // binding and snow, the one part of the boot the pant stack leaves showing.
  chassis: 0xe6e8ea,
  footbed: 0x34363a,
  strap: 0x16171a,
  ratchet: 0xf2f2f2,
  leanAdjuster: 0x6b6233, // the olive-gold forward-lean block at the foot of the highback
  boot: 0x1c1d20, // lower shell and toe
  bootCuff: 0xd9d2bd, // cream panel round the top of the shaft
  collar: 0x16171a,
  midsole: 0xd9d2bd,
  outsole: 0x1b1b1b,
  lugs: 0x7fc4a4, // mint tread under the sole
  maxFlex: 0.7, // rad the boot shaft can follow the shin off the binding's up
};

const STATIONS = 128;
export const NOSE_END = BOARD.length / 2 + BOARD.setback;
export const TAIL_END = -(BOARD.length / 2 - BOARD.setback);
const CONTACT = BOARD.runningLength / 2;

/** Superellipse falloff 1 → 0 over t 0..1: n > 2 is a blunter, squarer tip. */
function tipCurve(t: number, n: number): number {
  return Math.pow(Math.max(1 - Math.pow(Math.min(t, 1), n), 0), 1 / n);
}

/**
 * Half-width at `z`: parabolic sidecut to the contact points, then the tip widens to its
 * widest point and closes off blunt. The nose is longer and wider than the tail.
 */
function halfWidth(z: number): number {
  const b = BOARD;
  const a = Math.abs(z);
  const atContact = b.waist / 2 + b.sidecutDepth;
  if (a <= CONTACT) return b.waist / 2 + b.sidecutDepth * (a / CONTACT) ** 2;
  const nose = z > 0;
  const tipLen = (nose ? NOSE_END : -TAIL_END) - CONTACT;
  const widest = (nose ? b.noseWidth : b.tailWidth) / 2;
  const t = (a - CONTACT) / tipLen;
  const grow = 0.3; // fraction of the tip spent widening to the widest point
  if (t < grow) return atContact + (widest - atContact) * Math.sin((t / grow) * Math.PI * 0.5);
  return widest * tipCurve((t - grow) / (1 - grow), 2.6);
}

/** Height of the base at `z`: camber between the contact points, rocker in the nose, a tail kick. */
export function rise(z: number): number {
  const b = BOARD;
  let y = 0;
  if (Math.abs(z) < CONTACT) y += b.camber * (1 - (z / CONTACT) ** 2);
  if (z > b.noseRiseFrom) y += b.noseRise * ((z - b.noseRiseFrom) / (NOSE_END - b.noseRiseFrom)) ** 2.2;
  if (z < -CONTACT) y += b.tailRise * ((-z - CONTACT) / (-TAIL_END - CONTACT)) ** 2;
  return y;
}

/** Canvas `v` (0 tail … 1 nose) to pixel row, with nose at the top the way CanvasTexture maps it. */
const rowAt = (v: number, h: number): number => (1 - v) * h;
const vAt = (z: number): number => (z - TAIL_END) / (NOSE_END - TAIL_END);

/** Topsheet: green with wandering contour lines and the two insert channels, after your reference. */
function topsheet(): THREE.CanvasTexture {
  const w = 256;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w * 2; // drawn in 256 x 1024 units at twice the pixels: the lines stay fine up close
  c.height = h * 2;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  g.scale(2, 2);
  g.fillStyle = `#${BOARD.top.toString(16).padStart(6, '0')}`;
  g.fillRect(0, 0, w, h);
  const rnd = lcg(7);
  g.strokeStyle = `#${BOARD.topLine.toString(16).padStart(6, '0')}`;
  g.lineWidth = 2;
  for (let k = 0; k < 16; k++) {
    const y0 = (k + 0.5) * (h / 16);
    const a1 = 8 + rnd() * 18;
    const a2 = 3 + rnd() * 8;
    const p1 = rnd() * 6;
    const p2 = rnd() * 6;
    g.beginPath();
    for (let x = 0; x <= w; x += 4) {
      const y = y0 + a1 * Math.sin(x / 60 + p1) + a2 * Math.sin(x / 23 + p2);
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  // Insert channels, one under each binding.
  for (const z of [0.26, -0.26]) {
    const y = rowAt(vAt(z), h);
    g.fillStyle = '#8f9496';
    g.fillRect(w / 2 - 4, y - 70, 8, 140);
    g.fillStyle = '#3c4042'; // the slot down the channel's middle
    g.fillRect(w / 2 - 1, y - 68, 2, 136);
    g.fillStyle = '#111';
    g.fillRect(w / 2 - 7, z > 0 ? y + 62 : y - 76, 14, 14);
  }
  // Contact shadow under each binding: its footprint, turned to its stance angle, soft at the
  // edge. The bindings never move on the board, so it is painted rather than cast.
  for (const [z, angle] of [[0.26, BOARD.stanceFront], [-0.26, BOARD.stanceBack]] as const) {
    const hw = halfWidth(z);
    const sx = w / (2 * hw); // px per m across the board here
    const sz = h / (NOSE_END - TAIL_END); // px per m along it
    g.save();
    g.translate(((BOARD.bootSetback + hw) / (2 * hw)) * w, rowAt(vAt(z), h));
    g.transform(sx * Math.cos(angle), sz * Math.sin(angle), sx * Math.sin(angle), -sz * Math.cos(angle), 0, 0); // binding-local m
    g.scale(0.215, 0.1);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, 'rgba(0,0,0,0.5)');
    grad.addColorStop(0.72, 'rgba(0,0,0,0.42)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Base: mottled grey with a logo disc near the nose. */
function baseGraphic(): THREE.CanvasTexture {
  const w = 128;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  g.fillStyle = `#${BOARD.base.toString(16).padStart(6, '0')}`;
  g.fillRect(0, 0, w, h);
  const rnd = lcg(11);
  for (let i = 0; i < 900; i++) {
    const shade = Math.floor(70 + rnd() * 120);
    g.fillStyle = `rgba(${shade},${shade},${shade + 6},0.35)`;
    g.beginPath();
    g.arc(rnd() * w, rnd() * h, 2 + rnd() * 7, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#0f6e5c';
  g.beginPath();
  g.arc(w / 2, rowAt(0.84, h), 22, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The deck: textured top and base, edge walls, each its own strip so the edge stays crisp. */
export function createDeck(): THREE.Group {
  const b = BOARD;
  const zAt = (i: number): number => TAIL_END + (i / STATIONS) * (NOSE_END - TAIL_END);
  const yBase = (z: number): number => b.bottom + rise(z);

  /** A two-edge strip along the board; `at(z, s)` places edge s (0 or 1). UV: s across, v along. */
  const strip = (at: (z: number, s: 0 | 1) => [number, number, number], flip: boolean): THREE.BufferGeometry => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= STATIONS; i++) {
      const z = zAt(i);
      for (const s of [0, 1] as const) {
        pos.push(...at(z, s));
        uv.push(s, i / STATIONS);
      }
    }
    for (let i = 0; i < STATIONS; i++) {
      const a = i * 2;
      if (flip) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(idx);
    geometry.computeVertexNormals();
    return geometry;
  };
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = true;
    return m;
  };

  // Across the board, edge to edge: the steel edge round the base and up the foot of the
  // sidewall, the sidewall, a chamfer, the topsheet inside it. The steel and the chamfer are
  // what catch the light along the edge.
  const top = (z: number): number => yBase(z) + b.thickness;
  const inner = (z: number, inset: number): number => Math.max(halfWidth(z) - inset, 0);
  const steel = fabric(b.edge, { roughness: 0.35, metalness: 0.4, twoSided: true }); // mostly its own colour: there is no environment to mirror
  const wall = fabric(b.side, { twoSided: true, roughness: 0.5 });
  const group = new THREE.Group();
  group.add(
    mesh(
      strip((z, s) => [s ? inner(z, b.bevel) : -inner(z, b.bevel), top(z), z], true),
      fabric(0xffffff, { map: topsheet(), roughness: 0.35 }),
    ),
    mesh(
      strip((z, s) => [s ? inner(z, b.edgeHeight) : -inner(z, b.edgeHeight), yBase(z), z], false),
      fabric(0xffffff, { map: baseGraphic(), roughness: 0.3 }),
    ),
  );
  // Both sides' strips of a material as one mesh: the detail costs no draw calls.
  const walls: THREE.BufferGeometry[] = [];
  const steels: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const flip = side < 0;
    walls.push(
      strip((z, s) => [side * (s ? inner(z, b.bevel) : halfWidth(z)), top(z) - (s ? 0 : b.bevel), z], flip),
      strip((z, s) => [side * halfWidth(z), yBase(z) + (s ? b.thickness - b.bevel : b.edgeHeight), z], flip),
    );
    steels.push(
      strip((z, s) => [side * halfWidth(z), yBase(z) + (s ? b.edgeHeight : 0), z], flip),
      strip((z, s) => [side * (s ? halfWidth(z) : inner(z, b.edgeHeight)), yBase(z), z], flip),
    );
  }
  group.add(mesh(mergeGeometries(walls), wall), mesh(mergeGeometries(steels), steel));
  return group;
}

// The boot and binding are a modelled mesh (model.ts): two rigid pieces, `fixed` and `shaft`,
// in the frame createBinding documents, coloured from BOARD by material name. Loaded once,
// before anything can build a rig: importing this module waits for it.
const gear = await loadModel(new URL('./models/binding.glb', import.meta.url).href);
const gearMaterials = new Map<string, THREE.Material>();
function gearMaterial(name: string): THREE.Material | undefined {
  const color = (BOARD as Record<string, unknown>)[name];
  if (typeof color !== 'number') return undefined;
  let m = gearMaterials.get(name);
  if (!m) gearMaterials.set(name, (m = fabric(color, { roughness: 0.6 })));
  return m;
}

export type Binding = {
  group: THREE.Group;
  /** Boot shaft, ankle strap and highback, pivoting at the ankle to follow the shin. */
  shaft: THREE.Group;
};

/**
 * Boot in a binding, origin at the ankle point the rig bolts the leg to (0.09 m above the
 * board origin). Toe toward −X, the way the rider faces, turned by `angle` of duck.
 * `outside` is which way (±Z) the outer side of this foot faces — where the ratchets go.
 * The model is the +Z foot; the other is its mirror image.
 */
export function createBinding(angle: number, outside: 1 | -1): Binding {
  const g = new THREE.Group();
  const shaft = new THREE.Group();
  const fixed = piece(gear, 'fixed', gearMaterial);
  const cuff = piece(gear, 'shaft', gearMaterial);
  fixed.scale.z = cuff.scale.z = outside;
  shaft.add(cuff);
  g.add(fixed, shaft);
  g.rotation.y = angle;
  return { group: g, shaft };
}

const aim = new THREE.Vector3();
const shaftUp = new THREE.Vector3(0, 1, 0);
const inverse = new THREE.Quaternion();

/**
 * Point the boot shaft up the shin. `shin` is ankle→knee in the binding's parent (board)
 * frame; the shaft follows it up to `BOARD.maxFlex`, past which the boot stops bending.
 */
export function aimShaft(binding: Binding, shin: THREE.Vector3): void {
  inverse.copy(binding.group.quaternion).invert();
  aim.copy(shin).applyQuaternion(inverse).normalize();
  const tilt = Math.acos(Math.min(Math.max(aim.y, -1), 1));
  if (tilt > BOARD.maxFlex) {
    const h = Math.hypot(aim.x, aim.z);
    const k = h > 1e-6 ? Math.sin(BOARD.maxFlex) / h : 0;
    aim.set(aim.x * k, Math.cos(BOARD.maxFlex), aim.z * k);
  }
  binding.shaft.quaternion.setFromUnitVectors(shaftUp, aim);
}
