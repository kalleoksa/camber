import type { InputSnapshot } from '../../input/snapshot.ts';
import type { Params } from '../params.ts';
import { boardAttitude, GRABS, grabAttitude, nearestSpotFront, pickGrab, stickT } from '../grabs.ts';
import { axisX, axisY, axisZ, multiply, normalizeQuat, quat, rotate, setFromAxisAngle, type Quat } from '../quat.ts';
import type { RiderState } from '../state.ts';
import { flickOut, tryCapture } from './railed.ts';
import { tryPanel } from './walled.ts';
import { corkStick, setRotation, setTakeoffSpin, sideFlipsOn, stickRotation, takeoffAsk, takeoffSpinRate } from './grounded.ts';
import { createContact, type Terrain } from '../terrain.ts';
import {
  addScaled,
  clampLength,
  copyInto,
  cross,
  damp,
  dampScalar,
  dot,
  length,
  normalize,
  projectOntoPlane,
  scale,
  set,
  vec3,
  wrapAngle,
  type Vec3,
  planeHeading,
} from '../vec3.ts';
import * as dm from '../dmath.ts';

const contact = createContact();
const spin = quat();
const boardForward = vec3();
const boardUp = vec3();
const course = vec3();
const spinWorld = vec3();
const pitchQ = quat();
const rollQ = quat();
const shiftyQ = quat();
const UP = vec3(0, 1, 0);
const LATERAL = vec3(-1, 0, 0); // pitch axis: positive raises the nose, as the rig draws it
const LONG = vec3(0, 0, 1);
const levelAxis = vec3();
const stickW = vec3();
const spinW = vec3();
const levelQ = quat();
const steerQ = quat();
const composed = quat();
const grabForward = vec3();
const upBefore = vec3();
const upAfter = vec3();

export function stepAirborne(
  state: RiderState,
  input: InputSnapshot,
  params: Params,
  terrain: Terrain,
  dt: number,
): void {
  const p = state.position;
  const v = state.velocity;

  state.scrub = 0;
  state.compress = dampScalar(state.compress, input.rt, params.pop.compressResponse, dt);

  // Stick position means the same thing in the air as it did at takeoff: spin speed.
  // Just after a pop it still *is* takeoff — the window forgives a stick that lands a
  // frame after the trigger. After that, `air.authority` is how fast the board answers a
  // stick change, so a short air can't fully retarget. Holding the stick holds the spin;
  // centring it checks the spin at `air.checkRate` — opening up to spot the landing.
  // Checking only ever removes rotation, so takeoff still decides how much you have.
  // Disarmed means the thumb is still where the carve left it at takeoff: the spin coasts,
  // neither steered nor checked. Coming back through centre arms it; from then on the law
  // above applies unchanged.
  if (!state.spinArmed && Math.abs(input.lx) < params.air.spinArmBand) state.spinArmed = true;
  const flips = params.air.flipRate > 0;
  // Ridden off a rail's end: a flick a moment late still turns the board out (`rail.flickOut`).
  if (state.railExit === 2 && state.airTime < params.air.flickWindow) flickOut(state, input, params);
  if (state.popWindow > 0) {
    // Only a stronger stick counts: a late wind-up is forgiven, a flick already released
    // is not taken back. Read as a whip, same as the pop itself.
    state.popWindow = Math.max(0, state.popWindow - dt);
    const asked = flips
      ? length(takeoffAsk(stickW, state, input, params))
      : Math.abs(takeoffSpinRate(state, input, params));
    // Pre-rotation (two sticks): a wound stick that hasn't crossed to the other side is
    // still held, or being let go — not a send. Without this, letting go of the held stick
    // after the pop read as a flick the other way and reversed the slow spin.
    const a = params.air;
    const holding = params.input.scheme > 0 && a.preRotateGain > 0 && a.spinModel > 0 && a.loadToward <= 0 && Math.abs(state.windUp) > a.flickMin && input.lx * state.windUp >= 0;
    if (!holding && asked > Math.abs(state.spinRate)) setTakeoffSpin(state, input, params);
  } else if (!state.spinArmed && params.air.spinModel <= 0) {
    // coast
  } else if (params.air.spinModel > 0) {
    // (No arming here: tucking only scales the spin takeoff gave, so a stick still held
    // from the pop can't start one — holding on toward the spin just spins it faster.)
    // Spin model 1: the rotation is what the takeoff gave it. The stick, read against the
    // axis already turning, only tucks the body in (toward the spin) or opens it out
    // (against), which speeds the same rotation up or slows it — never starts or reverses it.
    // With side flips, X also reads about the board's length: toward a side flip it tucks it.
    // Against a spin or a nose/tail flip that part is perpendicular and drops out of the dot.
    let s = stickAlong(state, input, params);
    // The yaw check below reads the stick alone, not the shape the body takes on its own.
    const stick = s > 1 ? 1 : s < -1 ? -1 : s;
    const ax = state.spinAxis;
    // A flip's body shapes itself through the rotation as a rider's does: laid out off the
    // lip, tucked over the top, opening again as it comes round. Same momentum, so it is
    // slow–fast–slow, and the slow end is where the landing is spotted. The stick adds on top.
    const cork = params.air.corkSpot > 0 && ax.y !== 0 && (ax.x !== 0 || ax.z !== 0);
    if (((ax.x === 0 && ax.z !== 0) || momentumFlip(state, params) || cork) && params.air.flipSpot > 0) {
      axisY(boardUp, state.spinFrame);
      s += params.air.flipSpot * -dot(boardUp, state.groundNormal);
    }
    if (s > 1) s = 1;
    else if (s < -1) s = -1;
    const target = s >= 0 ? 1 + s * params.air.tuckGain : 1 + s * params.air.openGain;
    state.tuck += (target - state.tuck) * (1 - dm.exp(-params.air.tuckRate * dt));
    // Not pointing toward the spin, the yaw is checked — how you spot the landing. Centred
    // it slows over `air.checkRate`'s time, it doesn't stop dead; pushing against also opens
    // the body (the tuck above), so that slows hardest. The flip part is left to recoverCork,
    // so this never doubles up on a flip.
    // Centred checks at `centreShare` of the rate, so a spin you let go of still mostly comes round.
    if (params.air.centreCheck > 0 && stick <= 0) {
      const r = state.spinRate;
      // Small yaw (a carve carried off the lip) still checks at the whole rate.
      const yaw = Math.abs(state.spinAxis.y * r);
      const share = Math.max(params.air.centreShare, Math.min(1, params.air.centreFull / Math.max(yaw, 1e-6)));
      const k = params.air.checkRate * (share + (1 - share) * -stick);
      set(spinW, state.spinAxis.x * r, state.spinAxis.y * r * dm.exp(-k * dt), state.spinAxis.z * r);
      setRotation(state, spinW, params);
    }
  } else if (flips && (input.lx !== 0 || corkStick(input.ly, params) !== 0)) {
    // The stick read against the axis already turning: held, it holds the rotation — spin,
    // flip or the cork between — and eased, it slows it. It cannot swing the axis mid-air.
    stickRotation(stickW, -input.lx * params.air.spinTakeoff, input.ly, state, params);
    const target = dot(stickW, state.spinAxis);
    state.spinRate += (target - state.spinRate) * (1 - dm.exp(-params.air.authority * dt));
  } else if (!flips && input.lx !== 0) {
    const target = -input.lx * params.air.spinTakeoff;
    state.spinRate += (target - state.spinRate) * (1 - dm.exp(-params.air.authority * dt));
  } else {
    state.spinRate *= dm.exp(-params.air.checkRate * dt);
  }
  if (state.spinRate > params.air.spinMax) state.spinRate = params.air.spinMax;
  if (state.spinRate < -params.air.spinMax) state.spinRate = -params.air.spinMax;

  // Steering the air: with no spin to speak of, the left stick held turns the rider slowly
  // about up — arms and hips reorienting the body, not a spin started, so it turns only while
  // held and stops when let go. Lines a straight air up with a landing that isn't straight
  // ahead. Armed like the spin (the thumb back through centre since the pop), so a carve still
  // held off the lip doesn't steer.
  const steer = params.air.steerRate;
  if (steer > 0 && state.popWindow <= 0 && state.spinArmed && input.lx !== 0 && Math.abs(state.spinRate) < params.air.steerBelow) {
    const turn = -input.lx * steer * dt; // + raises heading, as a spin the same way would
    setFromAxisAngle(steerQ, state.airUp, turn);
    multiply(state.spinFrame, steerQ, state.spinFrame);
    normalizeQuat(state.spinFrame);
    state.airYaw += Math.abs(turn);
  }

  updateGrab(state, input, params, dt);

  // Shifty: board yawed under a still body. Buttons, so it's all or nothing in intent;
  // the spring is what makes it a motion rather than a snap.
  // Stick model 2: a bumper with the stick out is a grab, not a shifty.
  // Two sticks: the bumpers are the grab hands, and the shifty is the right stick on its own
  // — the lower body yawing the board, analog.
  const shifting = params.grab.stickModel < 2 || !state.grabHeld;
  const two = params.input.scheme > 0;
  const shiftyStick = two ? (input.lb || input.rb ? 0 : input.rx) : (input.rb ? 1 : 0) - (input.lb ? 1 : 0);
  const shiftyTarget = shifting ? shiftyStick * state.yawSense * params.air.shiftyMax : 0;
  state.shifty = dampScalar(state.shifty, shiftyTarget, params.air.shiftyRate, dt);
  // Two sticks: right stick Y, no bumper, pokes the board — up the leading end down, as the
  // press it also sets for the landing. Judged at contact with the rest of the drawn board.
  const dir = params.ground.switchEdges > 0 && state.switchRide ? -1 : 1;
  // Coming down, `air.pokeSettle` from contact, the same stick is the press you land into:
  // the poke eases to a press's own tip (`butter.pitch`), so landing into a butter reads as
  // a press, not a nose jammed in. Up in the air it's the full poke.
  const fall = -state.velocity.y;
  const settling = fall > 0 && state.clearance < fall * params.air.pokeSettle;
  const pokeMax = settling ? params.butter.pitch : params.air.pitchMax;
  const pitchTarget = two && !(input.lb || input.rb) ? -input.ry * dir * pokeMax : 0;
  state.airPitch = dampScalar(state.airPitch, pitchTarget, params.air.shiftyRate, dt);

  // A grab tucks the body in and spins faster; shoving the board out on a tweak extends
  // it and spins slower. Scales what the board does, not the rate the stick is steering.
  // With grabSpinByPlace the grab's own rate comes from where it is: between the feet the
  // body folds and spins faster, at a tip it stretches along the board and doesn't.
  const a = params.air;
  const tip = a.grabSpinByPlace > 0 ? smooth(Math.abs(state.grabT - 0.5) * 2) : 0;
  const held = a.tuckMultiplier + (a.tipMultiplier - a.tuckMultiplier) * tip;
  const body = held + (a.extendMultiplier - held) * state.tweak;
  const tuck = params.air.spinModel > 0 ? state.tuck : 1;
  const rate = state.spinRate * (1 + (body - 1) * state.grip) * tuck;

  // Only an axis off board up moves the base; skipped exactly on a flat spin, where it would
  // add nothing but rounding.
  const flipping = params.air.comHeight > 0 && (state.spinAxis.x !== 0 || state.spinAxis.z !== 0);
  let comBefore = 0;
  if (flipping) {
    axisY(upBefore, state.spinFrame);
    comBefore = state.com > 0 ? state.com : bodyCom(state, params);
  }

  // Body-fixed axis, so this is a local-space rotation. Never snapped, never quantized.
  setFromAxisAngle(spin, state.spinAxis, rate * dt);
  multiply(state.spinFrame, state.spinFrame, spin);
  normalizeQuat(state.spinFrame);
  if (flipping) {
    // The rider turns about the centre of mass, up the board from its base by however the
    // body is shaped — not about the base, which swung the body round the board in a flip.
    // `position` stays the board's base, so it moves by however much the rotation swung the
    // base round, and by however much tucking or opening moved the board under the body.
    // Levelling (below) is the legs moving the board, left about the base as it was.
    const com = bodyCom(state, params);
    axisY(upAfter, state.spinFrame);
    const dc = comBefore - com;
    p.x += (upBefore.x - upAfter.x) * com + upBefore.x * dc;
    p.y += (upBefore.y - upAfter.y) * com + upBefore.y * dc;
    p.z += (upBefore.z - upAfter.z) * com + upBefore.z * dc;
    state.com = com;
  } else state.com = 0;
  // Suck-up: the centre of mass keeps its path and the legs draw the board up toward it, so
  // the board clears more. On through the climb and the top, mostly let out over the last
  // `suckReachTime` so the legs have somewhere to absorb. A flip's own tuck already moves the
  // board under the body (above), so it lets go there.
  if (a.suckUp > 0) {
    // Reaching for the snow when it is `suckReachTime` away along the surface's normal —
    // falling onto it or, landing on terrain that rises to meet the board, flying into it.
    const n = state.groundNormal;
    const approach = -(v.x * n.x + v.y * n.y + v.z * n.z);
    const reach = approach > 0 && state.clearance < approach * a.suckReachTime ? a.suckReach : 0;
    // Drawn up on the way up only; past the top it holds, so a flip caught coming down doesn't
    // start sucking up before the landing. Not below `suckMinClear`: a skim over a bump isn't an air.
    const up = state.clearance < a.suckMinClear || fall > 0 ? Math.min(a.suckUp, state.legDraw) : a.suckUp;
    const target = flipping ? 0 : up * (1 - reach);
    const k = reach > 0 && a.suckReachRate > 0 ? a.suckReachRate : a.suckRate;
    const draw = state.legDraw + (target - state.legDraw) * (1 - dm.exp(-k * dt));
    const o = state.drawOffset;
    if (draw >= state.legDraw) {
      // Up along the board's up, toward the body.
      axisY(upAfter, state.spinFrame);
      const dd = draw - state.legDraw;
      o.x += upAfter.x * dd;
      o.y += upAfter.y * dd;
      o.z += upAfter.z * dd;
    } else {
      // Let out by the same share of what was drawn, wherever the board has turned since.
      const f = state.legDraw > 0 ? draw / state.legDraw : 0;
      o.x *= f;
      o.y *= f;
      o.z *= f;
    }
    state.legDraw = draw;
  }
  state.airYaw += Math.abs(rate) * dt;

  v.y -= params.world.gravity * dt;
  clampLength(v, params.world.terminalSpeed);
  addScaled(p, v, dt);
  state.airTime += dt;
  if (tryCapture(state, params, terrain, false)) return;
  if (terrain.panels.length > 0 && tryPanel(state, params, terrain)) return;

  terrain.sample(p.x, p.z, contact);
  state.clearance = p.y - contact.height;
  damp(state.groundNormal, contact.normal, params.ground.normalSmoothing, dt);
  levelBoard(state, params, dt);
  recoverCork(state, input, params, dt);

  if (params.air.comHeight > 0 && state.clearance > 0) {
    // Upside down the body is below the board: the body reaching the snow first is contact
    // too, and the landing test judges it (on the head, a bail). Only upside down — past
    // side-on to the ground below and to the sky, over plain snow — so every landing the board
    // could make, a quarter pipe's included, is still the board's.
    axisY(upAfter, state.spinFrame);
    const square = dot(upAfter, contact.normal);
    if (square < 0 && upAfter.y < 0 && contact.surface === 'snow' && state.clearance + (square - 1) * (params.air.bodyReach > 0 ? params.air.bodyReach : params.air.comHeight) <= 0) {
      land(state, params, contact.normal, false, contact.groomed, contact.hip);
      return;
    }
  }

  if (state.clearance > 0) return;

  p.y = contact.height;
  state.clearance = 0;
  land(state, params, contact.normal, contact.surface === 'wall', contact.groomed, contact.hip);
}

/**
 * The rider brings the board's pitch and roll round to the ground beneath — legs doing
 * what they do off a kicker, where the lip leaves the board nose-high and the landing is
 * steeper than the slope. Without it every straight air off a lip lands nose-high and
 * sketchy. The rotation is about a world axis perpendicular to board up, so the spin's
 * yaw is untouched; a cork is left alone, since its tilt is the trick — levelling fades
 * out as the spin axis tilts toward `air.levelTiltMax`.
 */
function levelBoard(state: RiderState, params: Params, dt: number): void {
  const rate = params.air.levelRate;
  if (rate <= 0) return;
  // An air off a pipe's face comes back down onto that face: the ground below is its deck
  // or coping, and levelling to that would land the board flat on a near-vertical wall.
  if (params.wall.vertExit > 0 && (state.faceX !== 0 || state.faceZ !== 0)) return;
  if (params.air.levelWhole > 0) {
    // Rotate the takeoff surface's up toward the ground below, and the board with it, as
    // one rigid rotation. A full spin about any axis brings the board back to its takeoff
    // attitude, so correcting that attitude rather than board up lands flat spins and
    // corks alike on the landing's angle, and never fights the spin itself.
    cross(levelAxis, state.airUp, state.groundNormal);
    const s = length(levelAxis);
    if (s < 1e-9) return;
    const angle = dm.atan2(s, dot(state.airUp, state.groundNormal));
    scale(levelAxis, 1 / s);
    setFromAxisAngle(levelQ, levelAxis, angle * (1 - dm.exp(-rate * dt)));
    multiply(state.spinFrame, levelQ, state.spinFrame);
    normalizeQuat(state.spinFrame);
    rotate(state.airUp, levelQ, state.airUp);
    normalize(state.airUp);
    return;
  }
  // Older rule, kept so takes recorded under it replay: level board up, faded out on corks.
  const tilt = Math.abs(state.spinAxis.z) / dm.sin(params.air.levelTiltMax);
  const weight = 1 - Math.min(1, tilt);
  if (weight <= 0) return;
  levelBoardUp(state, rate * weight, dt);
}

/**
 * Coming out of a cork. A spin about a fixed tilted axis only brings the board back
 * upright after whole turns — at a 540 it is tipped over by twice the tilt — so a cork
 * that lands fakie has to change axis in the air, which is what a rider does: go off
 * axis, then open up and come back flat for the landing. Holding stick Y keeps the cork,
 * as holding X keeps the spin; centring it swings the body-fixed spin axis back to board
 * up and rights the board toward the ground below, the spin itself untouched.
 */
/** m up the board to the centre of mass: neutral `air.comHeight`, higher opened out, lower tucked or holding a grab. */
function bodyCom(state: RiderState, params: Params): number {
  const a = params.air;
  const model = a.spinModel > 0;
  const open = model && state.tuck < 1 ? Math.min(1, (1 - state.tuck) / Math.max(a.openGain, 1e-3)) : 0;
  const tucked = model && state.tuck > 1 ? Math.min(1, (state.tuck - 1) / Math.max(a.tuckGain, 1e-3)) : 0;
  const shape = a.comHeight + open * a.comOpenRise - tucked * a.comTuckDrop;
  return shape + (a.comHeight - a.comGrabDrop - shape) * state.grip;
}

/** A flip with no spin in it, under the momentum rule: wildcat, tamedog, barrel roll, or the diagonal between. */
function momentumFlip(state: RiderState, params: Params): boolean {
  const ax = state.spinAxis;
  return params.air.flipMomentum > 0 && params.air.flipRate > 0 && ax.y === 0 && (ax.x !== 0 || ax.z !== 0);
}

/** A cork, rodeo or misty under the momentum rule: a flip part (X or Z) with spin in it. */
function momentumCork(state: RiderState, params: Params): boolean {
  const ax = state.spinAxis;
  return params.air.corkMomentum > 0 && params.air.flipRate > 0 && ax.y !== 0 && (ax.x !== 0 || ax.z !== 0);
}

/**
 * Spin model 1: the stick read against the rotation already turning, −1 (fully against,
 * opening out) .. +1 (fully toward, tucking in). Full stick toward a flip is a full tuck: a
 * side or momentum flip is scaled by the flip's own rate, so it reaches it; the rest keep
 * the older, larger scale they were tuned on.
 */
function stickAlong(state: RiderState, input: InputSnapshot, params: Params): number {
  if (state.spinRate === 0) return 0;
  // With side flips, X also reads about the board's length: toward a side flip it tucks it.
  // Against a spin or a nose/tail flip that part is perpendicular and drops out of the dot.
  stickRotation(stickW, -input.lx * params.air.spinTakeoff, input.ly, state, params, sideFlipsOn(params) ? input.lx : 0);
  const ax = state.spinAxis;
  const norm = ax.z !== 0 || momentumFlip(state, params)
    ? Math.max(Math.sqrt((ax.x * params.air.flipRate) ** 2 + (ax.y * params.air.spinTakeoff) ** 2 + (ax.z * params.air.flipRate) ** 2), 1e-6)
    : Math.max(params.air.spinTakeoff, params.air.flipRate, 1e-6);
  const along = (dot(stickW, ax) * (state.spinRate > 0 ? 1 : -1)) / norm;
  return along > 1 ? 1 : along < -1 ? -1 : along;
}

function recoverCork(state: RiderState, input: InputSnapshot, params: Params, dt: number): void {
  const rate = params.air.corkRecover;
  const flips = params.air.flipRate > 0;
  if (rate <= 0 || state.popWindow > 0) return;
  const dead = params.air.corkDeadzone;
  const k = 1 - dm.exp(-rate * dt);
  const cork = momentumCork(state, params);
  if (cork || momentumFlip(state, params)) {
    // A flip keeps its momentum wherever it is — let go upside down and it carries on
    // round. Only once it is coming round (board within `air.corkRightMax` of the ground)
    // does letting go spot the landing: the flip unwinds and the board rights. Stick still
    // held toward the flip tucks straight through the window into the next one.
    if (stickAlong(state, input, params) > params.air.corkDeadzone1) return;
    axisY(boardUp, state.spinFrame);
    if (dot(boardUp, state.groundNormal) < dm.cos(params.air.corkRightMax)) return;
    // Coming round, not going out: just off the lip a slow flip (and every cork, whose board
    // up leaves upright slowly) is still in the window, and catching it there would unwind
    // the flip before it had gone round at all.
    rotate(spinWorld, state.spinFrame, state.spinAxis);
    cross(levelAxis, spinWorld, boardUp);
    if (dot(levelAxis, state.groundNormal) * state.spinRate < 0) return;
    // Only the flip part unwinds: a cork's spin carries on round, as a flat spin, untouched.
    set(spinW, state.spinAxis.x * state.spinRate * (1 - k), state.spinAxis.y * state.spinRate, state.spinAxis.z * state.spinRate * (1 - k));
    setRotation(state, spinW, params);
    // Spotting the landing is still the body turning, so it turns about the centre of mass.
    const com = state.com;
    if (com > 0) axisY(upBefore, state.spinFrame);
    levelBoardUp(state, rate, dt);
    if (com > 0) {
      axisY(upAfter, state.spinFrame);
      state.position.x += (upBefore.x - upAfter.x) * com;
      state.position.y += (upBefore.y - upAfter.y) * com;
      state.position.z += (upBefore.z - upAfter.z) * com;
    }
    return;
  }
  if (flips && state.spinAxis.x === 0) {
    if (state.spinAxis.z === 0) return;
    // A side flip keeps its momentum wherever it is — let go upside down and it carries on
    // round. Only once it is coming round (board within `air.corkRightMax` of the ground)
    // does letting go spot the landing: the flip unwinds and the board rights. Stick still
    // held toward the flip tucks straight through the window into the next one.
    const dir = params.air.switchFlips > 0 && state.switchRide ? -1 : 1;
    if (Math.abs(input.lx) > params.air.corkDeadzone1 && input.lx * dir * state.spinAxis.z * state.spinRate > 0) return;
    axisY(boardUp, state.spinFrame);
    if (dot(boardUp, state.groundNormal) < dm.cos(params.air.corkRightMax)) return;
    set(spinW, state.spinAxis.x * state.spinRate, state.spinAxis.y * state.spinRate, state.spinAxis.z * state.spinRate);
    spinW.z *= 1 - k;
    setRotation(state, spinW, params);
    levelBoardUp(state, rate, dt);
    return;
  }
  // The off-axis part lives in X under the flip rule, in Z under the older one.
  if (!flips && state.spinAxis.z === 0) return;
  if (Math.abs(input.ly) > dead) return;
  if (flips) {
    // Still far over, the cork carries on: rotation about its tilted axis brings the board
    // back round, and stripping the flip here would freeze it on its side.
    axisY(boardUp, state.spinFrame);
    if (params.air.corkCarry > 0 && dot(boardUp, state.groundNormal) < dm.cos(params.air.corkRightMax)) return;
    // Only the flip part unwinds; the spin part is left exactly as it was, so letting go
    // mid-flip can't turn the flip's momentum into yaw nobody asked for.
    set(spinW, state.spinAxis.x * state.spinRate, state.spinAxis.y * state.spinRate, state.spinAxis.z * state.spinRate);
    // A cork tilted over the edge it popped off (a rodeo off the heels, a misty off the toes)
    // comes out of its tilt with its flip; otherwise it would be left rolling with the spin.
    const tiltedCork = params.air.edgeTilt > 0 && state.spinAxis.y !== 0;
    spinW.x *= 1 - k;
    if (tiltedCork) spinW.z *= 1 - k;
    setRotation(state, spinW, params);
    // A diagonal's side part is a side flip: no righting toward the ground while it turns.
    if (!tiltedCork && state.spinAxis.z !== 0) return;
    // Opening up only rights a board that is already coming round: within
    // `air.corkRightMax` of the ground below. Past that the flip has to finish on its own
    // momentum — otherwise any flip, let go upside down, would land itself.
    axisY(boardUp, state.spinFrame);
    if (dot(boardUp, state.groundNormal) < dm.cos(params.air.corkRightMax)) return;
  } else {
    state.spinAxis.z *= 1 - k;
    state.spinAxis.y = Math.sqrt(Math.max(0, 1 - state.spinAxis.z * state.spinAxis.z));
  }
  levelBoardUp(state, rate, dt);
}

/** Board up toward the ground below, about a world axis perpendicular to it — spin untouched. */
function levelBoardUp(state: RiderState, rate: number, dt: number): void {
  axisY(boardUp, state.spinFrame);
  cross(levelAxis, boardUp, state.groundNormal);
  const s = length(levelAxis);
  if (s < 1e-9) return;
  const angle = dm.atan2(s, dot(boardUp, state.groundNormal));
  scale(levelAxis, 1 / s);
  setFromAxisAngle(levelQ, levelAxis, angle * (1 - dm.exp(-rate * dt)));
  // World-frame rotation, so it goes on the left.
  multiply(state.spinFrame, levelQ, state.spinFrame);
  normalizeQuat(state.spinFrame);
}

/**
 * Right stick is a point on the board (§7.3): direction picks where, magnitude past
 * `grab.commit` reaches for it, past `grab.tweakEnter` shoves the board out. The hand is
 * chosen from `t` when it starts reaching and kept until it lets go, so sliding along the
 * board mid-grab doesn't swap hands.
 */
function smooth(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

function updateGrab(state: RiderState, input: InputSnapshot, params: Params, dt: number): void {
  const g = params.grab;
  const m = Math.min(1, Math.sqrt(input.rx * input.rx + input.ry * input.ry));
  let tweakTarget = 0;

  if (g.stickModel >= 2) {
    // LB is the leading hand and RB the trailing one. Took off switch, the same bumper and
    // stick is the switch version of the grab (`grab.switchGrabs`): mirrored nose-for-tail,
    // the other physical hand — a switch method, not a regular grab reached the wrong way.
    // (At 0, the older rule: LB the left hand always, nothing mirrored.) The stick picks
    // where the hand goes; the grab is
    // fixed when the hand reaches and held until either is let go, so sweeping the stick
    // mid-grab only changes the tweak. Both bumpers: not yet anything (two-hand grabs).
    const hand = input.lb !== input.rb;
    const held = hand && m > g.commit;
    if (held && !state.grabHeld) {
      state.grabFront = input.lb;
      state.grabId = pickGrab(state.grabFront, input.rx, input.ry);
      const spot = GRABS[state.grabId];
      state.grabEdge = spot ? spot.edge : 0;
      state.grabT = spot ? spot.t : 0.5;
      state.grabSwitch = g.switchGrabs > 0 && state.switchRide;
    }
    // Let go with one hand and grab with the other: a different grab, picked fresh.
    if (held && state.grabHeld && input.lb !== state.grabFront) state.grabHeld = false;
    else state.grabHeld = held;
    if (held) {
      state.grip = Math.min(1, state.grip + dt / g.reachTime);
      if (m > g.tweakEnter) tweakTarget = ((m - g.tweakEnter) / (1 - g.tweakEnter)) * state.grip;
    } else {
      state.grip = Math.max(0, state.grip - dt / g.releaseTime);
    }
  } else if (m > g.commit) {
    const edge = (input.rx / m) * g.edgeSharpness;
    state.grabEdge = edge > 1 ? 1 : edge < -1 ? -1 : edge;
    // Model 1: sideways is the edge's main grab and the hand is the nearest named grab's.
    // Model 0 (old takes): t straight off stick Y, front hand on the nose half — a sideways
    // stick sat between melon and stalefish (or mute and indy) and a few degrees picked the hand.
    const centred = g.stickModel > 0;
    state.grabT = centred ? stickT(input.ry, input.rx, state.grabEdge, g.stickBand) : 0.5 + 0.5 * (input.ry / m);
    if (state.grip === 0) {
      state.grabFront = centred ? nearestSpotFront(state.grabEdge, state.grabT) : state.grabT >= 0.5;
      // Took off switch: the switch version of the grab, so stick up is the end that led
      // at takeoff. Mode 1 read travel at the moment of reaching instead, which mirrored
      // the grab and swapped hands whenever a spin had the tail leading — kept for old takes.
      const mirror = params.grab.switchMirror;
      if (mirror >= 2) {
        state.grabSwitch = state.switchRide;
      } else {
        axisZ(grabForward, state.spinFrame);
        const v = state.velocity;
        state.grabSwitch = mirror > 0 && grabForward.x * v.x + grabForward.z * v.z < 0;
      }
    }
    state.grip = Math.min(1, state.grip + dt / g.reachTime);
    // Only a hand that has hold of the board can shove it.
    if (m > g.tweakEnter) tweakTarget = ((m - g.tweakEnter) / (1 - g.tweakEnter)) * state.grip;
  } else {
    state.grip = Math.max(0, state.grip - dt / g.releaseTime);
  }

  // Recovery is its own rate and does not wait for the hand: letting go always starts
  // pulling the board back, which is the wager in §6. Still holding, easing the stick in
  // brings the board back under at `untweakRate` — slower than the release, so an un-tweak
  // reads as a move of its own and doesn't change how forgiving a late release is.
  const holding = g.stickModel >= 2 ? state.grabHeld : m > g.commit;
  const back = holding && g.untweakRate > 0 ? g.untweakRate : g.tweakRecover;
  const rate = tweakTarget > state.tweak ? g.tweakRate : back;
  state.tweak = dampScalar(state.tweak, tweakTarget, rate, dt);
}

/**
 * Drawn board = spinFrame ∘ shifty ∘ pitch ∘ roll — what the landing test must read (§6,
 * §7.4), in exactly the order the rig draws it: the shifty yaws the board under the body,
 * then the grab's attitude pitches it about its lateral axis and rolls it about its length.
 * The pivot about the grab point only moves the board, so it doesn't enter the angles.
 */
function composeBoard(out: Quat, state: RiderState, params: Params): Quat {
  const a =
    params.grab.stickModel >= 2
      ? grabAttitude(state.grabId, state.grip, state.tweak, params)
      : boardAttitude(state.grabEdge, state.grabT, state.grip, state.tweak, params);
  // The grab's own yaw rides with the shifty: both turn the drawn board about its up axis.
  setFromAxisAngle(shiftyQ, UP, state.shifty + (state.grabSwitch ? -a.yaw : a.yaw));
  // A switch grab is the mirror image nose-for-tail: pitch turns over, roll about the
  // board's length doesn't.
  setFromAxisAngle(pitchQ, LATERAL, (state.grabSwitch ? -a.pitch : a.pitch) + state.airPitch);
  setFromAxisAngle(rollQ, LONG, a.roll * params.grab.tweakRollMax);
  multiply(out, state.spinFrame, shiftyQ);
  multiply(out, out, pitchQ);
  return multiply(out, out, rollQ);
}

/**
 * Design §6. The whole thing turns on two angles, and it is deliberately the only place
 * rotation is ever corrected. Resist adding a rotation-count check — the angle contains it.
 */
function land(state: RiderState, params: Params, n: Vec3, onWall: boolean, groomed: number, hip: number): void {
  state.legDraw = 0;
  set(state.drawOffset, 0, 0, 0);
  const v = state.velocity;

  state.impact = Math.abs(dot(v, n));

  // The slash: off a small air the shifty isn't judged — the board comes down across the
  // travel as the skid it lands in (`skidOffset`, which the right stick goes on holding).
  // All of it up to `land.slashAir` of air, less over the next `slashFade`, and what is left
  // is judged with the rest of the board. Not onto a wall, which has no skid.
  const l = params.land;
  let slash = 0;
  if (l.slashAir > 0 && params.input.scheme > 0 && params.ground.skidAngle > 0 && !onWall && state.shifty !== 0) {
    const over = state.airTime - l.slashAir;
    let share = over <= 0 ? 1 : l.slashFade > 0 ? Math.max(0, 1 - over / l.slashFade) : 0;
    if (l.slashAway > 0) {
      // Only a shifty that turns the board off its line. With the board itself across the
      // travel (off a boardslide) the shifty is what lines it up: that is judged, not taken.
      // Either end leading counts as in line, so the measure is |board · travel|.
      axisZ(boardForward, state.spinFrame);
      axisX(boardUp, state.spinFrame); // the heel axis, in a scratch the landing fills below
      const plain = boardForward.x * v.x + boardForward.y * v.y + boardForward.z * v.z;
      const side = boardUp.x * v.x + boardUp.y * v.y + boardUp.z * v.z;
      const turned = plain * dm.cos(state.shifty) + side * dm.sin(state.shifty);
      if (Math.abs(turned) > Math.abs(plain)) share = 0;
    }
    slash = state.shifty * share;
    state.shifty -= slash;
  }

  // A method still hanging off axis at contact fails θ and φ both — hold it for style,
  // pull it back in time, or eat it.
  composeBoard(composed, state, params);
  axisZ(boardForward, composed);
  axisY(boardUp, composed);
  state.grip = 0;
  state.grabHeld = false;
  state.tweak = 0;
  state.shifty = 0;
  state.airPitch = 0;
  projectOntoPlane(boardForward, n);
  normalize(boardForward);

  copyInto(course, v);
  projectOntoPlane(course, n);
  const courseSpeed = length(course);

  // The board's heading is whatever the air left it at, not what it took off with —
  // otherwise a 180 lands, is judged, and is then silently rebuilt facing forward.
  if (boardForward.x !== 0 || boardForward.z !== 0) state.heading = planeHeading(boardForward, n);

  // Below walking pace the velocity direction is noise, so only the roll angle matters.
  let theta = 0;
  if (courseSpeed > params.ground.pivotSpeed) {
    normalize(course);
    const cos = Math.min(1, Math.max(-1, dot(boardForward, course)));
    theta = dm.acos(cos);
    if (theta > Math.PI / 2) theta = Math.PI - theta; // fold: switch landings are legal
  }
  // Flying into a wall fast enough sticks: the board is slaved to the face, so only the
  // heading angle is judged — the roll test would bail every ollie onto a wall.
  const wall = onWall && n.y < dm.cos(params.wall.minAngle) && courseSpeed >= params.wall.minSpeed;
  // Legs bent for it (RT held, `compress`) bring the board onto the slope by up to
  // `land.legReach` — knees and hips take up the tilt the body can't rotate away in the air.
  const tilt = dm.acos(Math.min(1, Math.max(-1, dot(boardUp, n))));
  const phi = wall ? 0 : Math.max(0, tilt - params.land.legReach * state.compress);

  // Impact: how hard you came down, judged apart from the angles. Absorbing (RT held,
  // `compress`) raises both limits. Flying onto a wall is an entry, not a landing.
  // Powder cushions a landing the piste would punish.
  const give = (1 + params.land.absorbGain * state.compress) * (1 + (params.powder.landing - 1) * params.powder.mix * (1 - groomed));
  const hard = !wall && state.impact >= params.land.impactSketchy * give;
  const broken = !wall && state.impact >= params.land.impactBail * give;

  state.saveable = false;
  state.reverted = false;
  state.stickArmed = false;
  state.slash = false;
  if (!broken && !hard && theta < params.land.clean && phi < params.land.rollClean) {
    state.landing = 'clean';
  } else if (!broken && theta < params.land.sketchy && phi < params.land.rollSketchy) {
    state.landing = 'sketchy';
    // Sketchy only for the rotation — the board lined up, the impact taken — is a save.
    state.saveable = params.land.save > 0 && !hard && phi < params.land.rollClean;
  } else {
    state.mode = 'bailed';
    state.landing = 'bail';
    state.bailTime = 0;
    state.spinRate = 0;
    state.skid = 0;
    state.headingTarget = state.heading;
    return;
  }

  // Aim heading at the direction of travel, keeping switch if that is the near side.
  // Converged over the absorb window rather than teleported — an instant snap of up to
  // land.sketchy reads as the game rounding your trick off for you.
  // Not on a hip (`land.hipSnap` 0): its landing turns the line of travel itself — falling
  // speed becomes speed down the wall — and a board pulled onto that is turned a quarter
  // turn for the rider, who was holding the angle they meant to land at.
  if (courseSpeed > params.ground.pivotSpeed && !(hip > 0 && params.land.hipSnap <= 0)) {
    const courseHeading = planeHeading(course, n);
    const delta = wrapAngle(courseHeading - state.heading);
    state.headingTarget = wrapAngle(Math.abs(delta) > Math.PI / 2 ? courseHeading + Math.PI : courseHeading);
  } else {
    state.headingTarget = state.heading;
  }

  projectOntoPlane(v, n);
  if (state.landing === 'sketchy') scale(v, 1 - params.land.sketchySpeedLoss);

  // The spin about the landing surface's normal, part of it carried into a skid on the snow.
  // A positive turn about the normal raises heading, so it goes in as is.
  rotate(spinWorld, state.spinFrame, state.spinAxis);
  state.skid = wall ? 0 : params.land.skidCarry * state.spinRate * dot(spinWorld, n);

  // Stood up: the part of the shifty the slash took is the skid's swing from the first tick.
  if (slash !== 0 && !wall) {
    state.skidOffset = slash;
    state.slash = true;
  }

  state.mode = wall ? 'walled' : 'grounded';
  state.airTime = 0;
  state.spinRate = 0;
  state.absorb = params.land.absorbTime;
}

