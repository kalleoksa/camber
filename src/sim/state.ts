import { copyQuat, quat, type Quat } from './quat.ts';
import { copy, vec3, type Vec3 } from './vec3.ts';
import * as dm from './dmath.ts';

export type RiderMode = 'grounded' | 'airborne' | 'railed' | 'walled' | 'bailed';

/** How the last contact from AIRBORNE was judged (§6). Render and audio read it. */
export type LandingRead = 'none' | 'clean' | 'sketchy' | 'bail';

export type Spawn = {
  position: Vec3;
  heading: number;
  speed?: number; // m/s along the heading at the start (the park editor's "ride from here"); 0 when absent
  /** A winch: where it stands (y the rope's height there) and the speed it tows to (0: winch.speed). Towed from the start when in reach. */
  winch?: { x: number; y: number; z: number; speed: number };
};

/** The single source of truth. Everything render, audio and the panel read comes from here. */
export type RiderState = {
  tick: number;
  mode: RiderMode;

  position: Vec3;
  velocity: Vec3;

  heading: number; // rad, board yaw about the terrain normal
  headingTarget: number; // rad, where a landing wants heading — converged, not teleported
  edge: number; // -1..1, negative = heel
  stance: number; // -1..1, negative = tail
  compress: number; // 0..1, pop charge
  charge: number; // s RT has been held — drives compress, bleeds past full

  /**
   * Board orientation. Grounded it is rebuilt from heading and the contact normal each
   * tick; airborne it integrates angular velocity. The tweak composes on top of this for
   * what gets drawn and for the landing test — never welded into it (§7.4).
   */
  spinFrame: Quat;
  spinAxis: Vec3; // board-local, set at takeoff
  spinRate: number; // rad/s about spinAxis
  airYaw: number; // rad of board yaw accumulated this air
  /**
   * World "up" of the surface the rider took off from, rotated in flight with the board
   * toward the ground below. Levelling moves this and the board together, so it corrects
   * the lip-to-landing angle without touching the spin — a cork included.
   */
  airUp: Vec3;
  /**
   * Slow follower of the edge stick — "the carve you are already holding". Takeoff
   * measures the stick against this rather than against centre, so popping out of a carve
   * is not read as asking for a spin. See `air.spinCarveReject`.
   */
  spinRef: number;
  /** Two sticks: left stick Y lagged like `spinRef`, so a flip reads a flick of it, not a held tuck. Held still through the pop window. */
  flipRef: number;
  /** Two sticks: −1 stand tall .. +1 tuck, left stick Y on the snow, smoothed. 0 in the air and on the one-stick scheme. */
  posture: number;
  /** The press the last pop went off, −1 tail (ollie) .. +1 nose (nollie), board frame. 0 for an air not popped (a lip ridden off). */
  popStance: number;
  /** The edge the board was on the tick it left the snow, −1 heel .. +1 toe — tilts a popped flip over it (`air.edgeTilt`). Not hashed: only read in the pop window, and what it does there is the spin, which is. */
  popEdge: number;
  /** rad/s the carve was turning the board (heading rate, + toward the heel) as it was popped off the snow; 0 off a rail, a wall or a pipe's lip. Feeds a thrown spin (`air.carveCarry`). Not hashed, as `popEdge`. */
  popYaw: number;
  /** How this air left a rail: 0 it didn't, 1 popped off it (or sent off its end crouched), 2 ridden off it — the flick out's window (`rail.flickOut`). Set as the air starts. Not hashed — takes from before it keep their hashes. */
  railExit: number;
  /** s the stick has been held across a loaded wind-up on the snow — the board rolled onto the other edge, shoulders still wound (`air.windHold`). Not hashed: what it does is the wind-up, which is. */
  windCross: number;
  /** m up the board to the centre of mass a flip is turning about, as the body's shape put it last tick; 0 when not flipping. Not hashed: what it does is the position, which is. */
  com: number;
  /** m the legs have drawn the board up toward the centre of mass in the air — the suck-up (`air.suckUp`). 0 on leaving the snow. Not hashed: what it does is the position, which is. */
  legDraw: number;
  /** World offset the draw has moved the board by, so letting it out undoes exactly that, wherever the board has turned since. Not hashed. */
  drawOffset: Vec3;
  /** Two sticks: rad of board pitch under the body in the air, nose up +, right stick Y with no bumper. Judged at landing like the shifty. */
  airPitch: number;
  /** The built wall (terrain.panels) being ridden while walled; −1 for none — then walled is the snow wall. */
  panelIndex: number;
  /**
   * In-air spin control is disarmed until the stick comes back through centre. Without it,
   * carrying a carve into the air drags the spin rate up to the carve's value.
   */
  spinArmed: boolean;
  /**
   * Spin model 1 (`air.spinModel`): the wind-up, −1..1 in stick-X terms, built while RT is
   * held with the stick pushed — the rotation the body has loaded against the coming spin.
   */
  windUp: number;
  /** Spin model 1: body tuck in the air, a multiplier on the takeoff spin. 1 is neutral. */
  tuck: number;
  /**
   * Horizontal unit normal of the last steep quarter-pipe face ridden — the way back into
   * the pipe. 0, 0 when off a pipe. Kept so an exit just past the coping, where the surface
   * under the board is already turning into the deck, still knows which way the face was.
   */
  faceX: number;
  faceZ: number;

  // The active grab (§7.3). Coordinate and hand persist after release so a tweak still
  // springing back keeps its pivot.
  grabEdge: number; // -1 heel .. +1 toe
  grabT: number; // 0 tail .. 1 nose
  grabFront: boolean; // which hand — picked from t at the moment of reaching, then held
  /**
   * Reached while travelling tail first: the grab is the switch version of whatever the stick
   * asked for — mirrored nose-for-tail, so the same stick is the same named grab either way.
   */
  grabSwitch: boolean;
  /** Stick model 2: the named grab (index into GRABS in grabs.ts) the hand went for; −1 none. Kept through the release. */
  grabId: number;
  /** Stick model 2: bumper and stick both held — the grab is on, not letting go. */
  grabHeld: boolean;
  /** rad/s the board keeps turning on the snow after a landing — the spin carried into a skid. + raises heading. On a rail, the same: the spin it was landed on with, still turning the board (rail.spinCarry). */
  skid: number;
  /** Two sticks: rad the speed check's skid has swung the board off its line, eased toward the right stick. + raises heading. Applied to heading as it changes. */
  skidOffset: number;
  /** A sketchy landing that was sketchy only for being under- or over-rotated: a counter-push on the right stick in the landing window saves it. */
  saveable: boolean;
  /** This landing was reverted (right stick flicked the way of the skid in the landing window). */
  reverted: boolean;
  /** The right stick has been near centre since touchdown, so a flick now is meant. */
  stickArmed: boolean;
  /** This landing put a held shifty down as a skid (`land.slashAir`): the right stick, still held from the air, goes on being the skid through the landing window. Not hashed: what it does is the skid's swing and the speed, which are. */
  slash: boolean;
  /** Riding tail first, latched with `ground.switchSpeed` of hysteresis. The sticks follow it. */
  switchRide: boolean;
  grip: number; // 0 = hand at rest, 1 = locked to the board
  tweak: number; // 0..1 of grab.tweakDepthMax, about the grab point
  shifty: number; // rad, board yaw about its own up, independent of the body

  groundNormal: Vec3; // smoothed, what the board is slaved to
  scrub: number; // m/s² the edge is removing from lateral velocity — drives spray and edge bite
  brake: number; // L2 as last ticked, 0..1 — or two sticks, right stick X, −1..1 (+ toward the toes). Read by render for the speed-check skid. A copy of input, so not hashed
  clearance: number; // m above the contact point
  airTime: number; // s since leaving the ground
  popWindow: number; // s left in which the stick still counts as takeoff

  landing: LandingRead; // result of the most recent touchdown
  impact: number; // m/s of normal velocity absorbed at that touchdown
  absorb: number; // s remaining of the landing absorb
  bailTime: number; // s spent down

  // On a rail (§8). Arc length runs first point → last; `railDir` is which way you travel.
  railIndex: number; // −1 off every rail
  railS: number; // m along the rail
  railDir: number; // +1 or −1
  railSpeed: number; // m/s along the direction of travel, ≥ 0
  slide: number; // rad, board heading against the rail: 0 is a 50-50, ±π/2 a boardslide
  balance: number; // lean off the rail; past rail.balanceMax you fall. + toward S = T × U
  balanceVel: number;
  railContact: number; // where the rail sits under the board, −1 tail … +1 nose; past ±1 you slip off the end (rail.trickModel)
  railContactVel: number;
  // rail.lockModel 1 (docs/rail-lock-plan.md): where the board sits across the rail's top. Not
  // hashed — position and velocity carry both, and takes from before them keep their hashes.
  railX: number; // m from the rail's centre line to the board's centre, + toward S
  railXVel: number; // m/s
  railTwist: number; // rad of the slide angle that is the board turned under the body, as a shifty (rail.twistOut). Not hashed
  railLock: number; // 1 locked, 0 slipping (rail.lockAngle, lockPlace, lockLean). Not hashed, as the two above
  /** −1 while the board's yaw stick is mirrored for riding switch (`air.switchShifty`), else 1. Taken as a push starts and kept while it is held, so a shifty held through a landing that changes stance stays the slash it was. Not hashed. */
  yawSense: number;

  resetLatch: boolean; // debounces the reset button
  popLatch: boolean; // true while RT is held past pop.trigger
  spawn: Spawn;

  // The winch (winch.ts): planted or set by the spot, and whether its rope is pulling you.
  winchSet: boolean;
  winchX: number;
  winchY: number;
  winchZ: number;
  winchSpeed: number; // m/s it tows to; 0: params.winch.speed
  towed: boolean;
  winchTaut: boolean; // the rope has pulled on the snow since you took it: leaving the snow now lets go (not the drop at the start)
  winchHeld: number; // s X has been held
  winchUsed: boolean; // this press of X has done its thing
  startHeld: number; // s B has been held
  pushTimer: number; // s until a held A pushes again (skating); counts down to 0
};

/** The start as it stands now, its own copy, with the winch where it is now: what a run recorded from here replays from. */
export function spawnOf(state: RiderState): Spawn {
  const s = state.spawn;
  const out: Spawn = { position: copy(s.position), heading: s.heading };
  if (s.speed) out.speed = s.speed;
  if (state.winchSet) out.winch = { x: state.winchX, y: state.winchY, z: state.winchZ, speed: state.winchSpeed };
  return out;
}

export function createRiderState(spawn: Spawn): RiderState {
  const state: RiderState = {
    tick: 0,
    mode: 'airborne',
    position: copy(spawn.position),
    velocity: spawn.speed ? vec3(dm.sin(spawn.heading) * spawn.speed, 0, dm.cos(spawn.heading) * spawn.speed) : vec3(),
    heading: spawn.heading,
    headingTarget: spawn.heading,
    edge: 0,
    stance: 0,
    compress: 0,
    charge: 0,
    spinFrame: yawFrame(quat(), spawn.heading),
    spinAxis: vec3(0, 1, 0),
    spinRate: 0,
    airYaw: 0,
    airUp: vec3(0, 1, 0),
    spinRef: 0,
    flipRef: 0,
    posture: 0,
    popStance: 0,
    popEdge: 0,
    popYaw: 0,
    railExit: 0,
    windCross: 0,
    com: 0,
    legDraw: 0,
    drawOffset: vec3(),
    airPitch: 0,
    panelIndex: -1,
    spinArmed: true,
    windUp: 0,
    tuck: 1,
    faceX: 0,
    faceZ: 0,
    grabEdge: 0,
    grabT: 0.5,
    grabFront: true,
    grabSwitch: false,
    grabId: -1,
    grabHeld: false,
    skid: 0,
    skidOffset: 0,
    saveable: false,
    reverted: false,
    stickArmed: false,
    slash: false,
    switchRide: false,
    grip: 0,
    tweak: 0,
    shifty: 0,
    groundNormal: vec3(0, 1, 0),
    scrub: 0,
    brake: 0,
    clearance: 0,
    airTime: 0,
    popWindow: 0,
    landing: 'none',
    impact: 0,
    absorb: 0,
    bailTime: 0,
    railIndex: -1,
    railS: 0,
    railDir: 1,
    railSpeed: 0,
    slide: 0,
    balance: 0,
    balanceVel: 0,
    railContact: 0,
    railContactVel: 0,
    railX: 0,
    railXVel: 0,
    railTwist: 0,
    railLock: 0,
    yawSense: 1,
    resetLatch: false,
    popLatch: false,
    spawn: spawn.speed ? { position: copy(spawn.position), heading: spawn.heading, speed: spawn.speed } : { position: copy(spawn.position), heading: spawn.heading },
    winchSet: spawn.winch !== undefined,
    winchX: spawn.winch?.x ?? 0,
    winchY: spawn.winch?.y ?? 0,
    winchZ: spawn.winch?.z ?? 0,
    winchSpeed: spawn.winch?.speed ?? 0,
    towed: false,
    winchTaut: false,
    winchHeld: 0,
    winchUsed: false,
    startHeld: 0,
    pushTimer: 0,
  };
  state.towed = state.winchSet; // on the rope from the start (winch.ts lets go out of reach)
  return state;
}

/** Reachable from `tick()` via the reset button, so it writes in place (invariant 7). */
/** Hands off the board and the board back under the body: what a landing does, for every way down. */
export function dropGrab(state: RiderState): void {
  state.grip = 0;
  state.grabHeld = false;
  state.tweak = 0;
  state.shifty = 0;
  state.airPitch = 0;
}

export function resetRiderState(state: RiderState): void {
  const spawn = state.spawn;
  state.tick = 0;
  state.mode = 'airborne';
  copyInto(state.position, spawn.position);
  // No speed: exactly 0, not cos(π)·0 = −0, which hashes differently and breaks old takes.
  if (spawn.speed) setXYZ(state.velocity, dm.sin(spawn.heading) * spawn.speed, 0, dm.cos(spawn.heading) * spawn.speed);
  else setXYZ(state.velocity, 0, 0, 0);
  setXYZ(state.groundNormal, 0, 1, 0);
  yawFrame(state.spinFrame, spawn.heading);
  setXYZ(state.spinAxis, 0, 1, 0);
  state.spinRate = 0;
  state.airYaw = 0;
  setXYZ(state.airUp, 0, 1, 0);
  state.spinRef = 0;
  state.flipRef = 0;
  state.posture = 0;
  state.popStance = 0;
  state.popEdge = 0;
  state.popYaw = 0;
  state.railExit = 0;
  state.windCross = 0;
  state.com = 0;
  state.legDraw = 0;
  setXYZ(state.drawOffset, 0, 0, 0);
  state.airPitch = 0;
  state.panelIndex = -1;
  state.spinArmed = true;
  state.windUp = 0;
  state.tuck = 1;
  state.faceX = 0;
  state.faceZ = 0;
  state.grabEdge = 0;
  state.grabT = 0.5;
  state.grabFront = true;
  state.grabSwitch = false;
  state.grabId = -1;
  state.grabHeld = false;
  state.skid = 0;
  state.skidOffset = 0;
  state.saveable = false;
  state.reverted = false;
  state.stickArmed = false;
  state.slash = false;
  state.switchRide = false;
  state.grip = 0;
  state.tweak = 0;
  state.shifty = 0;
  state.scrub = 0;
  state.brake = 0;
  state.heading = spawn.heading;
  state.headingTarget = spawn.heading;
  state.edge = 0;
  state.stance = 0;
  state.compress = 0;
  state.charge = 0;
  state.clearance = 0;
  state.airTime = 0;
  state.popWindow = 0;
  state.landing = 'none';
  state.impact = 0;
  state.absorb = 0;
  state.bailTime = 0;
  state.popLatch = false;
  state.railIndex = -1;
  state.railS = 0;
  state.railDir = 1;
  state.railSpeed = 0;
  state.slide = 0;
  state.balance = 0;
  state.balanceVel = 0;
  state.railContact = 0;
  state.railContactVel = 0;
  state.railX = 0;
  state.railXVel = 0;
  state.railTwist = 0;
  state.railLock = 0;
  state.yawSense = 1;
  // The winch stays where it was planted; back at the start you're on its rope again.
  state.towed = state.winchSet; // on the rope from the start (winch.ts lets go out of reach)
  state.winchTaut = false;
  state.winchHeld = 0;
  state.winchUsed = false;
  state.startHeld = 0;
  state.pushTimer = 0;
}

/** Copy without allocating — the render loop keeps one previous-state buffer. */
export function copyRiderState(dst: RiderState, src: RiderState): void {
  dst.tick = src.tick;
  dst.mode = src.mode;
  copyInto(dst.position, src.position);
  copyInto(dst.velocity, src.velocity);
  copyInto(dst.groundNormal, src.groundNormal);
  copyQuat(dst.spinFrame, src.spinFrame);
  copyInto(dst.spinAxis, src.spinAxis);
  dst.spinRate = src.spinRate;
  dst.airYaw = src.airYaw;
  copyInto(dst.airUp, src.airUp);
  dst.spinRef = src.spinRef;
  dst.flipRef = src.flipRef;
  dst.posture = src.posture;
  dst.popStance = src.popStance;
  dst.popEdge = src.popEdge;
  dst.popYaw = src.popYaw;
  dst.railExit = src.railExit;
  dst.windCross = src.windCross;
  dst.com = src.com;
  dst.legDraw = src.legDraw;
  copyInto(dst.drawOffset, src.drawOffset);
  dst.airPitch = src.airPitch;
  dst.panelIndex = src.panelIndex;
  dst.spinArmed = src.spinArmed;
  dst.windUp = src.windUp;
  dst.tuck = src.tuck;
  dst.faceX = src.faceX;
  dst.faceZ = src.faceZ;
  dst.grabEdge = src.grabEdge;
  dst.grabT = src.grabT;
  dst.grabFront = src.grabFront;
  dst.grabSwitch = src.grabSwitch;
  dst.grabId = src.grabId;
  dst.grabHeld = src.grabHeld;
  dst.skid = src.skid;
  dst.skidOffset = src.skidOffset;
  dst.saveable = src.saveable;
  dst.reverted = src.reverted;
  dst.stickArmed = src.stickArmed;
  dst.slash = src.slash;
  dst.switchRide = src.switchRide;
  dst.grip = src.grip;
  dst.tweak = src.tweak;
  dst.shifty = src.shifty;
  dst.heading = src.heading;
  dst.headingTarget = src.headingTarget;
  dst.edge = src.edge;
  dst.stance = src.stance;
  dst.compress = src.compress;
  dst.charge = src.charge;
  dst.scrub = src.scrub;
  dst.brake = src.brake;
  dst.clearance = src.clearance;
  dst.airTime = src.airTime;
  dst.popWindow = src.popWindow;
  dst.landing = src.landing;
  dst.impact = src.impact;
  dst.absorb = src.absorb;
  dst.bailTime = src.bailTime;
  dst.railIndex = src.railIndex;
  dst.railS = src.railS;
  dst.railDir = src.railDir;
  dst.railSpeed = src.railSpeed;
  dst.slide = src.slide;
  dst.balance = src.balance;
  dst.balanceVel = src.balanceVel;
  dst.railContact = src.railContact;
  dst.railContactVel = src.railContactVel;
  dst.railX = src.railX;
  dst.railXVel = src.railXVel;
  dst.railTwist = src.railTwist;
  dst.railLock = src.railLock;
  dst.yawSense = src.yawSense;
  dst.resetLatch = src.resetLatch;
  dst.popLatch = src.popLatch;
  dst.winchSet = src.winchSet;
  dst.winchX = src.winchX;
  dst.winchY = src.winchY;
  dst.winchZ = src.winchZ;
  dst.winchSpeed = src.winchSpeed;
  dst.towed = src.towed;
  dst.winchTaut = src.winchTaut;
  dst.winchHeld = src.winchHeld;
  dst.winchUsed = src.winchUsed;
  dst.startHeld = src.startHeld;
  dst.pushTimer = src.pushTimer;
}

/**
 * Level board facing `heading`: a yaw about world up, written directly so reset stays
 * allocation-free. It must agree with `heading`, because landing reads heading back
 * out of the frame.
 */
function yawFrame(out: Quat, heading: number): Quat {
  out.x = 0;
  out.y = dm.sin(heading / 2);
  out.z = 0;
  out.w = dm.cos(heading / 2);
  return out;
}

function copyInto(dst: Vec3, src: Vec3): void {
  dst.x = src.x;
  dst.y = src.y;
  dst.z = src.z;
}

function setXYZ(dst: Vec3, x: number, y: number, z: number): void {
  dst.x = x;
  dst.y = y;
  dst.z = z;
}

export function cloneRiderState(state: RiderState): RiderState {
  return {
    ...state,
    position: copy(state.position),
    velocity: copy(state.velocity),
    groundNormal: copy(state.groundNormal),
    spinFrame: copyQuat(quat(), state.spinFrame),
    spinAxis: copy(state.spinAxis),
    airUp: copy(state.airUp),
    spawn: spawnOf(state),
  };
}
