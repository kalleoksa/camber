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

function ride(kickerIndex: number, lx: number, ly: number, holdS: number, open = 0) {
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
    // Then open up against it (stick the other way) by `open`, to slow it for the landing.
    else if (s.mode === 'airborne' && air >= 0 && ki === kickerIndex) inp.lx = -Math.sign(lx) * open;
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

console.log("\nWildcat sweep:"); for (const hold of [0.6,0.7,0.8,0.9,1.0,1.1]) console.log(`hold ${hold.toFixed(1)}  `, ride(1, 0, -1, hold));
console.log('\nHold sweep, barrel roll on kicker 1 — where a single comes round to land:');
for (const hold of [0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2]) console.log(`hold ${hold.toFixed(1)}  `, ride(1, -1, 0, hold));

console.log('\nWildcat on kicker 1, thrown and held for 0.3 s, then opened up by this much — slowing it to come round once:');
for (const open of [0, 0.3, 0.5, 0.7, 1]) console.log(`open ${open.toFixed(1)}  `, ride(1, -1, 0, 0.3, open));
console.log('\nSame on kicker 0:');
for (const open of [0, 0.3, 0.5, 0.7, 1]) console.log(`open ${open.toFixed(1)}  `, ride(0, -1, 0, 0.3, open));

console.log('\nFlick strength (held 0.3 s, then centred) — a lighter throw for a single:');
for (const k of [0, 1]) for (const lx of [0.35, 0.4, 0.45, 0.5, 0.55, 0.6]) console.log(`kicker ${k} flick ${lx.toFixed(2)}  `, ride(k, -lx, 0, 0.3, 0));

/**
 * A rider spotting the landing: from the air left and the turn left to the next whole flip,
 * tuck (stick toward the flip) to speed up or open (against) to slow down. What a player
 * does by eye; if this can't land singles and doubles, neither can they.
 */
const probeContact = createContact();
function rideSpotting(kickerIndex: number, flick: number, onY = false) {
  const s = createRiderState({ position: { x: lineX, y: t.sample(lineX, 0, createContact()).height + 1.5, z: 0 }, heading: Math.PI });
  const reader = createTrickReader();
  let ki = 0;
  let air = -1;
  let name = '';
  let goal = 0;
  const g = params.world.gravity;
  for (let i = 0; i < 120 * 120 && ki <= kickerIndex; i++) {
    const inp = neutralInput();
    const k = kickers[ki];
    if (!k) break;
    const lip = lipZ(k);
    if (s.mode === 'grounded' && air < 0) {
      inp.lx = Math.max(-0.3, Math.min(0.3, (s.position.x - lineX) * 0.3));
      const toLip = (s.position.z - lip) / Math.max(1, -s.velocity.z);
      if (ki === kickerIndex) {
        if (toLip < params.pop.chargeTime + 0.05 && toLip > 0.03) (inp.lx = 0), (inp.rt = 1);
        if (toLip <= 0.03 && toLip > -0.2) onY ? (inp.ly = flick) : (inp.lx = flick);
      }
    } else if (s.mode === 'airborne' && air >= 0 && ki === kickerIndex) {
      if (air < params.air.flickWindow) onY ? (inp.ly = flick) : (inp.lx = flick);
      else {
        // Air left, flat-ground ballistic from here; turn left to the next whole flip.
        // Trace the flight down to the snow, as a rider looking at the landing sees it.
        let left = 0;
        for (; left < 5; left += 0.02) {
          const x = s.position.x + s.velocity.x * left;
          const z = s.position.z + s.velocity.z * left;
          const y = s.position.y + s.velocity.y * left - 0.5 * g * left * left;
          if (y <= t.sample(x, z, probeContact).height) break;
        }
        const done = s.airYaw;
        // Commit to the whole number of flips nearest what the throw would give untouched.
        if (goal === 0) goal = Math.max(1, Math.round((done + Math.abs(s.spinRate) * left) / (2 * Math.PI)));
        // Hold toward the flip through the windows before the last; let go once the last
        // rotation is past upside down, and the catch window spots the landing.
        const hold = done < (goal - 0.5) * 2 * Math.PI ? Math.sign(flick) : 0;
        if (onY) inp.ly = hold;
        else inp.lx = hold;
      }
    }
    const was = s.mode;
    tick(s, inp, params, t, TICK_DT);
    const e = reader.step(s, TICK_DT, params);
    if (e && ki === kickerIndex && air >= 0) name = describe(e);
    if (was !== 'airborne' && s.mode === 'airborne' && air < 0 && s.position.z < lip + 3) air = 0;
    else if (air >= 0 && s.mode === 'airborne') air += TICK_DT;
    else if (air >= 0) {
      if (ki === kickerIndex) {
        for (let j = 0; j < 120; j++) {
          tick(s, neutralInput(), params, t, TICK_DT);
          const e2 = reader.step(s, TICK_DT, params);
          if (e2) name = describe(e2);
        }
        return `air ${air.toFixed(2)}s  → ${name || '(none)'}  [${s.mode}]`;
      }
      air = -1;
      ki++;
    }
  }
  return `never reached the kicker [${s.mode}]`;
}

console.log('\nSpotting the landing (hold through, let go on the last rotation), by flick strength:');
for (const k of [0, 1]) for (const f of [0.4, 0.5, 0.6, 0.8, 1]) for (const d of [-1, 1]) console.log(`kicker ${k} flick ${(d * f).toFixed(1).padStart(4)}  `, rideSpotting(k, d * f));

console.log('\nWildcat / tamedog, spotting the landing (stick Y), by flick strength:');
for (const k of [0, 1]) for (const f of [0.6, 0.8, 1]) for (const d of [-1, 1]) console.log(`kicker ${k} flick ${(d * f).toFixed(1).padStart(4)}  `, rideSpotting(k, d * f, true));

// Edge tilt: carve on an edge into the lip, charge with the stick centred, flick Y at the pop
// and hold it to the last rotation. Prints the edge the pop saw and what it became.
function rideEdge(kickerIndex: number, carve: number, ly: number, wind = 0, letGo = false) {
  const s = createRiderState({ position: { x: lineX, y: t.sample(lineX, 0, createContact()).height + 1.5, z: 0 }, heading: Math.PI });
  const reader = createTrickReader();
  let ki = 0;
  let air = -1;
  let name = '';
  let axis = '';
  for (let i = 0; i < 120 * 120 && ki <= kickerIndex; i++) {
    const inp = neutralInput();
    const k = kickers[ki];
    if (!k) break;
    const lip = lipZ(k);
    if (s.mode === 'grounded' && air < 0) {
      inp.lx = Math.max(-0.3, Math.min(0.3, (s.position.x - lineX) * 0.3));
      const toLip = (s.position.z - lip) / Math.max(1, -s.velocity.z);
      if (ki === kickerIndex) {
        if (toLip < 1.5) inp.lx = carve;
        if (toLip < params.pop.chargeTime + 0.05 && toLip > 0.03) (inp.rt = 1), (inp.lx = wind);
        if (toLip <= 0.03 && toLip > -0.2) (inp.ly = ly), (inp.lx = -wind);
      }
    } else if (s.mode === 'airborne' && air >= 0 && ki === kickerIndex) {
      if (air < params.air.flickWindow) (inp.ly = ly), (inp.lx = -wind);
      else inp.ly = wind === 0 ? (s.airYaw < 1.5 * Math.PI ? Math.sign(ly) : 0) : letGo ? 0 : ly;
    }
    const was = s.mode;
    const edge = s.edge;
    tick(s, inp, params, t, TICK_DT);
    const e = reader.step(s, TICK_DT, params);
    if (e && ki === kickerIndex && air >= 0) name = describe(e);
    if (was !== 'airborne' && s.mode === 'airborne' && air < 0 && s.position.z < lip + 3) {
      air = 0;
      axis = `edge ${edge.toFixed(2)} popEdge ${s.popEdge.toFixed(2)}`;
    } else if (air >= 0 && s.mode === 'airborne') {
      if (Math.abs(air - 0.2) < TICK_DT / 2) axis += `  axis ${s.spinAxis.x.toFixed(2)},${s.spinAxis.y.toFixed(2)},${s.spinAxis.z.toFixed(2)}`;
      air += TICK_DT;
    } else if (air >= 0) {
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

console.log('\nEdge tilt — carve into the lip, centred charge, Y flicked at the pop:');
for (const carve of [0, 0.5, 1, -0.5, -1]) for (const ly of [-1, 1]) console.log(`kicker 0 carve ${String(carve).padStart(4)} ly ${String(ly).padStart(2)}  `, rideEdge(0, carve, ly));

console.log('\nEdge tilt with a wind-up — straight approach, wound during the charge, sent with a Y flick:');
for (const wind of [1, -1, 0.6, -0.6]) for (const ly of [-1, 1]) console.log(`kicker 0 wind ${String(wind).padStart(4)} ly ${String(ly).padStart(2)}  `, rideEdge(0, 0, ly, wind));

console.log('\nCorks let go after the flick — the flip part carries on, caught coming round:');
for (const wind of [1, -1, 0.6, -0.6]) for (const ly of [-1, 1]) console.log(`kicker 0 wind ${String(wind).padStart(4)} ly ${String(ly).padStart(2)}  `, rideEdge(0, 0, ly, wind, true));
