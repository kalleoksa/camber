# Camber — Backcountry Reference (Glacier tour)

Dec 4, 2026 · Source: [https://claude.ai/artifact/MiNAxCxkZw6wJEgRP3P8Ly](https://claude.ai/artifact/MiNAxCxkZw6wJEgRP3P8Ly)

## Overview

Camber's first backcountry zone should be a terrain-shaped line of large jumps off its own peak: a drop to a butter pad, a natural transfer, tree-lined jumps and a banked jump to hip. This doc takes that idea from a park-designer tour of another snowboard game and turns it into feature types, sizes and a build plan for camber.

**Source:** [Shredders' Glacier — Tour & Gameplay w/ the Park Designer](https://www.youtube.com/watch?v=BujeBungrb0) (Shredders channel, 10:23). Kalle's screen recording covers two chapters: *Glacier area overview* (0:00–1:57, drone flyover) and *Backcountry spawn tour* (1:57–~3:05, one ridden run). Timestamps below are video time.

**What's observed:** zone layout, feature types, line choices and on-screen speed (km/h readout) from frames every 5 s and the narration.

**What's estimated:** every size. The video gives no dimensions; sizes are read off the rider (≈1.8 m) in frame and should be treated as starting values, tuned by riding.

**How to use it:** as a reference for feature types and terrain feel. Camber's layout is its own — this is not a rebuild of the Glacier map.

## Area overview

The area is one big park down the middle with natural terrain on both flanks, and every flank line feeds back into the park. That layout idea is the part worth taking: backcountry is not a separate map, it's the edges of the park hill.

| Zone | Where | What's in it | Video time |
| --- | --- | --- | --- |
| Modified halfpipe | Top, centre | Classic pipe in the middle, rails along the decks, extra transition options at the sides | 0:30–0:39 |
| XL jump line | Below the pipe | Big kickers with a quarterpipe option at the end | 0:39–0:44 |
| Boardercross + park | Top, right | Banked course alongside more park features; a backcountry area above it | 0:44–0:54 |
| Ice section | Middle | Exposed ice shapes with several lines through them | 0:55–1:04 |
| Mini pipe with jibs | Middle, beside the ice | Low pipe with rails and boxes on its walls | 1:04–1:11 |
| XL backcountry line | Upper left | Natural jumps that reconnect with the park in the middle | 1:11–1:18 |
| Lower park | Bottom | Small standard features left, big flowy creative features right, a skate-bowl dish in the middle | 1:18–1:35 |
| Medium backcountry | Right side, full height | Medium natural jumps running down the whole right edge | 1:35–1:44 |
| Backcountry peak | Far left, own summit | XL and large jumps up top, medium jumps lower down | 1:44–1:57 |

Visible throughout: chairlift up the centre, red fencing on park edges, and blue lines marking every lip and coping.

## Backcountry spawn run

The run is about 50 s of riding: six features in a row, each landing feeding the next takeoff, with speed held from start to finish. It starts on its own small peak at the far left of the area, and the zone holds large and XL natural features with a few line choices; the designer takes the far-left line.

| # | Feature | What happens | Speed on screen | Video time |
| --- | --- | --- | --- | --- |
| 0 | Spawn | Drop in off the peak, short carve to build speed | 32 km/h | 1:57 |
| 1 | Big drop to butter pad | Drop off a convex roll onto a flat pad, land and butter or pop again | ~63 km/h | ~2:02 |
| 2 | Natural transfer | Air from one face across to another at an angle, not in line | ~100 km/h | ~2:07 |
| 3 | Backcountry jumps by the trees | Ordinary natural kickers with trees close to the flight path; a branch can be tapped or flown through | 52–99 km/h | ~2:12–2:22 |
| 4 | Last big jump | Biggest air of the run; the narration says to keep speed into it | 74–92 km/h | ~2:22–2:32 |
| 5 | Banked jump to hip | Flattens out into a banked turn that kicks up to a hip; the run ends at the base | 68–75 km/h | ~2:37–2:47 |

Tricks seen: FS/BS 180s and 360s, a double FS cork, an SW FS 1440, BS rodeos, with indy, melon and method grabs. Which trick went off which feature is approximate: the frames are 5 s apart.

## Feature types in camber

Camber can already build almost every feature in the run from existing generators; the real gaps are trees, a closed bowl and an ice surface. Status below is from `docs/obstacles-plan.md` and `src/sim/terrain.ts` as of today.

| Seen in the video | Camber equivalent | Status | Gap |
| --- | --- | --- | --- |
| Big drop to butter pad | Cliff / drop + a flat Table block at the landing's foot (0–3°, 8–12 m long) | Built (drop); pad = layout only | None. Butters exist (milestone 6), the pad just gives them room |
| Natural transfer | Corner or step-down hip, shaped with Mound noise so it reads as terrain | Built; step-down hip not in the generator yet | Noise shaping on landings must still pass the EFH solve |
| Backcountry jumps | Booter, knoll, roller | Built; generator natural zones give 30–36° pitch for ~40 m | None |
| Trees close to the flight path | — | **Missing**: no trees in the sim or render | Needs a decision: render-only trees, or colliders (bonk / bail) |
| Last big jump | Booter, XL preset, or big-air kicker | Built | Speed budget, see next section |
| Banked jump to hip | Berm into a hip | Both built | Berm keeps ≥ 90% of speed only up to ~10 m/s; the video rides it at ~20 m/s |
| Mini pipe with jibs (overview) | Mini pipe + rails on its decks | Built | None |
| Skate-bowl dish (overview) | Hip quarters joined in a ring | Inside corners ride; a closed ring is not built | New layout of an existing block |
| Ice section (overview) | — | **Missing**: surfaces are snow, rail, wall, quarter only | New surface type = sim change; ask first |

## Speed and scale

Target 50–70 km/h (14–19 m/s) at the big takeoffs, not the video's 100 km/h: camber is tuned to real speeds, and the video's numbers are arcade numbers.

|  | Video | Camber today | Real reference |
| --- | --- | --- | --- |
| Big takeoffs | 63–102 km/h | Big kickers 51–58 km/h, corner 59 km/h, booters 29–58 km/h | XL park jump ≈ 49 km/h; slopestyle up to ~90 km/h |
| Gravity | Unknown | 9.81 m/s², real-size parks (`docs/plan.md` §1) | 9.81 m/s² |

**Vertical budget (estimate, to be checked with the speed check):** frictionless, 19 m/s needs 18 m of drop; with drag and edge losses, budget 25–35 m of run-in above the last big jump. Six features with run-outs between them puts the whole line at roughly 90–110 m vertical over 400–450 m, about 13° average, with drops at 30–36° like the generator's natural zones.

**The berm is the speed limit.** The banked jump to hip is reached late in the run at the highest speed, and today's berm keeps its speed only up to ~10 m/s. Either fix the berm for ~18 m/s first, or put a run-out that bleeds speed in front of it.

## Look

The features read as part of the mountain because nothing sits on top of the slope: every lip, landing and bank is cut into smooth terrain.

- **Shaped, not placed.** Takeoffs rise out of the slope with no visible base; landings blend into the fall line on both sides. In camber terms: wide side fades on every block, and Mound noise only between features, never on a lip or landing.
- **Lip marking.** A thin coloured line along each lip and coping, so takeoffs read from far up the run in flat light. Cheap and worth copying as an idea; pick camber's own colour.
- **Trees as speed and scale cues.** Small groups of spruce sit right beside jumps, close enough to the flight path that the rider passes branches mid-air. That gives the eye a fixed reference for height and speed, which open snow lacks.
- **Flat-light shadows.** Long soft shadows from a low sun do most of the work of showing terrain shape.
- **No backcountry fencing.** Red fencing marks the park only; the backcountry peak has none, which is part of why it feels wild.

## What not to take

- **Scores and meters.** Line score, points per trick, the flow bar: camber has no scoring (`CLAUDE.md`). The trick name fading in low on screen is the only text, and it never carries a number.
- **"TWEAKED" stamps and the speed readout.** Both are UI chrome camber doesn't have.
- **Boardercross.** A race course; camber has no races. Its banked turns are still useful as berms in a freeride line.
- **The layout itself.** Zone order, the map and the area's look stay theirs. Camber's backcountry is its own hill, built from camber's feature catalogue.
- **Arcade speeds.** See Speed and scale.

## Proposed camber line

One line, six features, its own park file: a peak face of about 100 m vertical over 450 m, separate from Talma (Talma's 60 m hill is too small for it). All sizes are estimates, sized by the speed check.

| # | Feature | Camber block | Size (estimate) | Design speed |
| --- | --- | --- | --- | --- |
| 1 | Drop-in | Natural zone pitch | 30° for ~40 m off the peak | — |
| 2 | Drop to butter pad | Cliff / drop + flat Table | 4–6 m drop; pad 10 m at 2° | 12–14 m/s |
| 3 | Natural transfer | Step-down hip or corner, Mound-shaped | β 45–60°, 2–3 m drop | 14 m/s |
| 4 | Two tree jumps | Booters, spruce 3–4 m off the flight line | Lip 1.5–2 m, 12–15 m air | 14–16 m/s |
| 5 | Last big jump | Booter, XL preset | Lip 2.5–3 m, 18–22 m air; 25–35 m run-in above | 17–19 m/s |
| 6 | Banked jump to hip | Berm into a 90° hip | Bank 45–60°, radius 12–15 m; hip lip ~2 m | ≤ berm limit |

A second, medium line beside it (sharing the run-outs, so riders can switch) can follow once this one rides well.

**Decisions for Kalle before building:**

- [ ] Trees: render-only first, or colliders now (bonk on a branch, bail on a trunk)?
- [ ] Berm: fix it for ~18 m/s, or slow the rider before it?
- [ ] Park file name, e.g. `parks/backcountry-peak.json`

**Build steps:**

1. Terrain: the peak face, drop-in and run-outs; nothing on it yet.
2. Drop to butter pad, then the transfer. Ride before going on.
3. The two booters, with trees as decided.
4. The last big jump with its run-in.
5. Berm into hip, after the berm decision.
6. Look: lip lines, tree groups, low-sun shadows.

**Prompt (per step):**

```
Read the backcountry reference doc (docs/backcountry-reference.md), plus docs/feature-catalogue-spec.md, docs/jump-designs-spec.md and docs/obstacles-plan.md for context.

Build step <STEP> of the backcountry peak line as a hand-built layout.

Rules:
- Use the existing generators and blocks (cliff/drop, booter, step-down hip, corner, berm, hip, Mound); this is a layout, not new generators. If a feature can't be built from existing blocks, stop and tell me.
- Sizes as listed, tuned only through parameters; landings solved with EFH, never hand-set.
- Validate with the speed check: each feature reached within its design speed when ridden without braking.
- Output the layout JSON to the park file we agreed; don't change the default park.

Start in plan mode. After building, tell me which features failed the speed check and what to ride.
```
