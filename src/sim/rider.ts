import type { InputSnapshot } from '../input/snapshot.ts';
import type { Params } from './params.ts';
import { resetRiderState, type RiderState } from './state.ts';
import { stepAirborne } from './states/airborne.ts';
import { stepBailed } from './states/bailed.ts';
import { butterAmount, stepGrounded } from './states/grounded.ts';
import { stepRailed } from './states/railed.ts';
import { stepPanel } from './states/walled.ts';
import type { Terrain } from './terrain.ts';
import { collideObstacles } from './obstacles.ts';
import { stepSkate } from './skate.ts';
import { stepWinch } from './winch.ts';
import { dampScalar } from './vec3.ts';

/** One fixed sim step. Pure with respect to everything except `state`. */
export function tick(
  state: RiderState,
  input: InputSnapshot,
  params: Params,
  terrain: Terrain,
  dt: number,
): void {
  state.tick++;
  const two = params.input.scheme > 0;
  // Two sticks, `butter.turnStick`: on the snow the press is the left stick's Y and the right
  // stick's X turns a butter, so the stick that is the skid is the pivot while on a press.
  const pressLeft = two && params.butter.turnStick > 0;

  if (input.y) {
    if (!state.resetLatch) {
      resetRiderState(state);
      state.resetLatch = true;
      return;
    }
  } else {
    state.resetLatch = false;
  }

  // Riding switch the sticks follow the direction of travel, not the board: right is the
  // edge on the right of travel (the heel), up presses the leading end (the tail).
  const dir = params.ground.switchEdges > 0 && state.switchRide ? -1 : 1;
  // Spin model 1: winding up (RT held on the snow) puts stick X into the upper body, not the
  // edge — only `windSteer` of it still carves, so the board holds its line into the lip.
  const winding = params.air.spinModel > 0 && input.rt > params.pop.trigger && (state.mode === 'grounded' || state.mode === 'walled');
  const steer = winding ? params.air.windSteer : 1;
  // The edge the board was set on going into this tick, before the stick moves it: the pop's
  // send flick would otherwise wipe out the carve it was popped off. Held through the air.
  if (state.mode === 'grounded' || state.mode === 'walled') state.popEdge = state.edge;
  // A send flick is the shoulders let go, not an edge change: the stick thrown across a wind-up
  // leaves the board on the edge it has for `sendHold`. Held across longer it is the roll onto
  // the other edge (`windHold`). `windCross` is last tick's, so it counts from the crossing.
  const flick = winding && state.mode !== 'railed' && input.lx * state.windUp < 0 && Math.abs(input.lx) > params.air.flickMin && state.windCross < params.air.sendHold;
  if (!flick) state.edge = dampScalar(state.edge, input.lx * dir * steer, params.ground.edgeResponse, dt);
  const onSnow = state.mode === 'grounded' || state.mode === 'walled';
  // The speed check's swing is the board against its line on the snow; off it there is no
  // line, so it lets go without turning the board.
  if (!onSnow) state.skidOffset = 0;
  // The stick that yaws the board (right stick X; the bumpers on one stick) mirrors riding
  // switch, so the same push is the same named shifty. The sense is taken while the stick is
  // near centre and kept while it is held: see `yawSense`.
  const yawStick = two ? input.rx : (input.rb ? 1 : 0) - (input.lb ? 1 : 0);
  if (Math.abs(yawStick) < params.land.revertStick * 0.5) state.yawSense = params.air.switchShifty > 0 ? dir : 1;
  if (!two) {
    state.stance = dampScalar(state.stance, input.ly * dir, params.ground.stanceResponse, dt);
  } else {
    // The press is the lower body: right stick Y. RT held on a press locks it (a butter
    // held through the wind-up, popped out of); in the air with a hand on the board the
    // right stick is the grab, so the weight comes back to the middle.
    // The lock only stops the press easing off, and only on an actual butter — at speed a
    // press under RT is just the ollie or nollie loading, and keeps following the stick.
    const v = state.velocity;
    const buttering = onSnow && butterAmount(state.stance, Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z), params) > 0;
    const grabbing = state.mode === 'airborne' && (input.lb || input.rb);
    // On a butter the left stick holds the end that is pressed, whichever way the board comes
    // round: past 180° the stick's ↑ would be the other end (it follows travel), so only how
    // hard it is pushed counts. Let go through the middle and the butter is over.
    const held = Math.abs(input.ly) * (state.stance >= 0 ? 1 : -1);
    const target = grabbing ? 0 : pressLeft && onSnow ? (buttering ? held : input.ly * dir) : input.ry * dir;
    const easing = target * state.stance <= 0 || Math.abs(target) < Math.abs(state.stance);
    const locked = buttering && input.rt > params.pop.trigger && easing;
    if (!locked) state.stance = dampScalar(state.stance, target, params.ground.stanceResponse, dt);
    // Posture, the speed control: left stick Y on the snow, forward tucks, back stands tall —
    // or, with the press on that stick, L2 held is the tuck.
    state.posture = dampScalar(state.posture, onSnow ? (pressLeft ? input.lt : input.ly) : 0, params.ground.stanceResponse, dt);
    // Flips read a flick of left stick Y against this, so a held tuck pops straight. Held
    // through the pop window, so the flick is measured from before the pop.
    if (!(state.mode === 'airborne' && state.popWindow > 0)) {
      state.flipRef = dampScalar(state.flipRef, input.ly, params.air.spinRefRate, dt);
    }
  }

  // Two sticks: the speed check is the right stick sideways, a skid, signed toward the side
  // it pushes the tail. Not in the landing window, where the same stick reverts and saves,
  // nor on a butter when that stick turns it.
  // A slash is the exception in that window: the stick held from the air is still the skid it
  // landed in, until a flick there turns the landing into a revert or a save (grounded.ts).
  if (two) {
    const v = state.velocity;
    const butter = pressLeft && onSnow ? butterAmount(state.stance, Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z), params) : 0;
    const window = state.absorb > 0 && !state.slash;
    state.brake = window ? 0 : input.rx * state.yawSense * (1 - butter);
  } else state.brake = input.lt;

  // The baseline takeoff measures the spin whip against — "the carve you are already
  // holding". Its own rate rather than a reuse of `state.edge`, so widening the whip window
  // can't change how a carve feels. Tracked in every mode, not just grounded: parked during
  // an air it would go stale, and a fast re-pop after landing would read a whip that never
  // happened.
  state.spinRef = dampScalar(state.spinRef, input.lx, params.air.spinRefRate, dt);

  // Spin model 1: the wind-up loads while RT is held, toward wherever the stick is pushed,
  // and unloads on the snow once RT is let go without a pop. Untouched in the air, so the
  // takeoff window still reads it.
  if (params.air.spinModel > 0) {
    const onSnow = state.mode !== 'airborne' && state.mode !== 'bailed';
    if (onSnow && input.rt > params.pop.trigger) {
      // Only ever builds: easing off or crossing over to flick keeps what is loaded —
      // unless the stick stays over long enough that it isn't a flick but a change of mind.
      // `spinRef` lags the stick (`air.spinRefRate`), so it only passes `air.windSwitch` on
      // the other side after the stick has been held there (~0.3 s at 0.5); then the wind-up
      // drops and loads again the new way. A send flicked just before letting go of RT never
      // gets that far.
      const step = dt / Math.max(params.air.windTime, 1e-3);
      if (params.air.windHold > 0 && state.mode !== 'railed') {
        // On snow the stick is the edge too, and brought across a wind-up it is the board
        // rolling onto the other edge with the shoulders still wound: the carve up the lip
        // the way of the spin (frontside off the heels, backside off the toes). The wind-up
        // holds for `windHold` — a takeoff's length; held longer the shoulders come round
        // with the carve, unwinding at the rate they wound, and then load the new way.
        const across = input.lx * state.windUp < 0 && Math.abs(input.lx) > params.air.flickMin;
        state.windCross = across ? state.windCross + dt : 0;
        if (state.windCross > params.air.windHold) {
          state.windUp = Math.abs(state.windUp) <= step ? 0 : state.windUp - (state.windUp > 0 ? step : -step);
        }
      } else if (state.windUp * state.spinRef < 0 && Math.abs(state.spinRef) > params.air.windSwitch) state.windUp = 0;
      const w = state.windUp;
      if (input.lx * w >= 0 && Math.abs(input.lx) > Math.abs(w)) {
        state.windUp = w < input.lx ? Math.min(input.lx, w + step) : Math.max(input.lx, w - step);
      }
    } else {
      state.windCross = 0;
      if (onSnow && !state.popLatch) state.windUp = dampScalar(state.windUp, 0, params.air.windRelease, dt);
    }
  }

  // The crouch (RT) let go where there is nothing to pop off — in the air, or down after a
  // bail — just ends. Left latched, the release waited for the snow and popped the rider
  // straight back off the landing. Still held at touchdown it carries on as a crouch.
  if (params.pop.airRelease > 0 && state.popLatch && (state.mode === 'airborne' || state.mode === 'bailed') && input.rt <= params.pop.trigger) {
    state.popLatch = false;
    state.charge = 0;
  }
  // The street-spot setup: tow, plant, start, push. Before the step, so the snow step takes
  // what they add to the velocity onto the slope with everything else.
  stepWinch(state, input, params, dt);
  stepSkate(state, input, params, dt);

  const wasAir = state.mode === 'airborne';
  switch (state.mode) {
    case 'grounded':
      stepGrounded(state, input, params, terrain, dt);
      break;
    case 'walled':
      // A built face (panelIndex), or the snow wall, which is the snow step on a steep surface.
      if (state.panelIndex >= 0) stepPanel(state, input, params, terrain, dt);
      else stepGrounded(state, input, params, terrain, dt);
      break;
    case 'airborne':
      stepAirborne(state, input, params, terrain, dt);
      break;
    case 'bailed':
      stepBailed(state, params, terrain, dt);
      break;
    case 'railed':
      stepRailed(state, input, params, terrain, dt);
      break;
  }
  // Trees and lifts stand in the way of everything but a rail (none run through them).
  if (terrain.obstacles && state.mode !== 'railed') collideObstacles(state, terrain.obstacles, params);
  // The spin it loaded is spent: down again, the next wind-up starts from nothing, either way.
  if (wasAir && state.mode !== 'airborne' && params.air.windLandReset > 0) state.windUp = 0;
}
