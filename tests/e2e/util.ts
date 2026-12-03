import type { Page } from '@playwright/test';
import { mockRun } from '../../mock/run';

export const RUN_START = Date.UTC(2026, 10, 30); // Monday 30 Nov 2026 00:00 UTC
export const WEEK = 7 * 86_400_000;
const O0 = Date.parse('1961-05-25T00:00:00Z');
const O1 = Date.parse('1969-07-25T00:00:00Z');
export const RUN = mockRun();

/** Real instant at which an original instant plays in the week of 30 Nov 2026. */
export const realFor = (original: string): string => new Date(RUN_START + ((Date.parse(original) - O0) / (O1 - O0)) * WEEK).toISOString();
export const realAt = (offsetMs: number): string => new Date(RUN_START + offsetMs).toISOString();

/** Open the page at a real instant (development build ?at=) and close the intro. */
export async function open(page: Page, at: string, extra = ''): Promise<void> {
  await page.goto(`/?at=${at}${extra}`);
  if (!extra.includes('mode=screen')) await page.click('#start');
  await page.waitForFunction(() => document.getElementById('status')?.textContent === '' && document.getElementById('cardDate')?.textContent !== 'JOINING LIVE');
}
export const feedCount = (page: Page) => page.locator('#feed li').count();
