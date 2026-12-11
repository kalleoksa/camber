import type { InputSnapshot } from '../input/snapshot.ts';
import type { Params } from './params.ts';
import type { RiderState } from './state.ts';
import * as dm from './dmath.ts';

/**
 * Skating (docs/street-spots-reference.md "Getting around on flat"): back foot out, pushing.
 * On the snow, slower than `skate.maxSpeed`, A pushes: `skate.push` m/s along the board's nose,
 * again every `skate.interval` while held. Getting about a flat spot, not a way to make speed.
 */
export function stepSkate(state: RiderState, input: InputSnapshot, params: Params, dt: number): void {
  const k = params.skate;
  if (state.pushTimer > 0) state.pushTimer = Math.max(0, state.pushTimer - dt);
  if (!input.a || k.push <= 0 || state.pushTimer > 0 || state.mode !== 'grounded') return;
  const v = state.velocity;
  if (v.x * v.x + v.y * v.y + v.z * v.z >= k.maxSpeed * k.maxSpeed) return;
  // Riding switch the tail leads: push that way. Horizontal; the snow step projects it.
  const dir = state.switchRide ? -1 : 1;
  v.x += dm.sin(state.heading) * k.push * dir;
  v.z += dm.cos(state.heading) * k.push * dir;
  state.pushTimer = k.interval;
}
