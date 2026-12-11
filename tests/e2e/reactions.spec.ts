// Viewer reactions (spec section 6, "Viewer reactions"): thumbs on the event
// on the stage card (meta placement "highlight") and on every feed line (meta
// placement "feed"), open feedback in the footer beside the About and Terms links (on
// desktop the whole page fits the window, so it is in view), nothing in screen
// mode. They go straight to the feedback service, never to the site's API.
import { test, expect, type Page } from '@playwright/test';
import { open, RUN } from './util';

interface Sent { readonly path: string; readonly body: Record<string, unknown>; readonly key: string | null }

const SERVICE = 'https://api.user-reactions.dev';

/** Answers the feedback service like the real one (202, CORS open) and records what the page sends. */
function record(page: Page): Sent[] {
  const sent: Sent[] = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-project-key', 'access-control-allow-methods': 'POST' };
  void page.route(`${SERVICE}/**`, async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    sent.push({ path: new URL(r.url()).pathname, body: r.postDataJSON() as Record<string, unknown>, key: r.headers()['x-project-key'] ?? null });
    return route.fulfill({ status: 202, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ id: (r.postDataJSON() as { id?: string }).id ?? '' }) });
  });
  return sent;
}

/** Opens the page again at another instant; the intro shows on every visit. */
async function reopen(page: Page, at: string): Promise<void> {
  await page.goto(`/?at=${at}`);
  await page.click('#start');
  await page.waitForFunction(() => document.getElementById('status')?.textContent === '' && document.getElementById('cardDate')?.textContent !== 'JOINING LIVE');
}

const thumbs = (page: Page) => page.locator('#cardReact');
const cardEventId = async (page: Page) => {
  const text = await page.locator('#cardText').textContent();
  return RUN.events.find((e) => e.feed === text)?.id;
};

test('the stage card thumbs rate the event shown, by its id, as placement highlight', async ({ page }) => {
  const sent = record(page);
  await open(page, '2026-12-03T12:00:00Z');
  await expect(thumbs(page)).toBeVisible();
  const id = await cardEventId(page);
  expect(id).toBeTruthy();
  await expect(thumbs(page)).toHaveAttribute('subject', id!);

  await thumbs(page).locator('button[data-s="0"]').click();
  await expect(thumbs(page).locator('[part=thanks]')).toHaveText('Thanks');
  // Thumbs down opens no text box.
  await expect(thumbs(page).locator('textarea')).toHaveCount(0);
  const fb = sent.filter((s) => s.path === '/v1/feedback');
  expect(fb).toHaveLength(1);
  expect(fb[0]!.key).toBe('pk_test_placeholder');
  expect(fb[0]!.body).toMatchObject({ type: 'thumbs', score: 0, feature: 'apollo-event', subject: id, meta: { placement: 'highlight', release: 'test-release' } });
  expect(fb[0]!.body).not.toHaveProperty('comment');
});

test('every feed line has thumbs that rate that line\'s event, as placement feed', async ({ page }) => {
  const sent = record(page);
  await open(page, '2026-12-03T12:00:00Z');
  const lines = page.locator('#feed > li');
  const n = await lines.count();
  expect(n).toBeGreaterThan(1);
  await expect(page.locator('#feed > li user-reactions')).toHaveCount(n);
  // Each line's thumbs carry that line's event id.
  for (let i = 0; i < n; i++) {
    const text = await lines.nth(i).locator('p').textContent();
    const id = RUN.events.find((e) => e.feed === text)?.id;
    expect(id).toBeTruthy();
    await expect(lines.nth(i).locator('user-reactions')).toHaveAttribute('subject', id!);
  }
  // Rate the second line (not the one also on the card).
  const line = lines.nth(1);
  const id = await line.locator('user-reactions').getAttribute('subject');
  await line.locator('user-reactions button[data-s="1"]').click();
  await expect(line.locator('user-reactions [part=thanks]')).toHaveText('Thanks');
  await expect(line.locator('user-reactions textarea')).toHaveCount(0);
  // Rating a line leaves the card's thumbs and the other lines' as they were.
  await expect(thumbs(page).locator('button[data-s="1"]')).toBeVisible();
  await expect(lines.nth(0).locator('user-reactions button[data-s="1"]')).toBeVisible();
  const fb = sent.filter((s) => s.path === '/v1/feedback');
  expect(fb).toHaveLength(1);
  expect(fb[0]!.key).toBe('pk_test_placeholder');
  expect(fb[0]!.body).toMatchObject({ type: 'thumbs', score: 1, feature: 'apollo-event', subject: id, meta: { placement: 'feed', release: 'test-release' } });
  expect(fb[0]!.body).not.toHaveProperty('comment');
});

test('the thumbs follow the card: another event, another subject; none on the start card', async ({ page }) => {
  await open(page, '2026-12-01T12:00:00Z');
  const a = await thumbs(page).getAttribute('subject');
  await reopen(page, '2026-12-02T12:00:00Z');
  const b = await thumbs(page).getAttribute('subject');
  expect(a).not.toBe(b);
  expect(b).toBe(await cardEventId(page));
  await reopen(page, '2026-11-30T00:00:30Z');
  await expect(page.locator('#cardDate')).toHaveText('THE RUN BEGINS');
  await expect(thumbs(page)).toBeHidden();
});

// Every widget counts views: event thumbs once per thumbs shown (on the card and
// on each feed line in view), the footer form once per page load. Views carry
// the same meta as ratings (widget 0.5.0): the release, and for event thumbs
// the placement, so the card's and the feed's views of one event can be told apart.
test('impressions: one per event thumbs in view, one for the footer form', async ({ page }) => {
  const sent = record(page);
  await open(page, '2026-12-03T12:00:00Z');
  await page.locator('#openFeedback').scrollIntoViewIfNeeded();
  const imps = (feature: string) => sent.filter((s) => s.path.endsWith('/impressions') && s.body['feature'] === feature);
  await expect.poll(() => imps('apollo-service').length).toBe(1);
  const card = await cardEventId(page);
  await expect.poll(() => imps('apollo-event').filter((s) => s.body['subject'] === card).length).toBe(2);
  await page.waitForTimeout(1500);
  expect(imps('apollo-service')).toHaveLength(1);
  expect(imps('apollo-service')[0]!.body).toMatchObject({ type: 'open', subject: 'footer', meta: { release: 'test-release' } });
  expect(imps('apollo-service')[0]!.body['meta']).not.toHaveProperty('placement');
  // The newest line is the card's event: one view from the card, one from the line.
  const ofCard = imps('apollo-event').filter((s) => s.body['subject'] === card);
  expect(ofCard).toHaveLength(2);
  expect(ofCard.map((s) => s.body['meta']).sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y)))).toEqual([
    { placement: 'feed', release: 'test-release' },
    { placement: 'highlight', release: 'test-release' },
  ]);
  // Every other event in view: one view, from its line.
  const counts = new Map<unknown, number>();
  for (const v of imps('apollo-event')) counts.set(v.body['subject'], (counts.get(v.body['subject']) ?? 0) + 1);
  expect(counts.size).toBeGreaterThan(1);
  for (const [subject, k] of counts) if (subject !== card) expect(k).toBe(1);
  for (const s of imps('apollo-event')) if (s.body['subject'] !== card) expect(s.body['meta']).toEqual({ placement: 'feed', release: 'test-release' });
  for (const s of imps('apollo-event')) expect(s.body).toMatchObject({ type: 'thumbs' });
});

test('open feedback in the footer posts the text as apollo-service', async ({ page }) => {
  const sent = record(page);
  await open(page, '2026-12-03T12:00:00Z');
  const f = page.locator('#openFeedback');
  await f.locator('[part=toggle]').click();
  await f.locator('textarea').fill('Lovely pace.');
  await expect(f.locator('textarea')).toHaveAttribute('maxlength', '500');
  await f.locator('button[type=submit]').click();
  await expect(f.locator('[part=thanks]')).toBeVisible();
  const fb = sent.filter((s) => s.path === '/v1/feedback');
  expect(fb).toHaveLength(1);
  expect(fb[0]!.body).toMatchObject({ type: 'open', feature: 'apollo-service', subject: 'footer', comment: 'Lovely pace.', meta: { release: 'test-release' } });
});

test('desktop: the whole page fits the window, with open feedback beside About and Terms', async ({ page }) => {
  for (const [width, height] of [[1280, 800], [1440, 900], [900, 600]] as const) {
    await page.setViewportSize({ width, height });
    await open(page, '2026-12-03T12:00:00Z');
    const fits = () => page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight);
    expect(await fits()).toBe(true);
    const row = page.locator('#feedbackRow');
    const links = page.locator('.foot .links');
    await expect(row).toBeInViewport({ ratio: 1 });
    await expect(links).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#card')).toBeInViewport({ ratio: 1 });
    // Same row as the links, at its right end.
    const r = (await row.boundingBox())!;
    const l = (await links.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(l.x + l.width);
    expect(r.y + r.height / 2).toBeGreaterThan(l.y);
    expect(r.y + r.height / 2).toBeLessThan(l.y + l.height);
    // Opening the form still leaves nothing to scroll: the stage gives up the room.
    await page.locator('#openFeedback [part=toggle]').click();
    await expect(page.locator('#openFeedback textarea')).toBeInViewport({ ratio: 1 });
    expect(await fits()).toBe(true);
    await expect(page.locator('#card')).toBeInViewport({ ratio: 1 });
  }
});

test('phone and tablet: open feedback stays in the footer, over neither the stage nor the feed', async ({ page }) => {
  for (const [width, height] of [[390, 844], [820, 1180]] as const) {
    await page.setViewportSize({ width, height });
    await open(page, '2026-12-03T12:00:00Z');
    const row = page.locator('#feedbackRow');
    await expect(row).toHaveCSS('position', 'static');
    const feed = (await page.locator('.feed').boundingBox())!;
    expect((await row.boundingBox())!.y).toBeGreaterThanOrEqual(feed.y + feed.height);
  }
});

test('screen mode: no reactions shown and none sent', async ({ page }) => {
  const sent = record(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await open(page, '2026-12-03T12:00:00Z', '&mode=screen');
  await expect(thumbs(page)).toBeHidden();
  await expect(page.locator('#openFeedback')).toBeHidden();
  await expect(page.locator('#feed > li user-reactions').first()).toBeHidden();
  await page.waitForTimeout(1500);
  expect(sent).toHaveLength(0);
});
