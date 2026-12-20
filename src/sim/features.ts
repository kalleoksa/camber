import * as dm from './dmath.ts';

/**
 * Smaller terrain shapes for the park generator, measured from the ground like a kicker and
 * turned to any heading. Each is a height function in its own frame: `s` metres along its
 * axis from (x, z) — the axis points down the fall line at yaw 0 and turns toward +X as yaw
 * grows — and `w` metres across it.
 */
export type ShapeConfig = RollerConfig | SpineConfig | SideHitConfig | KnollConfig | ShelfConfig | TableConfig | WedgeConfig | BermConfig | RidgeHipConfig | EmbankmentConfig | DriftConfig | PlateauConfig;

/** A smooth bump across the run: pump it for speed or pop a small air off it. */
export type RollerConfig = { kind: 'roller'; x: number; z: number; yaw: number; height: number; length: number; width: number; taper: number };

/**
 * Two landings back to back, a ridge across the axis at `s = run`: ride up one face, air over
 * the ridge, land on the other — either way. Each face is a landing at `angle` with a rounded
 * top (`knuckleRadius`) and a rounded foot (`footRadius`).
 */
export type SpineConfig = {
  kind: 'spine';
  x: number;
  z: number;
  yaw: number;
  height: number;
  angle: number; // rad of each face
  knuckleRadius: number;
  footRadius: number;
  width: number;
  taper: number;
};

/**
 * A natural kicker along a run's edge: a transition up to a lip, then a quick roll back down;
 * you land on the slope. With `paint` it is a park feature (a mini kicker), lip and sides dyed.
 */
export type SideHitConfig = { kind: 'sideHit'; x: number; z: number; yaw: number; height: number; angle: number; back: number; width: number; taper: number; paint?: boolean };

/**
 * A round natural mound centred on (x, z): a cosine dome `radius` m across its axis and uphill,
 * `back` m downhill — shorter is a steeper back to drop. Pop off the top or roll over it.
 */
export type KnollConfig = { kind: 'knoll'; x: number; z: number; yaw: number; height: number; radius: number; back: number };

/**
 * A drop, built up rather than dug: the ground rises gently over `rise` m to `height`, runs flat
 * (with the ground) for `top` m, then ends in a face at `face` rad. Ride off the edge; the ground
 * below is the landing, so it goes where the ground is already steep.
 */
export type ShelfConfig = { kind: 'shelf'; x: number; z: number; yaw: number; height: number; rise: number; top: number; face: number; width: number; taper: number };

/**
 * A deck standing out of a slope, to land on from above and ride off the end of — a platform on
 * posts under its cap of snow. From (x, z) along the axis, `length` m of top, `width` across,
 * `height` above the snow at its uphill end and rising off the ground at `grade` rad from there:
 * with the ground's own fall for `grade` the top is level, with less it tips downhill by the
 * difference. Faces at `face` rad on all four sides, the uphill one included: come up short and
 * you ride into it.
 */
export type TableConfig = { kind: 'table'; x: number; z: number; yaw: number; height: number; length: number; width: number; grade: number; face: number };

/**
 * A raised block whose faces work as takeoff or landing depending on the approach: head-on a
 * kicker, from the side a hip, straight over a spine. Each face is a transition (`baseRadius`)
 * into a straight at `faceAngle`, up to `height`. Four faces: a pyramid with a `top` m square
 * deck; two: a ridge across the axis, `top` m of flat crest, `width` m wide. Its base starts at
 * (x, z) and its middle is one face's run plus half the top on along the axis.
 */
export type WedgeConfig = { kind: 'wedge'; x: number; z: number; yaw: number; faces: 2 | 4; height: number; faceAngle: number; baseRadius: number; top: number; width: number; taper: number };

/**
 * A banked turn: from (x, z), heading along the axis, an arc of `radius` m turning `sweep` rad
 * toward `side` (+1: toward +X at yaw 0). Outside the arc the ground banks up at `bank` rad to
 * `height`, holds a 1 m top and falls away behind; the ends fade in over `taper` m. Under
 * `wall.minAngle` it is ridden as a carve, not a wallride: speed kept through a turn.
 */
export type BermConfig = { kind: 'berm'; x: number; z: number; yaw: number; radius: number; sweep: number; side: 1 | -1; bank: number; height: number; taper: number };

/**
 * A hip (docs/hip-reference.md): up one face, over a crest, down another. The takeoff is a
 * transition — one arc from the snow to `lipAngle` at `height` — `width` m wide, its far side
 * cut. From the lip a table runs on at lip height for `crest` m. The landing is a wall off the
 * table's `side` (+1: toward +X at yaw 0), starting at the lip's corner: steep at the crest
 * (`wallAngle`), easing through one curve (`wallRadius`) to the snow, as a quarterpipe's wall
 * does. It falls away `hipAngle` off the axis — 90° is square to the approach, less leans it
 * on down the hill. The table's end drops the same way, for whoever flies its length, and the
 * wall wraps round both ends of the crest like a cone's shoulder. With `paint`, the takeoff's
 * edges, the lip and the crest are dyed.
 */
export type RidgeHipConfig = {
  kind: 'ridgeHip';
  x: number;
  z: number;
  yaw: number;
  height: number;
  lipAngle: number; // rad at the lip
  width: number; // m of takeoff and table
  crest: number; // m of table past the lip
  side: 1 | -1 | 0; // which way the landing falls off the crest; 0: both ways, the table between them astride the axis
  hipAngle: number; // rad between the axis and the way the wall falls
  wallAngle: number; // rad at the top of the landing wall
  wallRadius: number; // m, the wall's curve into the snow
  taper: number; // m the cut side rolls off over
  paint?: boolean;
};

/**
 * A built-up bank with a path along its top, as street spots sit on: centred on (x, z), the ridge
 * runs across the axis. `top` m of flat crest, each face falling `height` over `run` m (a stair's
 * grade), `length` m along the ridge, the ends falling away over `taper`. A cut takes a face down
 * to the ground — a tunnel's approach, `width` m wide, centred `at` m along the ridge, on the face
 * toward `side` (+1: +s, down the axis); `splay`: rad each side (−across, +across) turns outward
 * as it goes down the face, so the cut widens; `skew`: m further down the face the cut starts at
 * its −across edge than at its +across edge, so the portal's top runs diagonally; the triangle in
 * front of it is the crest carried on, flat, and so is a strip `landing` m wide beyond the −across
 * edge (stairs, starting level with it), down to `skew` and then steeper to the foot. Its sides are vertical: the heightfield can't hold a wall,
 * so the walls standing there are built faces (walls.ts), and so is the portal at its end.
 */
export type EmbankmentConfig = {
  kind: 'embankment';
  x: number;
  z: number;
  yaw: number;
  height: number;
  top: number;
  run: number;
  length: number;
  taper: number;
  cuts?: { side: 1 | -1; at: number; width: number; splay?: [number, number]; skew?: number; landing?: number }[];
};

/**
 * Snow drifted or shovelled against a wall: (x, z) the middle of its top at the wall's foot, the
 * axis pointing out from the wall, `length` m out to where it meets the ground, `width` m along
 * the wall, the ends falling away over `taper`. `height` from the ground, as every shape's.
 * `bank`: concave, steepening into the wall — a way into a wallride. `ramp`: eased at both ends,
 * meeting what tops the wall flush at `height` — a way onto a roof. Carried 0.2 m into the wall
 * at full height, so the top meets the roof rather than a drop (a block ramp does the same).
 */
export type DriftConfig = { kind: 'drift'; x: number; z: number; yaw: number; height: number; length: number; width: number; taper: number; form: 'bank' | 'ramp' };

/**
 * Raised ground: flat at `height` m inside the polygon `points` (m from x, z, turned by yaw), its
 * edges either faces falling `runs[k]` m out (edge k runs from point k to the next) or, with 0,
 * sheer — a retaining wall, which the layout stands as a panel. A plaza a street's level above a
 * field beside it.
 */
export type PlateauConfig = { kind: 'plateau'; x: number; z: number; yaw: number; height: number; points: [number, number][]; runs: number[] };

/**
 * Render-only dressing, never ridden: the sim ignores it (it isn't terrain); what of it is solid
 * is a hidden panel or a block beside it in the layout. Stairs: the step nosings of a flight
 * buried in snow, `steps` of them over `run` m from (x, z) down the axis, `width` m across, each a
 * few cm proud of the snow — the snow is the ridden surface. `wood`: a timber flight, each step a
 * plank of that colour most of a tread deep, snow in the gaps between. Tower: a lattice floodlight
 * mast `height` m tall, `base` m square at the foot, its lamps facing along the yaw's axis. Mast:
 * a pole `height` m tall held by four stays out `stay` m, standing `on` m up (a roof) when given,
 * else on the snow. Tree: a spruce `height` m tall.
 */
export type PropConfig =
  | { kind: 'stairs'; x: number; z: number; yaw: number; width: number; run: number; steps: number; wood?: number }
  | { kind: 'tower'; x: number; z: number; yaw: number; height: number; base: number }
  | { kind: 'mast'; x: number; z: number; yaw: number; height: number; stay: number; on?: number }
  | { kind: 'tree'; x: number; z: number; yaw: number; height: number }
  /**
   * A kota: a six-sided log hut under a cone of a roof with snow on it and a smoke cap at its top,
   * its porch toward `yaw`. `radius` m to its corners, `wall` and `roof` m tall, `color` its logs.
   */
  | { kind: 'kota'; x: number; z: number; yaw: number; radius: number; wall: number; roof: number; color: number }
  /**
   * A single-pitch roof over a building's box (a block), snow on it: `length` m along `yaw` and
   * `width` across, both past the walls by `overhang`; `base` m over the ground at its low end,
   * the far end of its axis, and `rise` m higher at the near end.
   */
  | { kind: 'shedRoof'; x: number; z: number; yaw: number; length: number; width: number; overhang: number; base: number; rise: number };

type Profile = (x: number, z: number) => number;

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** World (x, z) into a feature's frame: along its axis, and across it. Built once per feature. */
export function inFrame(cx: number, cz: number, yaw: number, profile: (s: number, w: number) => number): Profile {
  const c = dm.cos(yaw);
  const sn = dm.sin(yaw);
  return (x, z) => {
    const dx = x - cx;
    const dz = z - cz;
    // The axis is (sin yaw, −cos yaw); across it is (cos yaw, sin yaw).
    return profile(dx * sn - dz * c, dx * c + dz * sn);
  };
}

/** A profile written for yaw 0 (s = cz − z, across = x − cx), turned to `yaw` about (cx, cz). */
export function turned(cx: number, cz: number, yaw: number | undefined, p: Profile): Profile {
  if (!yaw) return p;
  return inFrame(cx, cz, yaw, (s, w) => p(cx + w, cz - s));
}

export function shapeProfile(cfg: ShapeConfig): Profile {
  if (cfg.kind === 'plateau') {
    const p = cfg;
    const n = p.points.length;
    const px = new Float64Array(n);
    const pz = new Float64Array(n);
    const run = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      px[i] = p.x + (p.points[i]?.[0] ?? 0);
      pz[i] = p.z + (p.points[i]?.[1] ?? 0);
      run[i] = p.runs[i] ?? 0;
    }
    // Which side of an edge is out: twice the signed area, positive with the inside on the left.
    let area = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) area += (px[j] ?? 0) * (pz[i] ?? 0) - (px[i] ?? 0) * (pz[j] ?? 0);
    const out = area > 0 ? -1 : 1;
    return turned(p.x, p.z, p.yaw, (x, z) => {
      let inside = false;
      let best = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        // Edge j → i, falling run[j] m out.
        const ax = px[j] ?? 0;
        const az = pz[j] ?? 0;
        const bx = px[i] ?? 0;
        const bz = pz[i] ?? 0;
        if (az > z !== bz > z && x < ax + ((z - az) * (bx - ax)) / (bz - az)) inside = !inside;
        const r = run[j] ?? 0;
        if (r <= 0) continue;
        const ex = bx - ax;
        const ez = bz - az;
        // A face falls outward only: inside a notch the edge beside it doesn't fill it.
        if ((ex * (z - az) - ez * (x - ax)) * out < 0) continue;
        let t = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez);
        if (t < 0 || t > 1) {
          // Round a corner only between two faces: past a face's end at a sheer edge, nothing.
          if (!((t < 0 ? run[(j - 1 + n) % n] : run[i]) ?? 0)) continue;
          t = t < 0 ? 0 : 1;
        }
        const dx = x - (ax + t * ex);
        const dz = z - (az + t * ez);
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d < r) best = Math.max(best, 1 - d / r);
      }
      return inside ? p.height : p.height * best;
    });
  }
  if (cfg.kind === 'roller') {
    const r = cfg;
    return inFrame(r.x, r.z, r.yaw, (s, w) => {
      if (s <= 0 || s >= r.length) return 0;
      const across = smooth(1 - (Math.abs(w) - r.width / 2) / r.taper);
      return across * r.height * 0.5 * (1 - dm.cos((2 * Math.PI * s) / r.length));
    });
  }
  if (cfg.kind === 'spine') {
    const p = cfg;
    // One face as a function of distance d down from the ridge: knuckle arc, straight, foot arc.
    const kLen = p.knuckleRadius * dm.sin(p.angle);
    const kDrop = p.knuckleRadius * (1 - dm.cos(p.angle));
    const fLen = p.footRadius * dm.sin(p.angle);
    const fRise = p.footRadius * (1 - dm.cos(p.angle));
    const steep = dm.tan(p.angle);
    const straight = Math.max(0, p.height - kDrop - fRise) / steep;
    const run = kLen + straight + fLen; // ridge to foot
    const face = (d: number): number => {
      if (d >= run) return 0;
      if (d < kLen) return p.height - (p.knuckleRadius - Math.sqrt(p.knuckleRadius * p.knuckleRadius - d * d));
      if (d < kLen + straight) return p.height - kDrop - (d - kLen) * steep;
      const u = run - d;
      return p.footRadius - Math.sqrt(p.footRadius * p.footRadius - u * u);
    };
    return inFrame(p.x, p.z, p.yaw, (s, w) => {
      if (s <= 0 || s >= 2 * run) return 0;
      const across = smooth(1 - (Math.abs(w) - p.width / 2) / p.taper);
      return across * face(Math.abs(s - run));
    });
  }
  if (cfg.kind === 'knoll') {
    const k = cfg;
    return inFrame(k.x, k.z, k.yaw, (s, w) => {
      const along = s / (s > 0 ? k.back : k.radius);
      const across = w / k.radius;
      const r2 = along * along + across * across;
      if (r2 >= 1) return 0;
      return k.height * 0.5 * (1 + dm.cos(Math.PI * Math.sqrt(r2)));
    });
  }
  if (cfg.kind === 'wedge') {
    const g = cfg;
    const r = g.baseRadius;
    const a = g.faceAngle;
    const arcLen = r * dm.sin(a);
    const arcRise = Math.min(g.height, r * (1 - dm.cos(a)));
    const steep = dm.tan(a);
    const run = arcLen + Math.max(0, g.height - arcRise) / steep; // base to top, along a face
    const half = run + g.top / 2;
    // A face's height at `d` m in from its base.
    const face = (d: number): number => {
      if (d <= 0) return 0;
      if (d < arcLen) return Math.min(g.height, r - Math.sqrt(r * r - d * d));
      return Math.min(g.height, arcRise + (d - arcLen) * steep);
    };
    return inFrame(g.x, g.z, g.yaw, (s, w) => {
      const along = face(half - Math.abs(s - half));
      if (g.faces === 2) return along * smooth(1 - (Math.abs(w) - g.width / 2) / g.taper);
      const across = face(half - Math.abs(w));
      return along < across ? along : across;
    });
  }
  if (cfg.kind === 'berm') {
    const b = cfg;
    const steep = dm.tan(b.bank);
    const foot = 2; // m of concave foot easing the bank in from the path
    const up = b.height / steep;
    const back = b.height / dm.tan(0.5); // the outside falls away at ~29°
    // Bank height at `u` m outside the turn's path.
    const bank = (u: number): number => {
      if (u <= 0) return 0;
      if (u < foot) return (steep * u * u) / (2 * foot);
      if (u < foot + up) return Math.min(b.height, (steep * foot) / 2 + (u - foot) * steep);
      if (u < foot + up + 1) return b.height;
      return Math.max(0, b.height * (1 - (u - foot - up - 1) / back));
    };
    return inFrame(b.x, b.z, b.yaw, (s, w) => {
      // The turn's centre is `radius` m off to `side`; φ runs along the arc from the start.
      const dw = w - b.side * b.radius;
      const phi = dm.atan2(s, -b.side * dw);
      if (phi <= 0 || phi >= b.sweep) return 0;
      const u = Math.sqrt(s * s + dw * dw) - b.radius;
      const ends = smooth((phi * b.radius) / b.taper) * smooth(((b.sweep - phi) * b.radius) / b.taper);
      return bank(u) * ends;
    });
  }
  if (cfg.kind === 'table') {
    const t = cfg;
    const rise = dm.tan(t.grade);
    const fall = dm.tan(t.face);
    return inFrame(t.x, t.z, t.yaw, (s, w) => {
      // m outside the top's rectangle, and the top's height at the nearest point of it.
      const out = Math.max(-s, s - t.length, Math.abs(w) - t.width / 2, 0);
      const top = t.height + Math.min(t.length, Math.max(0, s)) * rise;
      return Math.max(0, top - out * fall);
    });
  }
  if (cfg.kind === 'ridgeHip') {
    const p = cfg;
    const radius = p.height / (1 - dm.cos(p.lipAngle));
    const lip = radius * dm.sin(p.lipAngle);
    const end = lip + p.crest;
    // The wall, `d` m out from the crest: a straight at its top angle, then one arc to the snow.
    let r = p.wallRadius;
    let arcRise = r * (1 - dm.cos(p.wallAngle));
    if (arcRise > p.height) {
      r = p.height / (1 - dm.cos(p.wallAngle));
      arcRise = p.height;
    }
    const steep = dm.tan(p.wallAngle);
    const straight = (p.height - arcRise) / steep; // m out, under the straight
    const foot = straight + r * dm.sin(p.wallAngle);
    const wall = (d: number): number => {
      if (d >= foot) return 0;
      if (d <= straight) return p.height - d * steep;
      const u = foot - d;
      return r - Math.sqrt(r * r - u * u);
    };
    const sinHip = dm.sin(p.hipAngle);
    const cotHip = dm.cos(p.hipAngle) / sinHip;
    return inFrame(p.x, p.z, p.yaw, (s, w) => {
      if (s <= 0) return 0;
      // + on a landing's side of its crest. One landing: the crest is the axis and the table
      // lies the other way from it. Two: the table is astride the axis, a crest down each edge.
      const u = p.side === 0 ? Math.abs(w) - p.width / 2 : w * p.side;
      // The takeoff and the table, and their cut side.
      const top = s < lip ? radius - Math.sqrt(radius * radius - s * s) : s <= end ? p.height : 0;
      let h = u <= 0 ? top * smooth(1 - (-u - p.width) / p.taper) : top * smooth(1 - u / p.taper);
      // The wall: off the crest along the way it falls, or off whichever end of it is nearer.
      let reach: number;
      if (u > 0) {
        const at = s - u * cotHip; // where on the crest this point looks back to
        const past = at < lip ? lip - at : at > end ? at - end : 0;
        const out = u / sinHip;
        reach = Math.sqrt(out * out + past * past);
      } else {
        // Behind the table's end, across its width; beyond its cut side there is no wall.
        reach = s > end && u >= -p.width ? s - end : s > end ? Math.sqrt((s - end) * (s - end) + (u + p.width) * (u + p.width)) : foot;
      }
      const down = wall(reach);
      if (down > h) h = down;
      return h;
    });
  }
  if (cfg.kind === 'embankment') {
    const e = cfg;
    const half = e.top / 2;
    const cuts = e.cuts ?? [];
    // m each side moves out per m down the face.
    const lo = cuts.map((c) => dm.tan(c.splay?.[0] ?? 0));
    const hi = cuts.map((c) => dm.tan(c.splay?.[1] ?? 0));
    return inFrame(e.x, e.z, e.yaw, (s, w) => {
      const d = Math.abs(s) - half; // m down a face from the crest
      if (d >= e.run) return 0;
      const end = Math.abs(w) - e.length / 2;
      const ends = end <= 0 ? 1 : smooth(1 - end / e.taper);
      let face = d <= 0 ? e.height : e.height * (1 - d / e.run);
      for (let i = 0; i < cuts.length; i++) {
        const c = cuts[i];
        if (!c || d < 0 || s * c.side <= 0) continue;
        const skew = c.skew ?? 0;
        const u = w - c.at;
        const south = -c.width / 2 - d * (lo[i] ?? 0); // the −across edge here
        if (u > c.width / 2 + d * (hi[i] ?? 0) || u < south - (skew > 0 ? (c.landing ?? 0) : 0)) continue;
        // How far down the face the cut starts here: 0 at its +across edge, `skew` at its −across,
        // which by then has turned out by its splay; beyond it, on the landing, `skew`.
        const k = Math.min(1, Math.max(0, (c.width / 2 - u) / (c.width + skew * (lo[i] ?? 0))));
        // Edges included: the snow mesh can't hold a vertical step, so its slope between grid
        // points goes outside the cut, behind the walls that stand on its edges, not in front.
        if (u >= south && d >= skew * k) return 0;
        // In front of a skewed portal, and the landing: the crest carried on, then steeper.
        face = d < skew * k ? e.height : e.height * (1 - (d - skew) / (e.run - skew));
      }
      return ends * face;
    });
  }
  if (cfg.kind === 'drift') {
    const d = cfg;
    const bank = d.form === 'bank';
    return inFrame(d.x, d.z, d.yaw, (s, w) => {
      if (s <= -0.2 || s >= d.length) return 0;
      const out = Math.abs(w) - d.width / 2;
      const across = out <= 0 ? 1 : d.taper > 0 ? smooth(1 - out / d.taper) : 0;
      const u = s <= 0 ? 1 : 1 - s / d.length;
      return across * d.height * (bank ? u * u : smooth(u));
    });
  }
  if (cfg.kind === 'shelf') {
    const f = cfg;
    const edge = f.rise + f.top;
    const end = edge + f.height / dm.tan(f.face);
    return inFrame(f.x, f.z, f.yaw, (s, w) => {
      if (s <= 0 || s >= end) return 0;
      const across = smooth(1 - (Math.abs(w) - f.width / 2) / f.taper);
      const up = s < f.rise ? f.height * smooth(s / f.rise) : s < edge ? f.height : f.height * (1 - (s - edge) / (end - edge));
      return across * up;
    });
  }
  const h = cfg;
  const radius = h.height / (1 - dm.cos(h.angle));
  const runIn = radius * dm.sin(h.angle);
  return inFrame(h.x, h.z, h.yaw, (s, w) => {
    if (s <= 0 || s >= runIn + h.back) return 0;
    const across = smooth(1 - (Math.abs(w) - h.width / 2) / h.taper);
    const up = s < runIn ? radius - Math.sqrt(radius * radius - s * s) : h.height * (1 - smooth((s - runIn) / h.back));
    return across * up;
  });
}

/** m out from a ridge hip's crest its landing wall meets the snow. */
export function ridgeHipFoot(p: RidgeHipConfig): number {
  const arc = Math.min(p.wallRadius, p.height / (1 - dm.cos(p.wallAngle)));
  return (p.height - arc * (1 - dm.cos(p.wallAngle))) / dm.tan(p.wallAngle) + arc * dm.sin(p.wallAngle);
}

/** Where a shape takes off from and which way, for overlays and the connection graph: along-axis distance of its lip, or −1 for none. */
export function shapeLip(cfg: ShapeConfig): number {
  if (cfg.kind === 'sideHit') return (cfg.height / (1 - dm.cos(cfg.angle))) * dm.sin(cfg.angle);
  if (cfg.kind === 'roller') return cfg.length / 2;
  if (cfg.kind === 'knoll') return 0;
  if (cfg.kind === 'shelf') return cfg.rise + cfg.top;
  if (cfg.kind === 'table') return cfg.length;
  if (cfg.kind === 'ridgeHip') return (cfg.height / (1 - dm.cos(cfg.lipAngle))) * dm.sin(cfg.lipAngle);
  if (cfg.kind === 'wedge') {
    // The uphill face's top edge.
    const a = cfg.faceAngle;
    const arcRise = Math.min(cfg.height, cfg.baseRadius * (1 - dm.cos(a)));
    return cfg.baseRadius * dm.sin(a) + Math.max(0, cfg.height - arcRise) / dm.tan(a);
  }
  return -1;
}
