/**
 * Mielakka: `node scripts/build-mielakka.ts` writes parks/mielakka.json (?park=mielakka), Kouvola's
 * ski hill on its real ground — parks/ground/mielakka.json, the National Land Survey of Finland's
 * 2 m lidar model (scripts/nls-tiles.py, then scripts/import-dem.ts mielakka) — and its woods,
 * parks/trees/mielakka.json. Where every number is from: docs/mielakka-reference.md.
 *
 * One zone holds the whole hill (scripts/swisstopo.ts, MIELAKKA_FRAME): x is metres east of the
 * top, and z runs north — the car park at z 0, the front side climbing from z −60 to the top at
 * z −300, the north side falling from there to its foot at z −625, the rail yard beyond. Past the
 * zone's edges the rider rides on over parks/ground/mielakka-around.json. The three T-bars and the
 * children's carpet stand where OpenStreetMap draws them (parks/lifts/mielakka.json), solid.
 *
 * The ground is left as surveyed but for one groomed in-run. What is real and what is not:
 * - Real: the ground, the lifts' lines and pylons, where each run goes (`runs`, OpenStreetMap's
 *   ways, ridden by the check bot with nothing on them), the woods' edges, the buildings' places.
 * - From the user's photos, clips and words (2005–2022): the north side is one big jump at its
 *   west edge and then rails — blood-orange steel with a mesh skirt: a long down-flat-down onto
 *   the bench, a flat-down tube lower down, a rainbow, an S. And kodan hänkkä, the stair rail
 *   behind the restaurant. Where each stands is read off the pictures against the ground, good to
 *   20–30 m on the slope; sizes are by eye against a rider.
 * - A guess: the rails no picture shows (the Street's, and the lower ones), every tree inside
 *   the woods' edges, and the buildings' heights.
 *
 * Every number is in MIELAKKA below.
 */
import { writeFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { GEN } from '../src/gen/config.ts';
import type { Size } from '../src/gen/kit.ts';
import { group, redesign } from '../src/gen/lines.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { checkLines, failed } from '../src/park/check.ts';
import { toSlopeConfig, type FeatureSpec, type Layout, type LineSpec, type Start } from '../src/park/layout.ts';
import { buildField, roundPath, type FieldConfig } from '../src/sim/heightfield.ts';
import { params } from '../src/sim/params.ts';
import type { RailConfig } from '../src/sim/rails.ts';
import type { BlockConfig } from '../src/sim/walls.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { addTrees } from '../src/sim/trees.ts';
import { createContact, createSlope, type Terrain } from '../src/sim/terrain.ts';
import { loadGround } from './load-ground.ts';
import { plantTrees, writeTrees } from './osm-trees.ts';

/** A feature on a line: between path points `at` and `at + 1`, `from` m past `at`, facing along that piece. */
// `table`: not the kit's — a table of these sizes laid on the ground as it is (`Table`).
type Spot = { at: number; from: number; size: Size; kind?: Parameters<typeof redesign>[0]['kind']; speed?: [number, number]; inputs?: Record<string, number>; look?: RailConfig['look']; table?: Table };
/**
 * A table jump given by its sizes: a takeoff `lip` m high at `angle`°, `deck` m of level table at
 * the lip's height, and a landing falling `landing`° steeper than the ground under it. `width`: m
 * of takeoff; the table and landing are `wider` m more. `speed`: m/s at the lip it was tried at.
 */
type Table = { lip: number; angle: number; deck: number; landing: number; width: number; wider: number; knuckleRadius: number; runoutRadius: number; speed: [number, number] };
// `join`: after its own, the line rides on over another line's features, from that line's `from`th.
// `clear`: m the woods are kept off this line, when not the usual (`trees.line`): a way through them.
type LineDef = { name: string; cruise?: number; brake?: boolean; enter?: number; points: [number, number][]; spots: Spot[]; join?: { line: string; from: number }; clear?: number };
/**
 * A run as OpenStreetMap draws it: nothing built on it, ridden by the bot braked to `cruise`.
 * `enter`: m/s it starts with — the front side's runs begin on the level shelf the T-bars set a
 * rider down on, which is skated across, not slid.
 */
type RunDef = { name: string; way: number; cruise: number; enter?: number; points: [number, number][] };

// What a rail stands on, as at Laax (scripts/build-laax.ts): a snow shelf with a ramp up to it,
// the rail out past its face; or a small takeoff and a metre of gap.
const PLATFORM = { seat: 1, platform: 0.5, rise: 5, lead: 2, over: 2, seatWidth: 4, seatTaper: 1 };
const RAMP = { seat: 2, ramp: 0.8, rampAngle: 22, gap: 1, seatWidth: 3, seatTaper: 1 };

// The hill's rails, as filmed (docs/mielakka-reference.md §1): blood-orange steel with a black
// mesh skirt down to the snow, on orange posts. Most are a flat bar; the flat-down is a fat tube.
const STEEL = { size: 0.09, color: 0xe2471d, posts: 3, fence: true };
const TUBE = { ...STEEL, size: 0.17 };
// A staircase's handrail: thin square tube in dark red, a post every few steps, nothing under it.
// The backward kinky's: a fat double tube, galvanised.
const GALVANISED = { size: 0.14, color: 0xb9bdc3, posts: 2 };
const HANDRAIL = { size: 0.05, color: 0xc7262b };
const SNOW = 0xf1f4f8; // on a roof
const RAD = Math.PI / 180;

const SKATE = 5; // m/s: a few pushes off the lift

// The old kicker's line and wall (see `lines`). `lip`: m along the line from `bend` the wall's
// edge is, where the takeoff's lip stands; `runIn`: m of transition before a lip of this size
// (the kit's kicker: its lip height over 1 − cos 30°, times sin 30°). `wall`: the concrete, as a
// box under the lip — m along the line, across it, tall — for what shows of it below the snow.
const OLD_SIZE: Size = 'L';
const OLD = {
  size: OLD_SIZE,
  bend: [-116, -171] as [number, number],
  out: [-195, -113] as [number, number],
  lip: 49.7,
  runIn: (GEN.kicker.sizes[OLD_SIZE].lip / (1 - Math.cos(GEN.kicker.lipAngle * RAD))) * Math.sin(GEN.kicker.lipAngle * RAD),
  wall: { length: 2.8, width: 7, height: 2.2, color: 0x9a9a95 },
  // The gateway: trees stood by hand either side of the in-run, from where it leaves the run to
  // the wall — the photos show tall pines and birch close on both sides right down to the
  // container, and the map's outline of this island ends short of that. Each: m along the line
  // from `bend`, m to its right, m tall.
  gate: [
    [12, 7, 19], [12, -7.5, 17], [20, 6.5, 21], [20, -7, 18], [28, 7, 18], [28, -6.5, 20], [36, 6.5, 22], [36, -7, 19],
    [44, 7, 20], [44, -6.5, 21], [51, 8, 18], [51, -8, 22], [24, 12, 17], [40, -12, 18], [32, 13, 20], [47, 13, 19],
  ] as [number, number, number][],
};

const BIG: Spot = { at: 0, from: 78, size: 'L', kind: 'booter', inputs: { height: 3, angle: 30, width: 8, top: 20 } };
// The second jump (asked for by the user, 20 Dec 2026: "another jump after big air around 2nd
// light post", then "on the other side so between forest and lamp", then "Lower jump can be
// bigger. Same size as upper"): in the strip between the west edge's light poles (x −47 to −50)
// and the woods (x −72 to −78), beside the second pole (−50, −510). The ground there is a level
// shelf from z −434 to −506 — it climbs a hand's height over its last 15 m — and then rolls away
// at 8–11°. Its takeoff is the big jump's: 3 m at 30°, 8 m wide, the lip at the shelf's edge.
// What follows is not: the big jump lands on a 25° roll, and this roll is too flat to land a
// jump of that size on, so it is a table with a built landing. The table's length and the
// landing's grade are mine, not from any picture. A rider crosses to it from the big jump's
// landing between the first pole and the second, and the speed left at the lip goes by where
// the crossing starts: the check's rider had 33, 38, 41 and 45 km/h starting it at z −450, −442,
// −436 and −430. The line is the 41, the big jump's own speed. Tried from 9.1 to 13.4 m/s at the
// lip, popped and not (`speed` is where every one came down clean, a full pop faster than that
// came down hard): unpopped 8–19 m past the lip, a full pop 11–22 m.
const SECOND: Spot = { at: 2, from: 0, size: 'L', table: { lip: 3, angle: 30, deck: 9, landing: 15, width: 8, wider: 6, knuckleRadius: 10, runoutRadius: 20, speed: [9.5, 12.5] } };

const MIELAKKA = {
  ground: { name: 'mielakka', checksum: '202bdbfe1c5b7847' }, // parks/ground/mielakka.json; the import prints the checksum
  around: { name: 'mielakka-around', checksum: '6824b951bc7ff0ea' }, // the woods, the streets and the rail yard round the hill, at 4 m
  lifts: { name: 'mielakka', checksum: '7dc3893d77fe859c' }, // parks/lifts/mielakka.json: the lifts and the light poles, all solid; scripts/import-osm-lifts.ts
  length: 700, // m, south to north: the car park, over the top, to the flat under the north side
  width: 600, // m, 300 either side of the top
  cell: 1, // m between heightfield nodes
  top: [0, -300] as [number, number], // OpenStreetMap's top; the highest ground is 30 m west of it
  northFoot: -625, // z where the north side's runs end
  // Where a run starts. North: on the top's north edge, 25 m clear of the front T-bars' top
  // stations (z −304 and −310), on the crest that runs north from the highest ground (x −10) —
  // the Street is down it to the right, the Snowpark to the left — where it already falls 9°:
  // set down on the top itself a rider doesn't move. Front: the runs' own tops are on a level
  // shelf 40 m across (51 m over the origin from x −50 to 0), so this is on its west edge, where
  // Kilparinne tips over at 15°, facing down it.
  starts: {
    north: { name: 'North side', at: [-8, -336] as [number, number], toward: [-8, -360] as [number, number] },
    jump: { name: 'Big jump', at: [-30, -313] as [number, number], toward: [-31, -350] as [number, number] },
    front: { name: 'Front side', at: [-58, -279] as [number, number], toward: [-75, -276] as [number, number] },
  },
  cruise: 14, // m/s the bot holds between features and down the plain runs (50 km/h)
  // The runs, from parks/reference/mielakka.json (scripts/import-osm.ts), to the nearest metre.
  runs: [
    { name: 'Pohjoisrinne', way: 343216647, cruise: 14, points: [[28, -296], [44, -309], [58, -331], [61, -357], [51, -378], [43, -397], [42, -419], [48, -432], [50, -470], [40, -490], [37, -529], [38, -593], [41, -614], [36, -627]] },
    { name: 'Turistirinne', enter: SKATE, way: 343216645, cruise: 14, points: [[1, -266], [21, -266], [44, -258], [53, -252], [62, -241], [59, -215], [43, -198], [24, -175], [8, -160], [-9, -157], [-44, -157], [-73, -157], [-90, -159], [-114, -154], [-128, -136], [-145, -124], [-161, -114], [-175, -112], [-195, -113]] },
    { name: 'Kilparinne', enter: SKATE, way: 343216644, cruise: 14, points: [[-45, -283], [-57, -282], [-75, -276], [-90, -261], [-97, -245], [-111, -240], [-133, -239], [-147, -232], [-158, -216], [-167, -195], [-184, -175], [-198, -160], [-204, -142], [-204, -131]] },
    { name: 'Vauhtirinne', enter: SKATE, way: 343216646, cruise: 14, points: [[-15, -260], [-13, -246], [-15, -227], [-21, -214], [-37, -203], [-60, -187], [-87, -170], [-114, -154]] },
  ] as RunDef[],
  // Night, as the hill is ridden: every run is lit, and the user's own word for it. After
  // their picture of it from the car park: a black sky, the snow bright in pools round the
  // poles and dark between, each lamp a star. The game's one light stands for the floodlights
  // — white, high, from the lift side (east of the north side). The dark takes the land past the
  // yard within a few kilometres (`haze`), and leaves its lamps. The trees carry snow, as in
  // every winter picture. Day is `night: 0` in the panel.
  light: { night: 1, sunElevation: 1.0, sunAzimuth: 1.9, sunIntensity: 3.6, fill: 0.7, exposure: 0.9, treeSnow: 0.7, golden: 0, sunny: 0, hazeNear: 300, hazeFar: 7000, lampReach: 45, lampDark: 0.07 },
  // The woods (scripts/osm-trees.ts): a spruce every 5.5 m inside OpenStreetMap's forest outlines,
  // over the 2 m ground. The outlines' edges are the hill's real tree lines — the aerial shows
  // the same ones, the island between the Street's foot and the T-bar included. The trees
  // themselves are planted, not surveyed: 12–22 m, as the spruce round the north side look beside
  // the T-bar's 7 m pylons. Kept `run` m off every run's drawn line, `lift` off a lift's, `line`
  // off every line here and `building` off a building's corners.
  trees: { planting: { seed: 1966, x: [-360, 360] as [number, number], z: [60, -760] as [number, number], spacing: 5.5, jitter: 2, height: [12, 22] as [number, number], clear: { run: 13, lift: 7 } }, line: 10, building: 4 },
  // The big jump's in-run, groomed: from the highest ground straight down the top's north-west
  // shoulder to the bench. The shoulder falls away west at 20–25° as surveyed; the aerial shows a
  // built snow ramp down it. Level across, the lumps averaged out along it.
  inRun: { points: [[-30, -311], [-31, -350], [-32, -394]] as [number, number][], halfWidth: 6, skirt: 8, smooth: 12 },
  // The cliff (asked for by the user, 20 Dec 2026, with an aerial and a map pin at 60.863508,
  // 26.734953: "there should be open cliff here (front side). It should be possible to get to the
  // cliff through the forest"). The pin is x −194, z −272 here, and the survey has the face under
  // it: a rock wall facing west over the level floor of a pit, steeper than 40° from z −222 to
  // −318, 23 m high and 67° at its middle (z −264 to −276) — as steep as a 2 m survey shows a
  // wall. Nothing is built: the ground is the survey's, and rock shows on it by the game's own
  // rule (`rock`). What it needed was the woods off it, and a way to it.
  // `face`: the wall's middle, south to north; the woods are kept `open` m off that line, which
  // is the wall and a few metres of its rim.
  // `way`: from the front side's start straight west where Kilparinne turns away south-west —
  // down the shoulder, through the woods and out onto the level ground above the wall, ending 12 m
  // short of its rim (x −189 there). A lane `clear` m either side is kept free of trees. Where
  // the hill's own riders went to it is not known: this is the straight line from the nearest run.
  // `cruise`: m/s the check's rider is braked to down it.
  cliff: {
    face: [[-177, -220], [-178, -234], [-184, -240], [-186, -252], [-189, -264], [-194, -276], [-199, -288], [-201, -300], [-203, -312], [-207, -320]] as [number, number][],
    open: 10,
    way: [[-58, -279], [-110, -279], [-177, -279]] as [number, number][],
    clear: 5,
    cruise: 8,
  },
  // Kodan hänkkä, "the kota's handrail": the stair rail behind the main restaurant, a local spot
  // (the user's night photo, and two of it ridden in 2005–06). A straight flight of wooden steps
  // down the 3.5 m bank behind the restaurant, the kota at its head, and one red handrail
  // straight down its north side with a grey sheet under it.
  // OpenStreetMap has the flight (way 1182526150, 9.8 m, from −90, −81 up to −81, −85) and the
  // kota (way 155135194, a 5 m hut at −73.5, −90.5), and the survey has the bank. As drawn the
  // kota stands square in the flight's line, 2 m to its north; in the photos it is to the right
  // of the rail looking up, which is south. So the flight is set 6.4 m north of the drawn one,
  // along the bank, and the kota left where it is drawn: either is within how well a hand-traced
  // map places a hut.
  hankka: {
    top: [-83.6, -90.9] as [number, number], // the drawn flight's head and foot, moved: they give the line
    bottom: [-92.6, -86.9] as [number, number],
    width: 2.8, // m, the flight's: nearly two board lengths in the photos
    // 22 timber steps, counted in the night photo (20 treads show beside the rail in the others),
    // which at 0.15 m a riser is the survey's 3.3 m of bank. 0.38 m a tread: 8.4 m.
    // `head`: m down the line from `top` the first step is — where the bank tips over.
    steps: 22,
    run: 8.4,
    head: -0.5,
    wood: 0x4a3324, // the treads: dark planks, snow in the gaps
    // A flight is one straight incline; the bank under it, as surveyed, is a curve — level, steep,
    // level — so steps and rail laid on it were neither straight nor parallel. The ground under
    // the flight is shaped to the flight: one grade from head to foot (a patch, as Laax's decks
    // are), level across (a trail). `beside`: m of ground either side of the flight shaped
    // with it; `ease`: m the shaping fades over.
    incline: { beside: 0.8, ease: 2, piece: 0.5 },
    // The rail, from the user's photos of it ridden: one straight bar the flight's own length,
    // parallel to it on four legs of one height, a grey sheet an even band under it, down the
    // middle of the steps (the user's word: steps show either side of it). `height`: m over the
    // steps, a handrail's.
    rail: { height: 0.9, legs: 4, sheet: 0xb9bcbf, sheetDrop: 0.7, speed: [3.5, 6] as [number, number], ridden: 2.5 }, // `ridden`: m of it the check's rider must slide
    // A snow kicker before the rail's head: low — the photos show hardly any — and a rider pops
    // the rest of the way up. It ends `short` m before the first leg: the pop is let go on it.
    kicker: { height: 0.3, length: 3, width: 2.4, taper: 0.8, short: 0.2 },
    dropIn: 36, // m back up the flight's own line the run starts: on the knoll above the kota, 9 m over the rail's head
    out: 14, // m the line runs on past the rail's foot: the restaurant's wall is 20 m past it
  },
  // The kotas, from the user's two pictures of the one by the stairs: six-sided, yellow logs to
  // shoulder height, a cone of a roof under snow, a smoke cap, a porch. Each as drawn (a prop)
  // with a box inside it for something solid. `door`: ° its porch faces, off −Z toward +X.
  // The first is the kota of kodan hänkkä (OpenStreetMap way 155135194, 5 m), its door toward
  // the stairs. The other two are huts the map draws that I take for kotas: one round on the map
  // beside the restaurant, one on the front shelf where the aerial shows a kota on the crest.
  kotas: [
    { x: -73.5, z: -90.5, across: 5, door: -114 },
    { x: -91.5, z: -67.5, across: 4.5, door: 180 },
    { x: -49, z: -270, across: 5, door: 180 },
  ],
  kota: { wall: 1.8, roof: 2.3, color: 0xd8b25a },
  // The buildings, each a plain box on OpenStreetMap's outline (its bounding rectangle, turned as
  // the outline is). Heights: OpenStreetMap's where it gives one, else 3.2 m a storey.
  buildings: [
    { name: 'restaurant', way: 155135092, x: -122.5, z: -72, yaw: 0, length: 32, width: 21, height: 4, color: 0x8f2a22 }, // Mielakan rinneravintola: red boarding, in the user's picture of it
    { name: 'rental', way: 155135122, x: -169.3, z: -63.4, yaw: -56, length: 13.1, width: 9.5, height: 3.2, color: 0x8c6f4e }, // Suksivuokraamo
    { name: 'lift hut', way: 155135115, x: -200.3, z: -124.5, yaw: 45, length: 5.3, width: 5.3, height: 3, color: 0x7d8086 },
    { name: 'summit hut', way: 1555900947, x: -2.5, z: -311.5, yaw: 0, length: 5, width: 5, height: 3, color: 0xa3352b }, // red in the aerial
  ],
  // The restaurant's roof, from the same picture: one pitch, high at one end over a glazed gable
  // and falling the building's length, snow on it. Which end is the high one is read from the
  // kota showing behind that end: the north. Heights by eye.
  restaurantRoof: { overhang: 1, base: 4, rise: 2.6 },
  lines: [
    {
      // The rails, down the middle (x −10): where the two clips put the two rails they show.
      name: 'snowpark, rails',
      cruise: 12,
      brake: true,
      points: [
        [-8, -336],
        [-10, -352],
        [-10, -615],
      ],
      spots: [
        { at: 1, from: 18, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 16, height: 0.7, box: 0, flatDown: 0, shape: 8, kink: 0.3 } }, // the long down-flat-down: off the first pitch onto the bench
        { at: 1, from: 52, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 16, height: 0.5, box: 0, flatDown: 0, shape: 5 } }, // off the bench's edge and down its roll: the first clip shows two rails standing here, too far off to tell their kind
        { at: 1, from: 148, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 10, height: 0.6, box: 0, flatDown: 0, shape: 5 }, look: TUBE }, // the tube
        // The rainbow, at the size of the one photographed in 2003–04: 6.5 m across, 1.4 m of arch.
        // Its ends climb at 34°, and the bot only just gets onto it: at 31 km/h and no faster, its
        // start 0.3 m over the snow, and not at every place tried (4 m up the hill it was missed
        // from the big jump's side). So it stands last, on the flattest snow, where nothing
        // after it depends on how a rider comes off.
        { at: 1, from: 240, size: 'S', kind: 'rail', speed: [5, 9], inputs: { length: 6.5, height: 0.3, box: 0, flatDown: 0, shape: 1, arch: 1.4 } },
      ],
    },
    {
      // The big jump, at the west edge.
      name: 'snowpark, big jump',
      cruise: 20,
      brake: false,
      points: [
        [-30, -313],
        [-33, -436], // out of the landing, then across to the west strip: as drawn 4 m from the first pole there (−47, −455); the check's rider went by 7 m from it
        [-62, -496],
        [-62, -615],
      ],
      spots: [
        BIG,
        SECOND,
      ],
    },
    {
      // The Street, on the lift's side (x 14).
      name: 'street',
      cruise: 12,
      brake: true,
      points: [
        [-8, -336],
        [10, -350],
        [14, -364],
        [14, -402], // the S starts here and sets a rider down 1.7 m to its right
        [15.7, -418],
        [15.7, -522],
        [4, -548], // over to x 4, left of the island of trees between the run's foot and the T-bar (x 13–28 from z −538 down)
        [4, -615],
      ],
      spots: [
        { at: 2, from: 6, size: 'S', kind: 'rail', speed: [5, 11], inputs: { length: 10, height: 0.5, box: 0, flatDown: 0 } },
        { at: 3, from: 0, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 16, height: 0.6, box: 0, flatDown: 0, shape: 7, bend: 12 } }, // an S over the bench's edge
        { at: 4, from: 48, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 6, height: 0.5, box: 0, flatDown: 0, shape: 9, rise: 1.3 }, look: GALVANISED }, // the backward kinky (photographed 2002–03): a kinked handrail ridden up it, flat-up-flat; // 48 m past the S: nearer, the bot was not back on its line (a bar catches 0.35 m either side)
        { at: 4, from: 88, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 12, height: 0.7, box: 0, flatDown: 0 } },
        { at: 6, from: 40, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
      ],
    },
    {
      // The old kicker, from the user's account and four photos of it (two of them ridden, on
      // film): a gap jump at the foot of the front side, beside the T-bars' base. Its takeoff
      // stood on a concrete wall with a door in it — still there, a container before it now — its
      // in-run came down through the trees ("a gateway between trees"), and its landing was a
      // mound of pushed snow across "quite a big gap".
      // The wall is in the survey: a level shelf 8 m across at x −150, z −146 with a 2 m step
      // down its west side, at the south-west tip of the island of trees between the T-bars and
      // Vauhtirinne. The fall line through it bears west-south-west, which is the one line that
      // comes through the island's length and lands toward the lift's base — as the photos have
      // it, the base field and a lift pole behind the landing.
      // Here: off Vauhtirinne, through a gateway 11 m wide, a kit kicker whose lip stands at the
      // wall's edge 3.5 m over the gap (in the side-on photo: the wall and a man's height of
      // snow on it), and the landing the kit solves for it. `OLD` has the wall.
      name: 'old kicker',
      cruise: 16,
      brake: true,
      clear: 5.5,
      points: [
        [-37, -203], // on Vauhtirinne, half-way down it
        [-60, -187],
        [-87, -172],
        OLD.bend, // off the run and onto the kicker's line
        OLD.out, // through the gateway, over the wall, and out across the base
      ],
      spots: [{ at: 3, from: OLD.lip - OLD.runIn, size: OLD.size }],
    },
  ] as LineDef[],
};

/** Heading (rad, π = nose toward −Z) from one point toward another. */
const facing = (from: [number, number], to: [number, number]): number => Math.PI - Math.atan2(to[0] - from[0], -(to[1] - from[1]));

// Kodan hänkkä as a line: down the flight's own line from the knoll, the rail, and out.
const H = MIELAKKA.hankka;
const drawn = Math.hypot(H.bottom[0] - H.top[0], H.bottom[1] - H.top[1]);
const hu: [number, number] = [(H.bottom[0] - H.top[0]) / drawn, (H.bottom[1] - H.top[1]) / drawn]; // down the flight
const hn: [number, number] = [-hu[1], hu[0]]; // across it, toward the north (−Z)
const flight = H.run;
const head = H.head;
/** A point `t` m down the flight from its head, `side` m north of its middle. */
const onFlight = (t: number, side: number): [number, number] => [H.top[0] + hu[0] * (head + t) + hn[0] * side, H.top[1] + hu[1] * (head + t) + hn[1] * side];
const onRail = (t: number): [number, number] => onFlight(t, 0); // down the middle of the steps
const railEnds: [[number, number], [number, number]] = [onRail(0), onRail(flight)];
const hankka: LineDef = {
  name: 'kodan hänkkä',
  cruise: H.rail.speed[1],
  brake: true,
  points: [onRail(-H.dropIn), railEnds[0], onRail(flight + H.out)],
  spots: [], // its rail is not the kit's: built below
};
const defs: LineDef[] = [...MIELAKKA.lines, hankka];
// The woods: OpenStreetMap's forest outlines planted (scripts/osm-trees.ts), off everything ridden
// or standing. Kept in hand here, and written with the park at the end.
const T = MIELAKKA.trees;
const treeFile = plantTrees('mielakka', {
  ...T.planting,
  also: OLD.gate.map(([along, right, tall]): [number, number, number] => {
    const d = Math.hypot(OLD.out[0] - OLD.bend[0], OLD.out[1] - OLD.bend[1]);
    const ux = (OLD.out[0] - OLD.bend[0]) / d;
    const uz = (OLD.out[1] - OLD.bend[1]) / d;
    return [OLD.bend[0] + ux * along - uz * right, OLD.bend[1] + uz * along + ux * right, tall];
  }),
  keepOff: [
    ...defs.map((l) => ({ points: l.points, by: l.clear ?? T.line })),
    { points: MIELAKKA.inRun.points, by: T.line + MIELAKKA.inRun.halfWidth },
    { points: MIELAKKA.cliff.face, by: MIELAKKA.cliff.open },
    { points: MIELAKKA.cliff.way, by: MIELAKKA.cliff.clear },
    ...MIELAKKA.buildings.map((b) => ({ points: [[b.x, b.z], [b.x, b.z]] as [number, number][], by: Math.hypot(b.length, b.width) / 2 + T.building })),
    ...MIELAKKA.kotas.map((k) => ({ points: [[k.x, k.z], [k.x, k.z]] as [number, number][], by: T.building + k.across / 2 })),
  ],
});

loadGround();
addTrees(treeFile);
const trees = { name: treeFile.name, checksum: treeFile.checksum };
const contact = createContact();
const field: FieldConfig = {
  pitch: 0, // set below
  width: MIELAKKA.width,
  length: MIELAKKA.length,
  cell: MIELAKKA.cell,
  bankWidth: 1,
  bankHeight: 0,
  noise: { seed: 0, amp: 0, wavelength: 80, octaves: 1 },
  patches: [],
  trails: [MIELAKKA.inRun],
  dem: MIELAKKA.ground,
  around: MIELAKKA.around,
  trees,
  lifts: MIELAKKA.lifts,
};
// The nominal grade, for anything that asks the ground for one: the north side's, top to foot.
// (Down the zone's middle from end to end, as the other parks take it, is the car park to the
// rail yard over the top: 14 m uphill.)
const plain = createSlope({ length: MIELAKKA.length, width: MIELAKKA.width, pitch: 0, field }, buildField(field));
const drop = plain.sample(...MIELAKKA.top, contact).height - plain.sample(MIELAKKA.top[0], MIELAKKA.northFoot, contact).height;
field.pitch = Math.atan(drop / (MIELAKKA.top[1] - MIELAKKA.northFoot));
// The flight's incline (`hankka.incline`). A patch adds (the nominal grade − its own) along its
// axis to whatever ground is there, so for one grade from head to foot each piece's own is the
// nominal, plus the wanted, less what the ground has there (as scripts/build-laax.ts's decks).
{
  const I = H.incline;
  const mid = 0; // m north of the flight's middle the shaped ground is centred: the rail is down the middle
  const y = (t: number): number => plain.sample(...onFlight(t, mid), contact).height;
  const want = (y(0) - y(flight)) / flight;
  const segs: [number, number][] = [];
  for (let t = 0; t < flight - 1e-6; t += I.piece) segs.push([I.piece, Math.atan(Math.tan(field.pitch) + want - (y(t) - y(t + I.piece)) / I.piece)]);
  const [px, pz] = onFlight(0, mid);
  const half = H.width / 2 + mid + I.beside;
  field.patches.push({ x: px, z: pz, yaw: Math.atan2(hu[0], -hu[1]), halfWidth: half, edge: I.ease, blend: 1, segs });
  field.trails?.push({ points: [onFlight(-1, mid), onFlight(flight / 2, mid), onFlight(flight + 1, mid)], halfWidth: half, skirt: I.ease, smooth: 1 });
  console.log(`kodan hänkkä: ${H.steps} steps on ${(y(0) - y(flight)).toFixed(1)} m of bank over ${flight} m, ${((Math.atan(want) * 180) / Math.PI).toFixed(0)}°`);
}
const baked = buildField(field);

const ground = { length: MIELAKKA.length, width: MIELAKKA.width, pitch: field.pitch, field };
const starts: Start[] = [MIELAKKA.starts.north, MIELAKKA.starts.jump, MIELAKKA.starts.front].map((s) => ({ name: s.name, spawn: { x: s.at[0], z: s.at[1], heading: facing(s.at, s.toward) } }));
const spawn = starts[0]?.spawn ?? { x: 0, z: 0, heading: Math.PI };
const layoutOf = (features: FeatureSpec[], lines: LineSpec[]): Layout => ({
  version: 1,
  name: 'mielakka',
  about: { title: 'Mielakka', line: "Kouvola's ski hill on its real ground: Street and Snowpark on the north side, the front runs, T-bars", group: 'park' },
  ground,
  spawn,
  starts,
  features,
  lines,
  links: [],
  light: MIELAKKA.light,
});
const terrainOf = (features: FeatureSpec[]): Terrain => createSlope(toSlopeConfig(layoutOf(features, [])), baked);
const bare = terrainOf([]);

const features: FeatureSpec[] = [];
const unbuilt: string[] = [];
function build(l: LineDef): number[] {
  const out: number[] = [];
  for (const s of l.spots) {
    const p = l.points[s.at] ?? [0, 0];
    const q = l.points[s.at + 1] ?? [0, 0];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ux = (q[0] - p[0]) / len;
    const uz = (q[1] - p[1]) / len;
    const place = { x: p[0] + ux * s.from, z: p[1] + uz * s.from, yaw: Math.atan2(ux, -uz) }; // yaw: off −Z toward +X
    if (s.table) {
      const T = s.table;
      const a = T.angle * RAD;
      const cfg = { ...place, width: T.width, lipHeight: T.lip, lipAngle: a, deckLength: T.deck, sideTaper: 1, deckWidth: T.width + T.wider, deckTaper: 4, landingAngle: T.landing * RAD, knuckleRadius: T.knuckleRadius, runoutRadius: T.runoutRadius };
      out.push(features.length);
      // `lip`: m of transition before the lip, as the kit's kicker has it.
      features.push({ kind: 'kicker', cfg, meta: { type: 'table', speed: T.speed, lip: (T.lip / (1 - Math.cos(a))) * Math.sin(a) } });
      continue;
    }
    const speed = s.speed ?? GEN.kicker.sizes[s.size].speed;
    const parts = redesign({ kind: s.kind ?? 'kicker', place, size: s.size, speed: [speed[0] ?? 0, speed[1] ?? 99], inputs: { ...(s.inputs ?? {}) } }, bare, GEN, params);
    if (parts.length === 0) {
      // Reported with the bot's verdicts below, and the park still written: what the ground
      // looks like there is the first thing to check.
      unbuilt.push(`${l.name}: the kit built nothing for a ${s.kind ?? 'kicker'} at ${place.x.toFixed(0)}, ${place.z.toFixed(0)}`);
      continue;
    }
    // A rail has no speeds of its own from the kit, nor a quarterpipe: the bot scrubs to these on the way in.
    const first = parts[0];
    if ((s.kind === 'rail' || s.kind === 'quarter') && s.speed && first) first.meta = { ...(first.meta ?? { type: s.kind }), speed: s.speed };
    // Park paint on every built takeoff's edges and lip: white on white, a kicker does not read.
    for (const part of parts) if (part.kind === 'shape' && part.cfg.kind === 'sideHit') part.cfg.paint = true;
    // The hill's own steel on every rail (a box stays a box).
    for (const part of parts) if (part.kind === 'rail' && part.cfg.width === undefined) part.cfg.look = s.look ?? STEEL;
    // A takeoff the kit found a wide window for is held to the speeds asked.
    const found = first?.meta?.speed;
    if (s.kind === 'booter' && s.speed && first?.meta && found) first.meta.speed = [Math.max(found[0], s.speed[0]), Math.min(found[1], s.speed[1])];
    group(parts, features.length);
    out.push(features.length);
    features.push(...parts);
  }
  return out;
}
const path = (pts: [number, number][]): [number, number, number][] => pts.map(([x, z]) => [x, z, 0]);

starts.push({ name: 'Kodan hänkkä', spawn: { x: onRail(-H.dropIn)[0], z: onRail(-H.dropIn)[1], heading: facing(onRail(-H.dropIn), onRail(0)) } });
{
  const old = MIELAKKA.lines.find((l) => l.name === 'old kicker')?.points ?? [];
  const [a, b] = [old[0] ?? [0, 0], old[1] ?? [0, -1]];
  starts.push({ name: 'Old kicker', spawn: { x: a[0], z: a[1], heading: facing(a, b) } });
}
// The built lines first, then the plain runs.
/** The handrail: two points, so straight whatever the snow under it does; and the sheet under it, a face each side. */
function buildHankka(): number[] {
  const at = features.length;
  const [[x0, z0], [x1, z1]] = railEnds;
  const length = Math.hypot(x1 - x0, z1 - z0);
  // `ground`: its height is over the steps at both ends, whatever snow is piled at its head — so
  // parallel to the flight, and every leg the same.
  const look = { ...HANDRAIL, posts: length / (H.rail.legs - 1), sheet: H.rail.sheet, sheetDrop: H.rail.sheetDrop };
  features.push({ kind: 'rail', cfg: { points: [[x0, H.rail.height, z0], [x1, H.rail.height, z1]], ground: true, look }, meta: { type: 'handrail', speed: H.rail.speed, group: at } });
  // The sheet is drawn by the rail's look and stops nobody: with a solid face under the rail, a
  // rider hopping on along its line met the face first (the bot ended up on it as on a wallride).
  const [kx, kz] = onRail(-H.kicker.short);
  const { short: _short, ...kicker } = H.kicker;
  features.push({ kind: 'shape', cfg: { kind: 'drift', x: kx, z: kz, yaw: Math.atan2(-hu[0], hu[1]), ...kicker, form: 'ramp' }, meta: { type: 'snow kicker', group: at } });
  return [at];
}
// The way to the cliff, as a run is: a path with nothing on it.
const cliffWay: RunDef = { name: 'to the cliff', way: 0, cruise: MIELAKKA.cliff.cruise, enter: SKATE, points: MIELAKKA.cliff.way };
const plainRuns: RunDef[] = [...MIELAKKA.runs, cliffWay];
const lines: LineSpec[] = [...defs.map((l) => ({ name: l.name, features: l === hankka ? buildHankka() : build(l), speed: [] as number[], path: path(l.points) })), ...plainRuns.map((r) => ({ name: r.name, features: [], speed: [], path: path(r.points) }))];
defs.forEach((l, li) => {
  const other = l.join ? lines[defs.findIndex((o) => o.name === l.join?.line)] : undefined;
  if (l.join && other) lines[li]?.features.push(...other.features.slice(l.join.from));
});

// What stands there and is not on a line: the flight's steps under the snow, the kota, the buildings.
features.push({ kind: 'prop', cfg: { kind: 'stairs', x: onFlight(0, 0)[0], z: onFlight(0, 0)[1], yaw: Math.atan2(hu[0], -hu[1]), width: H.width, run: flight, steps: H.steps, wood: H.wood }, meta: { type: 'stairs' } });
const box = (b: BlockConfig, type: string): void => void features.push({ kind: 'block', cfg: { ...b, ground: true, roof: SNOW }, meta: { type } }); // every roof under snow, as in the photos
{
  // The old kicker's wall: under the lip, its face a little past the lip's back.
  const d = Math.hypot(OLD.out[0] - OLD.bend[0], OLD.out[1] - OLD.bend[1]);
  const ux = (OLD.out[0] - OLD.bend[0]) / d;
  const uz = (OLD.out[1] - OLD.bend[1]) / d;
  const at = OLD.lip + 0.1;
  box({ x: OLD.bend[0] + ux * at, z: OLD.bend[1] + uz * at, yaw: Math.atan2(ux, -uz), ...OLD.wall }, 'old kicker wall');
}
for (const k of MIELAKKA.kotas) {
  const K = MIELAKKA.kota;
  // The box inside: within the six walls (0.55 of the hut across), as tall as they are.
  box({ x: k.x, z: k.z, yaw: k.door * RAD, length: k.across * 0.55, width: k.across * 0.55, height: K.wall - 0.1, color: K.color }, 'kota');
  features.push({ kind: 'prop', cfg: { kind: 'kota', x: k.x, z: k.z, yaw: k.door * RAD, radius: k.across / 2, ...K }, meta: { type: 'kota' } });
}
for (const b of MIELAKKA.buildings) box({ x: b.x, z: b.z, yaw: b.yaw * RAD, length: b.length, width: b.width, height: b.height, color: b.color }, b.name);
{
  // Axis toward +Z (south), so the roof's low end is the south one.
  const b = MIELAKKA.buildings[0];
  if (b) features.push({ kind: 'prop', cfg: { kind: 'shedRoof', x: b.x, z: b.z, yaw: Math.PI, length: b.length, width: b.width, ...MIELAKKA.restaurantRoof }, meta: { type: 'restaurant roof' } });
}

const layout = layoutOf(features, lines);
const built = terrainOf(features);

/**
 * Rides a plain run the way check.ts's `follow` does: from a standstill at its top, steering at a
 * point on the rounded path a little ahead, scrubbing to `cruise`. It passes when it reaches the
 * run's end without a crash (a pylon, a station) and without stopping on the way.
 */
function ride(r: RunDef, rail?: { s: number; rise: number }): { ok: boolean; how: string; top: number; time: number; along: number; length: number; railed: number; onAt: number } {
  const pts = roundPath(path(r.points));
  const s = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) s[i] = (s[i - 1] ?? 0) + Math.hypot((pts[i]?.[0] ?? 0) - (pts[i - 1]?.[0] ?? 0), (pts[i]?.[1] ?? 0) - (pts[i - 1]?.[1] ?? 0));
  const length = s[pts.length - 1] ?? 0;
  const [x0, z0] = pts[0] ?? [0, 0];
  const [x1, z1] = pts[4] ?? [0, -1];
  const rider = createRiderState({ position: { x: x0, y: built.sample(x0, z0, contact).height + 0.05, z: z0 }, heading: facing([x0, z0], [x1, z1]), speed: r.enter ?? 0 });
  let ri = 0;
  let top = 0;
  let stopped = 0;
  let railed = 0; // m ridden on a rail
  let onAt = 0; // m/s when it was caught
  for (let i = 0; i < 120 * 300; i++) {
    let best = Infinity;
    for (let j = Math.max(0, ri - 5); j < Math.min(pts.length, ri + 40); j++) {
      const d = ((pts[j]?.[0] ?? 0) - rider.position.x) ** 2 + ((pts[j]?.[1] ?? 0) - rider.position.z) ** 2;
      if (d < best) {
        best = d;
        ri = j;
      }
    }
    const done = { top, time: i / 120, along: s[ri] ?? 0, length, railed, onAt };
    if ((s[ri] ?? 0) > length - 3) return { ok: true, how: 'rode', ...done };
    if (best > 25 * 25) return { ok: false, how: 'LOST', ...done };
    const inp = neutralInput();
    const speed = Math.hypot(rider.velocity.x, rider.velocity.y, rider.velocity.z);
    top = Math.max(top, speed);
    if (rider.mode === 'grounded') {
      // Aimed nearer ahead for a rail, to be within its 0.35 m: at 8 m a path is held to about half a metre.
      const want = (s[ri] ?? 0) + (rail ? Math.max(3, Math.hypot(rider.velocity.x, rider.velocity.z) * 0.35) : Math.max(8, Math.hypot(rider.velocity.x, rider.velocity.z) * 0.7));
      let j = ri;
      while (j + 1 < pts.length && (s[j] ?? 0) < want) j++;
      const vh = speed > 0.5 ? Math.atan2(rider.velocity.x, -rider.velocity.z) : Math.PI - rider.heading;
      const aim = Math.atan2((pts[j]?.[0] ?? 0) - rider.position.x, -((pts[j]?.[1] ?? 0) - rider.position.z));
      let err = Math.atan2(Math.sin(aim - vh), Math.cos(aim - vh));
      if (rail && speed > 1) {
        // For a rail the line itself is held, not a point ahead on it: along the path's own
        // direction, turned toward it by how far off it the rider is. A board lands on a rail
        // only from square above it (`rail.lockModel`).
        const a = pts[Math.min(ri, pts.length - 2)] ?? [0, 0];
        const b = pts[Math.min(ri, pts.length - 2) + 1] ?? [0, 0];
        const d = Math.hypot((b[0] ?? 0) - (a[0] ?? 0), (b[1] ?? 0) - (a[1] ?? 0)) || 1;
        const tx = ((b[0] ?? 0) - (a[0] ?? 0)) / d;
        const tz = ((b[1] ?? 0) - (a[1] ?? 0)) / d;
        const right = (rider.position.x - (a[0] ?? 0)) * -tz + (rider.position.z - (a[1] ?? 0)) * tx; // m right of the line
        const want = Math.atan2(tx, -tz) - Math.atan2(1.5 * right, Math.max(3, speed));
        err = Math.atan2(Math.sin(want - vh), Math.cos(want - vh));
      }
      inp.lx = Math.max(-1, Math.min(1, err * 2.5));
      if (speed > r.cruise) {
        const scrub = Math.min(1, (speed - r.cruise) * 0.8);
        // Thrown side to side a few times a second: a skid held to one side turns the rider (ground.skidTurn).
        if (params.input.scheme > 0) inp.rx = ((i >> 4) & 1) === 0 ? scrub : -scrub;
        else inp.lt = scrub;
      }
    }
    // A rail stood over the snow takes a pop sized to it, as the park's bot gives one (check.ts):
    // charged for a peak a hand over its top, let go early enough to be nearly up to it at its head.
    if (rail && rider.mode === 'grounded' && speed > 1) {
      const g = params.world.gravity;
      const up = Math.sqrt(2 * g * (rail.rise + 0.25));
      const charge = Math.max(0.1, Math.min(1, (up - params.pop.base) / params.pop.charged)) * params.pop.chargeTime;
      const release = (up - Math.sqrt(Math.max(0, up * up - 2 * g * Math.max(0, rail.rise - 0.15)))) / g;
      const time = (rail.s - (s[ri] ?? 0)) / speed;
      if (time < release + charge && time > release) inp.rt = 1;
    }
    // In the air over it: the board turned across (a shifty held, two sticks), to come down in a
    // boardslide — as the photos show this rail ridden, and the one way a board a metre up meets
    // it: across, it covers the rail from tip to tip; along, a hand's width either side.
    if (rail && rider.mode === 'airborne' && railed === 0) inp.rx = 1;
    if (rider.mode === 'railed') {
      // The thumb on a rail (scripts/kouvola-check.ts): lean against the fall, split onto the board by the slide angle.
      const u = 1.2 * rider.balance + 0.5 * rider.balanceVel;
      inp.lx = Math.max(-1, Math.min(1, Math.cos(rider.slide) * u));
      inp.ly = Math.max(-1, Math.min(1, -Math.sin(rider.slide) * u));
      if (railed === 0) onAt = speed;
      railed += speed * TICK_DT;
    }
    tick(rider, inp, params, built, TICK_DT);
    if (process.env.TRACE === r.name && rail && (s[ri] ?? 0) > rail.s - 6 && (s[ri] ?? 0) < rail.s + 10 && i % 4 === 0) {
      // Against the rail's own line: m along it from its head, m to its side, m over its top.
      const [[hx, hz], [fx, fz]] = railEnds;
      const L = Math.hypot(fx - hx, fz - hz);
      const along = ((rider.position.x - hx) * (fx - hx) + (rider.position.z - hz) * (fz - hz)) / L;
      const side = ((rider.position.x - hx) * (fz - hz) - (rider.position.z - hz) * (fx - hx)) / L;
      const top = bare.sample(hx, hz, contact).height + H.rail.height + ((bare.sample(fx, fz, contact).height - bare.sample(hx, hz, contact).height) * along) / L;
      console.log(`  ${(i / 120).toFixed(2)} s ${rider.mode.padEnd(8)} along ${along.toFixed(2)} side ${side.toFixed(2)} over ${(rider.position.y - top).toFixed(2)} vy ${rider.velocity.y.toFixed(1)} v ${speed.toFixed(1)}`);
    }
    if (process.env.TRACE === r.name && !rail && i % 60 === 0) console.log(`  ${(i / 120).toFixed(1)} s ${rider.mode} ${rider.position.x.toFixed(0)}, ${rider.position.z.toFixed(0)} ${speed.toFixed(1)} m/s, path ${(s[ri] ?? 0).toFixed(0)} m, off ${Math.sqrt(best).toFixed(1)} m`);
    if (rider.mode === 'bailed') return { ok: false, how: `BAIL at ${rider.position.x.toFixed(0)}, ${rider.position.z.toFixed(0)}`, ...done };
    stopped = speed < 0.3 ? stopped + 1 : 0;
    if (stopped > 360) return { ok: false, how: `STOPPED at ${rider.position.x.toFixed(0)}, ${rider.position.z.toFixed(0)}`, ...done };
  }
  return { ok: false, how: 'TIMEOUT', top, time: 300, along: s[ri] ?? 0, length, railed, onAt };
}

// `ONLY='street;Kilparinne' npm run mielakka`: ride those alone and write nothing — for working on one.
const only = process.env.ONLY?.split(';');
let failures = unbuilt.length;
for (const u of unbuilt) console.log(u);
defs.forEach((def, li) => {
  const line = lines[li];
  if (!line || (only && !only.includes(line.name))) return;
  if (def === hankka) {
    // Its own check: the park's bot (check.ts) holds a line to half a metre, and this rail dives
    // from its first leg, so it is caught only by a rider on its line.
    const got = ride({ name: def.name, way: 0, cruise: H.rail.speed[1], points: def.points }, { s: H.dropIn, rise: H.rail.height - H.kicker.height });
    const share = got.railed / Math.hypot(railEnds[1][0] - railEnds[0][0], railEnds[1][1] - railEnds[0][1]);
    const ok = got.ok && got.railed >= H.rail.ridden;
    if (!ok) failures++;
    console.log(`${def.name}\n  handrail: ${ok ? 'ok' : 'FAILED'}, ${got.how}, on the rail for ${got.railed.toFixed(1)} m (${(share * 100).toFixed(0)}% of it), onto it at ${(got.onAt * 3.6).toFixed(0)} km/h`);
    return;
  }
  // One line at a time: each holds its own speed between features (`cruise`).
  const got = checkLines(layoutOf(features, [line]), built, params, { follow: true, brake: def.brake ?? true, cruise: def.cruise ?? MIELAKKA.cruise, enter: def.enter, drop: 0.05, ...(process.env.TRACE === line.name ? { watch: (r, t) => void (t % 12 === 0 && console.log(`  ${(t / 120).toFixed(1)} s ${r.mode} ${r.position.x.toFixed(1)}, ${r.position.z.toFixed(1)} y ${r.position.y.toFixed(2)} (snow ${built.sample(r.position.x, r.position.z, contact).height.toFixed(2)}) ${Math.hypot(r.velocity.x, r.velocity.y, r.velocity.z).toFixed(1)} m/s`)) } : {}) })[0]; // TRACE='<line>': where the bot is, ten times a second
  console.log(line.name);
  if (!got) return;
  got.features.forEach((c, i) => {
    line.speed[i] = Math.round(c.at * 100) / 100;
    if (failed(c)) failures++;
    console.log(`  ${c.type} ${features[c.feature]?.meta?.size ?? ''} at z ${c.z.toFixed(0)}: ${c.at.toFixed(1)} m/s (${(c.at * 3.6).toFixed(0)} km/h, design ${c.design.join('–')}) ${c.ok ? 'ok' : 'OUT'}, ${c.how}`);
  });
  if (got.features.length < line.features.length) {
    failures++;
    console.log(`  stopped after ${got.features.length} of ${line.features.length}`);
  }
});
for (const r of plainRuns) {
  if (only && !only.includes(r.name)) continue;
  const got = ride(r);
  if (!got.ok) failures++;
  const [ax, az] = r.points[0] ?? [0, 0];
  const [bx, bz] = r.points[r.points.length - 1] ?? [0, 0];
  const fall = built.sample(ax, az, contact).height - built.sample(bx, bz, contact).height;
  console.log(`${r.name}: ${got.how} ${got.along.toFixed(0)} of ${got.length.toFixed(0)} m in ${got.time.toFixed(0)} s, ${fall.toFixed(0)} m down, top ${got.top.toFixed(1)} m/s (${(got.top * 3.6).toFixed(0)} km/h), cruise ${r.cruise}`);
}
console.log(`north side ${(field.pitch / RAD).toFixed(1)}° mean, ${drop.toFixed(0)} m from the top to its foot · ${features.length} parts`);
console.log(failures ? `${failures} failed` : 'all passed');
if (failures) process.exitCode = 1;

if (only) console.log('ONLY: nothing is written');
else {
  // The trees and the park that names them, together: a page loaded between the two would find one without the other.
  writeTrees(treeFile);
  writeFileSync(new URL('../parks/mielakka.json', import.meta.url), JSON.stringify(layout, null, 1) + '\n');
}
