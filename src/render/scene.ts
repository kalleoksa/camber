import * as THREE from 'three';
import { hipTakeoff } from '../sim/hip.ts';
import { quat, slerp, type Quat } from '../sim/quat.ts';
import type { Params } from '../sim/params.ts';
import type { LandingRead, RiderMode, RiderState } from '../sim/state.ts';
import type { HipConfig, KickerConfig, SlopeConfig, Terrain } from '../sim/terrain.ts';
import { createContact } from '../sim/terrain.ts';
import { railAt } from '../sim/rails.ts';
import { length, vec3, type Vec3 } from '../sim/vec3.ts';
import { boardAttitude, GRABS, grabAttitude, legGrip } from '../sim/grabs.ts';
import { ANCHORS, BODY_KEYS, grabBody, namedGrabBody } from './poses.ts';
import { createTerrainMesh, type Rect, type TerrainMesh } from './terrainMesh.ts';
import { createLight, type Light } from './light.ts';
import { createLiftMeshes, type LiftMeshes } from './lifts.ts';
import { createScenery, createTreeMesh, snowTrees, type Scenery, type SceneryFile } from './scenery.ts';
import { butterAmount } from '../sim/states/grounded.ts';
import { ANKLE_HEIGHT, BOARD_HALF, copyDrivers, createRig, edgePoint, gripWeight, LEG_KEYS, mirrorDrivers, neutralDrivers, smoothstep, type RigDrivers, type RigJoints } from './rig.ts';
import { carveLoad, edgeTilt, type Secondary } from './secondary.ts';
import { BOARD } from './board.ts';
import { flutter, lcg } from './fabric.ts';
import { TICK_DT } from '../core/loop.ts';

/** Half the board's waist: rolled onto an edge, the board is lifted by this × sin(roll). */
const BOARD_WAIST_HALF = BOARD.waist / 2;

/**
 * The hip spring moved to `secondary.ts` and is stepped on the sim tick, which is what makes
 * it replay-identical. The tumble angle stays here because it is cosmetic and unhashed — but
 * it is still integrated, so it needs the real frame dt, clamped so a hitch makes the rider
 * lag rather than spin.
 */
const MAX_FRAME_DT = 1 / 30;
const LEG_SET: ReadonlySet<keyof RigDrivers> = new Set(LEG_KEYS);

export type RiderView = {
  position: Vec3;
  groundNormal: Vec3;
  spinFrame: Quat;
  heading: number;
  course: number; // heading of horizontal velocity — what the camera follows in the air
  edge: number;
  stance: number;
  posture: number; // two sticks: −1 stand tall .. +1 tuck
  onPanel: boolean; // riding a built face: the board is on it, no edge roll
  popStance: number; // the press the last pop went off: − ollie, + nollie, 0 not popped
  airTime: number; // s since leaving the snow
  airPitch: number; // rad of board poke under the body in the air, nose up +
  flipRoll: number; // rad/s about the board's length in the air (a side flip), + head over the toes
  com: number; // m up the board to the centre of mass a flip turns about; 0 when not flipping
  flipPitch: number; // rad/s end over end in the air (wildcat / tamedog, or a cork's flip part)
  tuck: number; // spin model 1: the body's tuck in the air, × on the rotation — above 1 tucked, below opened out
  compress: number;
  scrub: number;
  brake: number;
  skidOffset: number; // rad the speed check has swung the board off its line (sim)
  shiftPivot: number; // 0 an air shifty about the board's centre, 1 a speed check's tail pushed round the front binding
  speed: number;
  mode: RiderMode;
  landing: LandingRead;
  impact: number;
  absorb: number;
  bailTime: number;
  time: number; // s of sim time, interpolated — drives cloth flutter, so replay matches
  grabEdge: number;
  grabT: number;
  grabFront: boolean;
  grabSwitch: boolean;
  grabId: number;
  switchRide: boolean;
  grip: number;
  tweak: number;
  shifty: number;
  balance: number;
  slide: number;
  railContact: number;
  push: number; // s left of the skating push under way (sim pushTimer), 0 when not pushing
};

function shortestAngleLerp(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

const view: RiderView = {
  position: vec3(),
  groundNormal: vec3(0, 1, 0),
  spinFrame: quat(),
  heading: 0,
  course: 0,
  edge: 0,
  stance: 0,
  posture: 0,
  onPanel: false,
  popStance: 0,
  airTime: 0,
  airPitch: 0,
  flipRoll: 0,
  flipPitch: 0,
  com: 0,
  tuck: 1,
  compress: 0,
  scrub: 0,
  brake: 0,
  skidOffset: 0,
  shiftPivot: 0,
  speed: 0,
  mode: 'airborne',
  landing: 'none',
  impact: 0,
  absorb: 0,
  bailTime: 0,
  time: 0,
  grabEdge: 0,
  grabT: 0.5,
  grabFront: true,
  grabSwitch: false,
  grabId: -1,
  switchRide: false,
  grip: 0,
  tweak: 0,
  shifty: 0,
  balance: 0,
  slide: 0,
  railContact: 0,
  push: 0,
};

function lerpInto(out: Vec3, a: Vec3, b: Vec3, t: number): void {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
}

/**
 * Render reads two sim states and draws between them. It never writes to either, and it
 * reuses one view buffer — consume it before the next call.
 */
export function interpolateRider(prev: RiderState, cur: RiderState, alpha: number): RiderView {
  lerpInto(view.position, prev.position, cur.position, alpha);
  lerpInto(view.groundNormal, prev.groundNormal, cur.groundNormal, alpha);
  slerp(view.spinFrame, prev.spinFrame, cur.spinFrame, alpha);
  view.heading = shortestAngleLerp(prev.heading, cur.heading, alpha);
  view.edge = prev.edge + (cur.edge - prev.edge) * alpha;
  view.stance = prev.stance + (cur.stance - prev.stance) * alpha;
  view.posture = prev.posture + (cur.posture - prev.posture) * alpha;
  view.onPanel = cur.panelIndex >= 0;
  view.popStance = cur.popStance;
  view.airPitch = prev.airPitch + (cur.airPitch - prev.airPitch) * alpha;
  view.flipRoll = cur.mode === 'airborne' ? cur.spinAxis.z * cur.spinRate : 0;
  view.flipPitch = cur.mode === 'airborne' ? cur.spinAxis.x * cur.spinRate : 0;
  view.tuck = prev.tuck + (cur.tuck - prev.tuck) * alpha;
  view.com = prev.com > 0 && cur.com > 0 ? prev.com + (cur.com - prev.com) * alpha : cur.com;
  view.airTime = cur.mode === prev.mode ? prev.airTime + (cur.airTime - prev.airTime) * alpha : cur.airTime;
  view.compress = prev.compress + (cur.compress - prev.compress) * alpha;
  view.scrub = cur.scrub;
  view.brake = cur.brake;
  view.skidOffset = prev.skidOffset + (cur.skidOffset - prev.skidOffset) * alpha;
  view.shiftPivot = 0;
  view.speed = length(cur.velocity);
  view.time = (prev.tick + (cur.tick - prev.tick) * alpha) * TICK_DT;
  view.mode = cur.mode;
  view.landing = cur.landing;
  view.impact = cur.impact;
  view.absorb = cur.absorb;
  view.bailTime = cur.bailTime;
  view.grabEdge = prev.grabEdge + (cur.grabEdge - prev.grabEdge) * alpha;
  view.grabT = prev.grabT + (cur.grabT - prev.grabT) * alpha;
  view.grabFront = cur.grabFront;
  view.grabSwitch = cur.grabSwitch;
  view.grabId = cur.grabId;
  view.switchRide = cur.switchRide;
  view.grip = prev.grip + (cur.grip - prev.grip) * alpha;
  view.tweak = prev.tweak + (cur.tweak - prev.tweak) * alpha;
  view.shifty = prev.shifty + (cur.shifty - prev.shifty) * alpha;
  view.balance = prev.balance + (cur.balance - prev.balance) * alpha;
  view.slide = cur.slide;
  view.railContact = prev.railContact + (cur.railContact - prev.railContact) * alpha;
  view.push = cur.pushTimer > 0 ? prev.pushTimer + (cur.pushTimer - prev.pushTimer) * alpha : 0;
  view.course =
    Math.abs(cur.velocity.x) + Math.abs(cur.velocity.z) > 1e-4
      ? Math.atan2(cur.velocity.x, cur.velocity.z)
      : view.heading;
  return view;
}

export type SceneView = {
  renderer: THREE.WebGLRenderer;
  /** The sun and sky fill, for effects that light themselves (the spray). */
  light: Light;
  scene: THREE.Scene;
  /** The terrain mesh, chunked; `update` each frame sharpens it round the camera. */
  ground: TerrainMesh;
  rider: THREE.Group;
  /** Drivers the rig is currently posed with. Pose mode writes here directly. */
  drivers: RigDrivers;
  /** Per-hand shoulder-to-hand distance over arm reach; above 1 the grab is out of reach. */
  strain: { front: number; back: number };
  /** How far each hand falls short of its grab point, m. 0 when it reaches. */
  shortfall: { front: number; back: number };
  /** Joint positions in the rider's frame (rig.ts). A diagnostic for scripts/grab-path.ts. */
  joints: RigJoints;
  /** Solved elbow positions in the rider's frame, as rig.ts reports them. A diagnostic. */
  elbowAt: { front: THREE.Vector3; back: THREE.Vector3 };
  /** Hip-to-foot distance per leg. The knee angle it implies is what boardPitch tunes. */
  legSpan: { front: number; back: number };
  /** `secondary` carries the tick-stepped springs; `dt` is only for the unhashed tumble. */
  updateRider(
    view: RiderView,
    params: Params,
    poseMode: boolean,
    secondary: Secondary,
    dt: number,
  ): void;
  /**
   * Strip the world back to the rider alone — no terrain, no markers, no fog, flat
   * background. Posing against a slope makes the board's attitude hard to read against a
   * moving horizon and invites reading a flat board as resting on the ground.
   */
  setStage(clean: boolean): void;
  /** Sun, shadow square and sky follow the camera being drawn from. */
  updateLight(camera: THREE.PerspectiveCamera, params: Params): void;
  /** The real mountains round a park on real ground (render/scenery.ts); none for other parks. */
  setScenery(file: SceneryFile | undefined): void;
  /** One frame from `camera`: the scenery's far pass first, when there is one, then the park over it. */
  draw(camera: THREE.PerspectiveCamera, params: Params): void;
  setDressed(on: boolean): void;
  /**
   * Show another park, or this one edited. `changed`: where the ground moved (a feature's old
   * and new footprints) — only the terrain there is rebuilt. Omitted, all of it is.
   */
  setPark(cfg: SlopeConfig, terrain: Terrain, changed?: readonly Rect[]): void;
  resize(): void;
};

/**
 * Snow, one tile per 4 m. What sells speed is texture streaming past near the board, so it
 * carries detail at two sizes: fine speckle (cm-scale crust and sparkle) for the near field
 * and soft patches for the middle distance. `groomed`: over groomer corduroy running down the
 * fall line; else untracked, with wind ripples across it. Seeded, so it is the same every load.
 */
function snowTexture(groomed: boolean): THREE.Texture {
  const size = 512; // px per 4 m tile: ~8 mm a pixel
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rnd = lcg(11);
    ctx.fillStyle = '#f4f8fc';
    ctx.fillRect(0, 0, size, size);
    // Soft patches, wrapped so the tile stays seamless.
    for (let i = 0; i < 40; i++) {
      const x = rnd() * size, y = rnd() * size, r = 30 + rnd() * 90;
      for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, rnd() < 0.5 ? 'rgba(200,214,230,0.35)' : 'rgba(255,255,255,0.5)');
        g.addColorStop(1, 'rgba(244,248,252,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r);
      }
    }
    if (groomed) {
      // Corduroy along the fall line (v is z): ~5 cm ribs.
      for (let x = 0; x < size; x += 6) {
        ctx.fillStyle = (x / 6) % 2 === 0 ? 'rgba(205,218,232,0.45)' : 'rgba(255,255,255,0.35)';
        ctx.fillRect(x, 0, 3, size);
      }
    } else {
      // Wind ripples, roughly across the fall line: soft waves 20–40 cm apart, each a shaded
      // lee under a lit crest, wandering so the tile doesn't read as stripes. Whole periods of
      // the tile, so it stays seamless.
      for (let n = 0; n < 14; n++) {
        const y0 = (n / 14) * size + rnd() * 10;
        const a1 = 3 + rnd() * 6;
        const a2 = 2 + rnd() * 4;
        const p1 = rnd() * Math.PI * 2;
        const p2 = rnd() * Math.PI * 2;
        for (const [dy, colour, width] of [
          [3, 'rgba(186,204,224,0.3)', 4],
          [0, 'rgba(255,255,255,0.4)', 2],
        ] as const) {
          ctx.strokeStyle = colour;
          ctx.lineWidth = width;
          for (const oy of [-size, 0, size]) {
            ctx.beginPath();
            for (let x = 0; x <= size; x += 8) {
              const y = y0 + oy + dy + a1 * Math.sin((x / size) * Math.PI * 2 + p1) + a2 * Math.sin((x / size) * Math.PI * 6 + p2);
              if (x === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }
        }
      }
    }
    // Speckle: crust and sparkle, dark and light.
    for (let i = 0; i < 2600; i++) {
      const dark = rnd() < 0.7;
      ctx.fillStyle = dark ? `rgba(150,170,195,${0.25 + rnd() * 0.35})` : 'rgba(255,255,255,0.9)';
      const r = 0.8 + rnd() * (dark ? 2.2 : 1.2);
      ctx.beginPath();
      ctx.ellipse(rnd() * size, rnd() * size, r, r * (0.6 + rnd() * 0.8), rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    if (groomed) {
      ctx.strokeStyle = 'rgba(201,216,230,0.6)';
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 0, size, size);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/**
 * Rock, one tile per 8 m (sampled at half the snow's rate): grey-blue granite in blocks, dark
 * cracks along a dip, and snow held on the ledges, so a face reads as wintry rock rather than
 * as grey paint. Seeded.
 */
function rockTexture(): THREE.Texture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rnd = lcg(23);
    ctx.fillStyle = '#5d6676';
    ctx.fillRect(0, 0, size, size);
    const wrapped = (draw: (ox: number, oy: number) => void): void => {
      for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) draw(ox, oy);
    };
    // Blocks: tilted slabs, lighter faces and darker ones.
    for (let i = 0; i < 70; i++) {
      const x = rnd() * size, y = rnd() * size, w = 40 + rnd() * 120, h = 20 + rnd() * 50, a = -0.35 + rnd() * 0.2;
      const shade = 70 + rnd() * 55;
      ctx.fillStyle = `rgba(${shade - 8},${shade},${shade + 14},0.55)`;
      wrapped((ox, oy) => {
        ctx.save();
        ctx.translate(x + ox, y + oy);
        ctx.rotate(a);
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.restore();
      });
    }
    // Cracks along the dip, and a few across it.
    ctx.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const x = rnd() * size, y = rnd() * size, len = 40 + rnd() * 160, across = rnd() < 0.3;
      const a = across ? 1.2 + rnd() * 0.4 : -0.3 + rnd() * 0.15;
      ctx.strokeStyle = `rgba(38,44,56,${0.45 + rnd() * 0.35})`;
      ctx.lineWidth = 1.5 + rnd() * 3;
      wrapped((ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
        ctx.stroke();
      });
      // Snow on the ledge just above a crack along the dip.
      if (!across) {
        ctx.strokeStyle = 'rgba(240,245,252,0.75)';
        ctx.lineWidth = 3 + rnd() * 5;
        wrapped((ox, oy) => {
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy - 4);
          ctx.lineTo(x + ox + Math.cos(a) * len * 0.8, y + oy - 4 + Math.sin(a) * len * 0.8);
          ctx.stroke();
        });
      }
    }
    // Grit.
    for (let i = 0; i < 3000; i++) {
      const v = 60 + rnd() * 120;
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 12},0.5)`;
      ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/**
 * The terrain's material: groomed snow, untracked snow and rock, mixed per vertex by the mesh's
 * `ground` attribute (terrainMesh.ts: x rock, y groomed). Untracked snow also carries what the
 * piste has had flattened out of it: wind drifts a few metres across, as light and shade in the
 * normal. Set from params.surface each frame.
 */
const SURFACE = { drift: { value: 0 }, driftSize: { value: 1 } };

function groundMaterial(anisotropy: number): THREE.MeshStandardMaterial {
  const groomed = snowTexture(true);
  const fresh = snowTexture(false);
  const rock = rockTexture();
  for (const t of [groomed, fresh, rock]) t.anisotropy = anisotropy;
  const material = new THREE.MeshStandardMaterial({ map: groomed, roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.freshMap = { value: fresh };
    shader.uniforms.rockMap = { value: rock };
    Object.assign(shader.uniforms, SURFACE);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 ground;\nvarying vec2 vGround;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvGround = ground;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D freshMap;
        uniform sampler2D rockMap;
        uniform float drift;
        uniform float driftSize;
        varying vec2 vGround;
        float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        // Drift height in m at world xz: ridges stretched across a fixed wind, two sizes.
        float driftAt(vec2 p) {
          vec2 w = mat2(0.8, 0.6, -0.6, 0.8) * p / driftSize;
          w.y *= 0.35;
          return drift * (vnoise(w) + 0.45 * vnoise(w * 2.7 + 17.0));
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `vec4 snowColour = mix(texture2D(freshMap, vMapUv), texture2D(map, vMapUv), vGround.y);
        diffuseColor *= mix(snowColour, texture2D(rockMap, vMapUv * 0.5), vGround.x);
        vec2 worldXZ = vMapUv * 4.0; // uv is one tile per 4 m (terrainMesh.ts)
        float untracked = (1.0 - vGround.y) * (1.0 - vGround.x);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (untracked * drift > 0.0) {
          // Tilt the normal by the drift's slope, faded out before it shimmers in the distance.
          float e = 0.05 * driftSize;
          float h = driftAt(worldXZ);
          vec2 g = vec2(driftAt(worldXZ + vec2(e, 0.0)) - h, driftAt(worldXZ + vec2(0.0, e)) - h) / e;
          g *= untracked * (1.0 - smoothstep(150.0, 400.0, length(vViewPosition)));
          normal = normalize(normal - mat3(viewMatrix) * vec3(g.x, 0.0, g.y));
        }`,
      );
  };
  return material;
}

/**
 * Grid columns across the slope: ~0.75 m cells, fine enough that a kicker's transition and
 * side taper read as curves, and 0.1 m across a wall so its face is a face and not a ramp.
 * Walls run down the fall line, so only X needs the extra columns.
 */
/** Metres from a takeoff's start to its lip: the arc, or a hip's arc and straight lip. */
function runInOf(k: KickerConfig | HipConfig): number {
  if ('hip' in k && k.hip) return hipTakeoff(k, k.hip).runIn;
  return (k.lipHeight / (1 - Math.cos(k.lipAngle))) * Math.sin(k.lipAngle);
}

/** Kickers and corners: both start with the same arc up to a lip. */
function takeoffs(cfg: SlopeConfig): Array<KickerConfig | HipConfig> {
  return [...(cfg.kickers ?? []), ...(cfg.corners ?? [])];
}

/**
 * Side markers every 20 m — a fixed reference for reading speed and turn shape. Not on real
 * ground: its trees and lifts are the reference, and the poles would stand in its backcountry.
 */
function slopeMarkers(cfg: SlopeConfig, terrain: Terrain): THREE.Group {
  const group = new THREE.Group();
  if (cfg.field?.dem) return group;
  const geometry = new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6);
  const material = new THREE.MeshStandardMaterial({ color: 0xe2582f, roughness: 0.7 });
  const contact = createContact();
  const x = cfg.width * 0.42;
  for (let z = 0; z > -cfg.length; z -= 20) {
    for (const side of [-x, x]) {
      const pole = new THREE.Mesh(geometry, material);
      pole.position.set(side, terrain.sample(side, z, contact).height + 0.8, z);
      group.add(pole);
    }
  }
  return group;
}

/** Rails as square bars along their segments — the sim's rail line is the bar's top. */
/**
 * Coloured lines along each cut takeoff's edges — the lip and both sides of the ramp, as
 * parks paint them — and along every quarter pipe's coping. They read the lip and the speed
 * from a distance. Park paint: a backcountry feature (to come) goes without. Takeoffs with
 * rolled sides (sideTaper over 1 m: the jib tables, the older parks) don't get them.
 */
function edgeLines(cfg: SlopeConfig, terrain: Terrain): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: 0xd8325a });
  const contact = createContact();
  // Paint is laid out as if the feature faced straight down the hill (yaw 0) about its origin
  // (cx, cz), then turned with it — the same turn `turned()` gives its height function.
  let cx = 0;
  let cz = 0;
  let sinYaw = 0;
  let cosYaw = 1;
  const frame = (f: { x: number; z: number; yaw?: number }): void => {
    cx = f.x;
    cz = f.z;
    sinYaw = Math.sin(f.yaw ?? 0);
    cosYaw = Math.cos(f.yaw ?? 0);
  };
  const worldX = (x: number, z: number): number => cx + (cz - z) * sinYaw + (x - cx) * cosYaw;
  const worldZ = (x: number, z: number): number => cz - (cz - z) * cosYaw + (x - cx) * sinYaw;
  const heightAt = (x: number, z: number): number => terrain.sample(worldX(x, z), worldZ(x, z), contact).height;
  const at = (x: number, z: number, insetX: number, insetZ: number): THREE.Vector3 =>
    new THREE.Vector3(worldX(x, z), heightAt(x - insetX, z - insetZ) + 0.03, worldZ(x, z));
  const tube = (points: THREE.Vector3[]): void => {
    const curve = new THREE.CatmullRomCurve3(points);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, points.length * 2, 0.045, 6, false), material));
  };
  for (const k of takeoffs(cfg)) {
    if (k.sideTaper > 1) continue;
    frame(k);
    const runIn = runInOf(k);
    const lip = k.z - runIn;
    const half = k.width * 0.5;
    for (const side of [-1, 1]) {
      const x = k.x + side * (half - 0.05);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) pts.push(at(x, k.z - (runIn * i) / 24, side * 0.05, 0));
      tube(pts);
    }
    const lipPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) lipPts.push(at(k.x - half + 0.05 + ((2 * half - 0.1) * i) / 12, lip + 0.02, 0, 0));
    tube(lipPts);
    // A separate landing (gap jump): the knuckle dyed across its top, where the landing starts.
    if ('knuckleHeight' in k && k.knuckleHeight !== undefined) {
      const knuckle = lip - k.deckLength;
      const deckHalf = (k.deckWidth ?? k.width) * 0.5 - 0.3;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 16; i++) pts.push(at(k.x - deckHalf + (2 * deckHalf * i) / 16, knuckle, 0, 0));
      tube(pts);
    }
  }
  // A corner's deck edges too — the knuckle on all three sides, where its landings start.
  for (const c of cfg.corners ?? []) {
    if (c.sideTaper > 1) continue;
    frame(c);
    const lip = c.z - runInOf(c);
    const end = lip - c.deckLength + 0.05;
    const half = c.deckWidth * 0.5 - 0.05;
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 12; i++) pts.push(at(c.x + side * half, lip - ((lip - end) * i) / 12, side * 0.05, 0));
      tube(pts);
    }
    const back: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) back.push(at(c.x - half + (2 * half * i) / 8, end, 0, -0.05));
    tube(back);
    // The side landings' cut uphill ends, from the deck corner down to the snow — on a hip, the
    // knuckle seen from the side; only where it has a landing.
    if (c.deckTaper !== undefined && c.deckTaper <= 1) {
      const reach = 3 * c.lipHeight / Math.tan(c.landingAngle); // past the landing's end; the line stops at the snow
      for (const side of [-1, 1]) {
        if (c.hip && c.hip.side !== 0 && c.hip.side !== side) continue;
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 30; i++) {
          const p = at(c.x + side * (half + (reach * i) / 30), lip - 0.05, 0, 0.05);
          if (p.y - heightAt(c.x + side * (half + (reach * i) / 30), lip + 2) < 0.1) break;
          pts.push(p);
        }
        if (pts.length > 1) tube(pts);
      }
    }
  }
  // Coping: just onto the deck past the face, along the full-height length of the pipe.
  for (const q of cfg.quarters ?? []) {
    frame(q);
    const r = q.radius;
    const faceEnd = r * Math.sin(q.angle) + Math.max(0, q.height - r * (1 - Math.cos(q.angle))) / Math.tan(q.angle);
    const pts: THREE.Vector3[] = [];
    const n = Math.max(2, Math.round(q.width / 2));
    for (let i = 0; i <= n; i++) {
      const along = -q.width * 0.5 + (q.width * i) / n;
      if (q.side) pts.push(at(q.x + q.side * (faceEnd + 0.08), q.z + along, -q.side * 0.04, 0));
      else pts.push(at(q.x + along, q.z - faceEnd - 0.08, 0, 0.04));
    }
    tube(pts);
  }
  // Painted small kickers (side hits built as park features): the lip and both sides of the ramp.
  for (const h of cfg.shapes ?? []) {
    if (h.kind !== 'sideHit' || !h.paint) continue;
    frame(h);
    const runIn = (h.height / (1 - Math.cos(h.angle))) * Math.sin(h.angle);
    const half = h.width * 0.5;
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 12; i++) pts.push(at(h.x + side * (half - 0.05), h.z - (runIn * i) / 12, side * 0.05, 0));
      tube(pts);
    }
    const lipPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) lipPts.push(at(h.x - half + 0.05 + ((2 * half - 0.1) * i) / 8, h.z - runIn + 0.02, 0, 0));
    tube(lipPts);
  }
  return group;
}

/** Take a group out of the scene and free what it built. Each builder above makes its own materials. */
function disposeGroup(scene: THREE.Scene, group: THREE.Group): void {
  scene.remove(group);
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Line)) return;
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) (m as THREE.Material).dispose();
  });
}

/** A flat arrow on the snow along board +Z, the way of travel: shaft and head, 1.3 m long. */
function downhillArrow(): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-0.05, -0.2);
  shape.lineTo(0.05, -0.2);
  shape.lineTo(0.05, 0.8);
  shape.lineTo(0.16, 0.8);
  shape.lineTo(0, 1.1);
  shape.lineTo(-0.16, 0.8);
  shape.lineTo(-0.05, 0.8);
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(Math.PI / 2); // shape +Y → board +Z, lying flat, facing up
  geometry.translate(0, 0.005, 0);
  const material = new THREE.MeshBasicMaterial({ color: 0xd8325a, side: THREE.DoubleSide });
  return new THREE.Mesh(geometry, material);
}

/** Chain-link, one diamond a tile: drawn on a transparent canvas, repeated along the fence. */
function chainLink(color: string): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size / 2, 0);
    ctx.lineTo(size, size / 2);
    ctx.lineTo(size / 2, size);
    ctx.closePath();
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

const FENCE_MESH = 0.06; // m a chain-link diamond spans

function railMeshes(cfg: SlopeConfig, terrain: Terrain): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0x8a939c, roughness: 0.35, metalness: 0.8 });
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0x3a4148, roughness: 0.6 });
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const contact = createContact();
  const boxMaterial = new THREE.MeshStandardMaterial({ color: 0x2f3a45, roughness: 0.5, metalness: 0.2 });
  terrain.rails.forEach((rail, r) => {
    const look = cfg.rails?.[r]?.look;
    const size = look?.size ?? 0.08;
    // A street railing: painted steel, its posts the same paint.
    const paint = look?.color !== undefined ? new THREE.MeshStandardMaterial({ color: look.color, roughness: 0.55, metalness: 0.3 }) : undefined;
    // A box is a flat plate as wide as its top; a rail is a square bar.
    const across = rail.width > 0 ? rail.width : size;
    const thick = rail.width > 0 ? 0.15 : size;
    for (let i = 1; i < rail.count; i++) {
      a.set(rail.x[i - 1] ?? 0, (rail.y[i - 1] ?? 0) - thick / 2, rail.z[i - 1] ?? 0);
      b.set(rail.x[i] ?? 0, (rail.y[i] ?? 0) - thick / 2, rail.z[i] ?? 0);
      const len = a.distanceTo(b);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(across, thick, len), rail.width > 0 ? boxMaterial : (paint ?? material));
      bar.position.copy(a).add(b).multiplyScalar(0.5);
      bar.lookAt(b);
      bar.castShadow = true;
      group.add(bar);
    }
    // Posts: at each point, or every `posts` m along the rail; down to the snow.
    const at: number[] = [];
    if (look?.posts) {
      const n = Math.max(1, Math.round(rail.length / look.posts));
      for (let k = 0; k <= n; k++) at.push((rail.length * k) / n);
    } else for (let i = 0; i < rail.count; i++) at.push(rail.cum[i] ?? 0);
    const post = look?.posts ? size * 0.8 : 0.06;
    const fence: number[] = [];
    const uv: number[] = [];
    for (const s of at) {
      railAt(rail, s, railPos, railTan);
      const ground = terrain.sample(railPos.x, railPos.z, contact).height;
      const h = Math.max(0.05, railPos.y - thick - ground);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(post, h, post), paint ?? postMaterial);
      mesh.position.set(railPos.x, ground + h / 2, railPos.z);
      mesh.castShadow = true;
      group.add(mesh);
      fence.push(railPos.x, railPos.y - thick, railPos.z, railPos.x, ground + 0.05, railPos.z);
      uv.push(s / FENCE_MESH / 4, (railPos.y - thick) / FENCE_MESH / 4, s / FENCE_MESH / 4, (ground + 0.05) / FENCE_MESH / 4);
    }
    if (look?.fence && at.length > 1) {
      const index: number[] = [];
      for (let k = 1; k < at.length; k++) {
        const t0 = 2 * (k - 1);
        index.push(t0, t0 + 1, t0 + 2, t0 + 1, t0 + 3, t0 + 2);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(fence, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: chainLink('#7f9a86'), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.6 }));
      group.add(mesh);
    }
  });
  return group;
}
const railPos = vec3();
const railTan = vec3();

/**
 * A box from 0 to `length` along X, its bottom and top following `bottom`/`top` at each end
 * (straight between), from `d0` to `d1` deep in Z: a slab whose top slopes, as a wing wall's does.
 */
function prism(length: number, bottom: [number, number], top: [number, number], d0: number, d1: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const pos = geometry.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const end = pos.getX(i) > 0 ? 1 : 0;
      pos.setXYZ(i, end * length, pos.getY(i) > 0 ? top[end] : bottom[end], pos.getZ(i) > 0 ? d1 : d0);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Stairs buried in snow (features.ts PropConfig): each nosing a concrete edge a few cm proud of the snow. */
function propMeshes(cfg: SlopeConfig, terrain: Terrain): THREE.Group {
  const group = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.95 });
  const contact = createContact();
  for (const prop of cfg.props ?? []) {
    const ax = Math.sin(prop.yaw);
    const az = -Math.cos(prop.yaw);
    for (let k = 0; k < prop.steps; k++) {
      const s = ((k + 0.5) * prop.run) / prop.steps;
      const x = prop.x + ax * s;
      const z = prop.z + az * s;
      const nosing = new THREE.Mesh(new THREE.BoxGeometry(prop.width, 0.06, 0.08), concrete);
      nosing.position.set(x, terrain.snow?.(x, z, contact).height ?? terrain.sample(x, z, contact).height, z);
      nosing.rotation.y = -prop.yaw;
      group.add(nosing);
    }
  }
  return group;
}

/**
 * Built wallrides (docs/walls-plan.md): each panel a plywood slab behind its face with a darker
 * cap along the top; each block (a building, a box) one solid box. Block faces are panels in the
 * sim, so they're the panels past the config's own, drawn here as the block instead.
 */
function panelMeshes(cfg: SlopeConfig, terrain: Terrain): THREE.Group {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xc79a5b, roughness: 0.8 });
  const cap = new THREE.MeshStandardMaterial({ color: 0x6b5640, roughness: 0.7 });
  const wall = new THREE.MeshStandardMaterial({ color: 0x8c8f93, roughness: 0.9 });
  const thick = 0.15;
  const a = new THREE.Vector3();
  const e = new THREE.Vector3();
  const n = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const own = cfg.panels?.length ?? 0;
  for (let i = 0; i < own; i++) {
    const p = terrain.panels[i];
    if (!p) continue;
    a.set(p.ax, p.ay, p.az);
    e.set(p.ex, p.ey, p.ez);
    n.set(p.nx, p.ny, p.nz);
    basis.makeBasis(a, e, n);
    const color = cfg.panels?.[i]?.color;
    // Coloured: concrete, a wall, drawn as thick as a wall; plywood otherwise, capped.
    const depth = color !== undefined ? 0.3 : thick;
    const face = color !== undefined ? new THREE.MeshStandardMaterial({ color, roughness: 0.9 }) : wood;
    const slab = new THREE.Mesh(prism(p.length, [0, 0], [p.height, p.heightEnd], -depth, 0), face);
    slab.quaternion.setFromRotationMatrix(basis);
    slab.position.set(p.x0, p.y0, p.z0);
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);
    if (color !== undefined) continue;
    const top = new THREE.Mesh(prism(p.length, [p.height - 0.04, p.heightEnd - 0.04], [p.height + 0.04, p.heightEnd + 0.04], -thick - 0.02, 0.02), cap);
    top.quaternion.copy(slab.quaternion);
    top.position.set(p.x0, p.y0, p.z0);
    group.add(top);
  }
  // A block: its faces (the panels after the config's own, in blockFaces order: three, four
  // without a ramp) as walls, and a roof across their tops, parallel to the snow — the roof that
  // is ridden. A ramp is snow, drawn by the terrain.
  const roofMaterial = new THREE.MeshStandardMaterial({ color: 0x5d6168, roughness: 0.9, side: THREE.DoubleSide });
  const blocks = cfg.blocks ?? [];
  let first = own;
  for (let k = 0; k < blocks.length; k++) {
    const count = blocks[k]?.ramp ? 3 : 4;
    const tint = blocks[k]?.color;
    const wallFace = tint !== undefined ? new THREE.MeshStandardMaterial({ color: tint, roughness: 0.9 }) : wall;
    const base = first;
    first += count;
    for (let f = 0; f < count; f++) {
      const p = terrain.panels[base + f];
      if (!p) continue;
      a.set(p.ax, p.ay, p.az);
      e.set(p.ex, p.ey, p.ez);
      n.set(p.nx, p.ny, p.nz);
      basis.makeBasis(a, e, n);
      const side = new THREE.Mesh(new THREE.BoxGeometry(p.length, p.height, thick), wallFace);
      side.quaternion.setFromRotationMatrix(basis);
      side.position.set(p.x0, p.y0, p.z0).addScaledVector(a, p.length / 2).addScaledVector(e, p.height / 2).addScaledVector(n, -thick / 2);
      side.castShadow = true;
      group.add(side);
    }
    // Roof corners: the tops of the two long faces, each end.
    const s0 = terrain.panels[base];
    const s1 = terrain.panels[base + 1];
    if (!s0 || !s1) continue;
    const top = (p: typeof s0, t: number): number[] => [p.x0 + p.ax * t + p.ex * p.height, p.y0 + p.ay * t + p.ey * p.height, p.z0 + p.az * t + p.ez * p.height];
    const quad = [...top(s0, 0), ...top(s0, s0.length), ...top(s1, s1.length), ...top(s1, 0)];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(quad, 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    const roof = new THREE.Mesh(geometry, roofMaterial);
    roof.receiveShadow = true;
    group.add(roof);
  }
  return group;
}

/** `cell` is the coarse grid size in m — larger for a park scaled up, whose features are too. */
export function createScene(cfg: SlopeConfig, terrain: Terrain, camera: THREE.PerspectiveCamera): SceneView {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  // CSS sizes the canvas to the screen (index.html); `resize` matches the drawing buffer to
  // it. Sized from innerHeight instead, iPad Safari left a band at the bottom when its
  // toolbars changed the visible height without a resize event.
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.domElement.id = 'view';
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const light = createLight(scene, renderer);

  // The camera looks along the snow at a grazing angle; without anisotropic filtering the
  // texture smears to flat white a few metres out and the ground stops showing speed.
  const snow = groundMaterial(renderer.capabilities.getMaxAnisotropy());
  let slope = createTerrainMesh(cfg, terrain, snow);
  let markers = slopeMarkers(cfg, terrain);
  let rails = railMeshes(cfg, terrain);
  let panels = panelMeshes(cfg, terrain);
  let props = propMeshes(cfg, terrain);
  let edges = edgeLines(cfg, terrain);
  scene.add(slope.group, markers, rails, edges, panels, props);
  let size = { width: cfg.width, length: cfg.length };
  // Pose mode: an arrow under the rider along the direction of travel, down the hill, to set
  // a grab's turn against.
  const downhill = downhillArrow();
  downhill.visible = false;
  scene.add(downhill);
  const skyColour = scene.background as THREE.Color;
  const stageColour = new THREE.Color(0xeef2f6);
  const fog = scene.fog;
  let scenery: Scenery | undefined;
  let staged = false;
  // What stands on the terrain (sim/obstacles.ts): trees and lifts, rebuilt with it. The lifts'
  // far part goes in the scenery's far pass when there is one.
  let trees: THREE.InstancedMesh | undefined;
  let treeSnow = 0; // params.light.treeSnow as last drawn, for trees rebuilt between frames
  let lifts: LiftMeshes | undefined;
  const placeFar = (): void => {
    if (lifts) (scenery ? scenery.scene : scene).add(lifts.far);
  };
  const setStanding = (t: Terrain): void => {
    if (trees) {
      scene.remove(trees);
      trees.geometry.dispose();
      (trees.material as THREE.Material).dispose();
      trees.dispose();
    }
    lifts?.dispose();
    trees = t.obstacles && t.obstacles.trees > 0 ? createTreeMesh(t.obstacles, treeSnow) : undefined;
    lifts = t.lifts ? createLiftMeshes(t.lifts) : undefined;
    if (trees) scene.add(trees);
    if (lifts) scene.add(lifts.near);
    placeFar();
    showStanding();
  };
  const showStanding = (): void => {
    if (trees) trees.visible = !staged;
    if (lifts) lifts.near.visible = lifts.far.visible = !staged;
  };
  setStanding(terrain);

  const rig = createRig();
  scene.add(rig.root);
  const drivers = neutralDrivers();

  const roll = new THREE.Quaternion();
  const tumble = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const railAxis = new THREE.Vector3();
  const tumbleAxis = new THREE.Vector3(1, 0.3, 0).normalize();
  let tumbleAngle = 0;
  const edgeUp = new THREE.Vector3();
  let flipAmount = 0; // 0..1 how far into any flip's tuck/layout shape the body is, eased
  let flipShape = 0; // −1 barrel roll over the heels .. +1 over the toes, the side flip's body shape, eased in and out
  // Touchdown: the board is drawn from its air attitude onto the slope over a short blend
  // instead of jumping there in one tick. Render only — the sim judged the landing at contact.
  const landOffset = new THREE.Quaternion();
  const lastBase = new THREE.Quaternion();
  const baseInverse = new THREE.Quaternion();
  const noTurn = new THREE.Quaternion();
  let lastMode = '';
  let leanRoll = 0; // rad of the body's edge roll last drawn on snow, carried into the air off it
  let edgeRel = 0; // rad the board was rolled past it under the body, carried with it

  const neutral = neutralDrivers();
  const base = neutralDrivers();
  // Tip-up scratch: the board pitch pivots on the hand point (rig.ts), so the root is shifted
  // to keep one board point where the sim put it — the pressed tip of a butter on the snow,
  // the contact point of a press over the rail. `pinZ` is that point on board Z; 0 is none.
  let pinZ = 0;
  // 0..1, how much the rail pose is a blunt — read again for the board's pitch.
  let railBlunt = 0;
  // The grab's turn of the whole rider (sim grabs.ts `yaw`), applied to the root after the
  // drivers — the sim's board turns by the same, so the landing judges what is drawn.
  let grabYaw = 0;
  const tip = new THREE.Vector3();
  const pivot = new THREE.Vector3();
  const pitchQuat = new THREE.Quaternion();
  const lateral = new THREE.Vector3(-1, 0, 0);
  const body = neutralDrivers();

  /**
   * Gameplay → drivers. The body blends toward the grab anchors by grip; the gripping
   * hand, the grips and the board's attitude come straight from the sim, so the board that
   * is drawn is the board the landing test judges. Everything that moves is a spring on the
   * sim tick (secondary.ts), never a per-frame integration (§7.6).
   */
  const pressScratch = neutralDrivers();
  const baseMirror = neutralDrivers();
  const slideScratch = neutralDrivers();
  /** Blend the body keys toward a pose; elbow poles the short way round, since they wrap. */
  const blendToward = (out: RigDrivers, to: RigDrivers, w: number): void => {
    for (const k of BODY_KEYS) {
      let d = to[k] - out[k];
      if (k === 'frontElbowPole' || k === 'backElbowPole') d = Math.atan2(Math.sin(d), Math.cos(d));
      out[k] += d * w;
    }
  };

  // Riding pose to grab pose: legs on their ramp, the rest on the body's; elbow poles the
  // short way round — mirrored, a riding pole at +π against a grab's near −π swept the
  // elbow through a whole turn.
  const blendGrab = (from: RigDrivers, to: RigDrivers, legs: number, rest: number): void => {
    for (const k of BODY_KEYS) {
      let d = to[k] - from[k];
      if (k === 'frontElbowPole' || k === 'backElbowPole') d = Math.atan2(Math.sin(d), Math.cos(d));
      drivers[k] = from[k] + d * (LEG_SET.has(k) ? legs : rest);
    }
  };

  const armToward = (front: boolean, from: RigDrivers, to: RigDrivers, w: number): void => {
    if (front) {
      drivers.frontShoulderSwing = from.frontShoulderSwing + (to.frontShoulderSwing - from.frontShoulderSwing) * w;
      drivers.frontShoulderOut = from.frontShoulderOut + (to.frontShoulderOut - from.frontShoulderOut) * w;
      drivers.frontElbow = from.frontElbow + (to.frontElbow - from.frontElbow) * w;
      drivers.frontElbowPole = from.frontElbowPole + Math.atan2(Math.sin(to.frontElbowPole - from.frontElbowPole), Math.cos(to.frontElbowPole - from.frontElbowPole)) * w;
    } else {
      drivers.backShoulderSwing = from.backShoulderSwing + (to.backShoulderSwing - from.backShoulderSwing) * w;
      drivers.backShoulderOut = from.backShoulderOut + (to.backShoulderOut - from.backShoulderOut) * w;
      drivers.backElbow = from.backElbow + (to.backElbow - from.backElbow) * w;
      drivers.backElbowPole = from.backElbowPole + Math.atan2(Math.sin(to.backElbowPole - from.backElbowPole), Math.cos(to.backElbowPole - from.backElbowPole)) * w;
    }
  };

  const driveFromSim = (view: RiderView, params: Params, secondary: Secondary): void => {
    const r = params.rig;
    const grounded = view.mode === 'grounded' || view.mode === 'walled';

    base.hipY = secondary.hipY;
    // On snow the hips lean into the edge; on a rail they carry the balance — the lean you
    // are fighting is the one you see. In the air lx is spin, not lean.
    // The rail's side (the way a positive lean falls) is −cos(slide) on board X and
    // sin(slide) on board Z, so the hips shift toward the side you are falling to.
    // In the rail trick model the balance is already over the edges (+ heel, board +X) and
    // the hips sit over the contact point instead of following the stick.
    const railed = view.mode === 'railed';
    const trick = railed && params.rail.trickModel >= 0.5;
    const c = railed ? Math.cos(view.slide) : 0;
    const sn = railed ? Math.sin(view.slide) : 0;
    if (trick) {
      // The lean and the press shift go on after the slide poses below, not into base.
      base.hipX = 0;
      base.hipZ = 0;
      base.spineSide = 0;
    } else {
      base.hipX = grounded ? view.edge * r.edgeHipShift : railed ? -c * view.balance * r.railLean : 0;
      // A press is a weight shift onto the snow; in the air stick Y is a flip, not a lean.
      const press = view.stance * (1 - secondary.inAir);
      base.hipZ = press * r.stanceHipShift + sn * view.balance * r.railLean;
      base.spineSide = press * r.stanceSpineSide;
    }
    base.spineBend = r.spineBendBase + view.compress * r.compressSpineBend;
    // Riders look down the hill, not straight across the board: toward the nose, or the
    // tail riding switch. A grab's anchor carries its own head and takes over as it comes on.
    base.headYaw = view.switchRide ? -r.rideHeadYaw : r.rideHeadYaw;

    // Body leads, hand commits later — the grab path stays reachable the whole way (rig.ts).
    // Within the body the legs lead: the knees pull the board up, then the chest folds to it.
    const bodyWeight = smoothstep(view.grip);
    const legWeight = smoothstep(legGrip(view.grip, params));
    const handWeight = gripWeight(view.grip, params.grab.gripDelay);
    // Stick model 2 names its grab: that anchor's pose exactly, hand where it was authored.
    const named = params.grab.stickModel >= 2 ? GRABS[view.grabId]?.name : undefined;
    const anchor = named ? ANCHORS[named] : undefined;
    if (named && anchor) namedGrabBody(body, named, view.tweak);
    else grabBody(body, view.grabEdge, view.grabT, view.tweak);
    // The gripping arm's drivers were authored for a hand on the board, where they only steer
    // the elbow; as a free arm they fling the hand out wide. So that arm stays in the riding
    // pose until the hand commits and moves into the grab with it, elbow the short way round.
    if (!view.grabSwitch) {
      blendGrab(base, body, legWeight, bodyWeight);
      armToward(view.grabFront, base, body, handWeight);
    } else {
      // A switch grab is the regular grab mirrored nose-for-tail — the whole way in, not just
      // its end pose. So the blend runs in the regular grab's frame (the riding pose mirrored
      // into it) and the result is mirrored back, carrying the grip it is drawn with: the
      // mirror turns a gripping arm's elbow pole differently from a free arm's. Mirroring only
      // the grab pose, grip-less, broke the held elbow the wrong way on every switch grab, and
      // blending two differently-mirrored poles swung it backward on the way in.
      copyDrivers(baseMirror, base);
      baseMirror.frontGrip = 0;
      baseMirror.backGrip = 0;
      mirrorDrivers(baseMirror);
      blendGrab(baseMirror, body, legWeight, bodyWeight);
      armToward(view.grabFront, baseMirror, body, handWeight);
      // The gripping arm mirrors by the gripping rule throughout; the rig turns its free-arm
      // bend by π to match (Rig.poleFlip). Grips are set for real further down.
      drivers.frontGrip = view.grabFront ? 1 : 0;
      drivers.backGrip = view.grabFront ? 0 : 1;
      mirrorDrivers(drivers);
    }
    rig.poleFlip.front = view.grabSwitch && !view.grabFront;
    rig.poleFlip.back = view.grabSwitch && view.grabFront;
    if (trick) {
      // Slide poses (poses.ts): across the rail toward the toes is the backside
      // boardslide (open), toward the heels the frontside (blind) — travel in board frame is (sin slide, ·, cos slide)
      // with +X the heel. Weight on an end blends toward the press, mirrored for the tail.
      const across = smoothstep((Math.abs(sn) - 0.3) / 0.6);
      const slidePose = sn < 0 ? ANCHORS.backsideBoardslide : ANCHORS.frontsideBoardslide;
      if (slidePose && across > 0) {
        // Posed with the board yawed under the body (shifty); in play the sim owns the
        // board, so the same relative turn goes on the hips.
        copyDrivers(slideScratch, slidePose);
        // Came in riding switch: same board on the rail, but the lead is the tail side, so
        // the pose mirrors nose-for-tail — head over the other shoulder, lead arm swapped.
        if (view.switchRide) mirrorDrivers(slideScratch);
        slideScratch.hipYaw -= slideScratch.shifty;
        blendToward(drivers, slideScratch, across);
      }
      // Weight on an end. Along the rail it's a press. Across it, the rail under a foot is
      // a blunt (nose blunt under the front foot), out at a tip a noseslide or tailslide —
      // each its own anchor, authored for the nose and mirrored for the tail.
      const end = Math.abs(view.railContact);
      const pressAmount = smoothstep(end / Math.max(params.rail.pressMax, 1e-3));
      const onEnd = smoothstep((end - r.slideEndMin) / Math.max(r.slideEndMin, 1e-3)) * across;
      const tipward = smoothstep((end - r.bluntContact) / Math.max(r.slideContact - r.bluntContact, 1e-3));
      railBlunt = onEnd * (1 - tipward);
      const toEnd = (endPose: RigDrivers | undefined, w: number): void => {
        if (!endPose || w <= 0) return;
        copyDrivers(pressScratch, endPose);
        if (view.railContact < 0) mirrorDrivers(pressScratch);
        blendToward(drivers, pressScratch, w);
      };
      toEnd(ANCHORS.press, pressAmount * (1 - across));
      toEnd(ANCHORS.noseBlunt, railBlunt);
      toEnd(ANCHORS.noseslide, onEnd * tipward);
      // The lean you are fighting, and the hips over the contact, on top of whatever pose.
      drivers.hipX += view.balance * r.railLean;
      drivers.hipZ += view.railContact * r.pressHipShift;
      drivers.spineSide += view.railContact * r.stanceSpineSide;
    }
    // The hunch rides on top of whatever the grab asks for, not under it: the anchors were
    // authored straight-backed, and a grab shouldn't sit the rider up. Wind-up and lead
    // (below, with the hands) likewise, until a hand grips.
    drivers.spineCurl += r.spineCurlBase + view.compress * r.compressSpineCurl + secondary.airCrouch * r.airSlouch;
    drivers.spineBend += secondary.airCrouch * r.airFold;
    drivers.headYaw += secondary.head;
    drivers.hipX += secondary.swayX;
    drivers.hipZ += secondary.swayZ;
    // The body lags the board's tilt on the snow and folds over the knees on a landing,
    // bending at the hips (secondary.ts, stepLanding).
    drivers.hipRoll += secondary.landNose;
    drivers.pelvisPitch += secondary.landHeel;
    drivers.spineBend += secondary.landFold;
    // Carving posture (two-stick spec §8): legs and torso shape the turn apart. Heelside you
    // sit toward the heel and fold the chest forward over the toes; toeside the knees drive
    // at the snow while the hips stay over the board and the chest stays tall. The torso
    // tipping back toward the outside of the turn is the angulation. The board's edge roll
    // already tips the whole rider; this is the shape inside it.
    const load = grounded ? carveLoad(secondary, params) * (1 - secondary.inAir) : 0;
    const heel = Math.max(0, load);
    const toe = Math.max(0, -load);
    drivers.hipX += heel * r.heelSit + toe * r.toeHipBack;
    drivers.spineBend += load * r.angulation;
    drivers.kneeSplay -= toe * r.toeKneeDrive;
    // Posture: the tuck folds the chest over the knees, standing tall straightens it. Stood
    // back in a loaded carve is the sharp carve instead: the hips drop and the body lays into
    // the turn, folded over on the heels, knees driven on the toes — standing tall fades out.
    const back = Math.max(0, -view.posture);
    const drive = back * Math.abs(load);
    drivers.spineBend += view.posture > 0 ? view.posture * r.tuckFold : view.posture * r.tallFold * (1 - Math.abs(load));
    drivers.hipY -= drive * r.driveDrop;
    drivers.spineBend += back * heel * r.driveFold;
    drivers.kneeSplay -= back * toe * r.toeKneeDrive;
    // Heel edge: a board goes onto its heels by the shins leaning back on the highbacks, not
    // by the ankles folding toward the toes. So with the board on that edge the shins stand
    // at the highback's lean and the bend goes to the knees and hips: sat back over the heel
    // edge — part of the way the hips' height asks (`rig.highback`; all of it is a chair) —
    // the knees opening along the board, the chest coming forward to stay over it.
    // The feet are bolted in, so where the hips sit is what sets the shin: knee off the ankle
    // along the shin, hip off the knee by the thigh, at the height the hips already have.
    const heelEdge = grounded ? Math.max(0, -(leanRoll + edgeRel)) : 0;
    const onHighbacks = r.highback * smoothstep(heelEdge / Math.max(r.highbackEdge, 1e-3)) * (1 - secondary.inAir);
    if (onHighbacks > 0) {
      // The shin's lean toward the toes, from the body's up: the board is rolled `edgeRel`
      // under the body, and the highback with it.
      const shinLean = r.highbackLean + edgeRel;
      const rise = r.hipHeight + drivers.hipY - ANKLE_HEIGHT - r.shin * Math.cos(shinLean);
      const back = Math.sqrt(Math.max(0, r.thigh * r.thigh - rise * rise));
      const sit = BOARD.bootSetback - r.shin * Math.sin(shinLean) + back;
      if (sit > drivers.hipX) {
        const moved = Math.min((sit - drivers.hipX) * onHighbacks, r.highbackSitMax);
        drivers.hipX += moved;
        drivers.spineBend += moved * r.highbackFold;
      }
      // Knees apart: the pole swings from the toes toward the board's ends.
      drivers.kneeSplay += (onHighbacks / Math.max(r.highback, 1e-3)) * r.highbackSplay;
    }
    // Skating: each push a dip and a lean over the front foot, up again by the next.
    if (grounded && view.push > 0 && params.skate.interval > 0) {
      const bob = Math.sin(Math.PI * Math.min(1, view.push / params.skate.interval));
      drivers.hipY -= bob * r.pushDrop;
      drivers.spineBend += bob * r.pushFold;
    }
    // Flip, drawn. The shape is the rotation speed, as it is in the sim: tucked (stick
    // toward the flip, or over the top) is a ball and turns fast, opened out is long and slow.
    // On top, which way over: a heelside roll arches back with the head thrown back looking for the
    // landing, a toeside roll folds toward the toes, chin in. A grab takes over from all of it.
    const side = flipShape * (1 - view.grip);
    const flipping = flipAmount * (1 - view.grip);
    const wild = Math.max(0, -side);
    const tame = Math.max(0, side);
    const compact = flipping * Math.max(0, Math.min(1, (view.tuck - 1) / Math.max(params.air.tuckGain, 1e-3)));
    const opened = flipping * Math.max(0, Math.min(1, (1 - view.tuck) / Math.max(params.air.openGain, 1e-3)));
    drivers.hipY += opened * r.flipOpenStretch - compact * r.flipTuckDrop;
    drivers.spineBend += compact * r.flipTuckFold + tame * r.toeFlipFold - wild * r.heelFlipArch;
    drivers.spineCurl += tame * r.toeFlipCurl - wild * r.heelFlipCurl;
    drivers.headPitch += wild * r.heelFlipHead - tame * r.toeFlipHead;

    const front = view.grabFront;
    const handEdge = anchor ? (front ? anchor.frontHandEdge : anchor.backHandEdge) : view.grabEdge;
    const handT = anchor ? (front ? anchor.frontHandT : anchor.backHandT) : view.grabT;
    drivers.frontHandEdge = front ? handEdge : neutral.frontHandEdge;
    drivers.frontHandT = front ? handT : neutral.frontHandT;
    drivers.frontGrip = front ? handWeight : 0;
    drivers.backHandEdge = front ? neutral.backHandEdge : handEdge;
    drivers.backHandT = front ? neutral.backHandT : handT;
    drivers.backGrip = front ? 0 : handWeight;
    if (view.grabSwitch) {
      // Hands only: the body above already carries its mirror.
      const fe = drivers.frontHandEdge;
      const ft = drivers.frontHandT;
      const fg = drivers.frontGrip;
      drivers.frontHandEdge = drivers.backHandEdge;
      drivers.frontHandT = 1 - drivers.backHandT;
      drivers.frontGrip = drivers.backGrip;
      drivers.backHandEdge = fe;
      drivers.backHandT = 1 - ft;
      drivers.backGrip = fg;
    }

    // Body sequencing (shoulders' twist and hips' yaw, both measured from the board; spine
    // twist is shoulders against hips) and the loose arms, faded out under a grab: a gripping hand is pinned to
    // the board, and its elbow aims from the shoulder drivers in chest space, so the chest
    // twisting off the board or the arm swinging round would carry the elbow across the
    // shoulder-to-hand line and break it backward. A rider holding the board turns with it.
    // Gone by the time the hand commits (`gripDelay` into the grab), so a gripping arm is
    // always the authored pose.
    const held = 1 - smoothstep(view.grip / Math.max(params.grab.gripDelay, 1e-3));
    const frontGrabs = view.grabFront !== view.grabSwitch;
    const fg = frontGrabs ? held : 1;
    const bg = frontGrabs ? 1 : held;
    drivers.hipYaw += secondary.hipYaw * held;
    drivers.spineTwist += (secondary.twist - secondary.hipYaw) * held;
    // Arms swung round as a pair: a turn about board up carries the front arm (nose side)
    // toward the heel, back in its swing, and the back arm toward the toes, forward.
    // Opened out along the board — Out is negative outward on both arms. Loose body: arms
    // trail the board's acceleration (secondary.ts); toward the nose is − Out on the front
    // arm, + on the back.
    drivers.frontShoulderSwing -= (secondary.armYaw + secondary.armX) * fg;
    drivers.backShoulderSwing += (secondary.armYaw - secondary.armX) * bg;
    drivers.frontShoulderOut -= (secondary.armOpen + secondary.armZ) * fg;
    drivers.backShoulderOut += (secondary.armZ - secondary.armOpen) * bg;
    // Tucked (two sticks), the arms come in: forward and bent, close to the knees.
    const tucked = Math.max(0, view.posture);
    drivers.frontShoulderSwing += tucked * r.tuckArmSwing * fg;
    drivers.backShoulderSwing += tucked * r.tuckArmSwing * bg;
    drivers.frontElbow += tucked * r.tuckElbow * fg;
    drivers.backElbow += tucked * r.tuckElbow * bg;
    // Flip arms (above): reaching for the shins tucked, up over the head opened out.
    const flipArms = compact * r.flipTuckArms + opened * r.flipOpenArms;
    drivers.frontShoulderSwing += flipArms * fg;
    drivers.backShoulderSwing += flipArms * bg;
    drivers.frontElbow += compact * r.tuckElbow * fg;
    drivers.backElbow += compact * r.tuckElbow * bg;
    // Carving arms: forward as counterweight to a heelside sit; past `handDragLoad` the
    // trailing hand reaches toward the snow inside the turn — behind on the heel side, out
    // over the toes on the toe side — and the lead arm lifts against it. + Swing is toward
    // the toes. Riding switch the trailing arm is the front one.
    const drag = smoothstep((Math.abs(load) - r.handDragLoad) / Math.max(1 - r.handDragLoad, 1e-3)) * r.handDrag;
    const trailing = -Math.sign(load) * drag;
    const leading = 0.5 * Math.sign(load) * drag;
    drivers.frontShoulderSwing += (heel * r.heelArms + (view.switchRide ? trailing : leading)) * fg;
    drivers.backShoulderSwing += (heel * r.heelArms + (view.switchRide ? leading : trailing)) * bg;

    const a = named
      ? grabAttitude(view.grabId, view.grip, view.tweak, params)
      : boardAttitude(view.grabEdge, view.grabT, view.grip, view.tweak, params);
    grabYaw = view.grabSwitch ? -a.yaw : a.yaw;
    // A butter tips the board onto the pressed end: nose press is nose down.
    const butter = grounded ? butterAmount(view.stance, view.speed, params) : 0;
    const butterTip = butter > 0 ? Math.sign(view.stance) : 0;
    drivers.boardPitch = view.grabSwitch ? -a.pitch : a.pitch;
    pinZ = butterTip * BOARD_HALF;
    // Ollie and nollie, drawn: crouching on a press the board tips onto that end, and just
    // after the pop the other end snaps up — nose up off the tail, tail up off the nose —
    // then levels. Pivots on the end that popped. Render only: the landing test reads the
    // sim's board, and the snap is gone `rig.popPitchTime` into the air.
    // The poke (two sticks, right stick Y in the air): the board the landing test judges.
    drivers.boardPitch += view.airPitch;
    // The butter and the pop's tip, one eased value (secondary.ts), so takeoff carries the
    // press into the snap. A grab coming on takes the board's attitude over, pivoting on the hand.
    const popTip = trick ? 0 : secondary.tip;
    if (popTip !== 0) {
      drivers.boardPitch += popTip;
      if (butter === 0 && view.grip === 0) pinZ = popTip > 0 ? -BOARD_HALF : BOARD_HALF;
    }
    if (trick) {
      // A press tips the board onto its contact point: nose press, nose down.
      drivers.boardPitch -= view.railContact * r.pressPitch;
      // A blunt stands the board up on the rail: the free end high.
      drivers.boardPitch -= Math.sign(view.railContact) * railBlunt * r.bluntPitch;
      pinZ = view.railContact * params.rail.boardHalf; // where the sim put the contact
    }
    drivers.tweakRoll = a.roll;
    drivers.shifty = view.shifty;
    drivers.stanceScale = neutral.stanceScale;
  };

  return {
    get ground() {
      return slope;
    },
    renderer,
    light,
    scene,
    rider: rig.root,
    drivers,
    strain: rig.strain,
    joints: rig.joints,
    shortfall: rig.shortfall,
    legSpan: rig.legSpan,
    elbowAt: rig.elbowAt,

    updateRider(view, params, poseMode, secondary, dt) {
      const frameDt = Math.min(dt, MAX_FRAME_DT);
      // The suck-up draws the board up off the body's path (air.suckUp); the hips came down by as much.
      rig.root.position.set(view.position.x + secondary.drawX, view.position.y + secondary.drawY, view.position.z + secondary.drawZ);
      // Tumble winds down with the slide rather than spinning at a fixed rate forever.
      // A crash that stops dead (a tree) still goes down: the tumble turns at least `fallRate`
      // until the rider is over by `fallAngle`, however slow the slide.
      if (view.mode === 'bailed') {
        const slide = Math.min(view.speed / params.bail.tumbleSpeedRef, 1) * params.bail.tumbleRate;
        tumbleAngle += Math.max(slide, tumbleAngle < params.bail.fallAngle ? params.bail.fallRate : 0) * frameDt;
      } else tumbleAngle = 0;
      // How far into a side flip's shape the body is: the roll rate against a full flip's,
      // eased so it comes on after the pop and lets go after touchdown rather than snapping.
      const flipTarget = view.mode === 'airborne' ? Math.max(-1, Math.min(1, view.flipRoll / Math.max(params.air.flipRate, 1e-6))) : 0;
      flipShape = poseMode ? 0 : flipShape + (flipTarget - flipShape) * (1 - Math.exp(-params.rig.flipShapeRate * frameDt));
      const amountTarget = view.mode === 'airborne' ? Math.min(1, Math.hypot(view.flipRoll, view.flipPitch) / Math.max(params.air.flipRate, 1e-6)) : 0;
      flipAmount = poseMode ? 0 : flipAmount + (amountTarget - flipAmount) * (1 - Math.exp(-params.rig.flipShapeRate * frameDt));

      // The sim owns board orientation — grounded it is slaved to the terrain, airborne
      // it carries angular momentum. Render just reads it.
      const q = view.spinFrame;
      rig.root.quaternion.set(q.x, q.y, q.z, q.w);
      const onSnow = view.mode === 'grounded' || view.mode === 'walled';
      if (!poseMode && onSnow && lastMode === 'airborne') {
        // drawn = offset · sim, so at touchdown offset = last air attitude · sim⁻¹.
        landOffset.copy(lastBase).multiply(baseInverse.copy(rig.root.quaternion).invert());
      } else if (!onSnow) landOffset.identity();
      lastBase.copy(rig.root.quaternion);
      lastMode = view.mode;
      if (Math.abs(landOffset.w) < 1 - 1e-7) {
        const blend = view.landing === 'sketchy' ? params.rig.landBlendSketchy : params.rig.landBlendClean;
        landOffset.slerp(noTurn, 1 - Math.exp((-3 * frameDt) / Math.max(blend, 1e-3)));
        rig.root.quaternion.premultiply(landOffset);
      }

      // Edge roll is cosmetic and only means anything on snow — and for the first of an air
      // off it: the rider leaves the lip still banked over the edge they left from, back over
      // the heels or out over the toes, and comes level over `rig.takeoffLean`.
      if ((view.mode === 'grounded' || view.mode === 'walled') && !view.onPanel) {
        // Local +X is the heel side (design §1), so a toe edge tips −X down. The board is on
        // the edge the stick asks for at once; the body stands along the felt up and follows
        // (secondary.ts, edgeTilt). The root carries the body's lean, the rig rolls the board
        // the rest. Rolled about its middle the low edge would sink into the snow, so the
        // board is lifted onto it, along the slope's own up.
        const r = params.rig;
        const tilt = edgeTilt(view.edge, secondary, params);
        leanRoll = tilt.body;
        edgeRel = tilt.board - tilt.body;
        edgeUp.set(0, 1, 0).applyQuaternion(rig.root.quaternion);
        roll.setFromAxisAngle(zAxis, leanRoll);
        rig.root.quaternion.multiply(roll);
        rig.root.position.addScaledVector(edgeUp, Math.sin(Math.abs(tilt.board)) * BOARD_WAIST_HALF * r.edgeLift);
        rig.edgeTip = edgeRel;
      } else if (view.mode === 'airborne' && (leanRoll !== 0 || edgeRel !== 0) && view.airTime < params.rig.takeoffLean) {
        const t = view.airTime / params.rig.takeoffLean;
        const left = 1 - t * t * (3 - 2 * t);
        roll.setFromAxisAngle(zAxis, leanRoll * left);
        rig.root.quaternion.multiply(roll);
        rig.edgeTip = edgeRel * left;
      } else {
        leanRoll = 0;
        edgeRel = 0;
        rig.edgeTip = 0;
      }
      if (view.mode === 'railed') {
        // Tip the whole rider about the rail toward the side the lean is falling to —
        // the balance you are fighting, readable at a glance. The rail in board-local
        // axes is (sin slide, 0, cos slide).
        // Trick model: the lean is over the edges, so the tip is about the board's own axis.
        if (params.rail.trickModel >= 0.5) railAxis.set(0, 0, -1);
        else railAxis.set(Math.sin(view.slide), 0, Math.cos(view.slide));
        roll.setFromAxisAngle(railAxis, view.balance * params.rig.railTilt);
        rig.root.quaternion.multiply(roll);
      }
      if (view.mode === 'bailed') {
        tumble.setFromAxisAngle(tumbleAxis, tumbleAngle);
        rig.root.quaternion.multiply(tumble);
      }

      // Pose mode leaves the drivers alone — they are the thing being authored.
      pinZ = 0;
      grabYaw = 0;
      if (!poseMode) driveFromSim(view, params, secondary);
      // The arrow down the hill keeps the rider's frame before the turn: the turn is measured
      // against it. In pose mode the turn is the driver being authored; in play, the grab's.
      downhill.position.copy(rig.root.position);
      downhill.quaternion.copy(rig.root.quaternion);
      const turn = poseMode ? drivers.turn : grabYaw;
      if (turn !== 0) {
        roll.setFromAxisAngle(yAxis, turn);
        rig.root.quaternion.multiply(roll);
      }
      if (!poseMode && drivers.shifty !== 0) {
        // A hand holding the board can't let it yaw away under a still body: that much of
        // the shifty turns the whole rider instead, about the same axis, and only the rest
        // twists the board under the hips. The sim's board is the same either way.
        const held = Math.min(1, Math.max(drivers.frontGrip, drivers.backGrip));
        const turn = drivers.shifty * params.rig.shiftyGrabTurn * held;
        if (turn !== 0) {
          drivers.shifty -= turn;
          roll.setFromAxisAngle(yAxis, turn);
          rig.root.quaternion.multiply(roll);
        }
        // An air shifty is the body splitting, not the board turning under a still one: the
        // hips go part of the way with the board and the shoulders counter-rotate against it.
        // Not the speed check's skid (shiftPivot), where the body stays down the line.
        if (view.mode === 'airborne' && view.shiftPivot === 0) {
          drivers.hipYaw += drivers.shifty * params.rig.shiftyHipFollow;
          drivers.spineTwist -= drivers.shifty * (params.rig.shiftyHipFollow + params.rig.shiftyCounter);
        }
      }
      if (pinZ !== 0) {
        // Where the pressed tip ends up after the rig pitches the board about the hand
        // point, and the root moved back by that much so the tip stays on the snow.
        const useFront = drivers.frontGrip >= drivers.backGrip;
        edgePoint(pivot, useFront ? drivers.frontHandEdge : drivers.backHandEdge, useFront ? drivers.frontHandT : drivers.backHandT);
        pitchQuat.setFromAxisAngle(lateral, drivers.boardPitch);
        tip.set(0, 0, pinZ).sub(pivot).applyQuaternion(pitchQuat).add(pivot);
        tip.z -= pinZ;
        tip.applyQuaternion(rig.root.quaternion);
        rig.root.position.sub(tip);
      }

      rig.shiftPivot = view.shiftPivot;
      rig.apply(drivers, params);

      // Cloth (9c): springs from Secondary, flutter from sim time and speed. Still in pose
      // mode, so the pose being authored isn't blowing about.
      const still = poseMode;
      rig.cloth.skirt.rotation.set(still ? 0 : secondary.skirtX, 0, still ? 0 : secondary.skirtZ);
      rig.cloth.hood.rotation.set(still ? 0 : secondary.hoodX, 0, still ? 0 : secondary.hoodZ);
      flutter.uTime.value = view.time;
      flutter.uAmp.value = still ? 0 : Math.min(view.speed * params.cloth.flutterPerSpeed, params.cloth.flutterMax);
    },

    setStage(clean) {
      staged = clean;
      showStanding();
      slope.group.visible = !clean;
      markers.visible = !clean;
      scene.fog = clean ? null : fog;
      scene.background = clean ? stageColour : skyColour;
      light.sky.visible = !clean;
      // Reach diagnostics belong to authoring, not to play.
      rig.showReach(clean);
      downhill.visible = clean;
    },

    updateLight(camera, params) {
      light.update(camera, params);
      treeSnow = params.light.treeSnow;
      if (trees && trees.userData.snow !== treeSnow) snowTrees(trees, treeSnow);
      SURFACE.drift.value = params.surface.drift;
      SURFACE.driftSize.value = params.surface.driftSize;
    },

    setScenery(file) {
      scenery?.dispose();
      scenery = file ? createScenery(file, light) : undefined;
      if (!scenery) scene.add(light.sky); // without scenery the sky is the park's own again
      placeFar();
    },

    draw(camera, params) {
      if (!scenery || staged) {
        renderer.render(scene, camera);
        return;
      }
      scenery.drawFar(renderer, camera, params);
      // The park's haze matches the mountains' so it doesn't fade out in front of them.
      if (fog instanceof THREE.Fog) {
        fog.near = params.light.hazeNear;
        fog.far = params.light.hazeFar;
      }
      // A colour background clears the frame even with autoClear off: drop it for this pass.
      const background = scene.background;
      scene.background = null;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = true;
      scene.background = background;
    },

    setDressed(on) {
      rig.setDressed(on);
    },

    setPark(next, nextTerrain, changed) {
      setStanding(nextTerrain);
      if (next.width === size.width && next.length === size.length) {
        slope.invalidate(nextTerrain, changed);
      } else {
        const visible = slope.group.visible;
        scene.remove(slope.group);
        slope.dispose();
        slope = createTerrainMesh(next, nextTerrain, snow);
        slope.group.visible = visible;
        scene.add(slope.group);
        size = { width: next.width, length: next.length };
      }
      // Markers, rails and paint are cheap: rebuilt whole.
      const visible = markers.visible;
      for (const g of [markers, rails, edges, panels, props]) disposeGroup(scene, g);
      markers = slopeMarkers(next, nextTerrain);
      markers.visible = visible;
      rails = railMeshes(next, nextTerrain);
      panels = panelMeshes(next, nextTerrain);
      props = propMeshes(next, nextTerrain);
      edges = edgeLines(next, nextTerrain);
      scene.add(markers, rails, edges, panels, props);
    },

    resize() {
      const w = renderer.domElement.clientWidth || innerWidth;
      const h = renderer.domElement.clientHeight || innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    },
  };
}
