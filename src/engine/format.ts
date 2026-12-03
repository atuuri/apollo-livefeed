import { HOUSTON_TZ } from './constants.js';
import type { Precision } from './types.js';

type Part = Intl.DateTimeFormatPartTypes;

// Formatters are created once; the zone's historical offsets come from the
// IANA database built into the runtime. No offset is hard-coded here.
const FORMATS: Record<Precision, Intl.DateTimeFormat> = {
  second: new Intl.DateTimeFormat('en-US', {
    timeZone: HOUSTON_TZ,
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }),
  minute: new Intl.DateTimeFormat('en-US', {
    timeZone: HOUSTON_TZ,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }),
  hour: new Intl.DateTimeFormat('en-US', {
    timeZone: HOUSTON_TZ,
    hour: 'numeric',
    hour12: true,
  }),
  day: new Intl.DateTimeFormat('en-US', {
    timeZone: HOUSTON_TZ,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }),
  month: new Intl.DateTimeFormat('en-US', {
    timeZone: HOUSTON_TZ,
    month: 'long',
    year: 'numeric',
  }),
};

/**
 * Format an original instant in Houston time (IANA `America/Chicago`),
 * showing no more than the given precision.
 *
 * - `second` → `"3:17:40 PM"`
 * - `minute` → `"5:31 PM"`
 * - `hour`   → `"5 PM"`
 * - `day`    → `"27 January 1967"` (date only, never a clock time)
 * - `month`  → `"August 1968"`
 *
 * Time precisions return the time of day only; the caller shows the date
 * separately (with precision `day`). Output uses plain ASCII spaces, whatever
 * the runtime's ICU version.
 *
 * @param original Original instant (UTC).
 * @param precision Stored precision of the time.
 * @throws RangeError for an invalid date.
 */
export function formatHouston(original: Date, precision: Precision): string {
  if (Number.isNaN(original.getTime())) throw new RangeError('invalid date');
  const fmt = FORMATS[precision];
  if (!fmt) throw new RangeError(`unknown precision ${String(precision)}`);
  const parts = new Map<Part, string>();
  for (const p of fmt.formatToParts(original)) parts.set(p.type, p.value);
  const get = (t: Part): string => parts.get(t) ?? '';

  switch (precision) {
    case 'second':
      return `${get('hour')}:${get('minute')}:${get('second')} ${get('dayPeriod')}`;
    case 'minute':
      return `${get('hour')}:${get('minute')} ${get('dayPeriod')}`;
    case 'hour':
      return `${get('hour')} ${get('dayPeriod')}`;
    case 'day':
      return `${get('day')} ${get('month')} ${get('year')}`;
    case 'month':
      return `${get('month')} ${get('year')}`;
  }
}
