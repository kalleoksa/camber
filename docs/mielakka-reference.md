# Mielakka: Kouvola's ski hill on its real ground

`?park=mielakka` is Mielakan rinnekeskus (Ojaniityntie 3, Kouvola): a wooded hill directly south
of the rail yard, with cleared runs falling south-west to the base and north toward the rail
yard. The ground, the lifts and where the runs go are real. Everything built on the snow is a
guess. This says where every number came from.

Coordinates below are the game's: **x is metres east of the top, z is metres north of the car
park (negative is north)**. The frame is `MIELAKKA_FRAME` in `scripts/swisstopo.ts`: origin
ETRS-TM35FIN E 485797, N 6747341, −Z on a bearing of 0°.

A map of the whole layout: `docs/reference/mielakka/map.svg` (`node scripts/park-map.ts mielakka`;
south is up on it).

## 1. Sources

| Source | Licence | What it gives | How far to trust it |
|---|---|---|---|
| National Land Survey of Finland, Elevation model 2 m, map sheet L4443D | CC BY 4.0. Retrieved 12/2026 from CSC's mirror, `nic.funet.fi/index/geodata/mml/dem2m/2008_latest/L4/L44/L4443D.tif` | The bare ground from airborne lidar on a 2 m grid, heights in N2000 | Surveyed. The folder is "the latest since 2008"; the sheet's own flight year is not in the file. It is the hill in summer: no snow, nothing a park crew shapes |
| OpenStreetMap | © OpenStreetMap contributors, ODbL | Every run as a line, the three T-bars with their pylons, the carpet, the rental building, the centre's outline | Hand-traced from aerial photos, undated. A run is one line, not an outline: its width is not there |
| ski.fi (the Finnish ski area association) | read, not copied | 77 m vertical, longest run 450 m, six lit slopes, three T-bars, a carpet and a rope tow. History: first lift 1966, the hill raised 15 m in the 1980s, front-side lifts from 1987, the north side and its lift in the early 2000s | Published figures; see §3 for which the survey supports |
| Finnish Wikipedia, "Mielakan hiihtokeskus" | read, not copied | 71 m high, longest run about 350 m, seven lit slopes, five lifts; no operator, closed for now | The same |
| Visit Kouvola (search snippets only; the page is gone) | read, not copied | The north slope has the Snow Park, a Street "with rails and obstacles, rebuilt every year", and a BigAir | That these exist, not where anything stands |
| NLS MapSite hillshade and aerial layer; Wikimedia Commons `File:Mielakanhiihtokeskus.jpg` (2008, CC BY 2.0) | looked at only | The graded runs, lift lines and banks; a summer panorama | Not used for any number |

**Not found:** a piste map, or any photo or video of the Street's rails or the Snowpark's jumps.
The centre's own site (mielakka.com) fails its TLS certificate check.

The ground files carry the survey's attribution in their `source` field
(`parks/ground/mielakka.json`, `mielakka-around.json`), the lift and outline files
OpenStreetMap's (`parks/lifts/mielakka.json`, `parks/reference/mielakka.json`).

## 2. The frame, and why

The hill has two faces off one top. One zone holds both, as Marushka's holds both sides of its
ridge:

- **−Z is due north**, the north side's fall line: its three runs bear 0–2° on OpenStreetMap.
  That is where the Street and the Snowpark are, and a park's lanes are simplest laid straight
  down −Z.
- **The origin is 300 m due south of the top**, at the car park. The zone is 600 × 700 m: the
  base at z −60 to −130, the front side climbing to the top at z −300, the north side falling to
  its foot at z −625, the flat before the rail yard to z −700.
- **The top's easting is the origin's**, so a game x is metres east of the top. The top is
  OpenStreetMap's (E 485797, N 6747641, 122.6 m). The highest ground is 30 m west of it:
  125.3 m at x −32, z −314.
- The front side is ridden toward +Z and −X (south-west). Nothing in the game minds: a run is a
  path, and a start has its own heading.

Grounds (`scripts/import-dem.ts`, site `mielakka`):

| File | Covers | Cell | Size |
|---|---|---|---|
| `parks/ground/mielakka.json` | x −360..360, z 60..−760: the zone and 60 m round it | 2 m, the survey's own | 361 × 411 nodes, 69 m of relief |
| `parks/ground/mielakka-around.json` | x −700..700, z 460..−1160: the woods, the streets, the rail yard | 4 m | 351 × 406 nodes |

Softened 3 m, as every site is (`snow: 3`): it takes off ditches and stones and keeps the runs'
banks and rolls, which are 10 m and more across. Heights are stored relative to the origin, which
is 69.1 m above sea level.

To build it again (the tile stays out of the repository):

```
curl -O https://www.nic.funet.fi/index/geodata/mml/dem2m/2008_latest/L4/L44/L4443D.tif
uv run --no-project --with rasterio --with numpy python scripts/nls-tiles.py L4443D.tif <dir> 484 486 6746 6748
node scripts/import-dem.ts <dir> mielakka
node scripts/import-osm.ts mielakka
node scripts/import-osm-lifts.ts mielakka
node scripts/mielakka-survey.ts <dir>
npm run mielakka
```

`scripts/nls-tiles.py` needs Python with rasterio; nothing in the game does. The sheet's 2 m
cells fall exactly where the importer's nodes do, so nothing is resampled.

## 3. Measured from the survey

`node scripts/mielakka-survey.ts <dir>` walks every OpenStreetMap run and lift over the raw 2 m
survey (unsoftened), a metre at a time. Heights are metres above sea level; length is along the
way as drawn.

| Run or lift | OSM way | Length | High | Low | Drop | Mean | Steepest 50 m | Steepest 20 m |
|---|---|---|---|---|---|---|---|---|
| **Front side** | | | | | | | | |
| Kilparinne | 343216644 | 242 m | 120.4 | 58.0 | 62.4 m | 14.5° | 21.7° | 22.7° |
| Turistirinne | 343216645 | 391 m | 119.5 | 58.0 | 61.5 m | 8.9° | 14.4° | 18.3° |
| Vauhtirinne | 343216646 | 158 m | 119.9 | 74.4 | 45.5 m | 16.1° | 18.8° | 20.5° |
| Harjoitusrinne | 343216653 | 60 m | 66.0 | 57.9 | 8.0 m | 7.6° | 9.0° | 12.4° |
| Front T-bar, south | 263232460 | 270 m | 123.6 | 58.1 | 65.5 m | 13.6° | 20.8° | 22.4° |
| Front T-bar, north | 263232463 | 270 m | 123.5 | 57.9 | 65.5 m | 13.7° | 21.0° | 22.9° |
| Lastenmaa carpet | 343216651 | 81 m | 69.3 | 58.4 | 10.9 m | 7.7° | 8.8° | 11.0° |
| Pulkkamäki (sled hill) | 343217735 | 64 m | 68.8 | 59.1 | 9.7 m | 8.6° | 9.1° | 11.7° |
| **North side** | | | | | | | | |
| Pohjoisrinne | 343216647 | 353 m | 122.0 | 72.2 | 49.8 m | 8.0° | 12.1° | 14.9° |
| Street | 343216649 | 342 m | 123.3 | 72.8 | 50.5 m | 8.4° | 13.5° | 17.3° |
| Snowpark | 343216650 | 309 m | 123.4 | 73.5 | 50.0 m | 9.2° | 13.0° | 16.6° |
| North T-bar | 144870145 | 302 m | 120.1 | 72.2 | 47.9 m | 9.0° | 11.5° | 15.3° |
| Siirtymäreitti (transfer) | 343216648 | 141 m | 118.5 | 108.5 | 10.0 m | 4.1° | 11.9° | 17.3° |

Vauhtirinne ends where it joins Turistirinne, half way down; that is why it reads short.

**The published figures against this:**

- **Vertical.** The highest ground is 125.3 m and the lowest end of any run or lift 57.9 m:
  **67.4 m**. The front T-bars climb 65.5 m. Wikipedia's "71 m high" fits the hill above the land
  round it (the lowest ground on the survey's km square is 53.5 m: 71.8 m under the top). Nothing
  in the survey gives ski.fi's 77 m.
- **Longest run.** Turistirinne, 391 m as drawn. Wikipedia's "about 350 m" is Pohjoisrinne's
  353 m, or Turistirinne measured straighter. ski.fi's 450 m is reached only by counting
  Turistirinne on across the base to the rental building's door, about 55 m further — a guess
  at how it was measured, not a finding.
- **Slopes and lifts.** OpenStreetMap names seven slopes (Kilparinne, Turistirinne, Vauhtirinne,
  Harjoitusrinne, Pohjoisrinne, Street, Snowpark), Wikipedia's seven, and four lifts: three
  T-bars and the carpet. ski.fi's rope tow is not drawn.
- **The north side is gentle**: 50 m in 310–350 m, 8–9° on average and never over 17° for 20 m.
  The front side is twice as steep where it is steep (21–23°).

**What the north side's ground holds** (from `parks/ground/mielakka.json`, softened; heights
over the origin):

| z | What | Numbers |
|---|---|---|
| −300 to −330 | The top: level | 54–56 m, from x −30 to 30 |
| −330 to −390 | First pitch, down a crest at x −10 | 15 m of fall, 9–18°. West of x −20 the ground falls away west at 20–25°; east of x 30 it falls east |
| −390 to −415 | **A bench, dead level** | 40 m, from x −40 to 60: 25 m long and 100 m wide |
| −415 to −440 | The roll off it | 7 m of fall. 23–25° at its west end (x −40 to −30), 8–18° from x −10 to 50 |
| −440 to −520 | Even ground | 10° for 80 m |
| −540 to −560 | A second roll | 13–17° from x −10 to 10; 10–13° at x −30 |
| −560 to −600 | Run-out | 10°, easing |
| under −610 | Flat | 3–4 m; the rail yard beyond |

The bench is too level and too wide to be the hill's own. It reads as a built deck — a table for
a big jump, or a road's old line — but which is not known. The T-bar's track is a raised bank
along x 25–35 from z −550 down: the snow beside it tilts 5–10°.

## 4. What is built, and what is a guess

`scripts/build-mielakka.ts` writes `parks/mielakka.json`. The ground is left as surveyed: no
trail is groomed into it and nothing is graded.

**Real**

- The ground, and the ground round it.
- The lifts (`parks/lifts/mielakka.json`): each T-bar's two stations and its pylons where
  OpenStreetMap has them (3 on the north one, 5 and 4 on the front pair), and the carpet's two
  ends. Solid, as Laax's are.
- Where each run goes (`runs`): Pohjoisrinne, Turistirinne, Kilparinne and Vauhtirinne, as
  OpenStreetMap's ways, to the nearest metre. Nothing is built on them. The check bot rides each
  from its top to its end at 50 km/h.

**Typical, not measured**

- The lifts' sizes: a T-bar's pylons 7 m tall, its stations 6 × 3 × 4 m (as
  `scripts/import-lifts.ts` has them for Laax). The carpet is drawn as two knee-high lines
  between two small boxes: there is no belt in the game to draw.

**A guess**

- **All of the Street and all of the Snowpark.** No photo or map of either was found, and the
  Street is rebuilt every winter. Both are laid out to `docs/park-flow-plan.md`'s rules on the
  ground's own shapes, each on one lane near where OpenStreetMap draws its line.
- That the Snowpark's first jump stands at the bench's edge. The bench is the one place on the
  north side shaped like a jump's deck, and OpenStreetMap's Snowpark line crosses it, but
  nothing says a jump was built there.

**The Street** (x 12, then x 2 for the last): seven jibs about 30 m apart.

| z | What | Bot arrives |
|---|---|---|
| −378 | Box on a snow platform, 8 m | 37 km/h |
| −402 | Flat-down rail, 20 m: off the bench's edge and down its roll | 40 km/h |
| −450 | Kinked box, 14 m | 41 km/h |
| −480 | Rainbow box on a platform, 12 m | 41 km/h |
| −508 | Rail, 12 m | 41 km/h |
| −532 | Flat-down box, 22 m: over the lower roll | 41 km/h |
| −588 | Box on a platform, 12 m | 39 km/h |

One every 2.5 s (2.1–5.1 s). Rule 1's rail beat is 2.5–5 s.

**The Snowpark** (x −10 to the bench, then x −28): four jumps.

| z | What | Bot arrives |
|---|---|---|
| −411 | Medium kicker at the bench's edge, its landing down the roll | 36 km/h, clean |
| −501 | Medium kicker | 35 km/h, clean |
| −555 | Medium kicker over the lower roll | 35 km/h, clean |
| −598 | Quarterpipe on the flat | 37 km/h, sketchy |

One every 5.6 s (5.2–9.3 s). Rule 3 wants 8–11 hits in a run; this hill gives a run of 25–30 s,
so four is the same beat on a shorter hill.

**Tried and dropped**

- A "BigAir": a takeoff with nothing built after it, landing on the bench's west end where the
  roll is the earth's own 23–25°. The only way there crosses the top's west shoulder, and the bot
  reached the lip at 20–27 km/h where the kit wants 29 at least. Straight down from the top the
  bench is reached at 44 km/h at best, before any lip is climbed. A real big air here would have
  needed a built drop-in; none is known.
- Larger kickers: a large one at the bench's edge is reached 5 km/h too slow.
- A rail behind a takeoff ramp as the Street's last jib: missed. Under x 12 the T-bar track's
  bank tilts the snow there, so the last box stands at x 2 on a platform.

**Not built**

- **Trees.** The hill is wooded everywhere but the runs; in the game it is all open snow, so the
  runs have no edges. See §5.
- The rental building, the lift hut at the base, the lights, the bike-park trails, the rope tow,
  Harjoitusrinne, the children's slope and the sled hill (their ground is there; nothing marks
  them).
- The Siirtymäreitti as a line (the transfer from the front side's top round to Pohjoisrinne, 4°).
- The park's own light (`Layout.light`): the hill is lit for night riding and its north side is
  in shade all winter; the park uses the game's defaults.

**Starts** (`Layout.starts`)

| # | Name | Where | Why there |
|---|---|---|---|
| 0 | North side | x −8, z −336, facing north | On the crest north of the top, 25 m clear of the front T-bars' top stations, where the ground already falls 9°. The Street is down to the right, the Snowpark to the left |
| 1 | Front side | x −58, z −279, facing west-south-west | The runs' own tops are on a level shelf 40 m across; a rider set down there does not move. This is its west edge, where Kilparinne tips over at 15° |

The bot rides the front runs from OpenStreetMap's own tops with 5 m/s to start (`SKATE`): a few
pushes off the lift.

## 5. Trees: options, none built

The existing tree import (`scripts/import-scenery.ts`) takes a 0.5 m surface model beside the
ground model and finds each crown. Finland publishes no ready surface raster with the 2 m
ground. Three ways to get trees:

1. **The NLS lidar point cloud** (`laserkeilaus/2008_latest/` on the same mirror; CC BY 4.0).
   The real trees, one by one. It needs a `.laz` reader (Python `laspy` with `lazrs`, through
   `uv` like rasterio), a small script that makes a 0.5 m surface model of the highest returns,
   and a Mielakka site in `import-scenery.ts`. A download of unknown size (not checked).
2. **A ready canopy-height raster**, if one covers Kouvola (the Finnish Forest Centre publishes
   one from the same lidar; not checked for this sheet or its licence). Canopy height plus the
   ground is the surface model `import-scenery.ts` wants, so this would be the shortest path.
3. **OpenStreetMap's forest outlines** (27 `landuse=forest` and 14 `natural=wood` ways on and
   round the hill), with trees scattered inside them by the seeded PRNG and kept off the runs. Real forest
   edges, invented trees. No download beyond what `import-osm.ts` already fetches.

Whichever is used, the cleared runs must stay clear: OpenStreetMap gives each run as a line
with no width, so a width per run (or the point cloud's own gaps, with option 1) decides it.

## 6. What a photo, a video or a piste map would settle

- Whether the bench carried the BigAir, and which way its landing ran.
- The Street: how many features, which kinds, whether they stood on the bench.
- The Snowpark: how many jumps, and their sizes against a rider.
- How wide each run is cleared, and where the lights and the fences stand.
- Whether the Street and the Snowpark share the top or start below the lift.

## 7. For the pad

Nothing here says how it rides. To try:

- **The north side's speed.** The bot holds 40 km/h down the Street and 50 on the plain runs by
  braking. Unbraked, a straight line down the Street's lane is at 44 km/h on the bench, 65 at
  z −520 and 76 at the foot. Whether the first pitch gets a rider going soon enough is the thing
  to feel: it is 9° at the start. The snow's own levers, for every park at once, are
  `ground.friction` and `ground.drag` in `src/sim/params.ts`.
- **The bench kicker** (z −411): whether its air reaches the roll or comes down on the flat.
  The pop decides it with the entry speed (`pop.*`); a smaller lip is an edit to its size in
  `scripts/build-mielakka.ts` (`'M'` → `'S'`), a longer run-in is not available.
- **The two flat-down rails** (z −402 and −532): whether the lock holds over the knuckle
  (`rail.*`).
- **The quarterpipe** (z −598): the bot comes off it sketchy at 37 km/h.
- **Kilparinne** from the front start: 22° for 50 m, the steepest ground on the hill, and whether
  an edge holds on it (`ground.*`).
- **The top**: both starts are on its edges because the top itself is level. Whether a rider can
  cross from one start's side to the other is worth knowing; `?start=0` and `?start=1`.

## Sources

- National Land Survey of Finland, Elevation model 2 m (Korkeusmalli 2 m), sheet L4443D, 12/2026,
  CC BY 4.0. From CSC's mirror of the survey's open data,
  `https://www.nic.funet.fi/index/geodata/mml/dem2m/2008_latest/`.
- © OpenStreetMap contributors, ODbL: ways 144870143, 144870145, 155135115, 155135122, 263232460,
  263232463, 343216644–343216653, 343217735.
- ski.fi, "Mielakka"; Finnish Wikipedia, "Mielakan hiihtokeskus"; Visit Kouvola (search snippets).
