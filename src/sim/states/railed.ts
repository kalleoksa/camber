import type { InputSnapshot } from '../../input/snapshot.ts';
import type { Params } from '../params.ts';
import { axisX, axisZ, rotate, setFromBasis } from '../quat.ts';
import { nearestOnRail, railAt } from '../rails.ts';
import type { RiderState } from '../state.ts';
import type { Terrain } from '../terrain.ts';
import { cross, damp, dot, normalize, set, vec3, wrapAngle } from '../vec3.ts';
import * as dm from '../dmath.ts';
import { addSpin, chargePop, popBias, popTakeoff, rideOff, setRotation } from './grounded.ts';

const railPos = vec3();
const tan = vec3();
const T = vec3(); // travel direction along the rail
const U = vec3(); // rail up: world up with the tangent taken out
const S = vec3(); // T × U, the rail's side
const F = vec3(); // board forward
const heel = vec3();
const spinWorld = vec3();

/** Rail frame at arc length `s` for travel direction `dir`: fills railPos, T, U, S. */
function frame(state: RiderState, terrain: Terrain, s: number, dir: number): boolean {
  const rail = terrain.rails[state.railIndex];
  if (!rail) return false;
  railAt(rail, s, railPos, tan);
  set(T, tan.x * dir, tan.y * dir, tan.z * dir);
  set(U, -T.x * T.y, 1 - T.y * T.y, -T.z * T.y);
  normalize(U);
  cross(S, T, U);
  return true;
}

/**
 * On a rail (§8). Position is held to the rail and velocity keeps only its component along
 * it; gravity along the rail minus friction sets the speed, and a board turned across the
 * rail scrapes harder. The slide angle is the player's: it starts from how the board met
 * the rail and LB/RB turn it — 0 is a 50-50, ±π/2 a boardslide, a stance press on a 50-50
 * is a nose or tail slide. Balance is an unstable lean seeded by the entry and countered
 * with the left stick — winnable, never free.
 *
 * Rotation on and off is the rider's own (`rail.spinCarry`, `turnCarry`, `endTakeoff`): the
 * spin you land with keeps turning the board on the rail until the steel takes it out, and
 * whatever the board is still turning at leaves with it. A spin out is set like any takeoff —
 * wind-up and stick, at a pop or, with RT held, at the rail's end, `rail.spinScale` quicker
 * than off snow — and judged at the landing like any air. Nothing here knows what a 270 is.
 */
export function stepRailed(state: RiderState, input: InputSnapshot, params: Params, terrain: Terrain, dt: number): void {
  const r = params.rail;
  if (!frame(state, terrain, state.railS, state.railDir)) {
    rideOff(state, input, params, 0);
    return;
  }
  const v = state.velocity;
  const sinSlide = Math.abs(dm.sin(state.slide));

  // Speed along the rail: gravity's share of the tangent, less friction and air drag.
  const along = -params.world.gravity * T.y;
  const friction = r.friction * (1 + r.slideFriction * sinSlide);
  state.railSpeed += (along - friction - params.ground.drag * state.railSpeed * state.railSpeed) * dt;

  // Slide angle, turned by LB/RB — and on two sticks by the right stick sideways too, the
  // lower body turning the board under you, analog. Same way round as the air shifty the
  // same push gives, so a shifty onto the rail and the stick on it agree (mirrored with it
  // riding switch: `yawSense`).
  const turn = (input.rb ? 1 : 0) - (input.lb ? 1 : 0) - (params.input.scheme > 0 ? input.rx : 0);
  const turnIn = Math.max(-1, Math.min(1, turn)) * state.yawSense;
  const turned = turnIn * r.slideRate * dt;
  state.slide = wrapAngle(state.slide + turned);
  // Lock model, two sticks: that turn is the lower body's — the board under the rider, as far
  // as a shifty goes (a shifty lowers the slide angle, so the signs differ).
  const twisting = r.lockModel >= 0.5 && params.input.scheme > 0;
  if (twisting) {
    state.railTwist = Math.max(-params.air.shiftyMax, Math.min(params.air.shiftyMax, state.railTwist - turned));
  }
  // The rider's yaw rate about rail up, as a spin rate: the slide angle runs the other way
  // round (slide + swings the nose to the toes, spin + to the heels). A twist is the board
  // under the body, which leaves as a shifty (`untwist`), not as spin.
  let yaw = twisting ? 0 : -turnIn * r.slideRate;
  if (r.spinCarry > 0 && state.skid !== 0) {
    // The spin the board landed with, still turning it — `skid`, as on snow — until the
    // rail has taken it out.
    state.slide = wrapAngle(state.slide - state.skid * dt);
    yaw += state.skid;
    const slow = r.spinDecel * dt;
    state.skid = Math.abs(state.skid) <= slow ? 0 : state.skid - (state.skid > 0 ? slow : -slow);
  }
  // Leaving, the board keeps turning as it was.
  const yawOut = yaw * r.turnCarry;

  const rail = terrain.rails[state.railIndex];
  // A wide top is steadier, by its width: a box (`boxWidth` across or more) all of `boxStability`.
  const box = rail !== undefined && rail.width > 0 ? 1 - (1 - r.boxStability) * Math.min(1, rail.width / r.boxWidth) : 1;
  // Lock model (docs/rail-lock-plan.md): the board has a place and a speed across the rail's
  // top, and holds when it sits right. Its press is the trick model's, as the weight only.
  const lock = r.lockModel >= 0.5;
  const trick = lock || r.trickModel >= 0.5;
  if (trick) stepTrick(state, input, params, box, lock, dt);
  else {
    // Balance: b'' = λ·b − c·b' + gain·lx. λ grows with a board across the rail and with a press.
    const lambda = r.instability * box * (1 + r.slideDrift * sinSlide + r.pressDrift * Math.abs(state.stance));
    const acc =
      lambda * state.balance - 2 * r.balanceDamping * Math.sqrt(lambda) * state.balanceVel + r.correctionGain * input.lx * windLean(input, params);
    state.balanceVel += acc * dt;
    state.balance += state.balanceVel * dt;
  }

  state.railS += state.railDir * state.railSpeed * dt;
  if (lock) {
    // Sideways on top nothing holds the board: the rail only takes speed off it.
    const bleed = r.crossFriction * dt;
    const was = state.railXVel;
    state.railXVel = was > bleed ? was - bleed : was < -bleed ? was + bleed : 0;
    state.railX += state.railXVel * dt;
  }
  state.scrub = 0;
  state.clearance = 0;
  damp(state.groundNormal, U, params.ground.normalSmoothing, dt);

  const offEnd = !rail || state.railS < 0 || state.railS > rail.length;
  if (!offEnd) frame(state, terrain, state.railS, state.railDir);

  // Board frame on the rail: forward turned by the slide angle about rail up.
  const c = dm.cos(state.slide);
  const s = dm.sin(state.slide);
  set(F, T.x * c + S.x * s, T.y * c + S.y * s, T.z * c + S.z * s);
  cross(heel, U, F);
  setFromBasis(state.spinFrame, heel, U, F);
  state.heading = dm.atan2(F.x, F.z);

  // Trick model: the board sits with its contact point over the rail, not its middle.
  // Lock model: it sits where it is across the rail, and the press is only the weight.
  const p = state.position;
  const back = trick && !lock ? state.railContact * r.boardHalf : 0;
  const x = lock ? state.railX : 0;
  const xv = lock ? state.railXVel : 0;
  set(
    p,
    railPos.x - F.x * back + S.x * x + U.x * r.rideHeight,
    railPos.y - F.y * back + S.y * x + U.y * r.rideHeight,
    railPos.z - F.z * back + S.z * x + U.z * r.rideHeight,
  );
  set(v, T.x * state.railSpeed + S.x * xv, T.y * state.railSpeed + S.y * xv, T.z * state.railSpeed + S.z * xv);
  // The side you fall to: the rail's side in the old model, over an edge in the trick model.
  const fall = trick ? heel : S;

  if (lock && !offEnd && Math.abs(x) > footprint(s, c, rail ? rail.width : 0, params)) {
    // The rail is out from under the board: off the side and in the air, with the speed it
    // had. Not a fall — the landing is judged like any other.
    untwist(state, params);
    leaveRail(state, params);
    rideOff(state, input, params, 0);
    if (yawOut !== 0) addSpin(state, yawOut, params);
    return;
  }

  if (trick && Math.abs(state.railContact) >= 1) {
    // Rail past a tip: the board slips off that end and you go down on the other side.
    const end = state.railContact > 0 ? 1 : -1;
    v.x -= F.x * end * r.fallSpeed;
    v.z -= F.z * end * r.fallSpeed;
    leaveRail(state, params);
    state.mode = 'bailed';
    state.landing = 'bail';
    state.bailTime = 0;
    return;
  }

  if (Math.abs(state.balance) > r.balanceMax) {
    // Lean lost: off the side and down.
    const side = state.balance > 0 ? 1 : -1;
    v.x += fall.x * side * r.fallSpeed;
    v.z += fall.z * side * r.fallSpeed;
    leaveRail(state, params);
    state.mode = 'bailed';
    state.landing = 'bail';
    state.bailTime = 0;
    return;
  }

  if (chargePop(state, input, params, dt)) {
    // Pop off along rail up, charged like a pop off snow — and spins off a rail work too.
    const bias = popBias(state.stance, params);
    const impulse = (params.pop.base + params.pop.charged * state.compress) * bias;
    v.x += U.x * impulse;
    v.y += U.y * impulse;
    v.z += U.z * impulse;
    state.charge = 0;
    releaseWind(state, params, trick);
    untwist(state, params);
    leaveRail(state, params);
    popTakeoff(state, input, params);
    if (yawOut !== 0) addSpin(state, yawOut, params);
    return;
  }

  if (offEnd || state.railSpeed < r.stallSpeed) {
    // Off the end keeps the speed; a stall drops you off the side you lean to.
    if (!offEnd) {
      const side = state.balance > 0 ? 1 : -1;
      v.x += fall.x * side * r.stallPush;
      v.z += fall.z * side * r.stallPush;
    }
    untwist(state, params);
    // Crouched with nothing wound is no takeoff: the flick out reads the stick (`rail.flickOut`).
    const wound = r.flickOut <= 0 || Math.abs(state.windUp) > params.air.flickMin;
    if (offEnd && r.endTakeoff > 0 && state.popLatch && wound) {
      // Crouched (RT held) as the rail runs out: its end is the takeoff. The wind-up and the
      // stick set the spin as at a pop — and for the same window after — but nothing pushed
      // off, so there is no impulse and no ollie. The crouch is spent: letting RT go in the
      // air is not a pop waiting for the landing.
      state.popLatch = false;
      state.charge = 0;
      releaseWind(state, params, trick);
      leaveRail(state, params);
      popTakeoff(state, input, params);
      state.popStance = 0;
    } else {
      if (offEnd && r.endTakeoff > 0 && r.flickOut > 0 && state.popLatch) {
        state.popLatch = false;
        state.charge = 0;
      }
      leaveRail(state, params);
      rideOff(state, input, params, 0);
    }
    if (yawOut !== 0) addSpin(state, yawOut, params);
    if (offEnd) flickOut(state, input, params);
  }
}

/**
 * The flick out (`rail.flickOut`): off a rail's end the left stick thrown sideways turns the
 * board out the way it is thrown — shoulders and hips, no crouch and no pop. How far the
 * stick is thrown sets how fast (`air.fullStick` of it is `rail.flickSpin`), so half a throw
 * is about a quarter turn in a handrail's drop and a whole one a half. Only a throw counts:
 * it is measured against `spinRef`, which follows the stick, so a thumb already resting over
 * there for balance asks nothing — and `rail.flickFull` of that travel left is still a whole
 * flick, which is what lets it come a moment before the end. Read as the board leaves and,
 * from the air, for `air.flickWindow` after; only a stronger ask replaces the yaw it has.
 */
export function flickOut(state: RiderState, input: InputSnapshot, params: Params): void {
  const r = params.rail;
  const lx = input.lx;
  const travel = lx - state.spinRef;
  if (r.flickOut <= 0 || travel * lx <= 0 || Math.abs(lx) < params.air.releaseBand) return;
  const thrown = Math.min(1, Math.abs(lx) / Math.max(params.air.fullStick, 1e-3));
  const fresh = Math.min(1, Math.abs(travel) / Math.max(r.flickFull, 1e-3));
  const rate = thrown * fresh * r.flickSpin;
  const spin = state.spinRate;
  if (rate <= Math.abs(state.spinAxis.y * spin)) return;
  // − about board up turns the nose the stick's way, as in takeoffSpinRate.
  set(spinWorld, state.spinAxis.x * spin, lx > 0 ? -rate : rate, state.spinAxis.z * spin);
  setRotation(state, spinWorld, params);
}

/**
 * The wind-up a rail lets go of, at a pop or at its end. Off balance or out on a press you
 * can't throw the upper body properly: it is scaled down — a smaller spin out, not none.
 */
function releaseWind(state: RiderState, params: Params, trick: boolean): void {
  const r = params.rail;
  const off = Math.min(1, Math.max(Math.abs(state.balance) / Math.max(r.balanceMax, 1e-3), trick ? Math.abs(state.railContact) : 0));
  state.windUp *= 1 - r.offBalanceSpin * off;
}

/**
 * Trick model. The stick is where you put your weight, in screen space — X toward the
 * rail's side S, Y toward travel T — split onto the board by the slide angle, so a
 * 50-50, a boardslide and switch all read the same way:
 * - across the board (toward heel) it fights the lean over the edges, the old balance;
 * - along the board it moves the contact point: a nose or tail press is a shift, and past
 *   `pressTip` the end outweighs you and runs away.
 * A board across the rail is grabbed by it while the body keeps going, so a slide pitches
 * you toward travel and holding it takes a steady push back.
 */
function stepTrick(state: RiderState, input: InputSnapshot, params: Params, box: number, lock: boolean, dt: number): void {
  const r = params.rail;
  const c = dm.cos(state.slide);
  const s = dm.sin(state.slide);
  // w = lx·S + ly·T against F = c·T + s·S and heel = U × F = s·T − c·S.
  // Two sticks: the left stick is only the lean (still screen space), and the press along
  // the board is the right stick's, as on the snow — up the leading end — so a press no
  // longer has to come out of the balance fight.
  const two = params.input.scheme > 0;
  const dir = params.ground.switchEdges > 0 && state.switchRide ? -1 : 1;
  const wAlong = two ? input.ry * dir : input.lx * s + input.ly * c;
  const wHeel = input.ly * s - input.lx * c * windLean(input, params);
  const contact = state.railContact;

  const lambda = r.instability * box * (1 + r.slideDrift * Math.abs(s) + r.pressDrift * Math.abs(contact));
  let acc =
    lambda * state.balance -
    2 * r.balanceDamping * Math.sqrt(lambda) * state.balanceVel +
    r.correctionGain * wHeel +
    r.slidePull * s;
  if (lock) {
    // Lock model (plan §3.3). Three reads, each as a share of its tolerance:
    // the board along the rail or square across it — how far the slide angle is from the
    // nearest quarter turn, from sin 2θ and cos 2θ;
    const off = 0.5 * dm.atan2(Math.abs(2 * s * c), Math.abs(c * c - s * s));
    // the rail under the board where the weight is — across the rail, the point it crosses
    // the board (−1 tail … +1 nose, from where the board sits) against the press;
    const crossing = (-state.railX * s) / r.boardHalf;
    const gap = contact - crossing;
    // and the base flat: the lean small.
    const worst = Math.max(off / r.lockAngle, (Math.abs(gap) * Math.abs(s)) / r.lockPlace, Math.abs(state.balance) / r.lockLean);
    state.railLock = worst <= (state.railLock > 0 ? 1 : r.relock) ? 1 : 0;
    if (state.railLock > 0) {
      // Locked: the legs hold it. The lean comes back by itself, nothing pulls at it, and the
      // stick only shifts the weight — pushed far enough, out of the lock again.
      acc = -r.lockSettle * state.balance - 2 * r.lockDamping * Math.sqrt(r.lockSettle) * state.balanceVel + r.correctionGain * wHeel;
    } else if (Math.abs(gap) * Math.abs(s) > r.lockPlace * r.relock) {
      // A press held with the rail not under it: the legs walk the board along under the
      // weight, as fast as the stick is pushed. Quiet sticks move nothing.
      const step = r.shuffleRate * Math.abs(wAlong) * dt;
      const move = gap > step ? step : gap < -step ? -step : gap;
      state.railX -= move * r.boardHalf * s;
    }
  }
  state.balanceVel += acc * dt;
  state.balance += state.balanceVel * dt;

  const k = r.pressStiffness;
  let cAcc = k * (r.pressMax * wAlong - contact) - 2 * r.pressDamping * Math.sqrt(k) * state.railContactVel;
  const over = Math.abs(contact) - r.pressTip;
  if (over > 0) cAcc += r.tipInstability * over * (contact > 0 ? 1 : -1);
  state.railContactVel += cAcc * dt;
  state.railContact += state.railContactVel * dt;
}

/**
 * Winding up (RT held, spin model 1) stick X is the upper body turning against the spin, so
 * only `rail.windLean` of it still shifts your weight — as `air.windSteer` on snow. Without
 * it, winding up on a 50-50 was a hard lean off the rail.
 */
function windLean(input: InputSnapshot, params: Params): number {
  return params.air.spinModel > 0 && input.rt > params.pop.trigger ? params.rail.windLean : 1;
}

/**
 * Off the rail into the air (`rail.twistOut`): the part of the slide angle that was the board
 * turned under the body is a shifty again. The rider's frame goes back to where the body
 * faces and the board hangs off it by `railTwist`, so the air takes it from there — let go,
 * the board swings back in line; held, it comes down across, a slash. The drawn board does
 * not move. Needs the tick's rail frame (T, U, S).
 */
function untwist(state: RiderState, params: Params): void {
  const twist = state.railTwist;
  if (params.rail.lockModel < 0.5 || params.rail.twistOut <= 0 || twist === 0) return;
  const body = state.slide + twist;
  const c = dm.cos(body);
  const s = dm.sin(body);
  set(F, T.x * c + S.x * s, T.y * c + S.y * s, T.z * c + S.z * s);
  cross(heel, U, F);
  setFromBasis(state.spinFrame, heel, U, F);
  state.heading = dm.atan2(F.x, F.z);
  state.shifty = twist;
}

function leaveRail(state: RiderState, params: Params): void {
  // What the board was still turning at has gone into the exit (yawOut), or into a fall.
  if (params.rail.spinCarry > 0) state.skid = 0;
  state.railIndex = -1;
  state.balance = 0;
  state.balanceVel = 0;
  state.railContact = 0;
  state.railContactVel = 0;
  state.railX = 0;
  state.railXVel = 0;
  state.railLock = 0;
  state.railTwist = 0;
}

/**
 * How far either side of its centre the board covers a rail (lock model): its half length
 * when across, its half width when along, plus half the rail's own width and `rail.reach`.
 * `sinSlide` and `cosSlide` are of the slide angle.
 */
function footprint(sinSlide: number, cosSlide: number, width: number, params: Params): number {
  const r = params.rail;
  return Math.abs(sinSlide) * r.boardHalf + Math.abs(cosSlide) * r.boardHalfWidth + width * 0.5 + r.reach;
}

/**
 * Catch a rail: board within `rail.captureRadius` of the rail top, travelling within
 * `rail.captureAngle` of its line either way, and not climbing away from it. Called from
 * the air and from snow. The entry seeds the balance — a sideways miss leans you, sideways
 * speed starts the lean moving — and a perfect entry still starts `rail.minImbalance` off.
 */
export function tryCapture(state: RiderState, params: Params, terrain: Terrain, fromSnow: boolean): boolean {
  const r = params.rail;
  if (r.lockModel >= 0.5) return tryTouch(state, params, terrain, fromSnow);
  const p = state.position;
  const v = state.velocity;
  for (let i = 0; i < terrain.rails.length; i++) {
    const rail = terrain.rails[i];
    if (!rail) continue;
    const hit = nearestOnRail(rail, p.x, p.y - r.rideHeight, p.z);
    // Not at an end: a rider who just rode off the end would otherwise catch it again.
    if (hit.s <= 0 || hit.s >= rail.length) continue;
    const reach = r.captureRadius + rail.width * 0.5; // a box catches across its whole top
    if (hit.dist2 > reach * reach) continue;
    railAt(rail, hit.s, railPos, tan);
    // Riding along the snow, only a ride-on step catches you; anything taller takes a pop.
    if (fromSnow && railPos.y - p.y > r.rideOn) continue;
    const speed = Math.sqrt(dot(v, v));
    if (speed < r.stallSpeed) continue;
    const along = dot(v, tan);
    if (Math.abs(along) < speed * dm.cos(r.captureAngle)) continue;
    const dir = along >= 0 ? 1 : -1;
    state.railIndex = i;
    frame(state, terrain, hit.s, dir);
    const rise = dot(v, U);
    // Still going up in the takeoff window is a pop leaving, however small: at speed a short
    // pop is under captureRise, and was caught again a tick later with its spin thrown away.
    const leaving = r.popClear > 0 && !fromSnow && state.popWindow > 0 && rise > 0;
    if (rise > speed * r.captureRise || leaving) {
      state.railIndex = -1;
      continue; // climbing away — a pop off this rail, not a landing on it
    }

    axisZ(F, state.spinFrame);
    if (params.input.scheme > 0 && state.shifty !== 0) {
      // Two sticks: the board as drawn, with the shifty — a shifty onto a rail is a
      // boardslide. It yaws the board about its own up: nose toward board +X for +shifty.
      axisX(heel, state.spinFrame);
      const cs = dm.cos(state.shifty);
      const sn = dm.sin(state.shifty);
      set(F, F.x * cs + heel.x * sn, F.y * cs + heel.y * sn, F.z * cs + heel.z * sn);
    }
    state.slide = dm.atan2(dot(F, S), dot(F, T));
    const along_ = along >= 0 ? along : -along;
    if (r.trickModel >= 0.5) {
      // The board as it meets the rail, flattened onto it: the miss along the board is the
      // contact point, the miss across it the lean; sideways speed starts both moving.
      const c = dm.cos(state.slide);
      const sn = dm.sin(state.slide);
      set(F, T.x * c + S.x * sn, T.y * c + S.y * sn, T.z * c + S.z * sn);
      cross(heel, U, F);
      const dx = p.x - railPos.x;
      const dy = p.y - railPos.y;
      const dz = p.z - railPos.z;
      const dAlong = dx * F.x + dy * F.y + dz * F.z;
      const dHeel = dx * heel.x + dy * heel.y + dz * heel.z;
      // Velocity off the rail's line, on the board's axes.
      const vHeel = dot(v, heel) - along * sn * dir;
      const vAlong = dot(v, F) - along * c * dir;
      let b = (r.entryOffsetGain * dHeel) / reach;
      if (Math.abs(b) < r.minImbalance) b = (vHeel >= 0 ? 1 : -1) * r.minImbalance;
      state.balance = b;
      state.balanceVel = (r.entryVelGain * vHeel) / along_;
      state.railContact = Math.max(-0.95, Math.min(0.95, -dAlong / r.boardHalf));
      state.railContactVel = (-r.entryVelGain * vAlong) / r.boardHalf;
    } else {
      const offset = (p.x - railPos.x) * S.x + (p.y - railPos.y) * S.y + (p.z - railPos.z) * S.z;
      const lateral = dot(v, S);
      let b = (r.entryOffsetGain * offset) / reach;
      if (Math.abs(b) < r.minImbalance) b = (lateral >= 0 ? 1 : -1) * r.minImbalance;
      state.balance = b;
      state.balanceVel = (r.entryVelGain * lateral) / along_;
    }

    onRail(state, params, fromSnow, hit.s, dir, Math.abs(along));
    return true;
  }
  return false;
}

/** The rider is on rail `state.railIndex` from this tick: the frame (U) must be current. */
function onRail(state: RiderState, params: Params, fromSnow: boolean, s: number, dir: number, speed: number): void {
  const r = params.rail;
  state.mode = 'railed';
  state.railS = s;
  state.railDir = dir;
  state.railSpeed = speed;
  state.impact = Math.abs(dot(state.velocity, U));
  state.landing = 'none';
  if (r.spinCarry > 0) {
    // Spinning on: the rail doesn't stop the board dead. Part of the yaw it arrives with
    // (about rail up) keeps turning it — from the air its spin, off the snow its skid.
    if (fromSnow) state.skid *= r.spinCarry;
    else {
      rotate(spinWorld, state.spinFrame, state.spinAxis);
      state.skid = r.spinCarry * state.spinRate * dot(spinWorld, U);
    }
  }
  state.spinRate = 0;
  state.airTime = 0;
  state.popWindow = 0;
  state.grip = 0;
  state.grabHeld = false;
  state.tweak = 0;
  state.shifty = 0;
  state.airPitch = 0;
}

/**
 * Lock model's way onto a rail (docs/rail-lock-plan.md §3.1): the board lands on it or it
 * doesn't. The rail's line has to pass under the board's own footprint, with the board at its
 * top and coming down — nothing reaches for it, and no angle of travel is refused. The board
 * stays where it came down across the rail and keeps its sideways speed, less what the legs
 * take (`rail.touchSettle`); only the speed into the top is gone, as on snow. So a crooked
 * approach touches, slides across and drops off the far side.
 */
function tryTouch(state: RiderState, params: Params, terrain: Terrain, fromSnow: boolean): boolean {
  const r = params.rail;
  const p = state.position;
  const v = state.velocity;
  const speed = Math.sqrt(dot(v, v));
  for (let i = 0; i < terrain.rails.length; i++) {
    const rail = terrain.rails[i];
    if (!rail) continue;
    const hit = nearestOnRail(rail, p.x, p.y - r.rideHeight, p.z);
    if (hit.s <= 0 || hit.s >= rail.length) continue;
    // Further than a board across it could cover: not this rail.
    const far = r.boardHalf + rail.width * 0.5 + r.reach + r.touchBand + r.rideOn;
    if (hit.dist2 > far * far) continue;
    railAt(rail, hit.s, railPos, tan);
    if (fromSnow && railPos.y - p.y > r.rideOn) continue;
    const along = dot(v, tan);
    // Too slow along it to slide: square across a rail there is nothing to ride.
    if (Math.abs(along) < r.stallSpeed) continue;
    const dir = along >= 0 ? 1 : -1;
    state.railIndex = i;
    frame(state, terrain, hit.s, dir);
    state.railIndex = -1;

    const dx = p.x - railPos.x;
    const dy = p.y - railPos.y;
    const dz = p.z - railPos.z;
    // Board bottom against the rail's top: at it or just past it, and not further.
    const h = dx * U.x + dy * U.y + dz * U.z - r.rideHeight;
    if (h > 0 || -h > (fromSnow ? r.rideOn + r.rideHeight : r.touchBand)) continue;
    // Coming down onto it from the air; from the snow, at least not leaving it behind.
    const rise = dot(v, U);
    if (rise > (fromSnow ? speed * r.captureRise : 0)) continue;

    axisZ(F, state.spinFrame);
    if (params.input.scheme > 0 && state.shifty !== 0) {
      // The board as drawn, with the shifty (as in tryCapture).
      axisX(heel, state.spinFrame);
      const cs = dm.cos(state.shifty);
      const sn = dm.sin(state.shifty);
      set(F, F.x * cs + heel.x * sn, F.y * cs + heel.y * sn, F.z * cs + heel.z * sn);
    }
    const slide = dm.atan2(dot(F, S), dot(F, T));
    const c = dm.cos(slide);
    const sn = dm.sin(slide);
    const x = dx * S.x + dy * S.y + dz * S.z;
    if (Math.abs(x) > footprint(sn, c, rail.width, params)) continue;

    state.railIndex = i;
    state.slide = slide;
    state.railX = x;
    const side = dot(v, S);
    state.railXVel = side * (1 - r.touchSettle);
    // The lean, seeded as the trick model seeds it: by the miss across the board and the
    // sideways speed over its edges. The press starts in the middle and follows the stick.
    set(F, T.x * c + S.x * sn, T.y * c + S.y * sn, T.z * c + S.z * sn);
    cross(heel, U, F);
    const dHeel = dx * heel.x + dy * heel.y + dz * heel.z;
    const vHeel = dot(v, heel) - along * sn * dir;
    const along_ = along >= 0 ? along : -along;
    let b = (r.entryOffsetGain * dHeel) / (r.captureRadius + rail.width * 0.5);
    if (Math.abs(b) < r.minImbalance) b = (vHeel >= 0 ? 1 : -1) * r.minImbalance;
    state.balance = b;
    state.balanceVel = (r.entryVelGain * vHeel) / along_;
    state.railContact = 0;
    state.railContactVel = 0;
    // What the shifty turned of it is the board under the body (`rail.twistOut`).
    state.railTwist = params.input.scheme > 0 ? state.shifty : 0;
    onRail(state, params, fromSnow, hit.s, dir, along_);
    return true;
  }
  return false;
}
