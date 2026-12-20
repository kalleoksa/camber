/**
 * Laax: `node scripts/build-laax.ts` writes parks/laax.json (?park=laax), on real ground —
 * parks/ground/laax.json, the slope south of the Crap Sogn Gion top station (scripts/import-dem.ts).
 *
 * Past the park's edges the rider rides on, over parks/ground/laax-around.json: 1.6 × 1.75 km of
 * the real mountain at 4 m, among its real trees and lifts (parks/trees/, parks/lifts/), which are solid.
 *
 * The ground is left as it is, and the real park's earthworks are in it (docs/laax-park-plan.md):
 * the superpipe's and the minipipe's trenches at the top left, and beside them the Pro Kicker
 * Line's four tables down the fall line, each a near-flat deck 50–70 m long ending in a ~32°
 * landing 18–30 m high. Each deck gets a takeoff and nothing after it — the landing is the
 * earth's — plus a smaller takeoff and a rail to the knuckle beside it, and each trench gets its
 * two walls. Below the tables the run carries on down piste 60 as P60: jibs, then kickers and a
 * quarterpipe, laid out to rules (docs/park-flow-plan.md) on a groomed trail. East of the
 * tables the open face carries four built decks of rails and kickers, the first of the wide
 * park (docs/laax-layout-plan.md): invented, as the backcountry line is. The check bot rides
 * every line; it can't ride a pipe.
 *
 * Every number is in LAAX below.
 */
import { writeFileSync } from 'node:fs';
import { GEN } from '../src/gen/config.ts';
import type { Size } from '../src/gen/kit.ts';
import { group, redesign } from '../src/gen/lines.ts';
import { checkLines, failed } from '../src/park/check.ts';
import { toSlopeConfig, type FeatureSpec, type Layout, type LineSpec } from '../src/park/layout.ts';
import { buildField, type FieldConfig } from '../src/sim/heightfield.ts';
import { params } from '../src/sim/params.ts';
import { createContact, createSlope, type Terrain } from '../src/sim/terrain.ts';
import { loadGround } from './load-ground.ts';

const RAD = Math.PI / 180;

/** A feature on a line: between path points `at` and `at + 1`, `from` m past `at`, facing along that piece. */
type Spot = { at: number; from: number; size: Size; across?: number; kind?: Parameters<typeof redesign>[0]['kind']; speed?: [number, number]; inputs?: Record<string, number> };
/**
 * A run of built decks with lanes down it (docs/laax-layout-plan.md). The decks: every `span` m
 * along a straight axis from `at`, heading `yaw`° right of the tables' fall line, after `runIn` m,
 * is one deck at `deck`° and its landing at `landing`°; the build measures the ground along the
 * axis and sets how much of each span is landing, so that it ends at the height the ground had
 * there (a steeper stretch of hill gets a longer landing). `centre`: m right of the axis the
 * decks are centred; `piece`: m, how finely the ground is followed. The lanes: each a straight
 * line `offset` m right of the axis, ridden by the bot as its own line. A deck's row gives each
 * lane its obstacle — `back` m before that deck's knuckle, or `ahead` m after its start (for a
 * rail behind a ramp, the ramp's foot) — or nothing.
 */
type DeckRun = {
  name: string;
  at: [number, number];
  yaw: number;
  runIn: number;
  count: number;
  span: number;
  deck: number;
  landing: number;
  halfWidth: number;
  edge: number;
  blend: number;
  centre: number;
  piece: number;
  lanes: { name: string; offset: number }[];
  cruise: number;
  enter?: number;
  out: number; // m the lanes run on past the last landing's foot
  rows: ((Omit<Spot, 'at' | 'from'> & { back?: number; ahead?: number }) | null)[][];
};
/**
 * Lanes side by side on the hill as it is: each a straight line `offset` m right of an axis from
 * `at` heading `yaw`°, `length` m long, ridden by the bot as its own line, with its obstacles `s` m
 * down it. `grooms`: a lane's ground groomed — level across, its lumps averaged — for the
 * rails on it, from `from` to `to` m down the axis.
 */
type LaneRun = {
  at: [number, number];
  yaw: number;
  length: number;
  cruise: number;
  enter?: number;
  grooms: { offset: number; halfWidth: number; skirt: number; smooth: number; from: number; to: number }[];
  // `over`: from `s` m down the axis the lane runs `to` m right of it instead — past a hip, which
  // sets a rider down to its side, the lane goes on from there.
  lanes: { name: string; offset: number; over?: { s: number; to: number }; spots: (Omit<Spot, 'at' | 'from'> & { s: number })[] }[];
};
type LineDef = { name: string; cruise?: number; brake?: boolean; enter?: number; points: [number, number][]; spots: Spot[] };

// What a rail stands on (docs/laax-layout-plan.md §3a; `designRailOn`): no rail lies on flat snow.
// A platform: a snow shelf 0.5 m high with 5 m of ramp up to it, the rail 2 m onto its top and
// 2 m out past its face. A ramp: a 0.8 m takeoff at 22° and a metre of gap; the rail stands
// where the air off it is at the middle of the speeds given, about 1.1 m up at 8.5 m/s.
const PLATFORM = { seat: 1, platform: 0.5, rise: 5, lead: 2, over: 2, seatWidth: 4, seatTaper: 1 };
// The hips (docs/hip-reference.md): one shape — a transition to go up, a table or none, a wall
// off the table's side to come down — by size. `crest` (the table), `left`/`double` (which way
// it lands) and `hipAngle` are each hip's own.
// The lip's angle is the shape's own, measured on level snow: on a pitch the ground falling
// away under it takes its grade off (38° on the hip field's 25° is 17° of real lip), so `PITCH`
// for the steep ground and `DECK` for the tables.
const HIP = {
  S: { height: 2, wallAngle: 50, wallRadius: 5, width: 4, hipAngle: 90 },
  M: { height: 2.5, wallAngle: 50, wallRadius: 6, width: 5, hipAngle: 90 },
  PITCH: { lipAngle: 38, crest: 24 }, // the table as long as the air: 20 m at 44 km/h down 25°
  DECK: { lipAngle: 50, crest: 10 },
};
const RAMP = { seat: 2, ramp: 0.8, rampAngle: 22, gap: 1, seatWidth: 3, seatTaper: 1 };

const LAAX = {
  ground: { name: 'laax', checksum: '087ab10c168b2a87' }, // parks/ground/laax.json; the import prints the checksum
  around: { name: 'laax-around', checksum: '5bb0e6a6007bb92b' }, // the mountain round the park, ridden past its edges
  trees: { name: 'laax', checksum: 'd25074050e7d4b4c' }, // parks/trees/laax.json, solid; scripts/import-scenery.ts prints the checksum
  lifts: { name: 'laax', checksum: 'a5e8c0a2613f32dd' }, // parks/lifts/laax.json, pylons and stations solid; scripts/import-lifts.ts
  length: 1340, // m down the fall line: the park's 700 on its own ground file, the backcountry below on `around`
  width: 1300, // m across (was 480, the 2 m ground file's width): out to x −650, so P60's run toward Curnius is in it; past x ±240 the ground is the 4 m file
  cell: 1, // m between heightfield nodes
  cruise: 17, // m/s the bot holds between features, unless a line sets its own
  // The two pipes, each in its own trench in the ground (docs/laax-park-plan.md §3–4): `top` is
  // the top end of its axis, `yaw` the axis off −Z in degrees (− is left), both from
  // OpenStreetMap's outlines; `length` is the cut trench's. The earth is already a U — 4–6 m
  // sides at ~30° for the superpipe, 2–3 m for the minipipe — so the walls built here are only
  // the lips that stand on those sides: `height` is above the earth under the coping, and
  // `flat` is between the two transitions' starts. Not ridden by the check bot.
  // P60's jib run, groomed: the mountain here is lumps (its fall line swings 40° either way
  // within 20 m, and the 2 m ground gives way to the 4 m at z −760), where a real park run is a
  // piste. A trail along the jibs' chord levels it across and averages the lumps out along it.
  // It runs on down the drawn park line (OpenStreetMap way 29992715) for the kickers below.
  trail: { points: [[-100, -705], [-215, -864], [-343, -952], [-454, -1080], [-506, -1105], [-560, -1131]] as [number, number][], halfWidth: 9, skirt: 10, smooth: 24 },
  // The crossovers' runs east off the tables, groomed (see `crossover 1` and `2`).
  crossTrails: [
    { points: [[-12, -285], [0, -290], [60, -309], [120, -328]] as [number, number][], halfWidth: 6, skirt: 8, smooth: 16 },
    { points: [[-18, -475], [30, -492], [95, -515]] as [number, number][], halfWidth: 6, skirt: 8, smooth: 16 }, // the second crossover's
  ],
  // The rail lanes on the second and third tables: there the deck's left edge tilts ~10° toward
  // the takeoffs over its first 30 m, and a rider crossing it drifts a metre off the rail's
  // line. Shaped level across, as a deck is for a rail; short `smooth`, so each knuckle stays
  // where it is.
  railLanes: [
    { points: [[-97, -312], [-97, -340], [-97, -364]] as [number, number][], halfWidth: 3.5, skirt: 4, smooth: 6 },
    { points: [[-97, -410], [-97, -436], [-97, -460]] as [number, number][], halfWidth: 3.5, skirt: 4, smooth: 6 },
  ],
  deckRuns: [
    {
      // The rail decks (zone D): four snow decks down the east face's own fall line from the top
      // station — the face is unshaped ground, so they are built, as the earth's tables are
      // not. On them, the reference's rail line (docs/shredders-obstacles.md §1): a kicker on
      // the right of each deck and three rails left of it, every rail using the deck's
      // knuckle. Kickers are takeoffs only: the landing is the deck's own.
      name: 'rail deck',
      at: [-5, -30],
      yaw: 29,
      runIn: 26,
      count: 4,
      span: 71,
      deck: 6,
      landing: 28,
      halfWidth: 19,
      edge: 12,
      blend: 8,
      centre: -1.5,
      piece: 4,
    lanes: [
      { name: 'rail decks, kickers', offset: 12 },
      { name: 'rail decks, right rail', offset: 3 },
      { name: 'rail decks, middle rail', offset: -6 },
      { name: 'rail decks, left rail', offset: -15 },
      // A second row, at each deck's start, on lanes between those: with only the knuckle's
      // row a deck was 30–50 m of bare snow before anything stood on it.
      { name: 'rail decks, first right', offset: 7.5 },
      { name: 'rail decks, first middle', offset: -1.5 },
      { name: 'rail decks, first left', offset: -10.5 },
    ],
    cruise: 21,
    out: 12,
    rows: [
      [
        { back: 14, size: 'S', kind: 'booter', speed: [8, 12], inputs: { height: 1.8, angle: 26, width: 6 } }, // smaller: the drop-in gives 10 m/s
        { back: 12, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 20, height: 0.8, box: 0, flatDown: 0, shape: 6, deck: 12 } }, // into space
        { back: 12, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
        { back: 14, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 14, height: 0.8, box: 0, flatDown: 0 } },
        { ahead: 9, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 10, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
        { ahead: 6, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 10, height: 0.6, box: 0, flatDown: 0 } },
        { ahead: 9, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 10, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
      ],
      [
        { back: 20, size: 'M', kind: 'booter', speed: [10, 14], inputs: { height: 2.5, angle: 28, width: 6 } },
        { back: 10, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 20, height: 0.7, box: 0, flatDown: 0, shape: 5 } }, // flat-down over the knuckle
        { back: 17, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 10, height: 0.4, box: 1, flatDown: 0, ...RAMP } },
        { back: 12, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 12, height: 0.7, box: 0, flatDown: 0, shape: 4, rise: 0.8 } }, // up rail, off the knuckle
        { ahead: 8, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 14, height: 0.7, box: 1, flatDown: 0, shape: 3, kink: 0.3 } },
        { ahead: 10, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
        { ahead: 10, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, shape: 1, arch: 0.3, ...PLATFORM } },
      ],
      [
        { back: 20, size: 'M', kind: 'booter', speed: [10, 14], inputs: { height: 2.5, angle: 28, width: 6 } },
        { back: 12, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 20, height: 0.8, box: 1, flatDown: 0, shape: 6, deck: 12 } }, // a box into space
        { back: 16, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 14, height: 0.4, box: 1, flatDown: 0, shape: 1, arch: 0.3, ...PLATFORM } }, // rainbow tube
        { back: 10, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 20, height: 0.7, box: 1, flatDown: 0, shape: 5 } },
        { ahead: 9, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 9, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
        { ahead: 10, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, shape: 1, arch: 0.3, ...PLATFORM } }, // a tube, not a bar: this deck is come onto at 60 km/h off the longest landing
        { ahead: 9, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 9, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
      ],
      [
        { back: 11, size: 'S', kind: 'booter', speed: [7, 12], inputs: { height: 1.5, angle: 26, width: 6 } }, // the small one again: 55 m of deck leaves 34 km/h
        { back: 21, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 20, height: 0.8, box: 1, flatDown: 0, shape: 3, kink: 0.3 } }, // double-kinked box
        { back: 17, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 10, height: 0.4, box: 1, flatDown: 0, ...RAMP } },
        { back: 12, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 20, height: 0.8, box: 0, flatDown: 0, shape: 6, deck: 12 } },
        { ahead: 8, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 14, height: 0.7, box: 0, flatDown: 0 } },
        { ahead: 10, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } }, // not behind a ramp: a ramp's rail stands where one speed's air is, and this is met at 30–57 km/h
        { ahead: 8, size: 'S', kind: 'rail', speed: [6, 17], inputs: { length: 14, height: 0.7, box: 1, flatDown: 0, shape: 3, kink: 0.3 } },
      ],
    ],
    },
  ] as DeckRun[],
  laneRuns: [
    {
      // The medium jumps (zone F): on down the face from the rail decks' foot to the flat, 40 m
      // below it — room to turn onto them. The hill here goes steep, bench, steep, bench, roll,
      // and the lanes follow it: a kicker on the first steep (the kit's, with its own landing),
      // then a small takeoff where the hill rolls over at 19–30° into the flat — the roll is
      // the landing. A bigger pair on the right, a smaller on the left, and a groomed lane of
      // three jibs beside them. Tried and dropped: shaped tables as on the rail decks (12–16 m
      // landings where the hill is gentle), three kickers in a row (the second met at
      // 28–38 km/h off the bench), and a rail on the bench between the two jumps (the first
      // one's landing ends on it).
      at: [150, -338],
      yaw: 6,
      length: 152, // to the flat's edge: the plaza's jibs stand across the lanes past it
      cruise: 21,
      enter: 12,
      grooms: [{ offset: -19, halfWidth: 5, skirt: 6, smooth: 12, from: 0, to: 125 }],
      lanes: [
        {
          name: 'medium jumps, right',
          offset: 7,
          spots: [
            { s: 2, size: 'L' },
            { s: 78, size: 'M' },
          ],
        },
        {
          name: 'medium jumps, left',
          offset: -6,
          spots: [
            { s: 12, size: 'M' },
            { s: 82, size: 'S' },
          ],
        },
        {
          name: 'medium jumps, jibs',
          offset: -19,
          spots: [
            { s: 22, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 10, height: 0.4, box: 1, flatDown: 0, ...RAMP } },
            { s: 62, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 16, height: 0.8, box: 1, flatDown: 0, shape: 3, kink: 0.3 } },
            { s: 96, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 22, height: 0.7, box: 0, flatDown: 0, shape: 5 } }, // over the roll and down it
          ],
        },
      ],
    },
    {
      // The jib plaza (zone E): the flat under the medium jumps, 110 m across and dead level.
      // Nothing on it needs pitch, only the speed brought down the roll into it: six raised
      // jibs side by side, a row across the way through.
      at: [168, -497],
      yaw: 6,
      length: 45,
      cruise: 21,
      enter: 13,
      grooms: [],
      lanes: [
        { name: 'plaza, box', offset: -33, spots: [{ s: 8, size: 'S', kind: 'rail', speed: [8, 15], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } }] },
        { name: 'plaza, bar', offset: -22, spots: [{ s: 6, size: 'S', kind: 'rail', speed: [8, 15], inputs: { length: 14, height: 0.8, box: 0, flatDown: 0 } }] },
        { name: 'plaza, rainbow', offset: -11, spots: [{ s: 8, size: 'S', kind: 'rail', speed: [8, 15], inputs: { length: 14, height: 0.4, box: 1, flatDown: 0, shape: 1, arch: 0.3, ...PLATFORM } }] },
        { name: 'plaza, kinked box', offset: 0, spots: [{ s: 6, size: 'S', kind: 'rail', speed: [8, 15], inputs: { length: 16, height: 0.8, box: 1, flatDown: 0, shape: 3, kink: 0.3 } }] },
        { name: 'plaza, up rail', offset: 11, spots: [{ s: 6, size: 'S', kind: 'rail', speed: [8, 15], inputs: { length: 12, height: 0.7, box: 0, flatDown: 0, shape: 4, rise: 0.8 } }] },
        { name: 'plaza, long box', offset: 22, spots: [{ s: 8, size: 'S', kind: 'rail', speed: [8, 15], inputs: { length: 16, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } }] },
      ],
    },
    {
      // The hip field (zone E2): off the flat's lower edge and down the pitch under it, which
      // falls 27° right of the tables' line — 24–27° for 60 m, a bench, then steep again. Three
      // lanes 22 m apart (a hip's landing runs out to its side). At the edge, which is a knuckle
      // the hill made: three rails out over it, each a drop onto the pitch (takeoffs were tried
      // — on dead-level snow the climb up a lip left the bot 18–24 km/h). On the pitch: a hip
      // to the left, a double one, a hip to the right — and past each the lane steps 7 m the
      // way its hip lands (carving back to a straight lane left 23–27 km/h for the bench).
      // On the bench: a table with a rail on it, a step-up, a kicker.
      at: [160, -532],
      yaw: 27,
      length: 200,
      cruise: 21,
      enter: 11,
      grooms: [],
      lanes: [
        {
          name: 'hip field, left',
          offset: -22,
          over: { s: 92, to: -29 },
          spots: [
            { s: 16, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 22, height: 0.7, box: 1, flatDown: 0, shape: 5 } }, // flat-down: over the edge and down the pitch
            { s: 68, size: 'M', kind: 'ridgeHip', inputs: { ...HIP.M, ...HIP.PITCH, left: 1 } },
            { s: 122, size: 'M', kind: 'euroGap' },
          ],
        },
        {
          name: 'hip field, middle',
          offset: 0,
          over: { s: 92, to: 7 },
          spots: [
            { s: 8, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 22, height: 0.8, box: 1, flatDown: 0, shape: 6, deck: 14 } }, // a box out into space
            { s: 68, size: 'M', kind: 'ridgeHip', inputs: { ...HIP.M, ...HIP.PITCH, double: 1 } },
            { s: 122, size: 'M', kind: 'stepUp' },
          ],
        },
        {
          name: 'hip field, right',
          offset: 22,
          over: { s: 92, to: 29 },
          spots: [
            { s: 10, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 20, height: 0.8, box: 0, flatDown: 0, shape: 6, deck: 12 } },
            { s: 68, size: 'M', kind: 'ridgeHip', inputs: { ...HIP.M, ...HIP.PITCH, left: 0 } },
            { s: 122, size: 'M' },
          ],
        },
      ],
    },
  ] as LaneRun[],
  pipes: [
    { name: 'superpipe', top: [-124.5, -19.5], yaw: -16.7, length: 130, flat: 15, height: 2.6, angle: 80, radius: 3.4 },
    { name: 'minipipe', top: [-70, -30.5], yaw: -28.7, length: 96, flat: 10, height: 1.2, angle: 70, radius: 2.5 },
  ],
  lines: [
    {
      name: 'pro kicker line',
      // The real line's speed: a 23 m table wants 15–18 m/s at the lip, ~18 at the takeoff's
      // foot, and each landing's 18–30 m gives that back for the next. Held to 17 the deck's
      // friction left 13, and only 9 m tables worked.
      cruise: 21,
      brake: false,
      // From just under the top station's flat (a rider set down on it doesn't move), right of
      // the minipipe (its near corner is at x −62), down the hill's own ~14° to the drop-in above
      // the first table, then straight down the tables at x −75.
      points: [
        [-42, -45],
        [-60, -120],
        [-75, -170], // lined up 66 m before the first takeoff: turned in later, the turn itself scrubbed 5 m/s
        [-75, -660], // straight on past the last landing's foot: a bend begun on the landing made it sketchy
        // On down piste 60 as OpenStreetMap draws it (parks/reference/laax.json), which bends left
        // toward Curnius over 9–12° ground: one straight chord of it, within 15 m of the drawn
        // line, so the jibs on it are met square. A rail catches 0.35 m either side.
        [-84, -685],
        [-100, -705],
        [-215, -864],
      ],
      // The Pro Kicker Line (docs/laax-park-plan.md): a takeoff on each table, set back from its
      // knuckle, and nothing built after it — the gap is the deck and the landing is the earth's
      // own, ~32° and 18–30 m high. The knuckles are at z −270, −367, −466 and −573 (the
      // ground's own, where each deck's slope passes 14°). From lip to knuckle the tables are
      // 25, 29, 29 and 25 m, each as long as the speed the landing before it hands on allows,
      // unbraked; the kit finds the speeds each lands clean at (`booter`, searched up to `top`).
      spots: [
        // The drop-in's rails, beside the MiniPipe: the reference's XL line starts down two rails
        // on its pipe's side deck, which feed it speed (docs/shredders-obstacles.md #43, #44).
        // A wide box where the run-in starts and a bar where it straightens for the first table.
        { at: 0, from: 28, size: 'S', kind: 'rail', speed: [4, 14], inputs: { length: 20, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
        { at: 2, from: 3, size: 'S', kind: 'rail', speed: [6, 13], inputs: { length: 14, height: 0.8, box: 0, flatDown: 0 } },
        { at: 2, from: 58, size: 'XL', kind: 'booter', inputs: { height: 4.5, angle: 30, width: 9, top: 22 } }, // foot at z −228
        { at: 2, from: 151, size: 'XL', kind: 'booter', inputs: { height: 4.5, angle: 30, width: 9, top: 22 } }, // z −321
        { at: 2, from: 250, size: 'XL', kind: 'booter', inputs: { height: 4.5, angle: 30, width: 9, top: 22 } }, // z −420
        { at: 2, from: 353, size: 'XL', kind: 'booter', inputs: { height: 4.5, angle: 30, width: 9, top: 22 } }, // z −523
        { at: 2, from: 470, size: 'S', kind: 'roller', speed: [6, 24], inputs: { height: 1, length: 16, width: 14 } },
        // P60, the jib section (docs/park-flow-plan.md): where the piste flattens under the last
        // landing, four jibs about 40 m apart — 4 s at the 35–40 km/h a rail is ridden at, the
        // reference's rail beat. What stands here for real isn't known; this is to the rules.
        // A roller where the groomed run starts: without it the last landing, its run-out and
        // the bend are 15 s with nothing in them (docs/park-flow-plan.md, rule 2).
        { at: 5, from: 40, size: 'S', kind: 'rail', speed: [8, 16], inputs: { length: 18, height: 0.4, box: 1, flatDown: 0, shape: 1, arch: 0.3, ...PLATFORM } },
        { at: 5, from: 84, size: 'S', kind: 'rail', speed: [8, 16], inputs: { length: 24, height: 0.8, box: 1, flatDown: 0, shape: 3, kink: 0.3 } },
        { at: 5, from: 132, size: 'S', kind: 'rail', speed: [8, 16], inputs: { length: 12, height: 0.7, box: 0, flatDown: 0, shape: 4, rise: 0.8 } },
        { at: 5, from: 174, size: 'S', kind: 'rail', speed: [8, 16], inputs: { length: 20, height: 0.8, box: 0, flatDown: 0, shape: 2, bend: -19 } },
      ],
    },
    {
      // A second, smaller takeoff on each table, left of the first: two takeoffs into one landing
      // (docs/park-flow-plan.md, rule 7). Lower and flatter lips set nearer the knuckle, so the
      // same speed off the same landing carries a shorter, lower air.
      name: 'pro kicker line, left',
      cruise: 21,
      brake: false,
      points: [
        [-42, -45],
        [-66, -120],
        [-88, -175],
        [-88, -660],
      ],
      spots: [
        { at: 2, from: 64, size: 'L', kind: 'booter', inputs: { height: 3.2, angle: 26, width: 6, top: 22 } },
        { at: 2, from: 156, size: 'L', kind: 'booter', inputs: { height: 3.2, angle: 26, width: 6, top: 22 } },
        { at: 2, from: 260, size: 'L', kind: 'booter', inputs: { height: 3.2, angle: 26, width: 6, top: 22 } },
        { at: 2, from: 364, size: 'L', kind: 'booter', inputs: { height: 3.2, angle: 26, width: 6, top: 22 } },
      ],
    },
    {
      // The rail side of each table: the reference's jump-or-rail deck (docs/shredders-obstacles.md
      // #02–#04). A rail along the deck, left of the takeoffs, that stops at the knuckle, so
      // leaving it is an air onto the table's own landing. Ridden slow, as there (30–45 km/h on
      // the rail): off the end at 10 m/s the rider comes down mid-landing, at 15 at its foot.
      name: 'pro kicker line, rails',
      cruise: 21,
      brake: true, // checked from 70 m out, not 40: the scrub has to be over before the rail is lined up
      points: [
        [-42, -45],
        [-72, -120],
        [-97, -178],
        [-97, -660],
      ],
      spots: [
        { at: 2, from: 73, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 22, height: 0.8, box: 0, flatDown: 0, shape: 6, deck: 14 } }, // into space: 14 m of deck to z −265, the knuckle at −266, then 8 m on over the landing
        { at: 2, from: 171, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 10, height: 0.4, box: 1, flatDown: 0, ...RAMP } }, // the fat tube: ends at −365
        { at: 2, from: 274, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 20, height: 0.7, box: 0, flatDown: 0, shape: 5 } }, // flat-down: 10 m of deck, then over the knuckle at −462 and 10 m down the landing
        { at: 2, from: 377, size: 'S', kind: 'rail', speed: [6, 11], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } }, // ends at −567
      ],
    },
    {
      // The first crossover (docs/laax-layout-plan.md, zone G): off the first table to the east.
      // A hip on the deck's right side, come at straight down the deck beside the table's
      // takeoff: its table along the deck's edge (level out to x −50 here), its wall falling
      // east onto the table's flank. The flank is a fall line of its own, 11° for 220 m,
      // straight to the top of the medium jumps: on it, groomed, a box and a bar.
      name: 'crossover 1',
      cruise: 21,
      brake: true,
      points: [
        [-42, -45],
        [-52, -120],
        [-56, -180],
        [-55, -230], // straight down the deck's right side, beside the table's takeoff
        [-55, -246], // the hip: its crest 2 m right of this, along the deck's edge
        [-38, -270], // down the flank, where the hip sets a rider
        [0, -290],
        [60, -309],
        [120, -328],
        [150, -338], // the medium jumps' top
      ],
      spots: [
        { at: 3, from: 6, across: 2, size: 'M', kind: 'ridgeHip', inputs: { ...HIP.M, ...HIP.DECK, crest: 12, left: 0 } },
        { at: 6, from: 12, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
        { at: 7, from: 30, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 12, height: 0.7, box: 0, flatDown: 0 } },
      ],
    },
    {
      // The second crossover: off the third table's right side the same way, and down the fall
      // line east of it — 14° for 160 m — onto the flat. A box and a bar on it, groomed. This
      // deck is the takeoff's width and no more, so the hip stands on the flank's top beside it.
      name: 'crossover 2',
      cruise: 21,
      brake: true,
      enter: 16, // m/s: on the deck, come down the second table's landing
      points: [
        [-62, -408],
        [-62, -428], // straight down beside the deck, which is the takeoff's width and no more here
        [-62, -446], // the hip: on the flank's top, its landing down the flank
        [-25, -472],
        [30, -492],
        [95, -515],
        [135, -527], // the flat
      ],
      spots: [
        { at: 1, from: 2, across: 2, size: 'S', kind: 'ridgeHip', speed: [7, 11], inputs: { ...HIP.S, ...HIP.DECK, crest: 11, left: 0 } }, // the small one
        { at: 3, from: 22, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 12, height: 0.4, box: 1, flatDown: 0, ...PLATFORM } },
        { at: 4, from: 14, size: 'S', kind: 'rail', speed: [6, 12], inputs: { length: 14, height: 0.7, box: 0, flatDown: 0 } },
      ],
    },
    {
      // The third: off the fourth table's right side, east along the flat's lower edge and then
      // down the 20° pitch below it: two more hips, the first landing to the left and the
      // second to the right. The first of the hip field (zone E2).
      name: 'crossover 3',
      cruise: 21,
      brake: true,
      enter: 14,
      points: [
        [-62, -512],
        [-62, -530],
        [-62, -548], // the hip, as the third table's
        [-25, -580],
        [20, -596],
        [45, -640],
        [70, -690],
        [95, -735],
      ],
      spots: [
        { at: 1, from: 2, across: 2, size: 'M', kind: 'ridgeHip', inputs: { ...HIP.M, ...HIP.DECK, crest: 16, left: 0 } },
        { at: 4, from: 10, size: 'M', kind: 'ridgeHip', inputs: { ...HIP.M, ...HIP.PITCH, crest: 20, left: 1 } },
        { at: 5, from: 30, size: 'M', kind: 'ridgeHip', inputs: { ...HIP.M, ...HIP.PITCH, crest: 20, left: 0 } },
      ],
    },
    {
      // The big hip (docs/hip-reference.md, the glacier's): under the last table, where the
      // ground falls 14° ahead and a bank drops away to the east beside it. A takeoff, a table
      // in line with it, and the landing down the table's right flank and the bank. Come into
      // off the last table's landing.
      name: 'big hip',
      cruise: 21,
      brake: true,
      enter: 12, // m/s: part-way down the last table's landing
      points: [
        [-51.5, -600],
        [-51.5, -700],
        [-30, -735],
        [0, -770],
      ],
      spots: [{ at: 0, from: 46, size: 'L', kind: 'ridgeHip', across: 1.5, speed: [9, 17.7], inputs: { height: 4, lipAngle: 65, wallAngle: 60, wallRadius: 10, crest: 20, hipAngle: 90, width: 6, left: 0 } }],
    },
    {
      // P60 below the jibs, on down the drawn park line toward Curnius: the reference's other two
      // sections (docs/park-flow-plan.md §3) — a set of kickers 6 s apart where the piste is
      // 11–17°, the biggest last, and a quarter pipe to end on. To rules, not from footage.
      // Its own line because its kickers are braked into and the Pro Kicker Line's are not; in
      // the game it is one run.
      name: 'p60 lower',
      enter: 15, // m/s: come into off the last rail, at the 55 km/h the jibs are ridden at
      points: [
        [-215, -864], // 14 m past the last rail
        [-343, -952],
        [-454, -1080],
        [-506, -1105], // the drawn line ends here (it turns back up to the lift)
        [-560, -1131], // the run-out, straight on
      ],
      spots: [
        { at: 0, from: 14, size: 'S', kind: 'roller', speed: [6, 20], inputs: { height: 1.2, length: 14, width: 12 } },
        { at: 0, from: 44, size: 'S', kind: 'rail', speed: [8, 16], inputs: { length: 14, height: 0.4, box: 1, flatDown: 0, ...RAMP } },
        { at: 0, from: 86, size: 'S', kind: 'rail', speed: [8, 16], inputs: { length: 12, height: 0.8, box: 0, flatDown: 0 } },
        { at: 0, from: 104, size: 'M', kind: 'stepDown' },
        { at: 1, from: 55, size: 'L' },
        { at: 1, from: 108, size: 'M' },
        { at: 2, from: 40, size: 'M', kind: 'quarter' },
      ],
    },
    {
      // Below the big hip into the mountain under the park: a booter on one of its own rolls,
      // then down a real glade (trees 4–8 m either side) with small kickers where it is
      // gentle — size follows pitch — and out onto the flat at its foot. docs/backcountry-reference.md.
      name: 'backcountry',
      enter: 12,
      points: [
        [-10, -745], // below the bank the big hip lands down
        [85, -820], // lined up, 50 m out, on a bench above a roll to 33°
        [100, -890],
        [97, -905], // landed: cut right along the top of the trees
        [120, -909],
        [150, -911],
        [152, -931], // down through the one gap in their band, 4–6 m either side
        [164, -951],
        [183, -971],
        [193, -981],
        [197, -991],
        [205, -1001],
        [207, -1011],
        [209, -1031],
        [209, -1041],
        [207, -1051], // the glade
        [207, -1121],
        [200, -1131],
        [190, -1141],
        [189, -1171],
        [182, -1191],
        [152, -1251],
        [152, -1281],
        [155, -1291],
        [155, -1320], // the flat at its foot
      ],
      spots: [
        { at: 1, from: 50, size: 'L', kind: 'booter', inputs: { height: 2.5 } },
        { at: 15, from: 24, size: 'S' },
        { at: 20, from: 10, size: 'M' },
      ],
    },
  ] as LineDef[],
};

loadGround();
const contact = createContact();
const field: FieldConfig = {
  pitch: 0, // set below from the ground's own drop
  width: LAAX.width,
  length: LAAX.length,
  cell: LAAX.cell,
  bankWidth: 1,
  bankHeight: 0,
  noise: { seed: 0, amp: 0, wavelength: 80, octaves: 1 },
  patches: [], // the decks, added below once the ground's mean grade is known
  trails: [LAAX.trail, ...LAAX.railLanes, ...LAAX.crossTrails],
  dem: LAAX.ground,
  around: LAAX.around,
  trees: LAAX.trees,
  lifts: LAAX.lifts,
};
// The nominal grade, for anything that asks the ground for one: its mean down the middle.
const plain = createSlope({ length: LAAX.length, width: LAAX.width, pitch: 0, field }, buildField(field));
const drop = plain.sample(0, 0, contact).height - plain.sample(0, -LAAX.length, contact).height;
field.pitch = Math.atan(drop / LAAX.length);
/** Where each deck of a run starts, rolls over, and its landing ends: m along the run's axis. */
type Deck = { start: number; knuckle: number; foot: number };
// A patch adds (nominal grade − its own) along its axis to whatever ground is there. So for the
// ground to come out at a wanted grade, each piece's own is the nominal one, plus the wanted,
// less what the ground has there.
const shaped: Deck[][] = LAAX.deckRuns.map((D) => {
  const decks: Deck[] = [];
  const yaw = D.yaw * RAD;
  const base = Math.tan(field.pitch);
  const y = (s: number): number => plain.sample(D.at[0] + Math.sin(yaw) * s, D.at[1] - Math.cos(yaw) * s, contact).height;
  const segs: [number, number][] = [];
  const tanDeck = Math.tan(D.deck * RAD);
  const tanLanding = Math.tan(D.landing * RAD);
  for (let k = 0; k < D.count; k++) {
    const s0 = D.runIn + k * D.span;
    const fall = y(s0) - y(s0 + D.span);
    const landing = Math.max(D.piece, Math.min(D.span - D.piece, Math.round((fall - tanDeck * D.span) / (tanLanding - tanDeck) / D.piece) * D.piece));
    // The landing's grade again, for the whole pieces it got: the span ends level with the ground.
    const steep = (fall - tanDeck * (D.span - landing)) / landing;
    for (let s = 0; s < D.span; s += D.piece) {
      const want = s < D.span - landing ? tanDeck : steep;
      const has = (y(s0 + s) - y(s0 + s + D.piece)) / D.piece;
      segs.push([D.piece, Math.atan(base + want - has)]);
    }
    decks.push({ start: s0, knuckle: s0 + D.span - landing, foot: s0 + D.span });
    console.log(`${D.name} ${k + 1}: ${(D.span - landing).toFixed(0)} m at ${D.deck}°, then ${landing.toFixed(0)} m at ${(Math.atan(steep) / RAD).toFixed(0)}° (the ground falls ${fall.toFixed(1)} m over it)`);
  }
  const on = (s: number): [number, number] => [D.at[0] + Math.sin(yaw) * s + Math.cos(yaw) * D.centre, D.at[1] - Math.cos(yaw) * s + Math.sin(yaw) * D.centre];
  const [x, z] = on(D.runIn);
  field.patches.push({ x, z, yaw, halfWidth: D.halfWidth, edge: D.edge, blend: D.blend, segs });
  // The patch shapes the ground along the axis only; across it the hill's own side slope is
  // still there, and a rider on a lane drifts down it, off a rail's line. So the decks are
  // also levelled across, as a built table is: a trail the decks' width, following the ground
  // the patch left closely enough (`piece`) to keep every knuckle.
  const end = D.runIn + D.count * D.span;
  const points: [number, number][] = [];
  for (let s = D.runIn; s < end + D.span / 2; s += D.span / 2) points.push(on(Math.min(s, end)));
  field.trails?.push({ points, halfWidth: D.halfWidth, skirt: D.edge, smooth: D.piece });
  return decks;
});
for (const R of LAAX.laneRuns) {
  const yaw = R.yaw * RAD;
  for (const g of R.grooms) {
    const on = (s: number): [number, number] => [R.at[0] + Math.sin(yaw) * s + Math.cos(yaw) * g.offset, R.at[1] - Math.cos(yaw) * s + Math.sin(yaw) * g.offset];
    field.trails?.push({ points: [on(g.from), on((g.from + g.to) / 2), on(g.to)], halfWidth: g.halfWidth, skirt: g.skirt, smooth: g.smooth });
  }
}

const baked = buildField(field);

const ground = { length: LAAX.length, width: LAAX.width, pitch: field.pitch, field };
const first = LAAX.lines[0]?.points[0] ?? [0, 0];
const spawn = { x: first[0], z: first[1], heading: Math.PI };
const layoutOf = (features: FeatureSpec[], lines: LineSpec[]): Layout => ({ version: 1, name: 'laax', about: { title: 'Laax', line: 'The snowpark under Crap Sogn Gion, on its real ground: pro kicker line, pipes, hips, P60', group: 'park' }, ground, spawn, features, lines, links: [] });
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
    // `across`: m right of the path the feature's own axis stands (a hip's is its crest, and it is ridden beside that).
    const place = { x: p[0] + ux * s.from - uz * (s.across ?? 0), z: p[1] + uz * s.from + ux * (s.across ?? 0), yaw: Math.atan2(ux, -uz) }; // yaw: off the fall line (−Z) toward +X
    const speed = s.speed ?? GEN.kicker.sizes[s.size].speed;
    // A corner turns itself off the fall line by its `turn` and `left` inputs: given here so it
    // faces its leg, and so the editor re-solves it facing the same way.
    const inputs: Record<string, number> = { ...(s.inputs ?? {}) };
    if (s.kind === 'corner') {
      const n = bare.sample(place.x, place.z, contact).normal;
      const off = (place.yaw - Math.atan2(n.x, -n.z)) / RAD;
      inputs.turn = Math.abs(off);
      inputs.left = off < 0 ? 1 : 0;
    }
    const parts = redesign({ kind: s.kind ?? 'kicker', place, size: s.size, speed: [speed[0] ?? 0, speed[1] ?? 99], inputs }, bare, GEN, params);
    if (parts.length === 0) {
      // Reported with the bot's verdicts below, and the park still written: what the ground
      // looks like there is the first thing to check.
      unbuilt.push(`${l.name}: the kit built nothing for a ${s.kind ?? 'kicker'} at ${place.x.toFixed(0)}, ${place.z.toFixed(0)}`);
      continue;
    }
    // A rail has no speeds of its own from the kit: the bot scrubs to these on the way in.
    const first = parts[0];
    if (s.kind === 'rail' && s.speed && first) first.meta = { ...(first.meta ?? { type: 'rail' }), speed: s.speed };
    // A takeoff the kit found a wide window for (a long landing forgives a lot) is held to the
    // speeds asked: a medium kicker stays one, however far its landing runs.
    // Park paint on every built takeoff's edges and lip, as a park marks them (the backcountry's
    // go without): white on white, a kicker does not read from a deck away.
    if (l.name !== 'backcountry') for (const part of parts) if (part.kind === 'shape' && part.cfg.kind === 'sideHit') part.cfg.paint = true;
    const found = first?.meta?.speed;
    if (s.kind === 'booter' && s.speed && first?.meta && found) first.meta.speed = [Math.max(found[0], s.speed[0]), Math.min(found[1], s.speed[1])];
    group(parts, features.length);
    out.push(features.length);
    features.push(...parts);
  }
  return out;
}
const path = (pts: [number, number][]): [number, number, number][] => pts.map(([x, z]) => [x, z, 0]);
/** A deck run's lanes as lines: straight down its axis, each its own distance right of it. */
function deckLines(D: DeckRun, decks: Deck[]): LineDef[] {
  const yaw = D.yaw * RAD;
  const end = (decks[decks.length - 1]?.foot ?? 0) + D.out;
  return D.lanes.map((lane, li) => {
    const at = (s: number): [number, number] => [D.at[0] + Math.sin(yaw) * s + Math.cos(yaw) * lane.offset, D.at[1] - Math.cos(yaw) * s + Math.sin(yaw) * lane.offset];
    const spots: Spot[] = [];
    D.rows.forEach((row, k) => {
      const o = row[li];
      const deck = decks[k];
      if (!o || !deck) return;
      const { back, ahead, ...spot } = o;
      spots.push({ ...spot, at: 0, from: ahead !== undefined ? deck.start + ahead : deck.knuckle - (back ?? 0) });
    });
    return { name: lane.name, cruise: D.cruise, brake: true, ...(D.enter !== undefined ? { enter: D.enter } : {}), points: [at(0), at(end)], spots };
  });
}
const LANE_OVER = 14; // m down the axis a lane takes to move over
/** A lane run's lanes as lines. */
function laneLines(R: LaneRun): LineDef[] {
  const yaw = R.yaw * RAD;
  return R.lanes.map((lane) => {
    const at = (s: number, offset = lane.offset): [number, number] => [R.at[0] + Math.sin(yaw) * s + Math.cos(yaw) * offset, R.at[1] - Math.cos(yaw) * s + Math.sin(yaw) * offset];
    const o = lane.over;
    // Moved over: the path steps across in LANE_OVER m, and what stands past the step is placed from its far end.
    const spots: Spot[] = lane.spots.map(({ s, ...spot }) => (o && s >= o.s + LANE_OVER ? { ...spot, at: 2, from: s - (o.s + LANE_OVER) } : { ...spot, at: 0, from: s }));
    const points = o ? [at(0), at(o.s), at(o.s + LANE_OVER, o.to), at(R.length, o.to)] : [at(0), at(R.length)];
    return { name: lane.name, cruise: R.cruise, brake: true, ...(R.enter !== undefined ? { enter: R.enter } : {}), points, spots };
  });
}
const defs: LineDef[] = [...LAAX.lines, ...LAAX.deckRuns.flatMap((D, i) => deckLines(D, shaped[i] ?? [])), ...LAAX.laneRuns.flatMap(laneLines)];
const lines: LineSpec[] = defs.map((l) => ({ name: l.name, features: build(l), speed: [], path: path(l.points) }));

for (const p of LAAX.pipes) {
  const parts = redesign({ kind: 'miniPipe', place: { x: p.top[0] ?? 0, z: p.top[1] ?? 0, yaw: p.yaw * RAD }, size: 'M', speed: [0, 99], inputs: { fixed: 1, length: p.length, flat: p.flat, height: p.height, angle: p.angle, radius: p.radius } }, bare, GEN, params);
  if (parts.length === 0) throw new Error(`${p.name}: the kit built nothing`);
  group(parts, features.length);
  features.push(...parts);
}

const layout = layoutOf(features, lines);
// One line at a time: each holds its own speed between features (`cruise`).
const built = terrainOf(features);
// `ONLY='crossover 1;big hip' npm run laax`: ride those lines alone and write nothing — for working on one.
const only = process.env.ONLY?.split(';');
const checks = lines.map((line, li) => only && !only.includes(line.name) ? undefined : checkLines(layoutOf(features, [line]), built, params, { follow: true, brake: defs[li]?.brake ?? true, cruise: defs[li]?.cruise ?? LAAX.cruise, enter: defs[li]?.enter, drop: 0.05 })[0]);
let failures = unbuilt.length;
for (const u of unbuilt) console.log(u);
checks.forEach((got, li) => {
  const line = lines[li];
  if (!line || !got) return;
  console.log(line.name);
  got.features.forEach((c, i) => {
    line.speed[i] = Math.round(c.at * 100) / 100;
    if (failed(c)) failures++;
    const yaw = ((features[c.feature]?.cfg as { yaw?: number }).yaw ?? 0) / RAD;
    console.log(`  ${c.type} ${features[c.feature]?.meta?.size ?? ''} at z ${c.z.toFixed(0)} facing ${yaw.toFixed(0)}°: ${c.at.toFixed(1)} m/s (${(c.at * 3.6).toFixed(0)} km/h, design ${c.design.join('–')}) ${c.ok ? 'ok' : 'OUT'}, ${c.how}${c.air !== undefined && c.out !== undefined ? ` · ${c.air.toFixed(1)} s in the air, down ${(c.past ?? 0).toFixed(1)} m past the lip, ${c.out.toFixed(1)} m out from the crest` : ''}`);
  });
  if (got.features.length < line.features.length) {
    failures++;
    console.log(`  stopped after ${got.features.length} of ${line.features.length}`);
  }
});
console.log(`grade ${(field.pitch / RAD).toFixed(1)}° mean, drop ${drop.toFixed(0)} m · ${features.length} parts`);
console.log(failures ? `${failures} failed` : 'all passed');
if (failures) process.exitCode = 1;

if (only) console.log('ONLY: the park is not written');
else writeFileSync(new URL('../parks/laax.json', import.meta.url), JSON.stringify(layout, null, 1) + '\n');
