// Screen-mode soak (spec section 8: 24 hours, run in the cloud in legs of
// 2 hours). Opens the page in screen mode and checks it once a minute in
// real time: no page errors, the feed keeps playing, the page never holds
// more than the window, the request rate stays low and memory stays flat.
//
//   npx tsx scripts/soak.ts --url http://localhost:8788 --hours 2 [--at <ISO>] [--out soak.json]
//
// --at needs a development build (npm run build:dev): it starts the page at
// that instant of the week, for example to soak across the Monday rollover.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('Usage: tsx scripts/soak.ts --url URL [--hours 2] [--at ISO] [--out soak.json]\nSoaks the page in screen mode and reports problems; exit code 1 on any.');
  process.exit(0);
}
const arg = (k: string, d: string) => (args.includes(k) ? args[args.indexOf(k) + 1]! : d);
const url = arg('--url', 'http://localhost:8788');
const hours = Number(arg('--hours', '2'));
const at = arg('--at', '');
const out = arg('--out', '');

interface Sample {
  readonly t: string;
  readonly items: number;
  readonly newest: string;
  readonly status: string;
  readonly heapMb: number | null;
  readonly calls: number;
}

const problems: string[] = [];
const samples: Sample[] = [];
let calls = 0;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (e) => problems.push(`pageerror ${new Date().toISOString()}: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console ${new Date().toISOString()}: ${m.text()}`);
});
page.on('request', (r) => {
  if (r.url().includes('/api/')) calls++;
});
await page.goto(`${url}/?mode=screen${at ? `&at=${encodeURIComponent(at)}` : ''}`);

const end = Date.now() + hours * 3_600_000;
let lastNewest = '';
let sameFor = 0;
while (Date.now() < end) {
  await page.waitForTimeout(60_000);
  const s = await page.evaluate(() => ({
    items: document.querySelectorAll('#feed li').length,
    newest: document.querySelector('#feed li p')?.textContent ?? '',
    status: document.getElementById('status')?.textContent ?? '',
    heap: (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null,
  }));
  const sample: Sample = { t: new Date().toISOString(), items: s.items, newest: s.newest, status: s.status, heapMb: s.heap === null ? null : s.heap / 1e6, calls };
  samples.push(sample);
  if (s.items > 40) problems.push(`${sample.t}: ${s.items} feed items in the page`);
  sameFor = s.newest === lastNewest ? sameFor + 1 : 0;
  lastNewest = s.newest;
  // Highlights are held at most about 4 minutes; 15 quiet minutes means playback stopped.
  if (sameFor >= 15) problems.push(`${sample.t}: no new event for 15 minutes (status "${s.status}")`);
  console.log(JSON.stringify(sample));
}

const hoursRun = samples.length / 60;
// The join call alone would read as a high rate over a short leg: judge the rate over an hour or more.
if (hoursRun >= 1 && calls / hoursRun > 6) problems.push(`${(calls / hoursRun).toFixed(1)} API calls an hour (expected about 3)`);
const heaps = samples.map((s) => s.heapMb).filter((h): h is number => h !== null);
if (heaps.length > 20) {
  const early = Math.max(...heaps.slice(0, 10));
  const late = Math.max(...heaps.slice(-10));
  if (late > early * 1.5 + 5) problems.push(`memory grew from ${early.toFixed(1)} MB to ${late.toFixed(1)} MB`);
}
await browser.close();
if (out) writeFileSync(out, JSON.stringify({ url, hours, at, calls, problems, samples }, null, 2));
console.log(problems.length ? `PROBLEMS:\n${problems.join('\n')}` : `soak ok: ${samples.length} minutes, ${calls} API calls`);
process.exit(problems.length ? 1 : 0);
