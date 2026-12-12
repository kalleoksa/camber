# Rail lock — plan (2026-12-10)

Rails and boxes take the rider today: a rail catches from 35 cm away, puts the board on its
centre line and carries it to the end. This plan makes a rail a narrow strip of ground the rider
lands on, and makes "locked" something the rider earns by how the board sits. Planned in
conversation; no code yet. Nothing here has been ridden on a pad, so every "feels" is still owed.

Rails and boxes first. Built walls (`walled.ts`) hold the rider the same way and get the same
idea in a later plan (§9).

---

## Status (2026-12-10)

**Built: step 1 (the honest touch) and step 3 (the lock).** Step 3 came before step 2 because
the first ride's complaint was falling too easily along the rail in a boardslide, which is the
lock's job. The lock has not been ridden on a pad.

**Step 1.** `rail.lockModel` 1 (0 in `BEFORE_PARAM`): `tryTouch` in `sim/states/railed.ts`
replaces the catch, and the board keeps `railX` / `railXVel` across the rail's top.
Params: `rail.reach` 0.05, `rail.boardHalfWidth` 0.125, `rail.touchBand` 0.15,
`rail.touchSettle` 0.3, `rail.crossFriction` 3.0.

**Step 3.** In `stepTrick`, lock model only: the three reads of §3.3 against `rail.lockAngle`
0.35 (20°), `rail.lockPlace` 0.3, `rail.lockLean` 0.4, coming back in at `rail.relock` 0.8.
Locked (`state.railLock`), the lean settles at `rail.lockSettle` 16 / `rail.lockDamping` 0.7
and `rail.slidePull` is off; slipping, the lean is the trick model's. A held press with the
rail not under it walks the board along at `rail.shuffleRate` 0.6 × the stick. The rumble
(`haptics.rail`) fires on the lock. The status readout shows "across N cm" and "locked" or
"slipping". `rail.minImbalance` still seeds the lean; locked, it settles out.

**Left for later steps.** Step 2: a lean lost is still a bail on every slide, and the lean
does not push the board sideways. Step 4: a curved rail still carries the rider round its
bend, the spin still stops dead at the touch, the pop does not depend on the lock. Step 5:
the controls sheet, the names grid, the bot.

**Around it.**
- The check bot (`checkLines`) rides `rail.lockModel` 0, so `npm run laax`, `lines`, `flow`
  and `hochwang` pass and write the same parks. `obstacle-check`, `line-check` and `probe`
  ride the live params: their rail lines now read the honest touch (shorter slides, some
  rails not reached with the same pop). That is park data for step 5.
- `railX`, `railXVel`, `railLock` are not hashed, so no take file changed.

**The probe** (`npm run rail-lock`; `OLD=1` for the old catch), at 8 m/s onto a 0.6 m rail:
- Touch: a 50-50 touches up to 17 cm beside the rail and misses at 25 (old: caught at 33).
  Travelling 10° across it stays on, 17 cm off its line; 20° or more slides across and is off
  the side in 0.2–0.3 s, landing clean (old: caught to 20°, passed through beyond). A board
  across touches with the rail up to 60 cm from its middle. A 0.6 m box is crossed edge to
  edge at 10°.
- Lock, nobody on the sticks: a boardslide with the rail within 15 cm of the middle, or the
  board 75° across, locks on the first tick and rides the rail to its end. With the lock's
  tolerances off, the same slide is down in 0.88 s: that was the fall.
- Not locked, nobody on the sticks: the board 60° across, or the rail 40 cm from the middle,
  is down in 0.9 s. Pressing toward the rail locks the second one in 0.22 s.
- Shuffle: from a centred boardslide, a full press with the lean held walks the rail to 0.36
  of the board and locks there. With nobody holding the lean on the way, it is down in 1.3 s.

**Also done here, outside the plan: the yaw stick mirrors riding switch** (`air.switchShifty`
1, 0 in `BEFORE_PARAM`). The air shifty, the snow skid and the turn on a rail went the same
way round on screen regular or switch, so switch gave the opposite named shifty. They now
mirror, as the butter's turn and the landing's revert already did. The sense is taken while
the stick is near centre and kept while held (`state.yawSense`), so a shifty held through a
landing that changes stance stays the slash it was. `npm run slash`: the switch ollie's shifty
is mirrored and still lands clean as a slash.

**Coming off a boardslide** (after the second ride: it could not be landed).
- `rail.twistOut` 1, two sticks: the part of the slide angle the lower body turned — the
  shifty the board came on with, the stick's turn on the rail — is kept as `state.railTwist`,
  and leaving the rail it is a shifty again (`untwist`). The rider's frame goes back to where
  the body faces; the drawn board does not move. Let the stick go and the board swings back
  in line for the landing; hold it and it comes down across, a slash. Before, the board left
  as it sat, and a shifty back was thrown away by the slash rule.
- `land.slashAway` 1 (0 in `BEFORE_PARAM`): the slash only takes a shifty that turns the board
  off its line. Off a boardslide the whole rider turned onto (a spin on, no shifty), a shifty
  in the air that lines the board up is judged and lands.
- `render/tricks.ts`: the tick the frame goes back is not counted as spin, so a boardslide let
  go to straight is not "90 out".
- Probe: off the end of a boardslide come onto by shifty, stick let go: clean. Stick held:
  clean, as a slash. Rider turned onto it, a shifty either way in the air: clean. With both
  params at 0 all of these are bails.
- Not changed: the left stick. In the air it turns the rider at `air.steerRate` (1.2 rad/s)
  once it has been near centre, which is 25–30° in the drop off a rail. A spin out is still
  RT held with the left stick on the rail, let go at the end.

**Checked:** `tsc --noEmit`, `npm run check-math`, `npm run determinism` (18 takes), the four
park builds, the game loading with no console errors. A rail has not been ridden in the
browser.

## 1. What is wrong today

Read from `sim/states/railed.ts`. Four separate things add up to "it locks me in":

1. **A catch with no conditions on the board.** Within `rail.captureRadius` (0.35 m, plus half
   a box's width), travelling within `rail.captureAngle` (34°) of the rail, not climbing. The
   board's angle, roll and pitch are not looked at, and no input is involved.
2. **A snap.** The board is put on the centre line and the velocity cut down to its part along
   the rail. Sideways speed is deleted in one tick and only seeds the lean.
3. **A track.** Position on a rail is one number, `railS`. There is no sideways position, on a
   rail or a box, so nothing can drift, slip out or step off. A box is a rail that catches wider.
4. **One failure.** The lean (`balance`) always runs away, and its limit is always a bail.

## 2. Decided

| Question | Answer |
|---|---|
| What "lock" means | Earned by placement. No lock button |
| What feels wrong | All four of §1 |
| A bad lock | Slips off and rides away, judged like any landing. A fall only when it is really wrong |
| Scope | Rails and boxes first, walls after |
| Tricks | A grid of entry × where the weight is (§5), not a rule per trick |
| Changing trick | By pivot, shuffle, or popping out and landing back on (§5) |
| Spin onto the rail | Carried. The rider stops it; the rail only bleeds it |

## 3. The model

Four rules.

1. **A rail never moves you.** The board touches a rail only where it comes down on it. No
   reach, no pull to the centre line, no limit on the angle of travel.
2. **You stay free on top.** The board keeps a sideways position and a sideways speed on the
   rail or box. Friction eats the sideways speed; the rider's weight pushes the board sideways.
   Past the edge of what the board covers, the board is off the side and in the air.
3. **Lock is read from how the board sits**, three things each with a tolerance: the board
   along the rail or square across it; the rail under the board where the weight is; the base
   flat. Inside all three, the board is locked. Outside any one, it is slipping.
4. **Coming off is an air.** The landing test judges it as it judges any landing.

### 3.1 Touch (replaces capture)

- The rail's line must pass under the board's footprint. With the board at slide angle θ, the
  board covers `|sin θ|·boardHalf + |cos θ|·boardHalfWidth` either side of its centre, plus
  half the rail's width, plus `rail.reach`.
  - 50-50 on a rail: about 12 cm either side, where today it is 35.
  - Across the rail: anywhere along the board's 1.55 m. It touches from further out than
    today, but only holds where the weight is.
- The board must be at the rail's top and coming down: its bottom no higher than the top and
  no more than `rail.touchBand` under it. A rail is no longer caught from below, and a pop off
  a rail does not touch it again on the way up.
- From snow, `rail.rideOn` stays (taller than 10 cm takes a pop), and so does
  `rail.captureRise`: riding along, the board only has to not be leaving the rail behind.
- Slower than `rail.stallSpeed` along the rail there is no touch: square across it the board
  passes through, as today (§12, 3).
- At the touch: the speed into the rail top is removed (it is the impact, as on snow). The
  board stays where it came down. Sideways speed is kept, less `rail.touchSettle` of it that
  the legs take.
- Crossing a rail at a steep angle is a touch that slides across and drops off the other side.
  The trick reader already calls a touch that short a bonk.

### 3.2 On top

- State: `railS` along and `railX` across, with a speed each. Speed along the rail is as today
  (gravity along it, friction, drag).
- Sideways speed is bled at `rail.crossFriction`.
- The lean pushes the board sideways (`rail.tiltSlide`). On a box a flat base is supported
  across the whole top, so a lean inside the width only drifts (`rail.boxDrift`).
  `rail.boxStability` is replaced by this geometry.
- A curved rail turns under a rider who keeps going straight: following it takes a lean into
  the bend.
- `railX` past the footprint: off the side, into the air (`rideOff`), with all the velocity.

### 3.3 Lock

Three reads:

| Read | Locked when | Param |
|---|---|---|
| Angle | The board is within a tolerance of along the rail or square across it, and not turning fast | `rail.lockAngle`, `rail.lockSpin` |
| Placement | Across: the point where the rail crosses the board is near the weight point (between the feet with sticks quiet, toward an end with a press held). Along: the rail is under the board's width | `rail.lockPlace` |
| Base | The lean is small: base flat, not on an edge | `rail.lockLean` |

- **Locked:** nothing creeps, and the lean settles by itself (`rail.lockSettle`: the legs). Quiet
  sticks ride it.
- **Slipping:** the lean runs away as it does today (`rail.instability` and its multipliers),
  and pushes the board off.
- Coming back inside the tolerances locks again, at `rail.relock` of them so it does not
  flicker at the edge.
- `rail.minImbalance` goes: a clean entry starts locked.
- `rail.slidePull` stays as a param: a boardslide can still ask for a steady push (§12, 1).

The picture behind it is static against sliding friction: a hold that stays until something
pushes it past a limit. That is a reading, not a measurement.

### 3.4 Weight along the board, and the shuffle

- The press (right stick Y on two sticks, the left stick along the board on one) moves the
  **weight** along the board. Today it drags the board along under the rider.
- With a press held and the rail not under that foot, the legs shuffle the board until it is
  (`rail.shuffleRate`), unlocked on the way. At 0, positions can only be landed.
- Past `rail.pressTip` the far end outweighs the rider and runs away (`rail.tipInstability`),
  as today. The rail past a tip is the board off that side: an air, not a bail.

### 3.5 Spin carried onto the rail

- At the touch the board's turn rate about the rail's up carries on as the slide angle's rate.
  Today it stops dead.
- The rail bleeds it toward what the turn input asks at `rail.spinBleed`. Pushing against it
  stops it sooner. The same rule is the pivot on the rail.
- Turning faster than `rail.lockSpin` is not locked. A 180 hop lands still turning and has to
  be stopped: checked in the air before the touch, or against the rail after it.

### 3.6 The pop

- RT, charged as on snow, along the rail's up. Unchanged.
- The pop comes from the lock. Locked: full and straight. Slipping: `rail.slipPop` of it, and
  the sideways drift goes with the rider. This takes over from `rail.offBalanceSpin`, which
  only shrinks the spin.
- The air keeps the sideways speed, so a crooked hop comes down beside the rail.
- Landing back on is a new touch and a new lock, by §3.1 and §3.3.
- To judge: a tap of RT is about 12 cm and 0.3 s (3 m of rail at 10 m/s), and the shifty
  reaches roughly 70° in that time. `pop.base`, `air.shiftyRate`, `rail.lockAngle`.

### 3.7 Coming off

| How | What happens |
|---|---|
| Off the end | An air, as today |
| Pop | An air, as today, sized by the lock |
| Off the side, or the rail past a tip | An air with the velocity it had; the landing test judges the board against the travel, the tilt and the impact |
| Off the side with the lean past `rail.slipBail` | Bail: the board went out from under the rider |
| Stall under `rail.stallSpeed` | Dropped off the side, as today |

## 4. Inputs

No new control on either mapping.

| Input | Two sticks (`input.scheme` 1) | One stick (0) |
|---|---|---|
| Weight across the rail | Left stick, screen space, as now. Also drifts across a box and steps off a side | Left stick, split by the slide angle as now |
| Weight along the board | Right stick ↑ ↓ | Left stick, the other half of the split |
| Turn the board | Right stick ← → or L1 / R1 | L1 / R1 |
| Onto a rail turned | Shifty or a spin, as now | A spin, as now |
| Pop | RT | RT |

## 5. Tricks

Board across the rail. Each cell has a frontside and a backside version (travelling toward the
heels is frontside: the convention already in `design.md` §8).

| Rail and weight at | Nose went over the rail | Tail went over the rail |
|---|---|---|
| Between the feet | boardslide | lipslide |
| The back foot or tail | bluntslide | tailslide |
| The front foot or nose | noseslide | nose blunt |

Along the rail: 50-50, nose press, tail press.

- Blunt against tailslide becomes geometry: both feet out past the rail, or the board hanging
  on the approach side. Today `render/tricks.ts` splits them by how far out the rail sits.
- Which end went over is read from the entry, as today. On the same rail there is no approach
  side, so a hop to across is a boardslide.
- The grid follows the FIS trick list. The names are a table in `render/tricks.ts`: the
  rider's own convention wins where it differs (§12, 4).

**Three ways to change a trick:** pivot (turn the board on the rail), shuffle (hold a press),
hop (pop, change it in the air, lock again). The reader already chains "X to Y", on the same
rail or onto another.

**Adding one later:** a new name for an existing position is a row in the names table; a new
pose is an anchor in `render/poses.ts`; a new lock position (a diagonal one) is one more
allowed angle.

## 6. How it reads

- **Controller:** the rumble on touching a rail (`haptics.rail`) moves to the moment of lock;
  a faint buzz while slipping.
- **Rider:** lean and press are drawn already. The board is drawn at its true sideways
  offset, so a slide creeping off shows.
- **Name:** §12, 4.

## 7. Invariants

- **Kinematic (1, 2):** every rule is a direct change to velocity or to a state number: remove
  the speed into the rail top, bleed the sideways part at a set rate, push sideways in
  proportion to the lean, ease a turn rate toward an ask. No contact solver, no forces worked
  out from geometry.
- **Deterministic, no allocation (4, 7):** scalars and module scratch vectors, `dmath` only.
  New state: `railX`, `railXVel`, `slideVel`, `railLock`.
- **Params:** all in `rail.*`, bound in Tweakpane in the same commit.
- **No clips (3):** nothing here has a timeline.

## 8. What it costs around it

- **Recorded takes.** The new behaviour sits behind `rail.lockModel` (1), listed as 0 in
  `BEFORE_PARAM` (`input/recorder.ts`). The old path stays, so `railed.ts` carries three
  models. `railX` and `railXVel` are not hashed (position and velocity carry them), so no
  take file changes. State added in later steps that position does not carry will mean
  re-hashing the takes; their frames do not change.
- **Check bot** (`park/check.ts`). It holds its line to about a metre and leans on the 35 cm
  catch; it balances by reading `balance`. It pins `rail.lockModel` 0 until step 5, then is
  taught to line up and to hold a lock.
- **Park builds.** `npm run laax`, `lines`, `flow` ride every rail with the bot, so they change
  only at step 5.
- **Controls sheet** (`render/controlsHelp.ts`). The four rail rows are reworded. No new rows.
- **Milestone 5 gate.** "Balance is winnable but not free" no longer describes it (§12, 6).

## 9. Walls, later

Not in this plan. The same idea on a face: touch only when the board reaches it, stay only
while the speed presses the rider onto it, steer off it freely. Popping off a face works today
and a rail or box landed on after it is touched like any other. Planned once rails have been
ridden.

## 10. Build order — each step ridden before the next

Built so far: 1 and 3 (see Status). Step 2 is next.

Param names are proposals; starting values are set when each step is built.

| # | Step | To judge on the pad | Params |
|---|---|---|---|
| 1 | **Honest touch.** §3.1, and sideways position and speed kept (§3.2). Lean and press as today | Does aim matter? Does a crooked approach cross and drop off? Can a box be taken diagonally? | `rail.lockModel`, `rail.reach`, `rail.boardHalfWidth`, `rail.touchBand`, `rail.crossFriction`, `rail.touchSettle` |
| 2 | **Weight moves you.** The lean pushes the board, drifts on a box; its limit is not a bail by itself (§3.2, §3.7) | Does the lean read as weight? Can you step off a box halfway and ride on? | `rail.tiltSlide`, `rail.boxDrift`, `rail.slipBail` |
| 3 | **Lock.** §3.3, §3.4, the rumble on lock | Is a well-placed boardslide restful and a sloppy one a scramble? Can a nosey landing be saved by pressing to it? | `rail.lockAngle`, `rail.lockPlace`, `rail.lockLean`, `rail.lockSettle`, `rail.relock`, `rail.shuffleRate` |
| 4 | **Turning and popping.** Spin carried (§3.5), the pop from the lock (§3.6), kinks and curves knock the lock | Is 50-50 to boardslide a commitment? Hop from a 50-50 to a boardslide and back. Does a flat-down kink ask something? | `rail.spinBleed`, `rail.lockSpin`, `rail.slipPop`, `rail.kinkKick`, `rail.slidePull`, `rail.slideRate` |
| 5 | **Around it.** Bot, park builds, controls sheet, the names grid, `design.md` §8, a take in the determinism gate | The builds pass with the bot on the new model | bot constants in `check.ts` |

## 11. Real-rail reference

From snowboard instruction pages, read as search summaries and not in full:

- The base stays flat; on an edge the board slides out from under the rider.
- Weight is stacked low over the middle of the board.
- Too slow or too crooked is the common 50-50 fault; drifting off the side is an alignment
  fault.
- Trick definitions (FIS): boardslide and lipslide by which foot passes over the rail;
  bluntslide is the leading foot over with the trailing foot above the rail; nose blunt its
  mirror.

A reading, not checked: lock as static against sliding friction; saving a nosey landing by
pressing to it.

Sources: [Snowboard Addiction, frontside boardslides](https://snowboardaddiction.com/blogs/jibbing/improve-your-frontside-boardslides),
[backside boardslides](https://snowboardaddiction.com/blogs/news/58592964-improve-your-backside-boardslides),
[first 50-50](https://snowboardaddiction.com/blogs/news/your-first-50-50),
[naming jib tricks](https://snowboardaddiction.com/blogs/training-education/naming-jib-tricks);
[Whitelines, rails and jibbing](https://whitelines.com/snowboarding-advice/trick-tips/rails-jibbing/snowboarding.html);
[FIS tricks list](https://www.fis-ski.com/DB/snowboard/park-and-pipe/tricks-list.html);
[DSLV, Benennung Railtricks](https://skilehrerverband.de/wp-content/uploads/2019/06/Benennung-Railtricks.pdf).

## 12. Open — your call

1. **Is a locked slide free?** As planned, a well-placed slide needs no stick until something
   disturbs it. The other way keeps a small steady demand (`rail.slidePull`). Judged at step 3.
2. **The bot:** ride the honest game, or keep a forgiving `rail.reach` of its own? Default:
   teach it, and fall back to the reach.
3. **Rail sides:** a missed rail is passed through today. A solid side (a knock, a bail at
   speed) is real but more scope. Default: left out.
4. **Names:** is a slide that never locked named, or a bonk? And the grid in §5 calls a
   lipslide entry with the weight back a tailslide, a boardslide entry with the weight back a
   bluntslide. Say if you call them otherwise.
5. **`rail.reach` at step 1:** 0 (the board's own footprint) or about 5 cm?
6. **Milestone 5's gate** in `CLAUDE.md`: reword "balance is winnable but not free"?
