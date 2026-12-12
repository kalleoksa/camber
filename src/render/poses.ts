import { neutralDrivers, type RigDrivers } from './rig.ts';

/**
 * Anchor poses (design §7.8). Presets of the driver vector, not skeleton keyframes —
 * invariant 3 permits them precisely because they stay composable. If one ever needs a
 * *timeline*, it has become a clip and the invariant broke.
 *
 * **Deliberately reset to grab coordinates only.** Every body pose in here was previously
 * my guess, and each one measured inside its bands while reading as a crash. What is
 * factual is the grab coordinate — which hand, which edge, where along the board — and that
 * comes from `grabs.md`. The pose is the author's to build on the sliders and save.
 *
 * So each grab below sets `(hand, edge, t, grip)` and nothing else. The body stays neutral.
 * Pick one, pose it, `save pose`, and the JSON can come back in here as a real anchor.
 */
function pose(overrides: Partial<RigDrivers>): RigDrivers {
  return { ...neutralDrivers(), ...overrides };
}

export const ANCHORS: Record<string, RigDrivers> = {
  /** Standing, no grab. Authored. The zero everything else departs from. */
  neutral: pose({
    frontHandEdge: 0.26,
    frontHandT: 0.36,
    backHandEdge: 0.02,
    backHandT: 0.36,
    headYaw: 0.94, // looking down the hill rather than straight across the board
    frontShoulderSwing: -0.24,
    frontShoulderOut: -0.19,
    frontElbow: 0.54,
    frontElbowPole: -3.1,
    backShoulderSwing: -0.08,
    backShoulderOut: -0.27,
    backElbow: 0.62,
    backElbowPole: -0.2,
  }),

  /**
   * Knees deep, weight centred — the pop wind-up. Authored.
   *
   * Also the base of every grab transition (`blendToGrab` in main.ts), so changing it moves
   * all eight paths, not just this pose. Re-check the dense path sweep after touching it.
   */
  crouch: pose({
    hipX: 0.17,
    hipY: -0.34,
    hipZ: 0.01,
    hipYaw: 0.03,
    pelvisPitch: 0.4,
    hipRoll: 0,
    spineBend: 0.66,
    spineSide: -0.02,
    spineTwist: 0,
    spineCurl: 0.3,
    frontHandEdge: -0.09,
    frontHandT: 0.62,
    backHandEdge: 0,
    backHandT: 0.34,
    frontGrip: 0,
    backGrip: 0,
    boardPitch: 0,
    tweakRoll: 0,
    headYaw: 0.94,
    headPitch: 0,
    kneeSplay: 0.62,
    stanceScale: 1,
    frontShoulderSwing: 0.04,
    frontShoulderOut: -0.58,
    frontElbow: 0.88,
    frontElbowPole: -3.1,
    backShoulderSwing: 0.36,
    backShoulderOut: -0.71,
    backElbow: 0.62,
    backElbowPole: -0.68,
    shifty: 0,
  }),

  // --- rail slides (docs: slide plan) — first pass from reference photos, refine in pose
  // mode. Blended in play by how far across the rail the board is and where the contact
  // is (scene.ts); the balance lean rides on top, so a sketchy slide still reads.

  /**
   * Backside boardslide — board across the rail, travelling toward the toes. Authored by
   * you in pose mode. Its `shifty` (board yawed under the body) is how the body's turn
   * against the board was posed; in play the sim owns the board, so scene.ts applies it
   * as hip yaw instead. Board attitude and hand coordinates here only show in pose mode.
   */
  backsideBoardslide: pose({
    hipX: -0.13,
    hipY: -0.15,
    hipZ: 0,
    hipYaw: 0.05,
    pelvisPitch: 0.42,
    hipRoll: 0.37,
    spineBend: 0.77,
    spineSide: -0.265, // was −0.59: the chest leant into the back thigh 5 cm (npm run grabs)
    spineTwist: 0.08,
    frontHandEdge: -0.8,
    frontHandT: 0.74,
    backHandEdge: 0,
    backHandT: 0.39,
    frontGrip: 0,
    backGrip: 0,
    boardPitch: 0.13,
    tweakRoll: 0.41,
    headYaw: 0.09,
    headPitch: -0.03,
    kneeSplay: 0.39,
    stanceScale: 1.07,
    frontShoulderSwing: 1.73,
    frontShoulderOut: 1.4,
    frontElbow: 0.48,
    frontElbowPole: -3.03,
    backShoulderSwing: -0.16,
    backShoulderOut: -1,
    backElbow: 0.4,
    backElbowPole: -0.2,
    shifty: -0.65,
  }),

  /**
   * Frontside boardslide — board across the rail, travelling toward the heels (blind).
   * Authored by you in pose mode; `shifty` as above.
   */
  frontsideBoardslide: pose({
    hipX: -0.04,
    hipY: -0.01,
    hipZ: 0.12,
    hipYaw: 0.03,
    pelvisPitch: -0.05,
    hipRoll: -0.03,
    spineBend: 0.28,
    spineSide: 0,
    spineTwist: 0.7,
    frontHandEdge: 0.22,
    frontHandT: 0.62,
    backHandEdge: 0,
    backHandT: 0.34,
    frontGrip: 0,
    backGrip: 0,
    boardPitch: 0.05,
    tweakRoll: 0,
    headYaw: 1.4,
    headPitch: 0.45,
    kneeSplay: 0.06,
    stanceScale: 0.97,
    frontShoulderSwing: 0.4,
    frontShoulderOut: -1,
    frontElbow: 0.28,
    frontElbowPole: -2.97,
    backShoulderSwing: -0.12,
    backShoulderOut: -0.9,
    backElbow: 0.3,
    backElbowPole: -0.2,
    shifty: -0.97,
  }),

  /**
   * Weight on the nose over the rail — nose press or noseslide. Chest and eyes over the
   * nose, front hand reaching toward it, back arm out toward the tail for balance. A tail
   * press is this mirrored.
   */
  // Rail arms: ShoulderOut is negative for out-to-the-side. These three were seeded with
  // positive Out, which draws the arm across the body — both forearms sat in the chest.
  press: pose({
    hipY: -0.18,
    pelvisPitch: 0.2,
    spineBend: 0.45,
    spineSide: 0.275, // was 0.35: the chest leant into the front thigh 2 cm (npm run grabs)
    headYaw: 0.9,
    kneeSplay: 0.55,
    frontShoulderSwing: 0.3,
    frontShoulderOut: -1,
    frontElbow: 0.35,
    frontElbowPole: -3.1,
    backShoulderSwing: 0.3,
    backShoulderOut: -1,
    backElbow: 0.35,
    backElbowPole: -0.2,
  }),

  /**
   * Nose blunt — board across the rail with the rail under the front foot, the board stood
   * up on it, tail high. Hips over the front foot, upper body upright and leaning back
   * against the pitch, arms out for balance. A blunt (rail under the back foot) is this
   * mirrored. Seeded from the press — refine in pose mode against footage.
   */
  noseBlunt: pose({
    hipY: -0.12,
    hipZ: 0.06,
    pelvisPitch: 0.05,
    spineBend: 0.2,
    spineSide: 0.12,
    headYaw: 0.9,
    headPitch: 0.15,
    kneeSplay: 0.5,
    frontShoulderSwing: 0.35,
    frontShoulderOut: -1.1,
    frontElbow: 0.35,
    frontElbowPole: -3.1,
    backShoulderSwing: 0.2,
    backShoulderOut: -1.1,
    backElbow: 0.35,
    backElbowPole: -0.2,
  }),

  /**
   * Noseslide — board across the rail with the rail out at the nose. Low, chest folded over
   * the rail end, front arm reaching along it, back arm high behind. A tailslide is this
   * mirrored. Seeded from the press — refine in pose mode against footage.
   */
  noseslide: pose({
    hipY: -0.24,
    pelvisPitch: 0.25,
    spineBend: 0.55,
    spineSide: 0.275, // was 0.45: the chest leant into the front thigh 3 cm (npm run grabs)
    headYaw: 0.95,
    kneeSplay: 0.6,
    frontShoulderSwing: 0.5,
    frontShoulderOut: -0.7,
    frontElbow: 0.2,
    frontElbowPole: -3.1,
    backShoulderSwing: -0.2,
    backShoulderOut: -1.2,
    backElbow: 0.35,
    backElbowPole: -0.2,
  }),

  // --- grab coordinates, bodies unposed (grabs.md §3) -------------------------------
  // `t` runs tail 0 to nose 1. `edge` is −1 heel, +1 toe, matching state.edge's sign.

  /** Back hand, toe edge, t ≈ 0.43. Authored. The easiest grab — the toe edge comes up to it. */
  indy: pose({
    hipX: 0.202,
    hipY: -0.67, // was −0.6: the hand reaches the board, at rest and on the way in from the crouch
    hipZ: -0.11,
    hipYaw: 0.16,
    pelvisPitch: 0.122,
    hipRoll: 0.307, // was −0.03; with the twist, side lean, curl, hipX, pitch, splay and shifty, the thighs out of the chest, the back arm off the back thigh and the back shin off the belly (npm run grabs)
    spineBend: 0.32,
    spineSide: -0.24,
    spineTwist: 0.702,
    spineCurl: 0.185,
    frontHandEdge: -0.28,
    frontHandT: 0.34,
    backHandEdge: 1,
    backHandT: 0.43,
    frontGrip: 0,
    backGrip: 1,
    boardPitch: -0.16,
    tweakRoll: 0,
    headYaw: 0.18,
    headPitch: -0.07,
    kneeSplay: 0.463,
    stanceScale: 1.06,
    frontShoulderSwing: 0.33,
    frontShoulderOut: -0.56,
    frontElbow: 0.51,
    frontElbowPole: -2.7,
    backShoulderSwing: 0.77,
    backShoulderOut: -0.09,
    backElbow: 0.37,
    backElbowPole: -3.1,
    shifty: -0.19, // was −0.34
  }),

  /**
   * Front hand, toe edge, t ≈ 0.54. **Authored on the sliders, not derived** — these are the
   * author's numbers, saved out of pose mode, and they are the record. The first anchor in
   * here that is a pose rather than a reconstruction of what one should measure.
   *
   * Note `backGrip` at 0.25: the free hand is drawn a quarter of the way toward a point near
   * the tail rather than left where the arm joints put it. Partial grip works as a hand
   * placement control, which was not what it was built for but is a fair use of it.
   */
  mute: pose({
    // Hips, fold and curl set by grab-path search (npm run grabs): the chest folded at the
    // hips sat 13 cm into the back thigh; it rounds at the upper back instead.
    hipX: 0.205,
    hipY: -0.65,
    hipZ: 0.065,
    hipYaw: -0.07,
    pelvisPitch: 0.095,
    hipRoll: -0.195, // was −0.495: the front trouser cuff sat 3 cm under the deck (npm run clip)
    spineBend: 0.14,
    spineSide: -0.1,
    spineTwist: -0.531,
    spineCurl: 0.38,
    frontHandEdge: 1,
    frontHandT: 0.54,
    backHandEdge: -0.24,
    backHandT: 0.16,
    frontGrip: 1,
    backGrip: 0,
    boardPitch: 0.34,
    tweakRoll: -0.61,
    headYaw: 0.37,
    headPitch: -0.07,
    kneeSplay: 0.485,
    stanceScale: 1,
    frontShoulderSwing: 0.21,
    frontShoulderOut: -0.78, // was −0.48; with the elbow, swing and pole below and the twist, the forearm goes in round the belly and thigh, not through them (npm run grabs)
    frontElbow: 0.33,
    frontElbowPole: -0.15,
    backShoulderSwing: 0.93,
    backShoulderOut: -0.71,
    backElbow: 1.87,
    backElbowPole: 0,
    shifty: 0.33,
    turn: 0.37,
  }),

  /**
   * Front hand, heel edge, t ≈ 0.55. Authored. Board under the rider rather than behind.
   * Re-authored: the front arm is now steered through its own shoulder rather than left to
   * fall out of the hand target, and the trailing arm is up and out as the counterweight.
   */
  melon: pose({
    hipX: 0.155, // was 0.05, then 0.1, 0.145; with kneeSplay, the back trouser cuff out from under the deck (npm run clip)
    hipY: -0.65, // was −0.55: with hipX, the hand reaches the board (in play it was 8% short) and the knee stays above the deck
    hipZ: -0.29,
    hipYaw: -0.59,
    pelvisPitch: 0.65,
    hipRoll: -0.1,
    spineBend: 0.3,
    spineSide: 0.3,
    spineTwist: 0.81,
    spineCurl: 0,
    frontHandEdge: -1,
    frontHandT: 0.55,
    backHandEdge: -0.35,
    backHandT: 0.26,
    frontGrip: 1,
    backGrip: 0,
    boardPitch: 0.31,
    tweakRoll: 0.35,
    headYaw: 0.79,
    headPitch: 0,
    kneeSplay: 0.61,
    stanceScale: 1,
    frontShoulderSwing: -0.6,
    frontShoulderOut: -1,
    frontElbow: 0.65,
    frontElbowPole: -0.47,
    backShoulderSwing: 0.37,
    backShoulderOut: -0.82,
    backElbow: 0.78,
    backElbowPole: -0.3,
    shifty: -0.51,
    turn: 0,
  }),

  /**
   * Front hand, heel edge. Authored — and note the author put `t` at 0.83, well toward the
   * nose, not the 0.5 the reference predicted and not melon's coordinate either. So the
   * "method and melon are the same grab" claim does not survive contact with the sliders:
   * this method reaches much further forward. Worth reconciling in `grabs.md` rather than
   * assuming the doc was right and the pose wrong.
   */
  method: pose({
    hipX: -0.2,
    hipY: -0.72, // was −0.67: in play (shifty on the hips) the hand was 2% short
    hipZ: 0,
    hipYaw: 1.17,
    pelvisPitch: 0.48,
    hipRoll: 0.03,
    spineBend: 0.73,
    spineSide: 0.33,
    spineTwist: 0.21,
    spineCurl: 0,
    frontHandEdge: -1,
    frontHandT: 0.83,
    backHandEdge: 0,
    backHandT: 0.34,
    frontGrip: 1,
    backGrip: 0,
    boardPitch: 0.55,
    tweakRoll: 0.72,
    headYaw: 1.37,
    headPitch: -0.12,
    kneeSplay: 0.34,
    stanceScale: 1,
    frontShoulderSwing: 0.3,
    frontShoulderOut: -0.9,
    frontElbow: 0.61,
    frontElbowPole: -0.34,
    backShoulderSwing: 2.62,
    backShoulderOut: -0.58,
    backElbow: 0.28,
    backElbowPole: -0.27,
    shifty: -0.26,
    turn: -1.01,
  }),

  /**
   * Back hand, heel edge, t ≈ 0.4, arm behind the back leg. Re-posed from three bs 540
   * references: hips over the tail, board a little nose up (26° in the side view; it was 10°
   * nose down, crouched level over the middle), free arm up. Was authored: hipX −0.03,
   * hipY −0.68, hipZ −0.08, hipYaw −0.35, pelvisPitch −0.19, hipRoll −0.35, kneeSplay 0.53,
   * shifty −0.05, boardPitch −0.18, front arm 1.49 / 0.38 / 0.54.
   */
  stalefish: pose({
    hipX: -0.092,
    hipY: -0.659,
    hipZ: -0.235,
    hipYaw: -0.611,
    pelvisPitch: 0.018,
    hipRoll: -0.399,
    spineBend: 0.17,
    spineSide: -0.04,
    spineTwist: -0.772,
    spineCurl: 0,
    frontHandEdge: -0.46,
    frontHandT: 0.29,
    backHandEdge: -1,
    backHandT: 0.39,
    frontGrip: 0,
    backGrip: 1,
    boardPitch: 0.35,
    tweakRoll: 1,
    headYaw: 1.02,
    headPitch: -0.03,
    kneeSplay: 0.204,
    stanceScale: 1,
    frontShoulderSwing: 2.0,
    frontShoulderOut: -0.3,
    frontElbow: 0.3,
    frontElbowPole: -2.97,
    backShoulderSwing: 0.79,
    backShoulderOut: -0.7,
    backElbow: 0.45,
    backElbowPole: 0.35,
    shifty: 0.255,
    turn: 0.7,
  }),

  /**
   * Front hand at the **nose tip** — `t` is 1.0, the very end. Authored. This is the pose the
   * edge taper existed for: at `t` = 1 the two splines have met, so `frontHandEdge` is inert
   * here and the hand lands on the centre line whatever it says. The saved 1 is kept because
   * it is what the author's slider read, not because it does anything.
   */
  nosegrab: pose({
    // Hips over toward the heel edge (was −0.06): folded this deep, the front knee broke ~10 cm
    // down through the deck ahead of the binding. Clear now; the lean and bend below keep the
    // hand on the nose.
    hipX: 0.11,
    hipY: -0.75,
    hipZ: 0.13,
    pelvisPitch: 0.18,
    hipRoll: -0.05,
    spineBend: 0.36,
    spineSide: 0.3, // leaning toward the nose, chasing the hand out
    spineTwist: 0.47,
    frontHandEdge: 1,
    frontHandT: 1,
    frontGrip: 1,
    backHandEdge: 0,
    backHandT: 0.34,
    boardPitch: 0.36,
    tweakRoll: -0.28,
    headYaw: 0.61,
    headPitch: -0.07,
    kneeSplay: 0.5,
    frontElbowPole: 0.05,
    backShoulderSwing: 0.93, // free arm brought down and in from the first pass
    backShoulderOut: -1,
    backElbow: 0.42,
    backElbowPole: 0.13,
  }),

  /** Back hand at the **tail tip** — `t` 0, the mirror coordinate to nosegrab. Authored: tail pulled
   * well down (boardPitch −0.55), body twisted back to it. */
  tailgrab: pose({
    hipX: 0.1,
    hipY: -0.65, // was −0.6: with spineSide below, the hand reaches the tail (was 8% short)
    hipZ: -0.02,
    hipYaw: 0.52,
    pelvisPitch: -0.46,
    hipRoll: -0.3,
    spineBend: 0.03,
    spineSide: -0.13, // was −0.08
    spineTwist: -0.65,
    spineCurl: 0.26,
    frontHandEdge: -0.13,
    frontHandT: 0.13,
    backHandEdge: 1,
    backHandT: 0,
    frontGrip: 0,
    backGrip: 1,
    boardPitch: -0.55,
    tweakRoll: -0.2,
    headYaw: 0.09,
    headPitch: 0.05,
    kneeSplay: 0.53,
    stanceScale: 1,
    // Free (front) arm straight out toward the nose at shoulder height: the X a tail grab makes
    // with the board (docs/slow-spin-reference.md). Was bent to the front knee (swing 0.49,
    // out −1, elbow 1.07).
    frontShoulderSwing: 0.35,
    frontShoulderOut: -1.55,
    frontElbow: 0.05,
    frontElbowPole: -3.1,
    backShoulderSwing: 0.2,
    backShoulderOut: 0.2,
    backElbow: 0.59,
    backElbowPole: -0.81,
    shifty: 0.37,
  }),

  /**
   * Tail grab at full push: boned. The tail comes up to the hip and the nose is kicked down,
   * so the back knee tucks and the front leg straightens (board −74° in the side view, knees
   * 16/130°). The free arm drops low and slack. Stick model 2 blends tailgrab → this by tweak;
   * the board's attitude in play is `grab.tailBonePitch`/`tailBoneRoll`, this pose's is for
   * pose mode. From the Ruka fs 720 reference.
   */
  tailBone: pose({
    hipX: 0.2, // toward the heel (tailgrab's 0.1): with the board this steep the straight front leg cut ~4 cm through the deck
    hipY: -0.55,
    hipZ: -0.12,
    hipYaw: 0.52,
    pelvisPitch: -0.3,
    hipRoll: -0.3,
    spineBend: 0.03,
    spineSide: -0.13,
    spineTwist: -0.65,
    spineCurl: 0.26,
    frontHandEdge: -0.13,
    frontHandT: 0.13,
    backHandEdge: 1,
    backHandT: 0,
    frontGrip: 0,
    backGrip: 1,
    boardPitch: -1.3,
    tweakRoll: -0.4,
    headYaw: 0.09,
    headPitch: 0.05,
    kneeSplay: 0.35,
    stanceScale: 1,
    frontShoulderSwing: 0.25,
    frontShoulderOut: -0.35,
    frontElbow: 0.45,
    frontElbowPole: -3.1,
    backShoulderSwing: 0.2,
    backShoulderOut: 0.2,
    backElbow: 0.59,
    backElbowPole: -0.81,
    shifty: 0.37,
  }),

  /** Front hand, toe edge, t ≈ 0.54. Authored. Toe-side cousin of the method. */
  japan: pose({
    hipX: 0.05,
    hipY: -0.57,
    hipZ: -0.29,
    hipYaw: 0.35,
    pelvisPitch: -0.03,
    hipRoll: 0.81,
    spineBend: 0.22,
    spineSide: -0.24,
    // Twist went −1.02, then +0.47, and settled near square. The −1.02 wound the shoulders
    // away from the grabbing hand, which is what had it 10% out of reach.
    spineTwist: -0.1,
    frontHandEdge: 1,
    frontHandT: 0.55,
    frontGrip: 1,
    backHandEdge: -0.39,
    backHandT: 0.29,
    boardPitch: 0.91,
    tweakRoll: 1,
    headYaw: 0.79,
    headPitch: -0.09,
    kneeSplay: 0.44,
    // The front arm authored through the shoulder, which only became possible once these
    // stopped being dead while gripping. This is the routing over the front leg.
    frontShoulderSwing: 1.02,
    frontShoulderOut: -1.1,
    frontElbow: 0.34,
    frontElbowPole: -0.49,
    backShoulderSwing: 1.93,
    backShoulderOut: -0.14,
    backElbow: 0.68,
    backElbowPole: -0.27,
  }),
};

/**
 * Indy at full push: the nosebone. The front leg goes straight and the nose is pushed down and
 * away (board −45° in the side view, knees 39/141°), the back knee stays tucked up to the hand,
 * the torso comes up nearly upright and the free arm goes overhead. Stick model 2 blends
 * indy → this by tweak; the board's attitude in play is `grab.indyNosebonePitch`/`Roll`, this
 * pose's is for pose mode. From a toe-edge fs 720 indy nosebone reference; hips, lean and yaw
 * found by search on the grab-path page, in pose mode and held in play, so the hand reaches
 * (0.96 held) and nothing overlaps by more than a centimetre.
 */
ANCHORS.indyNosebone = pose({
  hipX: 0.312,
  hipY: -0.42,
  hipZ: -0.1,
  hipYaw: 0.856,
  pelvisPitch: -0.301,
  hipRoll: -0.221,
  spineBend: 0.424,
  spineSide: -0.209,
  spineTwist: 0.702,
  spineCurl: 0.098,
  frontHandEdge: -0.28,
  frontHandT: 0.34,
  backHandEdge: 1,
  backHandT: 0.43,
  frontGrip: 0,
  backGrip: 1,
  boardPitch: -0.78,
  tweakRoll: 0,
  headYaw: 0.18,
  headPitch: -0.07,
  kneeSplay: 0.2, // with hipZ, the tucked back thigh's trouser clear of the deck (was 4 cm under it at 0.33 / −0.14)
  stanceScale: 1.06,
  // Free (front) arm straight up, a little forward.
  frontShoulderSwing: 2.8,
  frontShoulderOut: -0.2,
  frontElbow: 0.1,
  frontElbowPole: -2.7,
  backShoulderSwing: 0.77,
  backShoulderOut: -0.09,
  backElbow: 0.37,
  backElbowPole: -3.1,
  shifty: -0.186,
});

/**
 * Melon at full push: boned. The front leg straightens and the nose goes down and away, the
 * heel edge comes up in the hand so the base turns out (knees 53/122°), the body sits back
 * behind the board and the free arm is thrown straight out toward the tail. Kept apart from the
 * method, which is its own grab: that one is nose up, back leg long. Stick model 2 blends
 * melon → this by tweak; in play the board's attitude is `grab.melonBonePitch`/`Roll`. From a
 * fs 720 melon reference; hips and lean found by search on the grab-path page, in pose mode and held in play (reach 0.97).
 */
ANCHORS.melonBone = pose({
  hipX: -0.067,
  hipY: -0.432,
  hipZ: -0.417,
  hipYaw: -0.946,
  pelvisPitch: 0.998,
  hipRoll: -0.062,
  spineBend: 0.174,
  spineSide: 0.281,
  spineTwist: 0.812,
  spineCurl: 0,
  frontHandEdge: -1,
  frontHandT: 0.55,
  backHandEdge: -0.35,
  backHandT: 0.26,
  frontGrip: 1,
  backGrip: 0,
  boardPitch: -0.63,
  tweakRoll: 0.95,
  headYaw: 0.79,
  headPitch: 0,
  kneeSplay: 0.21,
  stanceScale: 1,
  frontShoulderSwing: -0.6,
  frontShoulderOut: -1,
  frontElbow: 0.65,
  frontElbowPole: -0.47,
  // Free (back) arm straight out toward the tail at shoulder height.
  backShoulderSwing: 0.35,
  backShoulderOut: -1.55,
  backElbow: 0.05,
  backElbowPole: -0.3,
  shifty: -0.489,
  turn: 0,
});

/**
 * Stalefish at full push: nose up. The board comes up nose first in front of the rider (46° in
 * the side view) with the hips over the tail, the back knee tucked by the grabbing hand and the
 * front leg the longer one (knees 105/140°), the free arm thrown up. Stick model 2 blends
 * stalefish → this by tweak; in play the board's attitude is `grab.stalefishBonePitch`/`Roll`.
 * From three bs 540 stalefish references. Milder than the most tweaked of them, on purpose: a
 * first version with the back leg straight and the hips past the front foot was not a shape
 * legs make, and further than this the hand lets go of the edge. Hips and lean found by search
 * on the grab-path page with the pelvis roll, the hips' place and the knees' line limited.
 */
ANCHORS.stalefishBone = pose({
  hipX: -0.249,
  hipY: -0.637,
  hipZ: -0.294,
  hipYaw: -0.827,
  pelvisPitch: -0.038,
  hipRoll: -0.399,
  spineBend: 0.17,
  spineSide: -0.16,
  spineTwist: -0.77,
  spineCurl: 0,
  frontHandEdge: -0.46,
  frontHandT: 0.29,
  backHandEdge: -1,
  backHandT: 0.39,
  frontGrip: 0,
  backGrip: 1,
  boardPitch: 0.8,
  tweakRoll: 1,
  headYaw: 1.02,
  headPitch: -0.03,
  kneeSplay: 0.202,
  stanceScale: 1,
  // Free (front) arm up.
  frontShoulderSwing: 2.5,
  frontShoulderOut: -0.3,
  frontElbow: 0.1,
  frontElbowPole: -2.97,
  backShoulderSwing: 0.79,
  backShoulderOut: -0.7,
  backElbow: 0.45,
  backElbowPole: 0.35,
  shifty: 0.413,
  turn: 0.7,
});

/**
 * Method at full push: boned and arched. The back leg kicks out straight and the nose comes up,
 * the base turns right out, the chest opens back out of its fold and the free arm goes straight
 * up in line with the torso — one long arc from the board to the hand. Stick model 2 blends
 * method → this by tweak; in play the board's attitude is `grab.methodBonePitch`/`Roll`. From a
 * method breakdown reference (board 50° nose up in the side view, knees 109/55°); hips and lean
 * found by search on the grab-path page with the pelvis roll and the knees' line limited.
 */
ANCHORS.methodBone = pose({
  hipX: 0.01,
  hipY: -0.677,
  hipZ: -0.133,
  hipYaw: 0.827,
  pelvisPitch: 0.512,
  hipRoll: 0.186,
  spineBend: 0.301,
  spineSide: 0.307,
  spineTwist: 0.21,
  spineCurl: 0,
  frontHandEdge: -1,
  frontHandT: 0.83,
  backHandEdge: 0,
  backHandT: 0.34,
  frontGrip: 1,
  backGrip: 0,
  boardPitch: 0.87,
  tweakRoll: 1,
  headYaw: 1.37,
  headPitch: -0.12,
  kneeSplay: 0.15,
  stanceScale: 1,
  frontShoulderSwing: 0.3,
  frontShoulderOut: -0.9,
  frontElbow: 0.61,
  frontElbowPole: -0.34,
  backShoulderSwing: 2.8,
  backShoulderOut: -0.3,
  backElbow: 0.05,
  backElbowPole: -0.27,
  shifty: 0.089,
  turn: -1.01,
});

// Stick model 2's own grabs. Authored; board attitude and turn match `grab.<name>Pitch/Roll/Yaw`.
/** Front hand across the body to the toe edge at the tail. Authored (pose_10). */
ANCHORS.seatbelt = pose({
  hipX: 0.052,
  hipY: -0.67,
  hipZ: 0.09,
  hipYaw: -0.89,
  pelvisPitch: -0.42,
  hipRoll: -0.63,
  spineBend: 0.235,
  spineSide: 0.02,
  spineTwist: -0.42,
  spineCurl: -0.1, // was −0.4; with the four above and kneeSplay, the back thigh out of the chest
  frontHandEdge: 1,
  frontHandT: 0.12,
  backHandEdge: -0.24,
  backHandT: 0.16,
  frontGrip: 1,
  backGrip: 0,
  boardPitch: -0.52,
  tweakRoll: -0.37,
  headYaw: 1.03,
  headPitch: 0.14,
  kneeSplay: 0.487,
  stanceScale: 1,
  frontShoulderSwing: -0.28,
  frontShoulderOut: -1,
  frontElbow: 0.54,
  frontElbowPole: -0.13,
  backShoulderSwing: 0.45,
  backShoulderOut: -1,
  backElbow: 1.07,
  backElbowPole: 0.27,
  shifty: 0.1,
  turn: 0.82,
});
/** Back hand to the toe edge at the nose. Authored (pose_11). */
ANCHORS.crail = pose({
  hipX: 0.2,
  hipY: -0.71,
  hipZ: 0.05,
  hipYaw: 0.55,
  pelvisPitch: 0.39,
  hipRoll: -0.23,
  spineBend: 0.63,
  spineSide: -0.14,
  spineTwist: 0.47,
  spineCurl: 0.07,
  frontHandEdge: -1,
  frontHandT: 0.02,
  backHandEdge: 1,
  backHandT: 0.99,
  frontGrip: 0,
  backGrip: 1,
  boardPitch: 0.82,
  tweakRoll: -0.2,
  headYaw: 0.18,
  headPitch: -0.07,
  kneeSplay: 0.76,
  stanceScale: 1.06,
  frontShoulderSwing: 0.33,
  frontShoulderOut: -1,
  frontElbow: 0.51,
  frontElbowPole: -2.7,
  backShoulderSwing: 0.77,
  backShoulderOut: -0.14,
  backElbow: 0.37,
  backElbowPole: -3.1,
  shifty: -0.89,
  turn: 0.66,
});
/** Front hand between the legs to the toe edge between the feet. Authored (pose_12). */
ANCHORS.chickenSalad = pose({
  hipX: -0.07,
  // Knees toward the toes (splay was 1.14, frog-legged along the board) and the hips up and
  // tipped back: the back shin sat 18 cm through the pelvis. Set by grab-path search.
  hipY: -0.6,
  hipZ: -0.3,
  hipYaw: -0.72,
  pelvisPitch: 1.19,
  hipRoll: -0.5,
  spineBend: 0.38,
  spineSide: 0.2,
  spineTwist: -0.31,
  spineCurl: -0.21,
  frontHandEdge: 1,
  frontHandT: 0.51,
  backHandEdge: -0.35,
  backHandT: 0.26,
  frontGrip: 1,
  backGrip: 0,
  boardPitch: 0.44,
  tweakRoll: 1,
  headYaw: 1.13,
  headPitch: 0.16,
  kneeSplay: 0.77,
  stanceScale: 1,
  frontShoulderSwing: -0.6,
  frontShoulderOut: -1,
  frontElbow: 0.65,
  frontElbowPole: -3.1,
  backShoulderSwing: 0.37,
  backShoulderOut: -0.82,
  backElbow: 0.78,
  backElbowPole: -0.3,
  shifty: -0.34,
  turn: 0.49,
});
/** Back hand between the legs to the toe edge between the feet. Authored (pose_13). */
ANCHORS.roastBeef = pose({
  hipX: -0.21,
  hipY: -0.4, // was −0.26: in play the hand was up to 6 cm short
  hipZ: 0.1,
  hipYaw: -1.07,
  pelvisPitch: -0.31,
  hipRoll: -0.8,
  spineBend: 0.17,
  spineSide: -0.22,
  spineTwist: 0.03,
  spineCurl: 0,
  frontHandEdge: -0.46,
  frontHandT: 0.29,
  backHandEdge: 1,
  backHandT: 0.45,
  frontGrip: 0,
  backGrip: 1,
  boardPitch: 0.31,
  tweakRoll: 1,
  headYaw: 1.02,
  headPitch: -0.03,
  kneeSplay: 0.53,
  stanceScale: 1,
  frontShoulderSwing: 1.49,
  frontShoulderOut: 0.38,
  frontElbow: 0.54,
  frontElbowPole: -2.97,
  backShoulderSwing: -0.2,
  backShoulderOut: -0.8,
  backElbow: 1.06,
  backElbowPole: -0.44,
  shifty: 0,
  turn: 0.8,
});

export const ANCHOR_NAMES = Object.keys(ANCHORS);

/**
 * The drivers a grab contributes in play: where the body and the free arm go. The grabbing
 * hand, the grips and the board's attitude are not in here — those come from the sim's
 * grab, so an anchor can't disagree with the physics about where the hand is or how far
 * the board is out, and the landing test judges the board that is drawn.
 */
export const BODY_KEYS = (Object.keys(neutralDrivers()) as (keyof RigDrivers)[]).filter(
  (k) =>
    ![
      'frontHandEdge',
      'frontHandT',
      'backHandEdge',
      'backHandT',
      'frontGrip',
      'backGrip',
      'boardPitch',
      'tweakRoll',
      'shifty',
      'turn',
      'stanceScale',
    ].includes(k),
);

type GrabSpot = { pose: RigDrivers; edge: number; t: number; tweaked: RigDrivers | null };

/**
 * Where each grab anchor sits in (edge, t) grab space: its gripping hand's coordinate.
 * Derived from the anchors, so re-authoring one moves its spot with it. Two anchors on the
 * same spot are one grab untweaked and tweaked — japan is a shoved-out mute — and the one
 * with more board attitude becomes the other's tweaked variant.
 */
const SPOTS: GrabSpot[] = [];
// Stick models 0 and 1 blend these by (edge, t). Model 2's own grabs stay out: chicken
// salad and roast beef sit on mute's and indy's spots and would read as their twins.
const BLENDED = ['indy', 'mute', 'melon', 'method', 'stalefish', 'nosegrab', 'tailgrab', 'japan'];
for (const [name, pose] of Object.entries(ANCHORS)) {
  if (!BLENDED.includes(name) || Math.max(pose.frontGrip, pose.backGrip) <= 0) continue;
  const front = pose.frontGrip >= pose.backGrip;
  const edge = front ? pose.frontHandEdge : pose.backHandEdge;
  const t = front ? pose.frontHandT : pose.backHandT;
  const twin = SPOTS.find((s) => Math.abs(s.edge - edge) < 0.05 && Math.abs(s.t - t) < 0.05);
  if (!twin) {
    SPOTS.push({ pose, edge, t, tweaked: null });
    continue;
  }
  const size = (p: RigDrivers): number => Math.abs(p.boardPitch) + Math.abs(p.tweakRoll);
  if (size(pose) > size(twin.pose)) twin.tweaked = pose;
  else {
    twin.tweaked = twin.pose;
    twin.pose = pose;
  }
}
const weights = new Float64Array(SPOTS.length);

/**
 * Body pose for a grab at (`edge`, `t`), `tweak` deep. Inverse-square distance weights
 * (Shepard) over the spots: exact on a named grab — what was tuned in pose mode is what
 * plays — and a smooth mix between. `t` is doubled so a tail-to-nose move counts as much as
 * a heel-to-toe one. Reads the live anchors, so a pose written from pose mode shows up in
 * play immediately.
 */
export function grabBody(out: RigDrivers, edge: number, t: number, tweak: number): RigDrivers {
  let total = 0;
  for (let i = 0; i < SPOTS.length; i++) {
    const s = SPOTS[i];
    if (!s) continue;
    const de = edge - s.edge;
    const dt = (t - s.t) * 2;
    const w = 1 / (de * de + dt * dt + 1e-9); // guard only: on the spot, that anchor wins outright
    weights[i] = w;
    total += w;
  }
  for (const k of BODY_KEYS) {
    let v = 0;
    for (let i = 0; i < SPOTS.length; i++) {
      const s = SPOTS[i];
      if (!s) continue;
      let p = s.tweaked ? s.pose[k] + (s.tweaked[k] - s.pose[k]) * tweak : s.pose[k];
      // Posed against a board yawed under the body (`shifty`); in play the sim owns the
      // board, so the same relative turn goes on the hips, as the rail slides do (scene.ts).
      if (k === 'hipYaw') p -= s.tweaked ? s.pose.shifty + (s.tweaked.shifty - s.pose.shifty) * tweak : s.pose.shifty;
      v += p * (weights[i] ?? 0);
    }
    out[k] = v / total;
  }
  return out;
}

/** Stick model 2's tweaked siblings: full push on the first is the second's pose. */
const TWEAKED: Record<string, string> = { mute: 'japan', tailgrab: 'tailBone', indy: 'indyNosebone', melon: 'melonBone', stalefish: 'stalefishBone', method: 'methodBone' };

/**
 * Body pose for named grab `name`, `tweak` deep: that anchor exactly, blended toward its
 * tweaked sibling where it has one. Body keys only, like `grabBody`, with the posed shifty
 * moved onto the hips.
 */
export function namedGrabBody(out: RigDrivers, name: string, tweak: number): RigDrivers {
  const pose = ANCHORS[name];
  if (!pose) return out;
  const sibling = TWEAKED[name];
  const tweaked = sibling ? ANCHORS[sibling] : undefined;
  const w = tweaked ? tweak : 0;
  for (const k of BODY_KEYS) {
    const to = tweaked ? tweaked[k] : pose[k];
    out[k] = pose[k] + (to - pose[k]) * w;
  }
  const shifty = pose.shifty + ((tweaked ? tweaked.shifty : pose.shifty) - pose.shifty) * w;
  out.hipYaw -= shifty;
  return out;
}
