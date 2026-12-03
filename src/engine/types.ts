/** Precision of a stored time. Never display more precision than this. */
export type Precision = 'second' | 'minute' | 'hour' | 'day' | 'month';

/** Act number, 1 (the commitment) to 6 (Apollo 11 in real time). */
export type Act = 1 | 2 | 3 | 4 | 5 | 6;

/** Which of the two segments of a run a moment falls in. */
export type Segment = 'compressed' | 'realtime';

/** The scene attached to a tier 1 event. */
export interface EngineScene {
  /** Scene id, reported in {@link OriginalState.inSlowZone}. */
  readonly id: string;
  /** Original window [start, end) as ISO 8601 UTC strings. */
  readonly window: readonly [string, string];
  /**
   * Real duration of the slow zone in seconds, the same in every month.
   * Required for scenes in the compressed segment; ignored in the real-time
   * segment, where everything plays 1:1.
   */
  readonly realDurationSec?: number;
}

/**
 * The part of a script event the engine needs. Extra fields (feed text,
 * sources, status) are allowed and ignored.
 */
export interface EngineEvent {
  readonly id: string;
  /** Original time, ISO 8601 UTC (ending in `Z`). */
  readonly t: string;
  readonly precision: Precision;
  readonly tier?: 1 | 2 | 3;
  readonly scene?: EngineScene;
}

/** The events a timetable is built from. */
export interface EventIndex {
  readonly events: readonly EngineEvent[];
}

/** Tuning for {@link timetableFor}. */
export interface TimetableOptions {
  /** Flow weighting, 0 (time-faithful) to 1 (even flow). Default 0.5. */
  readonly alpha?: number;
  /** Maximum speed of any gap, original seconds per real second. Default 2000. */
  readonly maxSpeed?: number;
}

/** What the original timeline looks like at one real instant. */
export interface OriginalState {
  /** Original time, UTC, rounded to the millisecond. */
  readonly original: Date;
  /** Original seconds per real second at this instant. */
  readonly speed: number;
  readonly segment: Segment;
  readonly act: Act;
  /** Id of the scene whose slow zone this instant is in, or null. */
  readonly inSlowZone: string | null;
}

/**
 * One linear piece of a timetable. Real and original bounds are epoch
 * milliseconds; real bounds are whole milliseconds. A piece covers
 * [start, end) on both axes.
 */
export interface Piece {
  readonly realStartMs: number;
  readonly realEndMs: number;
  readonly originalStartMs: number;
  readonly originalEndMs: number;
  /** Original seconds per real second. */
  readonly speed: number;
  readonly segment: Segment;
  /** Scene id for a slow zone; null for a gap or the real-time segment. */
  readonly slowZone: string | null;
}

/** The mapping between real time and original time for one calendar month. */
export interface Timetable {
  /** Real calendar year. */
  readonly year: number;
  /** Real calendar month, 1–12. */
  readonly month: number;
  /** 00:00 UTC on the 1st of the month. */
  readonly runStart: Date;
  /** 00:00 UTC on the 1st of the next month. */
  readonly runEnd: Date;
  /** Every linear piece, in order, covering the run without gaps. */
  readonly pieces: readonly Piece[];
  /**
   * Original state at a real instant in [runStart, runEnd].
   * @throws RangeError outside the run.
   */
  toOriginal(real: Date): OriginalState;
  /**
   * Real instant at which an original instant plays; the inverse of
   * {@link Timetable.toOriginal}, rounded to the millisecond.
   * @throws RangeError outside [ORIGINAL_START, ORIGINAL_END].
   */
  toReal(original: Date): Date;
}
