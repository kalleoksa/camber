import * as THREE from 'three';
import { params as defaults, type Params } from '../sim/params.ts';
import { aimShaft, BOARD, createBinding, createDeck, NOSE_END, rise, TAIL_END } from './board.ts';
import { dress, SPINE_CURL_AT, type Outfit } from './outfit.ts';

/**
 * The rider, inverted from a normal character rig (design §7.1): the feet are bolted to
 * the bindings and are the constraint, the hips are the only thing that moves, and knee
 * bend emerges from two-bone IK rather than being authored.
 *
 * Board local: +Z nose, +Y board up, +X heel side (§1). The rider faces the toe side, −X.
 */

/** The whole rider, in about twenty numbers (§7.2). Everything else is a consequence. */
export type RigDrivers = {
  /**
   * Pelvis position relative to the board, which is the fixed frame. This is how the rider
   * gets placed: hips down is a crouch, hips toward the heel edge is a lean, hips toward the
   * nose is a press. Knee flexion follows from where they end up.
   */
  hipX: number; // m, + toward the heel edge
  hipY: number; // m, along the board normal. − is a crouch
  hipZ: number; // m, + toward the nose
  hipYaw: number; // rad, about board up — counter-rotation
  /**
   * rad of pelvis pitch in the rider's sagittal plane; positive leans the pelvis *back*
   * toward the heel side. This is what tweak depth mostly moves. The board's world pitch is
   * inherited from here — the pelvis-forward axis rotated back with the torso is what the
   * board follows, so board attitude and torso lean are one rotation read twice, not two
   * things to reconcile.
   */
  pelvisPitch: number;
  hipRoll: number; // rad, pelvis side-tilt about the rider's facing axis
  spineBend: number; // rad, + folds the chest toward the toe edge
  spineSide: number; // rad, + leans toward the nose
  spineTwist: number; // rad, shoulders against hips
  /**
   * rad the upper back rounds forward on its own joint, mid-spine — the hunched, rounded back
   * of a rider over the board, which a single hinge at the hips can only show as a plank
   * tipped forward. + rounds toward the toe edge, like `spineBend`; the head and arms ride on it.
   */
  spineCurl: number;
  frontHandEdge: number; // −1 heel .. +1 toe, matching state.edge's sign
  frontHandT: number; // 0 tail .. 1 nose
  backHandEdge: number;
  backHandT: number;
  frontGrip: number; // 0 = arm at rest, 1 = hand locked to the board
  backGrip: number;
  /**
   * rad of board pitch about its lateral axis, nose up for positive, pivoting on the grabbed
   * point so the hand stays put.
   *
   * This is the driver that makes one leg straighter than the other. The feet are bolted to a
   * rigid board, so with the pelvis placed both knee angles are already determined — nothing
   * about the body can extend the back leg alone. Tilting the board raises one binding and
   * drops the other, which bends one knee and extends the other, and that is what a boned
   * japan or method actually is. It is also the board's nose-up attitude, so the same number
   * does both jobs.
   */
  boardPitch: number;
  /**
   * 0..1 of roll about the board's own long axis — the base turning to face away from the
   * rider, which is part of the look but a *lesser* magnitude than the pitch. Kept separate
   * because one scalar driving both means retuning either one moves the other.
   */
  tweakRoll: number;
  headYaw: number; // rad
  /**
   * rad of neck extension — a nod. About board Z, the rider's left-right axis, because the
   * rider faces −X: rotating about X would roll the head ear-to-shoulder, which is what
   * this used to do and is not a thing anyone wants to author. Positive looks up and back.
   */
  headPitch: number;
  /**
   * rad, the knee pole swept from forward. 0 points the knees straight at the toe side —
   * a stance splays, it doesn't squat — π/2 points them along the board, and past π/2 the
   * pole's X goes positive and the knees break *backward*, toward the heel side. A method
   * needs that back break, so the range has to run past π/2 or the pose is unreachable.
   */
  kneeSplay: number;
  stanceScale: number; // multiplier on binding separation
  /**
   * Arms, per side, joint by joint. Forward-kinematic from the shoulder, so a hand goes
   * wherever the joints put it — there is no shared rest pose any more, and the two hands
   * are independent.
   *
   * `Swing` is shoulder flexion in the rider's sagittal plane: 0 hangs at the side, π/2 is
   * straight out toward the toes, π is overhead. `Out` swings the arm along the board:
   * negative takes it out — toward the nose on the front arm, the tail on the back —
   * positive draws it in across the body. `Elbow` is flexion. `Pole` sweeps
   * which way the elbow breaks, and it is also what `armRouting` will need — outside,
   * between the legs and crossed differ only in where the elbow goes.
   *
   * When the matching grip is above 0 the hand is pulled to the grab point and the elbow
   * solves by IK instead, with `Pole` still choosing the break direction.
   */
  frontShoulderSwing: number;
  frontShoulderOut: number;
  frontElbow: number;
  frontElbowPole: number;
  backShoulderSwing: number;
  backShoulderOut: number;
  backElbow: number;
  backElbowPole: number;
  /** rad, board yawed under the body about its own centre — LB/RB in the air. */
  shifty: number;
  /**
   * rad, the whole rider and board turned about up against the direction of travel — how a
   * grab sits to the slope (a method's back to the landing). Pose mode draws it with an arrow
   * down the hill; "write to anchor" copies it to `grab.<name>Yaw`, which the sim turns the
   * board by and the landing judges.
   */
  turn: number;
};

export function neutralDrivers(): RigDrivers {
  return {
    hipX: 0,
    hipY: 0,
    hipZ: 0,
    hipYaw: 0,
    pelvisPitch: 0,
    hipRoll: 0,
    spineBend: 0.18,
    spineSide: 0,
    spineTwist: 0,
    spineCurl: 0,
    frontHandEdge: 0,
    frontHandT: 0.62,
    backHandEdge: 0,
    backHandT: 0.34,
    frontGrip: 0,
    backGrip: 0,
    boardPitch: 0,
    tweakRoll: 0,
    headYaw: 0,
    headPitch: 0,
    kneeSplay: 0.5,
    stanceScale: 1,
    // Riding: relaxed, hands apart — front hand out toward the nose, back toward the tail.
    frontShoulderSwing: 0.3,
    frontShoulderOut: -0.45,
    frontElbow: 0.45,
    // ≈π: the elbow bend axis in solveArmFK flips with the side, so the front arm needs its
    // pole swept half round to bend forward like the back one. Every authored anchor already
    // does this; at 0 the front hand hung back between the legs.
    frontElbowPole: -3.1,
    backShoulderSwing: 0.2,
    backShoulderOut: -0.35,
    backElbow: 0.45,
    backElbowPole: 0,
    shifty: 0,
    turn: 0,
  };
}

/**
 * Mirror a pose nose-for-tail, in place — a grab done riding switch is the regular grab's
 * mirror image. Board-local Z flips: translations along it and rotations about the other
 * two axes change sign, rotations about Z (pelvis pitch, spine bend, nod, tweak roll)
 * don't, and the two arms trade places with their board coordinate reflected.
 */
export function mirrorDrivers(d: RigDrivers): void {
  d.hipZ = -d.hipZ;
  d.hipYaw = -d.hipYaw;
  d.hipRoll = -d.hipRoll;
  d.spineSide = -d.spineSide;
  d.spineTwist = -d.spineTwist;
  d.headYaw = -d.headYaw;
  d.boardPitch = -d.boardPitch;
  let t = d.frontHandEdge;
  d.frontHandEdge = d.backHandEdge;
  d.backHandEdge = t;
  t = d.frontHandT;
  d.frontHandT = 1 - d.backHandT;
  d.backHandT = 1 - t;
  t = d.frontGrip;
  d.frontGrip = d.backGrip;
  d.backGrip = t;
  t = d.frontShoulderSwing;
  d.frontShoulderSwing = d.backShoulderSwing;
  d.backShoulderSwing = t;
  t = d.frontShoulderOut;
  d.frontShoulderOut = d.backShoulderOut;
  d.backShoulderOut = t;
  t = d.frontElbow;
  d.frontElbow = d.backElbow;
  d.backElbow = t;
  // Poles don't just trade places. The FK bend axis flips with the side (see the neutral
  // front pole), so a free arm's mirror is π − pole; a gripping arm's pole turns the IK
  // elbow about the shoulder→hand line, whose mirror is −pole. Blended by grip, so the
  // elbow doesn't jump as the hand commits. Grips are already swapped above.
  // Wrapped into ±π: a pole of 2π − 0.04 is the same arm as −0.04, but blending into it
  // from the riding pose would sweep the elbow through a whole backward turn on the way.
  t = d.frontElbowPole;
  d.frontElbowPole = wrapPi(Math.PI * (1 - Math.min(d.frontGrip, 1)) - d.backElbowPole);
  d.backElbowPole = wrapPi(Math.PI * (1 - Math.min(d.backGrip, 1)) - t);
  d.shifty = -d.shifty; // board yaw about up flips with the nose
  d.turn = -d.turn; // so does the turn to the slope
}

function wrapPi(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export function copyDrivers(dst: RigDrivers, src: RigDrivers): void {
  for (const key of Object.keys(dst) as (keyof RigDrivers)[]) dst[key] = src[key];
}

/**
 * Interpolate the whole driver vector between two anchors.
 *
 * This is what invariant 3 means by gameplay interpolating *toward* an anchor. The timeline
 * belongs to the caller and is the same for every anchor — reach, hold, release — so no
 * anchor carries motion data of its own. The moment a specific grab needs its own timing
 * curve, it has stopped being an anchor and this is a clip.
 *
 * Every driver blends the same way. Angles are small enough here that lerping them rather
 * than slerping a rotation reads fine, and it keeps the pose a plain weighted average of two
 * poses, which is what makes it composable.
 */
export function blendDrivers(out: RigDrivers, from: RigDrivers, to: RigDrivers, t: number): void {
  for (const key of Object.keys(out) as (keyof RigDrivers)[]) {
    out[key] = from[key] + (to[key] - from[key]) * t;
  }
}

/** Grab drivers that come in on the legs' ramp (`grab.legLead`): crouch, hips, knees, board. */
export const LEG_KEYS: readonly (keyof RigDrivers)[] = ['hipX', 'hipY', 'hipZ', 'hipYaw', 'hipRoll', 'pelvisPitch', 'kneeSplay', 'stanceScale', 'boardPitch', 'tweakRoll'];

/** Legs' weight for a grab blend at raw (uneased) progress `x`, legs fully in by `lead`. */
export function legWeight(x: number, lead: number): number {
  return smoothstep(lead > 0 && lead < 1 ? x / lead : x);
}

/** Ease so the extremes settle instead of arriving at full speed. */
export function smoothstep(t: number): number {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
}

/**
 * Blend toward a grab with the **body leading and the hand committing later**.
 *
 * Ramping everything together is wrong, and measurably so: `crouch` is a shallower crouch
 * than any grab anchor, so halfway between them the rider is *higher* than at either end
 * while the grip is already dragging the hand to the board. Every one of the eight grabs
 * peaked at reach 1.05–1.11 mid-path — valid at both ends, impossible in between, which is a
 * stretched or short arm at exactly the moment the arm is the thing you are looking at.
 *
 * Delaying the grip fixes it because it is also what actually happens: you get your body
 * where it needs to be, and only then does the hand close on the board.
 *
 * Within the body the legs lead (`legs`, from `grab.legLead`): the knees pull the board up
 * to the hand, then the chest folds to it. With the board coming up early the hand can
 * commit early too, which is what lets `gripDelay` sit low without over-reaching.
 */
export function blendToGrab(
  out: RigDrivers,
  from: RigDrivers,
  to: RigDrivers,
  body: number,
  grip: number,
  legs = body,
): void {
  blendDrivers(out, from, to, body);
  for (const k of LEG_KEYS) out[k] = from[k] + (to[k] - from[k]) * legs;
  out.frontGrip = from.frontGrip + (to.frontGrip - from.frontGrip) * grip;
  out.backGrip = from.backGrip + (to.backGrip - from.backGrip) * grip;
}

/** Grip weight given body weight: nothing until `delay`, then eased to full. */
export function gripWeight(body: number, delay: number): number {
  const d = Math.min(Math.max(delay, 0), 0.95);
  return smoothstep((body - d) / (1 - d));
}

/** Tip distance from the stance centre, for pinning a pressed tip. The drawn board (board.ts). */
export const BOARD_HALF = BOARD.length / 2;
/** m above the deck the ankle sits, where the shin meets the boot bolted into the binding. */
export const ANKLE_HEIGHT = 0.09;
// Grab geometry stays at the board the anchors were authored on (1.55 m, 0.29 m at the
// edges), so resizing the drawn board doesn't move a single hand.
const DEG = Math.PI / 180;
const GRAB_HALF = 0.775;
const EDGE_X = 0.145; // m, the edge the hand wraps

/** Fraction of `t` at each end over which the two edge splines converge on the tip. */
const TIP_TAPER = 0.15;
/** Fraction of `t` at each end over which the edge offset closes onto the centre line. */
const TIP_NARROW = 0.06;

/**
 * A grab is a coordinate on the board, not one of eight buttons (§7.3). `edge` picks
 * which rail continuously, `t` runs tail (0) to nose (1).
 *
 * The two splines **converge at the tips**, because a board's edges meet there. Without
 * that, `edge` only ever interpolated between the two side rails at full width all the way
 * to the end, so a nose or tail grab had no coordinate: those are grabbed at the tip on the
 * centre line, not on either edge. Now any `edge` value collapses to the centre line as `t`
 * approaches 0 or 1, which is what makes a tailgrab and a nosegrab expressible at all.
 *
 * The taper only bites over the outer 15%, so every grab between the bindings — indy, mute,
 * melon, method, stalefish, japan — sits at exactly the width it did before. The width
 * closes over the outer 6% only: the drawn board keeps its full width to within ~10 cm of
 * the tip, and narrowing it over the whole 15% put a seatbelt's mitt inside the deck.
 */
export function edgePoint(out: THREE.Vector3, edge: number, t: number, gripOut = 0): THREE.Vector3 {
  const fromTip = Math.min(t, 1 - t);
  const taper = Math.min(Math.max(fromTip / TIP_TAPER, 0), 1);
  const narrow = Math.min(Math.max(fromTip / TIP_NARROW, 0), 1);
  // Over the same outer 15% the point runs on out to the drawn board's tip and up its kick,
  // so a nose or tail grab holds the actual end of the board — the 1.55 m grab board stopped
  // 9 cm short of the 1.62 m one drawn. Between the bindings nothing moves.
  const z0 = (t * 2 - 1) * (GRAB_HALF - 0.06);
  // `gripOut` (the hand target only) pushes the point past the edge and the tip, so the mitt
  // wraps the board instead of sitting half inside it. The pivots keep the board's own point.
  const hold = TIP_HOLD - gripOut;
  const tip = t >= 0.5 ? NOSE_END - hold : TAIL_END + hold;
  const z = z0 + (1 - taper) * (tip - z0);
  // state.edge is + for toe, and the toe side is board-local −X.
  out.set(-edge * (EDGE_X + gripOut) * narrow, 0.035 + (1 - taper) * rise(z), z);
  return out;
}

/** m in from the very tip where a nose or tail grab holds — a hand's width. */
const TIP_HOLD = 0.05;

/** Which hand can reach: split at the midpoint between the bindings (§7.3). */
export function handForT(t: number): 'front' | 'back' {
  return t >= 0.5 ? 'front' : 'back';
}

function bone(color: number, thickness: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(thickness, 1, thickness),
    new THREE.MeshStandardMaterial({ color, roughness: 0.6 }),
  );
  mesh.geometry.translate(0, 0.5, 0); // pivot at the joint end
  return mesh;
}

const up = new THREE.Vector3(0, 1, 0);
const dir = new THREE.Vector3();
/** Of thigh + shin: the furthest a hip sits from its binding before the body follows the foot. */
const LEG_MAX = 0.99;
const quat = new THREE.Quaternion();

/** Recolour a limb in place. Skips the write when it already matches, so it stays cheap. */
function tint(mesh: THREE.Mesh, color: number): void {
  const material = mesh.material as THREE.MeshStandardMaterial;
  if (material.color.getHex() !== color) material.color.setHex(color);
}

/**
 * Aim a bone mesh from one joint to another, drawn at no more than `maxLen`.
 *
 * The clamp matters. Without it the mesh scaled to whatever gap it was given, so a target
 * the limb could not reach came out as a *stretched* bone rather than a short one — which
 * is invisible, and meant `reach` above 1.0 looked fine on screen. An unreachable grab now
 * leaves a gap between the hand and the board, which is what it physically is.
 */
function placeBone(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, maxLen: number): void {
  dir.subVectors(to, from);
  const len = dir.length();
  mesh.position.copy(from);
  if (len > 1e-5) {
    dir.multiplyScalar(1 / len);
    quat.setFromUnitVectors(up, dir);
    mesh.quaternion.copy(quat);
  }
  mesh.scale.set(1, Math.max(Math.min(len, maxLen), 1e-4), 1);
}

const toTarget = new THREE.Vector3();
const poleFlat = new THREE.Vector3();
const upperDir = new THREE.Vector3();
const foreDir = new THREE.Vector3();
const bendAxis = new THREE.Vector3();
const armRef = new THREE.Vector3();
const armQuat = new THREE.Quaternion();
const armZ = new THREE.Vector3(0, 0, 1);
const armX = new THREE.Vector3(1, 0, 0);

const fkHand = new THREE.Vector3();
const chordNow = new THREE.Vector3();
const chordFrom = new THREE.Vector3();
const pole0 = new THREE.Vector3();
const pole1 = new THREE.Vector3();
const carry = new THREE.Quaternion();
const turnQuat = new THREE.Quaternion();
const idQuat = new THREE.Quaternion();

/**
 * Elbow pole for a hand on its way to the board, `g` of the way. Two directions, each kept
 * relative to the shoulder→hand line as that line swings: the free arm's elbow (where the
 * shoulder drivers aimed it) and the authored gripping elbow (that aim turned by the pole
 * angle about the line to the grab point). They blend by `g`, so the reaching arm starts as
 * the free arm exactly and ends as the authored grab exactly. Projected raw, one fixed aim
 * could cross the line partway — the elbow flipped (up to 24 cm in a tick as a hand
 * committed) — and the pole angle applied in full at the first touch of grip snapped it
 * sideways.
 */
function gripPole(
  out: THREE.Vector3,
  aim: THREE.Vector3,
  shoulder: THREE.Vector3,
  fk: THREE.Vector3,
  grabAt: THREE.Vector3,
  hand: THREE.Vector3,
  poleAngle: number,
  g: number,
): void {
  chordNow.subVectors(hand, shoulder).normalize();
  // Free arm's elbow, carried with the line from where the hand was to where it is.
  chordFrom.subVectors(fk, shoulder).normalize();
  carry.setFromUnitVectors(chordFrom, chordNow);
  pole0.copy(aim).applyQuaternion(carry);
  pole0.addScaledVector(chordNow, -pole0.dot(chordNow));
  // Authored elbow: the aim turned about the line to the grab, carried to the line now.
  chordFrom.subVectors(grabAt, shoulder).normalize();
  turnQuat.setFromAxisAngle(chordFrom, poleAngle);
  carry.setFromUnitVectors(chordFrom, chordNow);
  pole1.copy(aim).applyQuaternion(turnQuat).applyQuaternion(carry);
  pole1.addScaledVector(chordNow, -pole1.dot(chordNow));
  if (pole0.lengthSq() < 1e-10 || pole1.lengthSq() < 1e-10) {
    out.copy(pole1.lengthSq() >= 1e-10 ? pole1 : aim);
    return;
  }
  pole0.normalize();
  pole1.normalize();
  // Swing from one to the other about the line, `g` of the way.
  carry.setFromUnitVectors(pole0, pole1);
  turnQuat.slerpQuaternions(idQuat, carry, g);
  out.copy(pole0).applyQuaternion(turnQuat);
}

/**
 * Forward kinematics down one arm, in torso space: shoulder swing and abduction aim the
 * upper arm, then the elbow bends the forearm about an axis `pole` sweeps around it.
 *
 * The hand is wherever the joints put it. That is the point — a single shared rest pose
 * could not place two hands independently, and every joint being a driver is what makes a
 * hand poseable rather than only reachable.
 */
function solveArmFK(
  outElbow: THREE.Vector3,
  outHand: THREE.Vector3,
  shoulderPos: THREE.Vector3,
  torsoQuat: THREE.Quaternion,
  swing: number,
  out: number,
  flex: number,
  pole: number,
  side: number,
  r: { upperArm: number; forearm: number },
): void {
  // Hanging down, swung forward toward the toes, then abducted along the board.
  upperDir.set(0, -1, 0);
  armQuat.setFromAxisAngle(armZ, -swing);
  upperDir.applyQuaternion(armQuat);
  armQuat.setFromAxisAngle(armX, side * out);
  upperDir.applyQuaternion(armQuat);
  upperDir.applyQuaternion(torsoQuat).normalize();
  outElbow.copy(shoulderPos).addScaledVector(upperDir, r.upperArm);

  // A reference perpendicular to the upper arm, swept by `pole`, is the bend axis.
  armRef.set(0, 0, side).applyQuaternion(torsoQuat);
  armRef.addScaledVector(upperDir, -armRef.dot(upperDir));
  if (armRef.lengthSq() < 1e-8) armRef.set(1, 0, 0).addScaledVector(upperDir, -upperDir.x);
  armRef.normalize();
  armQuat.setFromAxisAngle(upperDir, pole);
  bendAxis.copy(armRef).applyQuaternion(armQuat).normalize();

  armQuat.setFromAxisAngle(bendAxis, flex);
  foreDir.copy(upperDir).applyQuaternion(armQuat).normalize();
  outHand.copy(outElbow).addScaledVector(foreDir, r.forearm);
}


/**
 * Analytic two-bone IK, law of cosines (§7.5). Twenty lines, no CCD, no FABRIK. Writes
 * the middle joint into `outJoint`; the chain reaches as far as it can and no further.
 */
type LegSeg = readonly [THREE.Vector3, THREE.Vector3, 'thighRadius' | 'shinRadius' | 'hipsRadius'];
const onArm = new THREE.Vector3();
const onLeg = new THREE.Vector3();
const segU = new THREE.Vector3();
const segV = new THREE.Vector3();
const segW = new THREE.Vector3();
const elbowPush = new THREE.Vector3();
const handPush = new THREE.Vector3();
const clearPole = new THREE.Vector3();

/** Closest points of segments p1q1 and p2q2 into `onArm` and `onLeg`; their distance. */
function closestSegments(p1: THREE.Vector3, q1: THREE.Vector3, p2: THREE.Vector3, q2: THREE.Vector3): number {
  segU.subVectors(q1, p1);
  segV.subVectors(q2, p2);
  segW.subVectors(p1, p2);
  const a = segU.dot(segU);
  const e = segV.dot(segV);
  const f = segV.dot(segW);
  let s = 0;
  let t = 0;
  if (a < 1e-9) t = e < 1e-9 ? 0 : Math.min(1, Math.max(0, f / e));
  else {
    const c = segU.dot(segW);
    if (e < 1e-9) s = Math.min(1, Math.max(0, -c / a));
    else {
      const b = segU.dot(segV);
      const den = a * e - b * b;
      s = den > 1e-9 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.min(1, Math.max(0, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.min(1, Math.max(0, (b - c) / a));
      }
    }
  }
  onArm.copy(p1).addScaledVector(segU, s);
  onLeg.copy(p2).addScaledVector(segV, t);
  return onArm.distanceTo(onLeg);
}

/**
 * Keeps the arm out of the legs, the hips and the board. Where the upper arm or forearm sinks into a thigh or shin
 * (the forearm also into the lower torso)
 * (dressed radii, `rig.*Radius`), the elbow and the hand are pushed out along the contact
 * normal and the arm re-solved, a few passes. So a hand on its way to the board goes round a knee instead
 * of through it. The elbow is free and goes the whole way; the hand only by what it isn't
 * yet holding (1 − grip), so a held grab stays exactly on its point.
 *
 * The board: an arm segment crossing the deck inside its outline has its lower end moved out,
 * up over the deck or out past the edge, whichever is nearer — a hand comes round the edge
 * to a grab instead of up through the base. The same for a mitt sitting in the deck.
 */
function clearArm(legSegs: readonly LegSeg[], board: THREE.Object3D, chestQuat: THREE.Quaternion, shoulder: THREE.Vector3, elbow: THREE.Vector3, hand: THREE.Vector3, grip: number, r: Params['rig']): void {
  bendOf(bend0, shoulder, elbow, hand);
  const twistCap = Math.max(Math.abs(elbowTwist(chestQuat, shoulder, elbow, hand)), r.armTwistMax);
  for (let pass = 0; pass < 8; pass++) {
    elbowPush.set(0, 0, 0);
    handPush.set(0, 0, 0);
    for (const [p, q, radius] of legSegs) {
      const need = r.armRadius + r[radius];
      // Forearm: shared between the elbow and the hand by where along it the contact is.
      let d = closestSegments(elbow, hand, p, q);
      if (d < need && d > 1e-6) {
        const s = onArm.distanceTo(elbow) / Math.max(elbow.distanceTo(hand), 1e-6);
        const k = ((need - d) / d) * r.armClear;
        // The hand goes the whole way, so a straight arm swings off the leg from the shoulder.
        elbowPush.addScaledVector(segW.subVectors(onArm, onLeg), k * (1 - s));
        handPush.addScaledVector(segW, k);
      }
      // The upper arm hangs from the torso: only the forearm is kept out of it.
      if (radius === 'hipsRadius') continue;
      d = closestSegments(shoulder, elbow, p, q);
      if (d < need && d > 1e-6) {
        const s = onArm.distanceTo(shoulder) / Math.max(shoulder.distanceTo(elbow), 1e-6);
        const k = ((need - d) / d) * r.armClear * s;
        elbowPush.addScaledVector(segW.subVectors(onArm, onLeg), k);
        handPush.addScaledVector(segW, k);
      }
    }
    if (r.armClear > 0) {
      boardInv.copy(board.quaternion).invert();
      localOf(locS, shoulder, board);
      localOf(locE, elbow, board);
      localOf(locH, hand, board);
      if (locS.y > DECK_Y) {
        // Upper arm through the deck: the elbow out, the forearm carried with it.
        if (deckCross(locS, locE)) {
          outOfDeck(boardPush, locS, locE);
          boardPush.applyQuaternion(board.quaternion).multiplyScalar(r.armClear);
          elbowPush.add(boardPush);
          handPush.add(boardPush);
        } else if (deckCross(locE, locH)) {
          outOfDeck(boardPush, locE, locH);
          handPush.add(boardPush.applyQuaternion(board.quaternion).multiplyScalar(r.armClear));
        } else if (inDeck(locH)) {
          // The least move out: off the face it is resting on, or past the edge. Always the
          // edge sent a mitt grazing the deck mid-board 15 cm sideways, and one a millimetre
          // higher not at all — the hand jumped between the two on the way in and out.
          const up = DECK_HAND_Y - Math.abs(locH.y - DECK_Y);
          const side = DECK_HALF_W + DECK_CLEAR - Math.abs(locH.x);
          if (up <= side) boardPush.set(0, locH.y >= DECK_Y ? up : -up, 0);
          else boardPush.set(locH.x >= 0 ? side : -side, 0, 0);
          handPush.add(boardPush.applyQuaternion(board.quaternion).multiplyScalar(r.armClear));
        }
      }
    }
    if (elbowPush.lengthSq() < 1e-8 && handPush.lengthSq() < 1e-8) return;
    hand.addScaledVector(handPush, 1 - grip);
    // Pushed, the hand still can't go further than the arm reaches.
    segW.subVectors(hand, shoulder);
    const reach = r.upperArm + r.forearm;
    if (segW.length() > reach) hand.copy(shoulder).addScaledVector(segW, reach / segW.length());
    clearPole.copy(elbow).add(elbowPush);
    // The elbow may swing round the leg, never over to the other side of the arm: past
    // `armClearTurn` from where it started it would be breaking backward.
    bendOf(clearPole, shoulder, clearPole, hand);
    const cos = clearPole.dot(bend0);
    const max = Math.cos(r.armClearTurn);
    if (bend0.lengthSq() > 0.5 && cos < max) {
      // Rotate bend0 toward the pushed direction by exactly the limit, about the chord.
      segU.subVectors(hand, shoulder).normalize();
      segV.crossVectors(bend0, clearPole);
      clearPole.copy(bend0).applyAxisAngle(segU, segV.dot(segU) >= 0 ? r.armClearTurn : -r.armClearTurn);
    }
    elbowWas.copy(elbow);
    solveTwoBone(elbow, shoulder, hand, r.upperArm, r.forearm, clearPole);
    // Never by twisting the upper arm past what a shoulder does (or further than it already
    // was): then the elbow keeps its side and only the hand moves.
    if (Math.abs(elbowTwist(chestQuat, shoulder, elbow, hand)) > twistCap) {
      clearPole.subVectors(elbowWas, shoulder);
      solveTwoBone(elbow, shoulder, hand, r.upperArm, r.forearm, clearPole);
    }
  }
}

const elbowWas = new THREE.Vector3();
const twUp = new THREE.Vector3();
const twAxis = new THREE.Vector3();
const twBack = new THREE.Vector3();
const twDir = new THREE.Vector3();
const twQ = new THREE.Quaternion();
/**
 * rad the upper arm is twisted to put the elbow where it is: the elbow's bend direction
 * against where it points with no twist (the hanging arm's, carried up the shortest arc), in
 * the chest's frame. 0 for an arm too straight to have a bend direction. grab-path.html's
 * elbow column, the same rule.
 */
function elbowTwist(chestQuat: THREE.Quaternion, shoulder: THREE.Vector3, elbow: THREE.Vector3, hand: THREE.Vector3): number {
  twAxis.subVectors(elbow, shoulder).normalize();
  twDir.subVectors(hand, elbow).normalize();
  if (twDir.dot(twAxis) > Math.cos(0.44)) return 0;
  twUp.set(0, -1, 0).applyQuaternion(chestQuat);
  twQ.setFromUnitVectors(twUp, twAxis);
  // Hanging, the elbow points back — away from the toe side, chest +X.
  twBack.set(1, 0, 0).applyQuaternion(chestQuat).applyQuaternion(twQ);
  twBack.addScaledVector(twAxis, -twBack.dot(twAxis)).normalize();
  bendOf(twDir, shoulder, elbow, hand);
  return Math.atan2(twUp.crossVectors(twBack, twDir).dot(twAxis), twBack.dot(twDir));
}

const bend0 = new THREE.Vector3();
const locS = new THREE.Vector3();
const locE = new THREE.Vector3();
const locH = new THREE.Vector3();
const boardPush = new THREE.Vector3();
const boardInv = new THREE.Quaternion();
/** The deck as the arm sees it, board-local m: top face, half-width, half-length, clearance. */
const DECK_Y = 0.02;
const DECK_HALF_W = 0.14;
const DECK_HALF_L = 0.78;
const DECK_CLEAR = 0.04;
/** m, mitt centre to the deck's mid-plane: the mitt's 4 cm plus half the 13 mm deck. */
const DECK_HAND_Y = 0.047;
function localOf(out: THREE.Vector3, p: THREE.Vector3, board: THREE.Object3D): void {
  out.subVectors(p, board.position).applyQuaternion(boardInv);
}
/** Segment a→b passes through the deck plane inside the board's outline. */
function deckCross(a: THREE.Vector3, b: THREE.Vector3): boolean {
  const ya = a.y - DECK_Y;
  const yb = b.y - DECK_Y;
  if (ya * yb >= 0) return false;
  const k = ya / (ya - yb);
  return Math.abs(a.x + (b.x - a.x) * k) < DECK_HALF_W && Math.abs(a.z + (b.z - a.z) * k) < DECK_HALF_L;
}
/** A hand point sunk in the deck, short of wrapping its edge. */
function inDeck(p: THREE.Vector3): boolean {
  return Math.abs(p.y - DECK_Y) < DECK_HAND_Y && Math.abs(p.x) < DECK_HALF_W + DECK_CLEAR && Math.abs(p.z) < DECK_HALF_L;
}
/**
 * Board-local push for `b`, the lower end of a segment from `a` through the deck, that takes
 * it clear: lift `b` back over the deck, or slide it until the crossing passes outside the
 * edge or the tip — whichever is the least move. A crossing a fraction `k` down the segment
 * moves only `k` as far as `b` does.
 */
function outOfDeck(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): void {
  const ya = a.y - DECK_Y;
  const k = Math.max(ya / (ya - (b.y - DECK_Y)), 0.2);
  const cx = a.x + (b.x - a.x) * k;
  const cz = a.z + (b.z - a.z) * k;
  const up = DECK_Y + DECK_CLEAR - b.y;
  const side = (DECK_HALF_W + DECK_CLEAR - Math.abs(cx)) / k;
  const end = (DECK_HALF_L + DECK_CLEAR - Math.abs(cz)) / k;
  if (up <= side && up <= end) out.set(0, up, 0);
  else if (side <= end) out.set(cx >= 0 ? side : -side, 0, 0);
  else out.set(0, 0, cz >= 0 ? end : -end);
}
/** Unit direction `mid` sits off the root→end chord (zero if on it), into `out`. */
function bendOf(out: THREE.Vector3, root: THREE.Vector3, mid: THREE.Vector3, end: THREE.Vector3): void {
  segU.subVectors(end, root).normalize();
  out.subVectors(mid, root);
  out.addScaledVector(segU, -out.dot(segU));
  if (out.lengthSq() > 1e-10) out.normalize();
  else out.set(0, 0, 0);
}

export function solveTwoBone(
  outJoint: THREE.Vector3,
  root: THREE.Vector3,
  target: THREE.Vector3,
  upper: number,
  lower: number,
  pole: THREE.Vector3,
): void {
  toTarget.subVectors(target, root);
  const reach = upper + lower;
  const floor = Math.abs(upper - lower) + 1e-4;
  let d = toTarget.length();
  if (d < 1e-5) {
    toTarget.set(0, -1, 0);
    d = 1;
  }
  toTarget.multiplyScalar(1 / d);
  d = Math.min(Math.max(d, floor), reach - 1e-4);

  // Distance along the root→target line to the joint's projection, and its offset.
  const a = (upper * upper - lower * lower + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, upper * upper - a * a));

  // Pole, made perpendicular to the chain, decides which way the joint breaks.
  poleFlat.copy(pole).addScaledVector(toTarget, -pole.dot(toTarget));
  if (poleFlat.lengthSq() < 1e-8) poleFlat.set(0, 0, 1).addScaledVector(toTarget, -toTarget.z);
  poleFlat.normalize();

  outJoint.copy(root).addScaledVector(toTarget, a).addScaledVector(poleFlat, h);
}

export type Rig = {
  root: THREE.Group;
  board: THREE.Group;
  /**
   * Per arm: its elbow pole was mirrored by the gripping rule (−pole) while the arm may
   * still be free. The free-arm bend then needs π more to be the true mirror (π − pole), so
   * one pole number mirrors right in both roles all the way through a switch grab's reach.
   * Set by the scene per frame; pose mode leaves it off.
   */
  poleFlip: { front: boolean; back: boolean };
  /** Shoulder-to-hand distance over arm reach. Above 1 means the arm is coming up short. */
  strain: { front: number; back: number };
  /**
   * How far short the hand actually is, in metres. A ratio tells you a pose is impossible;
   * this tells you how much to move, which is what you need while dragging a slider.
   */
  shortfall: { front: number; back: number };
  /**
   * Draw the red gap bars and tint an over-reaching arm. On while authoring, off in play —
   * a hand that misses during a trick should read as the trick going wrong, not as a debug
   * overlay. `createScene` turns it on with pose mode.
   */
  showReach(on: boolean): void;
  /** Hip-to-foot distance per leg, m. The knee angle it implies is what reads as a tuck. */
  legSpan: { front: number; back: number };
  /** Solved elbow positions. A diagnostic: where the arm routes is only checkable from these. */
  elbowAt: { front: THREE.Vector3; back: THREE.Vector3 };
  /** Spine direction, hips to shoulders. The frame board attitude should be measured in. */
  torsoAxis: THREE.Vector3;
  /** Joint positions in the root's frame after `apply`: a diagnostic for the grab-path check (scripts/grab-path.ts). */
  joints: RigJoints;
  /** Foot separation the leg solve produced. A diagnostic — the board is derived from it. */
  readonly stance: number;
  apply(drivers: RigDrivers, params: Params): void;
  /**
   * Where a shifty turns the board: 0 about its centre (an air shifty), 1 about the front
   * binding — the tail pushed round, as in a speed check. Set before `apply`.
   */
  shiftPivot: number;
  /**
   * Which binding that is: +1 the nose-side one, −1 the tail-side one — the foot leading the
   * travel, so riding switch a skid still swings the trailing end. Between the two the pivot
   * is that far along the board, which is how it crosses over. Set before `apply`.
   */
  shiftFoot: number;
  /**
   * rad the board is rolled about its own length under the body, + toe edge down: the edge
   * the feet have set, ahead of (or past) the body's lean. Set before `apply`.
   */
  edgeTip: number;
  /** Dressed rider (outfit.ts) or the bare segments the poses were authored on. */
  setDressed(on: boolean): void;
  /** Pivots the cloth springs turn (9c): the jacket skirt at the waist, the hood at the neck. */
  cloth: { skirt: THREE.Object3D; hood: THREE.Object3D };
  /** Outfit pieces the clip check measures (scripts/clip-check.ts). */
  fit: Outfit['fit'];
};

export type RigJoints = Record<
  'hip' | 'hipF' | 'hipB' | 'kneeF' | 'kneeB' | 'footF' | 'footB' | 'midBack' | 'chest' | 'head' | 'shoulderF' | 'shoulderB' | 'handF' | 'handB',
  THREE.Vector3
>;

const pivotAt = new THREE.Vector3();
const pivotMoved = new THREE.Vector3();

const SKIN = 0x2f6ee2;
const DARK = 0x1b1f24;
const MITT = 0x1b3f8f;
/** The one colour that means "this pose is not physically possible". */
const SHORT = 0xff2d2d;
/** Valid, but at full extension — no elbow room left, so no arm routing. */
const SNUG = 0xffa524;

/** Hip joints out from the pelvis centre, as a fraction of half the stance. */
const HIP_SPREAD = 0.42;

export function createRig(): Rig {
  const root = new THREE.Group();

  // Board hangs off the root so a tweak can rotate it about the grab point while the
  // hips stay in the clean frame (§7.4). Without that split the tweak is invisible.
  const board = new THREE.Group();
  root.add(board);

  board.add(createDeck());

  const pelvis = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.14, 0.22),
    new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.6 }),
  );
  // The spine in two, hips to mid-back and mid-back to shoulders, so the upper back can curl.
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.44 * SPINE_CURL_AT, 0.24),
    new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.6 }),
  );
  torso.geometry.translate(0, 0.22 * SPINE_CURL_AT, 0);
  const chest = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.44 * (1 - SPINE_CURL_AT), 0.24),
    new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.6 }),
  );
  chest.geometry.translate(0, 0.22 * (1 - SPINE_CURL_AT), 0);
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.19, 0.22, 0.19),
    new THREE.MeshStandardMaterial({ color: 0xf0d9b5, roughness: 0.7 }),
  );
  // A visor on the toe side, which is the way the rider faces. Without it the head is a
  // symmetric box and headYaw/headPitch are invisible however correctly they rotate it —
  // they measured 0.000 movement not because they were broken but because nothing about a
  // rotating cube reads.
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.07, 0.16),
    new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.35 }),
  );
  visor.position.set(-0.1, 0.02, 0);
  head.add(visor);

  const thighL = bone(SKIN, 0.11);
  const shinL = bone(SKIN, 0.1);
  const thighR = bone(SKIN, 0.11);
  const shinR = bone(SKIN, 0.1);
  const armLU = bone(SKIN, 0.085);
  const armLL = bone(SKIN, 0.08);
  const armRU = bone(SKIN, 0.085);
  const armRL = bone(SKIN, 0.08);
  // Hands. There were none — the arm chain just ended, so the thing being placed was
  // invisible and any driver that only moved the hand looked like it did nothing.
  const mittF = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.09, 0.075),
    new THREE.MeshStandardMaterial({ color: MITT, roughness: 0.6 }),
  );
  // Its own material, not the clone's shared one — otherwise tinting one mitt tints both and
  // the overlay cannot say *which* hand is short.
  const mittB = mittF.clone();
  mittB.material = new THREE.MeshStandardMaterial({ color: MITT, roughness: 0.6 });

  // The gap between where the hand got to and where the grab point is. This is the whole
  // point of the overlay: the number in the panel is easy to miss while you are dragging a
  // slider and watching the viewport, and an unreachable pose otherwise just looks posed.
  const gapF = bone(SHORT, 0.045);
  const gapB = bone(SHORT, 0.045);
  gapF.visible = false;
  gapB.visible = false;
  let reachOverlay = false;

  const bindF = createBinding(BOARD.stanceFront, 1);
  const bindB = createBinding(BOARD.stanceBack, -1);
  const bootF = bindF.group;
  const bootB = bindB.group;

  for (const part of [pelvis, torso, chest, head, thighL, shinL, thighR, shinR, armLU, armLL, armRU, armRL, mittF, mittB]) {
    part.castShadow = true;
    root.add(part);
  }
  root.add(gapF, gapB);
  board.add(bootF, bootB);

  const outfit = dress(
    { pelvis, torso, chest, head, thighs: [thighL, thighR], shins: [shinL, shinR], upperArms: [armLU, armRU], forearms: [armLL, armRL], mitts: [mittF, mittB], bootShafts: [bindF.shaft, bindB.shaft] },
    defaults.rig,
  );
  // Hiding a segment's material, not the mesh, keeps its outfit children drawn.
  const bare = [pelvis, torso, chest, head, visor, thighL, shinL, thighR, shinR, armLU, armLL, armRU, armRL, mittF, mittB];

  // Scratch, all reused — this runs every frame.
  const hipCentre = new THREE.Vector3();
  const hipL = new THREE.Vector3();
  const hipR = new THREE.Vector3();
  const legPull = new THREE.Vector3();
  const footF = new THREE.Vector3();
  const footB = new THREE.Vector3();
  const shoulder = new THREE.Vector3();
  const hand = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const elbowAim = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const chestPos = new THREE.Vector3();
  const grab = new THREE.Vector3();
  const palm = new THREE.Vector3();
  const palmGrip = new THREE.Vector3();
  const palmSide = new THREE.Vector3();
  const mittBasis = new THREE.Matrix4();
  const neckOffset = new THREE.Vector3();
  const hipQuat = new THREE.Quaternion();
  const spineQuat = new THREE.Quaternion();
  const chestQuat = new THREE.Quaternion();
  const midBack = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);

  /**
   * Where a hand sits when it isn't gripping. `raise` sweeps the shoulder from hanging at
   * the side through to roughly 155° of flexion, up and toe-ward. Kept at 0.95 of reach so
   * the arm reads as extended rather than locked.
   */

  const strain = { front: 0, back: 0 };
  const shortfall = { front: 0, back: 0 };
  const legSpan = { front: 0, back: 0 };
  const elbowAt = { front: new THREE.Vector3(), back: new THREE.Vector3() };
  const torsoAxis = new THREE.Vector3(0, 1, 0);
  const v3 = (): THREE.Vector3 => new THREE.Vector3();
  const joints: RigJoints = {
    hip: v3(), hipF: v3(), hipB: v3(), kneeF: v3(), kneeB: v3(), footF: v3(), footB: v3(), midBack: v3(),
    chest: v3(), head: v3(), shoulderF: v3(), shoulderB: v3(), handF: v3(), handB: v3(),
  };
  const kneeF = new THREE.Vector3();
  const kneeB = new THREE.Vector3();
  const legSegs: readonly LegSeg[] = [
    [hipL, kneeF, 'thighRadius'],
    [kneeF, footF, 'shinRadius'],
    [hipR, kneeB, 'thighRadius'],
    [kneeB, footB, 'shinRadius'],
    // Lower torso: a hand reaching down between the knees goes round the belly, not through it.
    [hipCentre, midBack, 'hipsRadius'],
  ];
  const boardLong = new THREE.Vector3();
  let effectiveStance = 0;

  const rig: Rig = {
    shiftPivot: 0,
    shiftFoot: 1,
    edgeTip: 0,
    root,
    board,
    strain,
    shortfall,
    legSpan,
    elbowAt,
    poleFlip: { front: false, back: false },
    torsoAxis,
    joints,
    showReach(on: boolean): void {
      reachOverlay = on;
      if (!on) {
        gapF.visible = false;
        gapB.visible = false;
      }
    },
    get stance() {
      return effectiveStance;
    },
    cloth: { skirt: outfit.skirt, hood: outfit.hood },
    fit: outfit.fit,
    setDressed(on: boolean): void {
      for (const m of bare) (m.material as THREE.Material).visible = !on;
      for (const piece of outfit.pieces) piece.visible = on;
    },

    apply(d, params) {
      const r = params.rig;
      const halfStance = (r.stanceWidth * d.stanceScale) / 2;

      /**
       * **The board is the fixed frame here.** It sits at the root, unrotated, and the feet
       * are bolted to its bindings. The body is then positioned *relative to it*.
       *
       * This walks back the derived-board inversion for the pose path, on purpose. Deriving
       * the board from the feet is right about the physics — it is bolted to two feet and its
       * attitude is an output — but it makes the rig unposeable: with rigid legs and the board
       * hanging off them, every pelvis driver moves the whole assembly and nothing moves
       * relative to anything. Measured: hip translation gave exactly 0.000 joint movement once
       * the board was anchored, and pelvis *rotation* tipped the rider and board over together
       * because the anchor cancelled position but not orientation.
       *
       * The cost, stated plainly: knee flexion is an output again, not a driver, so the
       * ≤10° divergence the patch note guaranteed by construction now has to be *watched* in
       * the readout instead. That is the trade for being able to place the rider at all.
       */
      board.quaternion.identity();
      board.position.set(0, 0, 0);
      const pitch = d.boardPitch;
      const roll = d.tweakRoll * params.grab.tweakRollMax;
      if (Math.abs(pitch) > 1e-5 || Math.abs(roll) > 1e-5) {
        // Pitch about the lateral axis first — nose up for positive — then the lesser roll
        // about the board's own length, which is what shows the base.
        boardLong.set(-1, 0, 0);
        board.quaternion.setFromAxisAngle(boardLong, pitch);
        if (Math.abs(roll) > 1e-5) {
          boardLong.set(0, 0, 1);
          tmpQuat.setFromAxisAngle(boardLong, roll);
          board.quaternion.multiply(tmpQuat);
        }
        // Pivot on the grabbed point so the hand stays where it was put (§7.4).
        const useFront = d.frontGrip >= d.backGrip;
        edgePoint(grab, useFront ? d.frontHandEdge : d.backHandEdge, useFront ? d.frontHandT : d.backHandT);
        board.position.copy(grab).applyQuaternion(board.quaternion).negate().add(grab);
      }
      // Shifty yaws the whole pitched and rolled board about its centre, under the hips —
      // spinFrame ∘ shifty ∘ pitch ∘ roll, the order the sim's landing test composes.
      if (d.shifty !== 0) {
        tmpQuat.setFromAxisAngle(yAxis, d.shifty);
        // About the leading binding when the trailing end is pushed round: hold that binding where it was.
        if (rig.shiftPivot > 0) pivotAt.set(BOARD.bootSetback, ANKLE_HEIGHT, halfStance * rig.shiftFoot).applyQuaternion(board.quaternion).add(board.position);
        board.quaternion.premultiply(tmpQuat);
        board.position.applyQuaternion(tmpQuat);
        if (rig.shiftPivot > 0) board.position.addScaledVector(pivotAt.sub(pivotMoved.copy(pivotAt).applyQuaternion(tmpQuat)), rig.shiftPivot);
      }

      // The edge the feet have set: the board rolled about its own length, where it now lies.
      if (rig.edgeTip !== 0) {
        boardLong.set(0, 0, 1);
        tmpQuat.setFromAxisAngle(boardLong, rig.edgeTip);
        board.quaternion.multiply(tmpQuat);
      }

      // 1. Feet, bolted to the bindings, following the board.
      footF.set(BOARD.bootSetback, ANKLE_HEIGHT, halfStance);
      footB.set(BOARD.bootSetback, ANKLE_HEIGHT, -halfStance);
      bootF.position.copy(footF);
      bootB.position.copy(footB);
      footF.applyQuaternion(board.quaternion).add(board.position);
      footB.applyQuaternion(board.quaternion).add(board.position);

      // 2. Pelvis, placed and oriented relative to the board. Sagittal pitch is about Z
      // because the rider faces −X, so Z is their left-right axis; negated so positive
      // `pelvisPitch` leans back toward the heel side.
      hipCentre.set(d.hipX, r.hipHeight + d.hipY, d.hipZ);
      // The stance: bindings turned to it, the hips after the feet's mean angle (rig.stanceTurn).
      const front = r.stanceFront * DEG;
      const back = r.stanceBack * DEG;
      bootF.rotation.y = front;
      bootB.rotation.y = back;
      hipQuat.setFromAxisAngle(yAxis, d.hipYaw + ((front + back) / 2) * r.stanceTurn);
      tmpQuat.setFromAxisAngle(zAxis, -d.pelvisPitch);
      hipQuat.multiply(tmpQuat);
      tmpQuat.setFromAxisAngle(xAxis, d.hipRoll);
      hipQuat.multiply(tmpQuat);
      pelvis.position.copy(hipCentre);
      pelvis.quaternion.copy(hipQuat);
      hipL.set(0, 0, halfStance * HIP_SPREAD).applyQuaternion(hipQuat).add(hipCentre);
      hipR.set(0, 0, -halfStance * HIP_SPREAD).applyQuaternion(hipQuat).add(hipCentre);
      // A leg can't stretch: if a binding is out of reach — a board tweaked hard about the
      // hand swings one end away — the body comes down to it, rather than the shin stopping
      // short of the boot. Twice, so pulling toward one foot can't leave the other out.
      for (let pass = 0; pass < 2; pass++) {
        for (let side = 0; side < 2; side++) {
          const hip = side === 0 ? hipL : hipR;
          legPull.subVectors(side === 0 ? footF : footB, hip);
          const over = legPull.length() - (r.thigh + r.shin) * LEG_MAX;
          if (over <= 0) continue;
          legPull.setLength(over);
          hipCentre.add(legPull);
          hipL.add(legPull);
          hipR.add(legPull);
        }
      }
      pelvis.position.copy(hipCentre);

      // 3. Spine chain.
      spineQuat.copy(hipQuat);
      tmpQuat.setFromAxisAngle(zAxis, d.spineBend);
      spineQuat.multiply(tmpQuat);
      tmpQuat.setFromAxisAngle(xAxis, d.spineSide);
      spineQuat.multiply(tmpQuat);
      tmpQuat.setFromAxisAngle(yAxis, d.spineTwist);
      spineQuat.multiply(tmpQuat);
      torso.position.copy(hipCentre);
      torso.quaternion.copy(spineQuat);
      // The upper back on its own joint, mid-spine: the curl, about the shoulders' own
      // left-right axis so it rounds whichever way they are twisted.
      midBack.set(0, r.spine * SPINE_CURL_AT, 0).applyQuaternion(spineQuat).add(hipCentre);
      tmpQuat.setFromAxisAngle(zAxis, d.spineCurl);
      chestQuat.copy(spineQuat).multiply(tmpQuat);
      chest.position.copy(midBack);
      chest.quaternion.copy(chestQuat);
      const upperSpine = r.spine * (1 - SPINE_CURL_AT);

      // 4. Head, in chest space.
      chestPos.set(0, upperSpine, 0).applyQuaternion(chestQuat).add(midBack);
      // Hips to shoulders: with no curl, exactly the old single-segment axis.
      torsoAxis.subVectors(chestPos, hipCentre).normalize();
      neckOffset.set(0, r.neck, 0).applyQuaternion(chestQuat);
      head.position.copy(chestPos).add(neckOffset);
      head.quaternion.copy(chestQuat);
      // The neck takes back part of the curl, so a hunched rider still looks down the line.
      tmpQuat.setFromAxisAngle(zAxis, -d.spineCurl * r.curlHeadLift);
      head.quaternion.multiply(tmpQuat);
      tmpQuat.setFromAxisAngle(yAxis, d.headYaw);
      head.quaternion.multiply(tmpQuat);
      tmpQuat.setFromAxisAngle(zAxis, d.headPitch);
      head.quaternion.multiply(tmpQuat);

      // 5. Legs, hips to the bolted feet — before the arms, which keep clear of them. Knee bend emerges from where the pelvis ended
      // up (§7.8); `kneeSplay` only picks which way it breaks — past π/2 the pole's X goes
      // positive and the knees break backward toward the heel side, which a method needs.
      legSpan.front = hipL.distanceTo(footF);
      legSpan.back = hipR.distanceTo(footB);
      // The knees point the board's way, not the body's: feet are bolted to the board, so a
      // shifty turns the knees with it. Without this a 90° shifty pointed both knees along
      // the board, into each other, and the legs crossed.
      // Each knee aims off its own foot: `kneeSplay` was authored at BOARD's stance, so it is
      // carried as an offset from there and every pose is unchanged at that stance.
      const splayF = d.kneeSplay + front - BOARD.stanceFront;
      const splayB = d.kneeSplay - back + BOARD.stanceBack;
      pole.set(-Math.cos(splayF), 0, Math.sin(splayF)).applyAxisAngle(yAxis, d.shifty);
      solveTwoBone(kneeF, hipL, footF, r.thigh, r.shin, pole);
      placeBone(thighL, hipL, kneeF, r.thigh);
      placeBone(shinL, kneeF, footF, r.shin);
      pole.set(-Math.cos(splayB), 0, -Math.sin(splayB)).applyAxisAngle(yAxis, d.shifty);
      solveTwoBone(kneeB, hipR, footB, r.thigh, r.shin, pole);
      placeBone(thighR, hipR, kneeB, r.thigh);
      placeBone(shinR, kneeB, footB, r.shin);
      // 6. Arms. `reach` stays an output and a validity test: above 1.0 the hand cannot touch
      // the grab point, and the IK clamps rather than stretching, so it shows as a gap.
      const armReach = r.upperArm + r.forearm;
      for (const side of [1, -1]) {
        const front = side === 1;
        shoulder
          .set(0, upperSpine, (front ? 1 : -1) * (r.shoulderWidth / 2))
          .applyQuaternion(chestQuat)
          .add(midBack);
        const swing = front ? d.frontShoulderSwing : d.backShoulderSwing;
        const outward = front ? d.frontShoulderOut : d.backShoulderOut;
        const flex = front ? d.frontElbow : d.backElbow;
        const poleAngle = front ? d.frontElbowPole : d.backElbowPole;

        // Free arm: pure FK, so both hands are placeable joint by joint and independently.
        const fkPole = (front ? rig.poleFlip.front : rig.poleFlip.back) ? poleAngle + Math.PI : poleAngle;
        solveArmFK(elbow, hand, shoulder, chestQuat, swing, outward, flex, fkPole, side, r);
        // Where the shoulder drivers aimed the elbow. Keep it — the grip solve needs it.
        elbowAim.subVectors(elbow, shoulder);

        const g = front ? d.frontGrip : d.backGrip;
        if (g > 0) {
          // Gripping: the hand is pulled to the grab point and the elbow solves to suit.
          edgePoint(grab, front ? d.frontHandEdge : d.backHandEdge, front ? d.frontHandT : d.backHandT, params.grab.gripOut);
          grab.applyQuaternion(board.quaternion).add(board.position);
          fkHand.copy(hand);
          hand.lerp(grab, Math.min(g, 1));

          // The pole is the elbow direction the shoulder drivers asked for, not a ring at a
          // fixed elevation. That ring was one degree of freedom, and it left Swing, Out and
          // Elbow doing nothing whenever a hand gripped — so the arm's route to the board was
          // unauthorable, and a japan's front arm could only pass straight through the front
          // leg. Steering the elbow with Swing and Out is what routes the arm over the leg or
          // down between them.
          //
          // `flex` stays genuinely inert here, and correctly so: once both ends are fixed the
          // elbow angle follows from the distance and is not free to choose.
          gripPole(pole, elbowAim, shoulder, fkHand, grab, hand, poleAngle, Math.min(g, 1));
          solveTwoBone(elbow, shoulder, hand, r.upperArm, r.forearm, pole);
        }
        if (r.armClear > 0) clearArm(legSegs, board, chestQuat, shoulder, elbow, hand, Math.min(g, 1), r);
        const span = shoulder.distanceTo(hand);
        const need = span / armReach;
        const missing = g > 0 ? Math.max(span - armReach, 0) : 0;
        if (front) {
          strain.front = g > 0 ? need : 0;
          shortfall.front = missing;
        } else {
          strain.back = g > 0 ? need : 0;
          shortfall.back = missing;
        }

        (front ? elbowAt.front : elbowAt.back).copy(elbow);
        (front ? joints.shoulderF : joints.shoulderB).copy(shoulder);
        placeBone(front ? armLU : armRU, shoulder, elbow, r.upperArm);
        placeBone(front ? armLL : armRL, elbow, hand, r.forearm);
        // The mitt rides the end of the forearm, not the target, so a hand that cannot
        // reach visibly falls short instead of the arm quietly stretching to it.
        const mitt = front ? mittF : mittB;
        mitt.position
          .copy(elbow)
          .addScaledVector(dir.subVectors(hand, elbow).normalize(), Math.min(hand.distanceTo(elbow), r.forearm));
        // Along the forearm, palm rolled toward what it holds: the board when gripping, the
        // hips when free. Basis columns are the hand frame outfit.ts builds the mitt in.
        palm.subVectors(hipCentre, mitt.position).normalize();
        palmGrip.subVectors(board.position, mitt.position).normalize();
        palm.lerp(palmGrip, Math.min(g, 1)).addScaledVector(dir, -palm.dot(dir));
        if (palm.lengthSq() > 1e-8) {
          palm.normalize().negate(); // +z is the back of the hand
          palmSide.crossVectors(dir, palm);
          mittBasis.makeBasis(palmSide, dir, palm);
          mitt.quaternion.setFromRotationMatrix(mittBasis);
        }

        // Overlay: bar the mitt to the grab point it could not make, and colour the arm.
        // Two bands, not one. Red alone made 1.0 a target rather than a limit.
        const short = reachOverlay && missing > 1e-4;
        const snug = reachOverlay && !short && g > 0 && need > params.grab.reachWarn;
        const gapBar = front ? gapF : gapB;
        gapBar.visible = short;
        if (short) placeBone(gapBar, mitt.position, grab, span);
        const armColour = short ? SHORT : snug ? SNUG : SKIN;
        tint(front ? armLU : armRU, armColour);
        tint(front ? armLL : armRL, armColour);
        tint(mitt, short ? SHORT : snug ? SNUG : MITT);
      }

      outfit.pose();
      joints.hip.copy(hipCentre);
      joints.hipF.copy(hipL);
      joints.hipB.copy(hipR);
      joints.kneeF.copy(kneeF);
      joints.kneeB.copy(kneeB);
      joints.footF.copy(footF);
      joints.footB.copy(footB);
      joints.midBack.copy(midBack);
      joints.chest.copy(chestPos);
      joints.head.copy(head.position);
      joints.handF.copy(mittF.position);
      joints.handB.copy(mittB.position);
      // Boot shafts follow the shins, in the board's frame.
      tmpQuat.copy(board.quaternion).invert();
      aimShaft(bindF, dir.subVectors(kneeF, footF).applyQuaternion(tmpQuat));
      aimShaft(bindB, dir.subVectors(kneeB, footB).applyQuaternion(tmpQuat));
      effectiveStance = halfStance * 2;
    },
  };
  return rig;
}
