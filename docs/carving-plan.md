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
- The skid never turned the board in the sim: a flat 9 m/s² brake and a grip drop, with the
  board yaw drawn on top. Posture made no difference to it.
- Drawn, the whole rider tipped with the board by the edge *stick* × 0.55 rad — the same
  lean standing still as at 70 km/h, the body always square to the board. The carve
  posture saturated at 0.25 g, so any turn was a full-load pose. That is the stiff look.

## What changed

**Sim** (both flags off reproduce old takes — `BEFORE_PARAM` in `recorder.ts`):

1. `ground.carveGMax` — the turn rate is capped at this many g across the board
   (yaw ≤ g·carveGMax / speed, scaled by posture like the yaw itself). Under ~45 km/h
   nothing changes; above it carves open into long arcs instead of pulling 2 g.
2. `ground.tallCarve` up — left stick back is the sharp carve the reference has.
3. The skid turns the board (`ground.skidAngle`, `skidTuckAngle`, `skidTallAngle`,
   `skidRate`). Right stick X sets how far the board swings off its line, by posture:
   small tucked, across neutral, nearly square to the travel stood back. The board's
   heading follows that offset (`state.skidOffset`) and comes back as the stick lets go.
   The brake is then the board across the travel: `brakeDecel` × how far across it is,
   and the scrub isn't handed back to forward speed (`carveHold` off while skidding). The
   straight brake falls out of it — at ~80° the board's lateral is the travel.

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
6. The skid's yaw is the sim's now, so the drawn shifty stays for the one-stick brake only;
   the upper body counter-rotates against the skid (`rig.skidCounter`) so the shoulders
   stay down the line.

## Tuning order

Ride a slope with nothing on it.

1. `ground.carveGMax` — how hard a fast carve can pull. Lower opens fast turns up.
2. `ground.tallCarve` / `tuckCarve` — the spread between the sharp and the long carve.
3. `rig.leanGain`, `rig.leanRate` — how far and how loosely the body lays into a turn.
4. `ground.skidTallAngle`, `brakeDecel` — the straight brake's stop distance.
5. `rig.carveLoadFull`, `carveCrouch`, `driveDrop` — the shape inside the lean.
