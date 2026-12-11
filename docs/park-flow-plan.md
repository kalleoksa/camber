# Park flow: what Shredders' parks do, and how to get it in camber

`docs/backcountry-reference.md` says what stands where in the Glacier parks. This is the
rhythm of riding them — how often something happens, at what speed, in what order — measured
from the same two recordings, set against camber's parks today, with a plan.

## 1. How it was measured

Both recordings at two frames a second (939 frames). On each, the game's own HUD was read:
the trick names as they appear, the trick's points counter, and the speed. A hit is counted
when the points counter starts again from near zero, or a new `AIR` or rail name appears.

- Times are good to about half a second.
- A few airs are counted twice when the counter is misread; pairs 2 s apart are treated as one.
- Features ridden without a trick (a roller, a banked turn) are not counted, so the real
  cadence is a little denser than this.
- The speed was readable on 13% of frames (104 readings).
- One rider, the park's designer, riding each line once and well.

## 2. The rhythm

| Run | Hits | Something happens every | Speed, km/h |
|---|---|---|---|
| Bottom park, left — the rail line | 8 in 29 s | 4.5 s (2.5–6.5) | 57–81, median 64 |
| Peak spawn, top — large and XL jumps | 6 in 31 s | 6.5 s (4.5–7.0) | 34–80, median 54 |
| Peak spawn, trees — jibs and medium hits | 9 in 36 s | 4.0 s (2.5–8.5) | 25–88, median 71 |
| Top park — pipe, hips, transitions | 11 in 62 s | 7.2 s (3.0–10.0) | 35–74, median 57 |
| Main glacier | 3 in 10 s | 5.0 s (4.0–6.0) | 49–70, median 61 |
| Bottom park, right — bowl, hip, step-up | 11 in 68 s | 6.2 s (4.5–9.0) | 26–85, median 62 |
| XL jump line | 9 in 58 s | 7.0 s (5.5–9.0) | 56–99, median 67 |
| Backcountry spawn (recording 1) | 7 in 42 s | 7.0 s (6.0–8.0) | 58–76 |

Across all of it: **a hit every 6.0 s** (half of all gaps are between 4.5 and 7.6 s), at a
median **62 km/h** (half of all readings between 55 and 68).

A big air there lasts 2.1–2.9 s (measured for the flips). So on a jump line, a 6.5–7 s beat
is roughly 2.5 s in the air and 4 s on the snow — about 70 m from touchdown to the next lip
at 62 km/h. There is no stretch of plain riding longer than 10 s inside any run.

## 3. The rules behind it

1. **One beat per kind of feature.** Rails come every 2.5–5 s, medium hits and jibs every 4–5 s,
   big jumps every 6.5–7 s. The beat is time, not distance: faster sections space further.
2. **No dead ground.** The longest gap inside a run is 10 s. A landing's run-out is the next
   feature's run-in.
3. **A run is 8–11 hits and about a minute.** Shorter (the glacier, 3 hits) only as a link
   between two runs.
4. **Sections, not a shuffle.** A run is two or three sections of like features: rails feeding
   XL jumps; XL jumps then jibs in the trees; pipe, then hips, then a snake run. Never
   jump–rail–jump–rail.
5. **Size follows pitch.** The big airs are where the hill is steep; the flat, treed ground
   gets jibs and small hits that need little speed.
6. **Speed is designed along the path.** One feature early in a run sets the speed for the
   rest (the pipe-side rails, the glacier's step-down). Each landing is sized to hand on what
   the next takeoff needs — which is also how the real Laax kicker line works
   (`docs/laax-park-plan.md` §4).
7. **A choice at most features.** A quarterpipe beside a jump, two takeoffs into one landing, a
   snake run that is a jump or a rail line. The same path rides differently at different speeds.
8. **Every run ends in a way on.** A gap, a hip landing or a transfer into the next zone,
   never a flat stop.

## 4. Camber today

Time between hits, from each line's spacing and the speeds the check bot arrives with.

| Park, line | Features | A hit every | Speed, km/h |
|---|---|---|---|
| Laax, pro kicker line (after §5 step 2) | 11 | 5.5 s (2.7–9.3) | 34–70 |
| Laax, lower P60 (after §5 step 2) | 7 | 3.5 s (1.4–8.7) | 39–56 |
| Flow, jump line | 8 | 5.6 s (3.6–6.8) | 29–48 |
| Flow, wall line | 9 | 3.8 s (2.0–5.4) | 31–59 |
| Flow, transition line | 12 | 3.4 s (1.0–6.4) | 24–56 |
| Laax, meadow | 4 | 8.6 s (8.5–9.6) | 37–44 |
| Ridge, ridge to gully | 3 | 10.9 s (7.5–14.3) | 46–68 |
| Lines, A / B | 3 | 12.2 s (9.1–15.2) | 41–42 |
| Laax, backcountry | 4 | 24.9 s (13.7–26.0) | 30–37 |

What that says:

- **The beat is already right in two places.** The Laax kicker line and the flow park's jump
  line sit on the reference's 5.5–7 s.
- **The flow park is the right rhythm at two thirds of the speed**: a median 36–47 km/h against
  62. Its features are sized for that, so it reads as a small park ridden busily.
- **The other lines are too sparse**: 9–25 s between hits on the ridge, the lines park and
  Laax's meadow and backcountry. Those are the dead ground rule 2 forbids.
- **Runs are short.** Outside the flow park no line has more than four features; the
  reference's have 8–11.
- **Sections exist only in the flow park** (jibs first, then jumps), and only Laax's kicker line
  ends in a way on: its last landing is where the backcountry line starts.

## 5. Plan

1. **A flow report. Done.** `npm run flow-report [park]` (`scripts/flow-report.ts`): for every line,
   the hits, the time between them, the longest gap and the speed, from where the features
   stand and the speeds the bot reached them at, flagged against §3 (beat 4–8 s, no gap over
   10 s, at least 8 hits).
2. **Laax P60 as the first flow line. Built.** Piste 60 turned out to run straight down the
   kicker tables, so the Pro Kicker Line is P60's top, and the run is three sections
   (`docs/laax-park-plan.md` §5):
   - **Drop-in rails**: a wide box and a bar on the run-in beside the MiniPipe, as the
     reference's XL line starts down its pipe's side deck.
   - **Kickers**: four tables at 59–65 km/h.
   - **Jibs**: a roller at the last landing's foot, then four shaped rails 44 m apart on one
     straight chord, at 55 km/h.
   - The top run is 11 hits in 66 s, one every 5.5 s, no gap over 9.3 s, median 56 km/h. The
     reference: 8–11 hits in about a minute, 6.0 s, 62 km/h.
   - **Lower P60**: a roller, two jibs, a step-down, two kickers and a quarterpipe, at
     39–56 km/h.
   - Rule 7, a choice at most features: every table has a second, smaller takeoff and a rail
     to the knuckle beside the first.
   - What was wrong before: the rails were set for 40 km/h, so the rider scrubbed from 64
     after the last landing — the opposite of rule 6. They hold at 55, and held at 66 when
     tried; the window had been set too low, the rail kit needed no change.
   - The mountain under the jibs is lumps — the fall line swings 40° either way within 20 m —
     and no rail was met on it. A groomed trail (`FieldConfig.trails`) is what made it
     rideable; a real park run is a piste, and so is this now.
   - **Left:** the two sections are checked as two lines (the lower one braked into, the top
     one not), so the report shows them apart; and lower P60's rail-to-step-down is 1.4 s,
     tighter than rule 1's 2.5 s.
3. **Fill the dead ground on the lines that have it.** Laax's meadow and backcountry, the ridge,
   the lines park: add rollers, side hits and jibs between the existing features until the
   report shows no gap over 10 s. Small things only — they keep the beat without needing
   speed (rule 5).
4. **Teach the generator the beat.** In `src/gen/config.ts` a line's features are spaced by
   distance (`lines.spacing`, 15–40 m) and drawn from one flat `mix`. Space them by time
   instead (a beat per kind, × the speed there), and lay a line out as sections — jibs, then
   jumps, then a hero where the pitch is steepest (`lines.hero` already places one) — ending
   on a feature the connection graph links onward. This changes every generated park, so it
   comes last and behind the report.
5. **Bring the speed up where the ground allows.** The reference rides at 55–68 km/h; the flow
   park at 36–47. Sizing features one step up (M to L) on the steeper lines is the lever;
   whether that feels right is for the pad.

## 6. Decisions

- **Where first.** Recommended: Laax's P60 (step 2). It is the one place a real run is known to
  exist with nothing known about its layout, so a line built to these rules is the honest
  stand-in.
- **A stand-in on real ground.** P60 built this way is invented, like the meadow line now. If
  Laax should hold only what is real, do step 3 and step 4 first instead.
- **The generator.** Step 4 changes generated parks for every seed. Say if seeds should stay
  as they are.

## 7. Not taken

Scores, the flow meter and the trick list are how the reference was measured here, not
things to copy (`CLAUDE.md`: no scoring). The 1440s and triple corks are its game numbers;
camber's real-scale air fits 360–720 on the big jumps (`docs/backcountry-reference.md`).
