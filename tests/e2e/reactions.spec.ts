// Viewer reactions (spec section 6, "Viewer reactions"): thumbs only on the
// event on the stage card, open feedback in the footer, nothing in screen mode.
import { test, expect, type Page } from '@playwright/test';
import { open, RUN } from './util';

interface Sent { readonly path: string; readonly body: Record<string, unknown>; readonly key: string | null }

function record(page: Page): Sent[] {
  const sent: Sent[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/api/reactions/')) sent.push({ path: u.pathname, body: r.postDataJSON() as Record<string, unknown>, key: r.headers()['x-project-key'] ?? null });
  });
  return sent;
}

/** Opens the page again at another instant; the intro shows on the first visit only. */
async function reopen(page: Page, at: string): Promise<void> {
  await page.goto(`/?at=${at}`);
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
  const fb = sent.filter((s) => s.path === '/api/reactions/v1/feedback');
  expect(fb).toHaveLength(1);
  expect(fb[0]!.key).toBe('pk_apollo_live_feed');
  expect(fb[0]!.body).toMatchObject({ type: 'thumbs', score: 0, feature: 'apollo-event', subject: id });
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

test('event thumbs send no impressions; the footer form sends one per page load', async ({ page }) => {
  const sent = record(page);
  await open(page, '2026-12-03T12:00:00Z');
  await page.locator('#openFeedback').scrollIntoViewIfNeeded();
  await expect.poll(() => sent.filter((s) => s.path.endsWith('/impressions')).length).toBe(1);
  await page.waitForTimeout(1500);
  const imps = sent.filter((s) => s.path.endsWith('/impressions'));
  expect(imps).toHaveLength(1);
  expect(imps[0]!.body).toMatchObject({ type: 'open', feature: 'apollo-service', subject: 'footer' });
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
  const fb = sent.filter((s) => s.path === '/api/reactions/v1/feedback');
  expect(fb).toHaveLength(1);
  expect(fb[0]!.body).toMatchObject({ type: 'open', feature: 'apollo-service', subject: 'footer', comment: 'Lovely pace.' });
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
