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
- **The park itself:** the Pro Kicker Line, the Superpipe and the MiniPipe are built on the ground's own
  earthworks, placed from OpenStreetMap's outlines (`parks/reference/laax.json`, `npm run osm`). The rest is
  invented so far. Where each real feature sits in this frame, what the ground holds of it, and what is left
  to build are in `docs/laax-park-plan.md`.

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

### Montana Bowl, Mount Mackenzie (Revelstoke, BC) — the contest face (`?park=montana`)

- **What it is:** the north face of the ridge that closes Montana Bowl on its south side, just outside Revelstoke
  Mountain Resort's south boundary. The Natural Selection Tour has run its Revelstoke stop on it since 2024 (west
  side 2024, east side added 2025, both in 2026). The tour's name and its feature names are not in the game.
- **How it was found:** the resort's 2024 backcountry-closure picture, matched to a render of the lidar by fitting the
  camera (four fits agree to ~70 m). The closure covers E 423408–424216, N 5644344–5644816 (UTM 11N), 1863–2129 m.
- **Where the venue sits on it** (from the 2026 broadcast's venue graphic, a drone shot of the face from the
  north or north-west, and its course-preview flight): 400 m of the face among the trees, x −470 … −70 in the game's frame,
  inside that closure. Along the crest from the east: a rock buttress (the headwall), the east start gate (x ≈ −108),
  115 m west of it and 20 m lower the west start gate (x ≈ −222), under that a steep rocky rib that is closed
  (x −300 … −235), then the west side. A cliff band crosses both sides two thirds of the way down; the finish is in
  the meadow at the foot, under the rib. The east bowl (x 300 … 650) and the headwall are outside the venue.
  - **What fixes it along the ridge**, to about ±30 m: the finish is the one flat, treeless meadow at the face's
    foot (x −400 … −300, z ≈ −380; 4–14°, no canopy in the lidar), with a track leaving it to the west as in the
    footage; the rib above it is the one place rock runs from the crest to the cliff band; and the cliff band lies
    under both sides as it does in the footage. The other two readings tried (east gate at the gully, x ≈ 50, or
    at x ≈ −250) put the finish in forest or the west side on a face half the height.
- **Ground:** NRCan HRDEM mosaic, 1 m lidar flown August 2021, averaged to 2 m (§2).
  - `montana` covers 1400 × 560 m plus a 60 m margin at 2 m; `montana-around` covers 2800 × 2400 m at 8 m.
- **Frame:** the top is at UTM 11N E 424152, N 5644395, 200 m behind the crest's middle, bearing 345° — square to the
  ridge. The face's own fall line swings from 329° (west) to 343° (east) (`MONTANA_FRAME`).
- **Trees:** the survey is older than the venue, which I take to have been gladed since (unverified). The survey has 14,148 trees on and round the zone,
  ~150 a hectare on the face (possibly an over-count: the tree finder is untested on ground this steep). 2,739 stand in the game: a tree stays only if no taller one is within 12 m (`glade`,
  `scripts/import-scenery.ts`), widening to 24 m on the flats at the foot, below z −340 to −420 (`valley`; by eye). The 2026 footage shows the face about that open (scattered trees, open lanes), denser on the closed rib; which trees went is still a guess.
- **Built on it:** the contest's log platforms, which the winter's snow settles on as pillows (a pallet on two
  posts with a 2 m cap, platforms a few metres wide, cribbed shelves up to ~9 m; 1.5–3 m of drop each, in staggered
  rows down both sides — sizes read off the preview flight, against the trees). No survey has them and the footage
  doesn't place them one by one, so the 68 in the game are placed by rule on both sides of the rib and each is
  checked by dropping the rider onto it (`pillows` in `scripts/build-montana.ts`). They are snow shapes only: the
  timber under them isn't drawn.
  - Four "nests", two each side of the rib, the first under the east gate: a small kicker, an 8 m gap and a deck
    standing out of the slope (5 × 4.5 m, 1.9–2.3 m up at its near end, 3.9–4.4 m at the far one) to land on, press
    across and drop off. The contest's are a pallet on two posts under a cap of snow, about 2 m across, below a
    platform. The check rider lands on each at 8 and 9 m/s, and on three of them at 10 (`nests` in
    `scripts/build-montana.ts`).
- **Not in it:** the start gates' structures, the kickers, the banners, and the real platforms' own positions.
- **Measured from the data** (`scripts/build-montana.ts`):

  | Feature | Measured |
  |---|---|
  | West side (x −700 … −280) | 110–170 m of face at 35–46°; a cliff band 7–30 m high across it from x −470 east |
  | The venue (x −470 … −70) | 215–230 m from the gates down to the meadow; the face mostly 38–50°; two narrow ways through the band that aren't a drop |
  | Middle (x −280 … 300) | a headwall under the crest, up to 85 m of rock at 55–75°, broken once (gully at x ≈ 50, 45°) |
  | East bowl (x 300 … 650), outside the venue | open bowl at 28–40°, its crest 100 m above the west side's, onto a bench |
  | Ground steeper than 25° | 13.7% of it is past 45°; 4% is rock by the game's rule |

### Marushka, north-east Tordrillo Mountains (Alaska) — the big-mountain face (`?park=marushka`)

- **What it is:** a 1,355 m top at 61.8276° N, 151.9232° W with a ridge running north from it and ribbed faces
  off both sides — spines, the wide rounded kind. Flown from the lodges either side of the range and ridden in
  snowboard films; "Marushka" is the guides' name for it. No film, event or rider names are in the game.
- **How it was found:** a guide's trip report (SnowBrains, April 2022) whose phone photos still carry GPS: two taken
  on the mountain, a third at the lodge that checks them. `docs/plan.md` §15 has the search and the measurements.
- **Ground:** the snow itself, not the rock under it — ArcticDEM's strip of 28 March 2017, a 2 m surface model made
  from a pair of satellite photos taken that day (§2). `marushka` is 1820 × 2220 m at 2 m; `marushka-around`
  3400 × 3900 m at 8 m.
- **Frame:** the origin is at UTM 5N E 556080, N 6855450, below the west face's foot; bearing 60° (`MARUSHKA_FRAME`).
  The zone crosses the mountain: the west and north-west faces climb to the ridge about 940 m down it, and the
  north-east fan falls from there to the valley floor.
- **Softened 3 m**, as the other grounds are, but here to take the survey's speckle off (smooth snow in shade gives
  a photo pair little to match), not to lay snow on. No rock brought back on steep ground: that would be the speckle.
- **The north-east fan departs from the survey on purpose:** softened 1 m, and its ribs made 1.5 times as tall
  (`sharp` in `scripts/import-dem.ts`: what stands out of the ground's shape 20 m wide, times `relief`). Softening
  less did almost nothing by itself — the 2 m survey is smooth — so the edges a satellite pair rounds off are put
  back by hand. `relief: 1` is the fan as surveyed.
- **Fins, drawn, and taller than life:** every rib on the fan that stands 1.5 m or more out of the face carries a
  crest of snow along its own crest line (`sharp.fin`): 8 m high and 12 m through its foot, 53° sides, standing
  6.5–7 m on the game's ground; its ends taper over 12 m. The survey, and a photo with a rider in it, put the
  real ribs at 4–5 m from crest to trough (9–11 m the big ones) — the game's stand 13–15 m with their fins, by
  choice. Not on ground over 42°.
- **Its own rock line: 62–72°**, not the rule's 50–60°, **and no rock-sooner-on-ribs** (`rock` in
  `scripts/build-marushka.ts`; `FieldConfig.rock`, with `scour: 0`). Coastal Alaskan snow holds on walls a
  continental range sheds it from, and builds up on ribs where a dry range's are scoured: that is what a spine is.
  Under the rule as it stands the fins' edges were rock, and slipping off a crest was a crash.
- **Nothing on it:** no trees (it stands above them), no scenery file, nothing built. Lit as a late-March morning,
  the sun in the east-south-east, so the fan's ribs throw shadows; the photos of the place are evening ones.
- **Measured from the data** (`docs/plan.md` §15; lines in `scripts/build-marushka.ts`):

  | | Measured |
  |---|---|
  | North-east fan | 680–700 m of fall in 1–1.2 km, 30–35° on average, 46–49° at the steepest |
  | Its ribs, as surveyed | 4–5 m from crest to trough (9–11 m the big ones), one every 55–100 m; the same on 4 March 2017 |
  | Its ribs, in the game | 6.5–8 m from crest to trough (12–17 m the big ones) before the fins, 13–15 m with them; 12 % of the fan over 50° (2 % as surveyed) |
  | North-west side | 330 m of fall in 560 m onto a bench; a guide's account of a run there gives "1,000 ft at 40°" |
  | Rock by the game's rule | a 63° step 100 m under where that party was set down; the bot's line starts 55 m along |

- **The check rider** rides four lines top to bottom braked to 12–14 m/s: two down the fan's troughs, one down the
  north-west side, and one down a fin's crest for its whole 490 m.

### Mielakka, Kouvola, Finland — the home hill (`?park=mielakka`)

- **Ground:** National Land Survey of Finland, Elevation model 2 m, sheet L4443D (CC BY 4.0): the whole hill, both
  faces, in one zone of 600 × 700 m (`mielakka`, 2 m) with 1400 × 1620 m round it (`mielakka-around`, 4 m).
- **Frame:** origin ETRS-TM35FIN E 485797, N 6747341 — 300 m due south of the top — with −Z due north, the north
  side's fall line (`MIELAKKA_FRAME`, `scripts/swisstopo.ts`). A game x is metres east of the top.
- **Measured:** 67.4 m from the highest ground (125.3 m) to the lowest lift foot; the front side 62 m at up to 22°,
  the north side 50 m at 8–9° (`scripts/mielakka-survey.ts`).
- **Lifts and runs:** OpenStreetMap's (© OpenStreetMap contributors, ODbL): three T-bars with their pylons, the
  carpet, four runs as lines. Lift sizes are typical for the kind.
- **The park itself:** the north side follows the user's own photos, clips and words: one big jump at the west
  edge, then blood-orange rails; and kodan hänkkä, the stair rail behind the restaurant. Where a picture shows
  nothing it is a guess, and says so.
- **Trees, lights, night:** trees are planted inside OpenStreetMap's forest outlines, not surveyed; the park is
  set at night (`light.night`), lit in pools round light poles placed by eye.
- **Backdrop:** Kouvola's rail yard and the town, drawn only (`parks/scenery/mielakka.json`): tracks, buildings
  and floodlight masts from OpenStreetMap; the trains are made up. All of it, with every number's source:
  `docs/mielakka-reference.md`.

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

### Finland (National Land Survey, 2 m elevation model)

Mielakka comes from the National Land Survey of Finland's Elevation model 2 m: bare ground from airborne lidar,
heights in N2000, as 6 × 6 km GeoTIFF map sheets on ETRS-TM35FIN (EPSG:3067). Open data, CC BY 4.0; fetched from
CSC's mirror (`nic.funet.fi/index/geodata/mml/dem2m/2008_latest/`). **Contains data from the National Land Survey
of Finland Elevation model 2 m, 12/2026.**

- `scripts/nls-tiles.py` cuts a sheet into tiles shaped like swisstopo's. Nothing is resampled: the sheet's cells
  are the importer's own. It needs Python with rasterio; nothing in the game does.
- The zone's tiles: `python3 scripts/nls-tiles.py L4443D.tif <dir> 484 486 6746 6748`, then
  `node scripts/import-dem.ts <dir> mielakka`, `npm run mielakka`.
- Kuusankoski's sports park (`?park=kuusankoski`, a street spot: `docs/street-spots-reference.md`) is cut the
  same way from the sheet to the north-west: `python3 scripts/nls-tiles.py L4444A.tif <dir> 478 479 6752 6753`,
  then `node scripts/import-dem.ts <dir> kuusankoski`, `npm run kuusankoski`. Softened 1 m, not 3: its banks are
  3–4 m high and 8 m across.
- There is no surface model beside it, so no surveyed trees: `scripts/osm-trees.ts` plants OpenStreetMap's forest
  outlines instead. The lifts, the runs and the buildings are OpenStreetMap's too (`scripts/import-osm.ts mielakka`,
  `scripts/import-osm-lifts.ts mielakka`). All of it: `docs/mielakka-reference.md`.

### Canada (NRCan HRDEM)

Montana Bowl comes from Natural Resources Canada's HRDEM mosaic (CanElevation series): 1 m lidar terrain and
surface models as cloud-optimised GeoTIFFs, catalogue at `datacube.services.geo.ca/stac/api` (collection
`hrdem-mosaic-1m`). **Contains information licensed under the Open Government Licence – Canada.**

- `scripts/hrdem-tiles.py` writes it as tiles shaped like swisstopo's, on UTM 11N (EPSG:2955), so the two import
  scripts read them unchanged. It needs Python with rasterio; nothing in the game does.
- The zone's tiles: `python3 scripts/hrdem-tiles.py <dir> 419 428 5639 5649 423 425 5644 5645`, then
  `node scripts/import-dem.ts <dir> montana`, `node scripts/import-scenery.ts <dir> <dir> montana`, `npm run montana`.
- The surface model is 1 m, not 0.5 m: it is resampled to 0.5 m where trees are found, so a crown is located to 1 m.

### Alaska (ArcticDEM, and USGS 3DEP to look with)

Marushka comes from ArcticDEM (Polar Geospatial Center): 2 m surface models of everything north of 60°, made from
pairs of satellite photos, as single-day strips and as a mosaic of all dates. Catalogue at `stac.pgc.umn.edu/api/v1`
(collections `arcticdem-strips-s2s041-2m`, `arcticdem-mosaics-v4.1-2m`). **DEMs provided by the Polar Geospatial
Center under NSF-OPP awards 1043681, 1559691, 1542736, 1810976, and 2129685.**

- A late-winter strip is the snow as it lay: what is ridden. The mosaic blends dates and is smoother; it only fills
  the strip's holes (none on this zone).
- `scripts/arcticdem-tiles.py` writes it as tiles shaped like swisstopo's, on UTM 5N (EPSG:32605). It needs Python
  with rasterio; nothing in the game does.
- The zone's tiles: `python3 scripts/arcticdem-tiles.py <dir> 554 559 6853 6858 2017-03-28`, then
  `node scripts/import-dem.ts <dir> marushka`, `npm run marushka`.
- Heights are above the ellipsoid and each strip has its own offset of a few metres; ground is stored relative to
  its own top, so neither matters.
- USGS 3DEP's elevation service (`elevation.nationalmap.gov/…/3DEPElevation/ImageServer/exportImage`, public
  domain) has the bare ground at about 5 m. It was used to find the mountain and to check the strip against, not
  imported: `docs/plan.md` §15 has how to read it without a library.

---

## 3. Physics

| What | Value | Real basis | Where |
|---|---|---|---|
| Gravity | 9.81 m/s² | real (since 2026-10-02; earlier 16 with parks at 0.61 scale) | `params.world.gravity`, `src/park/scale.ts`, `docs/plan.md` §1 |
| Snow friction | μ 0.06 | waxed base on groomed snow (no source cited); a glide angle of ~3.4° | `params.ground.friction`, `src/gen/config.ts` |
| Powder friction | ×2.5 → μ 0.15 | the base ploughs instead of gliding; a glide angle of ~8.5° | `params.powder.friction` |
| Air drag | 0.00098 /m | **departs:** below a real rider's, scaled ÷1.63 with the parks; raising it back is open | `params.ground.drag`, `docs/plan.md` §1 |
| Panel friction | 1.5 m/s² | plywood under a waxed base | `params.panel.friction` |
| Wallride gravity, snow wall | 0.35 × | **departs:** real riders carry a wallride on momentum | `params.wall.gravityScale` |
| Wallride gravity, built face | 1.0 × | real: up about 4 m and back down in under 2 s on a concrete wall (reference clip, 2026-12-14) | `params.panel.gravityScale` |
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

- **A ground can carry its own line** (`FieldConfig.rock`): those angles are a continental snowpack's. Marushka's is
  62–72°, and with `scour: 0` its ribs are not read as scoured — coastal Alaskan snow sticks to far steeper walls
  and builds on ribs, which is what a spine is (§1). Not cited: set so a rib's sides and a fin's edge stay snow.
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
  where the softened slope passes 50–60° (`rock` in `scripts/import-dem.ts`, Hochwang and Montana Bowl). Cliffs keep their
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
