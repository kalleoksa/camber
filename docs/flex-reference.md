# Flex: how the rider moves up and down — from the reference footage

Studied at 10 fps: the Shredders controls guide (carving, recording 3, 29.6–35 s and
60–64.5 s) and the Glacier tour (jumps, recording 2, 112–118 s, 130–137 s, 137–143 s).
Measured in camber with `npm run flex` (`scripts/flex-probe.ts`). All of this is drawn —
`src/render/secondary.ts`, stepped on the sim tick — and none of it touches the sim.

## What the reference does

**Carving.** One slow, continuous cycle per turn, about 1.2–1.5 s:

- The rider keeps sinking *through* the turn: knees and hips fold for about 0.5 s and are
  deepest roughly two thirds of the way round. There is no held pose.
- Out of the turn the legs extend over about 0.4 s. At the edge change the rider stands
  nearly straight, over the board, taller than the riding stance — a cross-over.
- The arms come up and out as the body rises through the edge change, then settle. The
  lead arm points down the line.
- Heelside: sat back, torso upright, shins against the highbacks — the ankles don't fold
  toward the toes; that is how the board gets onto its heels. Toeside: body laid forward in
  one line, knees toward the snow, arms reaching ahead.
- Tucked and fast, the rider stays low the whole way and the legs swap edges under them.

**Jumps.**

- Approach quiet and fairly tall. The crouch comes late, about 0.3 s, arms spreading.
- Off the lip the legs are fully long for an instant, arms flung up and out; the knees come
  up and the grab arrives about 0.3 s later.
- Coming down, the rider opens 0.3–0.4 s before touchdown and reaches for the snow with
  long legs.
- The landing is a deep squat reached in 0.1–0.2 s — chest to the knees, a hand at the snow
  on the big ones — held about 0.3 s, then stood out of over 0.5–0.8 s. No bounce.

## What camber did

- The carve posture was the load itself, clamped: it snapped to the full pose in 0.3 s and
  held it for the rest of the turn (hips at −30 cm heelside, −20 toeside, for 0.5–0.8 s).
- Past 50 km/h the hips held 14 cm low all the time, riding straight included.
- The pop's extension lasted 0.15 s on a soft spring: the hips got from −25 to −10 cm,
  never to a straight leg.
- A landing gave 7 cm past the reach, for exactly `land.absorbTime` (0.22 s), then sprang
  back up in 0.3 s.

## What changed

| | Param | |
|---|---|---|
| The carve posture follows the load on a spring, soft-limited | `rig.carveFlow` | An edge change swings through in ~0.4 s; full posture is approached, not hit |
| Legs sink through the turn, rise quicker out of it | `rig.carveSinkRate`, `carveRiseRate` | Deepest two thirds through; no held pose |
| Stand-up over the board at the edge change | `rig.crossOverRise`, `crossOverBand`, `crossOverMemory` | Only after a turn; riding straight it fades |
| Arms open with it | `rig.crossOverArms` | |
| Heel edge comes back toward the highbacks | `rig.highback`, `highbackSitMax`, `highbackSplay`, `highbackLean`, `highbackEdge`, `highbackFold` | The hips sit back part of the way (0.4, at most 20 cm) and the knees open along the board, so the shins come off the toes with the knees still bent. All the way (1.0) is a chair with the hips on the snow — tried, far too much. Before, the hips went 11 cm toward the toes and the shins leaned ~60° forward |
| Low hold at speed only between linked turns | `rig.crossUnderHold` (same param) | Riding straight at speed stands in the riding stance |
| Pop extension is explosive | `rig.popSnap`, `popExtendTime` 0.15 → 0.2 | Hips reach −2 cm 0.2 s off the snow |
| Landing takes the hit at once | `rig.landKick` | Part of the impact speed carries into the hips |
| Landing is deeper | `rig.absorbPerImpact` 0.022 → 0.034, `absorbMax` | 18 cm at a 5 m/s impact, floor at 34 cm |
| Landing is ridden out of | `rig.absorbRecover` | Back up over ~0.6 s instead of 0.3 |

Each new one is off for takes that predate it (`BEFORE_PARAM`).

## Tuning order

Ride S-turns on an empty slope, then a kicker.

1. `rig.carveSinkRate` — how long the legs keep folding into a turn. Lower is slower.
2. `rig.crossOverRise`, `carveRiseRate` — how tall and how quickly the edge change stands up.
3. `rig.carveFlow` — how fast the whole posture swaps sides. Lower is lazier.
4. `rig.absorbRecover` — how long a landing is ridden out of. `absorbPerImpact` for depth.
5. `rig.popSnap` — how hard the legs drive off the lip.
