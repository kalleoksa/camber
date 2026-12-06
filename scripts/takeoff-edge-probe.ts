import { neutralInput } from '../src/input/snapshot.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope, type SlopeConfig } from '../src/sim/terrain.ts';
import { createTrickReader } from '../src/render/tricks.ts';

/**
 * Which edge a spin leaves off, and what that does to it, headless (`npm run edges`).
 * Wind up against the spin for `windS`, then bring the stick across `crossS` before letting
 * go of RT: up to `air.sendHold` is the send flicked at the pop (off the set-up edge, against
 * the carve), longer is the board rolled onto the other edge and carving the way of the spin.
 * Run it after touching `air.sendHold`, `air.windHold`, `air.carveCarry` or `air.windSteer`.
 */
const DT = 1 / 120;
const slopeConfig: SlopeConfig = { length: 600, width: 200, pitch: 0.28 };
const terrain = createSlope(slopeConfig);

function run(wind: number, windS: number, crossS: number, airLx: number) {
  const state = createRiderState({
    position: { x: 0, y: terrain.sample(0, 0, createContact()).height, z: 0 },
    heading: Math.PI,
  });
  const reader = createTrickReader();
  const input = neutralInput();
  let name = '';
  const step = (): void => {
    tick(state, input, params, terrain, DT);
    const e = reader.step(state, DT, params);
    if (e) name = e.name;
  };
  for (let i = 0; i < 360; i++) step(); // build speed
  input.rt = 1;
  input.lx = wind;
  for (let i = 0; i < Math.round(windS / DT); i++) step();
  input.lx = -wind;
  for (let i = 0; i < Math.round(crossS / DT); i++) step();
  const windUp = state.windUp;
  input.rt = 0; // the pop
  step();
  const out = { windUp, edge: state.popEdge, turn: state.popYaw, spin: state.spinRate, deg: 0, landing: '', name: '' };
  input.lx = airLx * -wind;
  let ticks = 0;
  while (state.mode === 'airborne' && ticks++ < 3000) step();
  out.deg = (state.airYaw * 180) / Math.PI;
  out.landing = state.landing;
  for (let i = 0; i < 120 && !name; i++) step(); // the name waits out the landing window
  out.name = name;
  return out;
}

function table(title: string, wind: number, airLx: number): void {
  console.log(`\n${title}`);
  console.log('across   wind-up  pop edge  carve turn  spin@pop  rotated  name');
  for (const crossS of [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.45, 0.6, 0.8, 1.0, 1.2, 1.6]) {
    const r = run(wind, 0.5, crossS, airLx);
    console.log(
      `${(crossS * 1000).toFixed(0).padStart(4)} ms  ${r.windUp.toFixed(2).padStart(6)}  ${r.edge.toFixed(2).padStart(8)}  ` +
        `${r.turn.toFixed(2).padStart(6)} r/s  ${r.spin.toFixed(2).padStart(5)} r/s  ${r.deg.toFixed(0).padStart(5)}°   ${r.name} (${r.landing})`,
    );
  }
}

const a = params.air;
console.log(`sendHold=${a.sendHold} windHold=${a.windHold} carveCarry=${a.carveCarry} carveCarryMax=${a.carveCarryMax} windSteer=${a.windSteer} spinTakeoff=${a.spinTakeoff}`);
table('Frontside: wound on the toes (stick right), sent left. Stick held toward in the air.', 1, 1);
table('Backside: wound on the heels (stick left), sent right. Stick held toward in the air.', -1, 1);
table('Frontside, stick let go in the air (the check spots the landing).', 1, 0);
