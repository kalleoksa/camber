# Mielakka: Kouvola's ski hill on its real ground

`?park=mielakka` is Mielakan rinnekeskus (Ojaniityntie 3, Kouvola): a wooded hill directly south
of the rail yard, with cleared runs falling south-west to the base and north toward the rail
yard. The ground, the lifts, the woods' edges and where the runs go are real. What is built on
the snow follows the user's own photos, clips and words where they show it, and is a guess where
they don't. This says where every number came from.

Coordinates below are the game's: **x is metres east of the top, z is metres north of the car
park (negative is north)**. The frame is `MIELAKKA_FRAME` in `scripts/swisstopo.ts`: origin
ETRS-TM35FIN E 485797, N 6747341, −Z on a bearing of 0°.

A map of the whole layout: `docs/reference/mielakka/map.svg` (`node scripts/park-map.ts mielakka`;
south is up on it).

## 1. Sources

| Source | Licence | What it gives | How far to trust it |
|---|---|---|---|
| National Land Survey of Finland, Elevation model 2 m, map sheet L4443D | CC BY 4.0. Retrieved 12/2026 from CSC's mirror, `nic.funet.fi/index/geodata/mml/dem2m/2008_latest/L4/L44/L4443D.tif` | The bare ground from airborne lidar on a 2 m grid, heights in N2000 | Surveyed. The folder is "the latest since 2008"; the sheet's own flight year is not in the file. It is the hill in summer: no snow, nothing a park crew shapes |
| OpenStreetMap | © OpenStreetMap contributors, ODbL | Every run as a line, the three T-bars with their pylons, the carpet, the buildings, the steps to the kota, the forest outlines | Hand-traced from aerial photos, undated, good to 3–5 m. A run is one line, not an outline |
| The user (grew up riding it), 13–14 Dec 2026 | their words | "Snowpark has one big jump. Then there's blood orange rails e.g.: rainbow, S, long kinky (down-flat-down), flat-down." Kodan hänkkä is "the rail behind main restaurant", "straight down, much longer and higher", on wooden steps. The backward kinky is "used wrong way so flat-up-flat". The hill "should have night with lights" | First hand |
| Winter aerial of the north side, from over the rail yard (from the user, undated; they marked the big jump on a copy) | unknown: not in the repository | The whole north side: the big jump at the west edge, the T-bar on the east, the tree lines, light poles, a kota and a red hut on top | One winter's build. Positions read by eye against the ground, 20–30 m |
| Two clips filmed on the north side, Feb 2022 (the user's own: `IMG_5460.MOV`, `IMG_5467.MOV`) | the user's: not in the repository | A flat-down tube rail and a long down-flat-down rail ridden; what stands up and down the slope from each; the rails' look | Filmed from beside each rail: where each stands is worked out from what is in view, 20–30 m |
| Night photo of the stairs to the kota (from the user) | unknown: not in the repository | Kodan hänkkä: the flight, the handrail, the kota, the snow banked beside it | A count of steps and the layout; no scale but a handrail's own |
| Four posts by kouvolasnowboarders (Instagram, Dec 2017–Mar 2018; photos from 2002–06 by Saku Sydänmaanlakka and Mikko Rusko), as screenshots from the user | theirs: looked at only, not in the repository | Kodan hänkkä ridden, 2005–06 (twice); the rainbow, 2003–04; the backward kinky, 2002–03 | Sizes by eye against the rider. Twenty years before the clips: the rails' paint and places have changed since |
| ski.fi (the Finnish ski area association) | read, not copied | 77 m vertical, longest run 450 m, six lit slopes, three T-bars, a carpet and a rope tow. History: first lift 1966, the hill raised 15 m in the 1980s, front-side lifts from 1987, the north side and its lift in the early 2000s | Published figures; see §3 for which the survey supports |
| Finnish Wikipedia, "Mielakan hiihtokeskus" | read, not copied | 71 m high, longest run about 350 m, seven lit slopes, five lifts; no operator, closed for now | The same |
| Visit Kouvola (search snippets only; the page is gone) | read, not copied | The north slope has the Snow Park, a Street "with rails and obstacles, rebuilt every year", and a BigAir | That these exist |

Two more came on 15 Dec 2026 (§8): the yard by day from the hill, and the hill by night from the
car park; those two were pasted into the conversation and no copy is kept. None of the pictures is
in the repository: their licences are not known, and it is public. Copies
are kept outside it (`~/sites/camber-data/mielakka/reference/`), with frame sheets cut from the
two clips.

The ground files carry the survey's attribution in their `source` field
(`parks/ground/mielakka.json`, `mielakka-around.json`); the lift, tree and outline files carry
OpenStreetMap's (`parks/lifts/`, `parks/trees/`, `parks/reference/mielakka.json`).

## 2. The frame, and why

The hill has two faces off one top. One zone holds both, as Marushka's holds both sides of its
ridge:

- **−Z is due north**, the north side's fall line: its three runs bear 0–2° on OpenStreetMap.
  That is where the park is, and a park's lanes are simplest laid straight down −Z.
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
banks and rolls, which are 10 m and more across. One place is softened 0.8 m instead (`sharp`):
the bank behind the restaurant that the kota's stairs climb, x −100..−76, z −62..−102. It is
3.3 m in 8 m as surveyed, 22°; softened 3 m it was 16° over twice the distance, and the stair
rail down it was the wrong shape. Heights are stored relative to the origin, which is 69.1 m
above sea level.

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

`import-dem.ts` and `import-osm-lifts.ts` each print a checksum that `scripts/build-mielakka.ts`
names (`ground`, `around`, `lifts`); the trees are planted by the build itself.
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

The bench is too level and too wide to be the hill's own. The aerial (§1) shows what it is for:
the big jump's table. The T-bar's track is a raised bank along x 25–35 from z −550 down: the
snow beside it tilts 5–10°.

## 4. What is built

`scripts/build-mielakka.ts` writes `parks/mielakka.json`. The ground is as surveyed but for one
groomed in-run. A map of it all: `docs/reference/mielakka/map.svg`.

### The north side

Read from the aerial and the clips against the ground (§3):

- **The big jump is at the west edge.** The aerial shows a wedge of a takeoff under the summit
  and a squared landing block below it, hard against the trees — the bench's west end, where the
  roll off it is the ground's own 23–25°. The bench is its table.
- **Everything else is rails**, down the middle and the lift side. The user's arrow on the
  aerial runs from the jump's landing left into the middle of the slope.
- **Clip `IMG_5467`**: the long down-flat-down stands where the first pitch runs onto the bench
  (from its foot the bench's edge is 30 m ahead, the jump's block to the left on it, another
  rail on that edge). Another rail stands further up the pitch on the lift side.
- **Clip `IMG_5460`**: the flat-down tube stands mid-slope on the even ground, about 90 m below
  the bench's edge, where two rails stand on snow platforms. Below it: a low rail to the west
  and something small near the foot.
- **The rails**: blood-orange steel, a black mesh skirt down to the snow, orange posts. The
  flat-down is a fat round tube; the down-flat-down a flat bar.

| Line | z | What | From | Bot arrives |
|---|---|---|---|---|
| **Snowpark, big jump** (x −32) | −311 to −394 | In-run, groomed 12 m wide off the highest ground | Aerial: a built ramp down the top's shoulder, which as surveyed falls away west at 20–25° | |
| | −402 | Takeoff 3 m high at 30° on the bench, nothing built after it: the roll is the landing | Aerial, the user's "one big jump". Height by eye | 40 km/h, clean |
| | then | Across to the west strip, between the first and second light poles of the west edge | | |
| | −507 (x −62) | The second jump: between the woods and the west edge's light poles, beside the second pole. The big jump's takeoff — 3 m at 30°, 8 m wide — at the edge of a level shelf, then 9 m of table and a built landing down the roll below, which at 8–11° is too flat to land on as it is | The user, 20 Dec 2026: "another jump after big air around 2nd light post", "on the other side so between forest and lamp", "Lower jump can be bigger. Same size as upper". The table's length and the landing's grade are mine | 41 km/h, clean |
| | then | Straight down the strip to the foot (before 20 Dec 2026: left across the slope to the tube and the rainbow) | | |
| **Snowpark, rails** (x −10) | −370 | Long down-flat-down, 16 m | Clip, the user's list. Place within 20 m | 25 km/h |
| | −404 | Flat-down, 16 m, off the bench's edge | Clip shows two rails here; their kind is a guess | 36 km/h |
| | −500 | Flat-down tube, 10 m | Clip, the user's list. Place within 30 m | 41 km/h |
| | −592 | Rainbow, 6.5 m across, 1.4 m of arch | Size from the 2003–04 photo; place a guess | 30 km/h |
| **Street** (x 14, lift side) | −370 | Rail, 10 m | Clip shows a rail up here; kind a guess | 37 km/h |
| | −402 | S rail, 16 m, off the bench's edge | The user's list; place a guess | 40 km/h |
| | −466 | Backward kinky: flat-up-flat, 6 m, 1.3 m of rise, a galvanised double tube | The 2002–03 photo and the user's words; place a guess | 41 km/h |
| | −506 | Rail, 12 m | A guess | 41 km/h |
| | −588 | Box on a snow platform | Clip shows something small near the foot; kind a guess | 40 km/h |

The kit's rail got three shapes it lacked for this (`src/gen/kit.ts`, `designRail`): S (7),
down-flat-down (8), flat-up-flat (9).

**Tried and dropped**

- Jumps down the west side below the big one. The aerial shows three more shaped blocks there;
  the user said the Snowpark has one big jump, so they were not built — until 20 Dec 2026, when
  the user asked for the second one (above). The other two blocks are still not built.
- A rail over the lower roll (z −540): a guess of mine that kept putting the bot off its line
  for the next rail.
- The rainbow on the bench: at its real size the bot gets onto it only at 30 km/h and only just,
  so it stands last on its line.

### Kodan hänkkä

"The kota's handrail": the stair rail behind the main restaurant, a local spot. Start 3.

- **Where.** OpenStreetMap draws the steps (way 1182526150, 9.8 m) and the kota (way 155135194,
  a 5 m hut) on the bank behind the restaurant (way 155135092). As drawn the kota stands in the
  flight's own line; in the photos it is to the right of the rail looking up. So the flight is
  set 6.4 m north of the drawn one, along the bank, and the kota left where it is drawn.
- **The flight.** 22 timber steps (counted in the night photo; 20 treads show beside the rail in
  the others), 8.4 m long and 2.8 m wide, on the survey's 3.1 m of bank: 0.38 m a tread, 0.14 m a
  riser, 20°. Dark planks with snow between. A flight is one straight incline and the bank as
  surveyed is a curve, so the ground under the flight is shaped to one grade from head to foot
  (a patch and a trail in the build script): the only ground on the hill that is not as surveyed,
  beside the big jump's in-run.
- **The rail**, from the user's photo of it ridden set beside the game's: one straight bar the
  flight's own length, parallel to it, 0.9 m over the steps on four legs of one height, bright
  red, with a grey sheet an even 0.7 m band under it, down the middle of the steps. (Their night
  photo is of an earlier one, before the sheet.) Its length and steepness are the flight's:
  8.4 m at 20°. The user remembers it longer and steeper; that would take more fall than the
  survey's 3.1 m (see §6).
- **The way on.** A snow kicker 0.3 m high before the rail's head — the photos show hardly any;
  a first version banked 1.1 m of snow there and the user called it far too high. The rider
  pops the rest. The rail dives from its first leg, so even the game's lightest pop carries a
  metre over its top and comes down on its lower half. The check's rider (in the build script,
  under the player's own rail model, `rail.lockModel` 1) turns the board across in the air and
  lands a boardslide — as both photos of it ridden show — 4.7 m along, sliding the last 3.7 m.
  Nudging the kicker (0.2–0.35 m) and the start (30–39 m back) it landed on the rail every time
  but one, for 3.4–5.5 m. Board along the rail it missed more often than not: a rail's top is a
  hand's width either side of a board pointing down it. The park's own bot is not used here.
- **The run-in.** From the knoll above the kota, 36 m back up the rail's own line and 9 m above
  it, braked to 20 km/h before the kicker (30 at the rail). Where riders really start from is
  not known.
- **The kota**, from two pictures of it: six-sided, yellow logs to shoulder height, a cone of a
  roof under snow with a smoke cap, a porch toward the stairs. Drawn as that, with a box inside
  it for something solid. The sheet under the rail is drawn and stops nobody (a solid face
  there caught the bot as a wallride).

### The old kicker

A gap jump that stood at the foot of the front side, beside the T-bars' base. Start 4.

- **From the user** (15 Dec 2026): a present-day picture of the place — a concrete wall with a
  door in it at the foot of a gap in the trees, a blue container before it now — and their
  account: the wall "used to be platform for kicker", the in-run "was through trees (there
  should be a gateway between trees)", and the "landing was artificial so there's actually quite
  big" gap. Three pictures of it ridden, two on film (`IMG_4127.BMP`, `kalle3.BMP`, not in the
  repository): side-on, a snow takeoff a man's height on top of the wall, a gap of two or three
  board lengths, and a landing mound of pushed snow as tall as the wall; from the takeoff, the
  mound with the base field, the car park and a lift pole behind it.
- **In the survey**: a level shelf 8 m across at x −150, z −146 with a 2 m step down its west
  side, at the south-west tip of the island of trees between the T-bars and Vauhtirinne. That is
  the wall. The fall line through it bears west-south-west: through the island's length above,
  and out across the base toward the lift below.
- **Built**: off Vauhtirinne half-way down it, a bend onto that line, 45 m through the trees,
  and the kit's large kicker with its lip at the wall's edge: 3.5 m over the gap at 30°, a
  12 m gap, a landing mound 3.5 m high falling at 22°. The wall is a concrete-grey box under
  the lip. The kit sized the gap and the landing; the photos set only the lip's height and that
  the gap is big.
- **The gateway**: the woods are kept 5.5 m off the line, not the usual 10, and 16 trees are
  stood by hand either side of it from the run to the wall, as the pictures show tall pines and
  birch close on both sides. OpenStreetMap's outline of the island stops short of the wall.
- **The bot**: reaches the lip at 48 km/h (design 43–54) and lands it sketchy, not clean. The
  mound is short and the base beyond it is level.
- **Not built**: the door, the container, the wooden pole and the handrail by the takeoff.

### The cliff

A rock wall on the hill's west flank, over the level floor of a pit. Nothing is built: the ground
is the survey's. What was done is the woods taken off it and a lane cut to it.

- **From the user** (20 Dec 2026): a summer aerial of it — a strip of bare grey rock in the woods
  north-west of Kilparinne, a sandy floor west of it — a map pin on it at 60.863508, 26.734953
  (x −194, z −272 in the game), and their words: "there should be open cliff here (front side).
  It should be possible to get to the cliff through the forest". Neither picture is in the
  repository.
- **In the survey**: under the pin, a face steeper than 40° from z −222 to −318, along x −177 at
  its south end to x −207 at its north. It is 8 m high at the south end, 23 m at its middle
  (z −264 to −276) and 12 m at the north end, and 67° at the steepest — which is as steep as a
  2 m survey shows a wall. Above it the ground is nearly level for 30 m (x −150 to −185, 20–22 m
  up); below it the pit's floor is level at −4 to −8 m.
- **Rock**: by the game's own rule for real ground (`rock`, snow gives way to rock from 50° to
  60°), 455 m² of the face in plan is rock, a band 8 m wide from z −244 to −300 — the stretch the
  aerial shows bare. Rock is not ridden: a board on it is a crash. I have not seen it drawn: by
  night the place is unlit and the editor shows it black.
- **Open**: no tree within 10 m of the face's middle line, which is the face and a few metres of
  its rim. 65 planted trees went, the lane's included.
- **The way** (`to the cliff`): from the front side's start straight west, where Kilparinne turns
  away south-west — down the shoulder, through the woods in a lane 10 m wide between trunks, and
  out onto the level ground above the wall, ending 12 m short of the rim. Where riders really
  went to it is not known; this is the straight line from the nearest run. The check's rider,
  braked to 30 km/h, rides it to its end. South of the lane the wall's low south end
  (z −222 to −240) was already in the open from Kilparinne.
- **Off it** (by script, from the lane's end, no steering): rolled off at 3–6 m/s the rider falls
  12–15 m and comes down clean at the wall's foot; at 10 m/s it falls 18 m and that is a crash,
  or a sketchy landing with RT held. Past the foot the floor is 35 m across to the next trees
  (x −238), which the script's rider then hit.

### What stands on the hill

- **Lifts** (`parks/lifts/mielakka.json`): each T-bar's two stations and its pylons where
  OpenStreetMap has them (3 on the north one, 5 and 4 on the front pair), and the carpet's two
  ends. Solid. Sizes are typical for the kind, not measured: T-bar pylons 7 m, stations
  6 × 3 × 4 m. The carpet is two knee-high lines between two small boxes.
- **Buildings**: the restaurant is red boarding under one long single-pitch roof, from the
  user's picture of it (which end is the high one, and its heights, are by eye). The rental, the
  lift hut and the hut on the summit (red in the aerial) are plain boxes on OpenStreetMap's
  outlines, snow on their roofs. Two more outlines are drawn as kotas: one round on the map
  beside the restaurant, and one on the front shelf, where the aerial shows a kota on the crest
  — that these two are kotas is my reading.
- **Trees** (`parks/trees/mielakka.json`, 9,485): §5.
- **Light poles**: 20, in four rows. §5.
- **Runs** (`runs`): Pohjoisrinne, Turistirinne, Kilparinne and Vauhtirinne as OpenStreetMap's
  ways, nothing built on them. The bot rides each from top to end at 50 km/h, among the trees.

**Not built:** the rope tow, the fences and banners, the bike-park trails, Harjoitusrinne, the
children's slope and the sled hill (their ground is there; nothing marks them), the
Siirtymäreitti as a line.

### Starts (`Layout.starts`)

| # | Name | Where | Why there |
|---|---|---|---|
| 0 | North side | x −8, z −336, facing north | On the crest north of the top, where the ground already falls 9°. The rails are straight down, the Street to the right |
| 1 | Big jump | x −30, z −313, facing north | The top of the jump's in-run, on the highest ground |
| 2 | Front side | x −58, z −279, facing west-south-west | The runs' own tops are on a level shelf 40 m across; a rider set down there does not move. This is its west edge, where Kilparinne tips over at 15° |
| 3 | Kodan hänkkä | x −50, z −105, facing down the rail | The knoll above the kota |
| 4 | Old kicker | x −37, z −203, facing down Vauhtirinne | Half-way down the run its in-run leaves |

The bot rides the front runs from OpenStreetMap's own tops with 5 m/s to start (`SKATE`): a few
pushes off the lift.

## 5. Trees, lights and night

**Trees** are planted, not surveyed (`scripts/osm-trees.ts`, called by the build). A spruce
stands in every 5.5 m square inside OpenStreetMap's forest outlines (24 ways, less two clearings), moved up to 2 m,
12–22 m tall, by the seeded PRNG. The outlines' edges are the hill's real tree lines — they
match the aerial, the island of trees between the north side's foot and the T-bar included.
None within 13 m of a run's drawn line, 7 m of a lift's, 10 m of a line built here, 4 m of a
building. They are solid, and carry snow (`light.treeSnow`).

Real trees, one by one, would need a surface model, which Finland does not publish beside the
2 m ground: the NLS lidar point cloud (`laserkeilaus/2008_latest/` on the same mirror; a `.laz`
reader and a new download) or a canopy-height raster if one covers Kouvola (not checked). Then
`scripts/import-scenery.ts` finds them as it does elsewhere.

**Night.** The hill is ridden at night under its lights, and the park is set so
(`light.night: 1`; day is 0 in the panel). After the user's picture of it from the car park: a
black sky, the snow bright in pools round the poles and dark between, every lamp a star.

- Night is the game's fourth setting of its one light, beside day, golden and sunny
  (`src/render/light.ts`). That one light stands for the floodlights and still lights the rider,
  the rails and the huts everywhere, so they are always seen.
- The pools are `src/render/lamps.ts`: the snow, the trees and the backdrop keep their colour
  only where a lamp reaches — full to a third of `light.lampReach` (45 m), gone at its end — and
  `light.lampDark` (0.07) of it elsewhere. White round the slope's poles, sodium orange round the
  rail yard's masts. The 80 lamps nearest the riding light the ground; the rest only glow.
- No lamp casts a shadow, and a tree in a pool is lit on every side.

**Light poles** are in the lift file as a kind of their own (`LiftKind.lamp`): 9 m posts with a
lit head, a wire from one to the next, solid. Poles show in every picture of the hill; where
each stands is not known and OpenStreetMap has none. The 48 here are set by eye
(`scripts/import-osm-lifts.ts`): rows beside the north T-bar and down the north side's west
edge, three down the big jump's in-run, two on top, one every 50 m beside each of the four runs,
a row beside the front T-bars, five at the base. Their heads are lit by day too.

## 6. Open questions

- **Kodan hänkkä's size.** The survey gives the bank 3.1 m under the flight. If the rail was
  longer and steeper than 8.4 m at 20°, either the flight ran further down toward the restaurant's yard (another
  1.5 m of fall over 15 m), or the game should make it bigger than life on purpose, as
  Marushka's spines are. Which?
- **Where its riders start from**, and which side they come onto it from.
- **Which rail stood where** on the bench's edge and below the tube, and whether the rainbow and
  the S were up there.
- **The big jump's size**: its lip against a rider, and how far up the first pitch it stood.
- **What the aerial's three lower blocks were**, and from which winter the aerial is.
- **The pictures' licences**, if any of them should be in the repository.

## 7. For the pad

Nothing here says how it rides. To try:

- **The big jump** (`?start=1`): unbraked from the top the bot reaches the lip at 40 km/h and
  lands the roll clean. Whether it feels like the hill's big jump is the question; its lip is
  `BIG` in `scripts/build-mielakka.ts` (3 m at 30°), and the pop is `pop.*`.
- **The second jump** (`?start=1`: land the big jump, then right at once, between the first two
  light poles of the west edge, onto the strip by the woods): the big jump's takeoff again, with
  a table and a built landing. Tried by script at 9.1–13.4 m/s at the lip — unpopped it carries
  8–19 m, a full pop 11–22 m, all clean up to 12.3 m/s; a full pop faster than that came down
  hard (sketchy). The shelf before it is level, so the speed is whatever the crossing leaves:
  the check's rider had 33–45 km/h, more the earlier it turned out of the big jump's landing,
  and 41 on the line drawn. Whether it rides as the big one's equal, and whether it stands where
  the hill had it, is for the pad; its sizes are `SECOND` in `scripts/build-mielakka.ts`.
- **Kodan hänkkä** (`?start=3`): a low kicker and a pop onto a rail that dives away at 20°.
  Whether a hand can come down on its top half, where the bot cannot; whether a boardslide is
  the natural way on, as it is for the bot; whether the lock holds (`rail.*`); and the speed —
  the bot is braked to 20 km/h. Its kicker, height and legs are
  `hankka` in `scripts/build-mielakka.ts`. The restaurant's wall is 20 m past the rail's foot.
- **The rainbow** (z −592): the bot only just gets on. `arch` and `height` on its line in the
  build script.
- **The backward kinky** (Street, z −466): up 1.3 m and off its high end into the air.
- **The down-flat-down** (z −370): met at 25 km/h, slower than the rest; whether the first
  pitch gets a rider there with enough.
- **The north side's speed.** The bot holds 40 km/h down the rails by braking. Unbraked, a
  straight line is at 44 km/h on the bench, 65 at z −520 and 76 at the foot. The snow's own
  levers, for every park at once, are `ground.friction` and `ground.drag`.
- **Night.** Whether the snow reads between the pools, and whether the pools are the right
  size: `light.lampReach`, `light.lampDark`; then `light.sunIntensity`, `light.fill`,
  `light.exposure`; `light.night` 0 for day.
- **The frame rate at night**: the pools cost a loop over 80 lamps for every bit of snow and
  tree drawn. Not measured.
- **The yard**: whether it reads from the north side by day and by night, and whether riding
  through what is drawn there bothers.
- **The old kicker** (`?start=4`): whether the speed off Vauhtirinne is the kicker's, whether
  the gap and the mound feel like the one in the pictures, and the landing — the bot's is
  sketchy. Its size is `OLD_SIZE` in `scripts/build-mielakka.ts` (`'L'`; `'M'` is a 2.5 m lip).
- **Kilparinne** from `?start=2`: 22° for 50 m, the steepest ground on the hill, between trees.

## 8. The view: Kouvola and the rail yard

The hill stands over Kouvola's rail yard, and the yard is what a rider on the north side looks
at all the way down. It is in the game as a backdrop: drawn, never solid (the user's choice,
15 Dec 2026). Positions are OpenStreetMap's (fetched 15 Dec 2026, © OpenStreetMap contributors,
ODbL) in the game's frame: x east of the top, z north (negative). The north side's foot is at
z −625.

**What is there, nearest first**

| What | Where | Size, from the map | How it looks, from the clips and the aerial |
|---|---|---|---|
| A row of bare birches and a fence | z −630 to −660 | | The line between the slope's flat and the railway |
| The railway's feeder substation | x −98, z −650 | A 43 × 34 m compound; its building 26 × 12 m | A long dark-red brick shed, a field of grey lattice gantries behind it, a power line leaving north across the tracks. In the aerial's foreground |
| The two main-line tracks (401, 402) | z −704 and −709 at x 0 | 150 km/h, electrified | Passenger and through trains, 80 m from the foot |
| **The hump** of the sorting yard (Kouvola lajittelu) | x −89, z −742; its rail brakes at x −250, z −720 | | Wagons are pushed over it and roll west into the sorting tracks. A noise survey names its sounds as the yard's loudest: wagons clattering up it, and the brakes' squeal |
| The yard's tracks | 12 across at x 0 (z −704 to −772); 16 at x −300; 52 at x −600; 56 at x −900 (z −487 to −843) | The whole yard is 3.7 km long. 1,524 mm gauge; most of it under contact wire | Under snow a white plain ruled with dark lines, catenary poles and portals across it, rows of standing wagons |
| Floodlight masts | 110 on the map, 51 of them within 700 m east or west of the top | Lattice, 20 m (39 of the 51), 25 m (8), 30 m (2) | Tall thin lattice towers with a head frame, standing over everything. At night they are why the sky is orange |
| A signal box | x −267, z −758 | | |
| The freight yard (Kouvola tavara) | 660 m east, z −870 | 16–18 tracks | |
| Sheds along the yard's far side | z −790 to −1000, x −500 to +300 | Polar 2000 (39 × 26 m), a sawmill (Kouvolan saha, 65 × 39 m), a 156 × 77 m hall, others 40–95 m long, 6–10 m tall | Long, low and red with white roofs: two of them are the brightest things in the view. Stacks of timber beside them |
| Kouvolan lakritsi, the liquorice factory | x −115, z −1004 | 60 × 34 m, three storeys, a chimney | Behind the red sheds |
| A 40 m tower | x 543, z −1852 | 22 × 22 m, the city's | A pale beige slab with a stepped crown, alone above the trees to the north-north-east: in both clips. Probably a water tower (Tornionmäki's is of that age and place); not confirmed |
| Blocks of flats on a wooded rise | north-north-west, about 2 km | | White and beige, five to seven storeys, in a row on the skyline, two thin stacks or masts beside them |
| Forest | the whole horizon | | A dark even band of spruce and pine under a wide sky |

**Further off, not in the north side's view but part of the place**

- The passenger station (Kouvolan matkakeskus) is 1.8 km west at z −596, eight platforms.
- Three roundhouses with two turntables 2.0–2.3 km west (Veturitalli), a wagon works
  (Vaunukorjaamo) 1.2 km west, a 50 m chimney 1.6 km west.
- The town centre is beyond the station: a 12-storey block (Pohjolatalo), the church.
- East: logistics halls 1.1–1.9 km out (VR Transpoint, DSV), and a 40 m grain silo at x 853,
  z −1122.
- South of the hill (behind a rider on the north side, ahead of one on the front side): the car
  park, houses, forest and fields to the horizon; the aerial shows a mill's plume far off.

**What the yard is.** A nationally significant central marshalling yard for passenger and
freight traffic (the Finnish Transport Agency's yard study); called the largest freight
marshalling yard in Finland in the trade press. Its hump is listed among the most valuable
railway heritage in the town.

**Two more pictures from the user** (not in the repository): the yard by day from the hill,
looking toward the town centre — row on row of green and white trains, a brown shed before them,
the town's pale blocks and one tall one behind, a red and white mast, hills on the horizon; and
the hill by night from the car park, which is what §5's night is set to.

**What is drawn** (`scripts/import-osm-backdrop.ts` → `parks/scenery/mielakka.json`,
`src/render/scenery.ts`):

| What | How much | From |
|---|---|---|
| The land | The whole 6 × 6 km map sheet at 20 m, forest where the map draws forest | The survey; OpenStreetMap |
| Tracks | 721, 105 km, each a dark line on the snow | OpenStreetMap |
| Buildings | 4,515 boxes on their outlines, snow on every roof | OpenStreetMap: heights where it gives them, else 3.2 m a storey or a guess by kind; wall colours where it gives them, else picked from a few. The sheds along the yard's far side are painted red, as the clips show them |
| Floodlight masts | 114, with a sodium lamp and its glow | OpenStreetMap, heights too |
| Trains | 1,186 wagons in rakes, each rake one colour, on about half the yard's and sidings' tracks | **Made up** by the seeded PRNG: what stands where on any day is nobody's data. Colours after the user's picture |
| Catenary poles | One every 60 m beside the main line | **Made up** the same way |

What stands on the ridden ground round the park (to 540 m past the foot: the substation's
building, the main line, the hump, the near sheds and trains) is drawn in the park's own pass,
on that ground, and a rider can ride through it. The rest is in the far pass.

**Not drawn:** the substation's gantries, the catenary's wires and portals over the yard, the
signal box as anything but a box, lit windows at night, anything moving. No sound: the hump's
clatter and squeal and a passing train are their own piece of work.

To make it again: `node scripts/import-osm-backdrop.ts <tiles dir> <map cache dir>`, with all
36 tiles of the sheet (`scripts/nls-tiles.py L4443D.tif <dir> 482 487 6744 6749`). The map is
read from OpenStreetMap's API in seven boxes and kept in the second directory.

## Sources

- National Land Survey of Finland, Elevation model 2 m (Korkeusmalli 2 m), sheet L4443D, 12/2026,
  CC BY 4.0. From CSC's mirror of the survey's open data,
  `https://www.nic.funet.fi/index/geodata/mml/dem2m/2008_latest/`.
- © OpenStreetMap contributors, ODbL: the ways listed in `scripts/import-osm.ts` (site
  `mielakka`), written to `parks/reference/mielakka.json`.
- The user's photos, clips and words, 13–14 Dec 2026; kouvolasnowboarders on Instagram (posts of
  21–22 Dec 2017, 8–9 Jan 2018 and 4–6 Mar 2018), looked at as the user's screenshots.
- The rail yard: Finnish Transport Agency, *Ratapihaselvitykset: Kouvola, Kuusankoski ja niiden välinen
  linjaosuus* and *Ratapihojen kulttuuriperintö: Kouvola ja Kuusankoski lähialueineen* (doria.fi); the City
  of Kouvola's noise survey, appendix 10 (rail yard measurements); railfreight.com on Kouvola RRT. Read as
  search summaries, not in full.
- ski.fi, "Mielakka"; Finnish Wikipedia, "Mielakan hiihtokeskus"; Visit Kouvola (search snippets).
