import * as THREE from 'three';
import type { Params } from '../sim/params.ts';
import type { RiderView } from './scene.ts';

export type ChaseCamera = {
  camera: THREE.PerspectiveCamera;
  update(view: RiderView, params: Params, dt: number): void;
  snap(view: RiderView, params: Params): void;
};

/** `snowAt`: the snow's height at a spot, so the camera can be kept off it (`camera.floor`). */
export function createChaseCamera(params: Params, snowAt?: (x: number, z: number) => number): ChaseCamera {
  const camera = new THREE.PerspectiveCamera(params.camera.fovBase, innerWidth / innerHeight, 0.1, 2500); // far: across the open mountain round a real park
  const target = new THREE.Vector3();
  const look = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const up = new THREE.Vector3();
  const aimPoint = new THREE.Vector3(); // where the camera actually looks: trails `look`
  let roll = 0;
  let feel = 0; // 0..1 speed feel, eased
  let shakeTime = 0;
  const rest = new THREE.Vector3(); // the camera's position without the judder, so it never feeds the spring
  const anchor = new THREE.Vector3(); // what the camera follows: the board, carried with the centre of mass
  const boardUp = new THREE.Vector3();
  const spin = new THREE.Quaternion();
  let facing = Number.NaN; // the way the camera faces: the direction of travel, eased after a jump in it
  let swinging = false;
  let upright = 0; // 0..1, eased: how far the camera's up has come back to the world's, over a hip

  const desired = (view: RiderView, p: Params, dt: number): void => {
    // Rise along the contact normal, not world up, so the slope stays in frame.
    up.set(view.groundNormal.x, view.groundNormal.y, view.groundNormal.z).normalize();
    // Not over a hip: the snow under the rider goes from table to steep wall in one step
    // there, in the air, and a camera leaning with it lurches sideways before the landing.
    const want = view.hip > 0 ? p.camera.hipUpright : 0;
    upright = dt > 0 ? upright + (want - upright) * (1 - Math.exp(-p.camera.springStiffness * dt)) : want;
    if (upright > 0) up.lerp(WORLD_UP, upright).normalize();
    // Follow the direction of travel, not the board: in the air the board spins, and a
    // switch rider's heading points back up the hill. Near a standstill travel is noise,
    // so fade toward the board, folded onto whichever end is nearer the travel direction.
    let board = view.heading;
    if (Math.abs(wrap(board - view.course)) > Math.PI / 2) board += Math.PI;
    const follow = Math.min(view.speed / p.camera.followSpeed, 1);
    const aim = board + wrap(view.course - board) * follow;
    // A carve turns the line of travel a little each frame and the camera goes with it. A
    // hip's landing turns it in one step — falling speed becomes speed down the wall — and
    // following that at once is the camera swinging a quarter turn for the rider. Past
    // `swingMax` the turn is a jump: the camera comes round to it at `swingRate` instead.
    const turn = Number.isNaN(facing) ? 0 : wrap(aim - facing);
    if (dt > 0 && Math.abs(turn) > p.camera.swingMax * dt) swinging = true;
    if (dt > 0 && swinging && !Number.isNaN(facing)) {
      facing = wrap(facing + turn * (1 - Math.exp(-p.camera.swingRate * dt)));
      if (Math.abs(wrap(aim - facing)) < 0.03) swinging = false;
    } else {
      facing = aim;
      swinging = false;
    }
    forward.set(Math.sin(facing), 0, Math.cos(facing));
    forward.addScaledVector(up, -forward.dot(up)).normalize();

    // A flip turns about the centre of mass, so the board's base swings round it: follow the
    // base as it would be square to the ground below, which is where the body is. On the snow
    // board up is the ground normal and this is the base itself.
    const q = view.spinFrame;
    const com = view.com > 0 ? view.com : p.air.comHeight;
    boardUp.set(0, 1, 0).applyQuaternion(spin.set(q.x, q.y, q.z, q.w));
    anchor
      .set(view.position.x, view.position.y, view.position.z)
      .addScaledVector(boardUp, com)
      .addScaledVector(up, -com);
    const f = speedFeel(view, p);
    target
      .copy(anchor)
      .addScaledVector(forward, -p.camera.distance * (1 - f * p.camera.speedCloser))
      .addScaledVector(up, p.camera.height * (1 - f * p.camera.speedLower));
    // Upright over a hip, the camera is no longer carried off the snow by its normal: behind a
    // rider dropping off the table's end, the table comes up under it.
    if (snowAt && p.camera.floor > 0) target.y = Math.max(target.y, snowAt(target.x, target.z) + p.camera.floor);
    look
      .copy(anchor)
      .addScaledVector(forward, p.camera.lookAhead)
      .addScaledVector(up, 1.0);
  };

  const rollTarget = (view: RiderView, p: Params): number =>
    // Edge is the board's, so riding switch it leans the other way for the same turn.
    view.mode === 'grounded' || view.mode === 'walled' ? -view.edge * (view.switchRide ? -1 : 1) * p.camera.rollGain : 0;

  const frame = (view: RiderView, p: Params): void => {
    camera.lookAt(aimPoint);
    // Roll with the rider, into the turn: a toe-edge carve banks right, so the horizon
    // lifts on the right. rotateZ is counter-clockwise from behind, hence the negation.
    // Smoothed, so takeoff and touchdown don't pop the horizon.
    camera.rotateZ(roll);
    const fov = p.camera.fovBase + view.speed * p.camera.fovSpeedGain + feel * p.camera.speedFov;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  };

  return {
    camera,
    update(view, p, dt) {
      desired(view, p, dt);
      const t = 1 - Math.exp(-p.camera.springStiffness * dt);
      camera.position.copy(rest).lerp(target, t);
      // On its way to the target too: the spring cuts the corner the target went round.
      if (snowAt && p.camera.floor > 0) camera.position.y = Math.max(camera.position.y, snowAt(camera.position.x, camera.position.z) + p.camera.floor);
      rest.copy(camera.position);
      // The aim trails the rider too, so turns and landings move them in frame instead of
      // pinning them dead centre — most of what reads as loose rather than locked.
      aimPoint.lerp(look, 1 - Math.exp(-p.camera.lookStiffness * dt));
      roll += (rollTarget(view, p) - roll) * t;
      // Speed feel eased, so takeoffs and landings don't snap the FOV.
      feel += (speedFeel(view, p) - feel) * t;
      // Judder on the snow: two detuned sines along the camera's own up and right, scaled by
      // feel² so it only shows when you are really moving. Render time; the camera isn't replayed.
      shakeTime += dt;
      const onSnow = view.mode === 'grounded' ? 1 : 0;
      const amp = p.camera.shake * feel * feel * onSnow;
      const w = 2 * Math.PI * p.camera.shakeRate;
      camera.position.y += amp * (Math.sin(w * shakeTime) * 0.6 + Math.sin(w * 1.73 * shakeTime + 1.3) * 0.4);
      frame(view, p);
      camera.translateX(amp * 0.6 * Math.sin(w * 1.31 * shakeTime + 0.7));
    },
    snap(view, p) {
      desired(view, p, 0);
      camera.position.copy(target);
      rest.copy(target);
      aimPoint.copy(look);
      roll = rollTarget(view, p);
      feel = speedFeel(view, p);
      frame(view, p);
    },
  };
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** 0..1, how fast this reads: from `speedFrom` to `speedFull`, eased in. */
function speedFeel(view: RiderView, p: Params): number {
  const t = (view.speed - p.camera.speedFrom) / Math.max(p.camera.speedFull - p.camera.speedFrom, 1e-3);
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}
