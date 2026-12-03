/**
 * Fixed points of the original timeline. All values are UTC.
 *
 * @packageDocumentation
 */

/**
 * The original instant at which every monthly run begins: the start of
 * 25 May 1961 (UTC), the day of President Kennedy's address to Congress.
 *
 * Note: the 1961 chronology (aae-1961) gives the address as a
 * day-precision event ("May 25: ... President Kennedy reported to
 * Congress ..."), so no clock time is needed. Change it here and nowhere
 * else.
 */
export const ORIGINAL_START = '1961-05-25T00:00:00Z';

/** Start of the real-time segment: launch-day countdown, 16 July 1969 00:00 UTC. */
export const REALTIME_START = '1969-07-16T00:00:00Z';

/** End of every run: 25 July 1969 00:00 UTC, the midnight after recovery. */
export const ORIGINAL_END = '1969-07-25T00:00:00Z';

/** Length of the real-time segment at the end of every month: 9 days. */
export const REALTIME_DAYS = 9;

/** Default flow-weighting factor, to be tuned in the pacing pass. */
export const DEFAULT_ALPHA = 0.5;

/** Default speed cap for gaps between slow zones, in original seconds per real second. */
export const DEFAULT_MAX_SPEED = 2000;

/**
 * Start of each act in original time (UTC). Act 1 starts at
 * {@link ORIGINAL_START}; act 6 starts with the real-time segment.
 */
export const ACT_STARTS = {
  2: '1964-01-01T00:00:00Z',
  3: '1967-01-01T00:00:00Z',
  4: '1968-01-01T00:00:00Z',
  5: '1969-01-01T00:00:00Z',
  6: REALTIME_START,
} as const;

/** Display time zone for the original-timeline clock (IANA). */
export const HOUSTON_TZ = 'America/Chicago';
