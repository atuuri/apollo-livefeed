import { describe, expect, it } from 'vitest';
import { LEAD_MS, MAX_PLAYED, MAX_UPCOMING } from '../../src/lib/player';
import { rig, RUN_START, WEEK } from './helpers';

const MID = RUN_START + 3.5 * 86_400_000;

describe('joining', () => {
  it('fills the feed with the latest 10 played events and holds at most 30 upcoming within 30 minutes', async () => {
    const r = rig(MID);
    await r.step(MID);
    expect(r.calls).toEqual(['/api/join']);
    const p = r.player;
    expect(p.played).toHaveLength(10);
    expect(p.played.every((e) => e.at <= MID)).toBe(true);
    expect(p.upcoming.length).toBeGreaterThan(0);
    expect(p.upcoming.length).toBeLessThanOrEqual(MAX_UPCOMING);
    expect(p.upcoming.every((e) => e.at > MID && e.at <= MID + 30 * 60_000)).toBe(true);
    expect(p.status).toBe('live');
    expect(p.canShowMore).toBe(true);
  });

  it('at the start of a run the feed is empty and Show more has nothing to add', async () => {
    const r = rig(RUN_START + 30_000);
    await r.step(RUN_START + 30_000);
    expect(r.player.played).toHaveLength(0);
    expect(r.player.upcoming[0]!.at).toBe(RUN_START + 115_000);
    expect(r.player.canShowMore).toBe(false);
  });
});

describe('playing', () => {
  it('plays events at their time, asks only when the next unknown event is within 2 minutes, never holds more than 40 + 30', async () => {
    const r = rig(MID);
    let t = MID;
    await r.step(t);
    let lastAt = r.player.played.at(-1)!.at;
    const end = MID + 6 * 3_600_000;
    for (; t < end; t += 2_000) {
      const before = r.calls.length;
      const { added } = await r.step(t);
      for (const e of added) {
        expect(e.at).toBeGreaterThan(lastAt);
        expect(e.at).toBeLessThanOrEqual(t);
        lastAt = e.at;
      }
      if (r.calls.length > before) {
        expect(r.calls.at(-1)).toMatch(/^\/api\/feed\?since=\d+&room=\d+$/);
      }
      expect(r.player.played.length).toBeLessThanOrEqual(MAX_PLAYED);
      expect(r.player.upcoming.length).toBeLessThanOrEqual(MAX_UPCOMING);
      if (r.player.next !== null && r.calls.length === before) expect(r.player.next - t > LEAD_MS - 30_000 || r.player.upcoming.length === MAX_UPCOMING).toBe(true);
    }
    // Contiguous: nothing was skipped. The placeholder run has one event about every 205 s.
    const perHour = (r.calls.length - 1) / 6;
    expect(perHour).toBeLessThan(4);
    expect(r.player.status).toBe('live');
  }, 60_000);

  it('Show more adds 10 at a time up to 40, only from this run', async () => {
    const r = rig(MID);
    await r.step(MID);
    for (const n of [20, 30, 40]) {
      await r.player.showMore(MID);
      expect(r.player.played).toHaveLength(n);
      expect(r.player.visible).toBe(n);
    }
    expect(r.player.canShowMore).toBe(false);
    const ats = r.player.played.map((e) => e.at);
    expect([...ats].sort((a, b) => a - b)).toEqual(ats);
    expect(new Set(ats).size).toBe(40);
    // Newer events push the oldest out: still at most 40.
    for (let t = MID; t < MID + 3_600_000; t += 5_000) await r.step(t);
    expect(r.player.played).toHaveLength(40);
  });

  it('Show more stops at the first event of the run', async () => {
    const start = RUN_START + 115_000 + 14 * 205_000;
    const r = rig(start);
    await r.step(start);
    const total = r.player.played.length;
    expect(total).toBe(10);
    await r.player.showMore(start);
    expect(r.player.played.length).toBeLessThan(20);
    expect(r.player.canShowMore).toBe(false);
  });
});

describe('the end of the week', () => {
  it('plays the last highlight 60 s before the end, then clears the feed and starts the new run', async () => {
    const t0 = RUN_START + WEEK - 120_000;
    const r = rig(t0);
    await r.step(t0);
    await r.player.showMore(t0);
    let t = t0;
    for (; t < RUN_START + WEEK; t += 1_000) await r.step(t);
    expect(r.player.played.at(-1)!.feed).toContain('last highlight');
    expect(r.player.played.at(-1)!.at).toBe(RUN_START + WEEK - 60_000);
    const res = await r.step(RUN_START + WEEK + 200);
    expect(res.rollover).toBe(true);
    expect(r.player.played).toHaveLength(0);
    expect(r.player.visible).toBe(10);
    expect(r.player.canShowMore).toBe(false);
    // The new run's first event is already held and plays about 2 minutes in.
    expect(r.player.upcoming[0]!.at).toBe(RUN_START + WEEK + 115_000);
    for (t = RUN_START + WEEK; t < RUN_START + WEEK + 116_000; t += 1_000) await r.step(t);
    expect(r.player.played).toHaveLength(1);
    expect(r.player.played[0]!.feed).toBe('Placeholder event 0.');
  });

  it('a viewer returning after the boundary just sees the new run', async () => {
    const t0 = RUN_START + WEEK - 3_600_000;
    const r = rig(t0);
    await r.step(t0);
    const res = await r.step(RUN_START + WEEK + 3_600_000);
    expect(res.rollover).toBe(false);
    expect(res.newRun).toBe(true);
    await r.step(RUN_START + WEEK + 3_600_000 + 1_000);
    expect(r.player.played).toHaveLength(10);
    expect(r.player.played.every((e) => e.at >= RUN_START + WEEK)).toBe(true);
  });
});

describe('falling behind and failures', () => {
  it('after a hidden tab, the feed is the latest 10 events, as on joining', async () => {
    const r = rig(MID);
    await r.step(MID);
    await r.player.showMore(MID);
    const later = MID + 3 * 3_600_000;
    await r.step(later);
    await r.step(later + 1);
    expect(r.player.played).toHaveLength(10);
    expect(r.player.visible).toBe(10);
    expect(r.player.played.at(-1)!.at).toBeLessThanOrEqual(later);
    expect(later - r.player.played.at(-1)!.at).toBeLessThan(10 * 60_000);
    expect(r.calls.filter((c) => c === '/api/join')).toHaveLength(1);
  });

  it('over capacity: plays on from the buffer, then gives up once', async () => {
    const r = rig(MID);
    await r.step(MID);
    r.override = () => new Response('<html>error 1027</html>', { status: 429, headers: { 'content-type': 'text/html' } });
    let t = MID;
    let firstCapacity = 0;
    for (; t < MID + 2 * 3_600_000 && !r.exhausted; t += 1_000) {
      await r.step(t);
      if (r.player.status === 'capacity' && !firstCapacity) firstCapacity = t;
    }
    expect(firstCapacity).toBeGreaterThan(0);
    expect(r.exhausted).toBe(1);
    expect(r.player.upcoming).toHaveLength(0);
    // It kept playing after the first refusal.
    expect(t - firstCapacity).toBeGreaterThan(60_000);
    // Backing off: few calls while over capacity.
    expect(r.calls.filter((c) => c.startsWith('/api/feed')).length).toBeLessThan(10);
  });

  it('a server error on arrival is retried within seconds and never counts as the daily limit', async () => {
    const r = rig(MID);
    let errors = 2;
    r.override = () => (errors-- > 0 ? new Response('<html>error 1102</html>', { status: 503, headers: { 'content-type': 'text/html' } }) : null);
    let t = MID;
    for (; t < MID + 30_000 && !r.player.played.length; t += 250) await r.step(t);
    expect(r.player.played.length).toBeGreaterThan(0);
    expect(t - MID).toBeLessThan(10_000);
    expect(r.exhausted).toBe(0);
    // Errors that go on are still not the daily limit.
    const s = rig(MID);
    s.override = () => new Response('{"error":"boom"}', { status: 500, headers: { 'content-type': 'application/json' } });
    for (let u = MID; u < MID + 3_600_000; u += 1_000) await s.step(u);
    expect(s.exhausted).toBe(0);
    expect(s.player.status).toBe('retrying');
    expect(s.calls.length).toBeLessThan(25);
  });

  it('one refusal by the platform is checked again before the limit page', async () => {
    const r = rig(MID);
    let refusals = 1;
    r.override = () => (refusals-- > 0 ? new Response('<html>error 1027</html>', { status: 429, headers: { 'content-type': 'text/html' } }) : null);
    let t = MID;
    for (; t < MID + 30_000 && !r.player.played.length; t += 250) await r.step(t);
    expect(r.exhausted).toBe(0);
    expect(r.player.played.length).toBeGreaterThan(0);
    expect(t - MID).toBeLessThan(10_000);
    // Two in a row with nothing buffered: the limit page.
    const s = rig(MID);
    s.override = () => new Response('<html>error 1027</html>', { status: 429, headers: { 'content-type': 'text/html' } });
    for (let u = MID; u < MID + 30_000 && !s.exhausted; u += 250) await s.step(u);
    expect(s.exhausted).toBe(1);
    expect(s.calls).toHaveLength(2);
  });

  it('an expired session joins again', async () => {
    const r = rig(MID);
    await r.step(MID);
    let once = true;
    r.override = (path) => {
      if (path === '/api/feed' && once) {
        once = false;
        return new Response('{"error":"no session"}', { status: 401, headers: { 'content-type': 'application/json' } });
      }
      return null;
    };
    for (let t = MID; t < MID + 60 * 60_000; t += 2_000) await r.step(t);
    expect(r.calls.filter((c) => c === '/api/join')).toHaveLength(2);
    expect(r.player.status).toBe('live');
  });

  it('offline: retries with backoff and recovers', async () => {
    const r = rig(MID);
    r.override = () => {
      throw new TypeError('Failed to fetch');
    };
    for (let t = MID; t < MID + 60_000; t += 1_000) await r.step(t);
    expect(r.player.status).toBe('offline');
    expect(r.calls.length).toBeLessThanOrEqual(4);
    r.override = null;
    r.player.retrySoon();
    await r.step(MID + 61_000);
    expect(r.player.status).toBe('live');
    expect(r.player.played).toHaveLength(10);
  });
});

describe('a kept session (reload or return visit)', () => {
  const memory = () => {
    let v: string | null = null;
    return { get: () => v, set: (x: string | null) => void (v = x), peek: () => v };
  };

  it('is saved on joining and lets the next page load skip the join and the check', async () => {
    const store = memory();
    const first = rig(MID, store);
    await first.step(MID);
    expect(first.calls).toEqual(['/api/join']);
    expect(store.peek()).toContain('mock.');

    let checks = 0;
    const second = rig(MID + 60_000, store, async () => String(++checks));
    await second.step(MID + 60_000);
    expect(second.calls).toHaveLength(1);
    expect(second.calls[0]).toMatch(/^\/api\/feed\?since=\d+&room=30$/);
    expect(checks).toBe(0);
    expect(second.player.played).toHaveLength(10);
    expect(second.player.played.every((e) => e.at <= MID + 60_000)).toBe(true);
    expect(second.player.status).toBe('live');
    expect(second.player.canShowMore).toBe(true);
  });

  it('that the Worker no longer accepts is dropped, and the page joins at once', async () => {
    const store = memory();
    store.set(JSON.stringify({ t: 'stale-token', at: Date.now() }));
    const r = rig(MID, store);
    await r.step(MID);
    await r.step(MID + 16);
    expect(r.calls.map((c) => c.split('?')[0])).toEqual(['/api/feed', '/api/join']);
    expect(r.player.played).toHaveLength(10);
    expect(store.peek()).toContain('mock.');
  });

  it('older than the token lives is not used', async () => {
    const store = memory();
    store.set(JSON.stringify({ t: 'mock.1', at: Date.now() - 6 * 3_600_000 }));
    const r = rig(MID, store);
    await r.step(MID);
    expect(r.calls).toEqual(['/api/join']);
  });

  it('survives a store that throws or holds rubbish', async () => {
    for (const store of [
      { get: () => { throw new Error('blocked'); }, set: () => { throw new Error('blocked'); } },
      { get: () => '{not json', set: () => undefined },
    ]) {
      const r = rig(MID, store);
      await r.step(MID);
      expect(r.calls).toEqual(['/api/join']);
      expect(r.player.status).toBe('live');
    }
  });
});

describe('the Turnstile check', () => {
  it('is tried again after 1 second the first time it fails, then with a longer wait', async () => {
    let attempts = 0;
    const r = rig(MID, undefined, async () => {
      if (++attempts <= 2) throw new Error('turnstile error');
      return '';
    });
    await r.step(MID);
    expect(attempts).toBe(1);
    await r.step(MID + 900);
    expect(attempts).toBe(1);
    await r.step(MID + 1_000);
    expect(attempts).toBe(2);
    await r.step(MID + 10_000);
    expect(attempts).toBe(2);
    await r.step(MID + 11_000);
    expect(attempts).toBe(3);
    expect(r.calls).toEqual(['/api/join']);
    expect(r.player.status).toBe('live');
  });
});
