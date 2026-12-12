# Camber — Slow-Spin Style Reference (Ruka clip)

Dec 12, 2026 · Source: Instagram reel (sebby_k_, Ruka), screen recording, 7 s. Times below are
recording time. Stills in `reference/ruka-slow-spin/`.

## What the clip shows

One kicker air: low toeside approach, pop, roughly a 360 (back → front → back to camera; the
camera pans, so the count is a read, not a measurement), front-hand nose grab tweaked until
the board is near vertical, release, land. Airtime on screen is ~4 s, which is too long for the
jump's size: the clip is slowed, probably ~2×. Read rates as ratios, not absolutes.

The style in one line: **the spin comes entirely from the takeoff, the air is spent showing the
grab, and the rotation visibly parks under the tweak and finishes after the release.**

| Time | Phase | What the body does |
| --- | --- | --- |
| 0.0–0.6 | Approach | Very low, chest over the toe edge, hands soft and low by the knees, upper body quiet |
| 0.6–0.9 | Lip | Shoulders already turned; both arms thrown wide, trailing arm high. Arms stay wide ~0.3 s |
| 0.9–1.6 | First half-turn | Knees pulled hard to the chest, compact; ~180° in 0.7 s — the fastest part of the spin |
| 1.6–2.2 | Lay-out | Torso near horizontal, mellow off-axis; free arm out; hand starts toward the board |
| 2.2–3.8 | Grab + tweak | Front hand on the nose tip, held ~1.5 s (~40% of the air). Tweak blooms over ~0.7 s to the board near vertical, base to camera. Only ~90° of rotation in this 1.5 s |
| 3.8–4.4 | Un-tweak, release, spot | Board brought back under *while still held*, then let go late; arms wide, head to the landing; the last ~90° comes back at speed |

![Approach](reference/ruka-slow-spin/01-approach-low-toeside.jpg)
![Lip: arms wide](reference/ruka-slow-spin/02-lip-arms-wide.jpg)
![Compact: knees up](reference/ruka-slow-spin/03-compact-knees-up.jpg)
![Laid out](reference/ruka-slow-spin/04-laid-out.jpg)
![Grab reach](reference/ruka-slow-spin/05-grab-reach.jpg)
![Grab tweaked](reference/ruka-slow-spin/06-grab-tweak.jpg)
![Tweak peak](reference/ruka-slow-spin/07-tweak-peak.jpg)
![Release and spot](reference/ruka-slow-spin/08-release-spot.jpg)

## What camber already does

Most of this is already modelled; the clip says the magnitudes are off, not the mechanics.

- Spin decided at takeoff by wind-up × send (spin model 1); stick only tucks or opens it.
- A tweak slows the spin (`air.extendMultiplier`), and releasing restores the rate at once —
  exactly the park-and-resume in the clip.
- Landing judges the drawn board, so a tweak still out at contact bails. That is what forces
  the early release seen at 3.8.
- Body sequencing: arms → shoulders → hips lead the spin, arms spread at the lip and before
  touchdown, head spots the landing (`secondary.ts`).
- A nose grab exists (`nosegrab` anchor, `grab.nosegrab*`), and tip grabs already don't
  speed the spin up (`air.grabSpinByPlace`, `tipMultiplier` 1.0). That matches the clip.
  It has no tweaked pose of its own, though. Under stick model 2 only mute has one (japan).

## Gaps against the clip

| # | Clip | Camber now | Change |
| --- | --- | --- | --- |
| 1 | Rotation drops to ~⅓–½ under full tweak | `air.extendMultiplier` 0.85 — the tweak barely reads in the spin | Param: 0.85 → ~0.45 |
| 2 | Tweak blooms over ~0.35 s real | `grab.tweakRate` 10/s, near instant | Param: → ~4/s. Keep `grab.tweakRecover` 14 so release stays quick |
| 3 | Board near vertical at peak: nose pulled up to the chest, tail kicked down — mostly pitch | Nose grab tweak is `tweakGain` × its own attitude: `grab.nosegrabPitch` 0.36 → 0.72 rad at full push | New tweaked sibling for the nose grab (see movement section), pitch ~1.3 under the `grab.tweakPitchMax` 1.75 clamp |
| 4 | Knees to chest before the grab | `rig.airCrouch` 0.22 m | Param: → ~0.30 |
| 5 | Arms wide ~0.3 s off the lip | `rig.lipSpreadTime` 0.12 s | Param: → ~0.25 |
| 6 | Opens and spots ~0.5 s before touchdown | `rig.openTime` 0.3 s | Param: → ~0.4 |
| 7 | Free arm straight out at grab entry, low and slack at full tweak | `nosegrab` free arm is "down and in" (`backShoulderSwing` 0.93, `backElbow` 0.42), and nothing changes with tweak | Anchor: free arm out on `nosegrab`; low on the new tweaked sibling |
| 8 | Approach: deep, chest over toe edge, hands by the knees | `rig.carveCrouch` 0.12 m; arms from the loose-body springs | Param: `rig.carveCrouch` → ~0.16; hands-low is a crouch-anchor edit |
| 9 | Torso laid out mid-air, mellow off-axis | No driver | Likely the toe-edge takeoff's tilt, not a separate move — see next section |

Items 1–8 are params and anchor data: no code, no new state, replays of old takes are
unaffected unless the preset is loaded.

## Body movement through the spin and grab

Read from frames every 0.2 s. Mid-air spin rate can't be measured cleanly — the camera
follows and orbits — so this is about order and shape, not numbers.

**Spin (0.9–2.2)**
1. Shoulders are already turned at the lip. The lead arm throws forward and out, the trail arm
   swings across: the arms start the rotation, the legs are still long.
2. ~0.2 s off the lip the **front knee comes up first**, lifting the nose; the back knee
   follows. Fully compact by ~1.6.
3. The lead arm **stays out**, near horizontal — it doesn't wrap in. The spin is carried, not
   pulled tighter.

**Grab (2.2–4.4)**

Stance first: on the approach the rider looks over the left shoulder toward the lip with
their back to camera, so the left foot leads: regular (still 0.75). In the air the left
hand, the front hand, holds the end of the board by the left foot. **It's a nose grab, not
a mute.** The hand is on the tip, past the binding (2.5–3.9).

4. The front knee brings the nose up to the hand; the body doesn't fold down to it.
5. At grab entry the silhouette is an **X**: grab arm down to the nose, free arm straight out
   the other side at shoulder height, head toward the grab.
6. The tweak (2.8–3.6) pulls the nose up toward the chest and shoulder, keeps the front knee
   tucked, and **straightens the back leg**, kicking the tail down. The board goes near
   vertical, mostly pitch: a boned nose grab. As it grows, the free arm drops to the hip,
   low and slack.
7. **Un-tweak before release** (3.8–4.2): the board comes back under the feet with the hand
   still on the nose, ~0.25 s real; then the hand lets go and both arms open for the landing.

![Stance: regular, looking over the left shoulder](reference/ruka-slow-spin/m-stance-regular.jpg)
![Front knee first](reference/ruka-slow-spin/m-front-knee-first.jpg)
![Grab entry: the X](reference/ruka-slow-spin/m-grab-x-shape.jpg)
![Front hand on the nose tip](reference/ruka-slow-spin/m-hand-on-nose-tip.jpg)
![Boned: tail kicked down, back leg long](reference/ruka-slow-spin/m-nose-bone-peak.jpg)
![Un-tweaked, still held](reference/ruka-slow-spin/m-untweaked-still-held.jpg)

**In camber.** Under stick model 2 the grab body is `namedGrabBody(name, tweak)`: the
anchor, blended toward a tweaked sibling where `TWEAKED` names one (`poses.ts`). Only
`mute → japan` exists. The nose grab's board goes to `tweakGain` × its own attitude
(0.36 → 0.72 rad), and its body doesn't move with the tweak at all. So the clip's
movement needs a **boned nose grab sibling**, following the crail and japan pattern:

| Where | Add | Set to |
| --- | --- | --- |
| `poses.ts` `nosegrab` | (edit) | Free arm straight out at shoulder height (`backShoulderOut/Swing`, `backElbow` ~0); head toward the nose |
| `poses.ts` new `noseBone` | anchor; `TWEAKED.nosegrab = 'noseBone'` | Front knee to chest, back leg long (hips toward the nose, `pelvisPitch` up); hand still on the nose tip; free arm low by the hip; head over the nose |
| `grabs.ts` `nosegrab` spot | `tweakedPitch`, `tweakedRoll` | `grab.noseBonePitch` ~1.3, `grab.noseBoneRoll` ~−0.3 (new params, on the panel) |

Three files, all data and one table entry, in the pattern crail and japan already use.
Takes with a recorded nose-grab tweak would replay differently, since the board attitude
changes. Pin them, or start the new pitch at the old `tweakGain` value and raise it in
play.

Steps 1–3 are already in `secondary.ts`: lead arm (`rig.armLead`), lip spread
(`rig.lipSpreadTime`, see item 5), compact air (`rig.airCrouch`). The front knee leading
comes from the pop's nose-up (`popStance`). Check it reads before adding anything.

Step 7 is playable now: with the bumper held, easing the stick back un-tweaks without
letting go. But un-tweak and release share one rate, `grab.tweakRecover` (14/s). The
clip's un-tweak is slower than its release, and `tweakRecover` also sets how forgiving
a late release is (§6), so tuning it for one breaks the other. **Change (sim, one
function plus a param):** split it. `grab.untweakRate` (~7/s) applies while the hand
still holds, and `tweakRecover` applies once it lets go. Set the new param to 14 by
default so recorded takes replay unchanged.

## Toe-edge takeoff

The clip is also a clean toe-edge spin. The rider rides up the kicker on the toe edge, folded
low over it (not the tall toeside carve posture: this is the pop load), and the spin starts
while the board is still on that edge. Arms swing wide at the lip and the board leaves
**tilted on its toe edge**: the base shows at 0.7–1.0. That tilt is what the spin carries
into the mellow off-axis lay-out at 1.6–2.2. Levelling then brings it back flat for the
landing.

![Loading on the toe edge up the ramp](reference/ruka-slow-spin/t-toe-load-on-ramp.jpg)
![Still on the toe edge at the lip](reference/ruka-slow-spin/t-toe-edge-at-lip.jpg)
![Board leaves tilted, spin already going](reference/ruka-slow-spin/t-edge-tilted-exit.jpg)

**Camber now:** the takeoff ignores the edge. `enterAir` builds `spinFrame` flat to the ground
normal (`grounded.ts`, `setFromBasis(…, n, forward)`), so an edged pop leaves exactly like a
flat one. Spin direction and axis come from the sticks alone. Pre-rotation (`preRotateGain`)
already gives the slow, even start the clip shows.

**Change (sim, one file plus params):** on a pop, roll `spinFrame` about the board's length by
`state.edge × air.edgeTakeoffRoll` (new param, rad per rad of edge, default 0 so recorded
takes replay unchanged). Nothing else is needed: the spin about board-up is then naturally
off-axis by that roll, and `levelBoard` / `corkRecover` already bring it round for the
landing. This is truer than a render-only lay-out: toe- and heelside spins come out tilted
opposite ways, and a flat-base pop stays flat. It replaces step 4's render-only spring as the
first thing to try.

Tune `air.edgeTakeoffRoll` against `air.levelRate` (3/s). Too much roll, or too slow a
level, and every carved pop lands on its edge. The landing test (`land.rollClean`) will say
so, which is the point.

Not proposed: making a spin easier or harder by which edge it leaves from. Riders spin both
ways off either edge. The edge changes how the spin looks (its tilt), not whether you can
do it.

## Plan

1. **Preset, not defaults.** Put items 1, 2, 4, 5, 6, 8 in `presets/slow-style.json` so it A/Bs
   against `default.json`. Change defaults only once it wins on the hill.
2. **Boned nose grab** (items 3, 7): `noseBone` anchor and sibling, `nosegrab` free arm, in
   pose mode against the `m-` stills. Check the hand still reaches the tip at full tweak.
3. **Ride it** on a jump with ≥1.5 s real air. The test is the clip's rhythm: fast first
   half-turn, visible park under the tweak, resume after release, land square.
4. **`grab.untweakRate`** (body-movement section, step 7).
5. **Edge-tilted takeoff (item 9).** Add `air.edgeTakeoffRoll` as in the toe-edge section
   and ride a toeside pop with a slow pre-rotated 360. Only if that still lacks the lay-out,
   add a render-only spine-pitch spring in `secondary.ts`.

## What to tune by feel

- `air.extendMultiplier` — the whole style hangs on this. Too low and a tweak becomes a
  brake you can't spin out of; too high and the park doesn't read.
- `grab.tweakRate` vs `grab.tweakRecover` — the bloom should be slower than the release.
- `land.rollClean` with the bigger `tweakRollMax` — a stronger tweak that is still out at
  contact must bail; if it bails when released on time, recover is too slow, not the
  landing too strict.

## What not to take

- The slow-motion. Don't slow the sim or stretch airtime to match the clip.
- A timed "slow-mo spin" curve. The park must come from the tweak the player holds, not
  from a rate profile authored over airtime — that would be a clip (invariant 3) and would
  take the timing out of the player's hands.
