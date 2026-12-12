import { createHasher, type Hasher } from '../sim/hash.ts';
import type { Params } from '../sim/params.ts';
import * as dm from '../sim/dmath.ts';
import { axisY, quat, rotate } from '../sim/quat.ts';
import type { RiderState } from '../sim/state.ts';
import { vec3 } from '../sim/vec3.ts';
import { butterAmount } from '../sim/states/grounded.ts';

/**
 * Render-owned secondary motion: the springs that lag behind sim state (design §7.6).
 *
 * It lives on the render side of invariant 5 — the sim never reads it — but it is stepped
 * on the fixed sim tick rather than on the render frame, and that is the whole point.
 * Replay re-simulates from recorded input, so sim state is bit-identical on playback while
 * the frame loop is not: rAF delivers a different cadence every run. A spring integrated
 * per frame therefore diverges between a take and its replay with no clock read and no
 * randomness anywhere in it, which is the failure the naive reading of "don't use the wall
 * clock" misses. Stepping per tick makes this state a function of (tick, sim state, params)
 * and nothing else, so it reproduces for the same reason the sim does.
 *
 * Deliberately free of Three.js and of any float the sim owns, so the headless determinism
 * check can step it too. Cloth bones (9c) live here too,
 * for the same reason — never in a per-frame update.
 */

export type Secondary = {
  hipY: number; // m along the board normal, − is crouch. Feeds RigDrivers.hipY
  hipVel: number; // m/s
  twist: number; // rad of spine twist from wind-up and shoulder lead (§7.7). Adds to spineTwist
  twistVel: number;
  head: number; // rad of head yaw leading the spin. Adds to headYaw
  headVel: number;
  // Cloth (9c). Skirt about the waist, hood about the back of the neck, each on two axes
  // in the rider's frame: X swings it along the board, Z toe-to-heel.
  skirtX: number;
  skirtXVel: number;
  skirtZ: number;
  skirtZVel: number;
  hoodX: number;
  hoodXVel: number;
  hoodZ: number;
  hoodZVel: number;
  // Loose body: smoothed board-frame acceleration, and the arm and hip springs it drives.
  accX: number;
  accY: number;
  accZ: number;
  lastVx: number;
  lastVy: number;
  lastVz: number;
  lastHeading: number;
  // Balance: rad the body tips toward the board's heel (+X, so − is toward the toes) to stand
  // along what it feels as up — gravity plus the board's own acceleration. Sprung, so it lags
  // and swings through a turn change like a body, not a hinge.
  lean: number;
  leanVel: number;
  // Flex (docs/flex-reference.md). `carve` is the load across the board as the body takes
  // it up: sprung and soft-limited, so the posture swings through an edge change instead of
  // switching. `carveSink` is how far the legs have sunk into the turn — slowly, through it,
  // and up quicker out of it. `carvePeak` remembers a turn for a moment, so the edge change
  // after it can stand up over the board. `absorb` is a landing's give, eased back out.
  carve: number;
  carveVel: number;
  carveSink: number;
  carvePeak: number;
  absorb: number;
  armX: number; // rad, arms swung toward the heel (+) or toe
  armXVel: number;
  armZ: number; // rad, arms out along the board toward the nose (+)
  armZVel: number;
  swayX: number; // m of hip travel toward the heel
  swayXVel: number;
  swayZ: number; // m toward the nose
  swayZVel: number;
  // Body sequencing: yaw offsets from the board, + in the spin's direction (about board up).
  armYaw: number; // rad, the arms as a pair swung round the body
  armYawVel: number;
  armOpen: number; // rad, the arms spread out along the board
  armOpenVel: number;
  hipYaw: number; // rad, the hips; the shoulders' `twist` is measured from the board too
  hipYawVel: number;
  airCrouch: number; // 0..1, the compact no-grab air: knees up, back rounded
  // The suck-up's board offset (sim: state.drawOffset, legDraw), eased so a landing or a rail
  // catching the board mid-draw doesn't snap it. Not hashed. World m, and its length along board up.
  drawX: number;
  drawY: number;
  drawZ: number;
  draw: number;
  tip: number; // (not hashed) rad of drawn board pitch from the press: a butter or a loaded ollie/nollie on the snow, the pop's snap in the air. Eased, so takeoff doesn't jump between them
  /**
   * Spin landings: which shoulder the head goes over, relative to the board — +1 the nose,
   * −1 the tail, 0 the riding look. Set by the spin's direction, held `rig.landLookHold`
   * past touchdown, so a blind landing reads as one before the head comes round.
   */
  lookSign: number;
  lookHold: number; // s left of the hold after touchdown
  ridingLook: number; // rad, the riding look `head` was measured from last tick
  inAir: number; // 0..1, eased airborne — fades out the ground-only body shifts (presses)
  // Body lag on the snow (stepLanding): the body keeps its attitude as the board's tilt
  // changes under it — touchdown, a lip — bent at the hips, then springs back. Board frame:
  // toward the nose (about board X, drawn as hip roll), toward the heel (about board Z,
  // drawn as pelvis pitch). Not in the hash: new fields there would change every take's.
  landNose: number;
  landNoseVel: number;
  landHeel: number;
  landHeelVel: number;
  landFold: number; // rad, chest folded over the knees by the landing's absorb
  landFoldVel: number;
  hasUp: number; // 1 once lastUp holds a board up
  lastLean: number; // `lean` last tick, for what it took over from the hips' bend (rig.sideStiffness)
  lastUpX: number; // board up, world, last tick
  lastUpY: number;
  lastUpZ: number;
  // (not hashed) The side that is up, for the shoulder tilt (scene.ts): +X the heel side,
  // +Z the nose, about −1..1. Eased toward the wind-up's edge on snow, the spin axis's tilt in the air.
  leanX: number;
  leanZ: number;
};

const LAND_KEYS = ['drawX', 'drawY', 'drawZ', 'draw', 'tip', 'landNose', 'landNoseVel', 'landHeel', 'landHeelVel', 'landFold', 'landFoldVel', 'hasUp', 'lastLean', 'lastUpX', 'lastUpY', 'lastUpZ', 'leanX', 'leanZ'] as const;
type LandKey = (typeof LAND_KEYS)[number];

const CLOTH_KEYS = [
  'skirtX',
  'skirtXVel',
  'skirtZ',
  'skirtZVel',
  'hoodX',
  'hoodXVel',
  'hoodZ',
  'hoodZVel',
  'accX',
  'accY',
  'accZ',
  'lastVx',
  'lastVy',
  'lastVz',
  'lastHeading',
  'armX',
  'armXVel',
  'armZ',
  'armZVel',
  'swayX',
  'swayXVel',
  'swayZ',
  'swayZVel',
  'lean',
  'leanVel',
  'carve',
  'carveVel',
  'carveSink',
  'carvePeak',
  'absorb',
  'armYaw',
  'armYawVel',
  'armOpen',
  'armOpenVel',
  'hipYaw',
  'hipYawVel',
  'airCrouch',
  'inAir',
  'lookSign',
  'lookHold',
  'ridingLook',
] as const;
type ClothKey = (typeof CLOTH_KEYS)[number];

export function createSecondary(): Secondary {
  return {
    hipY: 0,
    hipVel: 0,
    twist: 0,
    twistVel: 0,
    head: 0,
    headVel: 0,
    skirtX: 0,
    skirtXVel: 0,
    skirtZ: 0,
    skirtZVel: 0,
    hoodX: 0,
    hoodXVel: 0,
    hoodZ: 0,
    hoodZVel: 0,
    accX: 0,
    accY: 0,
    accZ: 0,
    lastVx: 0,
    lastVy: 0,
    lastVz: 0,
    lastHeading: 0,
    armX: 0,
    armXVel: 0,
    armZ: 0,
    armZVel: 0,
    swayX: 0,
    swayXVel: 0,
    swayZ: 0,
    swayZVel: 0,
    lean: 0,
    leanVel: 0,
    carve: 0,
    carveVel: 0,
    carveSink: 0,
    carvePeak: 0,
    absorb: 0,
    armYaw: 0,
    armYawVel: 0,
    armOpen: 0,
    armOpenVel: 0,
    hipYaw: 0,
    hipYawVel: 0,
    airCrouch: 0,
    tip: 0,
    drawX: 0,
    drawY: 0,
    drawZ: 0,
    draw: 0,
    inAir: 0,
    lookSign: 0,
    lookHold: 0,
    ridingLook: 0,
    landNose: 0,
    landNoseVel: 0,
    landHeel: 0,
    landHeelVel: 0,
    landFold: 0,
    landFoldVel: 0,
    leanX: 0,
    leanZ: 0,
    hasUp: 0,
    lastLean: 0,
    lastUpX: 0,
    lastUpY: 1,
    lastUpZ: 0,
  };
}

/** Reachable from the reset button, so it writes in place (invariant 7). */
export function resetSecondary(sec: Secondary): void {
  sec.hipY = 0;
  sec.hipVel = 0;
  sec.twist = 0;
  sec.twistVel = 0;
  sec.head = 0;
  sec.headVel = 0;
  for (let i = 0; i < CLOTH_KEYS.length; i++) sec[CLOTH_KEYS[i] as ClothKey] = 0;
  for (let i = 0; i < LAND_KEYS.length; i++) sec[LAND_KEYS[i] as LandKey] = 0;
  sec.lastUpY = 1;
}

export function copySecondary(dst: Secondary, src: Secondary): void {
  dst.hipY = src.hipY;
  dst.hipVel = src.hipVel;
  dst.twist = src.twist;
  dst.twistVel = src.twistVel;
  dst.head = src.head;
  dst.headVel = src.headVel;
  for (let i = 0; i < CLOTH_KEYS.length; i++) {
    const k = CLOTH_KEYS[i] as ClothKey;
    dst[k] = src[k];
  }
  for (let i = 0; i < LAND_KEYS.length; i++) {
    const k = LAND_KEYS[i] as LandKey;
    dst[k] = src[k];
  }
}

/**
 * Adopt a hand-authored pose as the spring's current position. Pose mode writes the drivers
 * directly, so without this the first frame back in play snaps from the authored hip height
 * to wherever the spring was parked when pose mode started.
 */
export function seedSecondary(sec: Secondary, hipY: number): void {
  sec.hipY = hipY;
  sec.hipVel = 0;
}

/**
 * One fixed sim tick of spring integration. Semi-implicit, stable at 120 Hz (§7.6).
 * `hipStiffness` is ω², so ω is its square root — the param name predates the formula.
 */
export function stepSecondary(sec: Secondary, state: RiderState, params: Params, dt: number): void {
  const r = params.rig;
  // A landing's give. The sim's absorb window is a step; the legs aren't: they take the hit
  // at once and let it back out slowly (`absorbRecover`), so a landing is ridden out of
  // rather than bounced off. 0: the older step.
  const hit = state.absorb > 0 ? Math.min(state.impact * r.absorbPerImpact, r.absorbMax > 0 ? r.absorbMax : 1e9) : 0;
  if (r.absorbRecover > 0) sec.absorb = hit >= sec.absorb ? hit : hit + (sec.absorb - hit) * dm.exp(-r.absorbRecover * dt);
  else sec.absorb = hit;
  const absorb = sec.absorb;
  // The tick the board met the snow, the body is still falling at the impact's speed: part of
  // that carries into the hips, so the first of the absorb is quick and the rest settles.
  if (state.mode !== 'airborne' && state.absorb > 0 && state.absorb >= params.land.absorbTime) sec.hipVel -= state.impact * r.landKick;
  // `rig.crouchDepth`, not a local constant: the param exists and is on a slider, so a
  // hardcoded depth here would leave that slider doing nothing in play. Same value, so the
  // hashes are unchanged.
  // In the air without a grab the rider rides compact: knees up, hips toward the board.
  // A grab takes over its own pose, so the crouch hands over to it as the grip comes on.
  // Opening to check a spin (spin model 1) straightens the body out of it: legs long, back up.
  const opening = params.air.spinModel > 0 && state.tuck < 1 ? Math.min(1, (1 - state.tuck) / Math.max(params.air.openGain, 1e-3)) : 0;
  // Coming down, inside `openTime` of touchdown, the legs reach for the snow: the compact
  // air lets out by `landReach`, so the knees have travel left to absorb with.
  const fall = -state.velocity.y;
  const landing = state.mode === 'airborne' && fall > 0 && state.clearance < fall * r.openTime;
  const reach = landing ? r.landReach : 0;
  const airborne0 = state.mode === 'airborne';
  // A flip's own shapes (scene.ts) take over while it turns, so the pop and suck-up give way.
  const ax = state.spinAxis;
  const flip = airborne0 && params.air.flipRate > 0 ? Math.min(1, (Math.sqrt(ax.x * ax.x + ax.z * ax.z) * Math.abs(state.spinRate)) / params.air.flipRate) : 0;
  // Pop extension: just off the snow the legs drive long, by how fast the rider rises off
  // the surface left — the pop's own speed, so a kicker's launch alone doesn't count.
  const v0 = state.velocity;
  const rise = v0.x * state.airUp.x + v0.y * state.airUp.y + v0.z * state.airUp.z;
  const extending = airborne0 && r.popExtend + r.popArms > 0 && state.airTime < r.popExtendTime;
  const popped = Math.min(1, Math.max(0, rise / Math.max(r.popExtendSpeed, 1e-3))) * (1 - state.grip) * (1 - flip);
  const ext = extending ? popped : 0;
  // The arms come up and out on a smooth swell over `popArmsTime`, not a step: stepped, the
  // stiff arm springs snapped up and back.
  const armsUp = airborne0 && r.popArms > 0 && state.airTime < r.popArmsTime ? popped * dm.sin((Math.PI * state.airTime) / Math.max(r.popArmsTime, 1e-3)) : 0;
  // Suck-up: once extended, the knees come up — deepest climbing and over the top, back to the
  // air crouch on the way down. It replaces the crouch's slow ease rather than adding to it.
  let shape = 1;
  // With the sim's suck-up on (air.suckUp) the board itself comes up, drawn below as legDraw;
  // the render's own deeper suck-up would double it.
  const simDraw = params.air.suckUp > 0;
  if ((r.suckUp > 0 || simDraw) && airborne0 && extending) shape = 0;
  else if (r.suckUp > 0 && airborne0 && !simDraw) {
    if (fall < r.suckUpFall) shape = 1 + (r.suckUp / Math.max(r.airCrouch, 1e-3) - 1) * (1 - flip);
  }
  const compact = airborne0 ? (1 - state.grip) * (1 - opening) * (1 - reach) * shape : 0;
  // The reach for the landing lets out at its own rate, quick enough to show inside openTime.
  const rate = landing && r.landReachRate > 0 ? r.landReachRate : (r.suckUp > 0 || simDraw) && airborne0 ? r.suckUpRate : params.rig.airCrouchRate;
  sec.airCrouch += (compact - sec.airCrouch) * (1 - dm.exp(-rate * dt));
  const easeAir = 1 - dm.exp(-params.rig.airCrouchRate * dt);
  sec.inAir += ((state.mode === 'airborne' ? 1 : 0) - sec.inAir) * easeAir;
  // On snow the legs soak up the terrain: pushed up into a transition the hips sink, over
  // a knuckle or roller they rise. `accY` is the board-up acceleration (stepLoose, last tick).
  // Not during a landing's absorb: the touchdown spikes it, and `absorb` already has that.
  const onSnow = (state.mode === 'grounded' || state.mode === 'walled') && state.absorb <= 0;
  const terrain = onSnow ? clamp(sec.accY * params.rig.terrainAbsorb, params.rig.terrainAbsorbMax) : 0;
  // Carving posture (two-stick spec §8): the turn's load folds you, so between turns, where
  // it passes zero, you rise. At speed the hips hold low instead and the legs cross under.
  let carveDrop = 0;
  let crossOver = 0;
  const snow = state.mode === 'grounded' || state.mode === 'walled';
  if (r.carveFlow > 0) {
    // The load, soft-limited (x/√(1+x²), full posture approached rather than hit) and taken
    // up by a spring: an edge change swings through over a few tenths, as the lean does.
    const raw = snow ? (1.25 * sec.accX) / (params.world.gravity * Math.max(r.carveLoadFull, 1e-3)) : 0;
    const soft = raw / Math.sqrt(1 + raw * raw);
    const kc = r.carveFlow * r.carveFlow;
    sec.carveVel += (kc * (soft - sec.carve) - 2 * r.chainDamping * r.carveFlow * sec.carveVel) * dt;
    sec.carve += sec.carveVel * dt;
    const mag = Math.abs(sec.carve);
    // Legs: down through the turn at `carveSinkRate`, up out of it at `carveRiseRate`.
    sec.carveSink += (mag - sec.carveSink) * (1 - dm.exp(-(mag > sec.carveSink ? r.carveSinkRate : r.carveRiseRate) * dt));
    // A turn just ridden: held, then let go at `crossOverMemory`. Between two turns it is
    // still up while the load passes zero — that is the stand-up over the board.
    sec.carvePeak = mag > sec.carvePeak ? mag : sec.carvePeak * dm.exp(-r.crossOverMemory * dt);
    const through = 1 - Math.min(1, mag / Math.max(r.crossOverBand, 1e-3));
    crossOver = snow ? sec.carvePeak * through * through * (3 - 2 * through) : 0;
  }
  if (snow) {
    const load = carveLoad(sec, params);
    const v = state.velocity;
    const fast = Math.min(1, Math.max(0, (Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) - r.crossUnderSpeed) / Math.max(r.crossUnderFade, 1e-3)));
    if (r.carveFlow > 0) {
      // At speed the hips hold low between linked turns and the legs cross under — only
      // between turns, not riding straight — and the stand-up shrinks by as much.
      const hold = fast * r.crossUnderHold;
      carveDrop = Math.max(sec.carveSink, hold * sec.carvePeak) * r.carveCrouch + Math.max(0, load) * r.heelSitDrop - crossOver * (1 - hold) * r.crossOverRise;
    } else carveDrop = Math.max(Math.abs(load), fast * r.crossUnderHold) * r.carveCrouch + Math.max(0, load) * r.heelSitDrop;
  }
  // Posture (two sticks): tucked the hips drop, stood tall they come up. 0 on one stick.
  const posture = state.posture > 0 ? -state.posture * r.tuckDrop : -state.posture * r.tallRise;
  // The suck-up: the board drawn up toward the body (sim), the hips down toward it by as much,
  // so the body keeps its path. Eased at `rig.drawFollow`, toward nothing off the air.
  const kd = r.drawFollow > 0 ? 1 - dm.exp(-r.drawFollow * dt) : 1;
  const od = state.drawOffset;
  sec.drawX += ((airborne0 ? od.x : 0) - sec.drawX) * kd;
  sec.drawY += ((airborne0 ? od.y : 0) - sec.drawY) * kd;
  sec.drawZ += ((airborne0 ? od.z : 0) - sec.drawZ) * kd;
  sec.draw += ((airborne0 ? state.legDraw : 0) - sec.draw) * kd;
  const target = -state.compress * params.rig.crouchDepth - absorb - terrain - sec.airCrouch * params.rig.airCrouch + ext * r.popExtend - carveDrop + posture - sec.draw * (1 - state.grip);
  // The pop is explosive: while the legs drive long off the snow the spring is stiffer.
  const k = params.rig.hipStiffness * (ext > 0 && r.popSnap > 0 ? 1 + (r.popSnap - 1) * ext : 1);
  const acc = k * (target - sec.hipY) - 2 * params.rig.hipDamping * Math.sqrt(k) * sec.hipVel;
  sec.hipVel += acc * dt;
  sec.hipY += sec.hipVel * dt;

  // §7.7 and the trick spec's body sequencing. Charging with the stick pushed winds the arms,
  // shoulders and hips against the spin that's coming (the spin will be −edge, so the
  // wind-up is +edge); the pop releases them and the springs carry each through into a lead
  // in the direction of the spin — arms first, being stiffest, hips last. Just off the lip
  // and again just before touchdown the arms open out and the body squares to the board,
  // the way a rider stops a spin. The head looks where the board will be `headLead` on.
  const grounded = state.mode === 'grounded' || state.mode === 'walled';
  const airborne = state.mode === 'airborne';
  // The yaw part of the rotation only: a flip is not a spin, and leading it would twist the
  // body round an axis it isn't turning about.
  const yawRate = state.spinRate * state.spinAxis.y;
  const spinFraction = Math.max(-1, Math.min(1, yawRate / params.air.spinTakeoff));
  // Spin model 1 has a real wind-up: draw that (loaded against the spin, so negated into the
  // spin's sign); model 0 has only the carve held through the charge.
  const wind = !grounded ? 0 : params.air.spinModel > 0 ? clamp(params.air.loadToward > 0 ? state.windUp : -state.windUp, 1) : clamp(state.edge * state.compress, 1);
  const lip = airborne && state.airTime < r.lipSpreadTime;
  const square = landing ? 1 : 0;
  // Shoulders lead a carve: the heading's rate, from the last tick's heading.
  const hasHistory = sec.lastVx !== 0 || sec.lastVy !== 0 || sec.lastVz !== 0;
  const turn = hasHistory ? wrapPi(state.heading - sec.lastHeading) / dt : 0;
  // Spin model 1: the shoulders wind with the arms and hips, against the spin, and stay wound
  // when the board rolls onto the other edge under them (`air.windHold`). The older rule read
  // the edge — right for model 0, where the carve held through the charge is the wind-up, but
  // under model 1 it turned the chest toward the spin while the arms swung away from it.
  const wound = r.windTwist > 0 && params.air.spinModel > 0 ? wind : state.edge * state.compress;
  const twistTarget = grounded
    ? wound * r.counterRotation + clamp(turn * r.carveLead, r.carveLeadMax)
    : airborne
      ? spinFraction * r.shoulderLead * (1 - square)
      : 0;
  // Spin landings (systematic): backside the head goes over the nose shoulder, frontside the
  // tail's — both as the takeoff stance had them. With the half-turns that makes bs 180/540
  // and fs 360/720 blind (looking uphill), bs 360 and fs 180/540 looking down the hill.
  if (r.spinLook > 0) {
    if (airborne && state.airTime <= dt) sec.lookSign = 0;
    if (airborne && Math.abs(yawRate) > r.spinLookMin) {
      const frontside = yawRate > 0 !== state.switchRide;
      sec.lookSign = (state.switchRide ? -1 : 1) * (frontside ? -1 : 1);
      sec.lookHold = r.landLookHold;
    } else if (!airborne && sec.lookSign !== 0) {
      sec.lookHold -= dt;
      if (sec.lookHold <= 0 || state.mode === 'bailed') sec.lookSign = 0;
    }
  }
  // The look as an offset from the riding look the rig already has (scene.ts: toward the
  // leading end), which flips with the switch latch on landing.
  const ridingLook = (state.switchRide ? -1 : 1) * r.rideHeadYaw;
  // The riding look flips with the switch latch, in one tick; carry the jump into the spring
  // so the drawn head (look + offset) doesn't jump with it.
  if (r.spinLook > 0) {
    if (sec.ridingLook !== 0) sec.head += sec.ridingLook - ridingLook;
    sec.ridingLook = ridingLook;
  }
  const spinLook = sec.lookSign !== 0 ? sec.lookSign * r.rideHeadYaw - ridingLook : 0;
  // On snow the head looks along the turn, `carveLook` ahead; in the air, along the spin.
  const lookAhead = airborne ? yawRate * r.headLead : grounded ? turn * r.carveLook : 0;
  let headTarget = spinLook + Math.max(-r.headTurnMax, Math.min(r.headTurnMax, lookAhead));
  if (grounded && r.windTwist > 0 && params.air.spinModel > 0) {
    // Wound up, the eyes stay on the lip: the head turns back against the shoulders' wind, as
    // far as the neck goes (`headTurnMax`, from square to the chest, the riding look included).
    headTarget = Math.max(-r.headTurnMax - ridingLook, Math.min(r.headTurnMax - ridingLook, headTarget - wind * r.counterRotation));
  }
  const ks = r.spineStiffness;
  const cs = 2 * r.spineDamping * Math.sqrt(ks);
  const kt = r.shoulderChainStiffness;
  const ct = 2 * r.chainDamping * Math.sqrt(kt);
  sec.twistVel += (kt * (twistTarget - sec.twist) - ct * sec.twistVel) * dt;
  sec.twist += sec.twistVel * dt;
  sec.headVel += (ks * (headTarget - sec.head) - cs * sec.headVel) * dt;
  sec.head += sec.headVel * dt;

  const armYawTarget = wind * r.armWind + (airborne ? spinFraction * r.armLead * (1 - square) : 0);
  // Spin model 1's tuck shows in the arms: opened out to check the spin, pulled in to speed it.
  const a = params.air;
  const tuck = airborne && a.spinModel > 0 ? state.tuck : 1;
  const opened = tuck < 1 ? ((1 - tuck) / Math.max(a.openGain, 1e-3)) * r.armSpread : -((tuck - 1) / Math.max(a.tuckGain, 1e-3)) * r.armTuck;
  // With the pop's arms on, they are the spread off the lip; the older stepped spread is dropped.
  const spread = (lip && r.popArms <= 0) || landing;
  // Standing up through an edge change the arms come up and out with the body, for balance.
  const armOpenTarget = (spread ? Math.max(r.armSpread, opened) : opened) + armsUp * r.popArms + crossOver * r.crossOverArms;
  const hipYawTarget = wind * r.hipWind + (airborne ? spinFraction * r.hipLead * (1 - square) : 0);
  const ka = r.armChainStiffness;
  const ca = 2 * r.chainDamping * Math.sqrt(ka);
  sec.armYawVel += (ka * (armYawTarget - sec.armYaw) - ca * sec.armYawVel) * dt;
  sec.armYaw += sec.armYawVel * dt;
  sec.armOpenVel += (ka * (armOpenTarget - sec.armOpen) - ca * sec.armOpenVel) * dt;
  sec.armOpen += sec.armOpenVel * dt;
  const kh = r.hipChainStiffness;
  const ch = 2 * r.chainDamping * Math.sqrt(kh);
  sec.hipYawVel += (kh * (hipYawTarget - sec.hipYaw) - ch * sec.hipYawVel) * dt;
  sec.hipYaw += sec.hipYawVel * dt;

  // The board tipped by the press (scene.ts draws it). On the snow: a butter onto its end, or
  // the ollie/nollie loading onto it under RT. In the air: nose up off the tail (tail up off
  // the nose) then level, over `popPitchTime`. Below butter.maxSpeed a full press is a butter,
  // so an ollie left the snow tipped 0.2 rad and the snap started from 0: eased, it carries.
  const speed = Math.sqrt(state.velocity.x * state.velocity.x + state.velocity.y * state.velocity.y + state.velocity.z * state.velocity.z);
  const butter = grounded ? butterAmount(state.stance, speed, params) : 0;
  let tipTarget = 0;
  if (butter > 0) tipTarget = -Math.sign(state.stance) * butter * params.butter.pitch;
  else if (grounded) tipTarget = -state.stance * state.compress * r.popLoadPitch;
  else if (airborne && state.popStance !== 0 && state.airTime < r.popPitchTime) {
    tipTarget = -state.popStance * r.popPitch * dm.sin((Math.PI * state.airTime) / r.popPitchTime) * (1 - state.grip);
  }
  sec.tip = r.tipRate > 0 ? sec.tip + (tipTarget - sec.tip) * (1 - dm.exp(-r.tipRate * dt)) : tipTarget;

  // Which side is up, for the shoulder tilt. On snow only while winding up: the edge it is
  // loaded on, toe edge heel-side up. In the air the spin axis's up end, leaning off board up
  // toward a side; scaled by how much of it is still spin (2|y|), so a flat spin and a pure
  // flip both stay square — a flip has its own arms (scene.ts).
  let leanX = 0;
  let leanZ = 0;
  if (grounded && state.panelIndex < 0) leanX = clamp((state.edge * Math.abs(wind)) / Math.max(r.leadArmEdge, 1e-3), 1);
  else if (airborne) {
    const s = ax.y < 0 ? -1 : 1;
    const spin = Math.min(1, 2 * Math.abs(ax.y));
    leanX = ax.x * s * spin;
    leanZ = ax.z * s * spin;
  }
  const leanK = r.leadArmRate > 0 ? 1 - dm.exp(-r.leadArmRate * dt) : 1;
  sec.leanX += (leanX - sec.leanX) * leanK;
  sec.leanZ += (leanZ - sec.leanZ) * leanK;

  stepLanding(sec, state, params, absorb, dt);
  stepCloth(sec, state, params, dt);
  stepLoose(sec, state, params, dt);
}

const upScratch = vec3();

/**
 * The body doesn't turn with every change of the board's tilt. Riding, the sim sets the
 * board on the snow tick by tick — flat on the slope at touchdown, tipped over a lip or a
 * knuckle — and the rider arrives at the attitude they had, the hips and knees taking up
 * the difference before the body comes back over the board. In the air the body turns with
 * the board: a cork is the whole rider. Each snow tick reads last tick's board up in the
 * new board frame and keeps `landFollow` of that turn; a damped spring brings it back.
 * The absorb folds the chest over the knees too: the landing's hip drop, bent at the hips.
 */
function stepLanding(sec: Secondary, state: RiderState, params: Params, absorb: number, dt: number): void {
  const r = params.rig;
  const snow = state.mode === 'grounded' || state.mode === 'walled';
  if (snow && sec.hasUp > 0 && r.landFollow > 0) {
    upScratch.x = sec.lastUpX;
    upScratch.y = sec.lastUpY;
    upScratch.z = sec.lastUpZ;
    rotate(upScratch, inverseOf(state.spinFrame), upScratch);
    const max = r.landFollowMax;
    sec.landNose = clamp(sec.landNose + dm.atan2(upScratch.z, upScratch.y) * r.landFollow, max);
    sec.landHeel = clamp(sec.landHeel + dm.atan2(upScratch.x, upScratch.y) * r.landFollow, max);
  }
  if (r.sideStiffness > 0) {
    // The felt lean (`sec.lean`, the body's edge roll) rights the body over a side slope too,
    // and is the one that lasts. What it takes up this tick the hips give back — both at
    // once would lean the body past plumb, into the hill.
    const took = -(sec.lean - sec.lastLean) * r.leanGain;
    if (took * sec.landHeel < 0) {
      const left = sec.landHeel + took;
      sec.landHeel = left * sec.landHeel > 0 ? left : 0;
    }
  }
  sec.lastLean = sec.lean;
  axisY(upScratch, state.spinFrame);
  sec.lastUpX = upScratch.x;
  sec.lastUpY = upScratch.y;
  sec.lastUpZ = upScratch.z;
  sec.hasUp = 1;
  const k = r.landStiffness;
  const c = 2 * r.chainDamping * Math.sqrt(k);
  sec.landNoseVel += (-k * sec.landNose - c * sec.landNoseVel) * dt;
  sec.landNose += sec.landNoseVel * dt;
  // Toward the heels or toes it comes back slower (`rig.sideStiffness`).
  const ks = r.sideStiffness > 0 ? r.sideStiffness : k;
  const cs = 2 * r.chainDamping * Math.sqrt(ks);
  sec.landHeelVel += (-ks * sec.landHeel - cs * sec.landHeelVel) * dt;
  sec.landHeel += sec.landHeelVel * dt;
  sec.landFoldVel += (k * (absorb * r.landFold - sec.landFold) - c * sec.landFoldVel) * dt;
  sec.landFold += sec.landFoldVel * dt;
}

function wrapPi(a: number): number {
  return dm.atan2(dm.sin(a), dm.cos(a));
}

const accel = vec3();
const gravityUp = vec3();
const felt = vec3();

/**
 * Loose body. The board's acceleration, into the board frame and smoothed, pushes the
 * arms and hips the other way — they trail the board like a body not bolted to it. A
 * new run or a reset starts with no history, so the first tick sees no acceleration.
 */
function stepLoose(sec: Secondary, state: RiderState, params: Params, dt: number): void {
  const r = params.rig;
  const v = state.velocity;
  const fresh = sec.lastVx === 0 && sec.lastVy === 0 && sec.lastVz === 0;
  if (!fresh) {
    accel.x = (v.x - sec.lastVx) / dt;
    accel.y = (v.y - sec.lastVy) / dt;
    accel.z = (v.z - sec.lastVz) / dt;
    // What the body feels is acceleration other than gravity: in the air that is next to
    // nothing. Without this, gravity seen from a pitched or flipping board shoved the hips
    // and arms sideways — the lean in straight airs and flips.
    if (state.mode === 'airborne') accel.y += params.world.gravity;
    rotate(local, inverseOf(state.spinFrame), accel);
    const k = 1 - dm.exp(-r.accelSmoothing * dt);
    sec.accX += (local.x - sec.accX) * k;
    sec.accY += (local.y - sec.accY) * k;
    sec.accZ += (local.z - sec.accZ) * k;
  }
  // Balance on the snow: the felt up is the smoothed acceleration plus gravity's reaction,
  // seen from the board. Gravity is world up, so in the board frame it is the inverse
  // rotation of (0, g, 0). A carve's load tips it into the turn, a traverse tips it uphill
  // off the slope's normal (stand plumb, board edged in), a brake tips it back against the stop.
  // Snow only: a wallride's lean is the wall's own (gravity is scaled there), drawn as before.
  let leanTarget = 0;
  if (state.mode === 'grounded' && state.panelIndex < 0 && !fresh) {
    gravityUp.x = 0;
    gravityUp.y = params.world.gravity;
    gravityUp.z = 0;
    rotate(felt, inverseOf(state.spinFrame), gravityUp);
    // The load the edge is asking for: the board's own turn rate at this speed, which reverses
    // with the edge. The felt load only follows once the travel has come round — a quarter of
    // a second later — and a body that waited for it stood upright through every edge change
    // with the board rolled over under it. A rider goes across to meet the turn. Only as far
    // as the edge is set (a flat board spinning in a butter asks for nothing), and only ever
    // ahead of the felt load, never in place of it: a skidded turn still leans by what it pulls.
    let ax = sec.accX;
    if (r.leanAhead > 0) {
      const along = v.x * dm.sin(state.heading) + v.z * dm.cos(state.heading);
      const most = Math.abs(state.edge) * params.world.gravity * dm.tan(r.leanMax);
      const ahead = clamp(along * (wrapPi(state.heading - sec.lastHeading) / dt), most) * r.leanAhead;
      if (ahead > 0 ? ahead > ax : ahead < 0 && ahead < ax) ax = ahead;
    }
    const fx = felt.x + ax;
    const fy = felt.y + sec.accY;
    leanTarget = clamp(dm.atan2(fx, Math.max(fy, 1e-3)), r.leanMax);
  }
  const kl = r.leanRate * r.leanRate;
  const cl = 2 * r.leanDamping * r.leanRate;
  sec.leanVel += (kl * (leanTarget - sec.lean) - cl * sec.leanVel) * dt;
  sec.lean += sec.leanVel * dt;
  sec.lastVx = v.x;
  sec.lastVy = v.y;
  sec.lastVz = v.z;
  sec.lastHeading = state.heading;

  // Arms trail: accelerating toward the nose swings them back toward the tail, and so on.
  const ka = r.armStiffness;
  const ca = 2 * r.armDamping * Math.sqrt(ka);
  const armXTarget = clamp(-sec.accX * r.armLag, r.armMax);
  const armZTarget = clamp(-sec.accZ * r.armLag, r.armMax);
  sec.armXVel += (ka * (armXTarget - sec.armX) - ca * sec.armXVel) * dt;
  sec.armX += sec.armXVel * dt;
  sec.armZVel += (ka * (armZTarget - sec.armZ) - ca * sec.armZVel) * dt;
  sec.armZ += sec.armZVel * dt;

  const ks = r.hipSwayStiffness;
  const cs = 2 * r.hipSwayDamping * Math.sqrt(ks);
  const swayXTarget = clamp(-sec.accX * r.hipSway, r.hipSwayMax);
  const swayZTarget = clamp(-sec.accZ * r.hipSway, r.hipSwayMax);
  sec.swayXVel += (ks * (swayXTarget - sec.swayX) - cs * sec.swayXVel) * dt;
  sec.swayX += sec.swayXVel * dt;
  sec.swayZVel += (ks * (swayZTarget - sec.swayZ) - cs * sec.swayZVel) * dt;
  sec.swayZ += sec.swayZVel * dt;
}

const inverseQ = quat();
function inverseOf(q: { x: number; y: number; z: number; w: number }): typeof inverseQ {
  inverseQ.x = -q.x;
  inverseQ.y = -q.y;
  inverseQ.z = -q.z;
  inverseQ.w = q.w;
  return inverseQ;
}

function clamp(x: number, m: number): number {
  return x > m ? m : x < -m ? -m : x;
}

/**
 * −1..1, the load across the board as a fraction of `rig.carveLoadFull`: + is a heelside
 * turn (the body pulled toward the heel edge, board +X), − toeside. Read off the loose
 * body's smoothed acceleration, so it lags the turn the way a body does. Scene reads it too.
 */
export function carveLoad(sec: Secondary, params: Params): number {
  if (params.rig.carveFlow > 0) return sec.carve;
  return clamp(sec.accX / (params.world.gravity * Math.max(params.rig.carveLoadFull, 1e-3)), 1);
}

const tilt = { body: 0, board: 0 };

/**
 * The drawn edge roll, + toe edge down. Two angles, because the feet and the body don't move
 * as one: the board is the edge stick's, at once; the body stands along the felt up
 * (`sec.lean`), sprung, and only leads with the stick by `leanLead`. Where they agree the
 * board takes up the body's lean too (a carve is the whole rider laid over); through an
 * edge change the board is on the new edge while the body is still crossing. The legs only
 * angulate `legAngleMax`: past it the board brings the body with it. `leanGain` 0 is the
 * older look, the whole rider on the stick's roll. Returns a shared object.
 */
export function edgeTilt(edge: number, sec: Secondary, params: Params): { body: number; board: number } {
  const r = params.rig;
  if (r.leanGain <= 0) {
    tilt.body = edge * r.edgeRoll;
    tilt.board = tilt.body;
    return tilt;
  }
  const lean = clamp(edge * r.leanLead - sec.lean * r.leanGain, r.leanMax);
  const mag = Math.abs(edge);
  // How far the board has taken up the body's lean: all of it by `edgeAgree` of the stick the
  // lean's way, none against it — so it lets go through zero as the stick comes across.
  const t = edge * lean > 0 ? Math.min(1, mag / Math.max(r.edgeAgree, 1e-3)) : 0;
  const stick = mag * r.edgeRoll;
  const taken = Math.abs(lean) * t * t * (3 - 2 * t);
  tilt.board = (edge < 0 ? -1 : 1) * (stick > taken ? stick : taken);
  tilt.body = Math.max(tilt.board - r.legAngleMax, Math.min(tilt.board + r.legAngleMax, lean));
  return tilt;
}

const inverse = quat();
const local = vec3();

/**
 * Cloth (9c). The skirt is blown back by the rider's own travel: velocity in the board
 * frame, along the board (Z) swinging it about X, toe-to-heel (X) about Z. The hood trails
 * the spin. A landing kicks both — the tick `land()` ran is the one where `absorb` is
 * exactly `land.absorbTime`.
 */
function stepCloth(sec: Secondary, state: RiderState, params: Params, dt: number): void {
  const c = params.cloth;
  const q = state.spinFrame;
  inverse.x = -q.x;
  inverse.y = -q.y;
  inverse.z = -q.z;
  inverse.w = q.w;
  rotate(local, inverse, state.velocity);
  const skirtXTarget = clamp(c.skirtWind * local.z, c.skirtMax);
  const skirtZTarget = clamp(-c.skirtWind * local.x, c.skirtMax);
  const hoodXTarget = state.mode === 'airborne' ? clamp(-c.hoodLag * state.spinRate, c.hoodMax) : 0;
  const hoodZTarget = clamp(0.5 * c.skirtWind * local.z, c.hoodMax);

  if (state.absorb === params.land.absorbTime && state.mode !== 'airborne') {
    sec.skirtZVel += c.skirtImpact * state.impact;
    sec.hoodZVel -= c.hoodImpact * state.impact;
  }

  const ks = c.skirtStiffness;
  const cs = 2 * c.skirtDamping * Math.sqrt(ks);
  sec.skirtXVel += (ks * (skirtXTarget - sec.skirtX) - cs * sec.skirtXVel) * dt;
  sec.skirtX += sec.skirtXVel * dt;
  sec.skirtZVel += (ks * (skirtZTarget - sec.skirtZ) - cs * sec.skirtZVel) * dt;
  sec.skirtZ += sec.skirtZVel * dt;
  const kh = c.hoodStiffness;
  const ch = 2 * c.hoodDamping * Math.sqrt(kh);
  sec.hoodXVel += (kh * (hoodXTarget - sec.hoodX) - ch * sec.hoodXVel) * dt;
  sec.hoodX += sec.hoodXVel * dt;
  sec.hoodZVel += (kh * (hoodZTarget - sec.hoodZ) - ch * sec.hoodZVel) * dt;
  sec.hoodZ += sec.hoodZVel * dt;
}

/**
 * What the render frame draws: between the last two tick states, exactly as
 * `interpolateRider` does for sim state. Velocities carry the current value — nothing
 * downstream draws them.
 */
export function sampleSecondary(out: Secondary, prev: Secondary, cur: Secondary, alpha: number): void {
  out.hipY = prev.hipY + (cur.hipY - prev.hipY) * alpha;
  out.hipVel = cur.hipVel;
  out.twist = prev.twist + (cur.twist - prev.twist) * alpha;
  out.twistVel = cur.twistVel;
  out.head = prev.head + (cur.head - prev.head) * alpha;
  out.headVel = cur.headVel;
  for (let i = 0; i < CLOTH_KEYS.length; i++) {
    const k = CLOTH_KEYS[i] as ClothKey;
    out[k] = prev[k] + (cur[k] - prev[k]) * alpha;
  }
  // Drawn, so interpolated; not hashed (recorded takes carry the spring hashes). The landing
  // bend was left out of this, so the drawn rig never showed it.
  out.tip = prev.tip + (cur.tip - prev.tip) * alpha;
  out.drawX = prev.drawX + (cur.drawX - prev.drawX) * alpha;
  out.drawY = prev.drawY + (cur.drawY - prev.drawY) * alpha;
  out.drawZ = prev.drawZ + (cur.drawZ - prev.drawZ) * alpha;
  out.draw = prev.draw + (cur.draw - prev.draw) * alpha;
  out.landNose = prev.landNose + (cur.landNose - prev.landNose) * alpha;
  out.landHeel = prev.landHeel + (cur.landHeel - prev.landHeel) * alpha;
  out.landFold = prev.landFold + (cur.landFold - prev.landFold) * alpha;
  out.leanX = prev.leanX + (cur.leanX - prev.leanX) * alpha;
  out.leanZ = prev.leanZ + (cur.leanZ - prev.leanZ) * alpha;
}

// Reused so hashing per tick doesn't allocate a closure (invariant 7).
const shared = createHasher();

/**
 * FNV-1a over the raw bits, same contract as `hashState`: exact, not rounded. This is what
 * turns "secondary motion must reproduce in replay" into something the determinism gate
 * catches rather than something a reviewer is expected to notice.
 */
export function hashSecondary(sec: Secondary, into: Hasher = shared): string {
  into.reset();
  into.push(sec.hipY);
  into.push(sec.hipVel);
  into.push(sec.twist);
  into.push(sec.twistVel);
  into.push(sec.head);
  into.push(sec.headVel);
  for (let i = 0; i < CLOTH_KEYS.length; i++) into.push(sec[CLOTH_KEYS[i] as ClothKey]);
  return into.digest();
}
