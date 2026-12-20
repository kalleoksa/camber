# Two-stick controls — spec

A remap of the pad so the **left stick is the upper body** and the **right stick is the
lower body**, borrowing what works in Shredders and dropping what doesn't. It replaces
design §2 once built. The physics under it (§4–§9) mostly stays; this changes what reads
which input.

Kept from Shredders: the stick split, ollie/nollie from the right stick at the pop, a
press you can hold through the wind-up and pop out of, landing into a press, grabs that
speed up or slow down the spin.

Rejected: a fixed amount of spin per flip (their 540° per flip), inputs that only work in
a strict order, and separate tuck/open/land buttons. Rotation here is always angular
momentum from the wind-up and the pop, changed in the air only by body shape.

---

## 1. The split

| | Left stick — upper body | Right stick — lower body |
|---|---|---|
| Idea | Shoulders, arms, where you look | Hips, knees, feet: weight along the board, the board under you |
| Grounded | X edge / turn · Y tuck (fwd) or stand tall (back) | Y nose / tail press · X skid |
| Charging RT | X winds up the spin (counter-rotation) · flick Y sets a flip | Y picks ollie, nollie or flat pop |
| Airborne | Toward the spin: tuck, spins faster · against it: open, slows · centred: check | With L1/R1: grab. Alone: X shifty, Y the press you land into |
| Railed | Balance lean across the rail | Y moves the contact point: nose / tail press · X unused |
| Landing window | — | Revert / save (as now) |

Triggers and buttons:

| Input | Grounded | Airborne | Railed |
|---|---|---|---|
| RT (analog) | Compress; release = pop. Held in a press = locks the press | Absorb: legs ready for landing | Compress; release = pop off |
| LT | Unassigned (see §9) | — | — |
| L1 / R1 | — | Grab hand (front / back) with right stick | Turn slide angle |
| Y / Triangle | Reset | Reset | Reset |

---

## 2. Grounded: carving and speed

- **Left stick X — edge.** Unchanged: edge target, carve is velocity rotation (§4).
- **Left stick Y — posture, the speed control.**
  - Forward: tuck. Knees and chest down, drag × `ground.tuckDrag` (< 1), carve radius a
    little wider (`ground.tuckCarve`). This is how you carry speed into a feature.
  - Back: stand tall. Drag × `ground.tallDrag` (> 1), carve much tighter
    (`ground.tallCarve`) — on an edge it is the sharp carve, hips dropped into the turn
    (`rig.driveDrop`), not a stand. Flat, a soft speed check without skidding.
  - Analog both ways. Truth: you don't speed up by pushing a button, you stop losing it.
- **Right stick X — skid.** The lower body kicks the tail out: grip drops and the rider
  brakes, by posture — `ground.skidTuckBrake` of `brakeDecel` tucked (a slight check that
  keeps the speed), `skidNeutralBrake` neutral, all of it stood back (the straight brake).
  In proportion to the stick, the same either side. It turns the rider too
  (`ground.skidTurn`): the tail goes the stick's way and the travel comes round the other, a
  skidded turn — all of it neutral, `skidTuckTurn` of it tucked, none stood back, so left
  stick back plus skid brakes straight. The board's swing off its line is drawn,
  not simulated: `skidTuckAngle` tucked, `skidAngle` neutral, `skidTallAngle` stood back
  (nearly square), back in line as the stick lets go. Replaces LT brake. See
  `docs/carving-plan.md` for why the swing is not in the sim.
- **Carve load.** A carve's turn rate is capped at `ground.carveGMax` g across the board, so
  fast carves open into long arcs instead of tightening with speed.
- **Right stick Y — press.** Weight toward the nose (up) or tail (down). Becomes `stance`,
  which today comes from left stick Y. Past `butter.press` it is a butter (§5).

The skid and the press share a stick on purpose: a diagonal is a pressed slash, which is
real.

## 3. Pop: ollie, nollie, flat

RT held compresses as now (`pop.chargeTime`, `pop.decay`). At release the right stick Y
picks the pop:

| Right stick Y at release | Pop | Height | Takeoff pitch |
|---|---|---|---|
| Down (tail) | Ollie | × `pop.ollieGain` (highest) | Nose up |
| Centred | Flat pop | × 1 | None |
| Up (nose) | Nollie | × `pop.nollieGain` (between) | Nose down |

Replaces the symmetric `pop.stanceBias`, which makes a nollie 30% weaker than a flat pop.
Real nollies are weaker than ollies, not weaker than nothing. Analog in between.

The pop reads the **press already held** (`stance`, which follows the stick at
`ground.stanceResponse`), so a tail press into a pop is an ollie without moving the thumb,
and a quick push down just before release mostly counts too.

## 4. Rotation — no fixed amounts

Spin model 1 (§5, `air.spinModel`) stays. Only the inputs move.

**Spin (left stick X).** While RT is held, push the stick *against* the spin to wind up
the shoulders; the board holds its line (`air.windSteer`). At release, point it *toward*
the spin to send it. Wind-up time sets how much (`air.windTime`), how far you point sets
the flick (`air.flickGain`). Nothing is quantised: a half wind-up is a half wind-up.

**Takeoff edge (left stick X, when it crosses).** A spin leaves off one edge or the other,
and on snow the usual one is the edge that carves the way of the spin: frontside off the
heels, backside off the toes, set up with a turn on the other edge first. Against the carve
— frontside off the toes, backside off the heels — the edge is only something to push off.
Both are the same stick, by when it crosses:

| Stick | Board | Spin |
|---|---|---|
| Wound against, flicked toward **at the pop** — up to `air.sendHold` (0.15 s) before RT is let go, or `air.flickWindow` after | Leaves off the wind-up's edge, against the carve | The carve's turn comes out of it. Named "off the toes" / "off the heels" |
| Wound against, brought across **before the lip and held**, then RT let go | Rolls onto the other edge with the shoulders still wound, carves into the spin | The carve's turn goes into it: further for the same wind-up |

A flick is the shoulders let go, not an edge change: for `air.sendHold` the stick thrown
across a wind-up leaves the board on the edge it has. Without it the edge followed the stick
at once, and only a flick within ~60 ms of the pop left off its own edge — tighter than two
thumbs keep time. Held across longer the board rolls over, and from ~0.3 s it is carving the
other way. The wind-up holds across the stick for `air.windHold` (0.75 s, a takeoff's length); held
longer the shoulders come round with the carve — it unwinds at `air.windTime`, then loads
the new way, which is the slow pre-rotation below. What the edge gives is the board's own
turn as it is popped (`air.carveCarry` × heading rate, at most `air.carveCarryMax` of the
spin thrown), so it scales with how hard the edge is set and is nothing off a flat base.
Only a thrown spin takes it: a carve popped with nothing asked still goes straight. Rails
keep the older switch (`air.windSwitch`) — no edge to roll onto. `npm run edges` prints the
table. Drawn: the shoulders stay wound through the roll and the head stays on the lip
(`rig.windTwist`), and the rider leaves banked over the edge, level after `rig.takeoffLean`.

What the takeoff edge is modelled on (Snowboard Addiction and Whitelines trick tips, read
2026-12):

- **Frontside off the heels, backside off the toes is the default.** "Most riders tend to
  spin Frontside from their heel edge"; "to spin Backside, you take off from your toe edge".
  The entry is an S: frontside heel–toe–heel, backside heel–toe, changing edge at the set-up
  point, the flat between the in-run and the lip, where the rider is most compact.
- **The carve itself turns you.** "The toe edge takeoff already provides some spin momentum
  and can be enough to get you all the way around" a backside 180. That is `air.carveCarry`,
  and at its slow end the pre-rotation.
- **Against the carve the edge is only grip.** Frontside off the toes "does not create the
  Frontside momentum needed to spin, but it does give you an edge gripping against the
  snow" to push away from; the upper body does the rest, wound and released as usual. A
  style variant, learned after the default.
- **Wind first, release at the lip.** Pre-wind on the approach or at the set-up point —
  leading shoulder across and trailing arm back for frontside, opened up for backside —
  eyes on the lip, released "right as you leave the lip". Faster release, faster spin.
- **Leave straight and upright.** Change edge only while rolling up the lip; earlier and
  "you will have made some of your rotation before you leave the jump", lose speed and drift
  off the landing. A full heel carve off the lip drifts and goes "slightly inverted". The
  edge angle comes from the hips and knees, the back stays stacked over the board.
- **Not modelled.** A toe-edge takeoff pops harder ("bigger airtime than the heel edge
  version"), and a hard carve tips a flat spin off axis. The second can't be separated from
  a full wind-up while one stick sets both the edge and the wind-up.

Sources: snowboardaddiction.com — How To Frontside 360 On Park Jumps, How To Backside 360
On Park Jumps, How To Backside 180 On Park Jumps, How To Improve Your Backside 180s, How To
Spin Frontside From The Toe Edge, How To Advanced Frontside 180, How To Spin 360's, 540's &
720's, How To Frontside 540; whitelines.com — Frontside 360 with Ben Kilner, Slo Mo Trick
Tips: Backside 180.

**Flips (left stick Y, a flick).** A flip is the shoulders thrown forward or back at the
pop. Because left stick Y is now also the tuck, flips read **stick travel in the last
`air.flickWindow`**, not position, the same way the carve is discounted from the spin.
A held tuck pops straight; a flick back at the pop is a backflip. The stick at the pop is
a rotation vector, as now: X spin, Y flip, a diagonal a cork, longer air a double.

**Edge tilt (`air.edgeTilt`).** A nose/tail flip popped off a set edge tilts over it — the
heels off the heel edge, the toes off the toe edge — by how hard the edge was set
(`air.edgeTiltDead` .. `air.edgeTiltFull`). Winding up only edges at `air.windSteer`, so the
edge at the pop is mostly the carve into the lip, plus a little from the wind-up's side: a
backside wind-up leans on the heels, a frontside one on the toes. A cork off the heels
leans toward a backside rodeo, off the toes toward a misty; a straight wildcat off a hard
heel edge becomes the laid-out backflip. No flick, no tilt: a carved spin stays flat.

**Side flips (left stick X, a flick, nothing wound up).** `air.sideFlips`. Charged with X
centred, an X flick at the pop is a flip about the board's length toward that side of travel:
over the heels a barrel roll, over the toes a toeside barrel roll (the end-over-end flips on
Y are the wildcat and tamedog; a diagonal between them is a backflip or frontflip — see `docs/backcountry-reference.md`). Wound up, X is the spin as above, so the
flick-only small spin is gone — a short wind-up or pre-rotation replaces it. Thrown, a side
flip is angular momentum: let go upside down and it carries on round. Once it is coming round
(board within `air.corkRightMax` of the ground), a centred or opening stick spots the landing —
the flip unwinds and the board rights; held toward, it tucks through into the next. X toward it tucks
(faster, up to `1 + air.tuckGain`), against opens (slower, down to `1 − air.openGain`),
centred is neutral. It turns about the centre of mass (`air.comHeight`), and the drawn body
follows the tuck: a ball fast, a layout slow. A diagonal flick unwound is an off-axis flip
with no spin.

**Lower body adds to it.** An ollie pitches the nose up and a nollie pitches it down
(§3), so a backflip off an ollie, or a frontflip off a nollie, comes round faster than the
other way. That falls out of adding the pop's pitch to the flip; no special case.

**The amount of rotation is momentum × body shape × air time.** No rule says "a cork is
540". A dub 9 or a cork 180 is whatever wind-up, flick and air time produced it.

**In the air (left stick):**

| Stick | Body | Spin |
|---|---|---|
| Toward the spin | Tuck — arms in | × up to `1 + air.tuckGain` |
| Centred | Neutral | Checked toward rest at `air.checkRate` |
| Against the spin | Open — arms out, counter-rotating | × down to `1 − air.openGain` |
| Toward a flip | Tucks through | A flip or cork keeps its momentum (`air.corkMomentum` for corks); let go as it comes round (within `air.corkRightMax`) and the landing is spotted (`air.flipMomentum`) |

**Slow spins: pre-rotation.** A big jump gives 1.5–2 s of air, so a 360 needs a third of
the rate a park kicker does. A whip can't hit that reliably: the smallest flick is already
`flickGain` (half) of full spin. Riders set slow spins differently: shoulders turned *the
way of the spin* before the lip and held, the board following them round. Counter-rotation
is the snap, pre-rotation the slow, even turn.

| Gesture | Spin |
|---|---|
| Wind against, point toward at the pop (counter-rotation) | Fast. As above |
| Stick held toward the spin through the charge **and through the pop**, only RT let go (pre-rotation) | Slow, even. Rate = held deflection × wind-up time × `air.preRotateGain` (~0.4 of `spinTakeoff`) |
| Centred | Straight air |

- **Off-axis is the held direction.** The whole held stick sets the axis, the way a flicked
  one does: X held is a slow flat spin, Y alone a slow off-axis flip, a diagonal a slow
  cork. The flip part scales down with the spin part, so a slow cork 540 is slow on both
  axes, not a slow spin with a fast flip bolted on. In the remap the right stick held
  with it adds the pop's pitch (§3), so both sticks held down-and-across are the slow cork.
- **More in the air by tucking.** Held toward the spin in the air is the tuck (above), so
  a slow 360 set on the lip turns into a 720 by keeping the stick there, and comes back to
  a 540 by opening. Nothing rounds it.
- **Replaces "held against through the pop = straight air".** With pre-rotation, a held
  stick means a slow spin that way. A straight air is a centred stick, which it already is.
- **Wind-up direction.** Today the stick held during the charge loads a wind-up for the
  *opposite* spin. Under pre-rotation, what the pop does with it depends on what the stick
  does at release: reversed (sent) is counter-rotation, still held is pre-rotation the held
  way. One stored wind-up, read two ways at the pop. No timing or order rules beyond that.

Never snap rotation in flight. The landing test (§6) decides.

## 5. Butters

- **Enter:** right stick up or down past `butter.press` at butter speed. Left stick X then
  pivots the board on the pressed end (`butter.yawRate`): shoulders lead, the board follows.
- **Lock:** holding RT while pressed holds the press at its current `stance` even if the
  thumb drifts, so the left stick is free to wind up a spin. Release RT = pop out.
- **Pop out of a press:** a nose press pops as a nollie, a tail press as an ollie (§3).
  The butter's yaw rate at release is added to the spin, so buttering into a pop spins
  further than a cold pop with the same wind-up. Truth: the board is already turning.
- **Flip out of a press:** a left stick Y flick while popping from a locked press. Same
  rule as §4, no special case.
- **Land into a press:** right stick held up or down at touchdown lands on that end,
  straight into a butter; spin left over at contact carries into the butter pivot through
  the existing skid carry (`land.skidCarry`). Landing test unchanged: the board still has
  to line up.
- **Exit:** centre the right stick.

## 6. Grabs change spin speed

Today any grab multiplies spin by `air.tuckMultiplier` (1.25), and tweak depth moves it
toward `air.extendMultiplier` (0.85). Replace the flat number with one that comes from
**how compact the grab makes the body**, read from the grab coordinate (§7.3), not from
the grab's name, so grabs stay emergent:

- **Between the feet** (melon, indy, stalefish: `grabT` near the middle): body folded,
  arms in → faster. × `air.tuckMultiplier` (1.25).
- **At the tips** (nose, tail): body stretched along the board → about neutral.
  × `air.tipMultiplier` (1.0).
- **Tweak depth** pulls it toward `air.extendMultiplier` (~0.8): a method or a tweaked
  mute shoves the board out and slows the spin, which is why riders don't method big
  spins.
- Interpolated by `grabT` between mid and tip, then by tweak. Ramps in with `grab.grip` so
  catching a grab mid-spin speeds up smoothly, not on one tick.

The left stick tuck (§4) multiplies on top, so a tucked indy is the fastest shape and an
open, tweaked method the slowest.

## 7. Rails

- Left stick: balance lean across the rail (the heel/toe term of the current trick model).
- Right stick Y: contact point along the board, nose to tail press. Today both come from
  the left stick projected by slide angle; splitting them makes a press independent of
  the balance fight, which is how it feels on a real rail.
- L1/R1: slide angle, as now.
- Spinning off: as on snow (§4). Off-balance or pressed reduces the spin the pop can send
  (`rail.offBalanceSpin`), which is real and matches Shredders, but as a scale, not a
  block: you get a smaller spin, not none.
- Flicked out (`rail.flickOut`): off a rail's end the left stick thrown sideways turns the
  board out that way, with no R2 and no pop — how most spins out of a rail are done. How far
  it is thrown sets how fast (`rail.flickSpin` at a full throw): about a half turn in a
  handrail's drop, a quarter for a small one. Only a throw counts, measured against the
  lagging `spinRef`, so a thumb resting over there for balance asks nothing; it may come up
  to ~0.3 s before the end (`rail.flickFull`) or `air.flickWindow` after it, where it has
  less air left to turn in. With it, a pop off a rail with nothing wound takes stick X as a
  small spin, not a side flip.
- The rail's end is a takeoff too (`rail.endTakeoff`): with R2 held as the rail runs out,
  the wind-up and the stick set the spin exactly as at a pop, with no impulse — the low
  spin out. Letting go of R2 before the end is the popped one. While R2 is held, stick X
  winds the upper body and only `rail.windLean` of it still leans, so winding up on a
  50-50 isn't a lean off the rail.
- Rotation carries both ways (`rail.spinCarry`, `rail.turnCarry`): the yaw you land on a
  rail with keeps turning the board until the rail takes it out (`rail.spinDecel`), and
  whatever the board is still turning at leaves with it. (The right stick's turn is the board
  under the body, `rail.twistOut`: it leaves as a shifty, not as spin.)
- A pop is never caught by a rail again while still rising in its takeoff window
  (`rail.popClear`, for `rail.lockModel` 0 — with the lock model a rising board never
  touches): a tap mid-rail is a hop that comes back down on it.
- A spin set off a rail is `rail.spinScale` times as quick as the same wind-up and stick off
  snow (pop, end or pre-rotation): `air.spinTakeoff` is sized for a kicker's seconds of air,
  and a rail's drop is a fraction of one. Flips and side flips are not scaled.
- Nothing knows what a 270 or a pretzel is. Same way or the other way round is only which
  way the stick was wound; the landing is judged board against travel like any other.

## 8. Carving posture

Render only. Legs and torso do different jobs in a turn: **the lower body angulates into
the turn and holds the edge; the upper body stays more upright to balance against the
load.** Today the rig shifts the hips toward the edge in proportion to edge angle
(`rig.edgeHipShift`) and turns the shoulders into the turn (`rig.carveLead`). The body
leans as one block, and the same way on toe and heel.

All of it is driver-vector output (design §7.2) on springs (§7.6), read from state the
sim already has. No clips.

**Inputs**, all from state or derived in render:

| Input | From |
|---|---|
| Edge, signed toe/heel | `state.edge` |
| Turn rate | Heading change per tick, as `carveLead` already reads it |
| Lateral load, in g | speed × turn rate / g. What the body actually balances against |
| Posture | Left stick Y (§2): tuck / tall |
| Skid, press | Right stick X / Y (§2) |

**Built** (render-only, `rig.*`). Load is the loose body's smoothed acceleration across
the board (`secondary.accX`) over `rig.carveLoadFull` (0.25 g: the sim's hardest carves
pull 0.2–0.3 g), signed + heelside, − toeside. Takes recorded before it replay with the
crouch and head look off.

**1. Load sets the depth.** Hips drop by `rig.carveCrouch` × |load|. A hard carve folds
you; a lazy one leaves you standing. Edge angle alone doesn't: a high edge at walking
speed carries no load, so no crouch.

**2. Angulation: legs in, torso out.** The board's edge roll (`rig.edgeRoll`) already
tips the whole rider into the turn. Inside that, the torso tips back toward the outside
by `rig.angulation` × load (as `spineBend`), so the legs lean further than the chest.
`rig.edgeHipShift` stays as the static part.

**3. Toe and heel turns look different.**

| | Heelside | Toeside |
|---|---|---|
| Hips | Toward the heel edge and down: sitting into it (`rig.heelSit`, `rig.heelSitDrop`) | Stay over the board, a touch toward the heel (`rig.toeHipBack`) |
| Knees | As the crouch puts them | Turned toward the toes, driven at the snow (`rig.toeKneeDrive`, lowers `kneeSplay`) |
| Torso | Folds forward over the toes (angulation, +) | Tall, chest up (angulation, −) |
| Arms | Forward, counterweight to the sit (`rig.heelArms`) | Riding arms |

Blended by the sign and size of the load, so the edge change is a continuous swap.

**4. Up and down between turns.** No separate rise: the load passes zero between turns,
so the crouch lets go and you extend, then sink into the next one. Above
`rig.crossUnderSpeed` (faded in over `rig.crossUnderFade`) the hips hold
`rig.crossUnderHold` of the full crouch between turns: low body, legs swinging under it.

**5. Order: shoulders, then hips, then board.** Shoulders turn first (`carveLead`, kept),
the hips follow on their springs, the board's edge roll last. The head looks
`rig.carveLook` seconds along the turn (within `rig.headTurnMax`), not along the board.

**6. Arms at high load.** Past `rig.handDragLoad` of full load the trailing hand swings
toward the snow on the inside (behind on heelside, over the toes on toeside) by up to
`rig.handDrag`, and the lead arm lifts half that the other way. Riding switch the trailing
arm is the front one.

**7. The new inputs, drawn** (waits for the remap).
- Tuck (left stick forward): hips down, chest folded over the knees, arms in. Stand tall:
  the reverse.
- Skid (right stick X): hips back over the tail, upper body stays facing down the fall
  line while the board swings across. Counter-rotation against the skid, the same rule as
  the spin wind-up.
- Press: as now (`rig.stanceHipShift`, `rig.stanceSpineSide`).

**Tuning.** Ride, or replay a fresh take, with the `rig` folder open: all of it is render,
so sliders change the look without touching the sim. Set heelside and toeside at full
load first. Not built: a pose-mode preview with a fake load, which would let carves be set
against video without riding. Add it if tuning on the hill is too slow.

## 9. Not decided — resolve by play

1. **LT.** Freed by moving the brake to the right stick. Candidates: a crossed-grab
   modifier (design open question 6), or nothing. Leave it empty until something earns it.
2. **Right stick in the air without a bumper.** Shifty and board pitch is the proposal.
   If it fights grabs (thumb already on the stick before L1/R1), make it shifty only.
3. **Edge on the left stick.** Real edging is ankles and knees, the lower body. It stays
   on the left stick because the right stick has to be free for press and pop, and
   because the shoulders really do lead a carve. Flag it if carving feels detached.
4. **Flip flick vs. tuck.** If tucking into a kicker still throws unwanted flips, raise
   the flick threshold before anything else.
5. **Pre-rotation vs. a carve into the lip.** Holding the stick toward the spin while
   charging is also a carve. If slow spins start from carves nobody meant as spins, require
   RT held for a minimum time before a held stick counts as pre-rotation.

## 10. Building it

**Status.** Built: §2–§6 on snow and in the air, §8, and the posture and skid drawing.
Pre-rotation (§4) and §7 rails are built too (`takes/two-stick-rail.json`). On a rail the
left stick is both the balance and the spin wind-up, so a long wind-up costs balance —
wind up late and short. The way across a rail: right stick X on it turns the slide
angle (with L1/R1, same way round as the air shifty), and a shifty held at the catch goes
into the slide angle — full shifty (`air.shiftyMax`, 90°) lands fully across, a boardslide. Not built:
nothing left of §1–§8 — right stick Y in the air pokes the board (`air.pitchMax`,
judged at contact; `air.pokeSettle` before touchdown it eases to a press's tip, so holding it
lands you into the press) as well as setting the press you land into; a pre-rotated cork takes the
pop's pitch (`pop.flipAssist`, scaled like the rest of the slow rotation; a flat slow spin
stays flat); the tuck pulls the arms in (`rig.tuckArmSwing`, `rig.tuckElbow`).
Pre-rotation needs the left stick X held — Y alone is the tuck — so there is no slow
straight flip, only slow spins and corks. Inside the pop window a wound stick counts as a
send only once it crosses to the other side, so letting go of the held stick after the pop
doesn't reverse the slow spin. Riding off the lip with the wind-up still held releases
it too, with no pop — so RT let go a moment after the lip still spins. Ollie and nollie
are drawn (the board tips onto the loaded end while crouching, then the other end snaps up
off the pop: `rig.popLoadPitch`, `rig.popPitch`, `rig.popPitchTime`) and named (a plain pop
is an ollie or nollie; a nollie is named on spins too). The butter lock holds the press
only on an actual butter, and only against easing off. Probe, flat pop with 1.06 s of air: full hold 3.6 rad/s
(218°; ~360° over a big jump's 1.5–2 s), held diagonal a 2.8 rad/s cork, a 0.2 carve held
into the pop 12°, the counter-rotated spin 8.6 rad/s (524°).

- **Takes still replay.** One switch, `input.scheme` (0: one stick, 1: two sticks, the
  default), recorded in the take's params. Takes before it replay on 0 bit-identically;
  their stored sim hashes were re-hashed for the two new state fields (`flipRef`,
  `posture`). `takes/two-stick.json` (`scripts/make-two-stick-take.ts`) covers scheme 1 in
  `npm run determinism`.
- Params: `input.scheme`; `ground.tuckDrag`, `ground.tallDrag`, `ground.tuckCarve`,
  `ground.tallCarve`; `pop.ollieGain`, `pop.nollieGain`, `pop.flipAssist`;
  `air.tipMultiplier`, `air.grabSpinByPlace`; `butter.popCarry`; render `rig.tuckDrop`,
  `rig.tuckFold`, `rig.tallRise`, `rig.tallFold`. The skid reuses `ground.brakeDecel` and
  `ground.brakeGripLoss`.
- `air.preRotateGain` (0.4): old takes replay with it 0, which is the straight air held
  through the pop gave before. `rail.offBalanceSpin` (0.6): fraction of the wind-up lost
  popping off at full lean or full press; old takes replay with it 0.
- Butter lock and the wind-up: while RT is held the left stick mostly loads the wind-up
  (`air.windSteer`), so a locked butter pivots slowly and little of its pivot is left to
  carry at the pop (~0.7 rad/s in a probe). The spin out of a butter comes mainly from the
  wind-up. Raise `butter.popCarry` or `air.windSteer` if it should carry more.

**What to tune first, by hand:** `pop.ollieGain` vs `pop.nollieGain` (the pop feel),
`ground.tuckDrag` / `ground.tallDrag` (does posture feel worth it — in a probe, 8 s down a
gentle slope, tuck vs. tall was only 10.9 vs. 10.4 m/s, because air drag is small below
~15 m/s), `air.tuckMultiplier` vs `air.tipMultiplier` and tweak (does a grab
change the spin enough to feel it, not so much it decides the trick), `rig.angulation`
(legs vs torso: too low reads as a stiff lean, too high as a broken back).
