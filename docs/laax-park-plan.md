# Laax: the real park on the real ground

`?park=laax` already rides the real mountain. The park on it is mostly invented. This is what
the real park is, where it sits in the game's own frame, what the ground data already holds
of it, and the order to build it in.

Coordinates below are the game's: x is metres right of the centre line looking down the fall
line, z is metres down from the top (negative is downhill). The frame is `LAAX_FRAME` in
`scripts/swisstopo.ts`: top centre LV95 E 2735540, N 1188563, fall line on a bearing of 175°.

## 1. What the game has now

- **Ground, real.** swissALTI3D 2019 at 2 m (`parks/ground/laax.json`, x −240..240, z 60..−760)
  and at 4 m around it (`laax-around`, x −800..800, z 300..−1452). Real trees and lifts.
- **Park** (`scripts/build-laax.ts`), after the second pass (§5):
  - `pro kicker line`: two rails on the drop-in beside the MiniPipe, then a takeoff on each of
    the four earth tables, the landings the earth's own — real. It runs on down piste 60 into
    P60's jibs: a roller and four shaped rails on a groomed trail — to rules, not from footage.
  - `pro kicker line, left` and `pro kicker line, rails`: each table as the reference's
    jump-or-rail deck — a second, smaller takeoff and a rail that stops at the knuckle
    (`docs/shredders-obstacles.md`).
  - `p60 lower`: on down the drawn park line to its end — a roller, a box and a rail on a
    bench, a step-down off it, two kickers on the steep pitch, a quarterpipe. To rules.
  - Superpipe and MiniPipe: built on their own trenches.
  - `rail decks`: four built snow decks down the open face east of the tables, a kicker and
    three rails on each. Invented, on real ground shaped for it (`docs/laax-layout-plan.md`).
  - `backcountry`: booters below the park, on the 4 m ground. Invented.

## 2. References

| Source | What it gives | How far to trust it |
|---|---|---|
| OpenStreetMap (ODbL) | Outlines of the Superpipe, the MiniPipe, Snowpark Curnius (P60) and Snowpark Ils Plauns; piste 60; every lift | Real positions, hand-traced from imagery, undated. The pipe is drawn 139 m long against an official 200–220 m |
| swissALTI3D 2019 (already in the repo) | The permanent earthworks: the pipe trenches and the kicker line's four tables | Surveyed, summer. Winter snow is built on top of it |
| LAAX map (laax.com/map) | The park's own structure: slope group 60 is 60.1 Pro Kicker Line, 60.2 No Name Park, 60.3 Minipipe, 60.4 Superpipe, 60.5 P60; 51.1 Snowpark Ils Plauns; 51.4 Whoop de Doo; 49.3 Beginner Park | Official and current, but drawn on a panorama picture: no real coordinates |
| LAAX press kit, winter 2025/26 | Five parks (Beginner, Ils Plauns, P60, NoName, Whoop-De-Doo); superpipe 22 m wide, 7 m high, 200 m long in one place and 220 m in another; P60 1,000 m; one Olympic-size Pro Kicker Line; over 90 obstacles | Official headline numbers, no layout |
| LAAX OPEN slopestyle (Freeskier 2024, Downdays 2026) | 2024, in order: a 10 m waterfall rail into a polejam and downrail; a 6 m high rail and 6 m donkey; a sharkfin; 17.5 m and 19.5 m kickers; a quarterpipe into a rail section. 2026: the quarterpipe and last rails replaced by a big roller with side takeoffs | An event course in the same park, one season each. The 2024 list is from a search summary; the article itself was not readable |
| FIS, 2018-19 | Superpipe 200 × 22 × 6.9 m; slopestyle course at 2,250 m | Older, agrees with the rest |

**Not found:** any map that says which rail, box or kicker stands where this season, or how
big each is. That needs footage — a park lap or a park-check video, as was done for the
Shredders reference.

## 3. The real park in the game's frame

From OpenStreetMap, converted with swisstopo's WGS84 → LV95 approximation (good to about a
metre) and `frame(LAAX_FRAME).toGame`.

| Real feature | OSM way | Where | On which ground |
|---|---|---|---|
| Superpipe | 473080702 | Corners (−135, −17) (−114, −22) (−153, −155) (−176, −150): 139 × 22 m, its axis 17° left of the fall line | 2 m |
| MiniPipe | 473080703 | Corners (−78, −26) (−62, −35) (−108, −119) (−124, −110): 96 × 18 m, axis 29° left | 2 m |
| Pipe Lift | 334944005 | (−28, −34) at the top down to (−221, −322) | 2 m; in `parks/lifts/laax.json` as "Park&Pipe Lift Crap" |
| Piste 60, Snowpark Curnius | 29992713 | From (−41, −1) down-left to (−941, −1309) | Top on 2 m, the rest on 4 m, the last 140 m off it |
| Snowpark Curnius, park line | 29992715 | (−161, −791) to (−588, −1045) | 4 m |
| Snowpark Ils Plauns | 1102988551 | x 266..569, z 456..−123: above and right of the top | Partly on 4 m, the upper half off it |

The Pro Kicker Line is not drawn in OpenStreetMap. The four tables in the ground at x ≈ −75
are taken to be it: four tables, four kickers, beside the pipe. That is a reading of the
ground, not a source.

## 4. Measured from the ground

**Superpipe trench** (along the OSM axis, s in metres from its top end):

- Flat above the top end (s −40..0): the drop-in.
- s 0..130: the floor falls at a steady 17.0–17.9° — the standard pipe grade. That is 130 m of
  cut trench.
- s 140..160: flat. Past s 180 the hill drops away at 14–27°.
- The left (downhill-left) side is an earth berm 4–5 m above the floor, 14 m from the axis.
  The right side is the hillside itself, 9–14 m above the floor 30 m out.

So the earth is a 130 m trench with one built wall. The 200–220 m, 7 m pipe is the winter
snow build on it; where the extra 70–90 m goes (above the trench or past its end) the
references don't say.

**MiniPipe:** about 100 m, floor at 14–18°, 2–3 m deep.

**Kicker tables at x = −75:**

| | Deck (z) | Landing (z) | Drop | Steepest |
|---|---|---|---|---|
| Drop-in | | −180..−210 | 12 m | 24° |
| 1 | −220..−270, 50 m at 1–5° | −270..−310 | 19 m | 32° |
| 2 | −310..−370, 60 m at 1–6° | −370..−410 | 19 m | 32° |
| 3 | −410..−470, 60 m at 1–5° | −470..−510 | 18 m | 31° |
| 4 | −510..−580, 70 m at 3–8° | −580..−640 | 30 m | 32° |

Each deck is near flat, so the speed into a kicker is what the landing before it gave: a
19 m drop is about 19 m/s (68 km/h) less friction over the deck. That is how the real line
keeps its speed, and it is in the kit's XL window (15–18 m/s) or just over it.

## 5. Plan

In this order. Each step is checked by the bot where the bot can ride it, and then ridden.

1. **Reference outlines as data. Done.** `npm run osm` (`scripts/import-osm.ts`) fetches the ways
   in §3 by id and writes `parks/reference/laax.json` in the game's frame. Nothing in the game
   loads it; the pipes below are placed from it.
2. **Pro Kicker Line. Done.** Four takeoffs (`booter`: nothing built after them), 4.5 m lips at
   30°, 9 m wide, set back from each table's knuckle. From lip to knuckle the tables are 25,
   29, 29 and 25 m. The bot rides it from under the top station without braking, held to
   21 m/s (76 km/h) between kickers: it reaches the four lips at 60, 64, 62 and 63 km/h and
   lands all four clean on the earth landings. `takes/laax-kickers.json` is that run
   (`node scripts/bot-take.ts laax takes/laax-kickers.json 0 21 nobrake`); load it in the panel
   to watch.
   - Sized to the speeds the hill gives. With the bot scrubbing to 17 m/s the decks' friction
     left 13 m/s and only 9 m tables worked; unbraked, each landing hands on 18–19 m/s.
   - The tables are longer than the 17.5–19.5 m of the 2024 event kickers because the sim
     loses less speed on a flat deck than snow does. Lower `cruise` or shorten them if they
     read too big: the bot is 3.2–3.4 s in the air and comes down 41–50 m out, where the
     reference's park kicker is 2.25 s.
   - **Two more ways down each table** (`docs/shredders-obstacles.md` §1, the jump-or-rail
     deck). Left of the takeoff, a smaller one — a 3.2 m lip at 26°, set nearer the knuckle —
     lands on the same landing at 45–62 km/h. Left of that, a rail along the deck to the
     knuckle: a bar that carries on level for 8 m past it and ends in the air (2.1 s on it,
     then 0.9 s and 5 m down to the landing; the reference's: 1.55 s and 1.35 s), a box, a
     20 m flat-down that lies over the knuckle and 10 m down the landing (2.1 s, as the
     reference's), a box. They are ridden at
     31–37 km/h, as the reference's are: off the end at 10 m/s the rider comes down
     mid-landing. The second and third decks' left edges tilt 10°, and a lane 7 m wide is
     shaped level there for the rail (`railLanes`).
3. **Superpipe. Built, not ridden.** Two quarter-pipe walls on the trench's axis, 16.7° left,
   130 m long. The earth is already a U with 4–6 m sides at ~30°, so the walls built are only
   the lips standing on those sides (2.6 m, 80°, radius 3.4 m). Measured across the built
   pipe: 23–24 m lip to lip, the left wall 6.6–7.1 m above the floor, the right 7.3–7.9 m.
   A rider sent at a wall hands-off climbs it, leaves at the coping and comes back down
   inside the pipe; nothing has ridden it wall to wall, because the check bot can't ride a
   pipe. That is the next thing to do by hand.
4. **MiniPipe. Built, not ridden.** The same on its own trench: 28.7° left, 96 m, walls 2.2–3.5 m
   above the floor (lips of 1.2 m at 70°).
5. **P60 corridor ground.** Import 2 m ground for piste 60 below the park (x −240..−950,
   z −700..−1350; `scripts/import-dem.ts`): it is on 4 m ground now, too coarse to build on.
   This can go ahead without the layout.
6. **P60 features. Built to the drawn line's end, to rules, not from footage.** Piste 60 as
   OpenStreetMap draws it runs straight down the kicker tables (x −45..−89 to z −600) and only
   then bends left toward Curnius, so the Pro Kicker Line is the top of P60. Nothing found
   says what stands below, so it is laid out to the reference's rhythm
   (`docs/park-flow-plan.md` §5), on a groomed trail along the drawn park line:
   - **Jibs** under the last landing, where the piste is 9–12°: a roller at the landing's
     foot, then a rainbow tube, a double-kinked box, an up rail and a curved rail that turns
     19° left with the run. Ridden at 55 km/h; they held at 66 when tried. The first one is
     the touchy one: the bot comes off the bend before it a few tenths of a metre off line,
     and with other layouts up the hill it missed the rainbow as a bar, so it is a tube.
   - **Lower P60** (`p60 lower`), past the bend. The park's field is 1,300 m wide for it (it
     was 480), on the 4 m ground. Sized by the pitch: a roller, a box and a rail across a
     5–8° bench; a medium step-down off the bench's end; a large and a medium kicker on the
     19–21° pitch; a quarterpipe where the drawn line ends at the lift. The bot comes into it
     at 15 m/s, as off the last rail.
   - The lower part is touchy. Moving a kicker a few metres turned clean landings sketchy,
     and a `booter` (takeoff only) can't be used there: the pitch is 19–21° and it wants a
     landing of 22° or more. Expect it to need tuning by hand.
7. **Ils Plauns, Beginner, Whoop-De-Doo.** The other side of the top station, partly off the
   ground files. A later zone, with its own ground import.

Changes to shared code that came with it:

- Kit (`src/gen/kit.ts`, `lines.ts`): a `booter` searches faster speeds when given a `top`
  input; a `miniPipe` given `fixed` keeps its own axis and grade; a `rail` given `shape` is a
  rainbow (1), a curve (2), a double kink (3), an up rail (4), lies along the ground over a
  knuckle (5) or runs on level into space past one (6), and given `seat` stands on a snow
  platform (1) or behind its own ramp (2). Inputs only: a seed's park is unchanged.
- Check bot (`src/park/check.ts`): no scrub in the landing window, where the right stick is
  the revert; a line can be come into at speed (`enter`); pops are timed by the rider's own
  distance along the path, not the nearest path point's (a metre apart: at rail speed the
  ollie could be skipped altogether); a slide still going on one rail is no longer counted
  for the next; a shaped rail gets a fuller ollie; and on a rail it keeps its balance with
  the stick — hands off, a slide of two seconds ended in a fall or not by the luck of the
  entry; and it pops to the height of the rail in front of it, where it used to tap.

Where the park goes from here — wide, with a choice at every stop — is
`docs/laax-layout-plan.md`.

## 6. Decisions

- **Pipe length.** Built at 130 m, the trench that is in the ground and certain. The official
  200–220 m would be placed by guess; extend when footage shows where the rest goes.
- **Scope of the first pass.** Was: slope group 60 at the top station only, the P60 run
  waiting for footage. P60 is built to rules instead (step 6); footage would replace it.
- **The invented lines.** `meadow` is gone, its ground taken by the rail decks. `backcountry`
  stays until the trees zone replaces it (`docs/laax-layout-plan.md`, step 7).
- **Which season.** The park is rebuilt every winter. Footage fixes the season; the plan
  follows whatever it shows.

## 7. What footage would settle

- The Pro Kicker Line: table lengths and lip heights, and whether it starts from the pipe's
  side or the top.
- Where the winter superpipe starts and ends against the lift and the tables.
- P60: every feature in order, with which side of the run it is on.
- No Name Park (60.2): what it is beyond the two pipes.

## Sources

- https://www.laax.com/en/freestyle
- https://www.laax.com/map?season=winter&filters=snowparks
- https://www.weissearena.com/wp-content/uploads/2025/10/Press-Kit_LAAX_Winter_2025_26_EN.pdf
- https://www.graubuenden.ch/en/attractions/snowpark-curnius-p60
- https://www.graubuenden.ch/en/attractions/no-name-snowpark
- https://www.graubuenden.ch/en/attractions/snowpark-ils-plauns
- https://www.skiresort.com/en/ski-resort/laax-flims-falera/test-result/snow-park/
- https://www.fis-ski.com/snowboard-park-and-pipe/news/2018-19/articlelaax
- https://freeskier.com/stories/get-stoked-for-the-freestyle-event-of-the-year-the-2024-laax-open
- https://www.downdays.eu/events/report/laax-open-2026-eileen-gu-and-birk-ruud-defend-their-titles/
- OpenStreetMap, © OpenStreetMap contributors, ODbL: https://www.openstreetmap.org/#map=16/46.8330/9.2170
