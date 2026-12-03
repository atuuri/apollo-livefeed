import { describe, expect, it } from 'vitest';
import { formatHouston } from '../../src/engine/format';
import { constantSchedule } from '../../src/engine/schedule';
import { actAt, actLabel, actShares, chipState, dateLine, eraLabel, fmtSpan, houstonMidnight, sourceLine, type RunMeta } from '../../src/lib/run';

describe('date line: never more precision than stored', () => {
  const t = '1969-07-20T20:17:40Z';
  it.each([
    ['second', '20 July 1969 · 3:17:40 PM'],
    ['minute', '20 July 1969 · 3:17 PM'],
    ['hour', '20 July 1969 · 3 PM'],
    ['day', '20 July 1969'],
    ['month', 'July 1969'],
  ] as const)('%s', (p, want) => expect(dateLine({ t, p })).toBe(want));

  it('a day-precision event shows its Houston date, not the UTC date', () => {
    // 03:00 UTC on 28 January is still 27 January in Houston.
    expect(dateLine({ t: '1967-01-28T03:00:00Z', p: 'day' })).toBe('27 January 1967');
  });
});

describe('Houston time through the IANA zone (CST and CDT, 1961-1969)', () => {
  it.each([
    // America/Chicago in 1961-1969 as the IANA database has it.
    ['1961-01-15T18:00:00Z', '12 PM'], // CST, UTC-6
    ['1961-07-15T18:00:00Z', '1 PM'], // CDT, UTC-5
    ['1967-04-30T07:59:00Z', '1:59 AM'], // last minute of CST
    ['1967-04-30T08:00:00Z', '3:00 AM'], // CDT begins (last Sunday of April)
    ['1968-10-27T06:59:00Z', '1:59 AM'], // last minute of CDT
    ['1968-10-27T07:00:00Z', '1:00 AM'], // back to CST
    ['1969-07-16T13:32:00Z', '8:32 AM'], // Apollo 11 launch, CDT
  ])('%s', (iso, want) => {
    const p = want.includes(':') ? 'minute' : 'hour';
    expect(formatHouston(new Date(iso), p)).toBe(want);
  });
});

describe('acts follow the Houston date', () => {
  it('changes act at Houston midnight, not UTC midnight', () => {
    expect(actAt(Date.parse('1967-01-01T05:59:00Z'))).toBe(2); // 31 Dec 1966, 11:59 PM CST
    expect(actAt(Date.parse('1967-01-01T06:00:00Z'))).toBe(3);
    expect(houstonMidnight('1967-01-01')).toBe(Date.parse('1967-01-01T06:00:00Z'));
    expect(houstonMidnight('1969-07-16')).toBe(Date.parse('1969-07-16T05:00:00Z')); // CDT
  });
  it('names', () => {
    expect(actAt(Date.parse('1961-05-25T12:00:00Z'))).toBe(1);
    expect(actLabel(1)).toBe('1 · THE COMMITMENT');
    expect(actLabel(3)).toBe('3 · FIRE AND RECOVERY');
    expect(actLabel(6)).toBe('6 · APOLLO 11');
    expect(actAt(Date.parse('1969-07-24T17:00:00Z'))).toBe(6);
  });
  it('strip segments add up to the whole run', () => {
    const s = actShares();
    expect(s).toHaveLength(6);
    expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(s.every((x) => x > 0)).toBe(true);
  });
});

describe('header chips follow the feed', () => {
  const meta: RunMeta = {
    count: 3,
    runMs: 604_800_000,
    pageSize: 10,
    missions: { '1': { launch: 100 }, '8': { launch: 200, end: 300 } },
    gemini: { first: 50, last: 80 },
    titles: {},
  };
  it('chip states', () => {
    expect(chipState(meta.missions['8']!, 199)).toBe('to-come');
    expect(chipState(meta.missions['8']!, 200)).toBe('in-flight');
    expect(chipState(meta.missions['8']!, 300)).toBe('flown');
    expect(chipState(meta.missions['1']!, 100)).toBe('flown');
  });
  it('era', () => {
    expect(eraLabel(meta, -1)).toBe('NOW: PROJECT MERCURY');
    expect(eraLabel(meta, 50)).toBe('NOW: PROJECT GEMINI');
    expect(eraLabel(meta, 80)).toBe('NOW: PROJECT APOLLO');
    expect(eraLabel(meta, 250)).toBe('NOW: APOLLO 8 IN FLIGHT');
    expect(eraLabel(null, 250)).toBe('NOW: PROJECT MERCURY');
  });
});

describe('footer', () => {
  it('time to the next run: minutes only under an hour', () => {
    expect(fmtSpan((3 * 24 + 11) * 3_600_000 + 20 * 60_000)).toBe('3 DAYS 11 H');
    expect(fmtSpan(25 * 3_600_000)).toBe('1 DAY 1 H');
    expect(fmtSpan(11 * 3_600_000 + 5 * 60_000)).toBe('11 H');
    expect(fmtSpan(42 * 60_000)).toBe('42 MIN');
    expect(fmtSpan(30_000)).toBe('1 MIN');
  });
  it('source line uses the short title', () => {
    expect(sourceLine('aae-1961 p12, 13; other p4', { 'aae-1961': 'Aeronautical and Astronautical Events of 1961 (NASA)' })).toBe(
      'Aeronautical and Astronautical Events of 1961, p12, 13 · other, p4',
    );
  });
});

describe('the copied week schedule', () => {
  it('runs Monday 00:00 UTC to Monday, about 426 times real time', () => {
    const s = constantSchedule(new Date('2026-12-03T12:00:00Z'));
    expect(s.runStart.toISOString()).toBe('2026-11-30T00:00:00.000Z');
    expect(s.runEnd.toISOString()).toBe('2026-12-07T00:00:00.000Z');
    expect(Math.round(s.speed)).toBe(426);
    expect(s.toOriginal(s.runStart).toISOString()).toBe('1961-05-25T00:00:00.000Z');
  });
});
