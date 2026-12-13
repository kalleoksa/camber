import * as THREE from 'three';
import type { InputSnapshot } from '../input/snapshot.ts';
import type { Params } from '../sim/params.ts';

/**
 * Fly mode: a free camera over the park, for moving the start from the pad (main.ts holds the
 * game while it is on). The left stick flies over the ground, the right stick looks, the
 * triggers pull it out from and in toward what it looks at; a marker lies on the snow where the view meets it — the start,
 * were it set now — with an arrow the way runs would set off. Render-side only: the sim never
 * sees any of this, only the spawn main.ts builds from `spot`.
 */
export type Fly = {
  /** Where the start would be. `heading` as a spawn's: π is straight down the park (−Z). */
  readonly spot: { x: number; z: number; heading: number };
  /** Start flying behind (x, z) — the rider — facing the way the camera does now, the marker on them. */
  enter(x: number, z: number, params: Params): void;
  leave(): void;
  /** One frame: `input` moves the camera and turns the arrow, the marker follows the view. */
  update(input: InputSnapshot, params: Params, dt: number): void;
};

const PITCH_MIN = 0.15; // rad below the horizon: the view always comes down toward the snow
const PITCH_MAX = 1.5; // just short of straight down, where turning the view would stop meaning anything
const REACH = 2500; // m the view is followed to the snow — the camera's far plane
const OUTSIDE = 150; // m past the park's edge the camera may go, to look back in at a start near it
const FALL = 3; // m either side of the spot the slope is measured over: the hill, not a bump on it
const FLAT = 0.02; // rise over run under which there is no fall line to face

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/**
 * `snowAt`: the snow's height at a spot, what `createChaseCamera` is given.
 * `park`: the park's ground, `width` m across X about 0 and `length` m down −Z from 0.
 */
export function createFly(
  camera: THREE.PerspectiveCamera,
  scene: THREE.Scene,
  snowAt: (x: number, z: number) => number,
  park: () => { width: number; length: number },
): Fly {
  const spot = { x: 0, z: 0, heading: Math.PI };
  const marker = createMarker();
  marker.visible = false;
  scene.add(marker);

  // The camera: over (x, z), `h` m above the snow there, looking along `yaw` (as a heading)
  // and `pitch` below the horizon. `turn`: the arrow's facing off the fall line.
  let x = 0;
  let y = 0;
  let z = 0;
  let h = 0;
  let yaw = Math.PI;
  let pitch = 0;
  let turn = 0;
  let reach = 0; // m along the view to the snow, as last aimed
  const dir = new THREE.Vector3();
  const across = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const along = new THREE.Vector3();
  const basis = new THREE.Matrix4();

  /** The marker to where the view meets the snow, kept inside the park. */
  const aim = (p: Params): void => {
    dir.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    // Marched in steps that shrink as the view nears the snow, then bisected onto it.
    const over = (t: number): number => y + dir.y * t - snowAt(x + dir.x * t, z + dir.z * t);
    let above = 0;
    let t = 0;
    while (t < REACH) {
      const gap = over(t);
      if (gap <= 0) break;
      above = t;
      t += clamp(gap * 0.4, 0.5, 20);
    }
    if (t < REACH) {
      for (let k = 0; k < 12; k++) {
        const mid = (above + t) / 2;
        if (over(mid) <= 0) t = mid;
        else above = mid;
      }
    }
    reach = t;
    const { width, length } = park();
    spot.x = clamp(x + dir.x * t, -width / 2, width / 2);
    spot.z = clamp(z + dir.z * t, -length, 0);

    // Runs set off down the fall line unless turned: downhill is against the slope's rise. On
    // the flat there is none, and it is straight down the park, as a park's own start is.
    const riseX = (snowAt(spot.x + FALL, spot.z) - snowAt(spot.x - FALL, spot.z)) / (2 * FALL);
    const riseZ = (snowAt(spot.x, spot.z + FALL) - snowAt(spot.x, spot.z - FALL)) / (2 * FALL);
    const fall = Math.hypot(riseX, riseZ) > FLAT ? Math.atan2(-riseX, -riseZ) : Math.PI;
    spot.heading = fall + turn;

    // Lying on that slope, the arrow along the heading.
    const ground = snowAt(spot.x, spot.z);
    normal.set(-riseX, 1, -riseZ).normalize();
    along.set(Math.sin(spot.heading), 0, Math.cos(spot.heading));
    along.addScaledVector(normal, -along.dot(normal)).normalize();
    across.crossVectors(normal, along);
    marker.quaternion.setFromRotationMatrix(basis.makeBasis(across, normal, along));
    marker.position.set(spot.x, ground, spot.z);
    const away = Math.hypot(spot.x - x, ground - y, spot.z - z);
    marker.scale.setScalar(Math.max(p.fly.markerMin, away * p.fly.markerSize));
  };

  const place = (p: Params): void => {
    camera.position.set(x, y, z);
    aim(p);
    camera.lookAt(x + dir.x, y + dir.y, z + dir.z);
  };

  return {
    spot,
    enter(px, pz, p) {
      camera.getWorldDirection(dir);
      yaw = Math.atan2(dir.x, dir.z);
      h = clamp(p.fly.height, p.fly.heightMin, p.fly.heightMax);
      turn = 0;
      // Back from the rider as far as `fly.pitch` would need over flat snow, then pitched to
      // look at them: on a hill the snow under the camera is not at their height.
      const back = h / Math.tan(clamp(p.fly.pitch, PITCH_MIN, PITCH_MAX));
      x = px - Math.sin(yaw) * back;
      z = pz - Math.cos(yaw) * back;
      y = snowAt(x, z) + h;
      pitch = clamp(Math.atan2(y - snowAt(px, pz), back), PITCH_MIN, PITCH_MAX);
      // The chase camera widens with speed; this one doesn't.
      camera.fov = p.camera.fovBase;
      camera.updateProjectionMatrix();
      marker.visible = true;
      place(p);
    },
    leave() {
      marker.visible = false;
    },
    update(input, p, dt) {
      const f = p.fly;
      // Right on the stick turns the view right, which is the heading falling.
      yaw -= input.rx * f.lookRate * dt;
      pitch = clamp(pitch - input.ry * f.lookRate * dt, PITCH_MIN, PITCH_MAX);
      turn -= ((input.rb ? 1 : 0) - (input.lb ? 1 : 0)) * f.turnRate * dt;
      h = clamp(h, f.heightMin, f.heightMax);
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      // Out and in along the view, by a share of the way to the marker: quick from far off,
      // fine close in, and the marker stays where it was pointed while the camera comes down
      // to it. Not past the height limits.
      const pull = input.rt - input.lt;
      if (pull !== 0) {
        const closer = reach * (1 - Math.exp(pull * f.zoomRate * dt));
        const nx = x + fx * Math.cos(pitch) * closer;
        const nz = z + fz * Math.cos(pitch) * closer;
        const nh = snowAt(x, z) + h - Math.sin(pitch) * closer - snowAt(nx, nz);
        if (nh >= f.heightMin && nh <= f.heightMax) {
          x = nx;
          z = nz;
          h = nh;
        }
      }

      // Over the ground the way the view faces, as fast as the camera is high. The stick's
      // push is squared, so a little of it creeps: placing the marker is done down there.
      const push = Math.hypot(input.lx, input.ly);
      if (push > 0) {
        const m = Math.min(push, 1);
        const step = ((clamp(h * f.speedPerHeight, f.speedMin, f.speedMax) * m * m) / push) * dt;
        x += (fx * input.ly - fz * input.lx) * step;
        z += (fz * input.ly + fx * input.lx) * step;
      }
      const { width, length } = park();
      x = clamp(x, -width / 2 - OUTSIDE, width / 2 + OUTSIDE);
      z = clamp(z, -length - OUTSIDE, OUTSIDE);

      // Its height over the snow, eased so bumps don't shake it — but never under heightMin.
      const ground = snowAt(x, z);
      y += (ground + h - y) * (1 - Math.exp(-f.follow * dt));
      y = Math.max(y, ground + f.heightMin);
      place(p);
    },
  };
}

/**
 * The marker, 1 long before scaling: a ring round the spot and an arrow from it along +Z.
 * Yellow on a dark edge, which reads on lit snow, shaded snow and rock alike, and drawn over
 * everything — a mogul must not hide where the start is.
 */
function createMarker(): THREE.Group {
  const group = new THREE.Group();
  // The edge first, each part a little fatter, then the fill over it.
  for (const [color, fat, order] of [[0x101820, 0.022, 10], [0xffc21a, 0, 11]] as const) {
    const material = new THREE.MeshBasicMaterial({ color, depthTest: false, fog: false });
    const ring = new THREE.TorusGeometry(0.22, 0.025 + fat, 8, 32).rotateX(Math.PI / 2);
    const shaft = new THREE.BoxGeometry(0.06 + 2 * fat, 0.03, 0.53).translate(0, 0, 0.485);
    const head = new THREE.ConeGeometry(0.13 + 1.6 * fat, 0.25 + 3 * fat, 12).rotateX(Math.PI / 2).translate(0, 0, 0.875 + 0.5 * fat);
    for (const geometry of [ring, shaft, head]) {
      const part = new THREE.Mesh(geometry, material);
      part.renderOrder = order;
      part.position.y = 0.04;
      group.add(part);
    }
  }
  return group;
}
