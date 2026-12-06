// Draws the share image (public/og.png, 1200x630) and the PNG icons from
// public/favicon.svg. Run after changing either: node scripts/make-images.mjs
// No insignia and no people: the Earth, the Moon and the path between them,
// as on the page's stage.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const font = (pkg, file) => 'data:font/woff2;base64,' + readFileSync(join(root, 'node_modules', '@fontsource', pkg, 'files', file)).toString('base64');

const og = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Jost;font-weight:600;src:url(${font('jost', 'jost-latin-600-normal.woff2')})}
@font-face{font-family:Jost;font-weight:400;src:url(${font('jost', 'jost-latin-400-normal.woff2')})}
@font-face{font-family:Mono;src:url(${font('ibm-plex-mono', 'ibm-plex-mono-latin-400-normal.woff2')})}
html,body{margin:0}
body{width:1200px;height:630px;background:#0E1116;color:#ECE7DA;position:relative;overflow:hidden;border-top:6px solid #F2B441;box-sizing:border-box}
svg{position:absolute;inset:0;width:100%;height:100%}
.t{position:absolute;left:72px;top:150px}
.live{font-family:Mono;font-size:24px;letter-spacing:.08em;color:#E5533C;display:flex;align-items:center;gap:14px}
.dot{width:16px;height:16px;border-radius:50%;background:#E5533C}
h1{margin:26px 0 0;font-family:Jost;font-weight:600;font-size:88px;letter-spacing:.1em;line-height:1}
.sub{margin-top:26px;font-family:Jost;font-weight:400;font-size:30px;letter-spacing:.2em;color:#F2B441}
.span{margin-top:44px;font-family:Mono;font-size:26px;color:#9AA3AE}
</style></head><body>
<svg viewBox="0 0 1200 630" aria-hidden="true">
  <g fill="#ECE7DA" opacity="0.55">
    <circle cx="80" cy="60" r="1.6"/><circle cx="300" cy="90" r="1.2"/><circle cx="520" cy="50" r="1.5"/>
    <circle cx="760" cy="70" r="1.7"/><circle cx="930" cy="250" r="1.2"/><circle cx="1150" cy="330" r="1.4"/>
    <circle cx="640" cy="560" r="1.3"/><circle cx="420" cy="590" r="1.5"/><circle cx="1010" cy="580" r="1.2"/>
    <circle cx="1120" cy="60" r="1.2"/><circle cx="860" cy="470" r="1.1"/>
  </g>
  <circle cx="110" cy="700" r="210" fill="#3E6E9E"/>
  <circle cx="1040" cy="150" r="62" fill="#9AA0A8"/>
  <circle cx="1022" cy="136" r="11" fill="#80868E"/><circle cx="1062" cy="168" r="7" fill="#80868E"/>
  <path d="M318 612 C 700 612, 1090 520, 1075 210" fill="none" stroke="#F2B441" stroke-width="2.5" stroke-dasharray="6 12" opacity="0.7"/>
</svg>
<div class="t">
  <div class="live"><span class="dot"></span>ON AIR NOW</div>
  <h1>APOLLO LIVE FEED</h1>
  <div class="sub">TO THE MOON IN ONE WEEK. EVERY WEEK.</div>
  <div class="span">25 MAY 1961 → 24 JULY 1969 · A LIVE TEXT FEED</div>
</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(og);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: join(pub, 'og.png') });

const svg = readFileSync(join(pub, 'favicon.svg'), 'utf8');
for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: join(pub, name) });
}
await browser.close();
console.log('wrote og.png, apple-touch-icon.png, icon-192.png, icon-512.png');
