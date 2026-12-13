import type { InputSnapshot } from '../input/snapshot.ts';
import type { Params } from './params.ts';
import type { RiderState } from './state.ts';

/**
 * The tow and the two buttons that set a street spot up (docs/street-spots-reference.md).
 *
 * X: pressed while towed, lets go at once — the timing into a feature is yours. Tapped when not
 * towed, hooks on (a winch set, within `winch.maxRope`). Held `winch.plantHold`, slow, on the
 * snow: plants the winch where you stand. B held the same, stopped for that long: the start is
 * here — Y puts you back here, on the rope if there's a winch.
 *
 * The pull: on the snow only — off it in any way and the rope has gone. Toward the winch over the
 * ground, a velocity target with capped acceleration: it adds up to `winch.accel` a second
 * along the rope until you're doing the winch's speed along it, then holds. The board still
 * carves, so you can swing out to the side of the rope to line up.
 */
export function stepWinch(state: RiderState, input: InputSnapshot, params: Params, dt: number): void {
  const w = params.winch;
  const p = state.position;
  const v = state.velocity;
  const slow = v.x * v.x + v.z * v.z < w.plantSpeed * w.plantSpeed;
  const onSnow = state.mode === 'grounded';

  if (input.x) {
    if (state.winchHeld === 0 && state.towed) {
      state.towed = false;
      state.winchUsed = true;
    }
    state.winchHeld += dt;
    if (!state.winchUsed && state.winchHeld >= w.plantHold && onSnow && slow) {
      state.winchSet = true;
      state.winchX = p.x;
      state.winchY = p.y;
      state.winchZ = p.z;
      state.winchSpeed = 0;
      state.towed = false;
      state.winchUsed = true;
    }
  } else {
    if (state.winchHeld > 0 && !state.winchUsed && state.winchSet && onSnow) {
      const dx = state.winchX - p.x;
      const dz = state.winchZ - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= w.maxRope * w.maxRope && d2 > w.release * w.release) {
        state.towed = true;
        state.winchTaut = true;
      }
    }
    state.winchHeld = 0;
    state.winchUsed = false;
  }

  if (input.b) {
    if (onSnow && slow) {
      const was = state.startHeld;
      state.startHeld += dt;
      if (was < w.plantHold && state.startHeld >= w.plantHold) {
        const s = state.spawn;
        s.position.x = p.x;
        s.position.y = p.y + 0.3; // dropped back onto the snow, as the editor's starts are
        s.position.z = p.z;
        s.heading = state.heading;
        if (s.speed) s.speed = 0;
      }
      // The hold counts once you've stopped: on a hill B goes down while the board is still
      // coming to rest, and a hold timed from the press would have run out before it did.
    } else if (state.startHeld < w.plantHold) state.startHeld = 0;
  } else state.startHeld = 0;

  if (!state.towed) return;
  if (!onSnow) {
    // Popped, off a lip, onto a rail or a wall, down: let go. Not the drop onto the snow at the start.
    if (state.winchTaut || state.mode !== 'airborne') state.towed = false;
    return;
  }
  state.winchTaut = true;
  const dx = state.winchX - p.x;
  const dz = state.winchZ - p.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d < w.release || d > w.maxRope) {
    state.towed = false;
    return;
  }
  const ux = dx / d;
  const uz = dz / d;
  const target = state.winchSpeed > 0 ? state.winchSpeed : w.speed;
  const along = v.x * ux + v.z * uz;
  if (along >= target) return;
  // Horizontal; the snow step projects it onto the slope under you.
  const dv = Math.min(w.accel * dt, target - along);
  v.x += ux * dv;
  v.z += uz * dv;
}
