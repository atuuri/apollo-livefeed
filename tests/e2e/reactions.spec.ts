// Viewer reactions (spec section 6, "Viewer reactions"): thumbs only on the
// event on the stage card, open feedback in the footer beside the About and Terms links (on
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

test('thumbs sit only on the stage card and rate the event shown, by its id', async ({ page }) => {
  const sent = record(page);
  await open(page, '2026-12-03T12:00:00Z');
  await expect(page.locator('#feed user-reactions')).toHaveCount(0);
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
  expect(fb[0]!.body).toMatchObject({ type: 'thumbs', score: 0, feature: 'apollo-event', subject: id, meta: { release: 'test-release' } });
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

// Views carry no meta (widget 0.4.0 sends it with feedback only), so no release.
// Both widgets count views: the event thumbs once per event shown, the footer form once per page load.
test('impressions: one for the event on the card, one for the footer form', async ({ page }) => {
  const sent = record(page);
  await open(page, '2026-12-03T12:00:00Z');
  await page.locator('#openFeedback').scrollIntoViewIfNeeded();
  const imps = (feature: string) => sent.filter((s) => s.path.endsWith('/impressions') && s.body['feature'] === feature);
  await expect.poll(() => imps('apollo-service').length).toBe(1);
  await expect.poll(() => imps('apollo-event').length).toBe(1);
  await page.waitForTimeout(1500);
  expect(imps('apollo-service')).toHaveLength(1);
  expect(imps('apollo-service')[0]!.body).toMatchObject({ type: 'open', subject: 'footer' });
  expect(imps('apollo-event')).toHaveLength(1);
  expect(imps('apollo-event')[0]!.body).toMatchObject({ type: 'thumbs', subject: await cardEventId(page) });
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
  await page.waitForTimeout(1500);
  expect(sent).toHaveLength(0);
});
