# Plan — scale, jumps, look

Order matters: §1 decides every park size, so §2 and §3 build on its answer.

---

## 1. Gravity and scale — experiment in, decision open

**Finding.** Takeoff speeds are already real; the jumps are not.

| | ours (sim) | real |
|---|---|---|
| small kickers | 43–48 km/h | L park jump ≈ 43 km/h (Swiss study, 2023) |
| big kickers | 51–58 km/h | XL park jump ≈ 49 km/h; contest 20 m tables 60–70 km/h |
| corner | 59 km/h | slopestyle up to ~90 km/h |

The sim runs at 16 m/s², and every park is built at 0.61 of real size so that v² = 2gh
still gives real speeds (sochi.ts). The cost is size and time: jumps look 0.61 of the
references, and airtime is 0.61 of real. Real speed, real size and snappy airtime — only
two of the three hold together.

**Adopted (2026-10-02):** real gravity is the default. `params.world.gravity` 9.81, pop × 0.78
(an ollie as high in metres as before), drag ÷ 1.63; every park is laid out at the old
scale and exported × 1.63 (`scalePark`, rails keep their height). Spin model 1 is the
default too (`?spin=0` for the older one). Takes recorded before carry their own params and
terrain, so they replay as they were.

**Follow-up** (not started):
- Spin and flip rates (`air.spinTakeoff`, `flipRate`, `checkRate`) against the longer air.
- `air.levelRate`, `land.*` tolerances, `bail.*` timings — re-feel.
- Real drag back up and the grades retuned for it (drag here is already below a real rider's).
- Camera distance and FOV for bigger features; spray and audio speed curves unchanged.
- Rail lane: third jib table is hit at ~17 m/s — move it up the hill either way.

Jump line spacing tightened (`GAP_*` in park.ts): big kickers ~62 m apart, was ~72.

## 2. Jump shape — *done*

Home park kickers: takeoffs cut square (`sideTaper` 0.3 → 0.5 m real) on tables that round
off (`deckTaper`), 6 → ~10 m wide, pink lines along the lip and both sides of the ramp,
fine grid rows/columns at lips and cut sides. The corner's takeoff is cut the same way (its
side landings start square at the lip too, `deckTaper`) and kicks up short and steep — 49° over
14 m, was 26° over 36 m — to a deck as wide as the lip; every quarter pipe has a line along its
coping. The corner's deck is outlined too: the knuckle on all three sides, and the side landings' cut
uphill ends.

**These lines are park paint.** Backcountry features (kickers, natural hits — to come) are
built without them.

Kicker transitions shorter and steeper: lip 34° (was 29°), big ones ~16 m of ramp (was 19).
The table's uphill face no longer rises in front of the takeoff — it had been rounding every
lip off to ~23° whatever `lipAngle` said (the corner had the same bug).


## 3. Look — after §2

In order of impact. All render-side and procedural (canvas textures, simple geometry, like
the camo): no asset pipeline, nothing in `src/sim/**`.

1. **Snow**: toon bands on the terrain to match the rider; cool blue-violet shadows, a
   lower sun for long shadows; faint corduroy groom lines (also a speed and slope cue).
2. **Feature edge lines** (§2).
3. **Depth**: gradient sky, distant mountain silhouettes, fog; simple tree clusters on the
   side banks.
4. **Park dressing**: fences and flags along the line.
5. **Camera**: lower and closer behind the rider, as in the references.

## 4. From the trick input spec (Claude Docs, 2026-10-02)

What fits the invariants and the current control scheme:

1. **Rail naming** (`render/tricks.ts`): spin out ("bs boardslide 270 out"), lipslide vs
   boardslide from which end crossed the rail, blunts, bonk on a short touch, rail-to-rail
   transfers ("bs boardslide to 50-50"). — *done*; blunt is my reading of which end is
   over the rail, check it against how you'd call them.
2. **Off-axis names**: cork (spin-led), rodeo (backflip-led), misty (frontflip-led). — *done*
3. **More grabs** as anchors: seatbelt, crail, chicken salad, roast beef — *done*, your
   poses (§6). Still out: rocket, bloody dracula, double grab (two grab
   points: rig change). Weddle = mute, already there.
4. **Haptics**: rumble on pop, rail lock, landing, bail (`params.haptics`, Chrome only). — *done*
5. **Lip timing**: measure how much a pop at the lip vs early changes the air; cue it by
   sound, not UI.
6. **Input overlay**, a panel toggle: live sticks, triggers, bumpers — also during replays.
   — *done*

Left out, and why: scoring, trick book unlocks (progression), angle numbers on screen,
wind-up meter and lip highlight (UI chrome — CLAUDE.md); spin on the right stick (collides
with grabs; current left-stick spin/flip works); camera presets on the D-pad (feedback
marks live there); pause/menus; Vitest (dependency — the scripts already test recorded
takes); 60 Hz sampling (the sim is 120 Hz). The spec's rail-side convention (heelside =
backside) is the opposite of yours (blind boardslide = frontside); yours stands.

### Body sequencing (spec section, 2026-10-02)

- **Look** — *done*: arms, shoulders and hips wind against the coming spin, snap round in
  turn at the pop (arms, then ~35 ms, then ~75 ms), lead the board in the air and square up
  before touchdown (`rig.armWind` … `chainDamping`). No-grab airs ride compact: knees up,
  back rounded (`rig.airCrouch`, `airSlouch`, `airFold`).
- **Sim** — *done, behind `air.spinModel` = 1* (0 keeps today's rules; old takes pin 0):
  counter-rotation. While charging RT, push the stick away from the spin: the upper body
  winds up and the board holds its line (`windSteer` of the stick still edges). How long
  sets how much (`windTime` 0.5 s to full, a pad tick each third): ~0.18 s a 360, 0.25 a
  540, 0.35 a 720, 0.5 s a 1080 (real gravity). At the pop, point the stick the way of the
  spin to send it — how far you point, how much (up to `flickWindow` after the pop);
  held against or let go to centre, a straight air. A cork is the same point, diagonal:
  toward the spin and back (or forward) — `fullStick` 0.7 counts as full on each axis, and
  the flip reads past `corkDeadzone1` 0.25. In the air the rotation is fixed: push toward the spin to tuck (`tuckGain`, faster),
  against it to open (`openGain`, slower). Opening straightens the body: legs long, back up, arms
  out — the compact no-grab air hands over to it.

## 5. Carried over

- Clothes phase 2 — *done*: each pant leg is one tube skinned to thigh and shin (`pantLeg`), so
  the knee bends like cloth; outline hull skinned with it. Jacket black. Head from your photo:
  goggles on, black neck gaiter up to them, slouchy beanie over the ears.
- Loose feel: step 1 (your tuning pass on the body springs) and step 3.
- Halfpipe: wall-to-wall transfers untested by script; tune `HALFPIPE_*` and `WALL` in play.
- Grab anchors re-authored (crouch, indy, mute, method, stalefish); `npm run gate` passes.
- Anchors have no `spineCurl` yet — the riding hunch rides on top; author curl per grab.
- Keyboard: `STICK_RATE` and `GRAB` in `src/input/keyboard.ts` once played.
- Grab + shifty: a hand holding the board turns the whole rider through `rig.shiftyGrabTurn`
  (0.7) of the shifty, the rest twists the board under the body — before, the board yawed
  away under the hand (up to 16 cm short on nose/tail grabs). Sim side, grabs checked across
  all stick directions, tweak, shifty, switch and spins: consistent; a shifty held into the
  landing bails (52° off the line), by design.

## 6. Grabs on the bumpers (stick model 2, 2026-10-04)

The stick alone picked the hand from where it pointed, and a sideways stick sat between two
grabs, so a few degrees of thumb swapped hands. Now **LB is the left hand and RB the right**
(riding regular: front and back), and the right stick picks where the hand goes. The grab is
fixed as the hand reaches and held while both are held; push depth past `grab.tweakEnter`
tweaks it. Riding switch nothing mirrors — same buttons, same grab, "switch" in the name. A
bumper with the stick centred is still shifty; with a grab on, it isn't.

| Stick | LB — front hand | RB — back hand |
|---|---|---|
| ↑ nose | nosegrab | crail |
| ↗ | *free* | *free* |
| → toes | mute (full push: japan) | indy |
| ↘ | *free* | *free* |
| ↓ tail | seatbelt | tailgrab |
| ↙ | chicken salad | *free* |
| ← heels | melon | stalefish |
| ↖ | method | roast beef |

A free slot goes to the hand's nearest filled direction. Table: `FRONT_SLOTS`/`BACK_SLOTS`
in `src/sim/grabs.ts`. Each grab plays its own anchor exactly (no blend), board attitude
from `grab.<name>Pitch/Roll/Yaw`. Seatbelt, crail, chicken salad and roast beef are your
poses; chicken salad and roast beef reach between the legs to the **toe** edge, and their
hips were lowered (hipY) until the hand reaches in play. `npm run gate` still checks only
the original eight — it reads the four new ones as out of reach where play does not. Next:
bones (full push straightens a leg — rig work), two-hand grabs on LB+RB, the free slots.
Old takes keep stick models 0 and 1.

## 7. Butter 180s (2026-10-04)

Nose or tail press past `butter.press` plus the edge stick pivots the board on that end;
hold it for as long as the turn should go (~1 s for a 180 at `butter.yawRate` 3.2). Two
fixes made it a trick rather than a stop: up on an end the edge stick no longer bites
(`butter.edgeGrip` 0 — it scrubbed 6 m/s down to 1.5 with the board across), and the
switch latch flipping mid-pivot carries the held stick through (`ground.switchCarry` —
the smoothed press swept through zero and dropped the butter halfway). Named "fs/bs
nose/tail butter 180" (or 360, 540) in `render/tricks.ts`. Old takes pin both off.

## 8. Landing & Feel spec (2026-10-04)

Adapted to CLAUDE.md: no score, multipliers or angles on screen; tuning stays in `params.ts`
and Tweakpane; R2 is the absorb (the spec's LT stomp), L2 the speed check; surface profiles
wait until powder exists.

- **Terrain absorb** (render): the hips follow the board's up-acceleration on snow —
  `rig.terrainAbsorb`, `terrainAbsorbMax`; off during a landing's own absorb.
- **Skid** (sim): `land.skidCarry` of the touchdown yaw rate keeps turning the board on the
  snow, slowed at `land.skidDecel`; while it skids the board pivots (grip × `land.skidGrip`,
  travel keeps its line) and the landing correction waits; the carve rides out what's left.
- **Revert**: in the landing window (`land.absorbTime`) the right stick flicked the way of the
  skid turns the board round to the other stance, lined up with travel. Named "… to revert".
  A stick still held from a grab doesn't count until it has been near centre.
- **Save**: a landing sketchy only for its rotation, pushed the way that lines it up in the
  window, becomes clean and gets its speed back (`land.save`, `saveStick`).
- **Slope blend** (render): the drawn board eases from its air attitude onto the slope over
  `rig.landBlendClean` / `landBlendSketchy` instead of one tick.
- Trick names now appear when the landing window closes (0.22 s later), so revert and save show.
- Old takes pin all of it off.
- **Gap jumps** (terrain, from your big-air elevation): `KickerConfig.knuckleHeight` makes a
  kicker a separate takeoff and landing — the lip's back drops steeply to the slope
  (`backLength`, default 0.4 × lip), then the landing is its own hill, a smooth rise over
  `deckLength` to a knuckle `knuckleHeight` up, then knuckle, landing and run-out as before.
  The jump line uses it with the knuckle at half the lip (`KNUCKLE` in park.ts). A lower
  knuckle has less to drop, so the kicker's landing angle eases to keep the landing as long,
  and `LANDING_GRADE` (0.3) of that goes back as a steeper slope under it: landings ~22°
  (were 26°); more grade = steeper landings and a faster line (~+6 km/h a kicker at 1).
  Line speeds 41/45/50/56/57 km/h (were 41/44/50/57/58), all straight airs clean.
  Riding round the takeoff and up the rise onto the knuckle: from ~22 km/h on the small
  kickers, ~43 km/h on the big ones. The knuckle is dyed red. Takes keep their terrain.

## 9. Visual slope builder — to design and plan (2026-10-04)

Spec: "Camber — Terrain & Level Design Spec" (Claude Docs, https://claude.ai/artifact/FwXRXvXLWbYxoRp47dnN1q), checked against the code on 2026-10-05: build order starts from milestone 7's layout JSON for the existing park.

Parks are built in code today (`src/park/*.ts`, numbers per feature). We need a visual way
to build slopes and lines. Not started; needs a design and a plan first. Open questions:

- Where it lives: a separate editor page beside the game, or an edit mode in it. CLAUDE.md
  rules out menus and UI chrome in the game, so this needs an explicit decision.
- What it edits: grades, kickers (gap / table), corners, rails, boxes, quarters, walls —
  placed and sized by hand, with the numbers still readable and tweakable.
- What it saves: milestone 7's park JSON (`park/park.json` + loader), so a line is data,
  diffable, and takes keep replaying on the terrain they stored.
- How you test a change: ride it straight from the editor, plus `npm run airs`-style checks
  (speed into each feature, airtime, landing spot) shown while placing.
- Dependencies: the stack is locked; anything beyond Three.js and Tweakpane needs asking.

## 10. Spin landings look the right way (2026-10-04)

One rule: a backside spin lands with the head over the nose shoulder, a frontside one over
the tail's (as the takeoff stance had them; switch mirrors). With the half-turns that gives
bs 360/720 and fs 180/540 looking down the hill, bs 180/540 and fs 360/720 blind (uphill).
Render only (`render/secondary.ts`): set from the spin's direction once it passes
`rig.spinLookMin`, held `rig.landLookHold` (0.3 s) past touchdown, then the head comes
round to the riding look at its spring rate. `rig.spinLook` 0 turns it off; old takes pin 0.
Next if wanted: the shoulders follow the head partway on a blind landing.

## 11. Jump section three lanes wide (2026-10-04)

Every row of the jump line is now three gap jumps abreast: smaller on the left (`LANE_L`),
the original in the middle, bigger on the right (`LANE_R`), 15 m apart (pre-scale), the side
ones nudged ±2.5 m row by row so no line runs straight. Side kickers put their knuckle on the
row's knuckle (`laneKicker`), so every lane lands on the row's landing grade; their takeoffs
fall where their size puts them. Landing hills are 11 m across rounding off over 4, so
neighbouring lanes' hills meet: jump one lane, land the next (transfer). Three corners abreast
at the bottom, the side landings meeting between them. Rows 24 / 28 m apart (were 14 / 18),
room to switch lanes. Park 220 m wide (was 140), rail lane moved right to x 30.

`npm run lanes -- RMLMRL`: rides a route (a lane per row, then the corner) and prints speed,
airtime, landing past the knuckle. Straight lanes: all rows clean in all three; corners land
(middle and right sketchy on impact). Switching every row (bot steering, crude) makes it
through, landing a few metres short on the rise after the hardest switches — a human plans
them earlier. Terrain mesh 1.44M triangles (was 0.85M) — watch the frame rate on iPad.

## 12. Procedural park generator (2026-10-05)

Asked for: replace the home park with a seeded generator (~300 × 800 m, Shredders-like density,
hips, rails, transfers, varied steepness), validated by physics, output as layout JSON that
hand-built parks share. This runs ahead of the milestone order on request. The specs it reads
are Claude Docs, not repo files: terrain (https://claude.ai/artifact/FwXRXvXLWbYxoRp47dnN1q),
landing & feel (https://claude.ai/artifact/VU9NgwkzLEz1aPHWqDQrbr), trick input
(https://claude.ai/artifact/3BQQ2QVtCdTfnMiV8cHB3T).

Build steps: 1 layout format + old parks as layouts; 2 heightfield ground + slope heatmap +
seed in the panel; 3 speed map; 4 feature kit with yaw + design arcs; 5 spine lines; 6 Poisson
fill; 7 connection graph in a worker; 8 trajectory preview; 9 generated park as default.

Step 1 done: `src/park/layout.ts` (Layout, `toSlopeConfig`, `layoutFromSlope`),
`src/park/parks.ts` (home, slopestyle, sochi as layouts; `?park=home` is the fallback). Each
layout rebuilds its park sample-for-sample (checked over 2.6M samples), so takes are unchanged.

Step 2 done: generated ground. `src/sim/heightfield.ts` bakes a grid (2 m) from a base grade,
seeded value noise and band patches (a main segment — flat bench, run-in or steep — and a
recovery segment that gives the height back, turned up to ±25° off the fall line), sampled
bicubically (no allocation). `SlopeConfig.field` swaps it in for the plane; old parks don't set
it. `src/gen/` (config, ground, generate) builds it from a seed; `?park=gen&seed=N` loads it;
the panel's park folder has seed / regenerate / fallback and the slope heatmap
(`&overlay=heatmap`). `npm run gen-check -- 1-5`: same layout twice per seed, band shares,
steepest spot, sharpest bend. Known: patch edges overlapping can reach ~38° in small spots.

Step 3 done: speed map (`src/gen/speedmap.ts`): rows marched downhill, each cell fed from the
row above along its fall line: v² += 2g·drop − 2(μg·cosβ + k·v²)·ds, capped at the sim's
terminal speed. Checked against the headless sim riding straight down (seeds 1–2, three
lanes): within a few km/h. Overlay `speed` (colours + fall-line ticks), `?overlay=speed`; the
park folder's overlay picker replaces the heatmap toggle. Finding: straight-lining, the
generated ground hits terminal (94 km/h) after ~350 m — about half the zone; jump speeds
(40–70 km/h) are ~15% of it. Speed control is step 5's job (flats before features), with
`basePitch` the blunt lever.

Step 4 done: feature kit. Sim side: `yaw` on kickers, corners and quarters (`turned()` in
`src/sim/features.ts`), new shapes there (roller, spine, side hit), `topLength` on gap kickers
(a step-up's flat top). Generator side (`src/gen/kit.ts`): kicker sized S–XL from a speed range
at the lip — knuckle where the slowest unpopped air comes down to knuckle height, landing
angle from the middle air (−4°, 28–35° from horizontal), knuckle raised until the fastest air
(medium pop) lands on the straight; then one ride of the real rider (`src/gen/ride.ts`) moves
the knuckle so that slowest air clears it by 0.5 m. `npm run kit-check` rides each size on
12° and 20°: slowest air +0.4–0.6 m past the knuckle, clean; top speed with a full pop
overshoots L/XL (sketchy; XL on 12° bails) — a landing can't be taller than its lip here.
Step-up (rise solved down until the air reaches the top), hip (the home corner's hip scaled
S/M/L — not physics-sized yet), quarter, spine, roller, side hit, rails/boxes (straight or
flat-down, either end). The generated park shows one of each (showcase, until step 5).
Overlays: `arcs` (designed airs flown over the real terrain, touchdown by grade, knuckle post),
overview camera (`&view=top`), `&at=x,z` spawn. Turned features get no red paint and no fine
mesh columns yet.

Step 5 done: spine lines (`src/gen/lines.ts`). Three lines from the top, down the fall line
with a seeded drift (≤22°, never more than 60° off straight down), kept 40 m from lines
already traced. Features every 15–40 m of run-in by odds (kicker, step-up, hip, rail/box,
roller, spine), one hero (L/XL kicker or L hip) past 55% of the way down, a quarter pipe to
finish. Each is sized to the speed the line reaches going straight (the biggest whose slowest
design speed it beats by 15%); arriving faster is the rider's to check (L2), so the run-in must
be long enough to brake to its top speed. Speed is followed over the real surface and over each
air (designed flight, speed kept along the landing). Benches were tried and dropped: on
μ 0.06 snow an 80 m flat barely bleeds speed. Base grade now 8–10°, band blends 26 m (a crest
must bend over more than v²/g or it launches you at speed). Landing radii shrink to fit small
jumps and spines (a 1.5 m kicker's arcs used to leave a hidden 2 m step — found by the bot).
`npm run line-check -- seed [line]`: a bot rides each line, checking speed and popping. Seeds
1–3: 4 of 9 lines ridden to the end; most jumps clean, sketchy when taken fast with a full pop;
the rest are mostly the bot (loses the path after a big air, rails at an angle). `gen-check`
counts walls (rises > 0.5 m in 0.5 m going downhill): 0 on seeds 1–5. Overlay `lines`.
Known: lines can still cross across a feature; clearance is step 6. Generation ~2–3 s.

## 13. Hip jump spec (2026-10-05)

Spec: "Camber — Hip Jump Spec" (Claude Docs, https://claude.ai/artifact/1RiJ2SwEMe7eAoxdt9gg7p).
Taken: the shape. Kept: sizes and speeds (the home corner's, scaled S/M/L in the generator), the
landing grades (no EFH thresholds — they'd grade nearly every landing in the game sketchy), no
scoring tags. `src/sim/hip.ts`: constant-radius transition finishing in a straight lip, sides
cut; a table in line (0 m: pointed); the landing hangs off the lip corner and the table, cut
at the lip line, falling away from the nearest point of the table's outline — sideways, round
its end corner like a cone's shoulder, straight on as the second landing — and down the hill
with the ground. It starts over a small knuckle at 15°, steepens evenly to 33° (the shape of a
constant-impact landing), then a bottom transition. Single (left/right) or double. The home
park's middle corner is a double hip; the generator makes singles 60% of the time.
Not done (spec physics): levelling toward the predicted landing rather than the ground below;
the constant-EFH solve itself (the 15→33° ramp stands in for it).

Hip landing steepened to 30° → 45° (home park and generator): the 49° lip brings airs down at
~63°, so the spec's 15° → 33° was far gentler than what lands on it. Side-landing impacts at
14 m/s, 30° aim: 12 → 9 m/s. Most airs aimed 15° still come down on the 11.4 m table (flat,
sketchy at speed) — a narrower table would put more of them on the hip; that's a size call.

Step 6 done: clearance and fill. `src/gen/footprint.ts`: each feature's footprint is its own
raised ground (measured from its height function) plus 20 m of clear run-in before its
takeoff, 3 m margin. Line features may not overlap another line's; `src/gen/fill.ts` throws
darts for 30 more features: ≥ 30 m from any other, off the lines' paths (5 m), turned up to
60° off the fall line, sized to the straight-line speed there; side hits near the edges.
Seeds 1–3: 67–72 features, 0 overlapping footprints, about a third of the fill turned > 30°.
The lines overlay draws footprints (fill grey).

Ground steepened (feedback: after a fall a rider couldn't get going again). Base grade 8–10° →
12–15°, benches 0–5° → 5–8° (snow friction alone holds a rider below ~3.4°), fewer of them.
`gen-check` now does a restart test — from standing, straight down the fall line, metres to
30 km/h: was median 30 m with 21–28% of spots stuck, now median 18–19 m (slowest quarter 28 m),
1–6% stuck (spots inside features). Straight-lining now reaches top speed on ~70% of the zone:
L2 does the speed control, as intended. The line bot rides seed 1's lines further than before.

Step 7 done: connection graph (`src/gen/graph.ts`). From every takeoff (kicker and hip lips,
side hits, roller crests, rail ends), airs at 3 speeds across its range × 7 headings within
±30°, flown over the finished park. A clean landing links on to every feature whose lip is
downhill of it, 8–90 m away, in front of its axis (6 m + 0.6 × distance off it), reached at
its slowest design speed — or, landing on another feature's own landing, a transfer. Features
nothing leads into (not near the top, not a line's first) are dropped and the graph rebuilt;
fewer than 3 chains of 4+ links re-rolls the seed (best of 5 kept; `layout.roll`). Seeds 1–5:
roll 0 each, 50–68 features, 68–123 links, 0–1 transfers (hips are rare), 3–5 chains of 4+,
longest 8–15 links — chains cross between the planned lines and the fill. Generation now
5–10 s: runs in a Web Worker (`src/gen/worker.ts`, `load.ts`) behind a "generating park"
note, cached in localStorage per build and seed. Overlay `graph`.

Step 8 done: trajectory preview (`src/render/trajectory.ts`, park folder toggle, `&preview=1`,
any park). Riding toward a lip (nearest within 70 m and ±26° of travel): the air off it at the
speed carried less the climb and the snow, with the pop charged so far (none if RT isn't held),
touchdown coloured clean / sketchy / bail; in the air, the rest of the flight. Checked against
the real rider on the home park's middle lane: at takeoff, landings within 0.2 m of the
prediction, with and without a full pop (it was 2–13 m short until it used the full speed
along the lip's face rather than the horizontal part).

Step 9 done: the generated park is the default (no `?park`: seed 1; `?seed=N`), starting at the
top of its middle line. `?park=home` is the old park; `?park=gen&seed=N` still works. The park
folder shows the seed (and re-roll), exports the layout as JSON and loads one (`?park=file`,
kept in this browser) — the way in for hand-built parks, same format.

Speed check drawn (feedback: it should look like one — a shift, braking on the upper edge).
L2 already braked (9 m/s²); now the back foot pushes the tail round under the body — the board
pivots on the front binding (`rig.shiftPivot`), up to ~70°, the upper body stays facing down
the line — and it brakes on the uphill edge: a frontside shift on the heels, a backside shift
on the toes, whichever edge you're on as it starts (heels if flat). Spray off that edge; the
tail comes back in line on release (`render/skid.ts`, `rig.skidYaw/skidRate/skidEdge/
skidSpray`). Render only: the sim's brake is unchanged; `state.brake` mirrors L2 for the
render (not hashed — a copy of input). Old takes pin `rig.skidYaw` 0.

## 14. Talma-style reference park (2026-10-05)

Spec: `docs/talma-reference-park.md`. Built by `node scripts/build-talma.ts` into
`parks/talma-reference.json`, now the default park (`?park=gen` or `?seed=N` for the generator).
Checked by `node scripts/talma-check.ts`: the sim's rider rides each line from the top, never
braking into kickers, scrubbing into rails at their design speed.

- Terrain: 400 m, 57 m vertical, 9° base, flatter top and run-out. Rail lines are terraced:
  every terrace is the same length and drop on both lines, so decks line up; each drop is
  shaped to the rail on it (30° down sections, a bench for a flat between them).
- Jump line: three split kickers. Big takeoff by `designKicker` at the doc's lips; design
  speeds centred on the no-brake lip speed. Small takeoff touching it, sharing its knuckle
  line and landing; gap and lip searched so the slowest air clears the knuckle.
- Differs from the doc: tables 5.1 / 7.1 / 7.7 m (doc 8 / 10 / 12) — the solve, at the 10.5–12.2
  m/s a 9° line delivers; small lips 0.9 / 1.2 / 1.6 m (doc 0.8 / 1.0 / 1.0) to clear the
  knuckle. Jump line ends at z −234; the lower hill is open.
- Later: big air, halfpipe, cross-overs/side hits, atmosphere.

## 15. An intro for every park (2026-12-13) — to do

Every park gets an intro. Not started, nothing designed yet.

Open before building:
- What the intro is: a camera pass over the park's lines before the drop-in, a short text
  (park name, what it is modelled on), or both.
- CLAUDE.md allows no UI chrome beyond the trick name, the controls sheet and the editor.
  A camera intro fits that; any on-screen text needs agreeing as a new exception first.
- Data, not code (milestone 7): the intro belongs in each park's JSON, so a new park brings
  its own. Parks today: flow, hochwang, laax, lines, ridge, talma-jumps, talma-reference.

## 16. Street spots, park list and starts (2026-12-13) — plan

Decision: **one park per real spot.** Not several small spots combined into one park.
- Each real spot has its own ground, approach and run-out (Kouvola's tunnel stairs sit on
  the city's real ground). Combining spots means inventing the ground between them, and riding
  from one to the next is dead time.
- Street riding is a session on one spot: hit it, walk or winch back, again. What the game needs
  is a fast way back to the start, not a bigger map.
- A take belongs to one park, so small parks keep takes, determinism checks and the
  per-spot build scripts (`scripts/build-kouvola.ts`) small.
- Exception: spots that really stand near each other in one city can share one park on that
  city's real ground. That is one place, not a compilation.

Builds on PR #35 (`docs/street-spots-reference.md`, Kouvola tunnel stairs, winch, skating).
Merge that first; street work goes on top of it, not beside it.

### Steps, in order

1. **Merge PR #35.**
2. **Named starts in a layout.** `starts: { name, spawn, speed?, winch? }[]`, the first one the
   default. A start is where and how you drop in, nothing more. Fold `kouvola-winch.json` into
   `kouvola.json` as its second start (same build, same ground). Takes record the start index
   with the park; an old take with none uses start 0. URL: `?park=kouvola&start=1`. Open
   question: whether the mountain parks' `lines` (Hochwang's couloir) become starts too, or
   stay as they are (they are LineSpecs for the generator's graph, a different thing).
3. **Load a park's files only when it is picked.** `src/park/parks.ts` bundles every park's
   ground, trees and lifts at startup (`import.meta.glob` eager). Fine for 7 parks, not for 30
   street spots. Make them lazy like `scenery` already is, so a page carries only its park.
   Contained to `parks.ts` and the one `await` in `main.ts`.
4. **Park list.** Needs the CLAUDE.md exception below agreed first.
   - Shown at boot when there is no `?park=`, and from pause (Start).
   - Park → start, grouped: mountain, park, street (by city).
   - Gamepad first: stick or D-pad to move, A to pick, B back. Keyboard the same.
   - Picking reloads the page with `?park=…&start=…`. Everything already works through that URL,
     so nothing has to be torn down in place and no state leaks between parks.
   - Each park's entry is its name and one line of what it is modelled on, from the park's
     JSON. No thumbnails at first.
5. **Back to start.** One button returns to the current start: rider reset, winch rehooked.
   Street spots need this most; every park gets it.
6. **Park intros** (§15) slot in here: pick → intro → drop in.
7. **More street spots,** one park each, from `docs/street-spots-reference.md`.

### Proposed CLAUDE.md wording (not yet in CLAUDE.md)

> Fourth agreed exception: the park list (`render/parkList.ts`). Shown at boot without
> `?park=` and from pause. Parks and their starts only, picked with gamepad or keys; picking
> reloads the page with the park in the URL. No settings, profiles, unlocks or anything else
> behind it.

### Not in this plan

No settings screen, no progress, no unlocks, no favourites, no search. Tuning stays in
Tweakpane. If the list outgrows one screen, group it more before adding anything else.
