/**
 * Every number that affects feel. Flat groups of plain numbers so the tuning panel
 * can bind them generically and presets can serialize them wholesale.
 */
export const params = {
  // Which pad mapping the sim reads (docs/two-stick-controls-spec.md). 0: one stick — the
  // left stick edges, presses and flips, LT brakes; takes before the remap replay on it.
  // 1: two sticks — left is the upper body (edge, tuck/stand tall, spin, flip flick), right
  // the lower body (press, skid, ollie/nollie, grabs, shifty).
  input: {
    scheme: 1,
  },
  world: {
    gravity: 9.81, // m/s², real. Parks are full size and speeds real (src/park/scale.ts); takes before this carry 16
    terminalSpeed: 26.0, // m/s
  },
  ground: {
    gripFlat: 0.8, // 1/s lateral damping, flat base — skiddy
    gripEdge: 14.0, // 1/s lateral damping, full edge — locked carve
    gripCurve: 1.6, // exponent on |edge| between the two — the carve curve, tune first
    carveHold: 0.85, // 0..1 of scrubbed lateral speed handed back to forward
    carveYaw: 1.0, // rad/s at full edge, at plateau speed — design said 2.6, but see below
    speedFactorKnee: 6.0, // m/s where yaw authority reaches ~80%
    pivotSpeed: 2.5, // m/s below which skid-pivot is allowed
    pivotYaw: 1.1, // rad/s, low-authority skid pivot at a standstill
    drag: 0.00098, // quadratic, 1/m — scaled with the parks (÷1.63) so a full-size run holds the speeds the jumps are sized for
    switchEdges: 1, // 1: riding switch, the sticks follow the direction of travel — right turns right on the edge that's on the right, up presses the leading end
    switchSpeed: 0.5, // m/s of travel along the board before riding switch (or back) latches
    switchCarry: 1, // 1: when the switch latch flips, the smoothed edge and press flip with it, so a held stick keeps meaning the same
    friction: 0.06, // Coulomb μ of a waxed base on groomed snow — decel μ·g on the normal load (powder.friction off the piste)
    edgeDrag: 0.35, // fraction of scrubbed speed lost outright at full edge
    stanceYawGain: 0.55, // extra yaw authority at full nose/tail press
    stanceGripLoss: 0.35, // grip lost at full press
    brakeDecel: 9.0, // m/s² at full LT — two sticks with skidAngle on, at a full skid stood back (the straight brake)
    brakeGripLoss: 0.7, // grip lost at full LT — the scrub half of brake/scrub
    // A carve's turn rate is capped at this many g across the board (yaw ≤ g·this/speed, scaled
    // by posture like the yaw). Below ~45 km/h a full edge never reaches it; above, carves open
    // into long arcs instead of pulling 2 g. 0: older rule, no cap
    carveGMax: 1.3,
    // Two sticks: the skid by posture. Right stick X swings the drawn board this far off its
    // line — and back in line as the stick lets go — and brakes by posture: all of brakeDecel
    // stood back, skidNeutralBrake of it neutral, skidTuckBrake tucked.
    // 0: older rule, the same brake whatever the posture
    skidAngle: 0.9, // rad off the line at full right stick, posture neutral — a skid that scrubs and turns
    skidTuckAngle: 0.3, // rad tucked (left stick forward) — the small speed check
    skidTallAngle: 1.35, // rad stood back (left stick back) — the straight brake, nearly square across
    skidRate: 6.0, // 1/s the board swings out and back
    skidNeutralBrake: 1.0, // × brakeDecel at a full skid, posture neutral — all of it, as the brake was before posture came into it (the park-check bot scrubs neutral, and the parks are sized on that); lower to make standing back the stronger brake
    skidTuckBrake: 0.25, // × brakeDecel tucked — the slight check that keeps the speed
    // The skid turns the rider: the travel comes round toward the side the board's nose swings
    // to, at this rate by the stick — a skidded turn. None of it stood back (the straight brake).
    skidTurn: 0.9, // rad/s at full right stick, posture neutral, at plateau speed. 0: the skid only brakes
    skidTuckTurn: 0.4, // × that tucked
    skidTurnG: 0.6, // g across the travel the skidded turn is capped at — a sliding base holds less than a carve
    // Two sticks: left stick Y is posture on the snow. Forward tucks, back stands tall.
    tuckDrag: 0.6, // × air drag at full tuck — you don't speed up, you stop losing it
    tallDrag: 2.0, // × air drag standing tall — a soft speed check without skidding
    tuckCarve: 0.8, // × carve yaw at full tuck — the long, fast carve (was 0.85)
    tallCarve: 1.4, // × carve yaw stood back — the sharp carve, hips down into it (was 1.15)
    normalSmoothing: 12.0, // 1/s, board-to-terrain alignment rate
    edgeResponse: 9.0, // 1/s, stick-to-edge-angle rate
    stanceResponse: 9.0, // 1/s, stick-to-stance rate — weight shifts, it isn't an edge
  },
  // Untracked snow off the piste (the terrain's `groomed` at 0). Each value is what applies in
  // full powder; on the piste everything is 1×, and across the park's edge it blends.
  powder: {
    mix: 1, // 0..1 how much of the difference applies — 0 rides powder like the piste
    friction: 2.5, // × snow friction: the base ploughs instead of gliding (μ 0.06 → 0.15)
    grip: 0.6, // × edge grip: the edge sinks rather than biting — wider, skiddier turns
    landing: 1.5, // × the impact a landing takes before it goes sketchy or bails: powder cushions
  },
  pop: {
    // Two sticks: the press at release picks the pop. Replaces stanceBias, which made a nollie
    // weaker than a flat pop.
    ollieGain: 1.3, // × pop off the tail — the strongest
    nollieGain: 1.15, // × pop off the nose — between a flat pop and an ollie
    flipAssist: 0.25, // fraction of air.flipRate the pop's pitch adds to a flip: an ollie brings a backflip round faster, a nollie a frontflip
    chargeTime: 0.25, // s to full compress
    decay: 0.4, // 1/s bleed after full
    // Held past full the crouch bleeds only down to this, then holds: holding RT through the
    // approach (pre-rotation, a locked butter) is a move now, not camping. 0: the old bleed to nothing.
    decayFloor: 0.75,
    base: 1.566, // m/s uncharged — sized so an ollie is as high in metres as at the old 16 m/s²
    charged: 3.915, // m/s added at full charge
    stanceBias: 0.3, // ollie/nollie pop multiplier range
    trigger: 0.15, // RT above this counts as held; dropping below it releases
    airRelease: 1, // 1: RT let go in the air (or down after a bail) ends the crouch — nothing pops at touchdown. 0: older rule, the release waited and popped off the landing
    compressResponse: 9.0, // 1/s, knees following RT in the air and unloading after a pop
  },
  air: {
    detachClearance: 0.12, // m
    comHeight: 0.65, // m (was 0.85) up the board from its base to the rider's centre of mass in an air — knees a little up — which a flip turns about, not the board. 0 = older rule, about the base
    comOpenRise: 0.3, // m the centre of mass rises opened right out (legs long, arms up) — the pivot follows the body's shape
    comTuckDrop: 0.25, // m it comes down fully tucked: knees to the chest, the body a ball close to the board
    comGrabDrop: 0.15, // m it comes down holding a grab, the board pulled up to the hand
    bodyReach: 0.85, // m from the board to the far side of the body, upside down — the head or back reaching the snow first is contact
    detachSpeed: 1.5, // m/s of velocity into the air off the new surface normal — a lip launches you
    // Where the ground falls away under a moving board (a rollover, a knuckle, the corner of a
    // kicker's side), it can only come down after it as fast as gravity brings it: past that
    // the board floats off the snow — still riding within `detachClearance`, an air beyond.
    holdG: 1.0, // × gravity that brings the board down after ground falling away. 1: gravity alone, as a real board. Higher: held on harder, the legs pushing it down. 0: older rule — the board follows any shape short of a lip (detachSpeed)
    levelRate: 3.0, // 1/s, board pitch/roll brought round to the ground below in flight. 0 = off
    levelWhole: 1, // 1: level the whole rotation (corks land too). 0: older board-up rule, fades on corks
    levelTiltMax: 0.3, // rad of cork tilt at which the older rule (levelWhole 0) has faded out
    authority: 1.2, // 1/s, how fast in-air stick pulls spin toward its target
    steerRate: 1.2, // rad/s (~70°/s) the rider turns in the air at full left stick X with no spin on — slow, held: lining up a landing. 0 = off
    steerBelow: 1.0, // rad/s of spin below which the stick steers; above it, it speeds or slows the spin as before
    tuckMultiplier: 1.25, // spin rate while grabbed — with grabSpinByPlace, a grab between the feet
    tipMultiplier: 1.0, // spin rate grabbing a tip (nose, tail) — the body stretched along the board
    grabSpinByPlace: 1, // 1: a grab's spin rate comes from where on the board it is (tuck mid-board, tip at the ends). 0: tuckMultiplier for every grab
    extendMultiplier: 0.85, // spin rate while stretched
    spinMax: 9.0, // rad/s cap
    axisTiltMax: 1.1, // rad, max cork axis lerp
    corkRightMax: 1.0, // rad (was 1.2, lowered by play), board within this of the ground below is righted when you open up; further, it isn't
    flipRate: 4.7, // rad/s (was 6, the reference wildcat double averages 4.7) about the board's toe–heel axis at full stick Y, end over end — back over the tail is a wildcat, over the nose a tamedog. Also a side flip's rate. 0 = older rule, no flips
    // Two sticks, spin model 1: with nothing wound up, a flick of left stick X at the pop is a
    // flip about the board's length toward that side — over the heels a barrel roll, over the toes
    // a toeside barrel roll. Wound up, X is still the spin. 0: older rule, the unwound flick is a small spin
    sideFlips: 1,
    switchShifty: 1, // 1: riding switch the stick that yaws the board mirrors — the air shifty, the snow skid, the turn on a rail — so the same push is the same named shifty, as the butter's turn and the landing's revert already were. 0: older rule, the same way round on screen
    switchFlips: 1, // 1: riding switch, stick Y flips by the direction of travel, as it presses — back over the trailing end is still a wildcat
    corkDeadzone: 0.25, // |stick Y| below which a cork comes out in the air (and, one stick, a flat spin at takeoff). Was 0.5, from one stick where Y was also the tail press; it dropped corks thrown at a shallow diagonal
    corkCarry: 1, // 1: a cork let go of while the board is further than corkRightMax from the ground keeps its flip and carries round until it is back within it; 0: older rule, the flip part was stripped at once and left the board stuck on its side
    corkRecover: 6.0, // 1/s (was 4, raised by play), coming out of a cork once stick Y is centred: axis back to flat, board righted
    spinTakeoff: 4.0, // rad/s at full whip on takeoff. Was 9, set for 0.7 s airs; real-scale kickers give 2.3–3 s, where 4 spans ~160–860° by wind-up held to touchdown
    takeoffWindow: 0.1, // s after a pop the stick still sets spin at full authority — 0 = trigger tick only
    checkRate: 2.5, // 1/s, spin decay with the stick centred; leftover rotation ≈ rate/checkRate. 0 = coast. Was 6: under centreCheck it stopped a spin dead
    centreCheck: 1, // spin model 1: a stick not pointing toward the spin checks its yaw at checkRate — open up to spot the landing. 0: older rule, centred coasts
    shiftyMax: 1.57, // rad (90°) of board yaw against the body at full shifty — the full turn across a rail, so a shifty onto it lands a boardslide. Was 0.9
    shiftyRate: 5.0, // 1/s (was 8, slowed by play), board swinging out and back — held at contact, it's judged
    pokeSettle: 0.2, // s before contact the poke eases to a press's tip (butter.pitch), so holding the stick lands you into the press. 0: the full poke is judged
    pitchMax: 0.5, // rad (~30°) of board pitch under the body at full right stick Y in the air (two sticks, no bumper): a nose or tail poke, judged at contact like the shifty. Swings at shiftyRate
    /**
     * 0..1, how much of a held carve is discounted from the takeoff stick read. At 0 the
     * stick position sets spin, which means a hard carve *is* a request for a 360 whether
     * or not you wanted one. At 1 only a whip beyond the carve counts.
     */
    // Off by default: holding the stick through the charge is the wind-up (§7.7), and at 1
    // a real ride's 360s came out at 240–250° — the held stick was discounted as carve.
    spinCarveReject: 0,
    spinRefRate: 5.0, // 1/s the carve baseline follows the stick — lower widens the whip window
    spinArmBand: 0.25, // |stick| below this arms in-air spin control after takeoff
    // Spin model (trick spec): 0 — the stick at the pop sets the spin and steers it in the
    // air. 1 — counter-rotation: while charging RT, push the stick away from the spin to
    // wind the upper body up (the board holds its line); how long sets how much. At the pop,
    // point the stick the way of the spin to send it — how far you point, how much. In the
    // air the rotation is fixed: keep pointing to tuck and speed it up, push against it to
    // open up and slow it.
    spinModel: 1,
    // 1: load the way you will spin — RT held, stick that way — and letting RT go sends it,
    // whatever the stick does then; pushed back against at the pop cancels it. Stick Y at the
    // pop (or `flickWindow` after) corks it. 0: counter-rotation, as above — load against and
    // point toward at the pop to send; held the same way through the pop is the slow pre-rotation.
    loadToward: 0,
    windTime: 0.5, // s of stick held while charging to a full wind-up: a short hold is a 360, a full one a 1080
    windRelease: 8.0, // 1/s the wind-up unloads once RT is let go on the snow without popping
    windLandReset: 1, // 1: touching down clears the wind-up, so the next spin can load either way. 0: older rule — it only unloads with RT off, never to zero, and the sign it had blocks loading the other way
    windSwitch: 0.5, // the lagged stick (spinRef) past this on the other side of a wind-up switches it to that side — held over ~0.3 s, not a send flick. Above 1: never, the older rule
    windHold: 0.75, // s a wind-up holds on the snow with the stick across it (sendHold of it before the board starts to roll): the board rolled onto the other edge, shoulders still wound, carving the way of the spin up the lip. Past it the shoulders come round with the carve — the wind-up unwinds at windTime, then loads the new way. 0: older rule (windSwitch), which rails keep
    sendHold: 0.15, // s the stick thrown across a wind-up leaves the board on the edge it has: a send flick, up to this long before RT is let go, is the shoulders and not an edge change — the spin leaves against the carve, off the wind-up's edge. Held across longer the board rolls onto the other edge (windHold). 0: older rule, the edge follows the stick at once and only a flick within ~60 ms of the pop stayed on its edge
    windSteer: 0.6, // fraction of stick X that still edges the board while winding up (was 0.2, raised by play: you can still carve crouched, the stick loading the upper body as it goes) — the rest loads the upper body
    flickGain: 0.5, // fraction of spinTakeoff a flick gives with no wind-up — stick travel across the last ~0.2 s
    windAdds: 1, // 1: wind-up adds to the flick's spin (continuous); 0: replaces it past flickMin (a short wind-up spun less than none)
    windFull: 1, // 1: a full wind-up sent sends the full spin whatever the flick — spin = flick + (1 − flick) × wind-up × send, so sending a moment before letting go of RT no longer halves it. 0: older sum, the flick was half the spin
    centreSend: 0.6, // fraction of the wind-up sent when the stick is let go to centre at the pop rather than pointed toward the spin — the shoulders unwinding on their own
    releaseBand: 0.35, // |stick| on the wind-up side below which it counts as let go (centreSend), not held through the pop (slow pre-rotation)
    flipStraight: 1, // 1: a pop flicked ↑/↓ with stick X centred is a straight flip — `centreSend` doesn't spin it with whatever steering loaded while charging. 0: older rule, the centred X sent centreSend of the wind-up into the flip
    flickMin: 0.15, // wind-up (0..1) below which there is none, and a flick alone sets the spin
    flickWindow: 0.2, // s after the pop a flick still counts (model 1)
    fullStick: 0.7, // model 1: stick deflection that counts as full, on each axis — a diagonal (a cork) reaches ~0.7 on both
    corkDeadzone1: 0.25, // model 1: |stick Y| at the pop below which it isn't a cork — lower than corkDeadzone, since pointing at the spin is already the intent
    tuckGain: 0.7, // spin × (1 + this) fully tucked (was 0.35, raised by play: big spins come from holding the tuck)
    openGain: 0.75, // spin × (1 − this) fully opened — the check: arms out, upper body counter-rotating against the board
    edgeTilt: 0.6, // rad a nose/tail flip tilts over the edge it popped off at full edge — heels or toes. 0 = off, flips go straight over the nose or tail whatever the edge
    edgeTiltDead: 0.1, // |edge| at the pop below which the flip stays straight. Winding up only edges at air.windSteer, so the edge at the pop is mostly the carve into the lip
    edgeTiltFull: 0.3, // |edge| at the pop for the full air.edgeTilt — a carve held into the load
    carveCarry: 1.0, // fraction of the carve's own turn (heading rad/s as the board is popped) that goes into a spin thrown off it: with the carve — frontside off the heels, backside off the toes — it adds, against it it takes away. 1 = what the board was turning. 0: off, the edge does nothing to a flat spin
    carveCarryMax: 0.5, // the most the carve adds or takes, as a fraction of the spin thrown: a small spin is never cancelled or reversed by its carve
    flipMomentum: 1, // 1: a flip with no spin in it (wildcat, tamedog, barrel roll, backflip) keeps its momentum and is only caught once coming round, as the side flip was. 0: older rule, centring Y unwinds a wildcat anywhere
    corkMomentum: 1, // 1: a cork's flip part keeps its momentum too, caught only coming round, as a flip is. 0: older rule, centring Y unwinds it anywhere
    corkSpot: 1, // 1: corks, rodeos and mistys take the flip's body shape too — open upright, tucked inverted. 0: older rule, the shape is the stick's alone
    flipSpot: 0.4, // stick-equivalent the body takes on its own through a side flip: open (−this) upright, tucked (+this) inverted — slow off the lip, fast over the top, slow again coming round to spot the landing. 0 = off
    // Suck-up: the legs draw the board up toward the centre of mass in every air but a flip,
    // so the board clears more — the body's path is the same. Landings, rails and panels are
    // judged where the legs reach the snow (position, the body's path); the board is drawn
    // drawOffset above it. 0 = off.
    suckUp: 0.15, // m the board comes up at full draw
    suckRate: 8.0, // 1/s it draws up after takeoff — most of the way by the top of an ollie
    suckReach: 1.0, // fraction of the draw let out for the landing — the legs reaching for the snow, so the board is back on the snow at contact
    suckReachTime: 0.3, // s before touchdown the legs start reaching
    suckReachRate: 12.0, // 1/s the legs let out at for the landing — quick, so most of it is out by contact
    suckMinClear: 0.3, // m off the snow (on the body's path) before the legs start drawing up — a real air, not a skim over a bump
    centreShare: 0.15, // fraction of checkRate a centred stick checks the yaw at (centreCheck); pushed fully against, the whole rate. 1: older rule, centred checked hard and ate half a spin
    centreFull: 0.5, // rad/s: yaw below this is checked at the whole rate even centred — a carve's leftover turn on a straight air — above it the share fades in as centreFull / rate
    tuckRate: 7.0, // 1/s the body tucks or opens toward what the stick asks
    // Two sticks: pre-rotation, the slow spin. Wound up and still held the same way through the
    // pop (only RT let go) spins that way at wind-up × held stick × this, of spinTakeoff —
    // where reversing the stick at the pop is the fast, counter-rotated spin. 0: held = straight.
    preRotateGain: 0.4,
    // Leaving the snow on an edge, the board leaves tilted on it: rad of roll about the board's
    // length per unit `edge`, toe edge down. The spin then turns about the tilted board, so a
    // carved takeoff goes off-axis by itself and levelling (`levelRate`) rights it for the
    // landing. 0.55 matches `rig.edgeRoll`, so the board leaves at the angle it was drawn. 0 = flat
    edgeTakeoffRoll: 0.55,
  },
  land: {
    clean: 0.5, // rad ≈ 29° (was 0.44, raised by play)
    sketchy: 0.87, // rad ≈ 50°
    rollClean: 0.35, // rad, board-up vs contact normal
    rollSketchy: 0.87, // rad ≈ 50°, past this even a straight board catches — no landing upside down
    sketchySpeedLoss: 0.25, // fraction
    absorbTime: 0.22, // s
    headingSnap: 18.0, // 1/s, heading correction onto velocity — fast, but not a teleport
    hipSnap: 0, // 0: on a hip the landing leaves the board at the angle it came down at — nothing pulls it onto the line of travel, which a hip's wall has just turned. 1: older rule, pulled as on any landing
    // Impact (§6): m/s of velocity into the landing surface. Past impactSketchy the knees
    // buckle — sketchy at best; past impactBail it's a bail however well the board lines up.
    impactSketchy: 13.0, // m/s
    impactBail: 17.0, // m/s
    absorbGain: 0.25, // both limits × (1 + this·compress): RT held coming down is a legs-bent landing
    legReach: 0.25, // rad of board tilt against the landing (pitch or roll) the legs take up at full compress — RT held, knees and hips bend the board onto the slope. 0: older rule, the board's tilt is judged as is
    // Skid and revert (Landing & Feel spec). The spin left at touchdown keeps turning the
    // board on the snow, slowed by the edge, instead of stopping dead.
    skidCarry: 0.35, // fraction of the touchdown yaw rate carried into the skid (0: rotation stops dead)
    skidDecel: 18.0, // rad/s² the snow takes out of the skid
    skidGrip: 0.3, // grip multiplier while skidding — the board slides round rather than carving the rider off line
    revertAngle: 3.14, // rad a revert turns when there's no line of travel to aim at (else: to line up on the other stance). 0: no reverts
    revertStick: 0.6, // right-stick X past which the flick counts
    save: 1, // 1: a landing sketchy only for its rotation is saved to clean by a right-stick counter-push in the landing window
    saveStick: 0.5, // right-stick X past which the counter-push counts
    // The slash (two sticks, with ground.skidAngle on): off a small air a shifty still held at
    // contact isn't judged — the board lands across the travel as the skid it already is, the
    // right stick goes on holding it, and it scrubs, turns and comes back in line as a skid
    // does. Small is the air's time: all of the shifty up to slashAir, less of it over the
    // next slashFade, none past that — there the rest of the angle is judged as before.
    slashAir: 1.6, // s of air a held shifty still lands out of as a slash — every pop off flat snow, not a kicker. 0: older rule, a shifty at contact is always judged
    slashAway: 1, // 1: the slash only takes a shifty that turns the board off its line. One that brings a board that is across back into line — off a boardslide the whole rider turned onto — is judged like any board, so it can be landed. 0: older rule, any shifty at contact is taken
    slashFade: 0.6, // s past slashAir over which the slash fades out: what it no longer takes is judged, so a little too big is sketchy and a kicker still a bail
  },
  bail: {
    drag: 16.0, // m/s² while tumbling
    recoverSpeed: 2.5, // m/s below which the rider gets back up
    minTime: 0.9, // s before recovery is allowed at all
    tumbleRate: 8.0, // rad/s, visual tumble while down, at full slide speed
    tumbleSpeedRef: 8.0, // m/s of slide at which the tumble reaches full rate
    fallAngle: 1.4, // rad the tumble turns at the least, so a crash that stops dead still goes down. Render only
    fallRate: 5.0, // rad/s it goes down at when the slide is too slow to tumble it. Render only
    faceDownhill: 3.0, // 1/s, while down the board swings to the fall line — nose or tail, whichever is nearer — so you get up pointing downhill. 0: older rule, heading frozen
    dropGrab: 1, // 1: a crash into a tree, pylon or panel in the air lets go of the grab, as a landing does. 0: older rule, the grab was held through the bail and after it
    fall: 1, // 1: a bail above the snow (off a rail, into a tree in the air) falls to it under gravity. 0: older rule, put straight down on it
  },
  // What stands on real ground (sim/obstacles.ts): trees, lift pylons and stations.
  obstacle: {
    rider: 0.3, // m, the rider's own radius against them
    bailSpeed: 2.5, // m/s straight into one above which it takes you down; slower, it just stops you
    keep: 0.25, // share of the speed kept by a hit that takes you down
  },
  // Rock on real ground (sim/rock.ts): steep enough that snow doesn't hold. It can't be ridden —
  // the board on it is a crash — and the terrain mesh draws the same rule.
  rock: {
    mix: 1, // 0..1 how much rock there is to the sim — 0 rides it as snow (it is still drawn)
    from: 50, // ° where snow starts giving way to rock on an open slope
    to: 60, // ° all rock
    hollowR: 12, // m, the reach a hollow or a rib is read over (a couloir's floor is 12–20 m wide)
    hollow: 15, // ° the rock line moves per unit of hollowness (the ring's mean rise over its radius)
    hollowMax: 10, // °, the most it moves either way
    noise: 4, // ° the rock line wanders by, so it breaks up instead of following a contour
    patch: 9, // m, the size of that wander
    bail: 0.5, // rock (0..1) under the board at which it is a crash; below it, thin snow over rock
    scrape: 3, // × snow friction at the bail line, eased in from none: the base scraping through thin snow
    slideDrag: 0.25, // × bail drag on rock: down on a cliff you slide off it, and only get up on snow
  },
  // Snow on stepped cliff (sim/cliff.ts) as drawn: the ground shader whitens rock by what faces up,
  // finer than the mesh can show which ledge is ridden snow.
  cliff: {
    snowFrom: 0.6, // world-up of the ground (normal y) on rock where snow starts holding
    snowTo: 0.8, // where it covers
  },
  // Trees: solid cones, a trunk core and the branches round it. Pylons and stations are sized by the lift file.
  tree: {
    core: 0.25, // m, trunk and the dense wood round it, solid all the way up
    crown: 0.12, // m of solid branch reach at the foot per m of tree height, narrowing to nothing at the top (drawn out to 0.16: the tips brush past)
  },
  rail: {
    captureRadius: 0.35, // m, board to rail top for it to catch
    captureAngle: 0.6, // rad, travel against the rail's line past which it won't catch
    rideHeight: 0.03, // m, board bottom above the rail line
    friction: 1.0, // m/s² along the rail at a 50-50
    slideFriction: 2.0, // extra friction × |sin slide| — a boardslide scrapes, a 50-50 runs
    slideRate: 2.0, // rad/s (was 4), LB/RB turning the board against the rail — a fine adjustment; the way into a boardslide is an ollie turned 90° onto it
    stallSpeed: 1.0, // m/s below which you drop off the side
    // Balance: an unstable lean, like standing on an edge — deterministic, seeded only by
    // the entry (open question 4). b'' = λ·b − c·b' + correctionGain·lx.
    instability: 4.0, // λ, 1/s² at a centred 50-50 — hands off, a lean runs away in ~1 s
    slideDrift: 1.0, // λ × (1 + this·|sin slide|): a boardslide is less stable
    pressDrift: 1.0, // λ × (1 + this·|stance|): so is a nose or tail press
    balanceDamping: 0.3, // ζ against the lean's own rate
    correctionGain: 8.0, // 1/s² per unit of stick X — gain/λ is the furthest lean you can still save
    balanceMax: 1.0, // lean past which you fall off
    entryOffsetGain: 0.3, // lean at capture per captureRadius of sideways miss
    entryVelGain: 0.8, // lean rate at capture per unit of sideways/along speed ratio
    minImbalance: 0.05, // a perfect entry still starts this far off — balance is never free
    captureRise: 0.3, // fraction of speed rising away from the rail past which it won't catch
    fallSpeed: 1.5, // m/s off the side when the lean is lost
    stallPush: 1.0, // m/s off the side on a stall
    rideOn: 0.1, // m: from the snow you only catch a rail or box whose top is this close above you — taller takes a pop
    boxStability: 0.4, // instability multiplier on a box — a wide flat top is far easier to hold
    boxWidth: 0.3, // m across a top at which it is that steady; a narrower one (a wide flat rail) is as much steadier than a tube as it is wide
    // Trick model (1; 0 is the old slide-angle-only model). The stick is a weight shift in
    // screen space, split onto the board: across it leans you over the edges (balance, + heel),
    // along it moves the contact point toward nose or tail — a press is a shift, not a spin.
    trickModel: 1,
    offBalanceSpin: 0.6, // fraction of the wind-up lost popping off at full lean or full press — the spin out shrinks, it isn't blocked. 0: no effect
    // Spinning on and off. A spin out is set like any takeoff: RT held and the left stick
    // wound, then the stick sent — at a pop, or with RT still held at the rail's end.
    endTakeoff: 1, // 1: riding off the end with RT held is the takeoff — wind-up and stick set the spin as at a pop, without the pop. 0: older rule, the end only lets go of a pre-rotation
    popClear: 1, // 1: a pop isn't caught by a rail again while the board is still rising in its takeoff window. 0: older rule — a short pop at speed was re-caught a tick later and its spin lost. Only without the lock model: there a rising board never touches
    spinCarry: 0.5, // fraction of the yaw rate you land on a rail with that keeps turning the board on it. 0: the spin stops dead
    spinDecel: 14.0, // rad/s² the rail takes out of that turn
    turnCarry: 1.0, // fraction of the board's own turn on the rail (that carried spin, the right stick, the bumpers) it leaves with. 0: none. With the lock model on two sticks the stick's turn is the board under the body and leaves as a shifty instead (rail.twistOut)
    windLean: 0.2, // fraction of stick X that still leans you while RT is held on a rail — the rest winds the upper body (air.windSteer on snow). 1: all of it, the older rule
    flickOut: 1, // 1: off a rail's end the left stick thrown sideways turns the board out that way, with no crouch and no pop; and a pop off a rail with nothing wound takes stick X as a small spin, not a side flip. 0: older rule — the end only spun with RT held and a wind-up
    flickSpin: 8.5, // rad/s a whole flick out turns the board at (a full throw, fresh). Sized on a handrail's drop, ~0.3 s of air: a whole flick comes round a half turn whether the stick is then held (tucked, ~200°) or let go (~160°). air.spinMax still caps it
    flickFull: 0.25, // stick travel (against the lagging spinRef) still left that counts as a whole flick: at air.spinRefRate 5 a throw up to ~0.28 s before the end is whole, and it fades after. 1: only a throw on the very tick
    spinScale: 2.0, // × the takeoff spin rate off a rail — a pop, its end, a pre-rotation. Rail spins are quick and low; air.spinTakeoff is sized for a kicker's 2–3 s of air, and at that rate a rail's drop is over in a quarter turn. 1: as off snow
    boardHalf: 0.775, // m, centre to tip — contact ±1 is the rail at a tip
    pressMax: 0.6, // contact the stick asks for at full deflection along the board
    pressStiffness: 20.0, // 1/s², contact pulled toward the stick's ask
    pressDamping: 0.8, // ζ on the contact
    pressTip: 0.7, // contact past which the end outweighs you and runs away
    tipInstability: 60.0, // 1/s² runaway past pressTip — above pressStiffness, a deep entry must be fought back
    slidePull: 2.0, // 1/s² lean toward travel × sin slide: the rail grabs the board, the body keeps going — push back
    // Lock model (docs/rail-lock-plan.md; 0 is the catch above). 1: a rail is a strip you land
    // on. It is touched only under the board's own footprint, never moves the board sideways,
    // and the board keeps a sideways position and speed on top — past the footprint it is off
    // the side, in the air. Step 1 of the plan: lean and press are still the trick model's.
    lockModel: 1,
    reach: 0.05, // m past the board's own footprint that still touches — the forgiveness in the aim. 0: the footprint alone
    boardHalfWidth: 0.125, // m, centre line to an edge: what a 50-50 covers either side of the rail
    touchBand: 0.15, // m the board may be below the rail's top, coming down, and still land on it — under that it has missed
    touchSettle: 0.3, // fraction of the sideways speed the legs take as the board touches
    crossFriction: 3.0, // m/s² the rail takes off the board's sideways speed on top
    // The lock (plan §3.3): three reads, each against its tolerance. Inside all three the board
    // is locked — the lean comes back by itself and nothing pulls at it. Outside any one it is
    // slipping, and the lean runs away as above (`instability`, `slidePull`).
    lockAngle: 0.35, // rad (20°) the board may be off along the rail or square across it
    lockLean: 0.4, // lean (of balanceMax's units) inside which the base counts as flat
    lockPlace: 0.3, // across the rail: how far the rail may sit from the weight along the board, in half-board lengths (0.3 ≈ 23 cm: between the feet with the sticks quiet)
    relock: 0.8, // fraction of the tolerances to come back inside before a slipping board locks again — so it doesn't flicker at the edge
    lockSettle: 16.0, // 1/s² the legs bring the lean back at when locked; correctionGain / this is how far a full stick still leans you
    lockDamping: 0.7, // ζ on that
    twistOut: 1, // 1 (two sticks): the turn the lower body put the board through under the rider — a shifty onto the rail, the stick on it — is a shifty again as the board leaves: let go and it swings back in line, held it lands as a slash. 0: the board leaves as it sat, as if the whole rider had turned
    shuffleRate: 0.6, // half-board lengths per s the legs walk the board along under a held press, across the rail, until the rail is under the weight (0.6 ≈ 0.45 m/s). 0: a position can only be landed
  },
  wall: {
    minAngle: 1.13, // rad ≈ 65° from up — surface steeper than this, fast enough, is a wallride
    minSpeed: 8.0, // m/s to get onto a wall
    exitFraction: 0.75, // the wall lets go below this × minSpeed (6 m/s) and full gravity takes you back down — lower than getting on, so a wall taken at the speed doesn't flick off
    gravityScale: 0.35, // fraction of gravity while walled
    drag: 3.0, // m/s² while walled
    popScale: 0.5, // fraction of the pop that goes up the face when popping onto a wall — the rest is absorbed by the stick
    lipTakeoff: 1, // 1: leaving a quarter pipe's top is a takeoff — the stick sets the spin, as a pop would. 0: older rule, a roll-off
    vertReturn: 0.6, // m/s back into the pipe on leaving a quarter-pipe top, so the air lands on the face, not the coping
    vertFace: 0.7, // surface-normal y below which a pipe's face counts as climbed for vertExit — the upper half of the transition; the vertical strip at the top is only cm wide and a tick can step over it
    vertExit: 1, // 1: any exit going up off a pipe that was just ridden steep comes back in, using the face it climbed — the board leaves a few cm past the coping, where the surface is already the deck's. 0: older rule, only off the steep face itself
    popAngle: 0.35, // rad from up: on a wall's transition steeper than this, a pop drives you up the face instead of off it
  },
  // Built wallrides (docs/walls-plan.md, sim/states/walled.ts): faces ridden on the base.
  panel: {
    gravityScale: 1.0, // fraction of gravity pulling down the face while ridden. 1: a wallride is carried on momentum, up and back down as a thrown ball goes (was 0.35, the snow wall's number: rides floated two to three times as long as a real one)
    friction: 1.5, // m/s² the face takes off (plywood under a waxed base), on top of air drag
    minSpeed: 6.0, // m/s along the face to get on it
    exitFraction: 0.6, // lets go below this × minSpeed
    captureAngle: 0.96, // rad (~55°): travel within this of the face's run is a wallride; squarer is a bonk
    captureDist: 0.35, // m from the face the board catches it
    climb: 0.7, // fraction of the speed into the face that turns up it on catching it, as a transition turns it
    thickness: 0.15, // m of panel behind the face — riders inside it are pushed out
    rideHeight: 0.05, // m the board's centre sits off the face
    steerRate: 1.2, // rad/s the left stick turns the run on the face at full lock
    popScale: 1.0, // fraction of a snow pop a pop off the face gives
    popUp: 1.0, // how much of a pop off the face goes up rather than straight out (normal + popUp·up; 1 = 45°): so a plain one comes down landable
    leaveSpeed: 0.5, // m/s off the face when it lets go, so it isn't caught again next tick
    bonkSpeed: 3.0, // m/s into a face, not a wallride, past which you bounce off and go down; under it you're pushed off and carry on
    bonkRestitution: 0.2, // fraction of the speed into the face given back on a bonk
  },
  // The tow (docs/street-spots-reference.md "Winch"): a rope to a winch pulls you up to speed
  // on flat ground. A velocity target with capped acceleration, not a spring: it spools you up
  // to `speed` and holds you there. Any time off the snow lets go, as you let go of the handle
  // to hit the feature. X: a tap lets go, or hooks on if you're not towed; held, plants the
  // winch where you stand. B held sets the start (where Y puts you back) where you stand.
  winch: {
    speed: 10.0, // m/s the tow pulls to, unless the spot's winch sets its own
    accel: 3.0, // m/s² the most the tow adds a second — a winch spooling up, not a slingshot
    release: 6.0, // m from the winch where the rope lets go by itself
    maxRope: 150.0, // m of rope: further from the winch than this you can't hook on
    plantHold: 0.6, // s X (or B) held to plant the winch (set the start) where you stand
    plantSpeed: 1.5, // m/s, slower than this to plant
  },
  // Skating: one foot out of the binding, pushing along on the flat. A (C on the keyboard)
  // pushes; held, it keeps pushing every `interval`.
  skate: {
    push: 1.2, // m/s each push adds along the board
    maxSpeed: 3.0, // m/s past which a push adds nothing — skating is getting about, not speed
    interval: 0.45, // s between pushes while A is held
  },
  butter: {
    popCarry: 1.0, // two sticks: fraction of the butter's pivot rate a pop out of it carries into the spin
    press: 0.65, // |stance| where a press starts to become a butter
    maxSpeed: 12.0, // m/s, above which there is no butter — you carve on a press instead
    speedFade: 3.0, // m/s below maxSpeed over which the butter fades in
    gripScale: 0.3, // grip multiplier at full butter — the board lets go sideways
    yawRate: 3.2, // rad/s of pivot at full butter and full edge stick, independent of speed
    edgeGrip: 0, // 0..1 of the edge's grip (and its carve drag) kept at full butter — the edge stick steers the pivot instead of biting
    pitch: 0.2, // rad the board tips onto the pressed end at full butter — render only
    turnStick: 1, // two sticks: 1 the press is the left stick ↑↓ (the legs), the pivot the right stick ←→ (the shoulders), the tuck L2. 0 the older mapping: press on the right stick, pivot on the edge, tuck and stand tall on the left stick ↑↓
  },
  /**
   * Grab timing. `reach` and `release` are the real feel numbers — the rate the rider blends
   * toward an anchor and back, and the rate the sim's grip ramps in play. `hold` only exists
   * for the pose-mode preview, where nothing is holding a button.
   */
  grab: {
    commit: 0.35, // right-stick magnitude past which the hand goes for the board
    switchGrabs: 1, // stick model 2: took off switch, a bumper grab is the switch version — LB the leading hand, mirrored nose-for-tail, so the method input is a switch method. 0: older rule, LB the left hand always, nothing mirrored
    switchMirror: 2, // 2: a grab after a switch takeoff is the switch version — same stick, same named grab, mirrored. 1: judged by travel as the hand goes (mirrors mid-spin)
    stickModel: 2, // 2: LB (left/front hand) or RB (right/back hand) held + stick direction picks a named grab, never mirrored riding switch. 1: stick alone, sideways is indy/melon. 0: stick alone, linear
    stickBand: 0.2, // rad either side of sideways that is still the edge's main grab (stick model 1)
    edgeSharpness: 2.0, // stick X gain onto the edge coordinate — >30° off vertical is a full rail
    tweakEnter: 0.55, // stick magnitude past which the tweak starts
    tweakRate: 4.5, // 1/s (was 10, slowed by play: tweaks read instant), board shoved out toward the stick's depth
    tweakRecover: 8.0, // 1/s (was 14), board springs back to spinFrame on release — sets how forgiving §6 is
    untweakRate: 7.0, // 1/s, board brought back under while the hand still holds (stick eased in). 0 = tweakRecover
    tweakGain: 1.0, // extra board attitude at full push, × the grab's own, where no tweaked anchor exists
    /**
     * rad, cap on board pitch against the clean frame. A method wants 70–100°; at the old
     * 1.15 (66°) the board could not reach the angle that makes one. Sim-side, because the
     * landing test judges the drawn board.
     */
    tweakPitchMax: 1.75,
    /**
     * rad of roll about the board's own long axis at full `tweakRoll` — the base turning to
     * face away from the rider. Much smaller than the pitch cap: the roll is part of the look
     * but a method is predominantly a pitch. Sim-side for the same reason.
     */
    tweakRollMax: 0.6,
    // Board attitude per grab — rad of pitch (nose up) and 0..1 of tweakRollMax of roll —
    // as authored in each anchor. Sim-side because the landing test judges the drawn board;
    // pose mode's "write to anchor" copies an anchor's boardPitch/tweakRoll into these.
    indyPitch: -0.16,
    indyRoll: 0,
    indyYaw: 0,
    indyNosebone: 1, // 1: indy's full push is its own attitude below, the nosebone. 0: tweakGain × its base, as before
    indyNosebonePitch: -0.78, // indy at full push: front leg boned, nose pushed down and away
    indyNoseboneRoll: 0,
    mutePitch: 0.34,
    muteRoll: -0.61,
    muteYaw: 0.37,
    japanPitch: 0.91, // japan is mute shoved out: mute's spot at full tweak
    japanRoll: 1,
    japanYaw: 0,
    melonPitch: 0.31,
    melonRoll: 0.35,
    melonYaw: 0,
    melonBone: 1, // 1: melon's full push is its own boned attitude below. 0: tweakGain × its base, as before
    melonBonePitch: -0.63, // melon at full push: front leg boned, nose down — the other way from the method's nose up
    melonBoneRoll: 0.95, // heel edge up in the hand, the base turned out
    methodPitch: 0.55,
    methodRoll: 0.72,
    methodYaw: -1.01, // rad the whole rider and board turn about up while the grab is held (every grab has one; pose mode's `turn` writes it). Judged at touchdown like a held shifty
    methodBone: 1, // 1: method's full push is its own boned attitude below. 0: tweakGain × its base, as before
    methodBonePitch: 0.87, // method at full push: back leg kicked out straight, nose up
    methodBoneRoll: 1, // the base turned right out
    stalefishPitch: 0.3, // a little nose up, like the mute's 0.34 (was −0.18)
    stalefishRoll: 1,
    stalefishYaw: 0.7,
    stalefishBone: 1, // 1: stalefish's full push is its own attitude below, nose up. 0: tweakGain × its base, as before
    stalefishBonePitch: 0.65, // stalefish at full push: nose up in front of the rider, hips back over the tail
    stalefishBoneRoll: 1,
    nosegrabPitch: 0.36,
    nosegrabRoll: -0.28,
    nosegrabYaw: 0,
    tailgrabPitch: -0.55,
    tailgrabRoll: -0.2,
    tailgrabYaw: 0,
    tailBone: 1, // 1: the tail grab's full push is its own boned attitude below. 0: tweakGain × its base, as before
    tailBonePitch: -1.3, // tail grab at full push: tail pulled up to the hip, front leg boned, nose kicked down
    tailBoneRoll: -0.4,
    // Stick model 2's own grabs. First guesses until posed in pose mode and written back.
    seatbeltPitch: -0.52,
    seatbeltRoll: -0.37,
    seatbeltYaw: 0.82,
    seatbeltTweakedPitch: -0.75, // rad at full push: its own, not tweakGain's double — −1.04 crossed the thighs
    seatbeltTweakedRoll: -0.74, // of tweakRollMax at full push: tweakGain's double, which the legs take
    crailPitch: 0.82,
    crailRoll: -0.2,
    crailYaw: 0.66,
    crailTweakedPitch: 1.05, // full push: its own, not tweakGain's double — 1.64 rad folded the arm into the head
    crailTweakedRoll: -0.4,
    chickenSaladPitch: 0.44,
    chickenSaladRoll: 1,
    chickenSaladYaw: 0.49,
    roastBeefPitch: 0.31,
    roastBeefRoll: 1,
    roastBeefYaw: 0.8,
    reachTime: 0.3, // s (was 0.18, slowed by play), crouch to full grab
    easeGrip: 1, // 1: the board's grab attitude eases in and out with the grip (smoothstep). 0: older rule, linear
    holdTime: 0.4, // s at full grab — preview envelope only, gameplay holds while held
    releaseTime: 0.22, // s (was 0.14), grab back to crouch. Quicker than the reach: you snap back to land
    /**
     * 0..1 of the body blend completed before the hand starts closing on the board. Without
     * it every grab passes through an unreachable pose mid-transition, because crouch is a
     * shallower crouch than any grab and the halfway body is further from the board than
     * either end. Raise it if an arm still snaps on the way in.
     *
     * Measured with `legLead` (npm run grabs): 0.75 was the floor with the body in one piece.
     * With the knees bringing the board up first, 0.3 keeps every grab at reach ≤ 1.01 and the
     * hand stops hanging while the board rises into it — knee twist on the way in went from
     * 268 to 80 summed degrees over 60, limb overlap down ~13%.
     */
    gripDelay: 0.3,
    legLead: 0.65, // 0..1 of the reach by which the knees have pulled the board up — legs and board attitude lead, torso and hand follow. 1: all in step
    gripOut: 0.04, // m the hand's grab point sits past the edge (and past the tip hold), so the mitt wraps the edge rather than sinking into the deck. Render only
    /**
     * Reach above this tints the arm amber in pose mode; above 1.0 it goes red.
     *
     * The red-only overlay was a cliff, and it turned out to *teach* posing at the limit: you
     * push a slider until the red just disappears and stop, which lands you on the boundary.
     * Six of the eight authored grabs came back between 0.97 and 1.00, one at 0.9994. That is
     * the worst place to be — at full extension the elbow is confined to a few centimetres and
     * the arm cannot route around anything. Amber marks "valid but no margin left".
     *
     * 0.90 lights every current anchor amber, and that is the honest answer rather than a
     * broken threshold: the eight run 0.934 to 0.999, so the whole set really is at full
     * extension. Do not raise this to make the indicator look discriminating — that is fitting
     * the instrument to the data. Real elbow freedom wants 0.85 or below (17 cm of pole radius
     * against 12 cm at 0.93), so if the amber ever goes away it means the poses improved.
     */
    reachWarn: 0.9,
  },
  rig: {
    // Speed check (L2), drawn: the board swings across the travel and the edge digs in, spray
    // off it. Render only — the sim's brake is unchanged by it.
    skidYaw: 1.2, // rad the board turns off the travel at full L2 (~70°)
    skidRate: 8, // 1/s it swings round and back
    skidEdge: 0.5, // edge it shows at full skid, of full
    skidSpray: 0.6, // spray, as m/s² of scrub per m/s of speed at full skid
    slashSettle: 8, // 1/s a slash, landed, goes from the air shifty's shape (board about its centre, hips round with it) to the skid's (tail round the front binding, body down the line) — and a skid's pivot crosses to the other binding when the rider comes round to the other stance with it still drawn. 0: at once
    thigh: 0.44, // m
    // The arm kept off the legs (rig.ts clearLegs): dressed radii, and how much of the overlap is pushed out.
    armClear: 1, // 0..1 of an arm–leg overlap pushed out, elbow fully, the hand by what it isn't yet gripping. 0: off
    armTwistMax: 2.6, // rad (~150°) of upper-arm twist a push may not take the elbow past
    armClearTurn: 0.8, // rad, the most the elbow may swing round a leg from where the arm put it
    armRadius: 0.058, // m, sleeve
    thighRadius: 0.09, // m, trouser at the thigh
    shinRadius: 0.075, // m, trouser at the shin
    hipsRadius: 0.14, // m, jacket at the hips and lower back — the forearm only
    shin: 0.44, // m
    upperArm: 0.33, // m
    forearm: 0.33, // m, to the grip rather than the wrist — 0.66 total, adult shoulder-to-grip
    hipWidth: 0.18, // m between leg roots
    shoulderWidth: 0.36, // m between arm roots, along the board
    stanceWidth: 0.52, // m between bindings
    stanceFront: 15, // ° front binding angle, + toe toward the nose. Each knee aims off its own foot (kneeSplay is the offset, set at ±15)
    stanceBack: -15, // ° back binding angle, + toe toward the nose: −15 is duck, +6 a forward stance
    stanceTurn: 0.5, // fraction of the feet's mean angle the hips turn with them toward the nose: duck stays square, forward opens up
    hipHeight: 0.86, // m above the deck, uncompressed
    spine: 0.52, // m hips to shoulders
    neck: 0.16, // m shoulders to head
    curlHeadLift: 0.6, // fraction of the upper-back curl the neck takes back, keeping the eyes up
    crouchDepth: 0.28, // m the hips drop at full compress
    hipStiffness: 180.0, // ω² for the hip spring — ω = sqrt of this, so 180 is ~13.4 rad/s (was 250, loosened by play)
    hipDamping: 0.85, // ζ — 1.0 is critically damped; under it the crouch gives a little past and settles
    landBlendClean: 0.12, // s the drawn board takes from its air attitude onto the slope after a clean landing (render)
    landBlendSketchy: 0.2, // s after a sketchy one
    terrainAbsorb: 0.012, // m the hips drop per m/s² the board is pushed up (transitions, a landing ramp's bottom); rise over knuckles and rollers
    terrainAbsorbMax: 0.16, // m either way
    edgeRoll: 0.55, // rad the board tips at full edge stick, drawn only — at once, whatever the body is doing
    // Balance (drawn): the rider stands along the felt up — gravity plus the board's own
    // acceleration — so a carve leans by its load, a traverse stands plumb with the board edged
    // into the hill, a brake leans back against the stop. Sprung, so turns change like a body.
    leanGain: 1.0, // × the balance angle drawn. 0: older look, the edge stick's roll only
    leanLead: 0.15, // rad the body tips with the edge stick itself, ahead of the balance
    edgeAgree: 0.3, // |edge| by which the board has taken up all of the body's lean, where the stick and the lean agree
    legAngleMax: 0.3, // rad (17°; was 0.45, which read as loose ankles: the board rolled 26° under an upright rider) the board can be edged away from the body's lean — through an edge change the board leads; past this it brings the body with it
    leanAhead: 1.0, // 0..1 of the load the edge is asking for (the board's turn rate at this speed) the body leans for before it arrives — it crosses over with the edge change, not a quarter second after it. 0: the felt load only, the body late
    leanRate: 11.0, // rad/s natural rate of the lean spring — lower is a looser, later body (was 7: the edge change lagged)
    leanDamping: 0.75, // ζ of it — under 1 swings a little through the edge change
    leanMax: 1.05, // rad (60°), the most the rider and board tip
    edgeLift: 1.0, // × half the waist × sin(tip) the board is lifted, so it rides on its low edge rather than through the snow
    takeoffLean: 0.35, // s over which the rider, leaving the snow banked over an edge, comes level in the air — off the heels leaning back, off the toes out over them. Drawn only. 0: older rule, upright the frame the board leaves
    absorbPerImpact: 0.034, // m of extra hip drop per m/s of landing impact (was 0.022: a landing gave 7 cm past the reach)
    absorbMax: 0.34, // m, the most a landing folds the legs — the squat's floor
    absorbRecover: 3.2, // 1/s the legs let a landing back out once the absorb window ends — ridden out of over ~0.6 s. 0: older rule, straight back up
    landKick: 0.22, // fraction of the impact speed the hips keep falling at as the board meets the snow — the quick first of the absorb. 0: off
    edgeHipShift: 0.1, // m of hip lean toward the edge at full edge
    stanceHipShift: 0.14, // m of hip travel toward nose/tail at full press
    stanceSpineSide: 0.3, // rad of spine lean into a press
    spineBendBase: 0.18, // rad of forward fold standing
    compressSpineBend: 0.25, // rad of extra fold at full compress
    spineCurlBase: 0.45, // rad the upper back rounds riding — the hunch over the board
    compressSpineCurl: 0.3, // rad of extra rounding at full compress
    railLean: 0.25, // m of hip shift at full rail balance — the lean you're fighting, drawn
    railTilt: 0.35, // rad the rider tips about the rail at full balance, toward the side they're falling to
    pressPitch: 0.25, // rad the board tips onto the rail at full contact — a nose press is nose down
    pressHipShift: 0.12, // m of hip travel toward the contact at full contact
    // Across the rail with the weight on an end (contact, −1 tail … +1 nose): a blunt has the
    // rail under a foot, a nose/tailslide has it out at the tip. Names (tricks.ts) and poses.
    slideEndMin: 0.15, // |contact| below which a slide is centred — a boardslide or lipslide
    bluntContact: 0.34, // |contact| of a foot (half the stance over half the board): a pure blunt
    slideContact: 0.47, // |contact| from which it is a noseslide or tailslide; between, blended and named by the nearer
    bluntPitch: 0.35, // rad the board stands up on a blunt, free end high
    spineStiffness: 35.0, // ω² for the spine twist and head springs, like hipStiffness — ω ≈ 5.9 rad/s (was 55)
    spineDamping: 1.0, // ζ
    counterRotation: 0.6, // rad (~34°) the shoulders wind against the coming spin at a full wind-up (was 1.0 under the older rule, which reached ~0.45 at a wind-up's edge and crouch)
    windTwist: 1, // 1: under spin model 1 the shoulders wind by the wind-up itself, like the arms and hips, and hold it when the board rolls onto the other edge. 0: older rule, by the edge held through the charge
    shoulderLead: 0.45, // rad, shoulders ahead of the board at full takeoff spin
    // Body sequencing (trick spec): rotation travels up the chain — arms, shoulders, hips,
    // board last. Each is a spring on its own yaw offset from the board; the arms are
    // stiffest, so at the pop they snap round first and the hips follow late.
    armWind: 0.9, // rad of arm swing against the coming spin at full charge
    hipWind: 0.35, // rad (~20°) the hips wind
    armLead: 0.8, // rad the arms lead the board in the air at full spin
    hipLead: 0.2, // rad the hips lead
    armSpread: 0.9, // rad the arms open out along the board — at the lip, and to stop the spin for landing
    rideHeadYaw: 0.9, // rad the head turns from straight across the board toward the way of travel — riders look down the hill. Mirrored riding switch
    spinLook: 1, // 1: spins land with the head over the nose shoulder (backside) or the tail's (frontside) — blind landings look uphill
    spinLookMin: 1.5, // rad/s of yaw below which an air keeps the riding look
    landLookHold: 0.3, // s the spin's look holds past touchdown before the head comes round
    shiftyHipFollow: 0.6, // fraction of an air shifty the hips turn with the board — the legs don't twist the whole way
    shiftyCounter: 0.15, // fraction of an air shifty the shoulders turn the other way, against the board
    shiftyGrabTurn: 0.7, // fraction of a shifty the whole rider turns through while a hand holds the board — the rest twists the board under the body. 0 leaves the hand short of the board (up to 16 cm on a nose or tail grab)
    armTuck: 0.4, // rad the arms pull in when tucking to spin faster (spin model 1)
    openTime: 0.3, // s before touchdown the rider opens up and squares to the board
    lipSpreadTime: 0.12, // s of arm spread just after leaving the snow
    armChainStiffness: 280.0, // ω² of the arm springs — fastest, they lead (was 500, loosened by play)
    shoulderChainStiffness: 150.0, // ω² of the shoulder twist — follows the arms (was 260)
    hipChainStiffness: 85.0, // ω² of the hip spring — slowest, they follow (was 150)
    chainDamping: 0.6, // ζ of both (was 0.75): a little overshoot, so the body swings rather than lands on its target
    // No-grab airs: knees up and a slouch — style, and what a rider does to stay compact.
    airCrouch: 0.22, // m the hips come down toward the board in an air without a grab
    airSlouch: 0.35, // rad of extra upper-back curl
    airFold: 0.15, // rad of extra fold at the hips
    airCrouchRate: 3.5, // 1/s (was 6) it comes on after takeoff and goes as a grab takes over
    landReach: 0.6, // 0..1 of the air crouch let out over the last openTime before touchdown — legs reach for the snow, so the absorb has somewhere to go. 0: older rule, lands compact
    landReachRate: 10.0, // 1/s the legs let out for the landing — quick enough to show inside openTime. 0: older rule, at airCrouchRate (3.5/s only got ~65% of the way there)
    // Pop and suck-up (render only): legs drive long off the lip, then pull up toward the chest.
    popExtend: 0.12, // m the hips rise off the board at a full pop — the legs straightening. 0: off
    popArms: 0.35, // rad the arms come up and out with it — the spread off the lip (replaces lipSpreadTime's step)
    popArmsTime: 0.4, // s the arms swell up and settle back over
    // The shoulder line tipped toward the side that is down. Winding up on an edge the chest
    // leans over it and the arm on the high side lifts while the low one drops — a toe-edge
    // backside, opened up, has the heel-side arm up. In the air the same from the spin axis's
    // tilt, so a cork's lead arm stays up through the cork. 0 and 0 = off
    shoulderTilt: 0.25, // rad of chest lean toward the low side at full tilt
    leadArm: 1.4, // rad the high-side arm lifts at full tilt; the low one drops half that
    leadArmRate: 6, // 1/s the tilt eases toward its target — the lip's tilt carries into the air
    leadArmEdge: 0.35, // |edge| × wind-up on the snow for the full tilt — a set edge, wound most of the way
    popExtendTime: 0.2, // s after leaving the snow the extension lasts (was 0.15: over before the legs got there)
    popSnap: 3.0, // × hip spring stiffness while the legs drive long off the snow — the pop is explosive, the rest of the body isn't. 0 or 1: off
    popExtendSpeed: 3.0, // m/s rising off the surface left (the pop's own speed, not the kicker's) for the full extension — a big charge opens more
    suckUp: 0.32, // m the hips come toward the board while climbing and over the top — the knees to the chest. Replaces airCrouch's depth there; airCrouch is held on the way down. 0: older rule, the air crouch alone
    suckUpRate: 6.0, // 1/s the suck-up comes on after the extension and eases back to airCrouch past the top
    suckUpFall: 2.0, // m/s of falling past the top the suck-up holds until — about 0.2 s
    landFollow: 1.0, // 0..1 of a change in the board's tilt on the snow (touchdown onto the slope, a lip, a knuckle, a bank met suddenly) the body doesn't take at once: it bends at the hips over the board, then comes back. Was 0.7: the 0.3 it took at once was a jerk at every sudden change of ground. 0: off, the body turns rigidly with the board
    landFollowMax: 0.7, // rad cap on that bend, each axis (was 0.5: a steeper change than that jerked the body by the rest)
    sideStiffness: 20.0, // ω² of the bend toward the heels or toes coming back — ω ≈ 4.5 rad/s, slower than landStiffness: met with a sudden side slope the rider stays upright over a board tipped under them, and only comes round to it if it lasts. What the felt lean takes over, the hips give back. 0: older rule, landStiffness on both axes and no hand-over
    landFold: 1.8, // rad of fold at the hips per m of landing absorb (absorbPerImpact): the chest comes over the knees. 0: off
    landStiffness: 60.0, // ω² of the bend's and the fold's spring — ω ≈ 7.7 rad/s; damped at chainDamping
    headLead: 0.18, // s, head looks where the board will be this far ahead
    headTurnMax: 1.2, // rad, neck limit on that look
    // Loose body (secondary.ts): the rider trails the board's acceleration instead of being
    // bolted to it. Acceleration is smoothed first, so a landing is a shove, not a spike.
    accelSmoothing: 12.0, // 1/s on the acceleration the body reacts to
    armLag: 0.03, // rad of arm swing per m/s² — arms trail, back and out
    armMax: 0.6, // rad
    armStiffness: 40.0, // ω² of the arm swing — low, so they swing and settle
    armDamping: 0.35, // ζ
    hipSway: 0.012, // m of hip travel per m/s², against the acceleration
    hipSwayMax: 0.08, // m
    hipSwayStiffness: 90.0, // ω²
    hipSwayDamping: 0.6, // ζ
    carveLead: 0.35, // rad of shoulder turn into a carve per rad/s of heading change
    carveLeadMax: 0.5, // rad — a landing's heading snap would otherwise wrench the shoulders
    // Carving posture (docs/two-stick-controls-spec.md §8). Driven by the load across the
    // board — the smoothed board-frame acceleration the loose body already reads — so legs
    // and torso shape the turn apart, and a set edge at walking speed carries no posture.
    carveLoadFull: 0.7, // g across the board at which the posture is full (was 0.25: every turn was a full-load pose; real carves pull 0.5–1.3 g)
    carveCrouch: 0.2, // m the hips drop at full load; the load passes zero between turns, so you rise there
    crossUnderSpeed: 14.0, // m/s above which the hips stop rising between turns — the legs swing under a low body
    crossUnderFade: 4.0, // m/s over which that comes in
    crossUnderHold: 0.7, // fraction of the full-load crouch held between turns at speed — with carveFlow, between linked turns only, not riding straight
    // Flex through a carve (docs/flex-reference.md): the load is taken up by a spring and
    // soft-limited, the legs sink through the turn and stand up over the board at the edge
    // change. All drawn. carveFlow 0: older rule, the posture is the load itself.
    carveFlow: 12.0, // rad/s natural rate the carve posture follows the load — it only rounds the swap off; the slow part is the legs (carveSinkRate)
    carveSinkRate: 3.0, // 1/s the legs sink into a turn — still going down two thirds through it
    carveRiseRate: 8.0, // 1/s they come up out of it
    crossOverRise: 0.07, // m the hips come up past the riding stance at the edge change after a turn — legs long, over the board
    crossOverArms: 0.3, // rad the arms open out with it
    crossOverBand: 0.45, // load (0..1) under which the edge change counts as crossing over
    crossOverMemory: 1.4, // 1/s a ridden turn is forgotten — riding straight, the stand-up and the low hold fade
    angulation: 0.35, // rad the torso tips back toward the outside at full load — legs in, chest over the edge
    heelSit: 0.08, // m the hips move toward the heel edge on a heelside turn — sitting into it
    // Heel edge, drawn: the shins come back toward the highbacks instead of the ankles folding
    // over the toes — the hips sit back some of the way and the knees open along the board for
    // the rest. Part way on purpose: all the way (1.0) is a chair, hips on the snow. 0: older look
    highback: 0.4, // 0..1 of the way the hips sit back to put the shins on the highbacks
    highbackSitMax: 0.2, // m, the most the hips move back for it
    highbackSplay: 0.35, // rad the knees open along the board on the heel edge — takes the shins off the toes without sitting further
    highbackLean: 0.2, // rad (11°) the highback leans toward the toes — where the shin rests
    highbackEdge: 0.25, // rad of heel-edge angle by which the shins are fully on them
    highbackFold: 0.6, // rad the chest folds forward per m the hips sit back — staying over the board
    heelSitDrop: 0.1, // m of extra hip drop on a heelside turn
    heelArms: 0.35, // rad both arms come forward on a heelside turn, counterweight to the sit
    toeKneeDrive: 0.35, // rad the knees turn toward the toes on a toeside turn (kneeSplay down) — driven at the snow
    toeHipBack: 0.03, // m the hips stay toward the heel on a toeside turn, over the board while the knees go in
    carveLook: 1.0, // s ahead along the turn the head looks, within headTurnMax
    handDragLoad: 0.8, // fraction of full load past which the trailing hand reaches toward the snow inside the turn
    handDrag: 0.6, // rad of trailing-arm swing toward the inside at full load; the lead arm lifts half that the other way
    // Posture, drawn (two sticks, left stick Y on the snow).
    tuckDrop: 0.16, // m the hips drop at full tuck
    tuckFold: 0.35, // rad the chest folds over the knees at full tuck
    tallRise: 0.05, // m the hips come up standing tall
    tallFold: 0.15, // rad the chest straightens standing tall
    driveDrop: 0.14, // m the hips drop stood back in a fully loaded carve — the sharp carve, laid into the turn
    driveFold: 0.25, // rad the chest folds over the knees doing it on the heels
    pushDrop: 0.12, // m the hips dip through a skating push
    pushFold: 0.3, // rad the chest leans over the front foot through a push
    tuckArmSwing: 0.45, // rad the arms come forward at full tuck
    tuckElbow: 0.7, // rad more elbow bend at full tuck — arms pulled in
    // Side flips, drawn. The shape follows the sim's tuck — a ball turns fast, a layout slow —
    // with which way over on top. Full at a full-rate side flip, less as it slows.
    flipShapeRate: 6.0, // 1/s the shape comes on after the pop and lets go after touchdown
    flipTuckDrop: 0.25, // m the hips come down fully tucked — knees up to the chest
    flipTuckFold: 0.45, // rad the chest folds over the knees fully tucked
    flipTuckArms: 0.8, // rad the arms come forward, reaching for the shins, fully tucked
    flipOpenStretch: 0.2, // m the hips rise fully opened out — legs long
    flipOpenArms: 2.4, // rad the arms swing up fully opened out — π is straight overhead
    heelFlipArch: 0.3, // rad the chest opens back toward the heels at the hips
    heelFlipCurl: 0.7, // rad the upper back un-rounds and arches
    heelFlipHead: 0.8, // rad the head goes back, looking over it for the landing
    toeFlipFold: 0.3, // rad the chest folds toward the toes at the hips
    toeFlipCurl: 0.3, // rad the upper back rounds over
    toeFlipHead: 0.4, // rad the chin comes in
    // Ollie / nollie, drawn: the board loaded onto the pressed end while crouching, then the
    // other end snapping up off the pop.
    popLoadPitch: 0.12, // rad the board tips onto the pressed end at full press and full crouch
    popPitch: 0.35, // rad (~20°) of nose-up (ollie) or tail-up (nollie) at the peak of the snap, full press
    popPitchTime: 0.35, // s the snap takes, up and back level
    tipRate: 20.0, // 1/s the drawn press tip eases at — the butter or load on the snow into the pop's snap, without a jump at takeoff. 0: older rule, instant
    drawFollow: 30.0, // 1/s the drawn board follows the sim's suck-up (air.suckUp) — quick; it only takes the snap out of a landing or a rail catching it mid-draw
  },
  // Cloth (9c): springs on the fixed tick in render/secondary.ts, so replay reproduces
  // them; they change the spring hash, not the sim. Angles in rad, rates in rad/s.
  cloth: {
    skirtStiffness: 90.0, // ω² of the jacket skirt about the waist
    skirtDamping: 0.35, // ζ — under-damped, so it swings past and settles
    skirtWind: 0.03, // rad of swing per m/s of travel, blown back
    skirtMax: 0.55, // rad, the most the wind holds it out
    skirtImpact: 0.35, // rad/s kick per m/s of landing impact
    hoodStiffness: 60.0, // ω² of the hood about the back of the neck
    hoodDamping: 0.3, // ζ
    hoodLag: 0.06, // rad the hood trails per rad/s of spin
    hoodMax: 0.5, // rad
    hoodImpact: 0.4, // rad/s kick per m/s of landing impact
    flutterPerSpeed: 0.00045, // m of shell flutter per m/s of speed — a pure function of sim time, no state
    flutterMax: 0.008, // m
  },
  // Sun, sky and haze (render/light.ts), render only. On white snow the shadows show the
  // shape of the ground, so the sun is low and across the fall line.
  light: {
    sunElevation: 0.42, // rad above the horizon (~24°)
    sunAzimuth: 1.75, // rad from straight down the hill round toward +X: 0 is into the sun riding down, π behind you
    sunIntensity: 5.5,
    golden: 0, // 0 day .. 1 golden hour: sun, sky, shadows and haze toward the low sun's pink and lavender. A park can set its own light (Layout.light)
    sunny: 0, // 0 .. 1 a clear afternoon: the sun yellow, the haze pale gold, shadows staying sky blue. Over `golden`
    lampReach: 45, // m a light pole's light reaches on the snow at night (render/lamps.ts): full to a third of it, gone at its end
    lampDark: 0.07, // of its colour the snow keeps at night where no lamp reaches: 0 black, 1 no pools at all
    night: 0, // 0 .. 1 a lit slope at night: the sky dark under a town's glow, the shadows near black, and the one light the slope's floodlights — white, from wherever the sun is set (high, and from the poles' side). Over both
    treeSnow: 0, // 0 bare green .. 1 rimed white: snow on the trees' branches, the undersides and every other tip left dark
    tykky: 0, // 0 .. 1 share of trees drawn buried in crown snow (Lapland tykky): candles, drooping heads, bent arches, lumpy towers. Drawn only; the sim's cone is the same
    fill: 1.6, // blue sky fill: how light the shadows are
    toneMap: 1, // 0 none (clips), 1 Neutral, 2 ACES, 3 AgX. Neutral is linear to ~0.8 and only rolls off the top, so snow keeps its texture and hue
    exposure: 0.9, // multiplier into the tone map; the sun and fill are set against it. At 1.3 sunlit snow sat in the roll-off, every face the same white
    shadowSize: 160, // m, side of the square of ground the shadow map covers
    shadowAhead: 55, // m ahead of the camera the square is centred
    shadowMap: 2048, // px per side
    riderShadowBlur: 0.03, // m, half the width of the soft edge of the rider's own shadow (render/riderShadow.ts)
    fogNear: 150, // m where the haze starts
    fogFar: 900, // m where it is total
    // With real mountains round the park (render/scenery.ts) the haze is the air's, not a wall:
    hazeNear: 600, // m where it starts
    hazeFar: 26000, // m where it is total
  },
  // Render resolution follows the frame rate: on a slow GPU it drops until frames keep up, and
  // never climbs back to a ratio that was too slow. Render only.
  quality: {
    maxPixelRatio: 2, // × CSS pixels at best; capped at the screen's own
    minPixelRatio: 0.6, // × CSS pixels at worst
    fps: 50, // frames/s under which the resolution steps down
    // The low tier, tried before any resolution goes: plainer shadows and fine ground only near the rider.
    low: 0, // 0 when frames are slow, 1 always, -1 never
    lowShadowMap: 1024, // px per side
    lowFine: 35, // m from the camera the finest ground reaches (90 otherwise)
    lowLamps: 24, // lamps lit at night, the nearest: each is a step of the ground shader's loop (80 otherwise)
  },
  // Untracked snow off the piste, drawn: what grooming flattens out. Render only.
  surface: {
    drift: 0.3, // m height of wind drifts — light and shade only, the ground itself doesn't move
    driftSize: 3.5, // m across a drift; they run ~3× longer along the wind
  },
  // The board's line in the snow, painted into it like the corduroy: shades are × the snow's
  // brightness, 1 as it is, under 1 darker (and bluer), over 1 lighter. Render only.
  tracks: {
    spacing: 0.3, // m between points along the line
    width: 0.4, // m across in untracked powder, the board along its line: the trench
    pisteWidth: 0.12, // m across on the piste: the edge's cut
    cut: 1.3, // m of extra width with the board square across its line — a shifty, a speed check
    carveSlip: 0.3, // rad of board-off-line a carve has anyway, before the swath widens (~17°)
    depth: 0.15, // m deep in powder: sets how far the lip's shadow reaches across the floor
    floorShade: 0.9, // the trench floor in the sun
    shadowShade: 0.74, // the floor in the lip's shadow
    sunlit: 1.06, // the far wall, facing the sun
    pisteShade: 0.9, // the piste cut
    ragged: 0.35, // how much the edges wander, × the half width
    streaks: 0.18, // streaks along the line, like corduroy: 0 none
    lift: 0.015, // m above the snow, so it doesn't flicker into it
  },
  spray: {
    rate: 900, // particles/s at full scrub
    scrubRef: 18.0, // m/s² of edge scrub that saturates emission — measured carve range is 3..23
    life: 0.5, // s
    launch: 3.4, // m/s away from the edge
    spread: 2.2, // m/s random scatter
    rise: 1.6, // m/s upward bias
    size: 0.16, // m
    gravity: 6.0, // m/s²
    // Untracked powder, off the piste — drawn only; the ride itself is powder.* above.
    powderRate: 500, // particles/s of bow wave off the base at powderSpeed, straight running included
    powderSpeed: 15, // m/s at which the bow wave is full
    powderLoft: 1.8, // × rise, size and life of every particle: light snow hangs in the air
    powderSink: 0.1, // m the board rides under the powder surface
    sinkRate: 8, // 1/s how fast it settles in or comes up
  },
  audio: {
    /**
     * Muted for now — not wanted at this stage. Every layer and the landing thump run through
     * this one gain, so 0 silences the lot, and the slider brings it back live without a
     * reload. Was 0.55.
     */
    master: 0,
    edgeGain: 0.5, // edge bite at full scrub
    edgeFilterBase: 380, // Hz at a standstill
    edgeFilterGain: 95, // Hz per m/s
    edgeQ: 4.0,
    baseGain: 0.22, // base chatter on snow
    baseFilter: 700, // Hz lowpass
    windGain: 0.4,
    windSpeedRef: 22.0, // m/s where wind is full
    thumpGain: 0.7, // landing thump at full impact
    thumpRef: 12.0, // m/s of normal impact that saturates the thump
    thumpFilter: 220, // Hz lowpass — a thud, not a crack
    thumpDecay: 0.28, // s
  },
  haptics: {
    on: 1, // 1: rumble on the pad where the browser supports it (Chrome)
    pop: 0.3, // 0..1 motor strength on a pop
    rail: 0.45, // locking onto a rail
    land: 0.35, // a clean landing
    sketchy: 0.65, // a sketchy one, held twice as long
    bail: 1.0, // a bail, three times as long
    wind: 0.2, // a light tick at each third of wind-up (spin model 1), so you feel how much is loaded
    ms: 70, // pulse length
  },
  camera: {
    springStiffness: 5.5, // 1/s (was 9) — loose enough that the rider moves in frame
    lookStiffness: 7.0, // 1/s the aim point follows the rider — lets them drift off centre on turns and landings
    distance: 2.5, // m, behind the rider along heading
    height: 1.8, // m, along the contact normal
    lookAhead: 6.0, // m down the fall line — keeps the slope in frame, not the sky
    fovBase: 62, // deg
    fovSpeedGain: 0.5, // deg per m/s
    // Speed feel, all render-side: past speedFrom the camera tightens in and down and widens
    // its FOV, reaching full at speedFull — the ground near the board is what reads as fast.
    speedFrom: 8.0, // m/s (29 km/h) where the speed feel starts
    speedFull: 18.0, // m/s (65 km/h) where it is full
    speedFov: 14.0, // deg of extra FOV at full speed feel, on top of fovSpeedGain
    speedCloser: 0.25, // fraction the distance shrinks at full speed feel
    speedLower: 0.3, // fraction the height drops at full speed feel
    shake: 0.025, // m of camera judder at full speed feel, on the snow only
    shakeRate: 11.0, // Hz of the judder
    rollGain: 0.18, // rad per unit edge
    followSpeed: 3.0, // m/s above which the camera follows travel fully rather than the board
    swingMax: 6.0, // rad/s: the line of travel turning faster than this is a jump (a hip's landing, a bounce), not a carve — the camera comes round to it instead of following at once. 0: every turn is eased
    swingRate: 2.5, // 1/s the camera comes round after such a jump
    hipUpright: 1.0, // 0..1 over a hip: how far the camera's up comes back from the snow's normal to the world's. 0: older rule, it leans with whatever snow is underneath
    floor: 0.8, // m the camera is kept over the snow beneath it. Leaning with the snow it never gets this low; upright over a hip it would, behind a rider dropping off the table. 0: off
  },
  // Fly mode (render/fly.ts): the free camera that moves the start. Render-side like the
  // camera's; the sim reads none of it.
  fly: {
    height: 30.0, // m over the snow the camera starts at
    pitch: 0.6, // rad below the horizon it starts looking, over flat snow — on a hill, whatever looks at the rider from as far back
    speedPerHeight: 1.5, // 1/s: speed over the ground at full stick is this × the height over the snow — high up crosses a zone, low down places to a metre
    speedMin: 3.0, // m/s at full stick, however low
    speedMax: 500.0, // m/s at full stick, however high
    zoomRate: 1.2, // 1/s: R2 / L2 fully pulled move the camera out from / in toward the marker by this share of the way there a second
    heightMin: 2.0, // m the camera is kept over the snow, and as close as L2 brings it
    heightMax: 400.0, // m over the snow, as far out as R2 takes it
    follow: 8.0, // 1/s the camera's height settles over snow that rises or falls under it (never below heightMin)
    lookRate: 1.8, // rad/s the view turns at full right stick
    turnRate: 1.5, // rad/s L1 / R1 turn the start's facing off the fall line
    markerSize: 0.12, // the marker's length as a share of its distance from the camera, so it reads from any height
    markerMin: 1.5, // m, the marker's length up close — a board's
  },
};

export type Params = typeof params;
export type ParamGroup = keyof Params;

export function cloneParams(src: Params): Params {
  return JSON.parse(JSON.stringify(src)) as Params;
}

/** Overwrite `target` in place so live references (sim, panel) see the new values. */
export function applyParams(target: Params, src: Params): void {
  for (const group of Object.keys(target) as ParamGroup[]) {
    const dstGroup = target[group] as Record<string, number>;
    const srcGroup = src[group] as Record<string, number> | undefined;
    if (!srcGroup) continue;
    for (const key of Object.keys(dstGroup)) {
      const value = srcGroup[key];
      if (typeof value === 'number') dstGroup[key] = value;
    }
  }
}

/** The values as authored, captured at load before any tuning session mutates `params`. */
const DEFAULTS = cloneParams(params);

/**
 * Params for replaying a serialized take or preset. What it recorded wins; groups that did
 * not exist when it was recorded fall back to the authored defaults — the v1 takes predate
 * `params.rig` entirely. The fallback is the defaults and never the live values, so a take
 * stays immune to the tuning session it is being replayed inside of.
 */
export function withDefaults(src: Params, before?: Params): Params {
  const merged = cloneParams(DEFAULTS);
  // `before`: values that reproduce the sim from before a param existed, for params that
  // switched on new behaviour. Applied under `src`, so only keys `src` lacks take them.
  if (before) applyParams(merged, before);
  applyParams(merged, src);
  return merged;
}
