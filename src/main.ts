import { createLoop, TICK_DT } from './core/loop.ts';
import { holdNav, padConnected, padRawSummary, padSummary, pollConfirm, pollFly, pollGamepad, pollHelp, pollMark, pollNav, pollPause, pollReplay, rumble } from './input/gamepad.ts';
import { mergeKeyboard } from './input/keyboard.ts';
import {
  buildTake,
  createRecorder,
  createReplayCursor,
  makeNote,
  verifyTake,
  type Feedback,
  type Note,
  type NoteTag,
  type ReplayCursor,
  type Take,
} from './input/recorder.ts';
import { neutralInput, quantizeInput } from './input/snapshot.ts';
import { createAudioLayers } from './audio/layers.ts';
import { createChaseCamera } from './render/camera.ts';
import { createFly } from './render/fly.ts';
import { createPowder, createSpray, createTracks } from './render/effects.ts';
import { createWinchView } from './render/winch.ts';
import { ANCHORS } from './render/poses.ts';
import {
  blendToGrab,
  copyDrivers,
  gripWeight,
  legWeight,
  neutralDrivers,
  smoothstep,
  type RigDrivers,
} from './render/rig.ts';
import { createScene, interpolateRider } from './render/scene.ts';
import { createTrickReader, describe } from './render/tricks.ts';
import { createControlsHelp } from './render/controlsHelp.ts';
import { createParkList } from './render/parkList.ts';
import { createTrickText } from './render/trickText.ts';
import { createInputOverlay } from './render/inputOverlay.ts';
import {
  copySecondary,
  createSecondary,
  type Secondary,
  hashSecondary,
  resetSecondary,
  sampleSecondary,
  seedSecondary,
  stepSecondary,
} from './render/secondary.ts';
import { createPoseOrbit } from './render/orbit.ts';
import { hashState } from './sim/hash.ts';
import { applyParams, cloneParams, params, type Params } from './sim/params.ts';
import { tick } from './sim/rider.ts';
import {
  cloneRiderState,
  copyRiderState,
  createRiderState,
  resetRiderState,
  spawnOf,
  type RiderState,
  type Spawn,
} from './sim/state.ts';
import { createContact, createSlope, type SlopeConfig, type Terrain } from './sim/terrain.ts';
import { GEN } from './gen/config.ts';
import { loadGenerated } from './gen/load.ts';
import { computeSpeedMap, type SpeedMap } from './gen/speedmap.ts';
import type { Rect } from './render/terrainMesh.ts';
import { toSlopeConfig, withStart, type Layout } from './park/layout.ts';
import { localCopy, parkKey } from './editor/store.ts';
import type { Editor } from './editor/editor.ts';
import { HOME, PARKS, sceneryFor } from './park/parks.ts';
import { length } from './sim/vec3.ts';
import { addParkFolder } from './tuning/parkPanel.ts';
import { createOverlays } from './render/debugOverlays.ts';
import { createTrajectoryPreview } from './render/trajectory.ts';
import { createSkid } from './render/skid.ts';
import { createPanel, download, type FeedbackState, type Readout } from './tuning/panel.ts';

const SEED = 1;
// Parks are layouts (src/park/layout.ts). By default the ridge park (parks/ridge.json, built by
// scripts/build-ridge.ts). ?park=flow for the staircase park (scripts/build-flow.ts), ?park=talma for the Talma-style park (scripts/build-talma.ts), ?park=gen or ?seed=N for a generated park (src/gen) — the same
// seed always builds the same park. ?park=home for the old hand-built park
// (src/park/park.ts), ?park=sochi for Sochi 2014, ?park=slopestyle for the first park,
// ?park=file for a layout loaded from a JSON file (park folder). All full size under real
// gravity. A take stores its terrain and params, so takes from before (16 m/s², 0.61-scale
// parks) replay as they were. &start=n picks a park's named start (Layout.starts), 0 when absent.
const query = new URLSearchParams(location.search);
const parkName = query.get('park') ?? (query.has('seed') ? 'gen' : 'ridge');
const startIndex = Math.max(0, Math.round(Number(query.get('start') ?? 0)) || 0);
const seed = Math.max(1, Math.round(Number(query.get('seed') ?? 1)) || 1);
// The park as shipped, and what is ridden: the park editor's local copy of it when this browser
// has one (src/editor/store.ts), until "reset to the shipped park" drops it.
const shipped: Layout = parkName === 'gen' ? await generating(seed) : parkName === 'file' ? (loadedLayout() ?? HOME) : (PARKS[parkName] ?? HOME);
const edited = localCopy(parkKey(shipped));
let layout: Layout = withStart(edited ? onShippedGround(edited.layout, shipped) : structuredClone(shipped), startIndex);
let slopeConfig: SlopeConfig = toSlopeConfig(layout);
// ?spin=0 starts on the older spin model (air.spinModel in the panel switches live).
if (query.get('spin') === '0') params.air.spinModel = 0;
// The park's own light — its time of day — over the defaults; the panel's light folder moves it live.
Object.assign(params.light, layout.light ?? shipped.light);

/**
 * A local copy on the shipped park's ground. The copy names the files its ground is made of —
 * the survey, the land round it, the trees, the lifts — each by checksum, as they were when it
 * was made. A park rebuilt since has new ones and the old are gone, so the copy would not load
 * at all, nor the editor that could reset it. What was edited is the features, which stay.
 */
function onShippedGround(copy: Layout, from: Layout): Layout {
  const mine = copy.ground.field;
  const theirs = from.ground.field;
  if (!mine || !theirs) return copy;
  for (const file of ['dem', 'around', 'trees', 'lifts'] as const) {
    const ref = theirs[file];
    if (ref) mine[file] = { ...ref };
    else delete mine[file];
  }
  return copy;
}

/** A layout JSON loaded from the park folder, kept in this browser until another replaces it. */
function loadedLayout(): Layout | undefined {
  try {
    const json = localStorage.getItem('camber-layout');
    return json ? (JSON.parse(json) as Layout) : undefined;
  } catch {
    return undefined;
  }
}

/** A generated park takes seconds the first time; say so plainly until it's there. */
async function generating(s: number): Promise<Layout> {
  const note = document.createElement('div');
  note.textContent = `generating park ${s}…`;
  note.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;font:15px system-ui;color:#556;background:#eef2f6;z-index:2';
  document.body.appendChild(note);
  try {
    return await loadGenerated(s);
  } finally {
    note.remove();
  }
}

let terrain = createSlope(slopeConfig);
// &at=x,z[,deg] starts the run there instead, facing down the hill or `deg` off it (+ toward
// +X) — for looking at one spot. Fly mode (below) moves the start by writing the same thing.
const at = (query.get('at') ?? '').split(',').map(Number);
const custom = (at.length === 2 || at.length === 3) && at.every(Number.isFinite);
const [spawnX, spawnZ] = custom ? [at[0] ?? 0, at[1] ?? 0] : [layout.spawn.x, layout.spawn.z];
/** The heading `at`'s `deg` stands for. */
const atHeading = (deg: number): number => Math.PI - (deg * Math.PI) / 180;
/** A start over the snow at (x, z), as it is now. */
const startOver = (x: number, z: number, heading: number): Spawn => ({
  position: { x, y: terrain.sample(x, z, createContact()).height + 1.5, z },
  heading,
});
let spawn: Spawn = {
  ...startOver(spawnX, spawnZ, custom && at.length === 3 ? atHeading(at[2] ?? 0) : layout.spawn.heading),
  ...(!custom && layout.spawn.speed ? { speed: layout.spawn.speed } : {}),
  ...winchOf(layout),
};
/** The layout's winch as a start's: standing on the snow, the rope a metre up. */
function winchOf(l: Layout): Pick<Spawn, 'winch'> {
  const w = l.winch;
  if (!w) return {};
  return { winch: { x: w.x, y: terrain.sample(w.x, w.z, createContact()).height + 1, z: w.z, speed: w.speed ?? 0 } };
}

const viewContact = createContact(); // the snow under the drawn rider, for what the camera asks of it
const state = createRiderState(spawn);
const previous = cloneRiderState(state);
const recorder = createRecorder();

// Render-side springs, kept in the same prev/current pair as sim state so the frame can
// interpolate between two ticks instead of integrating on its own cadence.
const secondary = createSecondary();
const secondaryPrevious = createSecondary();
const secondaryView = createSecondary();

// Instant replay (B / Circle, or I): the run's last REPLAY_SECONDS ridden again from a
// snapshot of the sim taken each second, then back to riding exactly where it was left. The
// run keeps recording across it; the replayed ticks are not captured.
const REPLAY_SECONDS = 8;
const SNAP_TICKS = Math.round(1 / TICK_DT);
type Snap = { frame: number; state: RiderState; secondary: Secondary };
const snaps: Snap[] = Array.from({ length: REPLAY_SECONDS + 2 }, () => ({ frame: -1, state: cloneRiderState(state), secondary: createSecondary() }));
let snapNext = 0;
const held = { state: cloneRiderState(state), secondary: createSecondary() };
let instant = false;
let pendingReplay = false;

let liveHashes: string[] = [];
let liveSecondaryHashes: string[] = [];
let currentTake: Take | null = null;
let cursor: ReplayCursor | null = null;

/**
 * Feedback (docs/feedback.md). Every run records from its reset, so a mark never needs a
 * record button pressed in advance. A run is its notes plus, once finished, its take; runs
 * with notes are kept for the feedback file, the rest are dropped at the next reset.
 */
type Run = { take: Take | null; notes: Note[]; latched: boolean; index: number };
const MAX_RUN_TICKS = 120 * 60 * 10; // 10 min — past this a run stops recording until the next reset
let run: Run = { take: null, notes: [], latched: false, index: 0 };
let runCount = 0;
const kept: Run[] = [];
let replaying: Run | null = null;
let pendingMark: NoteTag | null = null;
const feedback: FeedbackState = { tester: '', status: 'none yet — View/Back or M to mark' };

const readout: Readout = {
  frame: '—',
  rail: '—',
  mode: state.mode,
  session: 'live',
  pad: 'none — press a button on the pad',
  padRaw: '—',
  speed: 0,
  tick: 0,
  clearance: 0,
  air: 0,
  reach: '—',
  knees: '—',
  spin: 0,
  rotated: 0,
  landing: 'none',
  trick: '—',
  determinism: '—',
};

// Trick names (render/tricks.ts): read off the state after every tick, shown on screen,
// in the panel, and kept with the run and its notes.
const tricks = createTrickReader();
const trickText = createTrickText();
const inputOverlay = createInputOverlay();
let runTricks: { tick: number; text: string }[] = [];

const cameraContact = createContact();
const chase = createChaseCamera(params, (x, z) => terrain.sample(x, z, cameraContact).height);
// Parks are full size, their features 1.63× the old: so is the coarse grid cell.
const view = createScene(slopeConfig, terrain, chase.camera);
let terrainSharp = false;
const sceneFog = view.scene.fog;
// Mountains round a park on real ground; the latest request wins if parks change quickly.
let sceneryAsked = 0;
function loadScenery(): void {
  const ask = ++sceneryAsked;
  const pending = sceneryFor(layout);
  if (!pending) {
    view.setScenery(undefined);
    return;
  }
  void pending.then((file) => {
    if (ask === sceneryAsked) view.setScenery(file);
  });
}
loadScenery();
const overview = { on: false };
const trajectory = createTrajectoryPreview(view.scene, slopeConfig, terrain, params);
const skid = createSkid();
addEventListener('resize', view.resize);
// The canvas follows the visible screen by CSS; whenever its size changes — including iPad
// Safari's toolbars sliding, which doesn't always fire a resize — the buffer follows.
new ResizeObserver(() => view.resize()).observe(view.renderer.domElement);
view.resize();

const spray = createSpray(view.light);
const powder = createPowder();
const tracks = createTracks();
view.scene.add(spray.object);
view.scene.add(tracks.object);
const winchView = createWinchView(view.scene);

// AudioContext can only start from a gesture, and the pad alone doesn't count as one.
const audio = createAudioLayers();
addEventListener('pointerdown', () => audio.start(), { once: true });
addEventListener('keydown', () => audio.start(), { once: true });

const liveInput = neutralInput();
const tickInput = neutralInput();

// A pad stays invisible to the page until it reports something, so "no pad" and "pad you
// haven't touched yet" look identical. Log the arrival so the distinction is visible.
addEventListener('gamepadconnected', ({ gamepad: pad }) => {
  console.log(
    `pad connected: slot ${pad.index}, "${pad.id}", mapping "${pad.mapping}", ` +
      `${pad.axes.length} axes, ${pad.buttons.length} buttons`,
  );
});
addEventListener('gamepaddisconnected', ({ gamepad: pad }) => {
  console.log(`pad disconnected: slot ${pad.index}`);
});

let poseMode = false;
let anchorIndex = 0;

/**
 * Anchors written in pose mode persist in this browser, so re-tuning a grab survives a
 * reload. "save anchors" exports the whole set for committing to poses.ts; browser
 * storage is a convenience, never the record.
 */
const ANCHOR_STORE = 'camber.anchors';

/** An anchor's board attitude drives the sim in play (grabs.ts), so it goes to params too. */
function anchorToParams(name: string, anchor: RigDrivers): void {
  const g = params.grab as Record<string, number>;
  if (`${name}Pitch` in g) g[`${name}Pitch`] = anchor.boardPitch;
  if (`${name}Roll` in g) g[`${name}Roll`] = anchor.tweakRoll;
  if (`${name}Yaw` in g) g[`${name}Yaw`] = anchor.turn;
}

function applyAnchors(saved: Record<string, Partial<RigDrivers>>): void {
  for (const [name, pose] of Object.entries(saved)) {
    const anchor = ANCHORS[name];
    if (!anchor) continue;
    copyDrivers(anchor, { ...neutralDrivers(), ...anchor, ...pose });
    anchorToParams(name, anchor);
  }
}

function persistAnchors(): void {
  try {
    localStorage.setItem(ANCHOR_STORE, JSON.stringify(ANCHORS));
  } catch {
    // Private window or blocked storage: anchors still work for this session.
  }
}

try {
  const raw = localStorage.getItem(ANCHOR_STORE);
  if (raw) applyAnchors(JSON.parse(raw) as Record<string, Partial<RigDrivers>>);
} catch {
  // Unreadable or blocked: start from the anchors in poses.ts.
}

/**
 * Grab transition preview. A pose held still and a pose arrived at read differently, and the
 * milestone 4 gate is a judgement about the pose, so it has to be judgeable in motion.
 *
 * Plays crouch → the pose you are editing → crouch on the reach/hold/release envelope. Still
 * authoring, not gameplay: nothing here reads input or touches the sim, and the envelope is
 * shared by every anchor rather than authored per grab (invariant 3).
 *
 * `target` is the whole reason this is safe. Pose mode's contract is that the drivers *are*
 * the document, so playing a blend into them would overwrite what you were editing. The pose
 * is snapshotted on play and restored on stop.
 */
const preview = { play: false, loop: true, phase: 0 };
const previewTarget = neutralDrivers();
const previewBase = neutralDrivers();
let previewing = false;

function previewTotal(): number {
  const g = params.grab;
  return Math.max(g.reachTime + g.holdTime + g.releaseTime, 1e-3);
}

/** Envelope position → raw grip, 0..1: ramp in, flat, ramp out — as the sim moves it. */
function previewGrip(phase: number): number {
  const g = params.grab;
  const t = phase * previewTotal();
  if (t < g.reachTime) return t / Math.max(g.reachTime, 1e-3);
  if (t < g.reachTime + g.holdTime) return 1;
  return 1 - Math.min(1, (t - g.reachTime - g.holdTime) / Math.max(g.releaseTime, 1e-3));
}

function applyPreview(): void {
  const grip = previewGrip(preview.phase);
  const body = smoothstep(grip);
  blendToGrab(view.drivers, previewBase, previewTarget, body, gripWeight(body, params.grab.gripDelay), legWeight(grip, params.grab.legLead));
}

function startPreview(): void {
  if (previewing) return;
  previewing = true;
  copyDrivers(previewTarget, view.drivers);
  const crouch = ANCHORS.crouch;
  copyDrivers(previewBase, crouch ?? neutralDrivers());
}

function stopPreview(): void {
  if (!previewing) return;
  previewing = false;
  copyDrivers(view.drivers, previewTarget);
  panel.refresh();
}

function updatePreview(dt: number): void {
  if (!preview.play) {
    // Scrubbing: hold any point of the transition still, which is how you catch the frame
    // where a pose passes through something it should not.
    if (preview.phase > 0) {
      startPreview();
      applyPreview();
    } else {
      stopPreview();
    }
    return;
  }
  startPreview();
  preview.phase += dt / previewTotal();
  if (preview.phase >= 1) {
    if (preview.loop) preview.phase -= 1;
    else {
      preview.phase = 0;
      preview.play = false;
    }
  }
  applyPreview();
}

// [ and ] step through the anchors without reaching for the panel, which is the whole
// workflow when you are comparing one grab against another.
addEventListener('keydown', (ev) => {
  if (!poseMode) return;
  if (ev.key === '[') stepAnchor(-1);
  else if (ev.key === ']') stepAnchor(1);
});

/**
 * Haptics (params.haptics): a pulse on pop, rail lock, landing and bail, from the state
 * change this tick made. Live riding only — a replay doesn't buzz.
 */
function feel(before: RiderState, after: RiderState): void {
  const h = params.haptics;
  if (h.on <= 0) return;
  // Wind-up gauge: a tick each time it passes a third.
  if (Math.floor(Math.abs(after.windUp) * 3 + 1e-6) > Math.floor(Math.abs(before.windUp) * 3 + 1e-6)) rumble(0, h.wind, h.ms * 0.6);
  if (before.popLatch && !after.popLatch && after.mode === 'airborne') rumble(h.pop * 0.4, h.pop, h.ms);
  // A rail: the moment it is caught — or, with the lock model, the moment the board locks.
  const onto = params.rail.lockModel >= 0.5 ? before.railLock <= 0 && after.railLock > 0 : before.mode !== 'railed' && after.mode === 'railed';
  if (onto) rumble(h.rail, h.rail * 0.6, h.ms);
  if (before.mode !== 'bailed' && after.mode === 'bailed') rumble(h.bail, h.bail * 0.5, h.ms * 3);
  else if (before.mode === 'airborne' && (after.mode === 'grounded' || after.mode === 'walled')) {
    const m = after.landing === 'sketchy' ? h.sketchy : h.land;
    rumble(m, m * 0.5, after.landing === 'sketchy' ? h.ms * 2 : h.ms);
  }
}

// Pause: P. The sim and the take stop; the frozen frame keeps drawing, for a screenshot. `.`
// steps one tick while paused. The pad's Options/Start holds the game too, under the park list.
let paused = false;
let stepOnce = false;
let sessionBeforePause = '';
function togglePause(): void {
  paused = !paused;
  if (paused) {
    sessionBeforePause = readout.session;
    readout.session = 'paused — P resumes, . steps a tick';
  } else readout.session = sessionBeforePause;
}
// The controls sheet pauses while it's open, and resumes on close only if it was what paused.
let pausedByHelp = false;
const help = createControlsHelp((open) => {
  if (open && !paused) {
    togglePause();
    pausedByHelp = true;
  } else if (!open) {
    if (pausedByHelp && paused) togglePause();
    pausedByHelp = false;
  }
}, () => void edit());
// The park list (render/parkList.ts) holds the game the same way. Made here, before the key
// listeners below: its own is in the capture phase and must hear a key before they do.
let pausedByParks = false;
const parkList = createParkList(PARKS, parkName, startIndex, (open) => {
  if (open) holdNav();
  if (open && !paused) {
    togglePause();
    pausedByParks = true;
  } else if (!open) {
    if (pausedByParks && paused) togglePause();
    pausedByParks = false;
  }
});
/** P: with the sheet up it closes the sheet (and resumes), else it holds the frame, nothing over it. */
function pausePressed(): void {
  if (help.isOpen()) help.toggle();
  else if (!flying) togglePause(); // fly mode holds the game itself, until it is left
}
/** Options / Start or Esc: the park list, over the held game. Not over the sheet, fly mode or the editor. */
function menuPressed(): void {
  if (parkList.isOpen()) parkList.toggle();
  else if (help.isOpen()) help.toggle();
  else if (!flying && !poseMode && !editing) parkList.toggle();
}
addEventListener('keydown', (ev) => {
  const t = ev.target as HTMLElement | null;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  if (editing) return;
  if (ev.key === 'p' || ev.key === 'P') pausePressed();
  else if (ev.key === '.' && paused && !flying) stepOnce = true;
});

/**
 * Fly mode (render/fly.ts): a click of the right stick (R3) or V holds the game, as the controls sheet does, and
 * flies the camera over the park with a marker on the snow where the view meets it. Cross / A
 * or Enter makes that the start — written to the address as &at=x,z,deg and built from it the
 * way a load would, so a reload starts there too and there is one idea of a start. Circle / B,
 * Esc, or R3 / V again leaves everything as it was. The pad and keys are read on the
 * frame, into a snapshot of their own: nothing of it reaches the sim or a take.
 */
const fly = createFly(chase.camera, view.scene, (x, z) => terrain.sample(x, z, cameraContact).height, () => slopeConfig);
const flyInput = neutralInput();
const flyIdle = neutralInput(); // with the controls sheet over it, the camera holds still
let flying = false;
let pausedByFly = false;
let sessionBeforeFly = '';

function enterFly(): void {
  if (flying || poseMode || editing) return;
  if (instant) endInstant(); // a replay is not what gets held
  flying = true;
  pausedByFly = !paused;
  if (!paused) togglePause();
  sessionBeforeFly = readout.session;
  readout.session = 'fly mode — Cross / A or Enter starts runs at the marker, Circle / B or Esc leaves';
  view.scene.fog = null; // the whole park in view, as in the editor
  const rider = interpolateRider(previous, state, 1);
  fly.enter(rider.position.x, rider.position.z, params);
}

/** Out of fly mode: `set`, runs start at the marker from now on; else back to where the rider was. */
function leaveFly(set: boolean): void {
  if (!flying) return;
  flying = false;
  fly.leave();
  view.scene.fog = overview.on ? null : sceneFog;
  readout.session = sessionBeforeFly;
  // Resumes if this is what held the game — and always for a new start, as riding from the editor does.
  if ((set || pausedByFly) && paused) togglePause();
  pausedByFly = false;
  if (!set) {
    chase.snap(interpolateRider(previous, state, 1), params);
    return;
  }
  // Rounded to what the address carries, so this start and the one a reload builds are the same.
  const round = (v: number): number => Math.round(v * 10) / 10 || 0;
  const x = round(fly.spot.x);
  const z = round(fly.spot.z);
  const off = ((Math.PI - fly.spot.heading) * 180) / Math.PI;
  const deg = round(off - 360 * Math.round(off / 360));
  const rest = new URLSearchParams(location.search);
  rest.delete('at');
  const before = rest.toString();
  history.replaceState(null, '', `${location.pathname}?${before ? `${before}&` : ''}at=${x},${z},${deg}${location.hash}`);
  startFrom(startOver(x, z, atHeading(deg)));
}

// In the capture phase, so the sheet's own Esc is seen while the sheet is still open.
addEventListener(
  'keydown',
  (ev) => {
    const t = ev.target as HTMLElement | null;
    if ((t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) || help.isOpen() || ev.repeat) return;
    if (ev.code === 'KeyV' && !ev.metaKey && !ev.ctrlKey) {
      if (flying) leaveFly(false);
      else enterFly();
    } else if (flying && ev.key === 'Escape') leaveFly(false);
    else if (ev.key === 'Escape') menuPressed();
    else if (flying && ev.key === 'Enter') {
      ev.preventDefault(); // not a click on whichever panel button has focus
      leaveFly(true);
    }
  },
  true,
);

function step(): void {
  // Pose mode disconnects gameplay entirely — the rider is frozen and the drivers are
  // the only thing moving (design §7.8, build order step 2).
  if (poseMode || editing) return;
  if (paused) {
    if (!stepOnce) return;
    stepOnce = false;
  }
  copyRiderState(previous, state);
  copySecondary(secondaryPrevious, secondary);

  let input = quantizeInput(mergeKeyboard(pollGamepad(liveInput), TICK_DT), tickInput);
  if (cursor) {
    const frame = cursor.next();
    if (!frame && instant) {
      // Ridden again to the tick it was called from, the sim must be where it was left.
      readout.determinism = hashState(state) === hashState(held.state) ? 'instant replay matches live' : 'instant replay DRIFTED from live';
      endInstant();
    } else if (!frame) {
      cursor = null;
      replaying = null;
      readout.session = 'live — reset (Y) to record a new run';
    } else {
      input = frame;
    }
  }

  const replay = cursor !== null;
  if (recorder.recording && !replay) recorder.capture(input);
  tick(state, input, params, terrain, TICK_DT);
  stepSecondary(secondary, state, params, TICK_DT);
  if (recorder.recording && !replay) {
    liveHashes.push(hashState(state));
    liveSecondaryHashes.push(hashSecondary(secondary));
    if (recorder.frames.length % SNAP_TICKS === 0) snapshot();
  }

  inputOverlay.push(input);
  if (!replay) feel(previous, state);

  const trick = tricks.step(state, TICK_DT, params);
  if (trick) {
    const text = describe(trick);
    readout.trick = text;
    trickText.show(text);
    if (recorder.recording && !replay) runTricks.push({ tick: recorder.frames.length, text });
  }

  // Marks come after the tick, so a note sits right after the moment it marks.
  const mark = pollMark() ?? pendingMark;
  pendingMark = null;
  if (mark) addMark(mark);

  if (replay) return;
  // Y reset in the sim: that run is over and the next one starts here, from a state that
  // is exactly a fresh one with the reset latched — so it replays from its own reset.
  if (input.y && state.tick === 0 && state.resetLatch) {
    finishRun();
    resetSecondary(secondary);
    startRun(true);
  } else if (recorder.recording && recorder.frames.length >= MAX_RUN_TICKS) {
    finishRun();
    readout.session = 'run over 10 min — reset (Y) to record again';
  }
}

function startRun(latched: boolean): void {
  // The start and the winch as they are now — B and X can move them mid-session — so the take
  // replays from exactly here.
  spawn = spawnOf(state);
  cursor = null;
  replaying = null;
  liveHashes = [];
  liveSecondaryHashes = [];
  run = { take: null, notes: [], latched, index: ++runCount };
  runTricks = [];
  tricks.reset();
  recorder.start();
  instant = false;
  for (const s of snaps) s.frame = -1;
  snapNext = 0;
  snapshot();
  readout.session = `live — run ${run.index} recording`;
}

function snapshot(): void {
  const s = snaps[snapNext % snaps.length];
  if (!s) return;
  s.frame = recorder.frames.length;
  copyRiderState(s.state, state);
  copySecondary(s.secondary, secondary);
  snapNext++;
}

/** The last REPLAY_SECONDS of the run being ridden, from the latest snapshot at or before then. */
function startInstant(): void {
  if (!recorder.recording || cursor) return;
  const want = Math.max(0, recorder.frames.length - REPLAY_SECONDS / TICK_DT);
  // The latest snapshot at or before `want`: the ring keeps REPLAY_SECONDS + 2 of them, so one is.
  let from: Snap | undefined;
  for (const s of snaps) if (s.frame >= 0 && s.frame <= want && (!from || s.frame > from.frame)) from = s;
  if (!from) return;
  copyRiderState(held.state, state);
  copySecondary(held.secondary, secondary);
  copyRiderState(state, from.state);
  copyRiderState(previous, state);
  copySecondary(secondary, from.secondary);
  copySecondary(secondaryPrevious, secondary);
  cursor = createReplayCursor(recorder.frames);
  for (let i = 0; i < from.frame; i++) cursor.next();
  instant = true;
  tricks.reset();
  chase.snap(interpolateRider(previous, state, 1), params);
  readout.session = 'instant replay';
}

/** Back to riding: the state the replay was called from, exactly. */
function endInstant(): void {
  if (!instant) return;
  instant = false;
  cursor = null;
  copyRiderState(state, held.state);
  copyRiderState(previous, held.state);
  copySecondary(secondary, held.secondary);
  copySecondary(secondaryPrevious, held.secondary);
  tricks.reset();
  chase.snap(interpolateRider(previous, state, 1), params);
  readout.session = `live — run ${run.index} recording`;
}

function addMark(tag: NoteTag): void {
  const target = cursor && replaying ? replaying : recorder.recording ? run : null;
  if (!target) {
    feedback.status = 'not recording — reset (Y) first';
    return;
  }
  const at = cursor && replaying ? cursor.index : recorder.frames.length;
  const note = makeNote(at, tag, state);
  if (readout.trick !== '—') note.trick = readout.trick;
  target.notes.push(note);
  if (target.take) {
    target.take.notes = target.notes;
    if (!kept.includes(target)) kept.push(target);
  }
  const label = `run ${target.index} · ${(at * TICK_DT).toFixed(1)} s`;
  panel.addNote(note, label, () => watchAgain(target, note));
  updateFeedbackStatus();
}

function updateFeedbackStatus(): void {
  const runs = kept.filter((r) => r !== run).length + (run.notes.length > 0 ? 1 : 0);
  const count = kept.reduce((n, r) => (r === run ? n : n + r.notes.length), 0) + run.notes.length;
  feedback.status = `${count} mark${count === 1 ? '' : 's'} in ${runs} run${runs === 1 ? '' : 's'}`;
}

/** Replay a marked run from two seconds before the note, fast-forwarded to there. */
function watchAgain(target: Run, note: Note): void {
  if (!target.take) finishRun();
  const take = target.take;
  if (!take) return;
  resetRiderState(state);
  state.resetLatch = take.startLatched === true;
  resetSecondary(secondary);
  cursor = createReplayCursor(take.frames);
  instant = false;
  replaying = target;
  const from = Math.max(0, note.tick - 2 / TICK_DT);
  for (let i = 0; i < from; i++) {
    const frame = cursor.next();
    if (!frame) break;
    tick(state, frame, params, terrain, TICK_DT);
    stepSecondary(secondary, state, params, TICK_DT);
  }
  copyRiderState(previous, state);
  copySecondary(secondaryPrevious, secondary);
  tricks.reset();
  chase.snap(interpolateRider(previous, state, 1), params);
  readout.session = `watching run ${target.index} — marks now go on this run`;
}

async function downloadFeedback(): Promise<void> {
  // The run being ridden goes in as it stands, without stopping it.
  const runs: Take[] = kept.filter((r) => r !== run && r.take).map((r) => r.take as Take);
  if (run.notes.length > 0 && recorder.recording) {
    const take = buildTake({
      seed: SEED,
      dt: TICK_DT,
      spawn,
      terrain: slopeConfig,
      params,
      frames: recorder.frames.slice(),
      startLatched: run.latched,
    });
    take.notes = run.notes;
    if (runTricks.length > 0) take.tricks = runTricks.slice();
    runs.push(take);
  } else if (run.take && run.notes.length > 0) {
    runs.push(run.take);
  }
  if (runs.length === 0) {
    feedback.status = 'nothing marked yet';
    return;
  }
  const file: Feedback = {
    kind: 'camber-feedback',
    version: 1,
    build: __BUILD__,
    tester: feedback.tester,
    created: new Date().toISOString(),
    runs,
  };
  const json = JSON.stringify(file);
  const who = (feedback.tester || 'tester').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  const stamp = file.created.slice(0, 16).replace(/[:T]/g, '-');
  // Gzipped where the browser can: takes are repetitive, so this is roughly a tenth the size.
  if (typeof CompressionStream !== 'undefined') {
    const gz = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
    saveBlob(`camber-feedback-${who}-${stamp}.json.gz`, gz);
  } else {
    download(`camber-feedback-${who}-${stamp}.json`, json);
  }
}

function saveBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// M marks from the keyboard, unless you are typing a note into the panel.
addEventListener('keydown', (ev) => {
  const t = ev.target as HTMLElement | null;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  if (!editing && (ev.key === 'm' || ev.key === 'M')) pendingMark = 'note';
  if (!editing && (ev.key === 'i' || ev.key === 'I')) pendingReplay = true;
});

let lastLanding: RiderState['landing'] = 'none';
let padBefore = false;
let lastRender = performance.now();
let refreshCounter = 0;

function render(alpha: number): void {
  if (pollPause()) menuPressed();
  if (pollHelp() && !poseMode && !parkList.isOpen()) help.toggle();
  // Every one read every frame, whoever takes the press: each keeps its own edge.
  const circle = pollReplay();
  const stickClick = pollFly();
  const cross = pollConfirm();
  const move = pollNav();
  // A pad shows itself to the page on its first press: that press is not a pick.
  const pad = padConnected();
  const woke = pad && !padBefore;
  padBefore = pad;
  if (parkList.isOpen()) {
    if (!woke) parkList.input(move.x, move.y, cross, circle);
  } else if (flying) {
    // Under the controls sheet nothing of fly mode takes a press.
    const free = !help.isOpen();
    if (free && cross) leaveFly(true);
    else if (free && (circle || stickClick)) leaveFly(false);
  } else if (stickClick && !help.isOpen()) enterFly();
  else if ((circle || pendingReplay) && !poseMode && !editing) {
    if (instant) endInstant();
    else startInstant();
  }
  pendingReplay = false;
  // Paused, the last tick exactly: blending toward it from the one before would shake.
  if (paused) alpha = 1;
  const now = performance.now();
  const dt = Math.min((now - lastRender) / 1000, 0.1);
  lastRender = now;
  if (editing && editor) {
    editor.update(dt);
    view.ground.update(editor.camera.position, 3);
    view.updateLight(editor.camera, params);
    view.draw(editor.camera, params);
    return;
  }

  const rider = interpolateRider(previous, state, alpha);
  rider.hip = terrain.sample(rider.position.x, rider.position.z, viewContact).hip;
  if (!poseMode) skid.apply(rider, params, dt);
  if (!poseMode && !paused) tracks.update(rider, terrain, params);
  const snow = poseMode ? 0 : powder.apply(rider, terrain, params, dt);
  // The preview is authoring state, not sim state, so it keeps the real render dt. The hip
  // spring no longer does — it is stepped on the sim tick and sampled here.
  if (poseMode) updatePreview(dt);
  sampleSecondary(secondaryView, secondaryPrevious, secondary, alpha);
  view.updateRider(rider, params, poseMode, secondaryView, dt);
  trajectory.update(state);
  if (poseMode) {
    orbit.update(rider);
  } else {
    spray.update(rider, params, paused ? 0 : dt, snow);
    winchView.update(state, rider.position);
    if (flying) fly.update(help.isOpen() ? flyIdle : mergeKeyboard(pollGamepad(flyInput), dt), params, dt);
    else chase.update(rider, params, dt);
    // Debug overview: high above and behind, looking down the hill past the rider, no fog.
    if (overview.on && !flying) {
      chase.camera.position.set(rider.position.x, rider.position.y + 130, rider.position.z + 70);
      chase.camera.lookAt(rider.position.x, rider.position.y - 20, rider.position.z - 110);
    }
  }
  if (audio.running) {
    audio.update(rider, params);
    // Fire once per touchdown, on the tick the sim reports one.
    if (state.landing !== lastLanding) {
      if (state.landing === 'clean' || state.landing === 'sketchy') audio.thump(state.impact, params);
      lastLanding = state.landing;
    }
  } else {
    lastLanding = state.landing;
  }
  // Terrain detail round the camera: all of it on the first frame, then a few ms a frame.
  view.ground.update(chase.camera.position, terrainSharp ? 3 : 2000);
  terrainSharp = true;
  view.updateLight(chase.camera, params);
  view.draw(chase.camera, params);
  inputOverlay.draw();

  if (++refreshCounter % 6 === 0) {
    readout.pad = padSummary();
    readout.padRaw = padRawSummary();
    readout.mode = state.mode;
    readout.rail =
      state.mode === 'railed'
        ? `slide ${Math.round((state.slide * 180) / Math.PI)}°  lean ${state.balance.toFixed(2)} / ${params.rail.balanceMax}` +
          (params.rail.lockModel >= 0.5 ? `  across ${Math.round(state.railX * 100)} cm  ${state.railLock > 0 ? 'locked' : 'slipping'}` : '')
        : '—';
    readout.speed = length(state.velocity);
    readout.tick = state.tick;
    readout.clearance = state.clearance;
    readout.air = state.mode === 'airborne' ? state.airTime : 0;
    const st = view.strain;
    const sf = view.shortfall;
    // Centimetres short, not just the ratio: while you are dragging a slider what you need to
    // know is how much further to go, and "8 cm SHORT" answers that where "1.12" doesn't.
    const hand = (reach: number, miss: number) =>
      reach === 0
        ? '—'
        : miss > 0.0001
          ? `${reach.toFixed(2)} ${(miss * 100).toFixed(0)}cm SHORT`
          : reach > params.grab.reachWarn
            ? `${reach.toFixed(3)} SNUG`
            : reach.toFixed(2);
    readout.reach =
      st.front === 0 && st.back === 0
        ? 'no grab'
        : `front ${hand(st.front, sf.front)}   back ${hand(st.back, sf.back)}`;
    const legs = view.legSpan;
    const flex = (d: number) => {
      const t = params.rig.thigh;
      const sh = params.rig.shin;
      const c = (t * t + sh * sh - Math.min(d, t + sh - 1e-3) ** 2) / (2 * t * sh);
      return (180 - (Math.acos(Math.min(1, Math.max(-1, c))) * 180) / Math.PI).toFixed(0);
    };
    readout.knees = `front ${flex(legs.front)}°  back ${flex(legs.back)}°`;
    readout.spin = state.spinRate;
    readout.rotated = (state.airYaw * 180) / Math.PI;
    readout.landing = state.landing;
    if (panel.pane.expanded) panel.refresh(); // ~400 bindings: not for a closed panel
  }
}

function stepAnchor(delta: number): void {
  const names = Object.keys(ANCHORS);
  anchorIndex = (anchorIndex + delta + names.length) % names.length;
  const name = names[anchorIndex];
  const anchor = name ? ANCHORS[name] : undefined;
  if (!name || !anchor) return;
  stopPreview();
  copyDrivers(view.drivers, anchor);
  readout.session = `pose mode — ${name}`;
  panel.refresh();
}

function startReplay(): void {
  finishRun();
  if (!currentTake) return;
  resetRiderState(state);
  state.resetLatch = currentTake.startLatched === true;
  tricks.reset();
  copyRiderState(previous, state);
  // Without this the springs would enter the replay carrying the end of the live run, and
  // the take's secondary stream would never match no matter how correct the stepping is.
  resetSecondary(secondary);
  copySecondary(secondaryPrevious, secondary);
  cursor = createReplayCursor(currentTake.frames);
  instant = false;
  replaying = kept.find((r) => r.take === currentTake) ?? null;
  readout.session = `replay (${currentTake.frames.length} ticks, live params)`;
}

function finishRun(): void {
  if (!recorder.recording) return;
  recorder.stop();
  if (recorder.frames.length === 0) return;
  currentTake = buildTake({
    seed: SEED,
    dt: TICK_DT,
    spawn,
    terrain: slopeConfig,
    params,
    frames: recorder.frames,
    startLatched: run.latched,
  });
  run.take = currentTake;
  if (runTricks.length > 0) currentTake.tricks = runTricks;
  if (run.notes.length > 0) {
    currentTake.notes = run.notes;
    if (!kept.includes(run)) kept.push(run);
  }
  readout.session = `take: ${currentTake.frames.length} ticks`;

  // The gate: the live run and a headless re-sim of the same inputs must agree exactly, in
  // the sim and in the render-side springs alike.
  const diverged = currentTake.hashes.findIndex((h, i) => h !== liveHashes[i]);
  const recorded = currentTake.secondaryHashes ?? [];
  const divergedSecondary = recorded.findIndex((h, i) => h !== liveSecondaryHashes[i]);
  if (diverged !== -1 || currentTake.hashes.length !== liveHashes.length) {
    readout.determinism = `live diverged @ ${diverged}`;
  } else if (divergedSecondary !== -1 || recorded.length !== liveSecondaryHashes.length) {
    readout.determinism = `live springs diverged @ ${divergedSecondary}`;
  } else {
    readout.determinism = `live matches replay (${liveHashes.length} ticks)`;
  }
}

const orbit = createPoseOrbit(chase.camera, view.renderer.domElement);

const panel = createPanel(params, readout, view.drivers, preview, feedback, {
  onDownloadFeedback: () => void downloadFeedback(),
  onTrickText: (on) => trickText.setEnabled(on),
  onInputOverlay: (on) => inputOverlay.setEnabled(on),
  onDressed: (on) => view.setDressed(on),
  onPoseMode: (on) => {
    leaveFly(false);
    // Leaving pose mode mid-preview would leave a half-blended pose in the document.
    if (!on) {
      preview.play = false;
      preview.phase = 0;
      stopPreview();
    }
    poseMode = on;
    orbit.setEnabled(on);
    view.setStage(on);
    readout.session = on ? 'pose mode — gameplay disconnected' : 'live';
    if (!on) {
      seedSecondary(secondary, view.drivers.hipY);
      copySecondary(secondaryPrevious, secondary);
      chase.snap(interpolateRider(previous, state, 1), params);
    }
  },
  onAnchor: (name) => {
    const anchor = ANCHORS[name];
    if (anchor) {
      anchorIndex = Object.keys(ANCHORS).indexOf(name); // so "write to anchor" targets this one
      stopPreview(); // so the snapshot is retaken against the anchor being switched to
      copyDrivers(view.drivers, anchor);
      panel.refresh();
    }
  },
  onStepAnchor: stepAnchor,
  onWriteAnchor: () => {
    stopPreview();
    const name = Object.keys(ANCHORS)[anchorIndex];
    const anchor = name ? ANCHORS[name] : undefined;
    if (!name || !anchor || name === 'neutral') return;
    copyDrivers(anchor, view.drivers);
    anchorToParams(name, anchor);
    persistAnchors();
    panel.refresh();
  },
  onSaveAnchors: () => download('anchors.json', JSON.stringify(ANCHORS, null, 2)),
  onLoadAnchors: (json) => {
    applyAnchors(JSON.parse(json) as Record<string, Partial<RigDrivers>>);
    persistAnchors();
    panel.refresh();
  },
  // Save the authored pose, never a half-blended preview frame.
  onSavePose: () => {
    stopPreview();
    download('pose.json', JSON.stringify(view.drivers, null, 2));
  },
  onLoadPose: (json) => {
    stopPreview();
    const loaded = { ...neutralDrivers(), ...(JSON.parse(json) as Partial<RigDrivers>) };
    copyDrivers(view.drivers, loaded);
    panel.refresh();
  },
  // Reset and record are the same now: every run records from its reset.
  onReset: () => restart(),
  onRecord: () => {
    restart();
    readout.determinism = '—';
  },
  onStopRecord: finishRun,
  onReplay: startReplay,
  onVerify: () => {
    if (!currentTake) {
      readout.determinism = 'no take';
      return;
    }
    const result = verifyTake(currentTake);
    readout.determinism = result.ok
      ? `deterministic (${result.ticks} ticks)`
      : `${result.stream} diverged @ ${result.divergedAt}`;
  },
  onSaveTake: () => {
    // The run being ridden, not the last one a reset finished — saving mid-session used
    // to hand over whatever short run came before. Recording resumes at the next reset.
    if (recorder.recording && !cursor) {
      finishRun();
      readout.session = `take saved (${currentTake?.frames.length ?? 0} ticks) — reset (Y) to record again`;
    }
    if (currentTake) download(`take-${currentTake.frames.length}.json`, JSON.stringify(currentTake));
  },
  onLoadTake: (json) => {
    finishRun(); // keep the live run's marks; replay then plays the loaded take, not it
    currentTake = JSON.parse(json) as Take;
    readout.session = `take loaded (${currentTake.frames.length} ticks)`;
  },
  onSavePreset: () => download('preset.json', JSON.stringify(cloneParams(params), null, 2)),
  onLoadPreset: (json) => {
    applyParams(params, JSON.parse(json) as Params);
    panel.refresh();
  },
});
// The speed map only means something on generated ground (a zone with a field).
const speedMapOf = (t: Terrain, cfg: SlopeConfig): (() => SpeedMap | undefined) | undefined => {
  const field = cfg.field;
  if (!field) return undefined;
  let map: SpeedMap | undefined;
  return () => (map ??= computeSpeedMap(t, params, { width: field.width, length: field.length, ...GEN.speedMap }));
};
const overlays = createOverlays(view.scene, terrain, speedMapOf(terrain, slopeConfig), layout, params);

/**
 * Rebuild the park in place from an edited layout (the park editor's entry to the world).
 * `changed`: where the ground moved — a feature's old and new footprints — so only the
 * terrain mesh there is rebuilt. The heightfield is baked again only when the ground changed.
 */
let builtGround = JSON.stringify(layout.ground);
export function setPark(next: Layout, changed?: readonly Rect[]): void {
  const cfg = toSlopeConfig(next);
  // By value: the editor changes the layout in place.
  const groundNow = JSON.stringify(next.ground);
  const sameGround = groundNow === builtGround;
  builtGround = groundNow;
  layout = next;
  slopeConfig = cfg;
  terrain = createSlope(cfg, sameGround ? terrain.field : undefined);
  view.setPark(cfg, terrain, sameGround ? changed : undefined);
  if (!sameGround) loadScenery();
  trajectory.setPark(cfg, terrain);
  tracks.clear(); // they lay on the old snow
  overlays.setPark(terrain, layout, speedMapOf(terrain, cfg));
}

addParkFolder(panel.pane, layout, seed, overlays, {
  onExport: () => download(`camber-park-${layout.name}${layout.seed !== undefined ? `-${layout.seed}` : ''}.json`, JSON.stringify(layout)),
  onLoadLayout: (json) => {
    try {
      const l = JSON.parse(json) as Layout;
      if (l.version !== 1 || !l.ground || !Array.isArray(l.features)) throw new Error('not a Camber layout');
      localStorage.setItem('camber-layout', json);
      location.search = '?park=file';
    } catch (e) {
      alert(`Couldn't load that layout: ${(e as Error).message}`);
    }
  },
  onOverview: (on) => {
    overview.on = on;
    view.scene.fog = on ? null : sceneFog;
  },
  onTrajectory: (on) => trajectory.setEnabled(on),
});

/**
 * Edit mode (src/editor, docs/park-editor-plan.md): the sim stops, the rider is hidden and the
 * editor's camera and panels take over. Loaded on first use: ?edit=1, the controls sheet's
 * button, then Tab back and forth.
 */
let editor: Editor | undefined;
let editing = false;
async function edit(): Promise<void> {
  if (editing) return;
  leaveFly(false);
  editor ??= (await import('./editor/editor.ts')).createEditor({
    scene: view.scene,
    canvas: view.renderer.domElement,
    params,
    layout: () => layout,
    original: shipped,
    terrain: () => terrain,
    setPark,
    ride,
    overlay: (name) => overlays.show(name),
    download,
  });
  finishRun();
  editing = true;
  view.rider.visible = false;
  spray.object.visible = false;
  tracks.object.visible = false;
  showPanel(false);
  view.scene.fog = null; // the whole park in view
  editor.enter();
}
/** Back to riding: from `from` (ride from here), else from the last start, on the snow as it is now. */
function ride(from?: Spawn): void {
  if (!editing) return;
  editor?.leave();
  editing = false;
  if (paused) togglePause();
  view.rider.visible = true;
  spray.object.visible = true;
  tracks.object.visible = true;
  showPanel(true);
  view.scene.fog = overview.on ? null : sceneFog;
  startFrom(from ?? spawn, true);
}
/**
 * Runs start at `s` from now on — Triangle / Y returns there — seated on the snow as it is
 * now, and a new run begins there. The editor and fly mode both move the start through here;
 * held Circle / B moves it in the sim (winch.ts), and startRun picks that up. `fromEditor`: the
 * winch is put back where the park has it, which is where the editor placed, moved or removed
 * it; from fly mode a winch planted while riding stays where it stands.
 */
function startFrom(s: Spawn, fromEditor = false): void {
  finishRun(); // the run so far keeps the start it was ridden from
  const p = s.position;
  spawn = { ...s, position: { x: p.x, y: terrain.sample(p.x, p.z, createContact()).height + (s.speed ? 0.3 : 1.5), z: p.z } };
  state.spawn = spawnOf({ ...state, spawn });
  if (fromEditor) {
    const w = winchOf(layout).winch;
    state.winchSet = w !== undefined;
    state.winchX = w?.x ?? 0;
    state.winchY = w?.y ?? 0;
    state.winchZ = w?.z ?? 0;
    state.winchSpeed = w?.speed ?? 0;
  }
  restart();
}
function showPanel(on: boolean): void {
  const box = panel.pane.element.parentElement;
  if (box) box.style.display = on ? '' : 'none';
}
addEventListener('keydown', (ev) => {
  const t = ev.target as HTMLElement | null;
  if (ev.key !== 'Tab' || !editor || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'))) return;
  ev.preventDefault();
  if (editing) ride();
  else void edit();
});
if (query.get('edit') === '1') void edit();

function restart(): void {
  finishRun();
  resetRiderState(state);
  copyRiderState(previous, state);
  resetSecondary(secondary);
  copySecondary(secondaryPrevious, secondary);
  chase.snap(interpolateRider(previous, state, 1), params);
  startRun(false);
}

startRun(false);
chase.snap(interpolateRider(previous, state, 1), params);
// No park in the address: the park list is up first, over the default park. Going back rides that.
if (!query.has('park') && !query.has('seed') && !query.has('edit') && !query.has('at')) parkList.toggle();
// Where a frame's time goes, for a slow machine: the sim's ticks and the drawing's JavaScript,
// against the frame interval. Time the two don't account for is the GPU (or the browser).
const cost = { sim: 0, draw: 0, frames: 0, since: performance.now() };
createLoop(
  () => {
    const t = performance.now();
    step();
    cost.sim += performance.now() - t;
  },
  (alpha) => {
    const t = performance.now();
    render(alpha);
    cost.draw += performance.now() - t;
    cost.frames++;
    const span = t - cost.since;
    if (span >= 1000) {
      const n = cost.frames;
      readout.frame = `${Math.round((n * 1000) / span)} fps · ${view.renderer.getPixelRatio().toFixed(2)}× res\nsim ${(cost.sim / n).toFixed(1)} draw ${(cost.draw / n).toFixed(1)} /${(span / n).toFixed(0)}ms`;
      cost.sim = cost.draw = cost.frames = 0;
      cost.since = t;
    }
  },
).start();
