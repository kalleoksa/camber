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
 */
import { writeFileSync } from 'node:fs';
import type { FeatureSpec, Layout } from '../src/park/layout.ts';
import type { RailConfig } from '../src/sim/rails.ts';
import type { BlockConfig } from '../src/sim/walls.ts';

const SPOT = {
  z: -70, // m, the path's centre line: 90 m of flat east of it (the athletics field), 130 m west
  ground: { length: 200, width: 200 }, // flat; the banks start 40 m out either side
  bank: { height: 3.2, top: 4, run: 6.8, length: 90, taper: 10 }, // 19 treads × 0.35, 20 risers × 0.16: ~25°
  cut: 6, // m between the wing walls at the portal
  // rad the east mouth's north wall (and its railing, the mouth's only one) turns in, away from
  // the north stand, going down: the railing starts at the office's corner on the path and the
  // cut narrows (photos, 2008 aerial: "a bit angled"; the angle a guess).
  splay: (12 * Math.PI) / 180,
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
  // the athletics field east, on the line of the north railing (the east mouth's only one). m/s
  // it tows to, m from the path.
  winch: { dz: -40, speed: 12.5 },
  start: { dz: 60 },
  // The athletics field's office and storage building either side of the east mouth, on the
  // ground with the bank against it, its back wall on the footpath's edge; in front of each, the
  // field's stand, concrete rows facing east over the field, a wooden bench on each. The north
  // one stands against the north wing wall, as at the spot (aerial: x ≈ 4–25; photos: the east
  // mouth's railing starts at its corner and angles away from it).
  // The south one's north end is at the east mouth's stairs, a wooden handrail between (photos);
  // its size and rows are the north one's, a guess. dz of the buildings' centre.
  field: {
    building: { dz: 5, width: 24, length: 6, height: 5.5, color: 0x8d8f8a },
    // 2008 aerial: ~8 rows over ~7.2 m. Riser and front wall: guesses (24°, the back row at
    // 3.3 m). `end`: the end walls' thickness, sloping over the rows' ends.
    stand: { rows: 8, tread: 0.9, riser: 0.4, front: 0.5, end: 0.3, color: 0xa8a59d, top: 0xb7b4ac, bench: 0x8f6a45 },
  },
  // Every roof's edge and every low wall's top is ridden: a coping on it, a box rail `width`
  // across, `proud` m over what it tops, stopping `inset` m short of a corner so each edge is its
  // own rail.
  coping: { width: 0.3, proud: 0.03, inset: 0.3, roof: 0x9ea3a6, ledge: 0xc4c0b6 },
  // Snow shovelled against walls (guesses, as a crew would build them). `bank`: against the
  // school's south wall and the baseball stand's east wall, a way into a wallride.
  drift: {
    bank: { height: 1.5, length: 4, taper: 1.5 },
  },
  // Context, all solid: the old baseball stand (west, south of the run-out), the school
  // (west, north). x, dz from the path, size.
  context: [
    { name: 'baseball stand', x: -28, dz: -30, width: 26, length: 6, height: 5, color: 0x9a7b5c },
    { name: 'school', x: 30, dz: -45, width: 24, length: 20, height: 9, color: 0xc9b89a },
  ],
};

const b = SPOT.bank;
const half = SPOT.cut / 2;
const railX = half + SPOT.wall.thickness / 2;

/**
 * One mouth's parts: `side` +1 west (−Z), −1 east. `handrails`: which walls carry a railing down
 * them, with its fence: +1 the north, −1 the south. `splay`: rad the south and north walls turn
 * out from the axis going down, as the cut's sides do (the embankment's `splay`). `wood`: a
 * wooden handrail down the stairs' far side, with its fence.
 */
function mouth(side: 1 | -1, group: number, handrails: (1 | -1)[] = [1, -1], splay: [number, number] = [0, 0], wood = false): FeatureSpec[] {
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
  for (const j of [1, -1] as const) {
    // The wall's frame: from the portal's corner, its axis out of the cut and down the bank (along
    // −side·Z, turned out toward j·X by its splay), and `out` across it, behind its face.
    const turn = splay[j > 0 ? 1 : 0];
    const ax = j * Math.sin(turn);
    const az = -side * Math.cos(turn);
    const yaw = Math.atan2(ax, -az);
    const out = -az * j > 0 ? [-az, ax] : [az, -ax];
    const at = (u: number, off: number): [number, number] => [j * half + ax * u + (out[0] ?? 0) * off, edge + az * u + (out[1] ?? 0) * off];
    const length = b.run / Math.cos(turn);
    // Faces look into the cut, away from `out`: across is (cos yaw, sin yaw).
    const face: 1 | -1 = Math.cos(yaw) * -j > 0 ? 1 : -1;
    parts.push({
      kind: 'panel',
      // Its top just under the bank behind it, so a rider on the bank isn't taken for one inside
      // the wall; on the cut's floor, the ground (`ground`), whatever the bank just outside it is.
      cfg: { x: j * half, z: edge, yaw, length, height: b.height - 0.05, heightEnd: 0.02, lean: 0, side: face, foot: 0, retaining: true, ground: true, color: SPOT.wall.color },
      meta: { type: 'wing wall', group },
    });
    const t = SPOT.wall.thickness;
    if (handrails.includes(j)) {
      const end = (b.run - 0.2) / Math.cos(turn); // m along the wall to the railing's bottom end
      const [x0, z0] = at(-r.flat, t / 2);
      const [x1, z1] = at(0, t / 2);
      const [x2, z2] = at(end, t / 2);
      const cfg: RailConfig = { points: [[x0, r.above, z0], [x1, r.above, z1], [x2, r.end, z2]], look };
      parts.push({ kind: 'rail', cfg, meta: { type: 'handrail', group } });
      // Down the bank beside the wall, from the path's edge to the railing's bottom end.
      parts.push(...fence(x1, z1, yaw, end, r.above, r.end));
    }
    // South of the south wall, the stairs.
    if (j < 0) {
      const [sx, sz] = at(0, t + SPOT.stairs.width / 2);
      parts.push({ kind: 'prop', cfg: { kind: 'stairs', x: sx, z: sz, yaw, width: SPOT.stairs.width, run: length, steps: SPOT.stairs.steps }, meta: { type: 'stairs', group } });
      if (wood) {
        const off = t + SPOT.stairs.width - 0.1;
        const end = (b.run - 0.2) / Math.cos(turn);
        const [x1, z1] = at(0, off);
        const [x2, z2] = at(end, off);
        const cfg: RailConfig = { points: [[x1, r.above, z1], [x2, r.end, z2]], look: { size: 0.07, color: SPOT.stairs.wood, posts: 3 } };
        parts.push({ kind: 'rail', cfg, meta: { type: 'stair handrail', group } }, ...fence(x1, z1, yaw, end, r.above, r.end));
      }
    }
  }
  parts.push({
    kind: 'panel',
    cfg: { x: -half, z: edge, yaw: Math.PI / 2, length: SPOT.cut, height: b.height - 0.05, lean: 0, side: side > 0 ? -1 : 1, foot: 0, retaining: true, ground: true, color: SPOT.portal },
    meta: { type: 'portal', group },
  });
  // Over the portal, flat: where the crowd stands.
  parts.push({ kind: 'rail', cfg: { points: [[-railX, r.above, edge + side * 0.1], [railX, r.above, edge + side * 0.1]], look }, meta: { type: 'railing', group } });
  parts.push(...fence(-railX, edge + side * 0.1, Math.PI / 2, 2 * railX, r.above, r.above));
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
 * (`foot`) and ridden on from behind (`retaining`), between two end walls sloping over the
 * rows' ends. Every wall
 * stands on the ground (`ground`), not on the bank beside it.
 */
function fieldStand(x: number, group: number): FeatureSpec[] {
  const bd = SPOT.field.building;
  const st = SPOT.field.stand;
  const depth = st.rows * st.tread;
  const back = st.front + st.rows * st.riser;
  const rear = SPOT.z + bd.dz + bd.length / 2; // the office's front wall, the rows' back
  const front = rear + depth; // the front row's edge, toward the field
  const lo = x - bd.width / 2;
  const hi = x + bd.width / 2;
  const office: BlockConfig = { x, z: SPOT.z + bd.dz, yaw: 0, length: bd.length, width: bd.width, height: bd.height, ground: true, color: bd.color };
  const cp = SPOT.coping;
  const out: FeatureSpec[] = [{ kind: 'block', cfg: office, meta: { type: 'field office', group } }, ...roofEdges(office, group, true)];
  // The rows: row k's top `front + k·riser` m up, from its edge back to the office.
  const rowTop = (k: number): number => st.front + k * st.riser;
  for (let k = 0; k < st.rows; k++) {
    const edge = front - k * st.tread;
    const row: BlockConfig = { x, z: (edge + rear) / 2, yaw: 0, length: edge - rear, width: bd.width - 2 * st.end, height: rowTop(k), ...(k > 0 ? { foot: rowTop(k - 1) } : {}), ground: true, retaining: true, color: st.color, roof: st.top };
    out.push({ kind: 'block', cfg: row, meta: { type: 'stand row', group } });
  }
  // Ledges along the rows' edges: the front wall's, concrete, and a wooden bench on every row behind it.
  const inner = st.end + cp.inset;
  for (let k = 0; k < st.rows; k++) {
    const y = rowTop(k) + cp.proud;
    const z = front - k * st.tread - 0.15;
    const look = { color: k === 0 ? cp.ledge : st.bench, coping: true };
    const type = k === 0 ? 'stand ledge' : 'bench';
    out.push({ kind: 'rail', cfg: { points: [[lo + inner, y, z], [hi - inner, y, z]], width: cp.width, ground: true, look }, meta: { type, group } });
  }
  // The end walls: their tops along the row edges' line, just under each edge, up to 0.35 m over
  // the back of a row. A face out of the stand, drawn, and a hidden one into it: solid from the
  // field and from the rows.
  const top = { height: st.front - 0.05, heightEnd: back - 0.05 };
  const wall = (wx: number, side: 1 | -1, hidden: boolean, type: string): FeatureSpec => ({
    kind: 'panel',
    cfg: { x: wx, z: front, yaw: 0, length: depth, side, ...top, lean: 0, foot: 0, retaining: true, ground: true, ...(hidden ? { hidden: true } : { color: st.color }) },
    meta: { type, group },
  });
  out.push(wall(hi, 1, false, 'stand end'), wall(lo, -1, false, 'stand end'), wall(hi - st.end, -1, true, 'stand end'), wall(lo + st.end, 1, true, 'stand end'));
  // Ledges down the end walls' tops: the coping `m` m in from the front over them.
  const on = (m: number): number => st.front + (st.riser * m) / st.tread + cp.proud;
  const ledge = (ex: number): FeatureSpec => ({
    kind: 'rail',
    cfg: { points: [[ex, on(cp.inset), front - cp.inset], [ex, on(depth - cp.inset), front - depth + cp.inset]], width: cp.width, ground: true, look: { color: cp.ledge, coping: true } },
    meta: { type: 'stand ledge', group },
  });
  out.push(ledge(hi - 0.15), ledge(lo + 0.15));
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
    cfg: { kind: 'embankment', x: 0, z: SPOT.z, yaw: 0, height: b.height, top: b.top, run: b.run, length: b.length, taper: b.taper, cuts: [{ side: 1, at: 0, width: SPOT.cut }, { side: -1, at: 0, width: SPOT.cut, splay: [0, -SPOT.splay] }] },
    meta: { type: 'embankment', group: 1 },
  });
  features.push(...mouth(1, 1));
  // The east mouth: the same, its railings ridden up from the field on a tow. Not with the piles,
  // whose kiosks stand where the east railings top out.
  // One railing, the north, angled in; the stairs' wooden handrail on their far side.
  features.push(...mouth(-1, 1, drop ? [] : [1], [0, -SPOT.splay], true));
  if (drop) features.push(...dropIn(railX, 2), ...dropIn(-railX, 3));
  // The north stand's south end on the north wing wall's back.
  const north = half + SPOT.wall.thickness + SPOT.field.building.width / 2;
  // The south stand's north end at the stairs' far side.
  const south = -(half + SPOT.wall.thickness + SPOT.stairs.width + 0.05 + SPOT.field.building.width / 2);
  features.push(...fieldStand(north, 8), ...fieldStand(south, 9));
  SPOT.context.forEach((c, i) => {
    const block: BlockConfig = { x: c.x, z: SPOT.z + c.dz, yaw: 0, length: c.length, width: c.width, height: c.height, ground: true, color: c.color };
    features.push({ kind: 'block', cfg: block, meta: { type: c.name, group: 10 + i } }, ...roofEdges(block, 10 + i, true));
  });
  // Banks to wallride: the school's south wall (toward −X) and the baseball stand's east wall (+Z).
  const bk = SPOT.drift.bank;
  const school = SPOT.context[1];
  const stand = SPOT.context[0];
  if (school && stand) {
    features.push(
      { kind: 'shape', cfg: { kind: 'drift', x: school.x - school.width / 2, z: SPOT.z + school.dz, yaw: -Math.PI / 2, height: bk.height, length: bk.length, width: school.length - 6, taper: bk.taper, form: 'bank' }, meta: { type: 'wall drift', group: 11 } },
      { kind: 'shape', cfg: { kind: 'drift', x: stand.x, z: SPOT.z + stand.dz + stand.length / 2, yaw: Math.PI, height: bk.height, length: bk.length, width: stand.width - 8, taper: bk.taper, form: 'bank' }, meta: { type: 'wall drift', group: 10 } },
    );
  }
  // Drop-in: on the north pile's flat top, facing west down it. Tow: out on the field, facing the tunnel.
  // The tow's start: on the east railing's line, out on the field, heading up it.
  const out = SPOT.start.dz - b.top / 2;
  const spawn = drop
    ? { x: railX + SPOT.pile.offset - 0.1, z: SPOT.z + 0.1, heading: Math.PI, speed: 1 }
    : { x: railX - out * Math.tan(SPOT.splay), z: SPOT.z + SPOT.start.dz, heading: Math.PI - SPOT.splay };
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
