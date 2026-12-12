/**
 * The check bot's run down one of a park's lines, saved as a take to watch in the game:
 * `node scripts/bot-take.ts [park] [out.json] [line] [cruise] [nobrake]` (default: ridge,
 * bot-take.json, the first line). Open the game at the URL it prints, then in the panel:
 * take → load take → replay. A line with a designed path (the lines park) is ridden along it,
 * from its start. `cruise` (m/s) and `nobrake` are for a line its park's build rides its own
 * way — Laax's kicker line: `laax laax-kickers.json 0 21 nobrake`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { buildTake } from '../src/input/recorder.ts';
import { neutralInput, type InputSnapshot } from '../src/input/snapshot.ts';
import { checkLines } from '../src/park/check.ts';
import { toSlopeConfig, type Layout } from '../src/park/layout.ts';
import { params } from '../src/sim/params.ts';
import { createContact, createSlope } from '../src/sim/terrain.ts';
import { loadGround } from './load-ground.ts';

loadGround();
const park = process.argv[2] ?? 'ridge';
const out = process.argv[3] ?? 'bot-take.json';
const li = Number(process.argv[4] ?? 0);
const layout = JSON.parse(readFileSync(new URL(`../parks/${park}.json`, import.meta.url), 'utf8')) as Layout;
const cfg = toSlopeConfig(layout);
const terrain = createSlope(cfg);
const frames: InputSnapshot[] = [];
// As the park's own build checks it: the ridge is too steep to ride without braking.
const steep = layout.ground.pitch > 0.2;
const route = layout.seed === undefined ? layout.lines[li]?.path : undefined; // a generated park's paths are predictions, not routes
const cruise = process.argv[5] ? Number(process.argv[5]) : undefined;
const brake = process.argv[6] !== 'nobrake';
const opts = route ? { follow: true, brake, cruise: cruise ?? 17 } : steep ? { brake, cruise: cruise ?? 23, fromSpawn: true, aim: 140 } : {};
const got = checkLines(layout, terrain, params, { ...opts, record: frames, recordLine: li, drop: 1.5 })[li]?.features ?? [];
for (let i = 0; i < 4 / TICK_DT; i++) frames.push(neutralInput()); // ride out
// The game starts a run at ?at=x,z, 1.5 m above the snow: the same spawn the bot was given.
const first = layout.features[layout.lines[li]?.features[0] ?? 0];
const x = route ? (route[0]?.[0] ?? 0) : steep ? layout.spawn.x : first?.kind === 'rail' ? (first.cfg.points[0]?.[0] ?? 0) : ((first?.cfg as { x?: number } | undefined)?.x ?? 0);
const z = route ? (route[0]?.[1] ?? 0) : layout.spawn.z;
// Facing the way the route starts, as the bot did (check.ts); straight down the hill otherwise.
const heading = route ? Math.PI - Math.atan2((route[1]?.[0] ?? x) - x, -((route[1]?.[1] ?? z) - z)) : Math.PI;
const spawn = { position: { x, y: terrain.sample(x, z, createContact()).height + 1.5, z }, heading };
writeFileSync(out, JSON.stringify(buildTake({ seed: 1, dt: TICK_DT, spawn, terrain: cfg, params, frames })));
for (const c of got) console.log(`${c.type} at z ${c.z.toFixed(0)}: ${(c.at * 3.6).toFixed(0)} km/h, ${c.how}`);
console.log(`${frames.length} ticks (${(frames.length * TICK_DT).toFixed(0)} s) → ${out} · open ?park=${layout.name}&at=${x},${z}`);
