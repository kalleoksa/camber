import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { carveLoad, createSecondary, stepSecondary } from '../src/render/secondary.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope } from '../src/sim/terrain.ts';

/**
 * Headless flex readout: how the drawn body moves up and down through S-turns and through a
 * pop and its landing. Prints the hip height (cm, − is lower), the carve load and the arms,
 * every 0.1 s — the timings docs/flex-reference.md compares with the reference footage.
 */
const cm = (m: number): string => (m * 100).toFixed(0).padStart(4);

function sTurns(label: string, speed: number, period: number, ly: number): void {
  const slope = createSlope({ length: 3000, width: 3000, pitch: 0.28 });
  const y = slope.sample(0, 0, createContact()).height + 0.05;
  const s = createRiderState({ position: { x: 0, y, z: 0 }, heading: Math.PI });
  const sec = createSecondary();
  const input = neutralInput();
  input.ly = 1;
  const v = (): number => Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z);
  for (let i = 0; i < 60 / TICK_DT && v() < speed; i++) {
    tick(s, input, params, slope, TICK_DT);
    stepSecondary(sec, s, params, TICK_DT);
  }
  input.ly = ly;
  const rows: string[] = [];
  let lo = 1;
  let hi = -1;
  const total = period * 3;
  for (let i = 0; i < total / TICK_DT; i++) {
    const t = i * TICK_DT;
    // A thumb rolling the stick over, not a square wave.
    input.lx = Math.sin((2 * Math.PI * t) / period);
    tick(s, input, params, slope, TICK_DT);
    stepSecondary(sec, s, params, TICK_DT);
    if (t > period) {
      lo = Math.min(lo, sec.hipY);
      hi = Math.max(hi, sec.hipY);
    }
    if (t >= period && i % Math.round(0.1 / TICK_DT) === 0) rows.push(`${cm(sec.hipY)}/${carveLoad(sec, params).toFixed(1).padStart(4)}`);
  }
  console.log(`${label.padEnd(30)} ${Math.round(v() * 3.6)}km/h  hips ${cm(lo)}..${cm(hi)} cm (travel ${cm(hi - lo)})`);
  console.log(`   hip cm/load every 0.1 s: ${rows.join(' ')}`);
}

function jump(label: string, speed: number, hold: number): void {
  const slope = createSlope({ length: 3000, width: 3000, pitch: 0.28 });
  const y = slope.sample(0, 0, createContact()).height + 0.05;
  const s = createRiderState({ position: { x: 0, y, z: 0 }, heading: Math.PI });
  const sec = createSecondary();
  const input = neutralInput();
  const v = (): number => Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z);
  for (let i = 0; i < 60 / TICK_DT && v() < speed; i++) {
    tick(s, input, params, slope, TICK_DT);
    stepSecondary(sec, s, params, TICK_DT);
  }
  const rows: string[] = [];
  let landedAt = -1;
  let wasAir = false;
  for (let i = 0; i < 4 / TICK_DT; i++) {
    const t = i * TICK_DT;
    input.rt = t > 0.3 && t < 0.3 + hold ? 1 : 0;
    tick(s, input, params, slope, TICK_DT);
    stepSecondary(sec, s, params, TICK_DT);
    const air = s.mode === 'airborne';
    if (wasAir && !air && landedAt < 0) landedAt = t;
    wasAir = air;
    if (i % Math.round(0.05 / TICK_DT) === 0) rows.push(`${air ? 'a' : landedAt >= 0 ? 'L' : 'g'}${cm(sec.hipY)}`);
    if (landedAt >= 0 && t > landedAt + 1.2) break;
  }
  console.log(`${label.padEnd(30)} landed at ${landedAt.toFixed(2)} s, impact ${s.impact.toFixed(1)} m/s`);
  console.log(`   hip cm every 0.05 s (g snow, a air, L landed): ${rows.join(' ')}`);
}

console.log('— S-turns —');
sTurns('slow, neutral, 2.4 s period', 8, 2.4, 0);
sTurns('fast, neutral, 2.8 s period', 16, 2.8, 0);
sTurns('fast, stood back (sharp)', 16, 2.4, -1);
console.log('\n— Pop and landing on the slope —');
jump('full pop at 40 km/h', 11, 0.4);
