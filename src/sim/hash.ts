import type { LandingRead, RiderMode, RiderState } from './state.ts';

const MODES: RiderMode[] = ['grounded', 'airborne', 'railed', 'walled', 'bailed'];
const LANDINGS: LandingRead[] = ['none', 'clean', 'sketchy', 'bail'];

const scratch = new ArrayBuffer(8);
const asFloat = new Float64Array(scratch);
const asWords = new Uint32Array(scratch);

/**
 * FNV-1a over the raw bits of every state float. Exact, not rounded — a determinism
 * check that tolerated drift would not be a determinism check.
 */
export type Hasher = {
  reset(): void;
  push(value: number): void;
  digest(): string;
};

export function createHasher(): Hasher {
  let h = 0x811c9dc5;
  const mix = (word: number): void => {
    h = Math.imul(h ^ word, 0x01000193) >>> 0;
  };
  return {
    reset() {
      h = 0x811c9dc5;
    },
    push(value: number) {
      asFloat[0] = value;
      mix(asWords[0] ?? 0);
      mix(asWords[1] ?? 0);
    },
    digest() {
      return (h >>> 0).toString(16).padStart(8, '0');
    },
  };
}

// Reused so hashing a state per tick doesn't allocate a closure (invariant 7).
const shared = createHasher();

export function hashState(state: RiderState, into: Hasher = shared): string {
  into.reset();
  into.push(state.tick);
  into.push(MODES.indexOf(state.mode));
  into.push(state.position.x);
  into.push(state.position.y);
  into.push(state.position.z);
  into.push(state.velocity.x);
  into.push(state.velocity.y);
  into.push(state.velocity.z);
  into.push(state.heading);
  into.push(state.headingTarget);
  into.push(state.edge);
  into.push(state.stance);
  into.push(state.compress);
  into.push(state.charge);
  into.push(state.spinFrame.x);
  into.push(state.spinFrame.y);
  into.push(state.spinFrame.z);
  into.push(state.spinFrame.w);
  into.push(state.spinAxis.x);
  into.push(state.spinAxis.y);
  into.push(state.spinAxis.z);
  into.push(state.spinRate);
  into.push(state.airYaw);
  into.push(state.airUp.x);
  into.push(state.airUp.y);
  into.push(state.airUp.z);
  into.push(state.spinRef);
  into.push(state.spinArmed ? 1 : 0);
  into.push(state.windUp);
  into.push(state.tuck);
  into.push(state.faceX);
  into.push(state.faceZ);
  into.push(state.grabEdge);
  into.push(state.grabT);
  into.push(state.grabFront ? 1 : 0);
  into.push(state.grabSwitch ? 1 : 0);
  into.push(state.grabId);
  into.push(state.grabHeld ? 1 : 0);
  into.push(state.skid);
  into.push(state.skidOffset);
  into.push(state.saveable ? 1 : 0);
  into.push(state.reverted ? 1 : 0);
  into.push(state.stickArmed ? 1 : 0);
  into.push(state.switchRide ? 1 : 0);
  into.push(state.grip);
  into.push(state.tweak);
  into.push(state.shifty);
  into.push(LANDINGS.indexOf(state.landing));
  into.push(state.impact);
  into.push(state.absorb);
  into.push(state.bailTime);
  into.push(state.groundNormal.x);
  into.push(state.groundNormal.y);
  into.push(state.groundNormal.z);
  into.push(state.scrub);
  into.push(state.clearance);
  into.push(state.airTime);
  into.push(state.popWindow);
  into.push(state.railIndex);
  into.push(state.railS);
  into.push(state.railDir);
  into.push(state.railSpeed);
  into.push(state.slide);
  into.push(state.balance);
  into.push(state.balanceVel);
  into.push(state.railContact);
  into.push(state.railContactVel);
  into.push(state.flipRef);
  into.push(state.posture);
  into.push(state.popStance);
  into.push(state.airPitch);
  into.push(state.panelIndex);
  // Latches steer the next tick, so a mismatch here is a divergence even before it shows.
  into.push(state.resetLatch ? 1 : 0);
  into.push(state.popLatch ? 1 : 0);
  // Only once there's a winch or a push, so takes from before either keep their hashes.
  if (state.winchSet) {
    into.push(state.winchX);
    into.push(state.winchY);
    into.push(state.winchZ);
    into.push(state.winchSpeed);
    into.push(state.towed ? 1 : 0);
    into.push(state.winchTaut ? 1 : 0);
    into.push(state.winchUsed ? 1 : 0);
  }
  if (state.pushTimer !== 0) into.push(state.pushTimer);
  return into.digest();
}
