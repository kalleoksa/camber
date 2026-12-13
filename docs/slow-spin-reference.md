# Camber — Slow-Spin Style Reference (Ruka clip)

Dec 12, 2026 · Source: Instagram reel (sebby_k_, Ruka), screen recording, 7 s. Times below are
recording time. Stills in `reference/ruka-slow-spin/`.

## What the clip shows

**Trick: frontside 720 tail grab, off the toe edge.** The rider is goofy or riding switch;
the left foot is the back foot. One kicker air: low toeside approach, pop, a frontside 720
(finishing blind; the camera follows and orbits, so turns can't be counted off the frames),
back-hand tail grab tweaked until
the board is near vertical, release, land. Airtime on screen is ~4 s, which is too long for the
jump's size: the clip is slowed, probably ~2×. Read rates as ratios, not absolutes.

The style in one line: **the spin comes entirely from the takeoff, the air is spent showing the
grab: two turns go round under a held, tweaked tail grab, and the spin reads slower while the
board is boned and picks up again after the release.**

| Time | Phase | What the body does |
| --- | --- | --- |
| 0.0–0.6 | Approach | Very low, chest over the toe edge, hands soft and low by the knees, upper body quiet |
| 0.6–0.9 | Lip | Shoulders already turned; both arms thrown wide, trailing arm high. Arms stay wide ~0.3 s |
| 0.9–1.6 | First half-turn | Knees pulled hard to the chest, compact; ~180° in 0.7 s — the fastest part of the spin |
| 1.6–2.2 | Lay-out | Torso near horizontal, mellow off-axis; free arm out; hand starts toward the board |
| 2.2–3.8 | Grab + tweak | Back hand on the tail tip, held ~1.5 s (~40% of the air). Tweak blooms over ~0.7 s to the board near vertical, base to camera. The spin keeps going but reads slower |
| 3.8–4.4 | Un-tweak, release, spot | Board brought back under *while still held*, then let go late; arms wide, head to the landing; the spin picks back up for the last part |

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
- A tail grab exists (`tailgrab` anchor, `grab.tailgrab*`), and tip grabs already don't
  speed the spin up (`air.grabSpinByPlace`, `tipMultiplier` 1.0). That matches the clip.
  It has no tweaked pose of its own, though. Under stick model 2 only mute has one (japan).

## Gaps against the clip

| # | Clip | Camber now | Change |
| --- | --- | --- | --- |
| 1 | Spin reads slower under full tweak, but a 720 still finishes | `air.extendMultiplier` 0.85 — the tweak barely reads in the spin | Param: 0.85 → ~0.6. See the rate budget below before going lower |
| 2 | Tweak blooms over ~0.35 s real | `grab.tweakRate` 10/s, near instant | Param: → ~4/s. Keep `grab.tweakRecover` 14 so release stays quick |
| 3 | Board near vertical at peak: tail pulled up to the hip, nose kicked down — mostly pitch | Tail grab tweak is `tweakGain` × its own attitude: `grab.tailgrabPitch` −0.55 → −1.1 rad at full push. Close; the body doesn't follow | New tweaked sibling for the tail grab (see movement section), pitch ~−1.3 under the `grab.tweakPitchMax` 1.75 clamp |
| 4 | Knees to chest before the grab | `rig.airCrouch` 0.22 m | Param: → ~0.30 |
| 5 | Arms wide ~0.3 s off the lip | `rig.lipSpreadTime` 0.12 s | Param: → ~0.25 |
| 6 | Opens and spots ~0.5 s before touchdown | `rig.openTime` 0.3 s | Param: → ~0.4 |
| 7 | Free (front) arm straight out at grab entry, low and slack at full tweak | `tailgrab` front arm is bent (`frontElbow` 1.07), and nothing changes with tweak | Anchor: front arm straight out on `tailgrab`; low on the new tweaked sibling |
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
2. ~0.2 s off the lip the **back knee comes up first**, lifting the tail toward the hand
   that will take it; the front knee follows. Fully compact by ~1.6.
3. The lead arm **stays out**, near horizontal — it doesn't wrap in. The spin is carried, not
   pulled tighter.

**Grab (2.2–4.4)**

**A tail grab.** The rider's left hand, the back hand, holds the very tip of the board at the
left-foot (back-foot) end, past the binding (2.5–3.9).

The tail grab sits naturally in a frontside spin: the back hand reaches the tail as the back
shoulder comes round, so the grab rides the rotation instead of stopping it to get there.

4. The back knee brings the tail up to the hand; the body doesn't fold down to it.
5. At grab entry the silhouette is an **X**: back arm down to the tail, front arm straight
   out the other side at shoulder height, head toward the grab.
6. The tweak (2.8–3.6) pulls the tail up toward the hip, keeps the back knee tucked, and
   **straightens the front leg**, kicking the nose down. The board goes near vertical,
   mostly pitch: a boned tail grab. As it grows, the free arm drops to the hip, low and
   slack.
7. **Un-tweak before release** (3.8–4.2): the board comes back under the feet with the hand
   still on the tail, ~0.25 s real; then the hand lets go and both arms open for the landing.

![Back knee first](reference/ruka-slow-spin/m-back-knee-first.jpg)
![Grab entry: the X](reference/ruka-slow-spin/m-grab-x-shape.jpg)
![Back hand on the tail tip](reference/ruka-slow-spin/m-hand-on-tail-tip.jpg)
![Boned: nose kicked down, front leg long](reference/ruka-slow-spin/m-tail-bone-peak.jpg)
![Un-tweaked, still held](reference/ruka-slow-spin/m-untweaked-still-held.jpg)

**In camber.** Under stick model 2 the grab body is `namedGrabBody(name, tweak)`: the
anchor, blended toward a tweaked sibling where `TWEAKED` names one (`poses.ts`). Only
`mute → japan` exists. The tail grab's board goes to `tweakGain` × its own attitude
(−0.55 → −1.1 rad, already close to the clip), but its body doesn't move with the tweak.
So the clip's movement needs a **boned tail grab sibling**, following the crail and japan
pattern:

| Where | Add | Set to |
| --- | --- | --- |
| `poses.ts` `tailgrab` | (edit) | Front arm straight out at shoulder height (`frontElbow` 1.07 → ~0, `frontShoulderOut/Swing`); head toward the tail |
| `poses.ts` new `tailBone` | anchor; `TWEAKED.tailgrab = 'tailBone'` | Back knee to chest, front leg long (hips toward the tail); hand still on the tail tip; front arm low by the hip; head over the tail |
| `grabs.ts` `tailgrab` spot | `tweakedPitch`, `tweakedRoll` | `grab.tailBonePitch` ~−1.3, `grab.tailBoneRoll` −0.4 (new params, on the panel) |

Three files, all data and one table entry, in the pattern crail and japan already use.
Start them at −1.1 and −0.4, today's full-push values, so recorded tail-grab tweaks keep
their board attitude; only the body changes. Raise it in play.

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

## Frontside 720 in camber

What camber already does for this trick, from `secondary.ts`:
- `rig.spinLook`: a frontside spin lands with the head over the tail's shoulder, and a fs 720
  lands blind, looking uphill. That is the clip's finish (4.1–4.6), held `rig.landLookHold`
  past touchdown.
- Body sequencing leads in the spin's direction: arms, then shoulders, then hips.
- Goofy or switch doesn't change the build. Grabs are in the rider's frame: back hand,
  back-foot end. Under stick model 2 the bumper picks the hand and nothing mirrors when
  riding switch.

**Rate budget.** Two turns are 12.6 rad. At full send (`air.spinTakeoff` 9 rad/s), with the
tweak held for 40% of the air at `extendMultiplier` m, the rotation available, in rad, is
9 × airtime × (0.6 + 0.4m):

| Real airtime | m = 0.85 | m = 0.6 | m = 0.45 |
| --- | --- | --- | --- |
| 1.5 s | 12.6, just a 720 | 11.3, short | 10.5, short |
| 2.0 s | 16.9 | 15.1 | 14.0 |

So a boned 720 needs about 2 s of real air, a big kicker, or the tweak costs the landing.
That is the right wager, but tune `extendMultiplier` on the jump the trick belongs to.

To check when riding it: the head should stay over the tail shoulder from about the release
on, not swing to the riding look before touchdown.

## Toe-edge takeoff

The clip is also a clean frontside spin off the toe edge. The rider rides up the kicker on the toe edge, folded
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

## Plan — built

All new behaviour has a before-value in `recorder.ts` `BEFORE_PARAM`, so every recorded take
replays unchanged (`npm run determinism`: 15/15).

| What | Where | Default |
| --- | --- | --- |
| Slow-style preset (items 1, 4, 6): spin under the tweak, compact air, early open. Partial: load it on top, reload the page to go back | `presets/slow-style.json` | — |
| Boned tail grab: `tailBone` pose, tailgrab's tweaked sibling (stick model 2) | `poses.ts` `TWEAKED`, `grabs.ts` | — |
| Its board at full push | `grab.tailBone` (on/off), `grab.tailBonePitch`, `grab.tailBoneRoll` | 1, −1.3, −0.4 |
| Tail grab's free arm straight out at shoulder height | `poses.ts` `tailgrab` | — |
| Un-tweak while still holding, slower than the release | `grab.untweakRate` | 7/s (0 = `tweakRecover`) |
| Board leaves the snow tilted on its edge, in the sim, so the spin turns about the tilted board. While it is on, render's `rig.takeoffLean` is skipped (it would draw the same bank twice) | `air.edgeTakeoffRoll` | 0.55 rad per unit edge (= `rig.edgeRoll`) |

Already on `main` when this merged, so not duplicated here: the wind-up keeps the edge (`air.windSteer` 0.6, the send flick held by `air.sendHold`), slower tweak (`grab.tweakRate` 4.5, item 2), `rig.carveCrouch` 0.2 (item 8), the arms coming up off the lip (`rig.popArms`, item 5).

Checks: pose gate passes all 9 grabs, held and along the crouch → grab path. The tailgrab →
tailBone tweak path peaks at 0.99 reach. Outfit clip: tailBone 2.6 cm hip, 0.4 cm below deck
(`hipX` 0.2; at 0.1 the straight front leg cut 4 cm through the deck).

Probe, toe-edge counter-rotated (frontside) spins on the test slope, roll 0 → 0.55: the board
leaves 16–20° on its toe edge instead of flat, is levelled to under 2° by touchdown, and every
landing result is the same.

Not built: the render-only lay-out spring (item 9). Ride the edge tilt first.

**Next: ride it** on a jump with ~2 s of real air (rate budget above). The test is the clip's
rhythm: fast first half-turn, slower under the tweak, picks up after the release, lands blind
and square.

## What to tune by feel

- `air.extendMultiplier` — the whole style hangs on this. Too low and a tweak becomes a
  brake you can't spin out of; too high and the slow-down doesn't read.
- `grab.tweakRate` vs `grab.tweakRecover` — the bloom should be slower than the release.
- `grab.tailBonePitch` with `land.rollClean`: a boned tail still out at contact must bail;
  if it bails when un-tweaked on time, `untweakRate` is too slow, not the landing too strict.
- `air.edgeTakeoffRoll` sets how far the tilt goes; 0 gives back `main`'s render-only
  `rig.takeoffLean` (banked for 0.35 s, then level). Compare the two on the same jump.

## What not to take

- The slow-motion. Don't slow the sim or stretch airtime to match the clip.
- A timed "slow-mo spin" curve. The slow-down must come from the tweak the player holds, not
  from a rate profile authored over airtime — that would be a clip (invariant 3) and would
  take the timing out of the player's hands.

## Backside 1620 tail grab off the toes — body movement (Stubai, drone, slowed)

A second toe-edge reference: the board does what camber already does (backside off the
toes, carving into the spin); the body is what was missing. Times are clip time from the lip;
after takeoff the footage is slowed, so they are order, not duration.

| t | Board | Body |
|---|---|---|
| −1.1 … −0.6 | Straight at the kicker | Quiet, upright, arms low |
| −0.4 | Rolls onto the toe edge up the kicker | Arms open to a wide T: the backside wind-up opens the chest |
| −0.3 … −0.2 | Toe edge set, spray off the tail | Shoulder line tips over the toe edge: heel-side arm high, toe-side arm low; back stacked over the board |
| −0.1 … 0 | Still on the lip, still on the toes | Shoulders and head well into the spin ahead of the board |
| +0.05 | Leaves banked on the toe edge | Lead arm thrown overhead, board follows — the tilted throw that corks it |
| +0.1 … +0.3 | Lifting | Knees straight up, back hand to the tail, free arm out |

**Built: shoulder tilt and lead arm** (render only, `secondary.ts` → `scene.ts`). Which side is
up: on snow the edge × the wind-up (`rig.leadArmEdge` for full), in the air the spin axis's
tilt off board up, so a flat spin lets go within ~0.3 s and a cork keeps it. The chest leans
toward the low side (`rig.shoulderTilt`), the free arm on the high side lifts (`rig.leadArm`),
the other drops half that, eased at `rig.leadArmRate`. Which arm is high follows the chest's
yaw off the board, so the more the shoulders are wound or opened, the more it reads.

Tune by feel: `rig.leadArm` (1.4) for how far the arm goes — overhead needs about 2.2 from
a riding arm; `rig.counterRotation` (0.6) also sets it, since a chest wound only 34° points its
arms mostly along the board. `rig.leadArmEdge` (0.35) lower if the tilt only shows on a
hard edge. Both `shoulderTilt` and `leadArm` at 0 is the old drawing.

## Indy nosebone, boned melon, stalefish and method — tweaked siblings (eight clips, Dec 13, 2026)

Screen recordings of eight reels, slowed in places, so order and shape rather than durations.
No stills kept.

| Clip | What it shows |
|---|---|
| Backside 540 indy (follow cam) | The plain indy: both knees up evenly, board level under the body, back hand on the toe edge between the feet, free arm thrown high. Held through most of the spin |
| Backside 720 indy (backcountry) | The same plain indy, held for the whole 720 (about 2 s of slowed air); free arm out and up, then overhead |
| Frontside 720 indy nosebone, off the toes | The tweak: front leg straight, nose pushed down and away (board about 40° to an upright torso), back knee tucked up to the hand, free arm straight overhead |
| Backside 540 stalefish ×3 (the yellow-shirt one the most tweaked, three angles) | Held with the board nose up in front of the rider: hips over the tail, back knee tucked by the grabbing hand on the heel edge, front leg the longer one, free hand up. The side-on clips show the board 45–55° to an upright torso. More tweaked, the legs push further out and the body opens |
| Method breakdown (one air, frozen at the tweak) | Front hand on the heel edge by the front foot, then the back leg kicked out straight, base turned right out, body arched, free arm straight up in line with the torso |
| Frontside 720 melon (two angles) | Grab made compact and level, then boned: front leg long, nose down and away, heel edge lifted so the base turns out, body sat back behind the board, free arm straight out. Held about 1.2 s |

**Built**, in the pattern japan and the tail bone use (stick model 2): full push on indy is the
`indyNosebone` pose, on melon `melonBone`, on stalefish `stalefishBone` and on method `methodBone`
(`poses.ts` `TWEAKED`), each with its own board attitude in the sim (`grab.<pose>Pitch`/`Roll`,
switched by `grab.indyNosebone` / `melonBone` / `stalefishBone` / `methodBone`, 0 in `BEFORE_PARAM`). An indy pushed past
0.6 is named "indy nosebone". Hips, lean and yaw of the four poses were found by search on the
grab-path page, in pose mode and held in play: hand reach 0.97–0.98, overlaps 0.5–2 cm, trousers
clear of the deck.

The melon's bone is nose down, the opposite way from the method's nose up, so the two stay
apart. The stalefish's and the method's are nose up, the nosebone's nose down.

**The stalefish, after three tries.** The plain stalefish is the authored compact tuck, like
the mute's with the other hand on the other edge; the one change is the board a little nose up
like the mute's (`grab.stalefishPitch` 0.3, was −0.18). The tweak (`grab.stalefishBonePitch` 0.65)
moves the hips back over the tail and brings the board up nose first in front of the rider, as
far as the untweaked fs 720 reference already holds it. Rejected on the way: a tweak with the
back leg straight and the hips past the front foot (not a shape legs make), then a plain and a
tweak that both sat back with the nose well up and a leg pushed out (too much tweak in both).
Pelvis roll, the hips' place and the knees' line are limited in the search for it and the method.

**Not changed:** the other plain anchors. The plain indy's free arm is lower in the anchor than
in its two clips; left as authored.

Tune by feel: `grab.indyNosebonePitch` (−0.78), `grab.melonBonePitch` (−0.63) and
`grab.stalefishBonePitch` (0.65) and `grab.methodBonePitch` (0.87) for how far the board goes; the poses themselves in pose mode.
