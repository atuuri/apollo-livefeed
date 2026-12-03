// A stand-in for the apollo-live-feed Worker's API over the placeholder run,
// for development and tests. Same endpoints, same limits on what it hands
// out (10 played, 30 upcoming within 30 minutes, history 40 back, never
// from an earlier run), same response shapes. No Turnstile, no rate limits;
// it always honours x-test-now.
import { mockRun, WEEK_MS, type MockEvent } from './run';

const FIRST_MONDAY_MS = 4 * 86_400_000;
export const PLAYED = 10;
export const AHEAD_MAX = 30;
export const AHEAD_MS = 30 * 60_000;
export const HISTORY_MAX = 40;
export const PAGE_SIZE = 10;

export interface MockReply {
  readonly status: number;
  readonly body: unknown;
}

export function mockApi(run = mockRun()) {
  const ev = run.events;
  const n = ev.length;
  const week = (ms: number) => Math.floor((ms - FIRST_MONDAY_MS) / WEEK_MS);
  const runStart = (w: number) => FIRST_MONDAY_MS + w * WEEK_MS;
  const upper = (r: number) => {
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ev[mid]!.off <= r) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const lastAtOrBefore = (ms: number) => week(ms) * n + upper(ms - runStart(week(ms))) - 1;
  const atOf = (s: number) => runStart(Math.floor(s / n)) + ev[s - Math.floor(s / n) * n]!.off;
  const out = (s: number) => {
    const e: MockEvent = ev[s - Math.floor(s / n) * n]!;
    return { id: e.id, t: e.t, p: e.p, type: e.type, feed: e.feed, tier: e.tier, src: e.src, at: atOf(s) };
  };
  const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
  const upcoming = (start: number, room: number, until: number) => {
    const o: number[] = [];
    for (let s = start; o.length < room && atOf(s) <= until; s++) o.push(s);
    return o;
  };
  let tokens = 0;

  return {
    run,
    handle(method: string, url: URL, now: number, auth: string): MockReply {
      const last = lastAtOrBefore(now);
      const first = week(now) * n;
      if (url.pathname === '/api/join') {
        if (method !== 'POST') return { status: 405, body: { error: 'use POST' } };
        const played = range(Math.max(first, last - PLAYED + 1), last);
        const ahead = upcoming(last + 1, AHEAD_MAX, now + AHEAD_MS);
        return {
          status: 200,
          body: { now, runStart: runStart(week(now)), token: `mock.${++tokens}`, played: played.map(out), upcoming: ahead.map(out), next: atOf((ahead.at(-1) ?? last) + 1) },
        };
      }
      if (method !== 'GET') return { status: 405, body: { error: 'use GET' } };
      if (!auth.startsWith('Bearer mock.')) return { status: 401, body: { error: 'no session' } };
      if (url.pathname === '/api/feed') {
        const since = Number(url.searchParams.get('since'));
        const room = Math.min(AHEAD_MAX, Math.max(0, Number(url.searchParams.get('room') ?? AHEAD_MAX)));
        if (!Number.isFinite(since)) return { status: 400, body: { error: 'since required' } };
        const start = Math.max(lastAtOrBefore(since) + 1, first, last - PLAYED + 1);
        const got = upcoming(start, room, now + AHEAD_MS);
        return { status: 200, body: { now, events: got.map(out), next: atOf((got.at(-1) ?? start - 1) + 1) } };
      }
      if (url.pathname === '/api/history') {
        const before = Number(url.searchParams.get('before'));
        if (!Number.isFinite(before)) return { status: 400, body: { error: 'before required' } };
        const end = Math.min(lastAtOrBefore(before - 1), last);
        const floor = Math.max(first, last - HISTORY_MAX + 1);
        const got = end < floor ? [] : range(Math.max(floor, end - PAGE_SIZE + 1), end);
        return { status: 200, body: { now, events: got.map(out) } };
      }
      return { status: 404, body: { error: 'no such endpoint' } };
    },
  };
}
