// The built UI holds no event data: no feed lines, no source passages,
// nothing from the placeholder run either. Events reach the page only
// through the API.
import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

test('dist/ holds no events', () => {
  const all = files('dist');
  expect(all.length).toBeGreaterThan(3);
  for (const f of all.filter((f) => /\.(html|js|css|json|txt|webmanifest)$/.test(f) || f.endsWith('_headers'))) {
    const s = readFileSync(f, 'utf8');
    expect(s, f).not.toMatch(/Placeholder event/);
    expect(s, f).not.toMatch(/"feed"\s*:\s*"/);
    expect(s, f).not.toMatch(/"passage"/);
  }
  expect(all.some((f) => f.endsWith('.jsonl'))).toBe(false);
});
