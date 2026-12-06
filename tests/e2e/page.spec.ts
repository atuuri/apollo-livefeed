// The prototype's reference checks (app/demo/tests/page.spec.ts in the data
// repository), run against the production page and the placeholder API,
// plus the extra checks of spec section 8. Placeholder events only.
import { test, expect } from '@playwright/test';
import { feedCount, open, realAt, realFor, RUN, RUN_START, WEEK } from './util';

test('intro dialog shows the run and the event count', async ({ page }) => {
  await page.goto(`/?at=2026-12-03T12:00:00Z`);
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#introCount')).toHaveText(RUN.meta.count.toLocaleString('en-US'));
  await expect(page.locator('#introStart')).toContainText('(Monday 00:00 UTC)');
  await page.click('#start');
  await expect(page.locator('#intro')).toBeHidden();
  // First visit only.
  await page.reload();
  await expect(page.locator('#intro')).toBeHidden();
});

test('About in the footer, before Terms, opens the intro again', async ({ page }) => {
  await open(page, '2026-12-03T12:00:00Z');
  await expect(page.locator('#intro')).toBeHidden();
  expect(await page.locator('.links > *').allTextContents()).toEqual(['About', 'How it works', 'Terms of use']);
  await expect(page.locator('.links a').first()).toHaveAttribute('href', '/about');
  await page.click('#about');
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#introCount')).toHaveText(RUN.meta.count.toLocaleString('en-US'));
  await page.click('#start');
  await expect(page.locator('#intro')).toBeHidden();
  expect(await feedCount(page)).toBe(10);
});

test('Escape closes the intro', async ({ page }) => {
  await page.goto(`/?at=2026-12-03T12:00:00Z`);
  await expect(page.locator('#intro')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#intro')).toBeHidden();
});

test('start of the run: empty feed and the start card', async ({ page }) => {
  await open(page, '2026-11-30T00:00:30Z');
  expect(await feedCount(page)).toBe(0);
  await expect(page.locator('#cardDate')).toHaveText('THE RUN BEGINS');
  await expect(page.locator('#act')).toHaveText('1 · THE COMMITMENT');
  await expect(page.locator('#era')).toHaveText('NOW: PROJECT MERCURY');
  await expect(page.locator('#more')).toBeHidden();
});

test('the first item of the run plays about 2 minutes in and is tier 1', async ({ page }) => {
  await open(page, realAt(110_000));
  await expect(page.locator('#feed li')).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('#feed li p').first()).toHaveText('Placeholder event 0.');
  await expect(page.locator('#feed li').first()).toHaveClass(/t1/);
  await expect(page.locator('#feed li').first()).toHaveClass(/new/);
  await expect(page.locator('#cardText')).toHaveText('Placeholder event 0.');
});

test('feed shows 10, Show more adds 10, at most 40', async ({ page }) => {
  await open(page, '2026-12-03T12:00:00Z');
  expect(await feedCount(page)).toBe(10);
  for (const n of [20, 30, 40]) {
    await page.click('#more');
    await expect(page.locator('#feed li')).toHaveCount(n);
  }
  await expect(page.locator('#more')).toBeHidden();
  // Newest first, no duplicates.
  const texts = await page.locator('#feed li p').allTextContents();
  const nums = texts.map((t) => Number(t.match(/\d+/)![0]));
  expect(nums).toEqual([...nums].sort((a, b) => b - a));
  expect(new Set(nums).size).toBe(40);
});

test('day- and month-precision events show a date only; others show no more than stored', async ({ page }) => {
  await open(page, '2026-12-03T12:00:00Z');
  await page.click('#more');
  await expect(page.locator('#feed li')).toHaveCount(20);
  const dates = await page.locator('#feed li .d').allTextContents();
  for (const d of dates) expect(d).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}( · \d{1,2}(:\d{2}(:\d{2})?)? [AP]M)?$|^[A-Z][a-z]+ \d{4}$/);
  expect(dates.some((d) => /^[A-Z][a-z]+ \d{4}$/.test(d))).toBe(true);
  expect(dates.some((d) => / · \d{1,2}:\d{2}:\d{2} [AP]M$/.test(d))).toBe(true);
});

test('act 3 and Apollo 1 after the fire', async ({ page }) => {
  await open(page, realFor('1967-02-01T00:00:00Z'));
  await expect(page.locator('#act')).toHaveText('3 · FIRE AND RECOVERY');
  await expect(page.locator('.chips .m[data-m="1"]')).toHaveClass(/done/);
  await expect(page.locator('.chips .m[data-m="4"]')).not.toHaveClass(/done|live/);
  await expect(page.locator('#era')).toHaveText('NOW: PROJECT APOLLO');
});

test('Apollo 8 in flight on 24 December 1968', async ({ page }) => {
  await open(page, realFor('1968-12-24T18:00:00Z'));
  await expect(page.locator('.chips .m[data-m="8"]')).toHaveClass(/live/);
  await expect(page.locator('.chips .m[data-m="7"]')).toHaveClass(/done/);
  await expect(page.locator('#era')).toHaveText('NOW: APOLLO 8 IN FLIGHT');
  await expect(page.locator('.chips .m[data-m="8"]')).toHaveAttribute('aria-label', 'Apollo 8: in flight');
});

test('the act changes at Houston midnight while watching', async ({ page }) => {
  // 31 Dec 1966, 11:59 PM CST; one original minute is about 0.14 real seconds.
  await open(page, realFor('1967-01-01T05:58:00Z'));
  await expect(page.locator('#act')).toHaveText('2 · LEARNING TO FLY');
  await expect(page.locator('#act')).toHaveText('3 · FIRE AND RECOVERY', { timeout: 5_000 });
  await expect(page.locator('#strip .seg.cur')).toHaveAttribute('aria-label', 'Act 3: Fire and recovery');
});

test('the last minute of the week: the last highlight is on screen', async ({ page }) => {
  await open(page, realAt(WEEK - 50_000));
  await expect(page.locator('#feed li p').first()).toContainText('last highlight');
  await expect(page.locator('#cardText')).toContainText('last highlight');
  await expect(page.locator('#act')).toHaveText('6 · APOLLO 11');
  await expect(page.locator('#progress')).toHaveText('THE RUN STARTS AGAIN IN 1 MIN');
  await expect(page.locator('.chips .m[data-m="11"]')).toHaveClass(/done/);
});

test('the week ends on the last highlight, then the run starts again', async ({ page }) => {
  await open(page, new Date(RUN_START + WEEK - 20_000).toISOString());
  await page.click('#more');
  await expect(page.locator('#feed li')).toHaveCount(20);
  await expect(page.locator('#feed li p').first()).toContainText('last highlight');
  await expect(page.locator('#cardDate')).toHaveText('END OF RUN', { timeout: 25_000 });
  await expect(page.locator('#feed li')).toHaveCount(0, { timeout: 5_000 });
  await expect(page.locator('#cardDate')).toHaveText('THE RUN BEGINS', { timeout: 10_000 });
  await expect(page.locator('#act')).toHaveText('1 · THE COMMITMENT');
  await expect(page.locator('#era')).toHaveText('NOW: PROJECT MERCURY');
  await expect(page.locator('.chips .m.done, .chips .m.live')).toHaveCount(0);
  await expect(page.locator('#more')).toBeHidden();
});

test('the first minute of the week, arriving after the boundary: just the new run', async ({ page }) => {
  await open(page, realAt(WEEK + 20_000));
  await expect(page.locator('#cardDate')).toHaveText('THE RUN BEGINS');
  expect(await feedCount(page)).toBe(0);
  await expect(page.locator('#progress')).toHaveText('THE RUN STARTS AGAIN IN 6 DAYS 23 H');
});

test('screen mode: no intro, no Show more, four items, hidden cursor', async ({ page }) => {
  await open(page, '2026-12-03T12:00:00Z', '&mode=screen');
  await expect(page.locator('#intro')).toBeHidden();
  await expect(page.locator('#more')).toBeHidden();
  await expect(page.locator('#feed li:visible')).toHaveCount(4);
  expect(await page.evaluate(() => getComputedStyle(document.body).cursor)).toBe('none');
});

test('feed announcements go to a polite live region', async ({ page }) => {
  await open(page, realAt(110_000));
  await expect(page.locator('#announce')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('#announce')).toContainText('Placeholder event 0.', { timeout: 10_000 });
});

test('reduced motion turns off the slide-in', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await open(page, '2026-12-03T12:00:00Z');
  const anim = await page.locator('#feed li.new').evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toBe('none');
  await ctx.close();
});

test('every API call is same-origin and carries no more than the window', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/')) calls.push(new URL(r.url()).pathname);
  });
  let maxHeld = 0;
  page.on('response', async (r) => {
    if (!r.url().includes('/api/')) return;
    const b = (await r.json()) as { played?: unknown[]; upcoming?: unknown[]; events?: unknown[] };
    maxHeld = Math.max(maxHeld, (b.played?.length ?? 0) + (b.upcoming?.length ?? 0), b.events?.length ?? 0);
  });
  await open(page, '2026-12-03T12:00:00Z');
  expect(calls).toEqual(['/api/join']);
  expect(maxHeld).toBeLessThanOrEqual(40);
});

test('over capacity with nothing buffered: the static page, keeping the URL options', async ({ page }) => {
  await page.route('**/api/**', (r) => r.fulfill({ status: 429, contentType: 'text/html', body: '<html>error 1027</html>' }));
  await page.goto('/?at=2026-12-03T12:00:00Z&mode=screen');
  await page.waitForURL(/\/over-capacity\.html\?at=.*mode=screen/, { timeout: 10_000 });
});

test('a server error on arrival: the feed still loads, without the limit page', async ({ page }) => {
  let errors = 1;
  await page.route('**/api/**', (r) => (errors-- > 0 ? r.fulfill({ status: 503, contentType: 'text/html', body: '<html>error 1102</html>' }) : r.fallback()));
  await page.goto('/?at=2026-12-03T12:00:00Z');
  await expect(page.locator('#feed li').first()).toBeVisible({ timeout: 15_000 });
  expect(page.url()).not.toContain('over-capacity');
});

test('offline: the app shell still loads from the service worker, without events', async ({ page, context }) => {
  await open(page, '2026-12-03T12:00:00Z');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.title')).toHaveText('APOLLO LIVE FEED');
  await expect(page.locator('#status')).toHaveText('OFFLINE · RECONNECTING', { timeout: 10_000 });
  expect(await feedCount(page)).toBe(0);
  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
    return out;
  });
  expect(cached.some((p) => p.startsWith('/api/'))).toBe(false);
  await context.setOffline(false);
  await expect(page.locator('#feed li')).toHaveCount(10, { timeout: 70_000 });
});

test('the feed says it is loading until the first events arrive', async ({ page }) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/api/join', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`/?at=${realAt(3.5 * 86_400_000)}`);
  await page.click('#start');
  await expect(page.locator('#loading')).toBeVisible();
  await expect(page.locator('#loading')).toHaveText('LOADING THE FEED');
  await expect(page.locator('#feed li')).toHaveCount(0);
  release();
  await expect(page.locator('#feed li')).toHaveCount(10);
  await expect(page.locator('#loading')).toBeHidden();
});
