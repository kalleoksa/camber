/**
 * Grab-path check (grab-path.html): every grab, regular and switch, plain and tweaked, ridden
 * through the real sim and scene — reach, hold, release. `npm run dev`, then `npm run grabs`.
 * `-- --sheet out.png` also writes a contact sheet of each regular plain grab's reach; add
 * `--switch` for the switch versions.
 *
 * Per phase, the worst over it: limb/torso capsule overlap (m, and which pair), knee off its
 * foot's direction (deg), upper-arm twist the elbow needs (deg), leg extension (1 straight),
 * reach. Prints only; nothing asserted yet — this is the measuring step.
 *
 * Playwright is not a project dependency: resolved at runtime, skipped when absent.
 */
import { writeFileSync } from 'node:fs';

const URL = process.env.GRABS_URL ?? 'http://localhost:5173/grab-path.html';
const BROWSER = process.env.POSE_GATE_BROWSER ?? '/opt/pw-browsers/chromium';
const MODULE = process.env.PLAYWRIGHT_MODULE ?? '/opt/node22/lib/node_modules/playwright/index.mjs';
const sheetAt = process.argv.indexOf('--sheet');
const sheetFile = sheetAt > 0 ? process.argv[sheetAt + 1] : undefined;

type Peak = { board: number; boardArm: string; boardAt: number; depth: number; pair: string; at: number; knee: number; kneeAt: number; elbow: number; elbowArm: string; elbowAt: number; legs: number; legsAt: number; reach: number };
type Row = { name: string; sw: boolean; tw: boolean; rows: { reach: Peak | null; hold: Peak | null; release: Peak | null } };

let chromium: { launch(o: object): Promise<{ newPage(): Promise<unknown>; close(): Promise<void> }> };
try {
  ({ chromium } = await import(MODULE));
} catch {
  console.log('SKIP playwright not resolvable — set PLAYWRIGHT_MODULE to run the grab-path check');
  process.exit(0);
}
const browser = await chromium.launch({ executablePath: BROWSER, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = (await browser.newPage()) as {
  goto(u: string): Promise<unknown>;
  waitForFunction(f: string, a?: unknown, o?: object): Promise<unknown>;
  evaluate(f: string): Promise<unknown>;
  on(e: string, f: (m: { text(): string }) => void): void;
  // pageerror passes an Error; String() reads it the same
};
page.on('console', (m) => {
  if (/error/i.test(m.text())) console.log('page:', m.text());
});
page.on('pageerror', (e) => {
  console.log('page error:', String(e));
  process.exit(1);
});
const sheetSwitch = process.argv.includes('--switch');
await page.goto(`${URL}${sheetFile ? `?sheet=${sheetSwitch ? 'switch' : '1'}` : ''}`);
await page.waitForFunction('window.__done === true', undefined, { timeout: 600000 });
const rows = (await page.evaluate('window.__rows')) as Row[];
const base = (await page.evaluate('window.__base')) as Row['rows'];
const poses = (await page.evaluate('window.__poses')) as { name: string; held: Peak; path: Peak }[];
if (sheetFile) {
  const url = (await page.evaluate('window.__sheet')) as string;
  writeFileSync(sheetFile, Buffer.from(url.split(',')[1] ?? '', 'base64'));
  console.log(`sheet → ${sheetFile}`);
}
await browser.close();

const cm = (m: number): string => (m * 100).toFixed(0).padStart(3);
const fmt = (p: Peak | null): string =>
  p
    ? `${cm(p.depth)}cm ${p.pair.padEnd(14)} @${p.at.toFixed(2)}  board ${p.board > 0 ? `${cm(p.board)}cm ${p.boardArm}@${(p.boardAt ?? p.at).toFixed(2)}` : '  —        '}  knee ${p.knee.toFixed(0).padStart(3)}°  elbow${p.elbowArm} ${p.elbow.toFixed(0).padStart(4)}°@${(p.elbowAt ?? p.at).toFixed(2)}  legs ${p.legs.toFixed(2)}  reach ${p.reach.toFixed(2)}`
    : '—';
console.log(`riding (nothing held): ${fmt(base.hold ?? base.reach ?? base.release)}`);
console.log('grab           sw tw  phase    overlap (deepest pair, at grip)    joints / legs / reach');
for (const r of rows) {
  for (const phase of ['reach', 'hold', 'release'] as const) {
    console.log(`${r.name.padEnd(13)}  ${r.sw ? 'S' : '-'}  ${r.tw ? 'T' : '-'}  ${phase.padEnd(7)}  ${fmt(r.rows[phase])}`);
  }
}
console.log('\nanchors in pose mode: held, then the worst on the blend from the riding pose (@ blend)');
for (const p of poses) {
  console.log(`${p.name.padEnd(20)} held  ${fmt(p.held)}`);
  console.log(`${''.padEnd(20)} path  ${fmt(p.path)}`);
}
