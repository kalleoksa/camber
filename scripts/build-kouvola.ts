/**
 * The Kouvola tunnel stairs (docs/street-spots-reference.md, spot 0), built as layouts:
 * `node scripts/build-kouvola.ts` writes parks/kouvola.json (drop in off the snow pile at the
 * top of each west rail) and parks/kouvola-winch.json (no piles; towed from the athletics field
 * through the tunnel at the east rails). Every number is in SPOT below; the script only places.
 *
 * Frame: flat ground, +X north, −Z west (heading π faces west). A footpath runs north–south on an
 * embankment; the tunnel runs east–west under it. Each mouth is an approach cut into the
 * embankment, a white wing wall either side carrying a pale green railing down to the flat; south
 * of the south wall a flight of stairs (snowed over), north of the north wall the bank itself.
 * The railing runs on flat over the portal. The east mouth is the west one mirrored.
 *
 * North along the path: the grandstand over the field and, west of it, the plaza round the ice
 * hall at the path's level, the baseball field below it; the second tunnel under the plaza from the
 * field to a notch in the bank, a spruce in it; the floodlight tower (OpenStreetMap
 * through Overture Maps, the 2018 city aerial, photos: docs/street-spots-reference.md).
 */
import { writeFileSync } from 'node:fs';
import type { FeatureSpec, Layout } from '../src/park/layout.ts';
import type { RailConfig } from '../src/sim/rails.ts';
import { blockFaces, type BlockConfig } from '../src/sim/walls.ts';

const SPOT = {
  z: -70, // m, the path's centre line: 90 m of flat east of it (the athletics field), 130 m west
  ground: { length: 200, width: 760 }, // flat; the generated banks start 152 m out either side, past the ice hall
  // The path's embankment, x −45..40 (`x` its middle): 19 treads × 0.35, 20 risers × 0.16: ~25°.
  bank: { x: -2.5, height: 3.2, top: 4, run: 6.8, length: 85, taper: 8 },
  // North of the notch the bank's east face steps `z` west (OpenStreetMap: the stands' back walls at
  // z −70.5, the second tunnel's portal at −70.4), the plaza behind it. x 41..102, middle `x`.
  north: { x: 71.5, z: -72.5, length: 61, taper: 3 },
  // The plaza round the ice hall, level with the path (photos: the stands' tops, the hall's
  // forecourt; the baseball field below it, a bank between). Its edge, x, z: the tunnel's west
  // portal, the retaining wall along the notch's north side (OpenStreetMap), then the bank down to
  // the baseball field along OpenStreetMap's footway on its crest to the hall's south-west
  // corner, the sunken ramp's head and the tunnel deck's front (`ramp`), inside the hall to its east
  // side, along it to the end of the stands, back along them. The hall's west and north sides are
  // at the field's level (photos: its door A and the car park). `runs`: m each edge's face falls,
  // 0 sheer.
  plaza: {
    points: [[38.5, -72.5], [38.5, -79], [34.7, -81.9], [31, -84.8], [36, -93], [52.5, -106], [61.8, -133], [64.8, -141.8], [74, -163.7], [78.47, -175.6], [82.67, -174], [87.67, -168], [90, -160], [90, -80], [102, -77], [102, -72.5]],
    runs: [0, 0, 0, 6.8, 6.8, 6.8, 6.8, 6.8, 6.8, 0, 0, 0, 0, 0, 6.8, 0],
  },
  // The walkway by the hall's south-west corner (2018 aerial, Google's aerial and Street View,
  // Yle's photos; the user's account): its head the plaza's edge from points[9] to [10], on the
  // wide stairs' crest by the tunnel deck; `length` m down along the crest to the street's level
  // at Topinkuja's roundabout. On the deck's side a wall for its first `wall` m, then a bank of
  // shrubs falling `bank` m out to the car park, a flight up it from the car park `steps.at` m
  // down (m wide, steps) with a handrail on its deck side; the dark handrail along its top from the deck's ledge corner, level
  // with the plaza there, to the roundabout. On the other side a wall beside the stairs for
  // `stairs` m, then a lawn falling `bank` m. The tunnel deck, the plaza from points[10] to [11]
  // on the hall's corner: its front faces the car park, the tunnel's mouth to the hall's front
  // door in it (`mouth`: m wide, m tall). Door A on the corner past it, at the ground's level
  // (`door`: its middle, m wide, m tall). Sizes: guesses.
  ramp: { length: 24, bank: 4, wall: 3, stairs: 12, steps: { at: 4.2, width: 1.4, count: 15 }, rail: 0x2b2b2b, mouth: { width: 3.5, height: 2.6 }, door: { x: 90.3, z: -170.3, width: 3, height: 2.6, color: 0x1c2329 } },
  // Stairs (OpenStreetMap `highway=steps`): x, z of the top, rad, m. Down the bank south of the
  // notch from the path; from the plaza down to the baseball field by the spruces; the wide flight
  // down to the baseball field by the hall's corner (photos; its place along the crest a guess).
  flights: [
    { x: 23.1, z: -72, yaw: 0, run: 7.6, width: 1.8, steps: 20 },
    { x: 39.5, z: -88.6, yaw: -1.115, run: 11.4, width: 2.5, steps: 19 },
    { x: 76, z: -169.2, yaw: -1.172, run: 6.8, width: 13.4, steps: 12 },
  ],
  cut: 6, // m between the wing walls at the portal
  // rad the east mouth's south wall (its railing the mouth's only one, its stairs and their
  // wooden handrail with it) turns out, toward the south stand, going down: the cut widens
  // (photos, 2008 aerial: the line runs out toward the south building; the angle a guess).
  splay: (12 * Math.PI) / 180,
  // rad the east portal's top turns from the path's line: its railing runs diagonally from the
  // north office's corner on the path out to the south wall, then down it (2008 aerial, photos;
  // the aerial reads ~29°, blurred: a guess).
  skew: (25 * Math.PI) / 180,
  open: { height: 2.5, ahead: 0.8 }, // the skewed portal's dark opening: m tall, m in front of its face
  wall: { thickness: 0.3, color: 0xe6e3dc }, // white render
  portal: 0x15181c, // the tunnel's dark
  rail: { above: 1.0, end: 0.8, flat: 0.5, size: 0.055, color: 0xa9c9a4, posts: 2 }, // m above the wall top, at the bottom end, onto the path
  // The chain-link under each railing, solid: a face either side of it. `under`: m its top stops
  // short of the rail's — a board that close under the rail is on the rail, not in the fence.
  fence: { under: 0.2 },
  stairs: { width: 2, steps: 19, wood: 0x8a6a48 }, // south of the south wall; `wood`: the east one's far handrail
  pile: { above: 2.0, top: 0.6, face: 0.6, width: 0.5, taper: 0.25, offset: 0.35 }, // m above the path, flat top, rad face; centred `offset` out from the rail
  kiosk: { depth: 1.5, width: 2.4, height: 2.6, color: 0x7a5b46 }, // on the path's east half, behind each west pile; short of its edge, which is the cut's
  // The tow: the winch out west on the baseball field, the rope through the tunnel; the start on
  // the athletics field east, on the line of the south railing (the east mouth's only one). m/s
  // it tows to, m from the path.
  winch: { dz: -40, speed: 12.5 },
  start: { dz: 60 },
  // The second tunnel (OpenStreetMap, the user's account): from the field between stands B and C
  // west under the plaza, then south under it to the notch, its west portal facing the baseball
  // field. East mouth, OpenStreetMap's retaining walls: the cut 6.4 m wide at x 54.2, its walls
  // from the portal out `reach` m to the field, `low` m tall at the end, where the rows beside
  // them are. Railings on them: a guess, as the first tunnel's.
  tunnel2: { x: 54.2, cut: 6.4, reach: 12.1, low: 0.9 },
  // The notch: the bank's west face cut back to a retaining wall on the path's edge for x
  // 24.4–38.5 (OpenStreetMap), level ground in front, the tunnel's west portal its north end
  // (`portal`: z from–to), the plaza's retaining wall its west side; the big spruce in it.
  // Railings on the walls: guesses.
  notch: { x: 31.45, width: 14.1, portal: [-72, -79] },
  // The athletics field's office and storage building north of the east mouth, on the ground
  // with the bank against it, its back wall on the footpath's edge, against the north wing wall;
  // in front, stand A, concrete rows facing east over the field, a wooden bench on each. Its
  // footprint is OpenStreetMap's (way "building=service", 2 levels: 19.9 × 5.6 m, x 3.0–22.9 in
  // this frame, the 2018 city aerial agreeing); its height a guess for 2 storeys, its back half
  // buried by the bank. The rows run `stand.past` m on past its far end, in front of the aisle
  // down from the path (2018 aerial). South of the mouth only the stairs and their wooden
  // handrail are left (photos). dz of the building's centre: the back wall on the path's edge.
  field: {
    building: { dz: 4.8, width: 19.9, length: 5.6, height: 6, color: 0x8d8f8a },
    // 2008 and 2018 aerials: ~8 rows over ~7.3 m. Riser and front wall: guesses (24°, the back
    // row at 3.3 m). The ends are open: the rows step down to the ground.
    stand: { rows: 8, tread: 0.9, riser: 0.4, front: 0.5, past: 4.4, color: 0xa8a59d, top: 0xb7b4ac, bench: 0x8f6a45 },
  },
  // Stands B and C north of stand A: rows from the field's edge (`front`, z) back up to the wall
  // along the path (`back`: OpenStreetMap's walls), the back row level with the path, the front
  // one `low` m up; a plastic seat on every row, in sections of colour (2018 aerial: dark, white,
  // red; photos: yellow too, where unknown). The back wall stands `parapet` m over the path, a
  // coping on it; `walls`: its runs, x from–to (C's has a gap: a way in). C's north end is a
  // retaining wall at x ~100. B's booth at the top: a guess where.
  grandstand: {
    low: 0.5,
    tread: 0.9,
    parapet: { height: 1.0, thickness: 0.25, color: 0xc9c5bc },
    color: 0xa8a59d,
    top: 0xb7b4ac,
    sections: [
      { name: 'B', from: 27.6, to: 50.75, front: -55.2, back: -70, walls: [[25.9, 50.75]], seats: [[27.6, 38, 0x2b2b2b], [38, 45, 0xe6e6e0], [45, 50, 0xb3302c], [50, 50.75, 0xd9b42a]] },
      { name: 'C', from: 57.7, to: 99, front: -57.6, back: -70.7, walls: [[59.6, 76.9], [79.1, 95]], seats: [[57.7, 99, 0x6d6f72]] },
    ],
    booth: { x: 30, width: 2.4, depth: 1.8, height: 2.3, color: 0x8a6a48 },
  },
  // West of the path. The floodlight tower (OpenStreetMap "tower=lighting"; height a guess, its
  // lamps toward the field) and the spruces (2018 aerial; heights guesses), each solid to `solid`
  // m square at its foot.
  tower: { x: 19.6, z: -75.1, height: 30, base: 2.2, solid: 2.2 },
  trees: [
    { x: 30, z: -75.5, height: 17, solid: 2 },
    { x: 34.5, z: -86.5, height: 12, solid: 1.6 },
  ],
  // The ice hall, on the ground, the plaza against its south and east sides (OpenStreetMap
  // "Kouvolan jäähalli", 11 m): a rectangle, corners
  // rounded off at `corner` m, white; on its roof three raised bands along it (`ridge`: m up, m
  // across, x of each) and four guyed masts on the outer two (photos; z where along, guesses).
  // The entrance building against its south side (OpenStreetMap, 4 m).
  arena: {
    x0: 82.5, x1: 149.5, z0: -172.5, z1: -76.5, height: 11, corner: 10, color: 0xd8d6cf, roof: 0xe4e7e9,
    ridge: { height: 1.5, width: 4, x: [99.25, 116, 132.75], inset: 8 },
    masts: { z: [-105, -144], height: 14, stay: 14 },
  },
  annex: { x0: 64.5, x1: 82.5, z0: -139, z1: -108.6, height: 4, color: 0x4a4744, roof: 0xe4e7e9 },
  // Every roof's edge and every low wall's top is ridden: a coping on it, a box rail `width`
  // across, `proud` m over what it tops, stopping `inset` m short of a corner so each edge is its
  // own rail.
  coping: { width: 0.3, proud: 0.03, inset: 0.3, roof: 0x9ea3a6, ledge: 0xc4c0b6 },
  // Snow shovelled against walls (guesses, as a crew would build them). `bank`: against the
  // baseball field stand's back wall and the old baseball stand's east wall, a way into a wallride.
  drift: {
    bank: { height: 1.5, length: 4, taper: 1.5 },
  },
  // Context, all solid: the old baseball stand (west, south of the run-out). x, dz from the path, size.
  context: [{ name: 'baseball stand', x: -28, dz: -30, width: 26, length: 6, height: 5, color: 0x9a7b5c }],
  // The baseball field's stand below the plaza (2018 aerial; photos: yellow seats, an orange
  // railing along its top): two sections bending round the field, each its rows from the front
  // edge (`from` to `to`, x, z) back `depth` m, facing the field, a 1 m wall along the back with a
  // coping, the yard behind it at the field's level. Rows and their height: guesses (~0.8 m
  // treads, the back row ~4 m up).
  pesis: {
    tread: 0.8,
    low: 0.5,
    top: 4.1,
    parapet: 1.0,
    color: 0xa8a59d,
    roof: 0xb7b4ac,
    seat: 0xe8b923,
    rail: 0xd8642a,
    sections: [
      { from: [31.4, -135], to: [26.2, -123.2], depth: 10.6 },
      { from: [24.5, -121], to: [2.9, -101.4], depth: 12 },
    ],
  },
};

const b = SPOT.bank;
const half = SPOT.cut / 2;
const railX = half + SPOT.wall.thickness / 2;

/**
 * One mouth's parts: `side` +1 west (−Z), −1 east. `handrails`: which walls carry a railing down
 * them, with its fence: +1 the north, −1 the south. `splay`: rad the south and north walls turn
 * out from the axis going down, as the cut's sides do (the embankment's `splay`). `wood`: a
 * wooden handrail down the stairs' far side, with its fence. `skew`: m further down the bank the
 * south wall starts than the north (the cut's `skew`): the portal and its railing run diagonally
 * between them, and the south wall's railing carries on from it. `x`, `z`: the cut's middle and
 * the path's centre line; `cut`: m between the walls; `stairs`: the flight south of the south
 * wall; `reach`: m out from the portal the walls run, `low` m tall at their end; `portal`: the
 * portal's colour (a notch with no tunnel in it: its retaining wall's).
 */
type MouthOptions = {
  handrails?: (1 | -1)[];
  splay?: [number, number];
  wood?: boolean;
  skew?: number;
  x?: number;
  z?: number;
  cut?: number;
  stairs?: boolean;
  reach?: number;
  low?: number;
  portal?: number;
};
function mouth(side: 1 | -1, group: number, o: MouthOptions = {}): FeatureSpec[] {
  const { handrails = [1, -1], splay = [0, 0], wood = false, skew = 0, cut = SPOT.cut, stairs = true, reach = b.run, low = 0.02, portal = SPOT.portal } = o;
  const half = cut / 2;
  const railX = half + SPOT.wall.thickness / 2;
  const lowRail = low > 0.05 ? low + SPOT.rail.above : SPOT.rail.end; // the railing's foot over the wall's end
  const edge = SPOT.z - side * (b.top / 2); // the path's edge above the portal
  const parts: FeatureSpec[] = [];
  const r = SPOT.rail;
  const look = { size: r.size, color: r.color, posts: r.posts, fence: true };
  // A fence: two faces back to back on the railing's line, standing on the snow under it, so it
  // stops a rider from either side. `retaining`: a rider against one face is behind the other,
  // which must leave them alone. Not drawn: the railing's `look` draws the chain-link.
  const fence = (x: number, z: number, at: number, length: number, from: number, to: number): FeatureSpec[] =>
    ([1, -1] as const).map((face) => ({
      kind: 'panel' as const,
      cfg: { x, z, yaw: at, length, height: from - SPOT.fence.under, heightEnd: to - SPOT.fence.under, lean: 0, side: face, foot: 0, retaining: true, hidden: true },
      meta: { type: 'fence', group },
    }));
  // The portal railing's south end, where it meets the south wall's top (set below).
  let corner: [number, number] = [-railX, edge + side * 0.1];
  for (const j of [1, -1] as const) {
    // The wall's frame: from the portal's corner, its axis out of the cut and down the bank (along
    // −side·Z, turned out toward j·X by its splay), and `out` across it, behind its face.
    const turn = splay[j > 0 ? 1 : 0];
    const ax = j * Math.sin(turn);
    const az = -side * Math.cos(turn);
    const yaw = Math.atan2(ax, -az);
    const out = -az * j > 0 ? [-az, ax] : [az, -ax];
    const at = (u: number, off: number): [number, number] => [j * half + ax * u + (out[0] ?? 0) * off, edge + az * u + (out[1] ?? 0) * off];
    const length = reach / Math.cos(turn);
    // Where the wall starts: m along it, and its height there over the cut's floor.
    const u0 = j < 0 ? skew / Math.cos(turn) : 0;
    // The skewed cut's crest carries on flat to the south wall's start (the cut's `landing`).
    const top = b.height;
    if (j < 0 && skew > 0) corner = at(u0, SPOT.wall.thickness / 2);
    // Faces look into the cut, away from `out`: across is (cos yaw, sin yaw).
    const face: 1 | -1 = Math.cos(yaw) * -j > 0 ? 1 : -1;
    parts.push({
      kind: 'panel',
      // Its top just under the bank behind it, so a rider on the bank isn't taken for one inside
      // the wall; on the cut's floor, the ground (`ground`), whatever the bank just outside it is.
      cfg: { x: at(u0, 0)[0], z: at(u0, 0)[1], yaw, length: length - u0, height: top - 0.05, heightEnd: low, lean: 0, side: face, foot: 0, retaining: true, ground: true, color: SPOT.wall.color },
      meta: { type: 'wing wall', group },
    });
    const t = SPOT.wall.thickness;
    if (handrails.includes(j)) {
      const end = (reach - 0.2) / Math.cos(turn); // m along the wall to the railing's bottom end
      // From the path, flat, then down the wall; with a skewed portal, from the north end of the
      // portal's railing, diagonally over it, then down the wall: one railing.
      const [x0, z0] = u0 > 0 ? [railX, edge + side * 0.1] : at(-r.flat, t / 2);
      const [x1, z1] = at(u0, t / 2);
      const [x2, z2] = at(end, t / 2);
      const cfg: RailConfig = { points: [[x0, r.above, z0], [x1, r.above, z1], [x2, lowRail, z2]], look };
      parts.push({ kind: 'rail', cfg, meta: { type: 'handrail', group } });
      // Down the bank beside the wall, from its top end to the railing's bottom end.
      parts.push(...fence(x1, z1, yaw, end - u0, r.above, lowRail));
    }
    // South of the south wall, the stairs: from the wall's start, level with the crest, so with
    // a skewed portal from the landing, as many steps as fit the shorter flight.
    if (j < 0 && stairs) {
      const w = SPOT.stairs.width;
      const [sx, sz] = at(u0, t + w / 2);
      const steps = Math.round((SPOT.stairs.steps * (length - u0)) / length);
      parts.push({ kind: 'prop', cfg: { kind: 'stairs', x: sx, z: sz, yaw, width: w, run: length - u0, steps }, meta: { type: 'stairs', group } });
      if (wood) {
        const off = t + w - 0.1;
        const end = (b.run - 0.2) / Math.cos(turn);
        const [x1, z1] = at(u0, off);
        const [x2, z2] = at(end, off);
        const cfg: RailConfig = { points: [[x1, r.above, z1], [x2, r.end, z2]], look: { size: 0.07, color: SPOT.stairs.wood, posts: 3 } };
        parts.push({ kind: 'rail', cfg, meta: { type: 'stair handrail', group } }, ...fence(x1, z1, yaw, end - u0, r.above, r.end));
      }
      if (skew > 0) {
        // The landing and stairs stand over the bank beside them: a wall along their far side,
        // facing out, rising to `skew`·height/run over it at the stairs' head, back to 0 at the foot.
        const [ex0, ez0] = at(0, t + w);
        const [ex1, ez1] = at(u0, t + w);
        const peak = (b.height * skew) / b.run;
        const outer = { yaw, lean: 0, side: -face as 1 | -1, foot: 0, retaining: true, color: SPOT.wall.color };
        parts.push(
          { kind: 'panel', cfg: { x: ex0, z: ez0, length: u0, height: 0.02, heightEnd: peak, ...outer }, meta: { type: 'stairs wall', group } },
          { kind: 'panel', cfg: { x: ex1, z: ez1, length: length - u0, height: peak, heightEnd: 0.02, ...outer }, meta: { type: 'stairs wall', group } },
        );
      }
    }
  }
  // The portal: from the south wall's start to the north's, falling with the bank's face when skewed.
  // The portal: from the south wall's start to the north's, the crest flat in front of it when
  // skewed. Skewed, its face is white and the tunnel's opening a dark face `open.height` m tall,
  // `open.ahead` m in front between the walls: the snow mesh steps along a diagonal edge, in
  // teeth either side of it, which only white hides.
  // The south corner: where the south wall starts, `skew` m down the bank, turned out by its splay.
  const [qx, pz] = [-half - skew * Math.tan(splay[0]), edge - side * skew];
  const [px, pd] = [half - qx, edge - pz]; // south corner to north, along the face
  const yaw = Math.atan2(px, -pd);
  const face: 1 | -1 = side > 0 ? -1 : 1;
  const len = Math.hypot(px, pd);
  const [hs, hn] = [b.height - 0.05, b.height - 0.05];
  const wall = { lean: 0, side: face, foot: 0, retaining: true, ground: true };
  parts.push({ kind: 'panel', cfg: { x: qx, z: pz, yaw, length: len, height: hs, heightEnd: hn, ...wall, color: skew > 0 ? SPOT.wall.color : portal }, meta: { type: 'portal', group } });
  if (skew > 0) {
    // The face's line moved `ahead` into the cut, cut off by the north wall (x = half) and the south
    // wall (from the south corner along its axis, turned out by its splay).
    const o = SPOT.open.ahead * face;
    const [ox, oz] = [qx + o * Math.cos(yaw), pz + o * Math.sin(yaw)];
    const [ux, uz] = [px / len, pd / len];
    const tn = (half - ox) / ux;
    const turn = splay[0];
    const [wx, wz] = [-Math.sin(turn), -side * Math.cos(turn)]; // the south wall's axis, down the bank
    // ox + ux·t = qx + wx·s, oz + uz·t = pz + wz·s: t where the line meets the wall.
    const ts = ((qx - ox) * wz - (pz - oz) * wx) / (ux * wz - uz * wx);
    const [sx, sz] = [ox + ux * ts, oz + uz * ts];
    parts.push({ kind: 'panel', cfg: { x: sx, z: sz, yaw, length: tn - ts, height: SPOT.open.height, ...wall, color: SPOT.portal }, meta: { type: 'tunnel', group } });
  }
  // Over the portal: where the crowd stands. Flat along the path; skewed, diagonally down to the
  // south wall, part of its railing when it has one.
  const [cx, cz] = corner;
  const [nx, nz] = [railX, edge + side * 0.1];
  if (skew === 0 || !handrails.includes(-1)) parts.push({ kind: 'rail', cfg: { points: [[cx, r.above, cz], [nx, r.above, nz]], look }, meta: { type: 'railing', group } });
  parts.push(...fence(cx, cz, Math.atan2(nx - cx, cz - nz), Math.hypot(nx - cx, nz - cz), r.above, r.above));
  return shift(parts, o.x ?? 0, (o.z ?? SPOT.z) - SPOT.z);
}

/** Moves features `dx`, `dz`: each built round the first tunnel, placed elsewhere. */
function shift(parts: FeatureSpec[], dx: number, dz: number): FeatureSpec[] {
  if (dx === 0 && dz === 0) return parts;
  for (const p of parts) {
    if (p.kind === 'panel' || p.kind === 'prop' || p.kind === 'block') {
      p.cfg.x += dx;
      p.cfg.z += dz;
    } else if (p.kind === 'rail') {
      for (const q of p.cfg.points) {
        q[0] += dx;
        q[2] += dz;
      }
    }
  }
  return parts;
}

/**
 * A coping along a roof's edges: four box rails, one per edge, `ground`: measured from the ground
 * (a building) or from the snow it stands on (a kiosk on the path).
 */
function roofEdges(b: BlockConfig, group: number, ground: boolean): FeatureSpec[] {
  const cp = SPOT.coping;
  const sn = Math.sin(b.yaw);
  const cs = Math.cos(b.yaw);
  const y = b.height + cp.proud;
  // Over the wall's top: half the wall's thickness in from its face.
  const hl = b.length / 2 - 0.075;
  const hw = b.width / 2 - 0.075;
  const at = (along: number, across: number): [number, number, number] => [b.x + along * sn + across * cs, y, b.z - along * cs + across * sn];
  const look = { color: cp.roof, coping: true };
  const rail = (a: [number, number, number], c: [number, number, number]): FeatureSpec => ({
    kind: 'rail',
    cfg: { points: [a, c], width: cp.width, ground, look },
    meta: { type: 'roof edge', group },
  });
  return [
    rail(at(-hl + cp.inset, hw), at(hl - cp.inset, hw)),
    rail(at(-hl + cp.inset, -hw), at(hl - cp.inset, -hw)),
    rail(at(hl, -hw + cp.inset), at(hl, hw - cp.inset)),
    rail(at(-hl, -hw + cp.inset), at(-hl, hw - cp.inset)),
  ];
}

/**
 * The field's office building at `x` and its stand in front of it: concrete rows, each a block
 * from its front edge back to the office, its faces only the riser over the row in front
 * (`foot`) and ridden on from behind (`retaining`), open at both ends. Every wall stands on the
 * ground (`ground`), not on the bank beside it.
 */
function fieldStand(x: number, group: number, away: 1 | -1): FeatureSpec[] {
  const bd = SPOT.field.building;
  const st = SPOT.field.stand;
  const depth = st.rows * st.tread;
  const rear = SPOT.z + bd.dz + bd.length / 2; // the office's front wall, the rows' back
  const front = rear + depth; // the front row's edge, toward the field
  // The rows: the office's length and `past` more on its end away from the tunnel.
  const rx = x + (away * st.past) / 2;
  const lo = rx - (bd.width + st.past) / 2;
  const hi = rx + (bd.width + st.past) / 2;
  const office: BlockConfig = { x, z: SPOT.z + bd.dz, yaw: 0, length: bd.length, width: bd.width, height: bd.height, ground: true, color: bd.color };
  const cp = SPOT.coping;
  const out: FeatureSpec[] = [{ kind: 'block', cfg: office, meta: { type: 'field office', group } }, ...roofEdges(office, group, true)];
  // The rows: row k's top `front + k·riser` m up, from its edge back to the office.
  const rowTop = (k: number): number => st.front + k * st.riser;
  for (let k = 0; k < st.rows; k++) {
    const edge = front - k * st.tread;
    const row: BlockConfig = { x: rx, z: (edge + rear) / 2, yaw: 0, length: edge - rear, width: bd.width + st.past, height: rowTop(k), ...(k > 0 ? { foot: rowTop(k - 1) } : {}), ground: true, retaining: true, color: st.color, roof: st.top };
    out.push({ kind: 'block', cfg: row, meta: { type: 'stand row', group } });
  }
  // Ledges along the rows' edges: the front wall's, concrete, and a wooden bench on every row behind
  // it. The stand's ends are open (photos): the rows step down to the ground at each end.
  for (let k = 0; k < st.rows; k++) {
    const y = rowTop(k) + cp.proud;
    const z = front - k * st.tread - 0.15;
    const look = { color: k === 0 ? cp.ledge : st.bench, coping: true };
    const type = k === 0 ? 'stand ledge' : 'bench';
    out.push({ kind: 'rail', cfg: { points: [[lo + cp.inset, y, z], [hi - cp.inset, y, z]], width: cp.width, ground: true, look }, meta: { type, group } });
  }
  return out;
}

/**
 * A wall from (ax, az) to (bx, bz), `from` m tall at its start falling to `to`, on the ground, its
 * face toward (tx, tz): a retaining wall, the ground behind it at its top.
 */
function wallFrom(ax: number, az: number, bx: number, bz: number, from: number, to: number, tx: number, tz: number, color: number, type: string, group: number): FeatureSpec {
  const yaw = Math.atan2(bx - ax, az - bz); // its axis (sin yaw, −cos yaw) along it
  const side: 1 | -1 = Math.cos(yaw) * (tx - ax) + Math.sin(yaw) * (tz - az) > 0 ? 1 : -1;
  return { kind: 'panel', cfg: { x: ax, z: az, yaw, length: Math.hypot(bx - ax, bz - az), height: from, heightEnd: to, lean: 0, side, foot: 0, retaining: true, ground: true, color }, meta: { type, group } };
}

/**
 * A street railing through `points` (x, y over the ground, z) and the fence under it: two hidden
 * faces back to back on each run, `over` m tall over what they stand on.
 */
function railing(points: [number, number, number][], over: number, group: number): FeatureSpec[] {
  const r = SPOT.rail;
  const out: FeatureSpec[] = [{ kind: 'rail', cfg: { points, ground: true, look: { size: r.size, color: r.color, posts: r.posts, fence: true } }, meta: { type: 'railing', group } }];
  for (let i = 1; i < points.length; i++) {
    const [ax, , az] = points[i - 1] ?? [0, 0, 0];
    const [bx, , bz] = points[i] ?? [0, 0, 0];
    for (const face of [1, -1] as const) {
      out.push({ kind: 'panel', cfg: { x: ax, z: az, yaw: Math.atan2(bx - ax, az - bz), length: Math.hypot(bx - ax, bz - az), height: over - SPOT.fence.under, lean: 0, side: face, foot: 0, retaining: true, hidden: true }, meta: { type: 'fence', group } });
    }
  }
  return out;
}

/**
 * The notch (bank 1's cut, SPOT.notch): the path's retaining wall along its east side, the bank's
 * end wall at its south end falling with the face, the second tunnel's west portal at its north
 * end, dark below and white over it, and the plaza's retaining wall along its west side; a
 * railing along every top.
 */
function notch(group: number): FeatureSpec[] {
  const n = SPOT.notch;
  const H = b.height - 0.05;
  const r = SPOT.rail;
  const white = SPOT.wall.color;
  const south = n.x - n.width / 2;
  const north = n.x + n.width / 2;
  const edge = SPOT.z - b.top / 2; // the path's west edge
  const foot = edge - b.run;
  const [p0, p1] = n.portal;
  const plaza = SPOT.plaza.points;
  const west: [number, number][] = [[north, p1], plaza[2] ?? [0, 0], plaza[3] ?? [0, 0]]; // along the plaza's sheer edge
  const out: FeatureSpec[] = [
    wallFrom(south, edge, north, edge, H, H, south + 1, edge - 1, white, 'retaining wall', group),
    wallFrom(south, edge, south, foot, H, 0.02, south + 1, edge - 3, white, 'wing wall', group),
    wallFrom(north, p0, north, p1, H, H, north - 1, (p0 + p1) / 2, white, 'portal', group),
    wallFrom(north - SPOT.open.ahead, p0 - 0.4, north - SPOT.open.ahead, p1 + 0.4, SPOT.open.height, SPOT.open.height, north - 1, (p0 + p1) / 2, SPOT.portal, 'tunnel', group),
  ];
  // The plaza's wall stands `teeth` m out from its edge, into the notch: the snow mesh steps along
  // a diagonal sheer edge, in teeth out to a cell from it, which the wall hides.
  const teeth = 0.5;
  for (let i = 1; i < west.length; i++) {
    const [ax, az] = west[i - 1] ?? [0, 0];
    const [bx, bz] = west[i] ?? [0, 0];
    const l = Math.hypot(bx - ax, bz - az);
    const [ux, uz] = [((bz - az) / l) * teeth, (-(bx - ax) / l) * teeth]; // out of the plaza
    out.push(wallFrom(ax + ux, az + uz, bx + ux, bz + uz, H, H, n.x, edge - 3, white, 'retaining wall', group));
  }
  // Past the sheer edge's end the plaza's face falls toward the baseball field: the wall carries on
  // down beside it (OpenStreetMap), square to the face, falling with it.
  {
    const [dx, dz] = plaza[3] ?? [0, 0];
    const [ex, ez] = plaza[4] ?? [0, 0];
    const run = SPOT.plaza.runs[3] ?? 0;
    const l = Math.hypot(ex - dx, ez - dz);
    const [wx, wz] = [dx + ((ez - dz) / l) * run, dz - ((ex - dx) / l) * run]; // the face's foot, square out from its corner
    const m = Math.hypot(wx - dx, wz - dz);
    const [ux, uz] = [((wz - dz) / m) * teeth, (-(wx - dx) / m) * teeth];
    out.push(wallFrom(dx + ux, dz + uz, wx + ux, wz + uz, H, 0.02, n.x, edge - 3, white, 'wing wall', group));
  }
  const top = b.height + r.above;
  // Along the path's edge, then down the bank's end wall; over the portal and along the plaza's wall.
  out.push(...railing([[north, top, edge + 0.15], [south - 0.15, top, edge + 0.15], [south - 0.15, r.end, foot + 0.2]], r.above, group));
  out.push(...railing([[north + 0.15, top, p0], [north + 0.15, top, p1 - 0.15], [(plaza[2]?.[0] ?? 0) + 0.1, top, (plaza[2]?.[1] ?? 0) - 0.15], [(plaza[3]?.[0] ?? 0) + 0.1, top, (plaza[3]?.[1] ?? 0) - 0.15]], r.above, group));
  return out;
}

/**
 * The walkway and the tunnel to the hall's front door (SPOT.ramp): the walkway's floor a sliver of
 * plaza at its head whose face falls its length to the street; walls beside its head, banks
 * beside the rest; a flight up the deck's bank; the handrail along its top; the deck's front with
 * the tunnel's dark mouth; door A on the hall's corner. Walls on a diagonal edge stand `teeth` m
 * out, as the notch's.
 */
function frontDoor(group: number): FeatureSpec[] {
  const r = SPOT.ramp;
  const H = b.height;
  const teeth = 0.5;
  const pts = SPOT.plaza.points;
  const [ix, iz] = pts[8] ?? [0, 0];
  const [ax, az] = pts[9] ?? [0, 0]; // the head's end on the stairs' side
  const [bx, bz] = pts[10] ?? [0, 0]; // on the deck's
  const [dx, dz] = pts[11] ?? [0, 0]; // the deck's front's end, on the hall's corner
  const l = Math.hypot(ax - ix, az - iz);
  const [ux, uz] = [(ax - ix) / l, (az - iz) / l]; // down the ramp, along the crest
  const w = Math.hypot(bx - ax, bz - az);
  const [vx, vz] = [(bx - ax) / w, (bz - az) / w]; // across it, toward the deck
  const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
  const at = (px: number, pz: number): [number, number] => [px - mx, pz - mz];
  const floor: FeatureSpec = {
    kind: 'shape',
    cfg: { kind: 'plateau', x: mx, z: mz, yaw: 0, height: H, points: [at(ax, az), at(bx, bz), at(bx + ux * 0.5, bz + uz * 0.5), at(ax + ux * 0.5, az + uz * 0.5)], runs: [0, 0, r.length - 0.5, 0] },
    meta: { type: 'ramp', group },
  };
  const L = r.length;
  const white = SPOT.wall.color;
  // The walkway's floor `d` m down from its head; a point `d` m down it and `k` m across from
  // its deck-side edge, toward the car park.
  const floorAt = (d: number): number => H * Math.max(0, Math.min(1, 1 - (d - 0.5) / (L - 0.5)));
  const along = (d: number, k: number): [number, number] => [bx + ux * d + vx * k, bz + uz * d + vz * k];
  const fall = (d0: number, k0: number, d1: number, k1: number, t: [number, number]): FeatureSpec => {
    const [x0, z0] = along(d0, k0);
    const [x1, z1] = along(d1, k1);
    return wallFrom(x0, z0, x1, z1, Math.max(0.02, floorAt(d0) - 0.05), Math.max(0.02, floorAt(d1) - 0.05), t[0], t[1], white, 'ramp wall', group);
  };
  // A bank beside the walkway: a metre-long sliver at its edge at the floor's height there, falling
  // `bank` m out; one a metre from `d0` to `d1`. `side` 1 the deck's, −1 the stairs'.
  const bank = (side: 1 | -1, d0: number, d1: number): FeatureSpec[] => {
    const out: FeatureSpec[] = [];
    const k = side > 0 ? 0 : -w;
    for (let d = d0; d < d1 - 0.01; d += 1) {
      const e = Math.min(d + 1, d1);
      const pts: [number, number][] = side > 0 ? [along(d, k), along(e, k), along(e, k + 0.3), along(d, k + 0.3)] : [along(d, k), along(d, k - 0.3), along(e, k - 0.3), along(e, k)];
      const [cx, cz] = along((d + e) / 2, k + side * 0.15); // its own origin, so the terrain's extent scan starts on it
      out.push({ kind: 'shape', cfg: { kind: 'plateau', x: cx, z: cz, yaw: 0, height: floorAt((d + e) / 2), points: pts.map(([x, z]): [number, number] => [x - cx, z - cz]), runs: side > 0 ? [0, 0, r.bank - 0.3, 0] : [0, r.bank - 0.3, 0, 0] }, meta: { type: 'bank', group } });
    }
    return out;
  };
  const deckSide = fall(0, teeth, r.wall, teeth, along(r.wall / 2, 5));
  const stairSide = fall(0, -w - teeth, r.stairs, -w - teeth, along(r.stairs / 2, -w - 5));
  const banks = [...bank(1, r.wall, L), ...bank(-1, r.stairs, L)];
  const st = r.steps;
  const [tx0, tz0] = along(st.at, 0.3);
  const flight: FeatureSpec = { kind: 'prop', cfg: { kind: 'stairs', x: tx0, z: tz0, yaw: Math.atan2(vx, -vz), width: st.width, run: r.bank - 0.3, steps: st.count }, meta: { type: 'stairs', group } };
  // The deck's front, white, the tunnel's mouth dark `open.ahead` m out from its edge.
  const f = Math.hypot(dx - bx, dz - bz);
  const [fx, fz] = [(dx - bx) / f, (dz - bz) / f];
  const [ox, oz] = [-fz, fx]; // square to the front
  const sign = ox * ux + oz * uz > 0 ? 1 : -1; // out: the side the ramp runs down to, the car park's
  const out = (k: number): [number, number] => [ox * sign * k, oz * sign * k];
  const [tx, tz] = out(teeth);
  const front = wallFrom(bx + tx, bz + tz, dx + tx, dz + tz, H - 0.05, H - 0.05, bx + tx * 10, bz + tz * 10, white, 'tunnel deck', group);
  const [kx, kz] = out(SPOT.open.ahead);
  const half = r.mouth.width / 2;
  const [cx, cz] = [(bx + dx) / 2 + kx, (bz + dz) / 2 + kz];
  const mouth = wallFrom(cx - fx * half, cz - fz * half, cx + fx * half, cz + fz * half, r.mouth.height, r.mouth.height, cx + kx * 10, cz + kz * 10, SPOT.portal, 'tunnel', group);
  // The handrail (the user's photos; Street View): from the deck's ledge corner, level with the
  // plaza, up to 0.9 m over the walkway 4 m down, then along the bank's top 0.9 m over it to the
  // roundabout. Open where the flight comes up: it is the way onto the walkway.
  const top4 = floorAt(4) + 0.9;
  const railY = (d: number): number => (d <= 4 ? H + 0.05 + ((top4 - H - 0.05) * d) / 4 : floorAt(d) + 0.9);
  const railAt = (d: number, k: number): [number, number, number] => {
    const [x, z] = along(d, k);
    return [x, railY(d), z];
  };
  const look = { size: 0.05, color: r.rail, posts: 2.5 };
  const sd = st.at - st.width / 2 + 0.05; // the flight's deck-side edge
  const railTop: FeatureSpec = { kind: 'rail', cfg: { points: [railAt(0, 0.1), railAt(sd, 0.1)], ground: true, look }, meta: { type: 'handrail', group } };
  const railOn: FeatureSpec = { kind: 'rail', cfg: { points: [railAt(st.at + st.width / 2, 0.1), railAt(L, 0.1), railAt(L + 0.3, 0.1)], ground: true, look }, meta: { type: 'handrail', group } };
  // The flight's handrail (Street View), on its side toward the deck: turning down from the top
  // one's end, 0.9 m over the steps, to the car park.
  const [sx1, sz1] = along(sd, r.bank + 0.3);
  const stairRail: FeatureSpec = { kind: 'rail', cfg: { points: [railAt(sd, 0.1), [sx1, 0.9, sz1]], ground: true, look }, meta: { type: 'handrail', group } };
  // Door A on the hall's corner past the deck, facing out of it, on the ground.
  const d = r.door;
  const [ex, ez] = [Math.SQRT1_2, -Math.SQRT1_2]; // along the corner
  const o = 0.06;
  const door = wallFrom(d.x - (ex * d.width) / 2 - Math.SQRT1_2 * o, d.z - (ez * d.width) / 2 - Math.SQRT1_2 * o, d.x + (ex * d.width) / 2 - Math.SQRT1_2 * o, d.z + (ez * d.width) / 2 - Math.SQRT1_2 * o, d.height, d.height, d.x - 5, d.z - 5, d.color, 'door', group);
  return [floor, deckSide, stairSide, ...banks, flight, front, mouth, railTop, railOn, stairRail, door];
}

/**
 * A grandstand section north of stand A: rows from the field's edge back to the wall along the
 * path, as stand A's, a seat along each row behind the front one's ledge; its back wall, a coping
 * on it.
 */
function grandstand(sec: (typeof SPOT.grandstand.sections)[number], group: number): FeatureSpec[] {
  const g = SPOT.grandstand;
  const cp = SPOT.coping;
  const rows = Math.round((sec.front - sec.back) / g.tread);
  const tread = (sec.front - sec.back) / rows;
  const riser = (b.height - g.low) / (rows - 1); // the back row level with the path
  const rowTop = (k: number): number => g.low + k * riser;
  const x = (sec.from + sec.to) / 2;
  const width = sec.to - sec.from;
  const out: FeatureSpec[] = [];
  for (let k = 0; k < rows; k++) {
    const edge = sec.front - k * tread;
    const row: BlockConfig = { x, z: (edge + sec.back) / 2, yaw: 0, length: edge - sec.back, width, height: rowTop(k), ...(k > 0 ? { foot: rowTop(k - 1) } : {}), ground: true, retaining: true, color: g.color, roof: g.top };
    out.push({ kind: 'block', cfg: row, meta: { type: `stand ${sec.name} row`, group } });
    const y = rowTop(k) + cp.proud;
    const z = edge - 0.15;
    const spans: [number, number, number][] = k === 0 ? [[sec.from, sec.to, cp.ledge]] : (sec.seats as [number, number, number][]);
    for (const [x0, x1, color] of spans) {
      const cfg: RailConfig = { points: [[x0 + cp.inset, y, z], [x1 - cp.inset, y, z]], width: cp.width, ground: true, look: { color, coping: true } };
      out.push({ kind: 'rail', cfg, meta: { type: k === 0 ? 'stand ledge' : 'seats', group } });
    }
  }
  // The back wall, on the back row's edge, `parapet.height` over the path.
  const pp = g.parapet;
  const top = b.height + pp.height;
  for (const [x0, x1] of sec.walls as [number, number][]) {
    const wall: BlockConfig = { x: (x0 + x1) / 2, z: sec.back + pp.thickness / 2, yaw: 0, length: pp.thickness, width: x1 - x0, height: top, ground: true, color: pp.color };
    const cfg: RailConfig = { points: [[x0 + cp.inset, top + cp.proud, wall.z], [x1 - cp.inset, top + cp.proud, wall.z]], width: cp.width, ground: true, look: { color: cp.ledge, coping: true } };
    out.push({ kind: 'block', cfg: wall, meta: { type: 'stand wall', group } }, { kind: 'rail', cfg, meta: { type: 'wall coping', group } });
  }
  return out;
}

/**
 * A section of the baseball field's stand (SPOT.pesis): rows along its front edge, each a block
 * from its edge back to the wall, turned to the edge's line; a seat along each row behind the
 * front one's ledge; the back wall over the top row, a coping on it.
 */
function pesisStand(sec: (typeof SPOT.pesis.sections)[number], group: number): FeatureSpec[] {
  const g = SPOT.pesis;
  const cp = SPOT.coping;
  const [ax, az] = sec.from;
  const [bx, bz] = sec.to;
  const length = Math.hypot(bx - ax, bz - az);
  const [ux, uz] = [(bx - ax) / length, (bz - az) / length]; // along the front
  // Back, away from the field: the side of the front line away from the field's middle (SW).
  let [nx, nz] = [uz, -ux];
  if (nx * (-30 - ax) + nz * (-170 - az) > 0) [nx, nz] = [-nx, -nz];
  const yaw = Math.atan2(nx, -nz); // a row's axis (sin yaw, −cos yaw) back, its width along the front
  const rows = Math.round(sec.depth / g.tread);
  const tread = sec.depth / rows;
  const riser = (g.top - g.low) / (rows - 1);
  const rowTop = (k: number): number => g.low + k * riser;
  const at = (along: number, back: number): [number, number] => [ax + ux * along + nx * back, az + uz * along + nz * back];
  const out: FeatureSpec[] = [];
  for (let k = 0; k < rows; k++) {
    const edge = k * tread;
    const [cx, cz] = at(length / 2, (edge + sec.depth) / 2);
    const row: BlockConfig = { x: cx, z: cz, yaw, length: sec.depth - edge, width: length, height: rowTop(k), ...(k > 0 ? { foot: rowTop(k - 1) } : {}), ground: true, retaining: true, color: g.color, roof: g.roof };
    out.push({ kind: 'block', cfg: row, meta: { type: 'baseball stand row', group } });
    const y = rowTop(k) + cp.proud;
    const [x0, z0] = at(cp.inset, edge + 0.15);
    const [x1, z1] = at(length - cp.inset, edge + 0.15);
    const color = k === 0 ? cp.ledge : g.seat;
    out.push({ kind: 'rail', cfg: { points: [[x0, y, z0], [x1, y, z1]], width: cp.width, ground: true, look: { color, coping: true } }, meta: { type: k === 0 ? 'stand ledge' : 'seats', group } });
  }
  const th = SPOT.grandstand.parapet.thickness;
  const h = g.top + g.parapet;
  const [wx, wz] = at(length / 2, sec.depth - th / 2);
  const wall: BlockConfig = { x: wx, z: wz, yaw, length: th, width: length, height: h, ground: true, color: SPOT.grandstand.parapet.color };
  const [cx0, cz0] = at(cp.inset, sec.depth - th / 2);
  const [cx1, cz1] = at(length - cp.inset, sec.depth - th / 2);
  out.push(
    { kind: 'block', cfg: wall, meta: { type: 'stand wall', group } },
    { kind: 'rail', cfg: { points: [[cx0, h + cp.proud, cz0], [cx1, h + cp.proud, cz1]], width: cp.width, ground: true, look: { color: g.rail, coping: true } }, meta: { type: 'wall coping', group } },
  );
  // Snow banked against the back wall's outside, along its middle: a way into a wallride.
  const bk = SPOT.drift.bank;
  const [dx, dz] = at(length / 2, sec.depth);
  out.push({ kind: 'shape', cfg: { kind: 'drift', x: dx, z: dz, yaw, height: bk.height, length: bk.length, width: length - 6, taper: bk.taper, form: 'bank' }, meta: { type: 'wall drift', group } });
  return out;
}

/** A square `size` m across at (x, z), solid to `height` m and not drawn: what is solid of a prop. */
function post(x: number, z: number, size: number, height: number, type: string, group: number): FeatureSpec[] {
  return blockFaces({ x, z, yaw: 0, length: size, width: size, height }).map((cfg) => ({ kind: 'panel' as const, cfg: { ...cfg, hidden: true }, meta: { type, group } }));
}

/** A box from x0..x1, z0..z1, standing on the ground. */
function box(x0: number, x1: number, z0: number, z1: number, height: number, color: number, roof?: number): BlockConfig {
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, yaw: 0, length: z1 - z0, width: x1 - x0, height, ground: true, color, ...(roof !== undefined ? { roof } : {}) };
}

/** The ice hall: two crossed boxes and a box turned 45° in each corner, rounding it off. */
function arena(group: number): FeatureSpec[] {
  const a = SPOT.arena;
  const c = a.corner;
  const h = a.height;
  const blocks = [box(a.x0, a.x1, a.z0 + c, a.z1 - c, h, a.color, a.roof), box(a.x0 + c, a.x1 - c, a.z0, a.z1, h, a.color, a.roof)];
  // Each corner's box centred on the crossed boxes' inner corner, its face c/√2 out: the chamfer.
  for (const x of [a.x0 + c, a.x1 - c]) {
    for (const z of [a.z0 + c, a.z1 - c]) blocks.push({ x, z, yaw: Math.PI / 4, length: c * Math.SQRT2, width: c * Math.SQRT2, height: h, ground: true, color: a.color, roof: a.roof });
  }
  const r = a.ridge;
  for (const x of r.x) blocks.push(box(x - r.width / 2, x + r.width / 2, a.z0 + r.inset, a.z1 - r.inset, h + r.height, a.color, a.roof));
  const n = SPOT.annex;
  const out: FeatureSpec[] = [...blocks.map((cfg) => ({ kind: 'block' as const, cfg, meta: { type: 'ice hall', group } })), { kind: 'block', cfg: box(n.x0, n.x1, n.z0, n.z1, b.height + n.height, n.color, n.roof), meta: { type: 'ice hall annex', group } }];
  const m = a.masts;
  for (const x of [r.x[0] ?? 0, r.x[r.x.length - 1] ?? 0]) {
    for (const z of m.z) out.push({ kind: 'prop', cfg: { kind: 'mast', x, z, yaw: 0, height: m.height, stay: m.stay, on: h + r.height }, meta: { type: 'mast', group } });
  }
  return out;
}

/** West of the path: the floodlight tower, the spruces, the stairs. */
function scenery(): FeatureSpec[] {
  const out: FeatureSpec[] = [];
  const t = SPOT.tower;
  // Lamps toward the field: the axis +Z.
  out.push({ kind: 'prop', cfg: { kind: 'tower', x: t.x, z: t.z, yaw: Math.PI, height: t.height, base: t.base }, meta: { type: 'floodlight tower', group: 18 } }, ...post(t.x, t.z, t.solid, t.height, 'floodlight tower', 18));
  for (const tr of SPOT.trees) {
    out.push({ kind: 'prop', cfg: { kind: 'tree', x: tr.x, z: tr.z, yaw: 0, height: tr.height }, meta: { type: 'spruce', group: 19 } }, ...post(tr.x, tr.z, tr.solid, tr.height * 0.4, 'spruce', 19));
  }
  for (const f of SPOT.flights) out.push({ kind: 'prop', cfg: { kind: 'stairs', ...f }, meta: { type: 'stairs', group: 17 } });
  return out;
}

/** The snow pile at the top of a west railing, against its kiosk: ride down it straight onto the rail. */
function dropIn(x: number, group: number): FeatureSpec[] {
  const p = SPOT.pile;
  const k = SPOT.kiosk;
  const front = SPOT.z + 0.4; // the kiosk's front, on the path's east half
  const out = Math.sign(x) * (railX + p.offset);
  const kiosk: BlockConfig = { x: out, z: front + k.depth / 2, yaw: 0, length: k.depth, width: k.width, height: k.height, color: k.color };
  return [
    {
      kind: 'shape',
      // Heights merge by max from the ground, so the pile is measured from there: the path plus its own.
      cfg: { kind: 'shelf', x: out, z: front, yaw: 0, height: b.height + p.above, rise: 0.05, top: p.top, face: p.face, width: p.width, taper: p.taper },
      meta: { type: 'snow pile', group },
    },
    { kind: 'block', cfg: kiosk, meta: { type: 'kiosk', group } },
    ...roofEdges(kiosk, group, false),
  ];
}

function spot(name: string, drop: boolean): Layout {
  const features: FeatureSpec[] = [];
  features.push({
    kind: 'shape',
    cfg: {
      kind: 'embankment', x: b.x, z: SPOT.z, yaw: 0, height: b.height, top: b.top, run: b.run, length: b.length, taper: b.taper,
      cuts: [
        { side: 1, at: -b.x, width: SPOT.cut },
        { side: -1, at: -b.x, width: SPOT.cut, splay: [SPOT.splay, 0], skew: SPOT.cut * Math.tan(SPOT.skew), landing: SPOT.wall.thickness + SPOT.stairs.width },
        { side: 1, at: SPOT.notch.x - b.x, width: SPOT.notch.width },
      ],
    },
    meta: { type: 'embankment', group: 1 },
  });
  const nb = SPOT.north;
  const t2 = SPOT.tunnel2;
  features.push({
    kind: 'shape',
    cfg: { kind: 'embankment', x: nb.x, z: nb.z, yaw: 0, height: b.height, top: b.top, run: b.run, length: nb.length, taper: nb.taper, cuts: [{ side: -1, at: t2.x - nb.x, width: t2.cut }] },
    meta: { type: 'embankment', group: 12 },
  });
  features.push(...mouth(1, 1));
  // The east mouth: the same, its railings ridden up from the field on a tow. Not with the piles,
  // whose kiosks stand where the east railings top out.
  // One railing, the south, angled out; the stairs' wooden handrail on their far side.
  features.push(...mouth(-1, 1, { handrails: drop ? [] : [-1], splay: [SPOT.splay, 0], wood: true, skew: SPOT.cut * Math.tan(SPOT.skew) }));
  if (drop) features.push(...dropIn(railX, 2), ...dropIn(-railX, 3));
  // The plaza, the second tunnel's east mouth, the notch with its west portal.
  const pz = SPOT.plaza;
  const [ox, oz] = [100, -135];
  features.push(
    { kind: 'shape', cfg: { kind: 'plateau', x: ox, z: oz, yaw: 0, height: b.height, points: pz.points.map(([x, z]) => [x - ox, z - oz] as [number, number]), runs: pz.runs }, meta: { type: 'plaza', group: 13 } },
    ...mouth(-1, 12, { x: t2.x, z: nb.z, cut: t2.cut, stairs: false, reach: t2.reach, low: t2.low }),
    ...notch(13),
    ...frontDoor(16),
  );
  // Stand A's south end on the north wing wall's back; B and C on north of it.
  const north = half + SPOT.wall.thickness + SPOT.field.building.width / 2;
  features.push(...fieldStand(north, 8, 1));
  SPOT.grandstand.sections.forEach((sec, i) => features.push(...grandstand(sec, 14 + i)));
  const bo = SPOT.grandstand.booth;
  const sb = SPOT.grandstand.sections[0];
  if (sb) {
    const z0 = sb.back + SPOT.grandstand.parapet.thickness;
    features.push({ kind: 'block', cfg: box(bo.x - bo.width / 2, bo.x + bo.width / 2, z0, z0 + bo.depth, b.height + bo.height, bo.color), meta: { type: 'booth', group: 14 } });
  }
  features.push(...scenery(), ...arena(16));
  SPOT.context.forEach((c, i) => {
    const block: BlockConfig = { x: c.x, z: SPOT.z + c.dz, yaw: 0, length: c.length, width: c.width, height: c.height, ground: true, color: c.color };
    features.push({ kind: 'block', cfg: block, meta: { type: c.name, group: 10 + i } }, ...roofEdges(block, 10 + i, true));
  });
  // The baseball field's stand; a bank to wallride against the old baseball stand's east wall (+Z).
  SPOT.pesis.sections.forEach((sec) => features.push(...pesisStand(sec, 11)));
  const bk = SPOT.drift.bank;
  const stand = SPOT.context[0];
  if (stand) {
    features.push({ kind: 'shape', cfg: { kind: 'drift', x: stand.x, z: SPOT.z + stand.dz + stand.length / 2, yaw: Math.PI, height: bk.height, length: bk.length, width: stand.width - 8, taper: bk.taper, form: 'bank' }, meta: { type: 'wall drift', group: 10 } });
  }
  // Drop-in: on the north pile's flat top, facing west down it. Tow: out on the field, facing the tunnel.
  // The tow's start: on the east railing's line, out on the field, heading up it.
  const out = SPOT.start.dz - b.top / 2;
  const spawn = drop
    ? { x: railX + SPOT.pile.offset - 0.1, z: SPOT.z + 0.1, heading: Math.PI, speed: 1 }
    : { x: -railX - out * Math.tan(SPOT.splay), z: SPOT.z + SPOT.start.dz, heading: Math.PI - SPOT.splay };
  const layout: Layout = { version: 1, name, ground: { ...SPOT.ground, pitch: 0 }, spawn, features, lines: [], links: [] };
  if (!drop) layout.winch = { x: 0, z: SPOT.z + SPOT.winch.dz, speed: SPOT.winch.speed };
  return layout;
}

for (const [file, layout] of [
  ['kouvola.json', spot('kouvola', true)],
  ['kouvola-winch.json', spot('kouvola-winch', false)],
] as const) {
  writeFileSync(new URL(`../parks/${file}`, import.meta.url), JSON.stringify(layout, null, 1) + '\n');
  console.log(`parks/${file}: ${layout.features.length} features`);
}

export { SPOT };
