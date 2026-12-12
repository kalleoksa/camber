# Camber — Slow-Spin Style Reference (Ruka clip)

Dec 12, 2026 · Source: Instagram reel (sebby_k_, Ruka), screen recording, 7 s. Times below are
recording time. Stills in `reference/ruka-slow-spin/`.

## What the clip shows

One kicker air: low toeside approach, pop, roughly a 360 (back → front → back to camera; the
camera pans, so the count is a read, not a measurement), one-hand toe-edge grab tweaked until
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
| 2.2–3.8 | Grab + tweak | One hand on the toe edge near the front foot, held ~1.5 s (~40% of the air). Tweak blooms over ~0.7 s to the board near vertical, base to camera. Only ~90° of rotation in this 1.5 s |
| 3.8–4.3 | Release, spot | Quick release, arms wide again, head already on the landing; the last ~90° comes back at speed |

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
- Japan anchor exists as the tweaked mute.

## Gaps against the clip

| # | Clip | Camber now | Change |
| --- | --- | --- | --- |
| 1 | Rotation drops to ~⅓–½ under full tweak | `air.extendMultiplier` 0.85 — the tweak barely reads in the spin | Param: 0.85 → ~0.45 |
| 2 | Tweak blooms over ~0.35 s real | `grab.tweakRate` 10/s, near instant | Param: → ~4/s. Keep `grab.tweakRecover` 14 so release stays quick |
| 3 | Board near vertical to the torso at peak | Japan: `boardPitch` 0.91, `tweakRoll` 1 × `tweakRollMax` 0.6 rad | Anchor + param: `grab.tweakRollMax` → ~1.1, japan `boardPitch` up toward ~1.3, re-check reach in pose mode |
| 4 | Knees to chest before the grab | `rig.airCrouch` 0.22 m | Param: → ~0.30 |
| 5 | Arms wide ~0.3 s off the lip | `rig.lipSpreadTime` 0.12 s | Param: → ~0.25 |
| 6 | Opens and spots ~0.5 s before touchdown | `rig.openTime` 0.3 s | Param: → ~0.4 |
| 7 | Free arm fully extended and high through the whole grab | Per-anchor back arm; japan's is bent (`backElbow` 0.68) | Anchor: straighten and raise the free arm on japan and mute |
| 8 | Approach: deep, chest over toe edge, hands by the knees | `rig.carveCrouch` 0.12 m; arms from the loose-body springs | Param: `rig.carveCrouch` → ~0.16; hands-low is a crouch-anchor edit |
| 9 | Torso laid out mid-air, board fairly flat | No driver: a lay-out today is a real cork (board tilts too) | Try a mellow cork first (partial stick Y). Build only if that reads wrong — see below |

Items 1–8 are params and anchor data: no code, no new state, replays of old takes are
unaffected unless the preset is loaded.

## Plan

1. **Preset, not defaults.** Put items 1, 2, 4, 5, 6, 8 in `presets/slow-style.json` so it A/Bs
   against `default.json`. Change defaults only once it wins on the hill.
2. **Japan and mute anchors** (items 3, 7) in pose mode, against stills 06–08. Anchors are data
   and can move any time; check the reach doesn't regress (the twist note in `poses.ts`).
3. **Ride it** on a jump with ≥1.5 s real air. The test is the clip's rhythm: fast first
   half-turn, visible park under the tweak, resume after release, land square.
4. **Lay-out (item 9), only if step 3 shows the need.** A render-side `airLay` spring in
   `secondary.ts`: spine pitch toward horizontal driven by airtime fraction and fading before
   `openTime`, board untouched. Render only, so sim, landing and determinism are unchanged.
   One file plus params — inside the working agreement, but it is new behaviour, so it waits.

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
