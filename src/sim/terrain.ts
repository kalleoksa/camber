import { normalize, vec3, type Vec3 } from './vec3.ts';
import * as dm from './dmath.ts';
import { inFrame, shapeProfile, turned, type PropConfig, type ShapeConfig } from './features.ts';
import { hipProfile, type HipShape } from './hip.ts';
import { demField } from './dem.ts';
import { cliffStep, cliffWeight } from './cliff.ts';
import { buildField, sampleField, type Field, type FieldConfig, type FieldSample } from './heightfield.ts';
import { placeObstacles, type Brush, type Obstacles, type PlacedLift } from './obstacles.ts';
import { buildRail, type Rail, type RailConfig } from './rails.ts';
import { blockFaces, blockRamp, buildPanel, panelRamp, type BlockConfig, type Panel, type PanelConfig } from './walls.ts';

export type SurfaceType = 'snow' | 'rail' | 'wall' | 'quarter';

export type Contact = {
  height: number;
  normal: Vec3;
  surface: SurfaceType;
  /**
   * On a quarter pipe: the horizontal unit direction back into it, from the pipe's own shape
   * alone — the slope it sits on would tilt the surface normal toward the fall line. 0, 0
   * anywhere else.
   */
  faceX: number;
  faceZ: number;
  /** 1 on groomed piste, 0 in untracked powder, between across the edge of the park's ground. */
  groomed: number;
  /** How stepped into cliff the ground is here (cliff.ts), 0..1: 0 off cliffs. */
  cliff: number;
  /** 1 on a hip — its takeoff, its table or its landing — 0 anywhere else (`land.hipSnap`). */
  hip: number;
};

/**
 * Where the park's own ground (FieldConfig.dem) ends and the mountain round it (`around`) goes
 * on, the piste gives way to untracked snow over this many metres. The terrain mesh draws the
 * same edge, so what you see is what you ride.
 */
export const GROOM_FADE = 20; // m

/** How groomed the snow is at (x, z): 1 on the park's ground `piste`, falling to 0 past its edge. */
export function groomedAt(piste: Field, x: number, z: number): number {
  const dx = Math.max(piste.x0 + piste.cell - x, x - (piste.x0 + (piste.cols - 2) * piste.cell), 0);
  const dz = Math.max(z - (piste.z0 - piste.cell), piste.z0 - (piste.rows - 2) * piste.cell - z, 0);
  return 1 - Math.min(1, Math.sqrt(dx * dx + dz * dz) / GROOM_FADE);
}

/**
 * The sim only ever asks the world for a contact under a point. Milestone 1 answers
 * analytically; the BVH raycast implementation slots in behind the same call.
 */
export type Terrain = {
  sample(x: number, z: number, out: Contact): Contact;
  /** Rails in world space, built from the config. Empty when there are none. */
  rails: readonly Rail[];
  /** Built wallride panels in world space. Empty when there are none. */
  panels: readonly Panel[];
  /** The ground's height alone, cliff steps (cliff.ts) included, without features — for drawing. */
  ground?(x: number, z: number): number;
  /** The snow alone, without the roofs of blocks — what the terrain mesh draws and features stand on. */
  snow?(x: number, z: number, out: Contact): Contact;
  /** The baked heightfield, when the config has one: pass it back to `createSlope` to skip the bake. */
  field?: Field;
  /** Trees, lift pylons and stations on real ground, solid (obstacles.ts), when the config names them. */
  obstacles?: Obstacles;
  /** The lifts the config names, for drawing (obstacles.ts). */
  lifts?: PlacedLift[];
  /** Bushes and grass among the config's trees: drawn, ridden through (obstacles.ts). */
  brush?: Brush;
};

export type SlopeConfig = {
  length: number; // m along -Z
  width: number; // m along X
  pitch: number; // rad, fall line points toward -Z
  /** Legacy single kicker, kept so takes recorded with it replay. New terrain uses `kickers`. */
  kicker?: KickerConfig;
  kickers?: KickerConfig[];
  corners?: HipConfig[]; // hips; the key keeps its old name so recorded takes and layouts load
  quarters?: QuarterConfig[];
  rails?: RailConfig[];
  walls?: WallConfig[];
  /** Built wallrides (walls.ts): panels ridden on the base, their snow ramps part of the terrain. */
  panels?: PanelConfig[];
  /** Built solids (walls.ts) — buildings, boxes — whose sides are wallride faces. */
  blocks?: BlockConfig[];
  /**
   * Grade changes down the run. From `z` on downhill the slope falls at `pitch` instead of
   * what it fell at before, the change rounded over `blend` m so there is no kink to launch
   * off. How a park keeps speed in check between features: a near-flat deck holds speed, a
   * steep pitch builds it.
   */
  grades?: GradeConfig[];
  /** Generated ground (heightfield.ts) in place of the plane, its banks and grades. */
  field?: FieldConfig;
  /** Rollers, spines, side hits (features.ts). */
  shapes?: ShapeConfig[];
  /** Render-only dressing (features.ts): the sim never reads it. */
  props?: PropConfig[];
};

/**
 * A hip jump: a straight takeoff up the fall line to a lip, a flat deck, and
 * landings falling away on both sides and ahead. Come into the takeoff angled left or
 * right and the air carries you over the side landing — frontside one way, backside the
 * other. The landing profile is the kicker's (knuckle, straight, run-out), measured from
 * the deck's edge, so the corners of the deck round off instead of meeting in a crease.
 */
export type HipConfig = {
  z: number; // m, where the transition starts
  x: number; // m, centre across the slope
  width: number; // m of takeoff
  lipHeight: number; // m above the slope
  lipAngle: number; // rad, takeoff angle relative to the slope
  deckLength: number; // m of flat deck past the lip
  deckWidth: number; // m of flat deck across — the side landings start at its edges
  sideTaper: number; // m over which the takeoff's sides and the side landings' uphill ends fall away
  deckTaper?: number; // m over which the side landings' uphill ends fade in; defaults to `sideTaper` — a short `sideTaper` with this longer is a cut takeoff
  landingAngle: number; // rad the landings fall away below the slope
  knuckleRadius: number; // m
  runoutRadius: number; // m
  /** Square the deck's downhill corners: straight knuckles meeting in a crease, not rounded off. */
  squareCorners?: boolean;
  /** Built as a hip (hip.ts): its own takeoff, knuckle line and landings; the landing fields above are unused. */
  hip?: HipShape;
  yaw?: number; // rad, turned about (x, z) off the fall line, toward +X as it grows
};

/**
 * A quarter pipe across the fall line, facing uphill: ride down into it, up a transition
 * that steepens to `angle` near vertical, and air out above the deck. A heightfield can't
 * be vertical, so the sim treats a departure from a quarter-pipe face as leaving a vertical
 * top — the horizontal speed carrying you over the deck is dropped (grounded.ts) and the
 * air comes back into the pipe.
 */
export type QuarterConfig = {
  z: number; // m, where the transition starts (downhill is −Z) — with `side`, the centre along the fall line
  x: number; // m, centre across the slope — with `side`, where the transition starts
  width: number; // m — with `side`, its length down the fall line
  height: number; // m above the slope at the coping
  angle: number; // rad of the face at the top — near π/2
  radius: number; // m, transition radius
  deck: number; // m of flat deck behind the coping
  sideTaper: number; // m over which the sides roll off
  side?: 1 | -1; // set: faces across the slope, rising toward +X or −X, as one wall of a halfpipe
  backAngle?: number; // rad of the back face; defaults to `angle`, a drop off the deck
  yaw?: number; // rad, turned about (x, z) off the fall line, toward +X as it grows
  /**
   * Joined to another section (a hip quarter): the end at this side of the width (+1 toward
   * +across, −1 the other) doesn't roll off — it runs on until `mitre` cuts it, so the two
   * sections meet in one wall with a corner instead of two tapered ends with a gap between.
   */
  joinEnd?: 1 | -1;
  /** World line (x, z) and normal (nx, nz): no height where (p − line)·n > 0. The corner's bisector. */
  mitre?: [number, number, number, number];
};

export type GradeConfig = {
  z: number; // m, centre of the change
  pitch: number; // rad, the grade from here on
  blend: number; // m over which the grade eases from the old pitch to this one
};

/**
 * A wallride wall running down the fall line (§9): a circular transition from the slope up
 * to a straight face at `angle`, a flat top, and a back face dropping at the same angle.
 * Measured across the slope from `x`, rising toward `side`. The ends fade in over `taper`
 * so it can be ridden onto from the end as well as the side. Terrain data, like a kicker.
 */
export type WallConfig = {
  x: number; // m, where the transition starts
  side: 1 | -1; // rises toward +X or −X
  z: number; // m, uphill end
  length: number; // m down the fall line
  height: number; // m above the slope
  angle: number; // rad of the face from horizontal — must pass wall.minAngle to wallride
  radius: number; // m, transition radius
  top: number; // m of flat top
  taper: number; // m over which each end fades in
  yaw?: number; // rad, turned about (x, z) off the fall line, toward +X as it grows
};

/**
 * A table-top, measured from the base slope: circular transition up to the lip, a flat
 * deck at lip height, then a landing ramp back down, steeper than the slope. Terrain
 * data rather than params — a take stores it, so a replay rebuilds the same jump.
 * Stand-in until milestone 7's park.json.
 */
export type KickerConfig = {
  z: number; // m, where the transition starts (downhill is −Z)
  x: number; // m, centre across the slope
  width: number; // m
  lipHeight: number; // m above the base slope
  lipAngle: number; // rad, takeoff angle relative to the base slope
  deckLength: number; // m of flat table between lip and knuckle
  sideTaper: number; // m over which the sides fall away, so the edge isn't a wall
  /**
   * A park landing: rounded knuckle, a straight ramp at `landingAngle` below the base
   * slope, and a rounded run-out back onto it. Set these three for that; leave them out
   * and `landingLength` gives the older straight ramp from deck to slope, kept so takes
   * recorded on it still replay.
   */
  landingAngle?: number; // rad the landing falls away below the base slope
  knuckleRadius?: number; // m, convex roll from deck into landing
  runoutRadius?: number; // m, concave roll from landing back onto the slope
  landingLength?: number; // m, legacy straight ramp only
  /**
   * m of table across, when it is wider than the takeoff — a narrow kicker built on a wide
   * table, as parks build them. The table's uphill face fades in over `sideTaper` beside
   * the takeoff. Leave it out and the table is the takeoff's width.
   */
  deckWidth?: number;
  /** m over which the table's and landing's sides fall away, when `deckWidth` is set; defaults to `sideTaper`. A short `sideTaper` with a longer `deckTaper` is a cut takeoff on a rounded table. */
  deckTaper?: number;
  /**
   * A big-air build rather than a table: the lip's back drops to the slope over
   * `backLength`, and the landing is its own hill — rising gently from there to a rounded
   * knuckle `knuckleHeight` above the slope at `deckLength` past the lip, then the landing.
   * You can ride round the takeoff and up the rise onto the knuckle. Needs `deckWidth`.
   */
  knuckleHeight?: number;
  backLength?: number; // m, the lip's back face; defaults to 0.4 × lipHeight (steep)
  /** m of flat top at knuckle height before the landing starts: with `knuckleHeight` above the lip, a step-up. */
  topLength?: number;
  yaw?: number; // rad, turned about (x, z) off the fall line, toward +X as it grows
  /**
   * Gap builds only: rad the ground under it falls across its axis, toward +X in its own frame
   * (negative: toward −X). The low side is built up in proportion to the feature's height, so a
   * kicker set across a slope has a level lip and a landing level at its knuckle, easing back to
   * the ground's own cross-fall at the run-out.
   */
  tilt?: number;
};

export function createContact(): Contact {
  return { height: 0, normal: vec3(0, 1, 0), surface: 'snow', faceX: 0, faceZ: 0, groomed: 1, cliff: 0, hip: 0 };
}

/**
 * Constant-pitch plane falling toward -Z, with the sides rolled up slightly so a run
 * that drifts wide is pushed back to the fall line instead of off the edge.
 */
/**
 * `baked`: the field a terrain built from the same `cfg.field` already baked (`terrain.field`).
 * The bake is the slow part, and moving a feature doesn't change the ground; the heights are
 * the same either way.
 */
export function createSlope(cfg: SlopeConfig, baked?: Field): Terrain {
  const slope = dm.tan(cfg.pitch);
  const half = cfg.width * 0.5;
  const bankHeight = cfg.width * 0.06;
  const bankWidth = cfg.width * 0.3;

  const bank = (x: number): number => {
    const over = Math.abs(x) - (half - bankWidth);
    if (over <= 0) return 0;
    const t = Math.min(over / bankWidth, 1);
    return bankHeight * t * t;
  };

  const kickers = (cfg.kickers ?? (cfg.kicker ? [cfg.kicker] : [])).map((k) => turned(k.x, k.z, k.yaw, kickerProfile(k)));
  const walls = (cfg.walls ?? []).map((w) => turned(w.x, w.z, w.yaw, wallProfile(w)));
  const corners = (cfg.corners ?? []).map((c) => turned(c.x, c.z, c.yaw, cornerProfile(c)));
  const quarters = (cfg.quarters ?? []).map((q) => mitred(q.mitre, turned(q.x, q.z, q.yaw, quarterProfile(q))));
  const shapes = (cfg.shapes ?? []).map(shapeProfile);
  // The hips, of either build: a landing on one is not turned onto its line of travel.
  const hips = [...(cfg.shapes ?? []).filter((s) => s.kind === 'ridgeHip').map(shapeProfile), ...(cfg.corners ?? []).filter((c) => c.hip).map((c) => turned(c.x, c.z, c.yaw, cornerProfile(c)))];
  const ramps: Profile[] = [];
  for (const pc of cfg.panels ?? []) {
    const r = panelRamp(pc);
    if (r) ramps.push(r);
  }
  for (const b of cfg.blocks ?? []) {
    const r = blockRamp(b);
    if (r) ramps.push(r);
  }
  const grades = gradeProfile(cfg.pitch, cfg.grades ?? []);

  // Features merge by max, so twin kickers can share a table; each is ≥ 0, so where only
  // one is present this is exactly its height and old takes keep their hashes. Grade
  // changes reshape the slope under all of them, so they add.
  // Max is order-free, so one list does; many features are bucketed so a point only asks the
  // few whose ground it could be on (each exactly 0 outside its extent, so the answer is the same).
  const all: Profile[] = [...kickers, ...walls, ...corners, ...quarters, ...shapes, ...ramps];
  const buckets = all.length >= BUCKET_MIN ? bucketProfiles(all, cfg) : undefined;
  const featureHeight = (x: number, z: number): number => {
    let h = 0;
    if (buckets) {
      const i = buckets.cellAt(x, z);
      if (i >= 0) {
        const end = buckets.start[i + 1] ?? 0;
        for (let k = buckets.start[i] ?? 0; k < end; k++) h = Math.max(h, all[buckets.items[k] ?? 0]?.(x, z) ?? 0);
      }
    } else {
      for (let i = 0; i < all.length; i++) h = Math.max(h, all[i]?.(x, z) ?? 0);
    }
    if (grades) h += grades(x, z);
    return h;
  };

  const field = cfg.field ? (baked ?? buildField(cfg.field)) : undefined;
  const fs: FieldSample = { h: 0, dx: 0, dz: 0 };
  // Only real ground that goes on past the park has anywhere untracked; everything else is piste.
  // A backcountry zone (`untracked`) has no piste at all.
  const untracked = cfg.field?.untracked === true;
  const piste = cfg.field?.dem && cfg.field.around && !untracked ? demField(cfg.field.dem) : undefined;
  // Cliff (cliff.ts): the field stepped where it is steep. Its slope limits as rise over run, once.
  const cliff = field ? cfg.field?.cliff : undefined;
  const gFrom = cliff ? dm.tan((cliff.from * Math.PI) / 180) : 0;
  const gTo = cliff ? dm.tan((cliff.to * Math.PI) / 180) : 0;
  /** The field's height at (x, z), stepped where it is cliff. Leaves the unstepped sample in `fs`. */
  const fieldAt = (f: Field, x: number, z: number): number => {
    sampleField(f, x, z, fs);
    if (!cliff) return fs.h;
    return cliffStep(cliff, x, z, fs.h, cliffWeight(Math.sqrt(fs.dx * fs.dx + fs.dz * fs.dz), gFrom, gTo));
  };
  const groundAt = (x: number, z: number): number => (field ? fieldAt(field, x, z) : z * slope + bank(x));
  const heightAt = (x: number, z: number): number => groundAt(x, z) + featureHeight(x, z);
  // Ridden ground: the field's grid, or the ground beyond it where there is one.
  const reach = field?.beyond ?? field;
  const ridden = (x: number, z: number): boolean =>
    !!reach && x > reach.x0 + reach.cell && x < reach.x0 + (reach.cols - 2) * reach.cell && z < reach.z0 - reach.cell && z > reach.z0 - (reach.rows - 2) * reach.cell;
  const standing = cfg.field && (cfg.field.trees || cfg.field.lifts) ? placeObstacles(cfg.field, groundAt, ridden) : undefined;
  const rails = (cfg.rails ?? []).map((r) => buildRail(r, r.ground ? groundAt : heightAt));
  const faces = [...(cfg.panels ?? []), ...(cfg.blocks ?? []).flatMap(blockFaces)];
  const panels = faces.map((pc) => buildPanel(pc, pc.ground ? groundAt : heightAt));
  // Roofs: a block's top, its height above the snow under it, flat to that snow, a sharp drop at
  // its edges (no difference across them: the edge is a drop, not a steep slope to ride).
  const roofs = (cfg.blocks ?? []).map((b) => inFrame(b.x, b.z, b.yaw, (s, w) => (Math.abs(s) <= b.length / 2 && Math.abs(w) <= b.width / 2 ? b.height : 0)));
  // Nests' decks (features.ts `table`): ridden as solid, drawn as a cap on posts (render/scene.ts),
  // so the snow under them is the ground and the other features alone.
  const decks = (cfg.shapes ?? []).filter((c) => c.kind === 'table').map(shapeProfile);
  const rest: Profile[] = [...kickers, ...walls, ...corners, ...quarters, ...shapes.filter((_, i) => cfg.shapes?.[i]?.kind !== 'table'), ...ramps];
  const bare = (x: number, z: number): number => {
    let h = 0;
    for (let i = 0; i < rest.length; i++) h = Math.max(h, rest[i]?.(x, z) ?? 0);
    return groundAt(x, z) + h + (grades ? grades(x, z) : 0);
  };
  const onDeck = (x: number, z: number): boolean => {
    for (let i = 0; i < decks.length; i++) if ((decks[i]?.(x, z) ?? 0) > 0) return true;
    return false;
  };
  const roofAt = (x: number, z: number): number => {
    let h = 0;
    for (let i = 0; i < roofs.length; i++) h = Math.max(h, roofs[i]?.(x, z) ?? 0);
    return h;
  };

  const overRoof = (x: number, z: number): number => Math.max(featureHeight(x, z), roofAt(x, z));

  const terrain: Terrain = {
    rails,
    panels,
    ground: groundAt,
    snow(x, z, out) {
      terrain.sample(x, z, out);
      if (roofs.length > 0) out.height -= Math.max(0, roofAt(x, z) - featureHeight(x, z));
      const e = 0.05;
      if (decks.length > 0 && (onDeck(x, z) || onDeck(x + e, z) || onDeck(x - e, z) || onDeck(x, z + e) || onDeck(x, z - e))) {
        out.height = bare(x, z);
        out.normal.x = -(bare(x + e, z) - bare(x - e, z)) / (2 * e);
        out.normal.y = 1;
        out.normal.z = -(bare(x, z + e) - bare(x, z - e)) / (2 * e);
        normalize(out.normal);
      }
      return out;
    },
    ...(field ? { field } : {}),
    ...(standing?.obstacles ? { obstacles: standing.obstacles } : {}),
    ...(standing?.lifts.length ? { lifts: standing.lifts } : {}),
    ...(standing?.brush ? { brush: standing.brush } : {}),
    sample(x, z, out) {
      const eps = 0.05;
      out.cliff = 0;
      if (field) {
        sampleField(field, x, z, fs);
        out.height = fs.h;
        out.normal.x = -fs.dx;
        out.normal.y = 1;
        out.normal.z = -fs.dz;
        const w = cliff ? cliffWeight(Math.sqrt(fs.dx * fs.dx + fs.dz * fs.dz), gFrom, gTo) : 0;
        if (cliff && w > 0) {
          // Stepped: the height, and the slope by central difference — a ledge is near level, a
          // riser near vertical, whatever the ground under them.
          out.height = cliffStep(cliff, x, z, fs.h, w);
          out.cliff = w;
          const e = 0.1;
          out.normal.x = -(fieldAt(field, x + e, z) - fieldAt(field, x - e, z)) / (2 * e);
          out.normal.z = -(fieldAt(field, x, z + e) - fieldAt(field, x, z - e)) / (2 * e);
        }
      } else {
        out.height = z * slope + bank(x);
        // Analytic gradient: dh/dx from the bank, dh/dz from the pitch.
        const dhdx = (bank(x + eps) - bank(x - eps)) / (2 * eps);
        out.normal.x = -dhdx;
        out.normal.y = 1;
        out.normal.z = -slope;
      }

      // Features on top, by central difference — only near one, so the plain slope stays
      // bit-identical to before features existed and old takes keep their hashes.
      const kh = featureHeight(x, z);
      // On a roof the ground is flat to the snow under it: no feature slope (a ramp meets it
      // flat; anything else under a roof is buried). Above it, the feature is the ground: a drift
      // up a stand's rows has its own slope.
      const roof = roofs.length > 0 ? roofAt(x, z) : 0;
      if (roof > 0 && roof >= kh) out.height += roof;
      else if (roof > 0) {
        // Its slope against the roof, not the snow under it: where the feature ends inside the
        // roof, the ground is the roof, not a drop to the snow.
        out.height += kh;
        out.normal.x -= (overRoof(x + eps, z) - overRoof(x - eps, z)) / (2 * eps);
        out.normal.z -= (overRoof(x, z + eps) - overRoof(x, z - eps)) / (2 * eps);
      } else if (
        kh !== 0 ||
        featureHeight(x, z + eps) !== 0 ||
        featureHeight(x, z - eps) !== 0 ||
        featureHeight(x + eps, z) !== 0 ||
        featureHeight(x - eps, z) !== 0
      ) {
        out.height += kh;
        out.normal.x -= (featureHeight(x + eps, z) - featureHeight(x - eps, z)) / (2 * eps);
        out.normal.z -= (featureHeight(x, z + eps) - featureHeight(x, z - eps)) / (2 * eps);
      }
      normalize(out.normal);

      out.surface = 'snow';
      out.faceX = 0;
      out.faceZ = 0;
      out.groomed = piste ? groomedAt(piste, x, z) : untracked ? 0 : 1;
      out.hip = 0;
      for (let i = 0; i < hips.length; i++) if ((hips[i]?.(x, z) ?? 0) > 0) out.hip = 1;
      for (let i = 0; i < walls.length; i++) if ((walls[i]?.(x, z) ?? 0) > 0) out.surface = 'wall';
      for (let i = 0; i < quarters.length; i++) {
        const q = quarters[i];
        if (!q || q(x, z) <= 0) continue;
        out.surface = 'quarter';
        // Down the pipe's own gradient is back into it.
        const gx = (q(x + eps, z) - q(x - eps, z)) / (2 * eps);
        const gz = (q(x, z + eps) - q(x, z - eps)) / (2 * eps);
        const g = Math.sqrt(gx * gx + gz * gz);
        if (g > 1e-9) {
          out.faceX = -gx / g;
          out.faceZ = -gz / g;
        }
      }
      return out;
    },
  };
  return terrain;
}

type Profile = (x: number, z: number) => number;

const BUCKET_MIN = 8; // features before bucketing pays; fewer (the kit's test slopes) just loop
const BUCKET_CELL = 16; // m
const SCAN_STEP = 2; // m between samples when measuring a feature's extent
const SCAN_MARGIN = 4; // m added round what the scan found
const SCAN_FINE_STEP = 0.25; // m, the second look when the first found nothing
const SCAN_FINE_REACH = 12; // m round the origin
const SCAN_REACH = 160; // m searched round the feature's origin

/**
 * Features per grid cell: each feature's extent is measured once by sampling it (every feature
 * is one connected lump, so a 2 m scan plus a 4 m margin can't miss its edge), then listed in
 * every cell its box touches. Flat arrays, so lookups on the tick path don't allocate.
 */
function bucketProfiles(all: Profile[], cfg: SlopeConfig): { cellAt(x: number, z: number): number; start: Int32Array; items: Int32Array } {
  // The origin each profile is built round: scan from there.
  const origins: [number, number][] = [];
  for (const k of cfg.kickers ?? (cfg.kicker ? [cfg.kicker] : [])) origins.push([k.x, k.z]);
  for (const w of cfg.walls ?? []) origins.push([w.x, w.z]);
  for (const c of cfg.corners ?? []) origins.push([c.x, c.z]);
  for (const q of cfg.quarters ?? []) origins.push([q.x, q.z]);
  for (const s of cfg.shapes ?? []) origins.push([s.x, s.z]);
  // Ramps, in the order createSlope adds them: panels' then blocks', only those that have one.
  for (const p of cfg.panels ?? []) if (p.ramp) origins.push([p.x, p.z]);
  for (const b of cfg.blocks ?? []) if (b.ramp) origins.push([b.x, b.z]);
  const boxes = all.map((p, i) => {
    const [ox, oz] = origins[i] ?? [0, 0];
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (let x = ox - SCAN_REACH; x <= ox + SCAN_REACH; x += SCAN_STEP) {
      for (let z = oz - SCAN_REACH; z <= oz + SCAN_REACH; z += SCAN_STEP) {
        if (p(x, z) === 0) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    }
    // A feature thinner than the step can sit between samples: look again, finely, round its origin.
    if (!Number.isFinite(x0)) {
      for (let x = ox - SCAN_FINE_REACH; x <= ox + SCAN_FINE_REACH; x += SCAN_FINE_STEP) {
        for (let z = oz - SCAN_FINE_REACH; z <= oz + SCAN_FINE_REACH; z += SCAN_FINE_STEP) {
          if (p(x, z) === 0) continue;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (z < z0) z0 = z;
          if (z > z1) z1 = z;
        }
      }
    }
    return [x0 - SCAN_MARGIN, x1 + SCAN_MARGIN, z0 - SCAN_MARGIN, z1 + SCAN_MARGIN] as const;
  });
  let gx0 = Infinity;
  let gz0 = Infinity;
  let gx1 = -Infinity;
  let gz1 = -Infinity;
  for (const [x0, x1, z0, z1] of boxes) {
    if (!Number.isFinite(x0)) continue;
    gx0 = Math.min(gx0, x0);
    gx1 = Math.max(gx1, x1);
    gz0 = Math.min(gz0, z0);
    gz1 = Math.max(gz1, z1);
  }
  const cols = Math.max(1, Math.ceil((gx1 - gx0) / BUCKET_CELL));
  const rows = Math.max(1, Math.ceil((gz1 - gz0) / BUCKET_CELL));
  const lists: number[][] = Array.from({ length: cols * rows }, () => []);
  boxes.forEach(([x0, x1, z0, z1], i) => {
    if (!Number.isFinite(x0)) return;
    for (let r = Math.floor((z0 - gz0) / BUCKET_CELL); r <= Math.floor((z1 - gz0) / BUCKET_CELL); r++) {
      for (let c = Math.floor((x0 - gx0) / BUCKET_CELL); c <= Math.floor((x1 - gx0) / BUCKET_CELL); c++) {
        if (r >= 0 && r < rows && c >= 0 && c < cols) lists[r * cols + c]?.push(i);
      }
    }
  });
  const start = new Int32Array(cols * rows + 1);
  lists.forEach((l, i) => (start[i + 1] = (start[i] ?? 0) + l.length));
  const items = new Int32Array(start[cols * rows] ?? 0);
  lists.forEach((l, i) => l.forEach((f, k) => (items[(start[i] ?? 0) + k] = f)));
  return {
    start,
    items,
    cellAt(x, z) {
      const c = Math.floor((x - gx0) / BUCKET_CELL);
      const r = Math.floor((z - gz0) / BUCKET_CELL);
      return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c;
    },
  };
}

/**
 * Kicker height above the slope, along s = metres downhill past its start. The transition
 * is a circular arc so the rider is loaded smoothly into the lip; its radius follows from
 * lip height and angle (H = R(1 − cos θ), run-in L = R sin θ).
 */
function kickerProfile(k: KickerConfig): Profile {
  const radius = k.lipHeight / (1 - dm.cos(k.lipAngle));
  const runIn = radius * dm.sin(k.lipAngle);
  const deckEnd = runIn + k.deckLength;

  // Park landing geometry: knuckle arc, straight landing, run-out arc. Each arc turns
  // through `landingAngle`, so the knuckle drops Rk(1 − cos α) over Rk sin α and the
  // run-out the same with its own radius; the straight covers the height left between.
  const alpha = k.landingAngle ?? 0;
  const park = alpha > 0;
  const rk = k.knuckleRadius ?? 0;
  const rb = k.runoutRadius ?? 0;
  const knuckleLen = park ? rk * dm.sin(alpha) : 0;
  const knuckleDrop = park ? rk * (1 - dm.cos(alpha)) : 0;
  const runoutLen = park ? rb * dm.sin(alpha) : 0;
  const runoutRise = park ? rb * (1 - dm.cos(alpha)) : 0;
  const slopeAlpha = park ? dm.tan(alpha) : 0;
  // The landing starts at the knuckle: the lip's height on a table, its own on a gap jump.
  const top = k.knuckleHeight ?? k.lipHeight;
  const straightLen = park ? Math.max(0, top - knuckleDrop - runoutRise) / slopeAlpha : 0;
  // A step-up holds its top flat for `topLength` before the knuckle: somewhere to land.
  const landStart = deckEnd + (k.topLength ?? 0);
  const knuckleEnd = landStart + knuckleLen;
  const straightEnd = knuckleEnd + straightLen;
  const end = park ? straightEnd + runoutLen : deckEnd + (k.landingLength ?? 0);

  // Deck and landing height at s ≥ runIn, park landing only (a wide table implies one).
  const tableHeight = (s: number): number => {
    if (s < landStart) return top;
    if (s < knuckleEnd) {
      const u = s - landStart;
      return top - (rk - Math.sqrt(rk * rk - u * u));
    }
    if (s < straightEnd) return top - knuckleDrop - (s - knuckleEnd) * slopeAlpha;
    const u = end - s;
    return rb - Math.sqrt(rb * rb - u * u);
  };

  const deckHalf = (k.deckWidth ?? k.width) * 0.5;
  const fade = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

  const back = k.backLength ?? k.lipHeight * 0.4;
  const tilt = dm.tan(k.tilt ?? 0);
  const low = tilt >= 0 ? 1 : -1; // the side of its width the ground falls to

  return (x: number, z: number): number => {
    const s = k.z - z;
    if (s <= 0 || s >= end) return 0;
    if (k.knuckleHeight !== undefined) {
      // Gap jump: the takeoff at its own width, its back dropping steeply to the slope; the
      // landing hill at the deck's width, rising from the lip to the knuckle (flat at both
      // ends, so it meets the slope and the knuckle without a crease). The higher wins.
      const dx = Math.abs(x - k.x);
      let takeoff = 0;
      if (s < runIn) takeoff = radius - Math.sqrt(radius * radius - s * s);
      else if (s < runIn + back) takeoff = k.lipHeight * (1 - fade((s - runIn) / back));
      if (tilt !== 0) takeoff *= 1 + Math.max(0, (x - k.x + low * k.width * 0.5) * tilt) / k.lipHeight;
      takeoff *= fade(1 - (dx - k.width * 0.5) / k.sideTaper);
      let hill = 0;
      if (s > runIn) {
        let along = s < deckEnd ? top * fade((s - runIn) / Math.max(deckEnd - runIn, 1e-3)) : tableHeight(s);
        if (tilt !== 0 && top > 0) along *= 1 + Math.max(0, (x - k.x + low * deckHalf) * tilt) / top;
        hill = along * fade(1 - (dx - deckHalf) / (k.deckTaper ?? k.sideTaper));
      }
      return takeoff > hill ? takeoff : hill;
    }
    if (k.deckWidth !== undefined) {
      // Takeoff at its own width; table and landing at the deck's, its uphill face fading
      // in beside the takeoff. The wider of the two wins.
      const dx = Math.abs(x - k.x);
      let takeoff = 0;
      if (s < runIn) takeoff = (radius - Math.sqrt(radius * radius - s * s)) * fade(1 - (dx - k.width * 0.5) / k.sideTaper);
      let table = 0;
      const deckTaper = k.deckTaper ?? k.sideTaper;
      // With `deckTaper` set the face is beside the takeoff only: in front of it, it would
      // sit on the ramp's last metres and round the lip off. Without, the older rule stands
      // so takes recorded on it replay.
      const front = k.deckTaper !== undefined && s < runIn && dx <= k.width * 0.5;
      if (s >= runIn - deckTaper && !front) {
        const along = s < runIn ? k.lipHeight * fade(1 - (runIn - s) / deckTaper) : tableHeight(s);
        table = along * fade(1 - (dx - deckHalf) / deckTaper);
      }
      return takeoff > table ? takeoff : table;
    }
    const side = Math.abs(x - k.x) - k.width * 0.5;
    if (side >= k.sideTaper) return 0;
    let h: number;
    if (s < runIn) h = radius - Math.sqrt(radius * radius - s * s);
    else if (s < deckEnd) h = k.lipHeight;
    else if (!park) h = k.lipHeight * (1 - (s - deckEnd) / (k.landingLength ?? 1));
    else if (s < knuckleEnd) {
      const u = s - deckEnd;
      h = k.lipHeight - (rk - Math.sqrt(rk * rk - u * u));
    } else if (s < straightEnd) h = k.lipHeight - knuckleDrop - (s - knuckleEnd) * slopeAlpha;
    else {
      const u = end - s; // distance still to go to the slope
      h = rb - Math.sqrt(rb * rb - u * u);
    }
    if (side > 0) {
      const t = 1 - side / k.sideTaper;
      h *= t * t * (3 - 2 * t); // smoothstep, so the sides roll off rather than cliff
    }
    return h;
  };
}

/** Wall height above the slope: transition arc, straight face, flat top, back face. */
function wallProfile(w: WallConfig): Profile {
  const r = w.radius;
  const arcLen = r * dm.sin(w.angle);
  const arcRise = r * (1 - dm.cos(w.angle));
  const steep = dm.tan(w.angle);
  const faceEnd = arcLen + Math.max(0, w.height - arcRise) / steep;
  const topEnd = faceEnd + w.top;
  const backEnd = topEnd + w.height / steep;
  return (x: number, z: number): number => {
    const u = (x - w.x) * w.side;
    const s = w.z - z;
    if (u <= 0 || u >= backEnd || s <= 0 || s >= w.length) return 0;
    let h: number;
    if (u < arcLen) h = r - Math.sqrt(r * r - u * u);
    else if (u < faceEnd) h = arcRise + (u - arcLen) * steep;
    else if (u < topEnd) h = w.height;
    else h = w.height - (u - topEnd) * steep;
    const end = Math.min(s, w.length - s);
    if (end < w.taper) {
      const t = end / w.taper;
      h *= t * t * (3 - 2 * t);
    }
    return h;
  };
}

/**
 * Height the grade changes add to the constant-pitch plane. The slope's tan ramps linearly
 * across each blend, so its integral is a parabola there and a straight line past it —
 * rounded in, constant grade out. Negative below a steepening, which is why the feature
 * test in `sample` is `!== 0` rather than `> 0`. Null when there are none.
 */
function gradeProfile(pitch: number, grades: GradeConfig[]): Profile | null {
  if (grades.length === 0) return null;
  const at: number[] = [];
  const blend: number[] = [];
  const step: number[] = []; // change in tan(pitch) at each break
  let prev = dm.tan(pitch);
  for (const g of grades) {
    const next = dm.tan(g.pitch);
    at.push(-g.z);
    blend.push(Math.max(g.blend, 1e-6));
    step.push(next - prev);
    prev = next;
  }
  return (_x: number, z: number): number => {
    const s = -z; // m downhill
    let drop = 0;
    for (let i = 0; i < at.length; i++) {
      const w = blend[i] ?? 1;
      const u = s - (at[i] ?? 0);
      const ramp = u <= -w / 2 ? 0 : u >= w / 2 ? u : ((u + w / 2) * (u + w / 2)) / (2 * w);
      drop += (step[i] ?? 0) * ramp;
    }
    return -drop;
  };
}

/** Corner height above the slope: max of the takeoff and the three-sided landing. */
function cornerProfile(c: HipConfig): Profile {
  if (c.hip) return hipProfile(c, c.hip);
  const radius = c.lipHeight / (1 - dm.cos(c.lipAngle));
  const runIn = radius * dm.sin(c.lipAngle);
  const deckEnd = runIn + c.deckLength;
  const halfDeck = c.deckWidth * 0.5;

  // Landing as a function of distance d past the deck's edge, as on a park kicker.
  const alpha = c.landingAngle;
  const rk = c.knuckleRadius;
  const rb = c.runoutRadius;
  const knuckleLen = rk * dm.sin(alpha);
  const knuckleDrop = rk * (1 - dm.cos(alpha));
  const runoutLen = rb * dm.sin(alpha);
  const runoutRise = rb * (1 - dm.cos(alpha));
  const steep = dm.tan(alpha);
  const straightLen = Math.max(0, c.lipHeight - knuckleDrop - runoutRise) / steep;
  const straightEnd = knuckleLen + straightLen;
  const end = straightEnd + runoutLen;
  const landing = (d: number): number => {
    if (d <= 0) return c.lipHeight;
    if (d >= end) return 0;
    if (d < knuckleLen) return c.lipHeight - (rk - Math.sqrt(rk * rk - d * d));
    if (d < straightEnd) return c.lipHeight - knuckleDrop - (d - knuckleLen) * steep;
    const u = end - d;
    return rb - Math.sqrt(rb * rb - u * u);
  };

  return (x: number, z: number): number => {
    const s = c.z - z;
    if (s <= 0 || s >= deckEnd + end) return 0;
    const dx = Math.abs(x - c.x);
    if (dx >= halfDeck + end) return 0;

    // Takeoff: the kicker's arc, sides rolled off.
    let takeoff = 0;
    const side = dx - c.width * 0.5;
    if (s < runIn && side < c.sideTaper) {
      takeoff = radius - Math.sqrt(radius * radius - s * s);
      if (side > 0) {
        const t = 1 - side / c.sideTaper;
        takeoff *= t * t * (3 - 2 * t);
      }
    }

    // Deck and landings, from the lip on; uphill of it the side landings fade in so their
    // ends slope rather than stand as walls beside the takeoff.
    const outX = Math.max(0, dx - halfDeck);
    const outS = Math.max(0, s - deckEnd);
    let land = landing(c.squareCorners ? Math.max(outX, outS) : Math.sqrt(outX * outX + outS * outS));
    if (s < runIn) {
      const t = Math.max(0, 1 - (runIn - s) / (c.deckTaper ?? c.sideTaper));
      land *= t * t * (3 - 2 * t);
      // With `deckTaper` set, only the side landings reach uphill of the lip: in front of the
      // deck the fade would sit on the takeoff itself — a bulge over a long fade, a step over
      // a short one. Without it the older rule stands, so takes recorded on it replay.
      if (c.deckTaper !== undefined && outX <= 0) land = 0;
    }
    return takeoff > land ? takeoff : land;
  };
}

/** Quarter-pipe height above the slope: transition arc, near-vertical face, deck, back drop. */
/** A profile cut off on the far side of a line — a mitred corner. */
function mitred(m: [number, number, number, number] | undefined, p: Profile): Profile {
  if (!m) return p;
  const [mx, mz, nx, nz] = m;
  return (x, z) => ((x - mx) * nx + (z - mz) * nz > 0 ? 0 : p(x, z));
}

function quarterProfile(q: QuarterConfig): Profile {
  const r = q.radius;
  const arcLen = r * dm.sin(q.angle);
  const arcRise = r * (1 - dm.cos(q.angle));
  const steep = dm.tan(q.angle);
  const faceEnd = arcLen + Math.max(0, q.height - arcRise) / steep;
  const deckEnd = faceEnd + q.deck;
  const back = q.backAngle === undefined ? steep : dm.tan(q.backAngle);
  const backEnd = deckEnd + q.height / back;
  const across = q.side ?? 0;
  return (x: number, z: number): number => {
    // s runs up the transition; `side` is how far past the pipe's end, along the coping.
    const s = across === 0 ? q.z - z : across * (x - q.x);
    if (s <= 0 || s >= backEnd) return 0;
    const w = across === 0 ? x - q.x : z - q.z;
    // A joined end runs on a width past the section, for the mitre to cut.
    const joined = q.joinEnd !== undefined && w * q.joinEnd > 0;
    const side = joined ? (Math.abs(w) > q.width * 1.5 ? q.sideTaper : 0) : Math.abs(w) - q.width * 0.5;
    if (side >= q.sideTaper) return 0;
    let h: number;
    if (s < arcLen) h = r - Math.sqrt(r * r - s * s);
    else if (s < faceEnd) h = arcRise + (s - arcLen) * steep;
    else if (s < deckEnd) h = q.height;
    else h = q.height - (s - deckEnd) * back;
    if (side > 0) {
      const t = 1 - side / q.sideTaper;
      h *= t * t * (3 - 2 * t);
    }
    return h;
  };
}
