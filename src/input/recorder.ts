import { hashState } from '../sim/hash.ts';
import { cloneParams, withDefaults, type Params } from '../sim/params.ts';
import { tick } from '../sim/rider.ts';
import { createRiderState, type RiderState, type Spawn } from '../sim/state.ts';
import { createSlope, type SlopeConfig } from '../sim/terrain.ts';
import { createSecondary, hashSecondary, stepSecondary, type Secondary } from '../render/secondary.ts';
import { copyInput, neutralInput, quantizeInput, type InputSnapshot } from './snapshot.ts';

/** 2 added `secondaryHashes`. A v1 take still replays; its secondary stream is unchecked. */
export const TAKE_VERSION = 2;

/**
 * For params that switched on new behaviour: the value that reproduces the sim from
 * before the param existed. A take that predates one gets this, not today's default, so
 * it replays as it was ridden. Anything not listed falls back to the default.
 * Also the earlier value of a default retuned by play, for takes that predate the key.
 */
// spinArmBand 2: |stick| is always under it, so the spin is always armed — no disarm.
const BEFORE_PARAM = { input: { scheme: 0 }, powder: { mix: 0 }, rock: { mix: 0 }, pop: { decayFloor: 0, airRelease: 0 }, air: { sendHold: 0, windHold: 0, carveCarry: 0, flipStraight: 0, suckUp: 0, comHeight: 0, comOpenRise: 0, comTuckDrop: 0, comGrabDrop: 0, flipSpot: 0, flipMomentum: 0, corkSpot: 0, corkMomentum: 0, edgeTilt: 0, sideFlips: 0, windSteer: 0.2, windFull: 0, centreSend: 0, releaseBand: 0, centreFull: 0, corkCarry: 0, loadToward: 0, centreShare: 1, windSwitch: 2, shiftyRate: 8, steerRate: 0, centreCheck: 0, grabSpinByPlace: 0, preRotateGain: 0, pitchMax: 0, pokeSettle: 0, checkRate: 0, takeoffWindow: 0, spinCarveReject: 0, spinArmBand: 2, levelRate: 0, levelWhole: 0, corkDeadzone: 0, corkRecover: 0, flipRate: 0, switchFlips: 0, switchShifty: 0, holdG: 0, spinModel: 0, windLandReset: 0, windAdds: 0, edgeTakeoffRoll: 0 }, butter: { press: 2, edgeGrip: 1, turnStick: 0 }, ground: { friction: 0, switchEdges: 0, switchCarry: 0, carveGMax: 0, skidAngle: 0 }, grab: { gripOut: 0, legLead: 1, switchGrabs: 0, reachTime: 0.18, releaseTime: 0.14, tweakRate: 10, tweakRecover: 14, easeGrip: 0, switchMirror: 0, stickModel: 0, indyYaw: 0, muteYaw: 0, japanYaw: 0, melonYaw: 0, methodYaw: 0, stalefishYaw: 0, nosegrabYaw: 0, tailgrabYaw: 0, untweakRate: 0, tailBone: 0, indyNosebone: 0, melonBone: 0, stalefishBone: 0, methodBone: 0 }, wall: { lipTakeoff: 0, vertExit: 0, exitFraction: 1 }, land: { legReach: 0, impactSketchy: 1e9, impactBail: 1e9, skidCarry: 0, revertAngle: 0, save: 0, hipSnap: 1, slashAir: 0, slashAway: 0 }, bail: { dropGrab: 0, faceDownhill: 0, fall: 0 }, rail: { rideOn: 1e9, trickModel: 0, offBalanceSpin: 0, lockModel: 0, endTakeoff: 0, popClear: 0, spinCarry: 0, turnCarry: 0, windLean: 1, spinScale: 1, flickOut: 0 }, rig: { highback: 0, leanRate: 7, carveFlow: 0, absorbRecover: 0, absorbMax: 0, landKick: 0, popSnap: 0, leanGain: 0, driveDrop: 0, driveFold: 0, windTwist: 0, takeoffLean: 0, drawFollow: 0, tipRate: 0, landReachRate: 0, popExtend: 0, popArms: 0, suckUp: 0, armClear: 0, hipStiffness: 250, hipDamping: 1, spineStiffness: 55, armChainStiffness: 500, shoulderChainStiffness: 260, hipChainStiffness: 150, chainDamping: 0.75, airCrouchRate: 6, landReach: 0, landFollow: 0, sideStiffness: 0, landFold: 0, terrainAbsorb: 0, spinLook: 0, skidYaw: 0, carveCrouch: 0, heelSitDrop: 0, crossUnderHold: 0, carveLook: 0, shoulderTilt: 0, leadArm: 0, leanAhead: 0 }, winch: { plantHold: 1e9 }, skate: { push: 0 } } as unknown as Params;

/**
 * Everything needed to reproduce a run: the world, the params it was recorded under,
 * and one input snapshot per tick. Params travel with the take so a take recorded
 * before a tuning session still replays exactly as it was ridden.
 */
export type Take = {
  version: number;
  seed: number;
  dt: number;
  spawn: Spawn;
  terrain: SlopeConfig;
  params: Params;
  frames: InputSnapshot[];
  hashes: string[]; // one per tick, for locating a divergence
  /**
   * One per tick for the render-side springs. A replay that reproduces the sim exactly can
   * still look wrong if secondary motion drifts, and cloth will ride this same stream, so
   * it is checked rather than trusted. Absent in v1 takes.
   */
  secondaryHashes?: string[];
  /**
   * The run began on a reset with Y still held: the sim's reset debounce is latched at
   * tick 0. A reset leaves the state exactly a fresh one with the latch set, so every run
   * can start at its own reset. Absent means false.
   */
  startLatched?: boolean;
  /** Feedback marks (docs/feedback.md). Not hashed, not replayed — commentary on the run. */
  notes?: Note[];
  /** Tricks as the reader named them live (render/tricks.ts). Commentary, like notes. */
  tricks?: { tick: number; text: string }[];
};

export type NoteTag = 'note' | 'good' | 'bad' | 'bug' | 'look';
export const NOTE_TAGS: NoteTag[] = ['note', 'good', 'bad', 'bug', 'look'];

/**
 * A mark in a run: which tick, what kind, what the rider wrote, and a short picture of
 * the state there so the file reads on its own. The true state is always the replay's.
 */
export type Note = {
  tick: number; // frames into the take: the note sits after this many ticks
  tag: NoteTag;
  text: string;
  trick?: string; // the last trick named before the mark
  at: { mode: string; speed: number; landing: string; impact: number; airTime: number; spinRate: number };
};

export function makeNote(tick: number, tag: NoteTag, state: RiderState): Note {
  const v = state.velocity;
  const r = (x: number): number => Math.round(x * 100) / 100;
  return {
    tick,
    tag,
    text: '',
    at: {
      mode: state.mode,
      speed: r(Math.hypot(v.x, v.y, v.z)),
      landing: state.landing,
      impact: r(state.impact),
      airTime: r(state.airTime),
      spinRate: r(state.spinRate),
    },
  };
}

/** What a tester sends back: every run they marked, the build it was ridden on, and who. */
export type Feedback = {
  kind: 'camber-feedback';
  version: 1;
  build: string; // commit the runs were recorded on — a take replays only on its own code
  tester: string;
  created: string; // ISO time, for sorting files; never read by the sim
  runs: Take[];
};

export type Recorder = {
  recording: boolean;
  start(): void;
  capture(input: InputSnapshot): void;
  stop(): void;
  frames: InputSnapshot[];
};

export function createRecorder(): Recorder {
  const self: Recorder = {
    recording: false,
    frames: [],
    start() {
      self.frames = [];
      self.recording = true;
    },
    capture(input) {
      if (self.recording) self.frames.push(quantizeInput(input));
    },
    stop() {
      self.recording = false;
    },
  };
  return self;
}

export type ReplayCursor = {
  done: boolean;
  index: number;
  length: number;
  next(): InputSnapshot | null;
};

/** `next()` returns a reused buffer — consume it within the tick, never retain it. */
export function createReplayCursor(frames: InputSnapshot[]): ReplayCursor {
  let index = 0;
  const out = neutralInput();
  return {
    get done() {
      return index >= frames.length;
    },
    get index() {
      return index;
    },
    get length() {
      return frames.length;
    },
    next() {
      const frame = frames[index];
      if (!frame) return null;
      index++;
      return copyInput(out, frame);
    },
  };
}

export function buildTake(opts: {
  seed: number;
  dt: number;
  spawn: Spawn;
  terrain: SlopeConfig;
  params: Params;
  frames: InputSnapshot[];
  startLatched?: boolean;
}): Take {
  const take: Take = {
    version: TAKE_VERSION,
    seed: opts.seed,
    dt: opts.dt,
    spawn: opts.spawn,
    terrain: opts.terrain,
    params: cloneParams(opts.params),
    frames: opts.frames.map((frame) => quantizeInput(frame)),
    hashes: [],
  };
  if (opts.startLatched) take.startLatched = true;
  const sim = simulateTake(take);
  take.hashes = sim.hashes;
  take.secondaryHashes = sim.secondaryHashes;
  return take;
}

/** Headless replay. Used by the determinism check and by the in-browser verify button. */
export function simulateTake(
  take: Take,
  visit?: (tick: number, state: RiderState, frame: InputSnapshot) => void,
): {
  hashes: string[];
  secondaryHashes: string[];
  state: RiderState;
  secondary: Secondary;
} {
  const terrain = createSlope(take.terrain);
  const state = createRiderState(take.spawn);
  state.resetLatch = take.startLatched === true;
  const secondary = createSecondary();
  // Resolved once, outside the loop — the loop body stays allocation-free (invariant 7).
  const params = withDefaults(take.params, BEFORE_PARAM);
  const hashes: string[] = [];
  const secondaryHashes: string[] = [];
  for (const frame of take.frames) {
    tick(state, frame, params, terrain, take.dt);
    // Same order as the live loop: the springs see the tick the sim just produced.
    stepSecondary(secondary, state, params, take.dt);
    hashes.push(hashState(state));
    secondaryHashes.push(hashSecondary(secondary));
    if (visit) visit(hashes.length, state, frame);
  }
  return { hashes, secondaryHashes, state, secondary };
}

export type VerifyResult = {
  ok: boolean;
  ticks: number;
  divergedAt: number; // -1 when clean
  /** Which hash stream broke. 'none' when clean, and 'sim' wins when both do. */
  stream: 'none' | 'sim' | 'secondary';
  expected: string;
  actual: string;
};

export function verifyTake(take: Take): VerifyResult {
  const { hashes, secondaryHashes } = simulateTake(take);

  const sim = compareStream(hashes, take.hashes, 'sim');
  if (!sim.ok) return sim;

  // A v1 take has no secondary stream to check. Skipping is right — it was recorded before
  // the springs stepped on the tick, so its render motion genuinely was not reproducible.
  const recorded = take.secondaryHashes;
  if (recorded && recorded.length > 0) {
    const secondary = compareStream(secondaryHashes, recorded, 'secondary');
    if (!secondary.ok) return secondary;
  }

  return sim;
}

function compareStream(actual: string[], expected: string[], stream: 'sim' | 'secondary'): VerifyResult {
  const count = Math.min(actual.length, expected.length);
  for (let i = 0; i < count; i++) {
    if (actual[i] !== expected[i]) {
      return {
        ok: false,
        ticks: actual.length,
        divergedAt: i,
        stream,
        expected: expected[i] ?? '',
        actual: actual[i] ?? '',
      };
    }
  }
  const ok = actual.length === expected.length;
  return {
    ok,
    ticks: actual.length,
    divergedAt: ok ? -1 : count,
    stream: ok ? 'none' : stream,
    expected: expected[expected.length - 1] ?? '',
    actual: actual[actual.length - 1] ?? '',
  };
}
