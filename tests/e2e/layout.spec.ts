// The five viewports of spec section 8. Screenshots go to test-results/.
import { test, expect } from '@playwright/test';
import { open } from './util';

const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844, screen: false },
  { name: 'phone-landscape', width: 844, height: 390, screen: false },
  { name: 'tablet', width: 820, height: 1180, screen: false },
  { name: 'desktop', width: 1440, height: 900, screen: false },
  { name: 'screen-mode', width: 1920, height: 1080, screen: true },
];

for (const v of VIEWPORTS) {
  test(`layout ${v.name} ${v.width}x${v.height}`, async ({ page }, info) => {
    await page.setViewportSize({ width: v.width, height: v.height });
    await open(page, '2026-12-03T12:00:00Z', v.screen ? '&mode=screen' : '');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const sel of ['.bar', '.stage', '.feed', '.foot', '#time']) await expect(page.locator(sel)).toBeVisible();
    const stage = (await page.locator('.stage').boundingBox())!;
    const feed = (await page.locator('.feed').boundingBox())!;
    if (v.width < 600) expect(feed.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1); // one column
    if (v.width >= 1000) expect(Math.abs(feed.y - stage.y)).toBeLessThan(2); // side by side
    if (v.screen) {
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      expect(h).toBeLessThanOrEqual(v.height);
    }
    if (!v.screen) {
      const more = page.locator('#more');
      const box = await more.boundingBox();
      if (box) expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: info.outputPath(`${v.name}.png`) });
  });
}

test('phone: the intro is a bottom sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?at=2026-12-03T12:00:00Z');
  const box = (await page.locator('.introBox').boundingBox())!;
  expect(Math.round(box.y + box.height)).toBe(844);
});
