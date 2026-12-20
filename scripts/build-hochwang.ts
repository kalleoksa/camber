/**
 * Hochwang: `node scripts/build-hochwang.ts` writes parks/hochwang.json (?park=hochwang), a
 * backcountry zone on real ground — parks/ground/hochwang.json, the NW couloir of the Hochwang
 * (Schanfigg, SAC ski route 4886) and the Laubenzug valley below it (scripts/import-dem.ts hochwang),
 * among its real trees (parks/trees/hochwang.json, scripts/import-scenery.ts hochwang).
 *
 * The site came from swisstopo's ski-touring map (ch.swisstopo-karto.skitouren): of its couloir
 * routes, this was the one with a long walled couloir and open trees within 2 km, on slope and
 * canopy maps made from swissALTI3D and swissSURFACE3D.
 *
 * Nothing is built: no kit, no trails. All of it is untracked powder (`untracked`). From the top:
 * - the couloir, ~900 m from its col: its floor 12–20 m wide and 37–41° for the first 500 m,
 *   under a rock wall on the right, easing through 35° to 26° where it opens onto the bowl;
 * - left of it, rock with narrow chutes through it; right of it, an open bowl at 20–35°, perched
 *   above a cliff band with steep tree-filled slots through it;
 * - the bowl under the couloir, 10–20°, its floor a basin; below it the glades, spruce and larch
 *   5–20 m apart on ~10°, the gentlest ground here — and steep trees again under the band.
 *
 * The lines are where the check bot rides, not marked runs. Through trees they keep 2.4 m clear of
 * each one's solid cone, and they keep off rock (src/sim/rock.ts), which can't be ridden. The bot brakes to `cruise` the whole way, as a rider would in there, and
 * passes a line it gets to the end of without bailing, or that it rides until the ground is too flat
 * to glide in powder (`RUNOUT`): the glades are, so a run through them ends wandering out.
 *
 * Every number is in HOCHWANG below.
 */
import { writeFileSync } from 'node:fs';
import { TICK_DT } from '../src/core/loop.ts';
import { neutralInput } from '../src/input/snapshot.ts';
import { toSlopeConfig, type Layout, type LineSpec } from '../src/park/layout.ts';
import { buildField, roundPath, type FieldConfig } from '../src/sim/heightfield.ts';
import { params } from '../src/sim/params.ts';
import { tick } from '../src/sim/rider.ts';
import { createRiderState } from '../src/sim/state.ts';
import { createContact, createSlope, type Terrain } from '../src/sim/terrain.ts';
import { loadGround } from './load-ground.ts';

const RUNOUT = (3 * Math.PI) / 180; // rad over the powder's glide angle still counted as run out

type LineDef = { name: string; cruise: number; join?: number; points: [number, number][] };

const HOCHWANG = {
  ground: { name: 'hochwang', checksum: 'e465bdd1b4f81d62' }, // parks/ground/hochwang.json; the import prints the checksum
  around: { name: 'hochwang-around', checksum: '63716a6ec5ee2d01' }, // the mountain round the zone, at 8 m
  trees: { name: 'hochwang', checksum: '9f9e71d5ff0fae4a' }, // parks/trees/hochwang.json, solid
  length: 2250, // m down the fall line, the col to the creek banks
  width: 1200, // m across: the left chutes to the right bowl's far side
  cell: 2, // m between heightfield nodes: the source's own, as nothing is built
  lines: [
    {
      // From the col, down the couloir's floor, out over its apron, down the right side of the bowl
      // below it (its floor is a basin, too flat to glide in powder) and through the glades.
      name: 'couloir',
      cruise: 12, // m/s: braked to it from the top — at 38° nothing else holds a line
      points: [
        // The floor, traced 1 m across: 12–20 m wide (within 3 m of the lowest point) to −550.
        [-145, -8], // the col's crest: drop in left, into the couloir's head
        [-168, -40],
        [-174, -70],
        [-176, -100],
        [-184, -130],
        [-188, -190], // 38°
        [-188, -220],
        [-182, -250],
        [-182, -310],
        [-186, -340],
        [-190, -400], // easing through 35°
        [-196, -460],
        [-208, -520],
        [-216, -580],
        [-224, -640],
        [-226, -670],
        [-224, -700],
        [-236, -760],
        [-252, -790], // out onto the apron
        // From here through the trees' gaps, smoothed.
        [-286, -839], [-284, -858], [-281, -876], [-279, -895], [-275, -913], [-271, -930], [-267, -948], [-261, -966],
        [-254, -985], [-248, -1003], [-239, -1024], [-230, -1046], [-221, -1068], [-212, -1089], [-204, -1109], [-197, -1129],
        [-190, -1149], [-184, -1169], [-184, -1183], [-184, -1197], [-181, -1210], [-168, -1226], [-154, -1242], [-141, -1258],
        [-136, -1271], [-137, -1284], [-138, -1296], [-130, -1302], [-115, -1320], [-101, -1339], [-86, -1357], [-72, -1376],
        [-57, -1394], [-43, -1413], [-28, -1431], [-13, -1448], [2, -1465], [17, -1482], [32, -1498], [47, -1515],
        [62, -1532], [74, -1539], [87, -1541], [100, -1548], [112, -1554], [112, -1575], [112, -1595], [112, -1616],
        [111, -1633], [111, -1649], [110, -1666], [121, -1688], [132, -1711], [143, -1733], [157, -1748], [172, -1764],
        [186, -1779], [200, -1794], [210, -1800],
      ],
    },
    {
      // The other way from the col: right, down the open bowl on its fall line, 20–35°, to where it
      // drains out past the zone's right edge. It is perched: the cliff band's rim stands over its
      // floor, so the slots through the band are reached only by holding a high traverse along its
      // upper left — a rider's choice, not a line the bot can hold in powder.
      name: 'bowl',
      cruise: 14,
      points: [
        [-145, -8], // the col's crest
        [-110, -12], [-89, -18], [-68, -24], [-54, -29], [-39, -34], [-25, -40], [-11, -46], [10, -57],
        [32, -68], [52, -82], [73, -96], [86, -106], [99, -116], [111, -128], [123, -139], [135, -151],
        [150, -168], [164, -185], [179, -202], [189, -216], [198, -229], [208, -243], [220, -264], [232, -284],
        [245, -305], [257, -325], [269, -346], [279, -364], [288, -382], [298, -401], [307, -419], [317, -437],
        [326, -455], [334, -473], [343, -492], [351, -510], [360, -528], [366, -542], [372, -557], [380, -580],
        [389, -604], [397, -627], [403, -648], [409, -669], [415, -690], [422, -711], [428, -732], [434, -753],
        [440, -774], [448, -797], [455, -820], [462, -843], [470, -866], [479, -888], [488, -909], [498, -931],
        [507, -952], [516, -974], [525, -992], [534, -1011], [543, -1029], [552, -1048], [561, -1066], [571, -1087],
        [580, -1109], [590, -1130],
      ],
    },
    {
      // A slot through the cliff band: 35–45° among spruce 3–20 m apart, 4–6 m between rock walls
      // at its neck (x ≈ 254–260, z ≈ −1078), from its top (joined moving, off the traverse) onto the glades.
      name: 'slot',
      cruise: 9,
      join: 8,
      points: [
        [223, -1025], [234, -1046], [246, -1066], [251, -1073], [255, -1079], [258, -1085], [261, -1094], [265, -1108], [274, -1128],
        [284, -1149], [294, -1170], [303, -1190], [312, -1211], [322, -1232], [323, -1247], [316, -1268], [309, -1289],
        [302, -1310], [294, -1332], [287, -1353], [280, -1374], [273, -1395], [267, -1409], [254, -1428], [240, -1448],
        [241, -1463], [250, -1480], [258, -1497],
      ],
    },
    {
      // The glades alone, joined moving off the bowl: ~10°, the gentlest ground in the zone. In
      // powder it is near the angle a board stops gliding at, so a rider wanders down it slowly.
      name: 'glades',
      cruise: 10,
      join: 8, // m/s coming in off the bowl
      points: [
        [-120, -1300], [-107, -1319], [-94, -1338], [-81, -1356], [-68, -1375], [-55, -1394], [-42, -1411], [-28, -1429],
        [-15, -1446], [2, -1464], [18, -1483], [34, -1502], [51, -1520], [62, -1532], [74, -1539], [87, -1541],
        [100, -1548], [112, -1554], [112, -1575], [112, -1595], [112, -1616], [111, -1633], [111, -1649], [110, -1666],
        [121, -1688], [132, -1711], [143, -1733], [157, -1748], [172, -1764], [186, -1779], [200, -1794], [210, -1800],
      ],
    },
  ] as LineDef[],
};

loadGround();
const contact = createContact();
const field: FieldConfig = {
  pitch: 0, // set below from the ground's own drop
  width: HOCHWANG.width,
  length: HOCHWANG.length,
  cell: HOCHWANG.cell,
  bankWidth: 1,
  bankHeight: 0,
  noise: { seed: 0, amp: 0, wavelength: 80, octaves: 1 },
  patches: [],
  dem: HOCHWANG.ground,
  around: HOCHWANG.around,
  trees: HOCHWANG.trees,
  untracked: true,
};
// The nominal grade, for anything that asks the ground for one: its mean down the middle.
const plain = createSlope({ length: HOCHWANG.length, width: HOCHWANG.width, pitch: 0, field }, buildField(field));
const drop = plain.sample(0, 0, contact).height - plain.sample(0, -HOCHWANG.length, contact).height;
field.pitch = Math.atan(drop / HOCHWANG.length);
const baked = buildField(field);

const ground = { length: HOCHWANG.length, width: HOCHWANG.width, pitch: field.pitch, field };
const first = HOCHWANG.lines[0]?.points ?? [];
const [sx, sz] = first[0] ?? [0, 0];
const [nx, nz] = first[1] ?? [0, -1];
const spawn = { x: sx, z: sz, heading: Math.PI - Math.atan2(nx - sx, -(nz - sz)) }; // facing into the couloir
const path = (pts: [number, number][]): [number, number, number][] => pts.map(([x, z]) => [x, z, 0]);
const lines: LineSpec[] = HOCHWANG.lines.map((l) => ({ name: l.name, features: [], speed: [], path: path(l.points) }));
// A spring evening, touring season: the sun low in the west (bearing ~275°, where it sets in early
// April), across the fall line (325°) from the left and a little ahead — long shadows across the
// slope, the light pink against lavender shade. (A December sun sets at ~235° and leaves this
// north-west face in shade.)
const SUN_BEARING = 275; // °
const light = { golden: 1, sunElevation: 0.2, sunAzimuth: ((SUN_BEARING - 325) * Math.PI) / 180, exposure: 0.7, treeSnow: 0.9 };
const layout: Layout = { version: 1, name: 'hochwang', about: { title: 'Hochwang', line: "Backcountry on real ground in Switzerland: the Hochwang's north-west couloir, a bowl, glades", group: 'mountain' }, ground, spawn, features: [], lines, links: [], light };
const terrain: Terrain = createSlope(toSlopeConfig(layout), baked);

/**
 * Rides a line the way check.ts's `follow` does: steers at a point on the rounded path a little
 * ahead, and scrubs to `cruise` (LT on one stick, the right stick's skid on two).
 */
function ride(l: LineDef): { ok: boolean; how: string; top: number; along: number; length: number } {
  const pts = roundPath(path(l.points));
  const s = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) s[i] = (s[i - 1] ?? 0) + Math.hypot((pts[i]?.[0] ?? 0) - (pts[i - 1]?.[0] ?? 0), (pts[i]?.[1] ?? 0) - (pts[i - 1]?.[1] ?? 0));
  const length = s[pts.length - 1] ?? 0;
  const [x0, z0] = pts[0] ?? [0, 0];
  const [x1, z1] = pts[1] ?? [0, -1];
  // A line that starts part way down is joined moving, as it would be from above: in powder the
  // gentle ground doesn't get a rider going from a standstill.
  const r = createRiderState({ position: { x: x0, y: terrain.sample(x0, z0, contact).height + 0.05, z: z0 }, heading: Math.PI - Math.atan2(x1 - x0, -(z1 - z0)), speed: l.join ?? 0 });
  let ri = 0;
  let top = 0;
  let stopped = 0;
  for (let i = 0; i < 120 * 600; i++) {
    let best = Infinity;
    for (let j = Math.max(0, ri - 5); j < Math.min(pts.length, ri + 40); j++) {
      const d = ((pts[j]?.[0] ?? 0) - r.position.x) ** 2 + ((pts[j]?.[1] ?? 0) - r.position.z) ** 2;
      if (d < best) {
        best = d;
        ri = j;
      }
    }
    if ((s[ri] ?? 0) > length - 3) return { ok: true, how: 'rode', top, along: length, length };
    if (best > 30 * 30) return { ok: false, how: 'LOST', top, along: s[ri] ?? 0, length };
    const inp = neutralInput();
    const speed = Math.hypot(r.velocity.x, r.velocity.y, r.velocity.z);
    top = Math.max(top, speed);
    if (r.mode === 'grounded') {
      const flat = Math.hypot(r.velocity.x, r.velocity.z);
      const want = s[ri] + Math.max(8, flat * 0.7);
      let j = ri;
      while (j + 1 < pts.length && (s[j] ?? 0) < want) j++;
      const vh = Math.atan2(r.velocity.x, -r.velocity.z);
      const aim = Math.atan2((pts[j]?.[0] ?? 0) - r.position.x, -((pts[j]?.[1] ?? 0) - r.position.z));
      const err = Math.atan2(Math.sin(aim - vh), Math.cos(aim - vh));
      inp.lx = Math.max(-1, Math.min(1, err * 2.5));
      if (speed > l.cruise) {
        const scrub = Math.min(1, (speed - l.cruise) * 0.8);
        // A skid turns the rider toward its side (ground.skidTurn): thrown side to side a few times
        // a second, as check.ts does, the turns cancel and the brake is all that is left. Held to
        // one side it pushed the bot 1.4 m off its line by the slot's neck, onto the rock.
        if (params.input.scheme > 0) inp.rx = ((i >> 4) & 1) === 0 ? scrub : -scrub;
        else inp.lt = scrub;
      }
    }
    tick(r, inp, params, terrain, TICK_DT);
    if (process.env.TRACE === l.name && i % 60 === 0) console.log(`  ${(i / 120).toFixed(1)} s ${r.mode} ${r.position.x.toFixed(0)}, ${r.position.z.toFixed(0)} ${speed.toFixed(1)} m/s, path ${(s[ri] ?? 0).toFixed(0)} m, off ${Math.sqrt(best).toFixed(1)} m`);
    if (r.mode === 'bailed') return { ok: false, how: 'BAIL', top, along: s[ri] ?? 0, length };
    stopped = speed < 0.3 ? stopped + 1 : 0;
    if (stopped > 240) {
      // Run out of hill: stopped on ground too flat to glide in powder is the line's natural end;
      // anywhere steeper something held it (a tree it rode into slowly, a hollow).
      terrain.sample(r.position.x, r.position.z, contact);
      const flat = Math.acos(Math.min(1, contact.normal.y)) < Math.atan(params.ground.friction * params.powder.friction) + RUNOUT;
      return { ok: flat, how: flat ? 'ran out' : 'STOPPED', top, along: s[ri] ?? 0, length };
    }
  }
  return { ok: false, how: 'TIMEOUT', top, along: s[ri] ?? 0, length };
}

let failures = 0;
for (const l of HOCHWANG.lines) {
  const got = ride(l);
  if (!got.ok) failures++;
  const [ax, az] = l.points[0] ?? [0, 0];
  const [bx, bz] = l.points[l.points.length - 1] ?? [0, 0];
  const fall = terrain.sample(ax, az, contact).height - terrain.sample(bx, bz, contact).height;
  console.log(`${l.name}: ${got.how} ${got.along.toFixed(0)} of ${got.length.toFixed(0)} m, ${fall.toFixed(0)} m down, top ${got.top.toFixed(1)} m/s (${(got.top * 3.6).toFixed(0)} km/h), cruise ${l.cruise}`);
}
console.log(`grade ${((field.pitch * 180) / Math.PI).toFixed(1)}° mean, drop ${drop.toFixed(0)} m, ${terrain.obstacles?.trees ?? 0} trees on it`);
console.log(failures ? `${failures} failed` : 'all passed');
if (failures) process.exitCode = 1;

writeFileSync(new URL('../parks/hochwang.json', import.meta.url), JSON.stringify(layout, null, 1) + '\n');
