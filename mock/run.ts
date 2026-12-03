// A placeholder week run for development and tests. It has the shape of
// the real run (spec section 4) and none of its content: every feed line
// is "Placeholder event N." and every source is "placeholder". The real
// events live only in the private data repository and reach viewers only
// through the Worker.
//
// - The first event plays about 2 minutes into the run, and the last, a
//   tier 2 highlight, 60 seconds before the week ends.
// - Any two events at least 5 seconds apart.
// - Precisions cycle through all five, so date lines can be checked.
// - Marker events at the mission chip dates give meta/run.json real-looking
//   offsets (dates only; no text).
import { constantSchedule } from '../src/engine/schedule';
import { ORIGINAL_END, ORIGINAL_START } from '../src/engine/constants';
import type { Precision } from '../src/engine/types';

export const WEEK_MS = 7 * 86_400_000;
export const FIRST_OFF = 115_000;
export const END_LEAD_MS = 60_000;

export interface MockEvent {
  readonly id: string;
  readonly t: string;
  readonly p: Precision;
  readonly type: string;
  readonly feed: string;
  readonly tier: number;
  readonly src: string;
  readonly off: number;
}

const PRECISIONS: readonly Precision[] = ['day', 'minute', 'day', 'hour', 'second', 'month', 'day'];
const TYPES = ['MISSION', 'GROUND', 'GROUND', 'WORLD'];

/** Mission chip markers: launch and end dates (UTC noon), as in the real run's MISSIONS. */
const MARKERS: Record<string, readonly [string, string?]> = {
  '1': ['1967-01-27'],
  '4': ['1967-11-09'],
  '5': ['1968-01-22', '1968-01-23'],
  '6': ['1968-04-04'],
  '7': ['1968-10-11', '1968-10-22'],
  '8': ['1968-12-21', '1968-12-27'],
  '9': ['1969-03-03', '1969-03-13'],
  '10': ['1969-05-18', '1969-05-26'],
  '11': ['1969-07-16', 'END'],
};
const GEMINI = ['1964-04-08', '1966-11-15'] as const;

export interface MockRun {
  readonly events: readonly MockEvent[];
  readonly meta: {
    count: number;
    runMs: number;
    pageSize: number;
    missions: Record<string, { launch: number; end?: number }>;
    gemini: { first: number; last: number };
    titles: Record<string, string>;
  };
}

/** `n` placeholder events, about one every original day for the default. */
export function mockRun(n = 2_900): MockRun {
  const sched = constantSchedule(new Date(0));
  const o0 = Date.parse(ORIGINAL_START);
  const o1 = Date.parse(ORIGINAL_END);
  const offOf = (ms: number) => sched.toReal(new Date(ms)).getTime() - sched.runStart.getTime();
  const events: MockEvent[] = [];
  let prev = -Infinity;
  const lastOff = WEEK_MS - END_LEAD_MS;
  for (let i = 0; i < n; i++) {
    const t = o0 + Math.floor(((o1 - o0 - 86_400_000) * i) / n) + 17 * 3_600_000;
    let off = i === 0 ? FIRST_OFF : Math.max(offOf(t), prev + 5_000);
    if (i === n - 1) off = lastOff;
    if (off > lastOff) break;
    prev = off;
    const p = PRECISIONS[i % PRECISIONS.length]!;
    events.push({
      id: `placeholder-${String(i).padStart(5, '0')}`,
      t: new Date(t).toISOString().replace('.000Z', 'Z'),
      p: i === n - 1 ? 'day' : p,
      type: i === n - 1 ? 'MISSION' : TYPES[i % TYPES.length]!,
      feed: i === n - 1 ? 'Placeholder event: the last highlight of the run.' : `Placeholder event ${i}.`,
      tier: i === 0 ? 1 : i === n - 1 ? 2 : i % 15 === 0 ? 2 : 3,
      src: `placeholder p${(i % 300) + 1}`,
      off,
    });
  }
  const at = (date: string) => {
    if (date === 'END') return lastOff;
    const t = Date.parse(`${date}T18:00:00Z`);
    // The first event playing at or after the marker date.
    return events.find((e) => e.off >= offOf(t))!.off;
  };
  const missions: Record<string, { launch: number; end?: number }> = {};
  for (const [m, [l, e]] of Object.entries(MARKERS)) missions[m] = e === undefined ? { launch: at(l) } : { launch: at(l), end: at(e) };
  return {
    events,
    meta: {
      count: events.length,
      runMs: WEEK_MS,
      pageSize: 10,
      missions,
      gemini: { first: at(GEMINI[0]), last: at(GEMINI[1]) },
      titles: { placeholder: 'Placeholder Source (test data)' },
    },
  };
}
