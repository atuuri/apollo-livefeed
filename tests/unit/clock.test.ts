import { describe, expect, it } from 'vitest';
import { KEEP_SAMPLES, ServerClock } from '../../src/lib/clock';

describe('ServerClock', () => {
  it('uses the device clock (plus the initial offset) before any response', () => {
    expect(new ServerClock(() => 1_000).now()).toBe(1_000);
    expect(new ServerClock(() => 1_000, 500).now()).toBe(1_500);
  });

  it('takes the offset from the response with the shortest round trip', () => {
    let dev = 10_000;
    const c = new ServerClock(() => dev);
    c.observe(10_000, 10_400, 20_200); // rtt 400: offset 20_200 - 10_200 = 10_000
    c.observe(10_500, 10_520, 20_530); // rtt 20: offset 20_530 - 10_510 = 10_020
    c.observe(11_000, 11_900, 99_999); // rtt 900: ignored
    dev = 12_000;
    expect(c.now()).toBe(22_020);
    expect(c.sample.error).toBe(10);
  });

  it('falls back to the Date header, which counts as less exact than any ms time', () => {
    const c = new ServerClock(() => 0);
    c.observe(0, 100, undefined, new Date(5_000).toUTCString());
    expect(c.sample.offset).toBe(5_000 + 500 - 50);
    c.observe(0, 900, 6_000);
    expect(c.sample.offset).toBe(6_000 - 450);
  });

  it('forgets old samples, so a changed device clock is picked up', () => {
    const c = new ServerClock(() => 0);
    c.observe(0, 2, 1_000); // very good, but old
    for (let i = 0; i < KEEP_SAMPLES; i++) c.observe(0, 50, 9_000);
    expect(c.sample.offset).toBe(9_000 - 25);
  });
});
