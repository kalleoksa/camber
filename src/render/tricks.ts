import { GRABS as SIM_GRABS } from '../sim/grabs.ts';
import type { Params } from '../sim/params.ts';
import type { Quat } from '../sim/quat.ts';
import { butterAmount } from '../sim/states/grounded.ts';
import type { RiderState } from '../sim/state.ts';
import { ANCHORS } from './poses.ts';

/**
 * Names what the rider did, from sim state, one tick at a time. Read-only: nothing here
 * reaches the sim, so it can't touch determinism, and the same reader runs headless in
 * scripts/notes.ts. No score — names and whether it was landed, nothing else.
 *
 * A shifty held into a small landing, so the board comes down across the travel as a skid,
 * is "… to slash" — as a revert in the landing window is "… to revert".
 *
 * Airs: spin is the board's actual rotation about world up, rounded to 180s; frontside
 * when the chest opens toward the direction of travel (positive about board up riding
 * nose first, negative riding switch). Flips are rotation about the board's width —
 * end over end: back over the tail of travel a wildcat, forward over the nose a tamedog
 * (negative riding regular, positive riding switch). Side flips are about its length: over
 * the heels a barrel roll, over the toes a toeside barrel roll. Between the two — over the
 * tail and toward the heels — is the everyday backflip, or frontflip the other way.
 * The grab is the one held longest, named by the nearest grab pose. A flip with spin is a
 * cork when the spin leads, a rodeo when a backward flip does, a misty when a forward one does.
 *
 * Rails: the slide held longest; across the rail travelling toward the heels is frontside
 * (blind), toward the toes backside. Which end of the board crossed the rail getting on
 * splits a boardslide (nose over) from a lipslide (tail over), and an end slide from its
 * blunt (the board already over the rail). A touch too short to slide is a bonk. A rail
 * isn't named until the rider is back on snow, so the air off it names the spin out
 * ("270 out"), and catching another rail on the way makes a transfer ("… to 50-50").
 * A spin out of 270 or more the other way round from the turn onto the rail is a pretzel.
 */
/** |press| at the pop past which it is named an ollie or nollie. */
const POP_NAMED = 0.3;
/** |edge| at the pop past which a spin against its carve is named for the edge it left off. */
const EDGE_NAMED = 0.2;

export type TrickResult = 'clean' | 'sketchy' | 'tried' | 'done';
export type TrickEvent = { tick: number; name: string; result: TrickResult };

export function describe(e: TrickEvent): string {
  return e.result === 'done' ? e.name : `${e.name} — ${e.result}`;
}

/** Grab poses and the board point their gripping hand goes to, from the anchors. */
const GRABS = ['indy', 'mute', 'melon', 'method', 'stalefish', 'japan', 'nosegrab', 'tailgrab'].flatMap((name) => {
  const a = ANCHORS[name];
  if (!a) return [];
  const front = a.frontGrip > a.backGrip;
  return [{ name, edge: front ? a.frontHandEdge : a.backHandEdge, t: front ? a.frontHandT : a.backHandT }];
});

/** Display names for the sim's grab table (GRABS in sim/grabs.ts). */
const GRAB_LABELS = SIM_GRABS.map((g) => g.name.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`));

function nearestGrab(edge: number, t: number): string {
  let best = '';
  let dist = Infinity;
  for (const g of GRABS) {
    const d = ((edge - g.edge) / 2) ** 2 + (t - g.t) ** 2;
    if (d < dist) {
      dist = d;
      best = g.name;
    }
  }
  return best;
}

type RailKind = '50-50' | 'nose press' | 'tail press' | 'boardslide' | 'lipslide' | 'noseslide' | 'tailslide' | 'nose blunt' | 'blunt';

const MIN_AIR = 0.35; // s — shorter than this with nothing done is a hop, not a trick
const MIN_RAIL = 0.25; // s on a rail before it counts
const MIN_WALL = 0.3; // s on a wall before it counts
const MIN_GRAB = 0.12; // s of hold before a grab counts
const BUTTER_ON = 0.2; // butter amount (0..1) that counts as up on an end
const BUTTER_GAP = 0.15; // s off an end before the butter is over
const MIN_BUTTER = (135 * Math.PI) / 180; // rad of pivot before it is a butter 180

export type TrickReader = {
  /** Call after each sim tick. Returns a trick the moment one finishes. */
  step(state: RiderState, dt: number, params: Params): TrickEvent | null;
  reset(): void;
};

export function createTrickReader(): TrickReader {
  let prevMode = '';
  const prevQ: Quat = { x: 0, y: 0, z: 0, w: 1 };
  // Air.
  let airTime = 0;
  let spin = 0; // rad about world up, signed
  let flip = 0; // rad about the board's width, signed
  let roll = 0; // rad about the board's length, + head over the toes
  let yaw = 0; // rad about board up — the spin as the board feels it
  let switchAtTakeoff = false;
  let popLead = 0; // the press the pop went off, + the leading end (nollie), − the trailing end (ollie)
  let popEdge = 0; // the edge a pop off the snow left from, − heel, + toe; 0 off anything else
  const grabTime = new Map<string, number>();
  let maxTweak = 0;
  // Rail.
  let railTime = 0;
  const railTally = new Map<string, number>();
  let railSwitch = false;
  const entryV = { x: 0, z: 0 }; // velocity on the last tick before the rail, for `crossing`
  let pendingRail = ''; // a rail trick ridden off into the air: named when the air ends
  let airShifty = 0; // the shifty as last seen in the air: the rail zeroes it on the catch
  let onTurn = 0; // rad the board turned in the air getting onto the rail (spin + shifty), signed as `spin`
  // Butter: rotation about up while on an end of the board, on the snow.
  let butterSpin = 0;
  let butterOff = 0;
  let butterOn = false;
  let butterSwitch = false;
  let butterNose = true;
  // Wall.
  let wallTime = 0;
  let pendingOn = ''; // an air that landed on a rail: its name prefixes the rail trick
  let pendingLand = ''; // an air landed on snow, waiting out the landing window (revert, save)
  let slashed = false; // that air came down as a slash: the board further across than a clean landing allows

  function startAir(state: RiderState): void {
    airTime = 0;
    spin = 0;
    flip = 0;
    roll = 0;
    yaw = 0;
    switchAtTakeoff = state.switchRide;
    // popStance is board frame; riding switch the tail leads.
    popLead = state.switchRide ? -state.popStance : state.popStance;
    popEdge = prevMode === 'grounded' ? state.popEdge : 0;
    grabTime.clear();
    maxTweak = 0;
  }

  function airName(): string {
    // A side flip's axis runs along the board, tipped by the lip's pitch, so turning about it
    // sweeps world up round without the board spinning at all: read its spin about board up.
    const sideFlip = Math.abs(roll) > Math.abs(flip);
    const spinDeg = (Math.abs(sideFlip ? yaw : spin) * 180) / Math.PI;
    const turns = spinDeg >= 120 ? Math.round(spinDeg / 180) * 180 : 0;
    // The flip is whichever of nose/tail and side turned further; a diagonal is named by it.
    const sideLed = sideFlip;
    const over = sideLed ? roll : flip;
    // Off the pure axes by more than ~20° it's the diagonal: a backflip or frontflip, by
    // which way over the nose/tail it went. Its axis sits between the two, so the flip is
    // the whole angle about it, not the leading part — a 45° double would count as a single.
    const diagonal = Math.min(Math.abs(roll), Math.abs(flip)) > Math.max(Math.abs(roll), Math.abs(flip)) * 0.36;
    const turned = diagonal ? Math.hypot(roll, flip) : Math.abs(over);
    const flips = Math.round(turned / (2 * Math.PI) + 0.08);
    // Riding switch the tail leads, so a wildcat is the other way about the board's width.
    // A side flip is named by the body, so switch doesn't change it.
    const back = sideLed ? roll < 0 : (flip < 0) !== switchAtTakeoff;
    const backward = (flip < 0) !== switchAtTakeoff;
    const flipName = diagonal ? (backward ? 'backflip' : 'frontflip') : sideLed ? (back ? 'barrel roll' : 'toeside barrel roll') : back ? 'wildcat' : 'tamedog';
    const side = ((sideFlip ? yaw : spin) > 0) !== switchAtTakeoff ? 'fs' : 'bs';
    const parts: string[] = [];
    if (switchAtTakeoff) parts.push('switch');
    const times = flips > 1 ? `${flips === 2 ? 'double' : 'triple'} ` : '';
    if (flips > 0 && turns >= 180) {
      // Off axis: the larger rotation leads. Spin-led is a cork whichever way the flip goes;
      // flip-led is a rodeo off a backward flip, a misty off a forward one.
      const kind = Math.abs(sideFlip ? yaw : spin) >= turned ? 'cork' : (diagonal ? backward : back) ? 'rodeo' : 'misty';
      parts.push(`${side} ${times}${kind} ${turns}`);
    } else if (flips > 0) parts.push(`${times}${flipName}`);
    else if (turns > 0) parts.push(`${side} ${turns}`);
    // A spin goes the way its edge carves — frontside off the heels, backside off the toes —
    // so that goes unsaid; a flat spin thrown against the carve is named for the edge, as riders
    // do. (Off axis the edge is already in the name: it is what tilts a cork into a rodeo or misty.)
    if (turns > 0 && flips === 0 && Math.abs(popEdge) > EDGE_NAMED && (side === 'fs') === popEdge > 0) parts.push(popEdge > 0 ? 'off the toes' : 'off the heels');
    let grab = '';
    let held = MIN_GRAB;
    for (const [name, time] of grabTime) {
      if (time > held) {
        held = time;
        grab = name;
      }
    }
    // A mute shoved out all the way is a japan, its own name rather than "tweaked mute"; an
    // indy shoved out is the nosebone.
    if (grab) parts.push(maxTweak > 0.6 ? (grab === 'mute' ? 'japan' : grab === 'indy' ? 'indy nosebone' : `tweaked ${grab}`) : grab);
    // Off the leading end it's a nollie, named on everything; off the trailing end an ollie,
    // the default, named only when there's nothing else to call it.
    const pop = popLead > POP_NAMED ? 'nollie' : popLead < -POP_NAMED ? 'ollie' : '';
    if (parts.length === 0 || (parts.length === 1 && switchAtTakeoff)) {
      if (pop) return `${switchAtTakeoff ? 'switch ' : ''}${pop}`;
      return airTime > 0.8 ? `${switchAtTakeoff ? 'switch ' : ''}straight air` : '';
    }
    if (pop === 'nollie') parts.splice(switchAtTakeoff ? 1 : 0, 0, 'nollie');
    return parts.join(' ');
  }

  function railName(): string {
    if (railTime < MIN_RAIL) return 'bonk';
    let kind = '';
    let most = 0;
    for (const [k, time] of railTally) {
      if (time > most) {
        most = time;
        kind = k;
      }
    }
    return `${railSwitch ? 'switch ' : ''}${kind}`;
  }

  /** The air off a rail, as a spin out: nearest 90°, since a slide leaves the board across. */
  function spinOut(): string {
    const deg = (Math.abs(spin) * 180) / Math.PI;
    if (deg < 60) return '';
    const out = Math.round(deg / 90) * 90;
    // Turned onto the rail one way (a quarter turn or so, at least) and off it the other.
    const pretzel = out >= 270 && Math.abs(onTurn) > 0.6 && onTurn * spin < 0;
    return `${pretzel ? 'pretzel ' : ''}${out} out`;
  }

  return {
    reset() {
      prevMode = '';
      pendingLand = '';
      slashed = false;
      butterOn = false;
      pendingOn = '';
      pendingRail = '';
      railTally.clear();
      grabTime.clear();
    },

    step(state, dt, params) {
      const mode = state.mode;
      const q = state.spinFrame;
      let event: TrickEvent | null = null;

      // A butter: up on the nose or tail and pivoting. Named once off the end (or off the
      // snow) if it came round 180 or more; fs/bs as for an air.
      const v = state.velocity;
      const up = mode === 'grounded' ? butterAmount(state.stance, Math.hypot(v.x, v.y, v.z), params) > BUTTER_ON : false;
      if (up) {
        if (!butterOn) {
          butterOn = true;
          butterSpin = 0;
          butterSwitch = state.switchRide;
          butterNose = state.stance > 0;
        }
        butterOff = 0;
        // World-up rotation this tick, as for the air below.
        butterSpin += 2 * (q.w * -prevQ.y - q.x * -prevQ.z + q.y * prevQ.w + q.z * -prevQ.x) * (q.w * prevQ.w + q.x * prevQ.x + q.y * prevQ.y + q.z * prevQ.z < 0 ? -1 : 1);
      } else if (butterOn) {
        butterOff += dt;
        if (butterOff > BUTTER_GAP || mode !== 'grounded') {
          butterOn = false;
          if (Math.abs(butterSpin) >= MIN_BUTTER) {
            const turns = Math.round((Math.abs(butterSpin) * 180) / Math.PI / 180) * 180;
            const side = (butterSpin > 0) !== butterSwitch ? 'fs' : 'bs';
            const name = `${butterSwitch ? 'switch ' : ''}${side} ${butterNose ? 'nose' : 'tail'} butter ${turns}`;
            event = { tick: state.tick, name, result: mode === 'bailed' ? 'tried' : 'done' };
          }
        }
      }

      if (mode === 'airborne') {
        if (prevMode !== 'airborne') startAir(state);
        // Off a rail the rider's frame can go back to where the body faces in one tick
        // (`rail.twistOut`): the board did not turn, so that tick is not spin.
        if (prevMode === 'railed') {
          prevQ.x = q.x;
          prevQ.y = q.y;
          prevQ.z = q.z;
          prevQ.w = q.w;
        }
        airTime += dt;
        // Rotation this tick, dq = q · prev⁻¹ in world frame for the spin, and
        // prev⁻¹ · q in board frame for the flip.
        const ix = -prevQ.x;
        const iy = -prevQ.y;
        const iz = -prevQ.z;
        const iw = prevQ.w;
        const wy = q.w * iy - q.x * iz + q.y * iw + q.z * ix;
        const ww = q.w * iw - q.x * ix - q.y * iy - q.z * iz;
        const lx = iw * q.x + ix * q.w + iy * q.z - iz * q.y;
        const lz = iw * q.z + iz * q.w + ix * q.y - iy * q.x;
        const ly = iw * q.y + iy * q.w + iz * q.x - ix * q.z;
        const lw = iw * q.w - ix * q.x - iy * q.y - iz * q.z;
        const sw = ww < 0 ? -1 : 1; // shortest way round
        const sl = lw < 0 ? -1 : 1;
        spin += 2 * sw * wy; // small-angle: angle·axis ≈ 2·vector part
        flip += 2 * sl * lx;
        roll += 2 * sl * lz;
        yaw += 2 * sl * ly;
        airShifty = state.shifty;
        if (state.grip > 0.8) {
          // Stick model 2 names its grab outright; before it, the nearest pose to the hand.
          const name = state.grabId >= 0 ? (GRAB_LABELS[state.grabId] ?? '') : nearestGrab(state.grabEdge, state.grabT);
          grabTime.set(name, (grabTime.get(name) ?? 0) + dt);
          if (state.tweak > maxTweak) maxTweak = state.tweak;
        }
      } else if (prevMode === 'airborne') {
        const name = airName();
        if (pendingRail) {
          // Off a rail: onto another is a transfer, onto snow names the spin out.
          if (mode === 'railed') {
            const on = name && name !== 'straight air' ? ` ${name} on` : '';
            pendingOn = `${pendingRail} to${on}`;
          } else {
            const out = spinOut();
            const result: TrickResult =
              mode === 'bailed' ? 'tried' : state.landing === 'clean' ? 'clean' : state.landing === 'sketchy' ? 'sketchy' : 'done';
            event = { tick: state.tick, name: out ? `${pendingRail} ${out}` : pendingRail, result };
          }
          pendingRail = '';
        } else if (mode === 'railed') pendingOn = name && name !== 'straight air' ? `${name} on` : '';
        else if (name || mode === 'bailed' || (state.slash && Math.abs(state.skidOffset) > params.land.clean)) {
          // A slash (`land.slashAir`): the shifty the landing took, read here as the skid's
          // swing at touchdown, before the stick eases it. Names a hop with nothing else in it.
          slashed = mode !== 'bailed' && state.slash && Math.abs(state.skidOffset) > params.land.clean;
          if (airTime >= MIN_AIR || name || slashed) {
            // Named once the landing window is over, so a revert or a save shows in it.
            if (mode === 'bailed') event = { tick: state.tick, name: name || 'air', result: 'tried' };
            else pendingLand = name || (slashed ? 'slash' : 'air');
          }
        }
      }

      if (pendingLand && !event && (state.absorb <= 0 || (mode !== 'grounded' && mode !== 'walled'))) {
        const result: TrickResult =
          mode === 'bailed' ? 'tried' : state.landing === 'clean' ? 'clean' : state.landing === 'sketchy' ? 'sketchy' : 'done';
        // Still a slash when the window closes: a flick there made it a revert or a save instead.
        const to = state.reverted ? ' to revert' : slashed && state.slash && pendingLand !== 'slash' ? ' to slash' : '';
        event = { tick: state.tick, name: `${pendingLand}${to}`, result };
        pendingLand = '';
        slashed = false;
      }

      if (mode === 'railed') {
        if (prevMode !== 'railed') {
          railTime = 0;
          railTally.clear();
          railSwitch = state.switchRide;
          onTurn = prevMode === 'airborne' ? spin + airShifty : 0;
        }
        railTime += dt;
        const across = Math.abs(Math.sin(state.slide));
        const c = state.railContact;
        const end = c > 0.3 ? 'nose' : c < -0.3 ? 'tail' : '';
        let kind: RailKind | '' = '';
        if (across < 0.35) kind = end === 'nose' ? 'nose press' : end === 'tail' ? 'tail press' : '50-50';
        else if (across > 0.7) {
          // Which end points the way you were crossing: that end went over the rail first.
          // Nose over is a boardslide, tail over a lipslide; on an end, the end that reached
          // the rail is a nose/tailslide, the board already past it is the blunt.
          // On the rail you travel along it, so the velocity is its line; the velocity frozen
          // just before the catch says which way across it you were moving. Too square to the
          // line to tell either: call it nose over.
          const v = state.velocity;
          const along = Math.hypot(v.x, v.z);
          const cross = along > 1e-6 ? (v.x * entryV.z - v.z * entryV.x) / along : 0;
          const crossing = Math.abs(cross) < 0.3 ? 0 : Math.sign(cross);
          const noseSide = along > 1e-6 ? Math.sign(v.x * Math.cos(state.heading) - v.z * Math.sin(state.heading)) : 0;
          const noseOver = crossing === 0 || noseSide === 0 || noseSide === crossing;
          // Weight on an end: how far along the board the rail sits names it — under a foot a
          // blunt (nose blunt under the front foot), out at a tip a noseslide or tailslide.
          // Which end crossed first only splits a centred slide: boardslide or lipslide.
          const r = params.rig;
          const reach = Math.abs(c);
          if (reach < r.slideEndMin) kind = noseOver ? 'boardslide' : 'lipslide';
          else if (reach < (r.bluntContact + r.slideContact) / 2) kind = c > 0 ? 'nose blunt' : 'blunt';
          else kind = c > 0 ? 'noseslide' : 'tailslide';
        }
        if (kind) {
          // Across the rail: travelling toward the heels is frontside (your convention).
          const side = across > 0.7 ? (Math.sin(state.slide) > 0 ? 'fs ' : 'bs ') : '';
          const key = side + kind;
          railTally.set(key, (railTally.get(key) ?? 0) + dt);
        }
      } else if (prevMode === 'railed') {
        const name = pendingOn ? `${pendingOn} ${railName()}` : railName();
        // Off into the air (the usual way off a rail): wait for the landing to name the
        // spin out and judge it. Straight onto snow or down: name it now.
        if (mode === 'airborne') pendingRail = name;
        else event = { tick: state.tick, name, result: mode === 'bailed' ? 'tried' : 'done' };
        pendingOn = '';
      }

      if (mode === 'walled') {
        if (prevMode !== 'walled') wallTime = 0;
        wallTime += dt;
      } else if (prevMode === 'walled' && wallTime >= MIN_WALL && !event) {
        event = { tick: state.tick, name: 'wallride', result: mode === 'bailed' ? 'tried' : 'done' };
      }

      if (mode !== 'railed') {
        entryV.x = state.velocity.x;
        entryV.z = state.velocity.z;
      }
      prevMode = mode;
      prevQ.x = q.x;
      prevQ.y = q.y;
      prevQ.z = q.z;
      prevQ.w = q.w;
      return event;
    },
  };
}
