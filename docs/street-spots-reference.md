# Camber — Street Spots Reference

Dec 10, 2026. Research for a street-spot park: which real spots to build, the spot types they stand
for, real dimensions, and what camber needs that it doesn't have yet.

**What's verified:** handrail and stair dimensions (US building codes), the spots and events named
below with a source link. **What's estimated:** every spot's size unless a source gives it, and every
speed. Treat them as starting values; measure from footage or Street View before building a spot.
Public sources on street spots are thin — most knowledge lives in video parts, not text.

## How street riding differs from park riding

- **Spots are flat or barely sloped.** Speed comes from a built drop-in (scaffold or shovelled snow
  pile) or a winch. Riders shovel the run-up, the drop-in and the landing, often days ahead
  ([Fox21 on Duluth](https://www.fox21online.com/?p=116295),
  [Jenkem on Hollywood High](https://www.jenkemmag.com/home/2023/04/28/how-did-a-bunch-of-snowboarders-session-hollywood-high/)).
  → **One spot = one small layout** with its own drop-in and spawn, not a run down one long hill.
- **The rail is not built for the rider.** It starts ~0.9 m above the top landing, so it's ollied
  onto, or a snow run-up is shovelled up to it. Park rails start at snow level.
- **The ground around it is hard.** Stairs, concrete, walls. Missing the rail has a consequence;
  that's what makes a street rail read as big. Real handrails are *thinner* than park rails.
- **Riders say it themselves:** "We grew up riding street rails; now we're actually more scared of
  park rails than street rails" — Halldór Helgason
  ([Whitelines](https://whitelines.com/archive/features/halldor-helgason-favourite-snowboard-slams.html)).

## Real dimensions

| Part | Value | Source |
|---|---|---|
| Stair riser | 0.17–0.19 m (7–7¾ in) | [NFPA 101 / IRC via Access Board, codes](https://www.access-board.gov/ada/guides/chapter-5-stairways/) |
| Stair tread | 0.25–0.30 m (10–11 in min) | same |
| Stair pitch | ~30° at 0.17 / 0.30 | derived |
| Handrail height | 0.86–0.97 m above the nosing (34–38 in) | [ADA §505.4](https://www.access-board.gov/ada/guides/chapter-5-stairways/) |
| Handrail diameter | 32–51 mm (1¼–2 in) | same |
| Handrail extension | ≥ 0.30 m flat past the top nosing; one tread past the bottom | same |
| Park round rail (for contrast) | ~0.10 m | estimate |

Derived, for a straight flight of *n* stairs at 0.17 / 0.30: drop = 0.17·n, run = 0.30·(n−1),
rail length ≈ run / cos 30° + 0.6 m of extensions.

| Flight | Drop | Rail length |
|---|---|---|
| 10 stairs | 1.7 m | ~3.7 m |
| 16 stairs | 2.7 m | ~5.8 m |
| 25 stairs | 4.3 m | ~8.9 m |

**Speed (estimated):** handrails are hit at roughly 4–7 m/s. A drop-in that delivers ~6 m/s needs
about 2.5–3 m of height (v²/2g ≈ 1.8 m, plus losses). Off a 16-stair the board leaves the rail end
~0.9 m above the flat; at 6 m/s along a 30° rail the impact is ~5 m/s into the surface, well under
`land.impactSketchy` (13 m/s). A 6 m drop to flat is ~11 m/s — the edge of sketchy, which is right.

## Spot types

Each type below is a pattern that real spots share. Names are the common riders' terms.

| Type | What it is | Typical size (estimated) | Camber today |
|---|---|---|---|
| **Down rail** | Handrail down one straight flight | 10–25 stairs | Rail exists; stairs missing; catch needs a pop (`rail.rideOn` 0.1 m) |
| **Flat-down / down-flat-down** | Rail with one or two kinks at landings | 2 flights of 8–12 | Multi-point rails exist |
| **Double kink** | Three flights, two landings, one rail | 40–70 stairs | Same, long |
| **Rainbow** | Arched rail, often a bike rack or bridge rail | 3–6 m span | Multi-point rail, curved |
| **Ledge** | Concrete edge down a stair set or along a plaza | 0.3–0.5 m wide | Box (`RailConfig.width`) |
| **Gap to rail** | Air over a gap or a few stairs onto a down rail | 1–3 m gap | Exists in park form (`obstacles-plan` §8) |
| **Wallride / wall to drop** | Ride a building wall or retaining wall, drop off | 2–4 m wall | Panels and blocks exist |
| **Roof drop / roof gap** | Off a roof edge to a built landing; or roof to roof | 2–6 m | Block roofs exist |
| **Closeout rail** | Rail that ends at a wall or ledge: you must exit early | any | Rail + block |
| **Hinge / hip over stairs** | Built snow takeoff that flies a stair set | 15–40 stairs | Kicker exists; needs flat-ground placement |

## Spots

Ordered by how useful each is as a first build. All are public places; build the architecture,
leave out signage, logos and business names.

### 0. Kouvola tunnel stairs — Kouvola sports park (twin down rails) · *first build*
From *Storbis VI* (Storbis, 2006), around 19:12–19:17 on the Lost Snowboard Videos upload:
[youtu.be/Vm9XC_guKNM](https://youtu.be/Vm9XC_guKNM?t=1152). Location: [60.87139, 26.71234](https://maps.app.goo.gl/s1JJrQB55ek7yEet5).
Kalle's screenshots in `reference/kouvola/`. The kiosk sign reads "Kouvolan urheilupuiston …".

**Layout (observed):** a pedestrian tunnel runs through an embankment. Its west mouth has a
concrete wing wall on each side, and each wall carries a guard rail: square steel tube, posts,
chain-link mesh, painted pale green; the wing walls are white-rendered concrete. Colours: trust
Kalle's photos (frames 7–9); the 2006 video shifts them toward grey. The railing also runs flat along the top, over the portal.
The two sides are **not** mirrors:
- **South side:** a stair flight runs down beside the wall, outside it. The rail sits between
  the stairs and the tunnel approach (frames 1–3).
- **North side:** no stairs. Behind the rail is the snowed embankment slope with bushes, at about
  the height of the wall top. The wall's white-rendered face drops to the approach (frame 7, a
  photo from the approach floor, looking at the north wall with the portal on the right).
- **Run-in:** a snow pile against the kiosk at the top of each rail (frame 8). The kiosk sits on
  the embankment right above the portal; the flat railing over the portal is where people watch.
- **Snow fills the stairs** to a smooth slope (frame 9) — the sim's "stairs as a slope" is true
  to the spot, the steps are only visible where the snow is thin.
- **North rail along its axis** (frame 8): slope and bushes level with the rail on the left, the
  full wall drop into the snow-filled approach on the right.
Flat ground at the bottom on the baseball-field side; the groundskeeper's kiosk on top; school
buildings and the old baseball stand's truss roof behind.

**How it's ridden (observed):** a shovelled snow pile on the top flat by the lamp post is the
drop-in; short run across the top, ollie onto the rail, boardslide down, land on the flat field.
The railing also runs flat over the portal; on the second side the rider pops on at the kink, so
the ridden part is straight down. Outside the rail is the wing wall's full drop to the tunnel
approach — that's the consequence that makes it read big.

**Aerial photos before the renovation:** Kouvola's city WMS
(`https://kouvola.asiointi.fi/TeklaOGCWeb/WMS.ashx`, EPSG:3067) has layers `Ilmakuva 2004`,
`Ilmakuva 2008`, `Ilmakuva 2014`, `Ilmakuva 2018 Kouvola`. The pin is at ETRS-TM35FIN
E 484379, N 6748496. Google's imagery is after the renovation.

**Plan (marked by Kalle on an aerial photo, measured on the 2008 city aerial at 25 px/m):**
the tunnel runs east–west under a north–south footpath that sits on the embankment, between the
baseball stadium (west) and the athletics stadium's west stand (east). The mouth faces west.
Both rails run east → west, down from the footpath to the flat on the baseball-field side.

| Measured (2008 aerial, ±0.5 m) | |
|---|---|
| Wing walls / rails, horizontal run | ~6.5–7 m, east → west |
| Tunnel approach between the walls | ~6 m wide |
| Stair flight beside the south wall (north side has none) | ~6.8 m run, ~2 m wide |
| Footpath on top (the "short flat") | ~3–4.5 m from the athletics stand's wall to the rail start |
| Run-out west | 15 m+ of flat before the field (now built over by the new stand) |

Cross-check: a 6.65 m run at 19 treads × 0.35 m with 20 risers × 0.16 m gives a 3.2 m drop at
~26°, which matches the footage and a pedestrian tunnel (≈2.7 m clearance + deck). The drop-in
pile sits on the footpath against the stand, so the run-in is only 3–4 m — the pile's height
does all the work.

**Sizes (estimated from frames; measure on site or Street View):**

| Part | Estimate |
|---|---|
| Stairs | 18–20 steps, riser ~0.16 m, tread ~0.35 m, ~25° |
| Embankment height | ~3–3.5 m (tunnel clearance + deck) |
| Rail | square tube ~50–60 mm, ~1.0 m above the nosing (guard rail, not handrail), ~7.3 m along the slope (6.65 m run) |
| Post spacing | ~2 m |
| Stair width | ~2 m (aerial) |
| Top flat | ~3–4.5 m to the rail start (aerial) |
| Drop-in pile | ~1.5–2 m above the top flat |
| Wing wall drop beside the rail | ~3 m at the top, to ground at the bottom |

**Build in camber:**
- Ground flat (pitch 0). Embankment as a ridge across the spot: flat top, snow slopes. The tunnel
  isn't ridden; draw the portal as a dark recess in the wing walls, keep the embankment solid
  (the heightfield can't hold a hole anyway).
- Two stair flights (stairs primitive), wing walls as blocks, two rails mirrored, flat section
  over the portal as a third rail segment — or the same rail as a flat-down.
- Drop-in: a snow pile on the top flat. Its height sets the speed at the rail: tune that first.
- Square rail: render-only profile. A square top locks a boardslide a bit more than a round one —
  worth a param later, not now.
- Context: kiosk, grandstand truss, school blocks, office tower as boxes.

**Why first:** your own reference footage, a known place, one stair primitive plus existing
rails and blocks, and the drop-in-from-a-pile is the simplest speed source. A winch isn't needed.

**Both mouths (Kalle):** the east mouth is almost identical — wing walls and rails running up
from the east flat to the footpath. So the embankment is a spine with a rail pair on each face,
and the north rails (and the south ones) sit roughly in line across the 3–4.5 m footpath.

**Add-on: winch lines over the top.** Winch on the west side, rope through the tunnel, rider
starts on the east flat and lets go before the embankment. Numbers below use the measured spot
(3.2 m rise, 26°, 7.3 m rail, 3–4.5 m path) and current params (`rail.friction` 1.0,
`rail.slideFriction` 2.0, gravity 9.81); air drag ignored, so real needs are a little higher.

| Line | What | Speed at let-go |
|---|---|---|
| **Spine transfer** | Up the snowed stairs or slope, fly the footpath, land on the far snowed slope | ~10–11 m/s (≈7.5 m/s at the lip clears 4.5 m and lands on a downslope — soft) |
| **Up rail → gap → down rail** | 50-50 up the east rail, pop off its top, gap the path, catch the west rail down | ~11.5 m/s for a 50-50; ~12.5 m/s for a boardslide up (slides scrape: 3 m/s² vs 1) |
| **Up rail → off the top** | Up the rail, pop out over the path, land on the far slope | ~11 m/s |

All are inside the planned winch range (6–13 m/s) but near its top — this is the spot where
winch speed and let-go timing really matter. The pop onto the up rail starts from its bottom
end, ~0.8 m above the snow, so it's an ollie onto a rail that is climbing.

**Run-up: the athletics stadium.** The east mouth opens toward the track and football pitch —
100 m+ of flat. Flat ground gives no speed by itself (friction only takes it away), so this is
the winch's runway, not a drop-in: room for a long rope, a gentle pull (3 m/s² reaches 12 m/s
in ~24 m and 4 s), and approaches from different angles to line up the north or south rail.
Build it as flat ground with track paint and goals; the stand along the track's west side is
context. If a drop-in without a winch is wanted here, the snowed stand terraces are the
candidate — heights not measured yet.

**Up rail out of speed:** decided by what `railed.ts` already does — below `rail.stallSpeed`
(1 m/s) you drop off the side you lean to. On this spot a 50-50 tops out at ~7 m/s from a
12.5 m/s tow, so it only comes up when the tow is let go early.

#### Built (`parks/kouvola.json`, `parks/kouvola-winch.json`)

`node scripts/build-kouvola.ts` writes both from the numbers in its `SPOT` block;
`npm run kouvola` rebuilds and rides them (`scripts/kouvola-check.ts`).

- **Ground:** flat (pitch 0), 200 × 200 m. Path centre line at z −70; +X north, −Z west.
- **Embankment:** a new `embankment` shape (`src/sim/features.ts`). Path 4 m wide at 3.2 m, faces
  falling 3.2 m over 6.8 m (~25°), 90 m long. Each mouth is a 6 m cut taken straight down to
  the ground.
- **Wing walls and portal:** built faces. Panels gained `heightEnd`, so a top can slope with the
  stairs, and `retaining`: earth behind, so a rider flying over the bank along the rail line is
  never pushed through the wall. Walls are white, the portal is dark.
- **Railings:** each wing wall has a ~7.9 m pale green square tube, 1.0 m above the wall top and
  0.89 m above the snow at the bottom end, plus a 0.5 m flat onto the path. A flat railing runs
  over each portal. The look is render-only: `RailConfig.look` sets a 55 mm tube, a post every
  2 m and chain-link.
- **Fences (2026-12-11):** the chain-link under every railing is solid. The build script stands
  two faces back to back on each railing's line (`PanelConfig.hidden`: not drawn, the look
  draws the mesh), their top 0.2 m under the rail. Into one you bonk or are pushed off; along
  one at speed is a wallride; under a railing is no longer a way through, and riding off the
  portal is stopped by its railing. The winch can be planted anywhere, so what is drawn at a
  street spot should stop a rider: still only drawn are the posts, the winch's post and the
  stair nosings, and a railing itself has no sides.
- **Stairs:** a render-only prop, 19 nosings poking out of the snow on the south face. The snow
  surface is what's ridden.
- **`kouvola` (drop-in):**
  - A snow pile (`shelf`, 2 m above the path, 34° face) at the top of each west railing, with a
    kiosk block behind it.
  - The start is on the north pile with a 1 m/s hop (new `spawn.speed`). Riding straight down,
    you catch the rail from the snow at ~4 m/s and come off the bottom at ~7.7 m/s.
  - The east mouth's railings are left out here: the kiosks stand where they top out.
- **`kouvola-winch` (tow):**
  - No piles. The winch is 40 m west on the baseball field and the rope runs through the tunnel.
    The start is 60 m east on the athletics field, on the line of the south railing, the east
    mouth's only metal one (photos): the south wall, its railing, the stairs beside it and their
    wooden handrail angle 12° out, toward the south stand, going down, the cut widening (2008
    aerial; the angle a guess, `SPOT.splay`; the embankment's cuts gained `splay`). The stand's
    north end is 2 m past the handrail's foot. The north wall runs straight, with no railing, beside the north office.
    The east portal's top is skewed 25° off the path's line (aerial reads ~29°, blurred;
    `SPOT.skew`; the embankment's cuts gained `skew` and `landing`): the south wall starts
    ~2.8 m further down the bank than the north, and the triangle in front of the portal is the
    crest carried on, flat (photo). The railing is one piece: from the north office's corner on
    the path, flat over the portal to the south wall, then down it. The stairs start level with
    it at the south wall's start, on a strip of the crest carried on beside the wall, and run
    steeper to the field (11 steps over ~4.1 m); a white wall along their far side stands over
    the bank there. The snow mesh (0.5 m grid) steps in teeth along
    a diagonal edge, which a white face hides and a dark one shows: the skewed portal's face is
    white and the tunnel's opening a dark face 2.5 m tall, 0.8 m in front of it between the walls.
  - The tow pulls to 12.5 m/s, reached in ~45 m.
  - Lines the bot rides clean:
    - Let go ~36 m out, ollie onto the east up rail, top out slow onto the path. It runs 12°
      off the tunnel's line, so it no longer lines up with the west railing: up, over the path
      and down that one is gone.
    - Spine transfer on the bank south of the south stand (x −35; both stands fill the bank
      beside the mouth): let go ~10 m before the foot and leave the crest at ~9 m/s. At a 12 m/s tow it comes up just short onto the path.
- **The field's buildings and stands (2026-12-11):** north and south of the east mouth, the
  athletics field's office and storage building (19.9 × 5.6 m, 6 m) on the ground, its back wall
  on the footpath's edge; the bank stays beside it and is buried inside it. Blocks gained
  `ground`: a building's walls stand on the ground, not on the snow just outside them, which
  beside a bank is the bank's face. In front of each, the field's stand: concrete rows with a
  wooden bench on each (photos, 2026), 8 rows × 0.9 m rising 0.4 m each from a 0.5 m front wall
  (3.3 m for the back row). Each row is a block from its edge back to the office, its faces only
  the riser over the row in front (blocks gained `foot`) and ridden on from behind (blocks
  gained `retaining`); the treads are its roofs, ridden flat, so riding down the stand is a
  set of 0.4 m drops and into a riser is a wall. The ends are open (photos): the rows step down
  to the ground, and a rider along a row rides off its end. From the ground all of it is solid;
  checks in `kouvola-check.ts` ride into the stand's front and both ends, along two rows off
  its end, and the office's back wall from the path. A feature above a roof now
  keeps its own slope, taken against the roof.
  - Photos (2026-12-11): the north building's south-west corner is on the path at the east
    mouth's north wall; the stand runs north along the track's
    straight from there. Stands B and C carry on north of it (below).
  - Measured, 2008 aerial (±0.5–1 m): north of the mouth, a flat-roofed building ~5 × 20.5 m
    against the path's east edge, from ~4 to ~25 m north of the tunnel's centre line, with
    ~8 terrace rows (~7.2 m) in front facing the track; south of the mouth (2004 and 2008, gone
    by 2018), a white-roofed building ~21 × 8–9 m following the track's curve, ~2–23 m south of
    the centre line and ~10–32 m east of the path.
  - Measured, OpenStreetMap and the 2018 city aerial (2026-12-13): OSM has the north building
    (`building=service`, `building:levels=2`, no height), 19.9 × 5.6 m, x 3.0–22.9 and its back
    wall 0.6 m into the path in this frame (within OSM's accuracy; built on the path's edge).
    The frame: the OSM footpath and tunnel turned ~5° (the path's line, the tunnel's 4.8°, the
    building's 5.0°), its origin where their centre lines cross. OSM came through Overture Maps'
    buildings and transportation themes (release 2026-11-18.0, S3), Overpass not answering from
    here. The aerial, resampled into this frame: the stand's rows from the office's front to
    z ≈ −55.3 (7.3 m), on past the office's north end to x ≈ 27.3, in front of an aisle down
    from the path; beyond, a second section (x ≈ 27–52) whose rows climb the bank from the
    track to the path, a block with stairs (x ≈ 52–59) and a third section north of it (built
    since: below). Overture's Microsoft-ML outline of the stand is wrong (over
    the track). Nothing south of the mouth in OSM or the 2018 aerial: the stairs, grass and the
    track's curve.
  - Not measured: every height. The building's 6 m is a guess for 2 storeys, its back half
    buried by the bank (2.8 m over the path); the rows' riser and the front wall too. No Street
    View: its imagery needs a Maps Platform API key. South of the mouth only the stairs and their
    wooden handrail are left (photos, 2026-12-13): no south stand.
- **North along the path (2026-12-13):** OpenStreetMap's barriers, buildings and footways
  through Overture Maps (base theme `infrastructure`, release 2026-11-18.0), the 2018 aerial,
  two photos from the south bank.
  - Stand B (x 27.6–50.75) and C (x 57.7–99): rows from the field's edge (B z −55.2, C −57.6)
    back to OSM's walls along the path (`barrier=wall`: B z −70, C −70.7 in two runs with a gap),
    the back row level with the path, a 1 m wall over it with a coping. Seats on each row: B in
    dark, white, red (aerial) and yellow (photo; where, unknown), C grey. C's north end: OSM's
    retaining wall at x ~100. A wooden booth on B's top (photo; place a guess).
  - The second tunnel (OSM's tunnel footway; the user, 2026-12-13): from the field between B and
    C west under the stands' top, south under the plaza, out at the notch facing the baseball
    field. East mouth: OSM's retaining walls, a 6.4 m cut at x 54.2 from the portal (z −70.4) 12 m
    out to the field. West portal: the notch's north end, x 38.5, z −72..−79. Railings on its
    walls: guesses, as the first tunnel's (no handrails in OSM).
  - The plaza (photos; OSM's walls and footways): west of the stands, from the notch north to
    the ice hall's south and east sides, level with the path and the stands' tops; north of x 38 the path is the tunnel
    under it, not on top. A new terrain shape, `plateau`: a polygon, each edge a face or sheer.
    Its edge: the tunnel's portal and OSM's retaining wall along the notch (sheer, a wall 0.5 m out
    to hide the snow mesh's teeth, carrying on down beside the face), then a 6.8 m bank down to the
    baseball field along OSM's footway on its crest, on to the hall's south-west corner; along
    the hall's east side to stand C (a guess). The hall's west and north sides at the car park's
    level, the field's (Yle photo, 2019). The baseball field below it, at the field's level too.
    Bank 2 stops at stand C's north end (x 102).
    A plateau face falls outward only: where two edges meet in a notch, neither fills it.
  - The notch: OSM's retaining wall on the path's west edge, x 24.4–38.5, the bank cut back to it,
    level ground in front; the big spruce in it, another on the plaza by the stairs (aerial;
    heights guesses). Stairs (OSM `highway=steps`): down the bank south of the notch, from the
    plaza down to the baseball field by the spruces, and a wide flight by the hall's corner
    (photos; its place a guess). The floodlight tower, OSM `tower:type=lighting` at (19.6, −75.1):
    lattice, 30 m (a guess).
  - The ice hall (OSM "Kouvolan jäähalli", 11 m): its rounded rectangle as crossed
    boxes and chamfered corners, white, three raised bands along the roof and four guyed masts on
    the outer two (photos; their place along it a guess). Its entrance building on the south side
    (OSM, 4 m), dark. The white membrane in the 2018 aerial (x 62–100) was temporary: not built.
  - The walkway and the tunnel to the hall's front door (the user's account and photos; Google's
    Street View, April 2025; the 2018 aerial, Yle's photos): from the plaza's edge on the wide
    stairs' crest by the tunnel deck, 24 m down along the crest to the street's level at
    Topinkuja's roundabout, ~4.5 m wide. On its car-park side a wall for its first 3 m, then a
    bank of shrubs falling 4 m to the car park, a flight up it from the car park by the deck
    (15 steps) with a handrail on its deck side turning down from the top one, the top rail open across the flight's head; the dark handrail along the bank's top from the deck's ledge corner, level with
    the plaza there, rising to 0.9 m over the walkway and on down to the roundabout; it can be
    ridden. On the other side a wall beside the stairs for 12 m, then a lawn. The tunnel deck: the
    plaza carried to the hall's corner, its front facing the car park with the tunnel's dark mouth
    (to the front door). Door A on the corner past it, at ground level. The wide stairs end at
    the walkway's head (they really run on below it). Sizes: guesses.
  - The baseball field's stand (2018 aerial; photos: yellow seats, an orange railing on top),
    replacing the first build's school block, which stood where it is: two sections bending round
    the field (x 26–31 along z −135..−123, then x 3–25 along z −121..−101), 10.6 and 12 m deep,
    rows up to ~4 m (guesses), a 1 m back wall with an orange coping, the yard behind at the
    field's level. The school's wallride bank moved to the stand's back wall. Ridden straight on
    off the first tunnel's north rail, the line meets the stand's end ~20 m past the landing.
  - The generated ground widened to 760 m so the ice hall stands on the flat, short of the
    generated side banks.
- **Context:** the old baseball stand and the school (since replaced by the baseball field's
  stand, 2026-12-13), solid blocks whose walls can be wallridden.
- **Roof edges, ledges, drifts (2026-12-11):** the first of the building kit — every edge a
  rider can reach is ridden.
  - Copings: a box rail 0.3 m across on every roof's edge (offices, school, baseball stand,
    kiosks), one per edge, stopping 0.3 m short of the corners; and ledges on the stands'
    front walls (0.5 m) and along every row's bench. Rails gained
    `ground` (measured from the ground, since a roof isn't snow) and `look.coping` (drawn flat on
    what it tops, no posts).
  - Drifts: a new `drift` shape, snow against a wall. `ramp` (eased, meeting a roof flush) was
    built up the middle of each stand to its office's roof and taken out again: a 5.6 m pile
    with near-vertical sides that read as a block. `bank`: 1.5 m against the school's south wall and
    the baseball stand's east wall — in at ~10 m/s and ~45° off the wall it is a wallride; at
    12 m/s off the school's bank the wallride carries up onto its 9 m roof edge.
  - The drift heights and where they stand are guesses: shovelled, as a crew would build them.
- **Walls facing −across are drawn turned (2026-12-11):** a block's or a panel's face toward
  −across was drawn unturned (a mirrored basis), in every park; render only.

Not built: walking, a hard-surface bail, the tunnel ridden through (the portal is a face),
textures. Wanted: snow kickers and landings built into a street spot by the rider or the editor
— the shovelled jump to a roof, a gap or a landing off a wall that makes a street spot a line.

### 1. Hollywood High 16 — Los Angeles (down rail)
The classic skate handrail: a 16-stair set with a handrail on Highland Avenue. Snowboarded with
snow trucked from Mt. Baldy and a pallet drop-in
([Snowboarder](https://www.snowboarder.com/news/hollywood-high-16-snowboarding)); sessioned again by
Pseudo Corp ([Jenkem](https://www.jenkemmag.com/home/2023/04/28/how-did-a-bunch-of-snowboarders-session-hollywood-high/),
[Torment](https://tormentmag.com/p/pseudocorp-hollywood-highschool-16-set/)).
- **Build:** 16 stairs, 2.7 m drop, ~5.8 m rail; flat top landing with a 2.5–3 m drop-in; snow
  landing shovelled on the flat. Street-side, so a wall of buildings behind.
- **Why first:** the simplest real street spot, well documented, exactly one new primitive (stairs).

### 2. Helsinki Cathedral steps / Senate Square (event build)
Red Bull Heavy Metal, 7 March 2026, the first outside North America. Zone 1: a hinge that flies the
cathedral stairs, or a rail with a ~6 m drop under it, then a barrel-sauna jump and smaller rails
and benches. Zone 2: five rails
([Snowboard International](https://www.snowboard.international/features/red-bull-heavy-metal-2026-made-its-mark-on-helsinki/?v=0b3b97fa6688),
[Lataamo](https://www.lataamo.fi/en/red-bull-heavy-metal),
[Time Out](https://www.timeout.com/helsinki/news/red-bull-heavy-metal-helsinki-012226)).
- **Build:** monumental stair flight (measure: step count and width from photos), a drop-in at
  the top of the steps, the hinge and the drop rail side by side, square below.
- **Why:** local, iconic, and it is a snow build on real architecture — exactly what camber's kit
  does. Measure the steps on site or from reference photos.

### 3. Halldór Helgason's 70-stair double kink (double kink)
Hiked about 100 times before security moved them on
([Onboard](https://onboardmag.com/features/the-helgasons.html)). Location not given in the source.
- **Build:** three flights (~23 stairs, ~3.9 m drop each), two flat landings, one continuous rail,
  ~12 m total drop.
- **Why:** the "bigger and bolder" ceiling. Build after a down rail feels right.

### 4. Anchorage 18-stair ledge (ledge)
Named as Anchorage's main draw, an 18-stair concrete ledge; many of the city's rails were pioneered
by Jason Borgstede (forum source,
[Newschoolers](https://www.newschoolers.com/threads/famous-spots-snowboards-skiers-hit.757188/) —
unverified).
- **Build:** 18 stairs, 3.1 m drop; concrete ledge ~0.4 m wide alongside, ~0.5 m above the nosing.
- **Why:** the ledge as a distinct feel from the rail — wider, boardslides lock in.

### 5. Burlington, Vermont (gap to down rail)
Remembered as where gap-to-down tricks took hold; the school has since been torn down (forum
and magazine mentions, unverified). Burlington's "Big Green" handrail rims a walkway two stories up
at Main Street Landing ([VT Ski + Ride](https://vtskiandride.com/zeb-powell-from-x-games-gold-to-burlingtons-streets/)).
- **Build:** flat run-up, 1–2 m gap over the top of a stair set, onto a 10–12 stair down rail.

### 6. Rail Gardens — Olympus Hills Park, Salt Lake City (multi-rail spot)
Called the most legendary rail spot in snowboarding, featured in "virtually every American
snowboard movie"; snowboarding banned with fines since 2021 per petitioners
([Change.org](https://www.change.org/p/preserve-snowboarding-access-and-culture-at-rail-gardens-olympus-hills-park),
[Slug Mag](https://www.slugmag.com/community/action-sports/snow/ski-snowboard/in-da-streets/),
[Freeskier](https://freeskier.com/stories/spot-check-salt-lake-city-utah)).
- **Build:** a park on a hillside with several short stair sets and handrails — a spot with
  options rather than one rail. Layout and sizes need reference footage.
- **Why:** the one spot that already sits on a slope, so it could chain without drop-ins.

### Others worth a look
- **Minnesota State Capitol, St. Paul** — Heavy Metal's home: rails, stairs and ledges on the
  Capitol steps, snow trucked in from Buck Hill
  ([CBS](https://cbsnews.com/minnesota/news/red-bull-heavy-metal-snowboarding-event-st-paul)).
- **Stockholm** — Frontline Rail Jam 2015 on a double-kink down; Halldór won it
  ([Snowboarder](https://www.snowboarder.com/snowboarders/frontline-rail-jam-2015)).
- **Helsinki street** — Eero Ettala's *Helsinki Transitions*
  ([Snowboard Mag](https://snowboardmag.com/videos/helsinki-transitions-eero-ettala-snowboaring-through-finlands-capitol));
  a 2018 bridge called the "Rock n' Roll Carrot" is a classic multi-crew spot
  ([Powder](https://www.powder.com/skiers/finland-street-skiing-capital)).
- **Madison, Wisconsin** — Sam Anderson's *Quicksand* (2022), big urban handrails
  ([Channel 3000](https://www.channel3000.com/madison-magazine/sam-anderson-takes-street-snowboarding-to-new-heights/article_736cd58e-a409-11ee-810d-b3b3775c0d4b.html)).
- **Montreal** — double kink downtown near McGill, Olympic Stadium ledges (forum, unverified).

## What camber needs

Mapped against the code (`src/park/layout.ts`, `src/sim/rails.ts`, `src/sim/walls.ts`).

| Need | Proposal |
|---|---|
| **Stairs** | New `ShapeConfig` kind: `count`, `riser`, `tread`, `width`. Sim it as a smooth slope at the stair pitch — snow-filled stairs ride like that, and a stepped heightfield would chatter the board. Draw the steps. |
| **Flat ground** | A spot layout with `pitch` 0 or near it; check the ground and speed code accept that. |
| **Drop-in** | Scaffold deck + 30–35° ramp + transition, 2.5–3 m high. Try a block with a steep ramp first; a new shape only if that doesn't ride. |
| **Pop-on rails** | Street rails start 0.9 m up, above `rail.rideOn` (0.1 m), so they already need a pop. Check the pop reaches 0.9 m at 4–7 m/s; if not, shovelled run-ups (snow shape to rail height) as real crews do. |
| **Ledges** | `RailConfig.width` 0.3–0.5 m, drawn as concrete with a block under it. |
| **Rail look** | Posts at ~1.5–2 m spacing, steel colour, a render-only thickness separate from `rail.captureRadius`. Real scale first; exaggerate only if it doesn't read. |
| **Context** | Untextured boxes for buildings and walls around the spot, flat-shaded concrete, brick, asphalt. No modelled meshes, no asset pipeline. |
| **Landings** | Shovelled snow patch on flat; everything else hard surface. A hard-surface type that bails harder than snow is truthful but new — decide later. |
| **Winch** | See below. Makes flat and uphill spots possible. |
| **Spot switching** | Each spot is a layout under `parks/`, switched like parks today. |

## Winch

A winch opens spots a drop-in can't: flat plazas, flat ledges and flat bars, wallrides on a
level street, and **up rails** and up-flat-down, which only exist in street riding because only
a winch gets you up them. Real crews use homemade gas winches; the rider holds a rope handle,
gets pulled to speed and lets go a few metres before the feature
([Western Report](https://westernreport.fims.uwo.ca/?p=4395)).

**Risk:** if the tow is automatic, the run-up becomes a cutscene and speed stops being the
rider's problem. The skill in a real winch run is the line and the let-go — keep both in the
player's hands.

**As built** (`src/sim/winch.ts`, `src/sim/skate.ts`):

- **The pull:** only on the snow, horizontal toward the winch. It adds up to `winch.accel`
  (3 m/s²) per second until your speed along the rope is the spot's speed (`layout.winch.speed`,
  else `winch.speed`), then holds there. The board still carves, so you can swing wide of the
  rope to line up.
- **X (F on the keyboard):**
  - Pressed while towed: let go, on the press.
  - Tapped when not towed: hook on. Needs a winch, more than `winch.release` (6 m) from it and
    within `winch.maxRope` (150 m).
  - Held `winch.plantHold` (0.6 s) while slower than `winch.plantSpeed`: plants the winch where
    you stand.
- **B held** the same way: the start is here. Y then puts you back there, on the rope.
- **Letting go by itself:** popping, a rail, a wall, a bail or riding off a lip lets go. So does
  coming within 6 m of the winch. The drop onto the snow at the start doesn't.
- **A (C on the keyboard):** a skating push of `skate.push` m/s along the nose, repeated every
  `skate.interval` while held, up to `skate.maxSpeed`.
- **Takes:** every run records the start and winch as they are when it begins (`spawnOf`), so
  planting mid-session replays.
- **Editor:** "set winch: then click the snow" and "remove the winch".

**Proposal (sim)** as first written:
- A spot can have a winch: anchor point, rope length, target speed. Not a new state — a pull
  added in `grounded.ts` while `towed` is set. The rider still carves and holds an edge; the rope
  pulls toward the anchor, so a line off the rope's axis swings, as it does for real.
- Pull is a velocity target along the rope with a capped acceleration, not a force spring
  (kinematic controller, invariant 1). Estimated: target 6–13 m/s per spot, reached in 3–6 s.
- Let go with a button. Holding on past a marked distance before the anchor releases you anyway.
  Airborne, railed or walled releases the rope.
- Params: `winch.speed`, `winch.accel`, `winch.releaseMin`, all in `params.ts` and Tweakpane.
- Render: rope line from hand to anchor, slack after release. Winch drawn as a box.
- Determinism: winch state lives in `RiderState`; the let-go is an input; recorded takes replay.

**Big winch spots.** A drop-in tops out around 6–8 m/s; a winch doesn't, which is what makes the
big urban features possible. Sizes estimated, from projectile range and `panel.climb`:

| Spot | What | Speed at let-go | Camber kit |
|---|---|---|---|
| **Building wallride** | Ride a building or retaining wall 2–4 m up, drop off or back down | 8–11 m/s, into the wall at 30–45° | Block faces (`walls.ts`) |
| **Wall to drop** | Up a wall, off its top edge onto a lower street or a roof | 8–10 m/s | Block faces + block roofs |
| **Street gap** | Snow kicker on flat, over a road, fence, stair set or canal to a shovelled landing | 9–13 m/s (30° lip: ~7–15 m of air) | Kicker on flat ground; landing as a snow shape |
| **Flat kicker to bank / wall** | Kicker in a plaza into a bank or wall | 8–11 m/s | Kicker + quarter or panel |
| **Gap to wallride** | Air off a kicker straight onto a wall | 9–12 m/s | Kicker + panel |

Landing truth: most of these land on flat or a short shovelled ramp, not a park landing. At
10 m/s off a 30° lip to a landing at lip height the impact is ~5 m/s into flat — fine. A gap with
a 3 m drop to flat is ~9 m/s — near `land.impactSketchy` (13 m/s), which is right for a street gap.
Check that kickers and landings can stand on flat ground; today the kit sizes kickers from slope speed.

The let-go matters more here: too early and you come up short, too late and the rope pulls you
off line at the lip. That's the skill a winch spot asks for.

**Movable winch and start.** Real crews carry the winch to the line they want; a fixed winch per
spot would kill most of what a winch opens up (Kouvola alone has three lines and many approach
angles). Proposal, no menu (CLAUDE.md "no UI chrome"):
- *Plant:* stop where you want the winch and press a button — the winch drops at your feet,
  facing where you face. One per spot; planting again moves it.
- *Hook on:* ride or walk away from it and press again — that's the start. The rope's length is
  the distance; the pull points at the winch. Respawn returns to this start, hooked on.
- *State:* winch anchor and start live in `RiderState`, like `spawn` does today
  (`state.ts:135`). Plant and hook-on are inputs, so a recorded take replays them —
  determinism holds.
- *Authoring:* a spot's JSON can still carry a default winch and start, so every spot rides out of
  the box; the park editor places them like any feature.
- *Limits:* max rope length (param, e.g. 150 m); the rope pulls in a straight line — it doesn't
  wrap around obstacles or snag, which is fine as long as the pull ends at let-go.

**Getting around on flat (decided: skating first, walking later).** Planting a winch and walking away from it needs some way to move
at low speed; camber has none today. Order: (1) place winch and start in the park editor —
no new mechanics; (2) **skating**: rear foot out, push along at 1–3 m/s on flat, a grounded mode —
it's how riders really move between spots; (3) walking with the board off only if (2) isn't
enough — a procedural gait is a big rig job.

A spot then picks drop-in, winch or both. Rail Gardens-type sloped spots need neither.

**Built so far:** the Kouvola tunnel stairs with a drop-in pile and a tow, the winch (spot
winch, plant with X held, start with B held), and skating (A pushes). Each is listed under
spot 0 above, and the controls are on the controls sheet.

**Order:** stairs + drop-in → Kouvola tunnel stairs → ride it until it feels right →
kinked rail → ledge → winch (flat ledge or up rail) → Helsinki Cathedral build → double kink. One spot at a time; each gets a
bot check in the style of `kit-check` before the next.

**Milestone note:** this is park content (milestone 7). Milestone 6 (wallrides + butters) has not
been marked passed.

## Kouvola reference frames

![Top: kiosk, rail start, snow beside the stairs (Storbis VI, 19:12)](reference/kouvola/01-top-drop-in-pile.jpg)
![Boardslide down the tunnel-side rail](reference/kouvola/02-boardslide-tunnel-side.jpg)
![Runout: flat field, grandstand, school (19:17)](reference/kouvola/03-runout-flat-field.jpg)
![South rail from the approach: flat over the portal, pop on at the kink (video colours read grey)](reference/kouvola/04-other-side-rail-over-wall.jpg)
![South rail from the approach: boardslide above the wing wall (video colours read grey)](reference/kouvola/05-other-side-boardslide.jpg)
![Runout buildings](reference/kouvola/06-runout-buildings.jpg)
![North rail from the tunnel approach, portal on the right (Kalle's photo)](reference/kouvola/07-north-rail-from-approach.jpg)
![North rail along its axis: slope left, wall drop right, run-in pile at the kiosk (Kalle's photo)](reference/kouvola/08-north-rail-along-axis.jpg)
![South rail from the snowed-in stairs, kiosk and flat railing on top (Kalle's photo)](reference/kouvola/09-south-rail-snowed-stairs-kiosk.jpg)
