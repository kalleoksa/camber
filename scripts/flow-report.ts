/**
 * How each park's lines flow: `node scripts/flow-report.ts [park ...]` (default: every park with
 * lines). For each line, from where its features stand and the speeds the check bot reached
 * them at (the line's `speed`, written by the park's build): how many hits, the time between
 * them, the longest gap and the speed.
 *
 * The pass marks are the reference's (docs/park-flow-plan.md §2–3): something every 4–8 s, no
 * gap over 10 s, a run of 8 or more. A line outside one is flagged, not failed — a link between
 * two runs is short on purpose.
 *
 * Then the park as a whole (docs/laax-layout-plan.md §5): runs — lines that carry on from one
 * another's ends — and how much stands in it: obstacles, stops, and how many stops give a choice.
 */
import { readdirSync, readFileSync } from 'node:fs';
import type { FeatureSpec, Layout } from '../src/park/layout.ts';

const BEAT: [number, number] = [4, 8]; // s between hits, the median
const LONGEST = 10; // s, no gap over this
const HITS = 8; // a run has at least this many
const JOIN = 30; // m: a line that starts this near another's end carries on from it
const STOP = 30; // m: obstacles of different lines this near each other are one stop's options

const dir = new URL('../parks/', import.meta.url);
const names = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

/** Where a feature is met: a rail's first point, anything else's own place. */
function at(f: FeatureSpec): [number, number] {
  if (f.kind === 'rail') {
    const p = f.cfg.points[0] ?? [0, 0, 0];
    return [p[0], p[2]];
  }
  const c = f.cfg as { x?: number; z?: number };
  return [c.x ?? 0, c.z ?? 0];
}

const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] ?? 0) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
};

type Hit = { f: FeatureSpec; v: number | undefined };
type Line = NonNullable<Layout['lines']>[number];

/** One row: the hits in order, the time between them, the speed. */
function row(park: string, label: string, hits: Hit[]): void {
    if (hits.length < 2) return;
    const gaps: number[] = [];
    for (let k = 1; k < hits.length; k++) {
      const a = hits[k - 1];
      const b = hits[k];
      if (!a || !b) continue;
      const [ax, az] = at(a.f);
      const [bx, bz] = at(b.f);
      const speeds = [a.v, b.v].filter((v): v is number => v !== undefined && v > 0);
      if (speeds.length === 0) continue;
      gaps.push(Math.hypot(bx - ax, bz - az) / (speeds.reduce((s, v) => s + v, 0) / speeds.length));
    }
    if (gaps.length === 0) return;
    const speeds = hits.map((h) => h.v).filter((v): v is number => v !== undefined && v > 0);
    const beat = median(gaps);
    const longest = Math.max(...gaps);
    const flags = [beat < BEAT[0] || beat > BEAT[1] ? `beat outside ${BEAT[0]}–${BEAT[1]} s` : '', longest > LONGEST ? `a gap over ${LONGEST} s` : '', hits.length < HITS ? `under ${HITS} hits` : ''].filter((s) => s);
    const kmh = (v: number): string => (v * 3.6).toFixed(0);
    console.log(
      `${park.padEnd(10)} ${label.padEnd(34)} ${String(hits.length).padStart(2)} hits · every ${beat.toFixed(1)} s (${Math.min(...gaps).toFixed(1)}–${longest.toFixed(1)}) · ${kmh(Math.min(...speeds))}–${kmh(Math.max(...speeds))} km/h, median ${kmh(median(speeds))}${flags.length ? '  ← ' + flags.join(', ') : ''}`,
    );
}

for (const name of names) {
  const layout = JSON.parse(readFileSync(new URL(`${name}.json`, dir), 'utf8')) as Layout;
  const lines = layout.lines ?? [];
  const hitsOf = (line: Line): Hit[] => line.features.map((i, k) => ({ f: layout.features[i], v: line.speed?.[k] })).filter((h): h is Hit => h.f !== undefined);
  for (const line of lines) row(name, line.name, hitsOf(line));

  // Runs: a line whose path starts where another's ends carries on from it.
  const end = (l: Line): number[] | undefined => l.path?.[l.path.length - 1];
  const next = (l: Line): Line | undefined => lines.find((m) => m !== l && m.path?.[0] && end(l) && Math.hypot((m.path[0][0] ?? 0) - (end(l)?.[0] ?? 0), (m.path[0][1] ?? 0) - (end(l)?.[1] ?? 0)) < JOIN);
  const follows = new Set(lines.map(next).filter((l): l is Line => l !== undefined));
  for (const first of lines) {
    if (follows.has(first) || !next(first)) continue;
    const chain: Line[] = [first];
    for (let l = next(first); l && !chain.includes(l); l = next(l)) chain.push(l);
    row(name, `run: ${chain.map((l) => l.name).join(' → ')}`.slice(0, 34), chain.flatMap(hitsOf));
  }

  // How much stands in it. A stop is the obstacles of different lines that stand together.
  const on = lines.flatMap((l, li) => l.features.map((i) => ({ i, li, f: layout.features[i] }))).filter((o): o is { i: number; li: number; f: FeatureSpec } => o.f !== undefined);
  const seen = new Set<number>();
  const obstacles = on.filter((o) => !seen.has(o.i) && seen.add(o.i));
  const stop = obstacles.map((_, k) => k);
  const root = (k: number): number => (stop[k] === k ? k : (stop[k] = root(stop[k] ?? k)));
  for (let a = 0; a < obstacles.length; a++) {
    for (let b = a + 1; b < obstacles.length; b++) {
      const p = obstacles[a], q = obstacles[b];
      if (!p || !q || p.li === q.li) continue;
      const [px, pz] = at(p.f), [qx, qz] = at(q.f);
      if (Math.hypot(px - qx, pz - qz) < STOP) stop[root(a)] = root(b);
    }
  }
  const sizes = new Map<number, number>();
  obstacles.forEach((_, k) => sizes.set(root(k), (sizes.get(root(k)) ?? 0) + 1));
  const choice = [...sizes.values()].filter((n) => n > 1).length;
  if (obstacles.length > 0) console.log(`${name.padEnd(10)} ${obstacles.length} obstacles on ${lines.length} lines · ${sizes.size} stops, ${choice} with a choice (${Math.max(...sizes.values())} at most)`);
}
