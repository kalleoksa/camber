/**
 * Side flips, headless: the jump line, a centred charge, X flicked at the pop and held to a
 * release point, then centred. Prints the takeoff axis, what it was named and how it landed.
 */
import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { PARK } from '../src/park/park.ts';
import { createTrickReader, describe } from '../src/render/tricks.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope } from '../src/sim/terrain.ts';

const t = createSlope(PARK);
const all = PARK.kickers ?? [];
const lineX = all[0]?.x ?? 0;
const kickers = all.filter((k) => Math.abs(k.x - lineX) < 1).sort((a, b) => b.z - a.z);
const lipZ = (k: (typeof kickers)[number]) => k.z - (k.lipHeight / (1 - Math.cos(k.lipAngle))) * Math.sin(k.lipAngle);

function ride(kickerIndex: number, lx: number, ly: number, holdS: number) {
  const s = createRiderState({ position: { x: lineX, y: t.sample(lineX, 0, createContact()).height + 1.5, z: 0 }, heading: Math.PI });
  const reader = createTrickReader();
  let ki = 0;
  let air = -1;
  let axis = '';
  let name = '';
  for (let i = 0; i < 120 * 120 && ki <= kickerIndex; i++) {
    const inp = neutralInput();
    const k = kickers[ki];
    if (!k) break;
    const lip = lipZ(k);
    if (s.mode === 'grounded' && air < 0) {
      inp.lx = Math.max(-0.3, Math.min(0.3, (s.position.x - lineX) * 0.3));
      const toLip = (s.position.z - lip) / Math.max(1, -s.velocity.z);
      if (ki === kickerIndex) {
        if (toLip < params.pop.chargeTime + 0.05 && toLip > 0.03) inp.lx = 0, inp.rt = 1;
        if (toLip <= 0.03 && toLip > -0.2) (inp.lx = lx), (inp.ly = ly);
      }
    } else if (s.mode === 'airborne' && air >= 0 && ki === kickerIndex && air < holdS) (inp.lx = lx), (inp.ly = ly);
    const was = s.mode;
    tick(s, inp, params, t, TICK_DT);
    const e = reader.step(s, TICK_DT, params);
    if (e && ki === kickerIndex && air >= 0) name = describe(e);
    if (was !== 'airborne' && s.mode === 'airborne' && air < 0 && s.position.z < lip + 3) {
      air = 0;
      const a = s.spinAxis;
      axis = `axis ${a.x.toFixed(2)},${a.y.toFixed(2)},${a.z.toFixed(2)} × ${s.spinRate.toFixed(2)}`;
    } else if (air >= 0 && s.mode === 'airborne') air += TICK_DT;
    else if (air >= 0) {
      if (ki === kickerIndex) {
        for (let j = 0; j < 120; j++) {
          tick(s, neutralInput(), params, t, TICK_DT);
          const e2 = reader.step(s, TICK_DT, params);
          if (e2) name = describe(e2);
        }
        return `air ${air.toFixed(2)}s  ${axis}  → ${name || '(none)'}  [${s.mode}]`;
      }
      air = -1;
      ki++;
    }
  }
  return `never reached the kicker [${s.mode}]`;
}

for (const k of [1, 2]) {
  for (const [lx, ly] of [[1, 0], [-1, 0], [0.7, -0.7], [0.3, 0]] as const) {
    for (const hold of [0.3, 0.6, 2]) console.log(`kicker ${k} lx ${String(lx).padStart(4)} ly ${String(ly).padStart(4)} hold ${hold}  `, ride(k, lx, ly, hold));
  }
}

console.log("\nBackflip sweep:"); for (const hold of [0.6,0.7,0.8,0.9,1.0,1.1]) console.log(`hold ${hold.toFixed(1)}  `, ride(1, 0, -1, hold));
console.log('\nHold sweep, wildcat on kicker 1 — where a single comes round to land:');
for (const hold of [0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2]) console.log(`hold ${hold.toFixed(1)}  `, ride(1, -1, 0, hold));
