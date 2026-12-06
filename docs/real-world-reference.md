# Real-world reference

Everything in camber that comes from real life rather than pure tuning: places, open data, physics,
snow, park standards, the rider's body and the board. Each entry says where the number lives so it
can be checked or retuned. Where the game departs from real on purpose, it says so.

Game-world references (another game's park tour) are in `docs/backcountry-reference.md`; they are
not real life and are not repeated here.

---

## 1. Places

### Laax, Switzerland — the main park (`?park=laax`)

- **Ground:** swisstopo swissALTI3D 2019, 2 m. It is the slope south of the Crap Sogn Gion top station, beside the
  superpipe's trench (x ≈ −135), where the hill falls 40–70° on the left (`scripts/import-dem.ts`, `scripts/build-laax.ts`).
- **Frame:** the top centre is at LV95 E 2735540, N 1188563, with the fall line on a bearing of 175° (`LAAX_FRAME`,
  `scripts/swisstopo.ts`).
- **Grounds:** `laax` covers 360 × 700 m plus a 60 m margin at 2 m; `laax-around` covers 1600 × 1750 m at 4 m.
- **Trees and backdrop:** swissSURFACE3D raster (0.5 m surface model) minus swissALTI3D gives each tree's
  height (`scripts/import-scenery.ts`).
- **Lifts:** swissTLM3D 2026-02, layer `TLM_UEBRIGE_BAHN`. Station and pylon positions are real. Their sizes are
  typical for the kind of lift, e.g. a chair has 11 m pylons, a 5 m gauge and an 18 × 8 × 8 m station
  (`scripts/import-lifts.ts`).

### Hochwang, Schanfigg (Graubünden) — the backcountry zone (`?park=hochwang`)

- **How it was picked:** from swisstopo's ski-touring map (`ch.swisstopo-karto.skitouren`). I scanned its couloir
  routes for a long walled couloir with open trees within 2 km, using slope and canopy maps made from
  swissALTI3D and swissSURFACE3D. The winner is the NW couloir, SAC ski route 4886.
- **Ground:** swissALTI3D 2023, 2 m, 42 one-km tiles.
  - `hochwang` covers 1200 × 2250 m plus a 60 m margin at 2 m.
  - `hochwang-around` covers 2400 × 3800 m at 8 m.
- **Frame:** the top is at LV95 E 2767758, N 1194385 (150 m right of the col), bearing 325° (`HOCHWANG_FRAME`).
- **Trees:** 10,845 real trees within 150 m of the zone. A tree counts if the surface stands at least 3 m above the
  ground and the point is a crown peak, not a flat roof.
- **Measured from the data** (`scripts/build-hochwang.ts`):

  | Feature | Measured |
  |---|---|
  | Couloir floor | 12–20 m wide, 37–41° for the first 500 m, easing through 35° to 26°; traced at 1 m |
  | Couloir right wall | 52–66° rock |
  | Face left of the couloir | 40–45° open slope, with narrow chutes through rock |
  | Right bowl | 20–35°, perched above a cliff band with tree-filled slots |
  | Basin under the couloir | 10–20° |
  | Glades | spruce and larch 5–20 m apart on ~10° |
  | Whole zone | 665 m drop, 16.5° mean grade |

### Sochi 2014 Olympic slopestyle (`src/park/sochi.ts`)

- **Source:** the FIS plans of Aug 2013. The course is 635 m long with a 151 m drop: three jib sections, then three
  twin kickers with 15/18, 15/18 and 19/22 m tables.
- **Layout:** read from the published renders. The rails and boxes are a reading of those renders, not surveyed.
- **Landings:** ~0.45 rad (~26°), "where real park landings sit".

### Talma Ski, Sipoo, Finland (`docs/talma-reference-park.md`, `scripts/build-talma.ts`)

- **Public figures:** 55 m vertical, longest slope 450 m, a lap of ~1:30.
- **Other inputs:** local knowledge and a drone photo.
- **Assumed:** feature sizes from comparable European parks (e.g. Kitzsteinhorn).
- **Taken from the doc:** lips of 1.5/0.8, 1.8/1.0 and 2.2/1.0 m, and jumps 35 m apart (the doc gives 25–40 m).

---

## 2. Open data pipeline (swisstopo)

All of it is free open data from `data.geo.admin.ch`. The STAC catalogue is at `data.geo.admin.ch/api/stac/v0.9`.
Tiles are 1 km, named by their south-west corner in LV95 km (e.g. `2735-1188`). Each tile has its own survey
year, so take the newest.

| Dataset | Resolution | Used for | Script |
|---|---|---|---|
| swissALTI3D | 2 m | bare ground (DTM) | `import-dem.ts` |
| swissSURFACE3D Raster | 0.5 m | surface incl. trees (DSM) → tree heights, forest share | `import-scenery.ts` |
| swissTLM3D | vector | lifts: stations and pylons | `import-lifts.ts` |
| SWISSIMAGE | 2 m | orthophoto, for reading the site only | — |
| Ski-touring map (SAC routes) | vector | finding couloirs | — |

- **Game frame:** −Z runs down the bearing and +X is to the right looking down it, with the origin at the frame's
  top (`frame()` in `scripts/swisstopo.ts`).
- **Snow softening:** a 3 m Gaussian (`snow: 3`). Snow cover and grooming fill everything smaller than that, so the
  stored ground is an approximation of the snow surface, not summer rock.
- **Trees under 3 m** (`treeMin`) count as buried in snow and are left out.

---

## 3. Physics

| What | Value | Real basis | Where |
|---|---|---|---|
| Gravity | 9.81 m/s² | real (since 2026-10-02; earlier 16 with parks at 0.61 scale) | `params.world.gravity`, `src/park/scale.ts`, `docs/plan.md` §1 |
| Snow friction | μ 0.06 | waxed base on groomed snow (no source cited); a glide angle of ~3.4° | `params.ground.friction`, `src/gen/config.ts` |
| Powder friction | ×2.5 → μ 0.15 | the base ploughs instead of gliding; a glide angle of ~8.5° | `params.powder.friction` |
| Air drag | 0.00098 /m | **departs:** below a real rider's, scaled ÷1.63 with the parks; raising it back is open | `params.ground.drag`, `docs/plan.md` §1 |
| Panel friction | 1.5 m/s² | plywood under a waxed base | `params.panel.friction` |
| Wallride gravity | 0.35 × | **departs:** real riders carry a wallride on momentum | `params.wall.gravityScale` |
| Airtime | 2.3–3 s | real-scale kickers; spin rates are sized for this | `params.air.spinTakeoff` |

### Takeoff speeds against real (`docs/plan.md` §1)

| | sim | real |
|---|---|---|
| small kickers | 43–48 km/h | L park jump ≈ 43 km/h (Swiss study, 2023) |
| big kickers | 51–58 km/h | XL park jump ≈ 49 km/h; contest 20 m tables 60–70 km/h |
| corner | 59 km/h | slopestyle up to ~90 km/h |

**Departs:** the Hip Jump Spec's speeds (S 8–11 … XL 17–21 m/s) landed sketchy in the sim. Its XL 30° landing was set
to 26° (`src/gen/config.ts`).

---

## 4. Snow on steep ground (`src/sim/rock.ts`)

Rock shows by slope *and* shape. One rule serves the sim and the terrain mesh: what is drawn as
rock can't be ridden. The board on rock (`rock.bail`) is a crash; down on rock you slide off it
and only get up on snow. Groomed piste never has rock.

- **Open slopes** hold snow to about 45–55°. From 50 to 60° it sloughs frequently; above ~60° it sloughs
  continually and rock shows.
  - Avalanche Canada: loose avalanches at 50–60°, small slabs at 45–55°, constant small sloughs at 60–90°.
  - Fredston & Fesler: snow continually sloughs above ~60°.
  - 96% of avalanches release between 30 and 50° (Avalanche Encyclopedia).
- **Snow-cover models** remove snow above a cutoff: Winstral and Gruber at 50°, Machguth at 60°. SnowSlide
  (Bernhardt & Schulz 2010) uses a holding depth that falls exponentially with slope, starting from 25°.
- **Shape matters as much as angle.**
  - A hollow (a couloir floor, the foot of a wall) collects slough and wind-blown snow, so it stays filled even
    when steep.
  - Ribs and edges are scoured, so rock shows on them earlier.
  - Laser scans of a rock face found no general fall of snow depth with slope, and snow on patches up to 80°.
- **In the game:** rock runs from `rock.from` 50° to `rock.to` 60°. The line moves up to `rock.hollowMax` 10° either way
  with hollowness read over `rock.hollowR` 12 m.
- **Cliff shape:** snow fills only what it can hold, so on import the ground goes back to the survey's own 2 m
  where the softened slope passes 50–60° (`rock` in `scripts/import-dem.ts`, Hochwang only). Cliffs keep their
  steps and buttresses; snow slopes stay smooth.
- **Backdrop:** the far backdrop (`src/render/scenery.ts`) keeps 35–48°. Its 10–40 m grid flattens slopes, so the
  lower numbers make up for that.

Sources:
- [Avalanche Canada glossary: slope angle](https://avalanche.ca/glossary/terms/slope-angle)
- [Utah Avalanche Center (citing Fredston & Fesler)](https://utahavalanchecenter.org/blog/16386)
- [Avalanche Encyclopedia: slope angle](https://avalanche.org/avalanche-encyclopedia/terrain/slope-characteristics/slope-angle/)
- [Bernhardt & Schulz 2010, SnowSlide](https://research-groups.usask.ca/hydrology/documents/CRHM_papers/Bernhardt_Shultz_2010.pdf)
- [Snow on a steep rock face, terrestrial laser scanning (Frontiers in Earth Science 2015)](https://www.frontiersin.org/journals/earth-science/articles/10.3389/feart.2015.00073/full)

---

## 5. Park features

- **Halfpipe:** 0.28 rad, about a real pipe's 17° (`src/park/park.ts`).
- **Jib tables:** as in the Sochi plans (`park.ts`).
- **Hip Jump Spec research section:** EFH grading, straight lip and knuckle rules (`docs/jump-designs-spec.md`,
  `src/gen/config.ts`, `src/sim/hip.ts`).
- **Rails:** keep a human height above the snow at every park scale; only lengths scale (`scalePark`).

---

## 6. Rider and board

- **Forearm:** 0.33 m, with 0.66 m adult shoulder-to-grip (`params.rig.forearm`). The other segment lengths are
  unsourced.
- **Elbow freedom:** real freedom wants a reach of 0.85 or below, i.e. 17 cm of pole radius against 12 cm at 0.93
  (`params.grab.reachWarn`).
- **Board:** a directional freeride shape from your spec sheet, sized past the 160W (`src/render/board.ts`).
  - 1.62 m long, 0.264 m waist, 22.2 mm sidecut depth, 1.17 m running length, 4 mm camber, 13 mm thick.
  - Grab anchors were authored on a 1.55 m board, 0.29 m wide at the edges (`src/render/rig.ts`).
- **Bindings, boots and outfit** come from your reference photos (`board.ts`, `outfit.ts`, `docs/rider-look.md`).
  - Outfit: hood, goggles, mask, shell, pants, mitts, camo.
  - Cloth sheen is the soft pale edge real fabric shows.
- **Head:** riders look down the hill (`params.rig.rideHeadYaw`).
- **Rail-slide poses:** a first pass from reference photos. Two are marked to refine against footage (`src/render/poses.ts`).
- **Riding claims behind the two-stick controls** (`docs/two-stick-controls-spec.md`):
  - a diagonal is a pressed slash;
  - nollies are weaker than ollies;
  - edging is ankles and knees.

---

## 7. Not from real life (yet)

These are tuned by feel with no real source cited. Check here first if a real number turns up.

- Snow friction μ 0.06 and powder ×2.5. Both are plausible, but nothing is cited.
- Edge grip, carve yaw rates, pop speeds, spin and flip rates.
- Audio: every layer is driven by speed and state, with no recordings or measurements behind it.
- Backdrop rock 35–48°.
- Most rig segment lengths.
