import * as THREE from 'three';
import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { createRig, neutralDrivers } from '../src/render/rig.ts';
import { interpolateRider } from '../src/render/scene.ts';
import { createSkid } from '../src/render/skid.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope } from '../src/sim/terrain.ts';

/**
 * The snow skid, regular against switch, headless: `npm run skid-pivot`. A scripted rider runs
 * straight down a slope to `SPEED`, nose first or tail first, throws the right stick and holds
 * it `HOLD` s. Prints what the sim did (speed scrubbed, how far the travel came round, the
 * swing) and what the drawn skid makes of it through the real skid.ts and rig.ts: how far each
 * binding moves when the board swings — the one that stays is the pivot — and whether the edge
 * it is drawn on is the one trailing the travel. Asserts nothing about feel; exits 1 if a skid
 * pivots on the trailing foot or is drawn on the leading edge.
 */
const SPEED = 12; // m/s the stick is thrown at
const HOLD = 0.6; // s it is held

// The rig paints its board and outfit on 2D canvases and bolts on a modelled binding, which
// node never loads (render/model.ts). Nothing here looks at either: blank stand-ins.
const named = THREE.Object3D.prototype.getObjectByName;
THREE.Object3D.prototype.getObjectByName = function (name: string) {
  return named.call(this, name) ?? new THREE.Object3D();
};
const image = (w: number, h: number): { data: Uint8ClampedArray; width: number; height: number } => ({ data: new Uint8ClampedArray(4 * w * h), width: w, height: h });
const noop = (): object => ({ addColorStop() {} });
const context = new Proxy({ getImageData: (_x: number, _y: number, w: number, h: number) => image(w, h), createImageData: image } as Record<string | symbol, unknown>, {
  get: (t, key) => t[key] ?? noop,
  set: () => true,
});
(globalThis as { document?: unknown }).document = { createElement: () => ({ width: 1, height: 1, getContext: () => context }) };

const slope = createSlope({ length: 3000, width: 3000, pitch: 0.28 });
const rig = createRig();
const deg = (r: number): string => `${((r * 180) / Math.PI).toFixed(0)}°`.padStart(5);
const cm = (m: number): string => `${(m * 100).toFixed(1)} cm`.padStart(8);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

type Foot = { fx: number; fz: number; bx: number; bz: number };

/** Both bindings in the rider's frame (+Z the nose, +X the heels), drawn as scene.ts hands the skid to the rig. */
function feet(shifty: number, pivot: number, foot: number): Foot {
  const d = neutralDrivers();
  d.shifty = shifty;
  rig.shiftPivot = pivot;
  rig.shiftFoot = foot;
  rig.edgeTip = 0;
  rig.apply(d, params);
  return { fx: rig.joints.footF.x, fz: rig.joints.footF.z, bx: rig.joints.footB.x, bz: rig.joints.footB.z };
}

let bad = 0;
let ran = 0;

function run(name: string, switchRide: boolean, rx: number, lt: number): void {
  const y = slope.sample(0, 0, createContact()).height + 0.05;
  const s = createRiderState({ position: { x: 0, y, z: 0 }, heading: switchRide ? 0 : Math.PI });
  const input = neutralInput();
  const skid = createSkid();
  const speed = (): number => Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z);
  const step = (): void => {
    tick(s, input, params, slope, TICK_DT);
    skid.apply(interpolateRider(s, s, 1), params, TICK_DT);
  };
  for (let i = 0; i < 60 / TICK_DT && speed() < SPEED; i++) step();
  const speed0 = speed();
  const course0 = Math.atan2(s.velocity.x, s.velocity.z);
  const heading0 = s.heading;
  input.rx = rx;
  input.lt = lt;
  for (let i = 0; i < HOLD / TICK_DT - 1; i++) step();
  tick(s, input, params, slope, TICK_DT);
  const view = interpolateRider(s, s, 1);
  skid.apply(view, params, TICK_DT);

  const turned = wrap(Math.atan2(s.velocity.x, s.velocity.z) - course0); // + anticlockwise from above: to the left
  // + along the nose: is the rider travelling nose first?
  const noseFirst = s.velocity.x * Math.sin(s.heading) + s.velocity.z * Math.cos(s.heading) > 0;
  const still = feet(0, 0, 1);
  const swung = feet(view.shifty, view.shiftPivot, view.shiftFoot);
  const front = Math.hypot(swung.fx - still.fx, swung.fz - still.fz); // nose-side binding
  const back = Math.hypot(swung.bx - still.bx, swung.bz - still.bz);
  const pivotNose = front < back;
  const leads = pivotNose === noseFirst;
  // The travel in the swung board's frame: toward its toes (−X) or its heels.
  const travelToToes = (noseFirst ? 1 : -1) * Math.sin(view.shifty) > 0;
  const lowToe = view.edge > 0;
  const trailingEdge = lowToe !== travelToToes;
  ran++;
  if (!leads || !trailingEdge) bad++;
  // Seen from above with the travel up the page: heading rising turns the board anticlockwise,
  // the leading end to the left and the trailing end to the right, whichever end that is.
  const trailingRight = wrap(s.heading + view.shifty - heading0) > 0;

  console.log(
    `${name.padEnd(26)} ${switchRide === s.switchRide ? '' : '(latch disagrees) '}` +
      `sim: ${(speed0 * 3.6).toFixed(0)} → ${(speed() * 3.6).toFixed(0)} km/h, travel turned ${deg(Math.abs(turned))} ${Math.abs(turned) < 1e-3 ? '     ' : turned > 0 ? 'left ' : 'right'}, swing ${deg(s.skidOffset)}  |  ` +
      `drawn: nose-side binding moved ${cm(front)}, tail-side ${cm(back)} → pivots on the ${pivotNose ? 'nose' : 'tail'}-side foot, the ${leads ? 'LEADING' : 'TRAILING'} one; ` +
      `trailing end swings ${trailingRight ? 'right' : 'left'}; on the ${lowToe ? 'toe' : 'heel'} edge, the ${trailingEdge ? 'trailing (uphill)' : 'LEADING (downhill)'} one`,
  );
}

console.log(`stick thrown at ${(SPEED * 3.6).toFixed(0)} km/h and held ${HOLD} s — ground.skidAngle ${params.ground.skidAngle}, air.switchShifty ${params.air.switchShifty}\n`);
for (const lt of [0, 1]) {
  const post = lt > 0 ? ', tucked' : '';
  run(`regular, stick →${post}`, false, 1, lt);
  run(`switch,  stick →${post}`, true, 1, lt);
  run(`regular, stick ←${post}`, false, -1, lt);
  run(`switch,  stick ←${post}`, true, -1, lt);
}

// The older drawn skid (render/skid.ts's second half): two sticks without the swing model,
// and one stick, where L2 is the brake and the side is the edge the rider is on.
const tunable = params as { ground: { skidAngle: number }; input: { scheme: number } };
const skidAngle = tunable.ground.skidAngle;
const scheme = tunable.input.scheme;
console.log('\nground.skidAngle 0 (two sticks, the older drawn skid):');
tunable.ground.skidAngle = 0;
run('regular, stick →', false, 1, 0);
run('switch,  stick →', true, 1, 0);
run('regular, stick ←', false, -1, 0);
run('switch,  stick ←', true, -1, 0);
console.log('\ninput.scheme 0 (one stick, L2 the brake):');
tunable.input.scheme = 0;
run('regular, L2', false, 0, 1);
run('switch,  L2', true, 0, 1);
tunable.ground.skidAngle = skidAngle;
tunable.input.scheme = scheme;

console.log(bad === 0 ? `\nall ${ran} skids pivot on the leading foot, on the trailing edge` : `\n${bad} of ${ran} skids pivot on the trailing foot or sit on the leading edge`);
process.exit(bad === 0 ? 0 : 1);
