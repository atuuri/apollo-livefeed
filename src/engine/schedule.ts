/**
 * Constant-speed schedules: the whole original timeline, 25 May 1961 →
 * 25 July 1969, mapped linearly onto one real period. The first release
 * uses the week schedule. The monthly timetable with slow zones and the
 * real-time Apollo 11 segment ({@link timetableFor}) stays available for
 * a later release.
 *
 * Pure and deterministic: the caller passes in the real instant.
 *
 * @packageDocumentation
 */
import { ORIGINAL_END, ORIGINAL_START } from './constants.js';

/** The real period one full run fills. */
export type SchedulePeriod = 'week' | 'month';

/** The schedule of the first release. Change it here and nowhere else. */
export const DEFAULT_PERIOD: SchedulePeriod = 'week';

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
/** 1970-01-05 00:00 UTC, the first Monday of the Unix epoch. */
const FIRST_MONDAY_MS = 4 * DAY_MS;

/** A linear mapping between one real period and the original timeline. */
export interface Schedule {
  readonly period: SchedulePeriod;
  /** Week: Monday 00:00 UTC. Month: 00:00 UTC on the 1st. */
  readonly runStart: Date;
  /** Start of the next run. */
  readonly runEnd: Date;
  /** Original seconds per real second, the same for the whole run. */
  readonly speed: number;
  /**
   * Original instant at a real instant in [runStart, runEnd].
   * @throws RangeError outside the run.
   */
  toOriginal(real: Date): Date;
  /**
   * Real instant at which an original instant plays, rounded to the
   * millisecond.
   * @throws RangeError outside [ORIGINAL_START, ORIGINAL_END].
   */
  toReal(original: Date): Date;
}

/**
 * The constant-speed schedule of the run that contains `real`.
 * @throws RangeError if `real` is not a valid date.
 */
export function constantSchedule(real: Date, period: SchedulePeriod = DEFAULT_PERIOD): Schedule {
  const realMs = real.getTime();
  if (Number.isNaN(realMs)) throw new RangeError('real must be a valid date');

  let startMs: number;
  let endMs: number;
  if (period === 'week') {
    startMs = Math.floor((realMs - FIRST_MONDAY_MS) / WEEK_MS) * WEEK_MS + FIRST_MONDAY_MS;
    endMs = startMs + WEEK_MS;
  } else {
    const y = real.getUTCFullYear();
    const m = real.getUTCMonth();
    startMs = Date.UTC(y, m, 1);
    endMs = Date.UTC(y, m + 1, 1);
  }

  const o0 = Date.parse(ORIGINAL_START);
  const o1 = Date.parse(ORIGINAL_END);
  const speed = (o1 - o0) / (endMs - startMs);

  return {
    period,
    runStart: new Date(startMs),
    runEnd: new Date(endMs),
    speed,
    toOriginal(at: Date): Date {
      const t = at.getTime();
      if (!(t >= startMs && t <= endMs)) throw new RangeError('real instant is outside the run');
      return new Date(Math.round(o0 + (t - startMs) * speed));
    },
    toReal(original: Date): Date {
      const t = original.getTime();
      if (!(t >= o0 && t <= o1)) throw new RangeError('original instant is outside the timeline');
      return new Date(Math.round(startMs + (t - o0) / speed));
    },
  };
}
