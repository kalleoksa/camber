# Carving, skids and the straight brake — from the Shredders reference

Reference: a 75 s screen recording of a Shredders controls guide (carves and braking chapter,
video 2:13–3:44), studied at 4 fps. What it shows, what camber did, and what changed.

## What the reference does

Controls are the same split camber already uses: left stick is the upper body (edge, and
Y the stance), right stick the lower body (skid).

- **Left stick X — carve.** Long, round arcs. The whole body inclines into the turn with
  the board high on edge, base showing on hard heelside turns. Between turns the rider
  rises and crosses over the board, so S-turns read as a flowing rhythm, never a snap.
  Traversing, the rider stands plumb and the board edges into the hill.
- **Left stick forward — "faster, slow carves".** Compact crouch, arms forward, long arcs at
  speed, little speed lost.
- **Left stick back — "a really sharp carve".** Hips drop low and back, body laid into the
  turn (video 72–74 s: hips near boot height, both hands near the snow), tight radius.
- **Right stick X — skid.** With left stick forward only a small tail push and a slight
  check ("you can almost not see it"). Neutral, the board swings across and scrubs with
  spray. Left stick back plus skid is a **straight brake**: the board turns fully across
  the travel, the rider leans back against it, a wall of spray, and the travel stays straight
  ("not skidding side to side anymore").

## What camber did

Measured with `node scripts/carve-probe.ts` before the change:

- Turn rate at full edge was ~1 rad/s at any speed, so the radius grew with speed and the
  load did too: 0.86 g at 29 km/h, 1.5 g at 50, 2.1 g at 72 (2.4 g standing tall). Real
  carves top out around 1–1.5 g; the reference's fast carves are long arcs.
- Stand tall (left stick back) tightened the turn only ×1.15.
- The skid was a flat 9 m/s² brake and a grip drop, with the board yaw drawn on top.
  Posture made no difference to it, in strength or in look.
- Drawn, the whole rider tipped with the board by the edge *stick* × 0.55 rad — the same
  lean standing still as at 70 km/h, the body always square to the board. The carve
  posture saturated at 0.25 g, so any turn was a full-load pose. That is the stiff look.

## What changed

**Sim** (both flags off reproduce old takes — `BEFORE_PARAM` in `recorder.ts`):

1. `ground.carveGMax` — the turn rate is capped at this many g across the board
   (yaw ≤ g·carveGMax / speed, scaled by posture like the yaw itself). Under ~45 km/h
   nothing changes; above it carves open into long arcs instead of pulling 2 g.
2. `ground.tallCarve` up — left stick back is the sharp carve the reference has.
3. The skid brakes by posture (`ground.skidTuckBrake`, `skidNeutralBrake`): a slight check
   tucked, all of `brakeDecel` neutral and stood back. In proportion to the stick, the same
   either side, straight. The board's swing is drawn (`ground.skidAngle`, `skidTuckAngle`,
   `skidTallAngle`, `skidRate`, eased in the sim as `state.skidOffset`, applied in
   `render/skid.ts`): small tucked, across neutral, nearly square stood back.

   It also turns the rider (`ground.skidTurn`, `skidTuckTurn`, `skidTurnG`): the tail goes
   the stick's way and the travel comes round the other — a skidded turn. A direct rotation
   of the velocity, the board's line with it, in proportion to the stick, the same either
   side. All of it neutral, less tucked, none stood back: left stick back plus skid is the
   straight brake. The park-check bot throws its skid side to side so the turns cancel.

   The first version turned the sim's own heading by the swing and braked by how far across
   the travel the board was. It read well in a straight line and failed everywhere else: the
   brake depended on which side of a carve the tail went (nothing one way, three times as
   hard the other), a light skid over a carve made the rider faster, letting go scrubbed
   another 5 m/s as the edge bit, and with an edge set it stopped at over 1 g. The park-check
   bot could not hold a speed with it (CI: `npm run ridge`, `lines`, `laax`). Don't go back
   to it without solving those.

**Render:**

4. Lean from balance. The body tips to the felt "up" — gravity plus the board's own
   acceleration, in the board frame, eased like a body (`rig.leanGain`, `rig.leanRate`,
   `rig.leanMax`). A carve leans by its load, a traverse stands plumb, a brake leans back
   against the stop.
   The board is not the body: it is on the edge the stick asks for at once
   (`rig.edgeRoll`), and takes up the body's lean where the two agree. Through an edge
   change the board is on the new edge 83 ms after the stick while the body is still
   crossing (level at ~270 ms); the legs angulate up to `rig.legAngleMax`, past which the
   board brings the body with it. The first version rolled board and body together on the
   lean spring, and the edge change read as lag: level 480 ms after the stick.
5. The carve posture grades over a real range (`rig.carveLoadFull` up), crouches deeper
   (`carveCrouch`, `heelSitDrop`), and left stick back while loaded drives low into the turn
   (`rig.driveDrop`, `rig.driveFold`) instead of standing tall.
6. The skid's swing is drawn from the sim's eased number, by posture, the way the
   one-stick brake was: the tail round the front binding, onto the uphill edge, snow thrown,
   the body staying down the line.

## Tuning order

Ride a slope with nothing on it.

1. `ground.carveGMax` — how hard a fast carve can pull. Lower opens fast turns up.
2. `ground.tallCarve` / `tuckCarve` — the spread between the sharp and the long carve.
3. `rig.leanGain`, `rig.leanRate` — how far and how loosely the body lays into a turn.
4. `ground.skidTurn`, `skidTurnG` — how hard a skid brings the rider round. `brakeDecel`, `skidNeutralBrake`, `skidTuckBrake` — how hard each skid stops; `skidTallAngle` and the other angles are the look.
5. `rig.carveLoadFull`, `carveCrouch`, `driveDrop` — the shape inside the lean.
