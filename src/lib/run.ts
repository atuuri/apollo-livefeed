// What the page shows about the run, as pure functions (docs/web-app-spec.md,
// section 5). Dates go through the engine's Houston formatter and never show
// more precision than stored.
import { formatHouston } from '../engine/format';
import { ORIGINAL_END, ORIGINAL_START, HOUSTON_TZ } from '../engine/constants';
import type { FeedEvent } from './api';

export const DAY_MS = 86_400_000;
export const WEEK_MS = 7 * DAY_MS;

/** meta/run.json: what the page needs about the run besides events. No event text. */
export interface RunMeta {
  readonly count: number;
  readonly runMs: number;
  readonly pageSize: number;
  /** Real offsets (ms after the run start) of each mission chip's launch and end events. */
  readonly missions: Readonly<Record<string, { readonly launch: number; readonly end?: number }>>;
  readonly gemini: { readonly first: number; readonly last: number };
  /** Source titles by source id. */
  readonly titles: Readonly<Record<string, string>>;
}

export function isRunMeta(v: unknown): v is RunMeta {
  const o = v as Record<string, unknown>;
  return (
    typeof o === 'object' &&
    o !== null &&
    typeof o['count'] === 'number' &&
    typeof o['missions'] === 'object' &&
    typeof o['gemini'] === 'object' &&
    typeof o['titles'] === 'object'
  );
}

/** Date line: a date only for day and month precision, else the date and the time at its precision. */
export function dateLine(e: Pick<FeedEvent, 't' | 'p'>): string {
  const d = new Date(e.t);
  if (e.p === 'day' || e.p === 'month') return formatHouston(d, e.p);
  return `${formatHouston(d, 'day')} · ${formatHouston(d, e.p)}`;
}

/** "Aeronautical and Astronautical Events of 1961, p12, 13 · other, p4". */
export function sourceLine(src: string, titles: Readonly<Record<string, string>>): string {
  if (!src) return '';
  return src
    .split('; ')
    .map((s) => {
      const id = s.split(' ')[0] ?? s;
      const title = titles[id];
      return (title ? title.replace(/\s*\(.*$/, '') : id) + ', ' + s.slice(id.length + 1);
    })
    .join(' · ');
}

/** Act names and first Houston dates (spec section 5, "Act"). */
export const ACTS: readonly { readonly name: string; readonly from: string }[] = [
  { name: 'The commitment', from: ORIGINAL_START.slice(0, 10) },
  { name: 'Learning to fly', from: '1964-01-01' },
  { name: 'Fire and recovery', from: '1967-01-01' },
  { name: 'The machines fly', from: '1968-01-01' },
  { name: 'Dress rehearsals', from: '1969-01-01' },
  { name: 'Apollo 11', from: '1969-07-16' },
];

const houstonIso = new Intl.DateTimeFormat('en-CA', { timeZone: HOUSTON_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Houston calendar date of an instant, "YYYY-MM-DD". */
export function houstonDate(ms: number): string {
  const parts = new Map(houstonIso.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`;
}

/** Act number 1..6 for an original instant, by Houston date. */
export function actAt(originalMs: number): number {
  const day = houstonDate(originalMs);
  let i = 0;
  while (i + 1 < ACTS.length && day >= ACTS[i + 1]!.from) i++;
  return i + 1;
}

export const actLabel = (n: number): string => `${n} · ${ACTS[n - 1]!.name.toUpperCase()}`;

/**
 * Act segments of the footer strip, as a share of the run. Acts start on
 * Houston dates, so the bounds are Houston midnights.
 */
export function actShares(): number[] {
  const o0 = Date.parse(ORIGINAL_START);
  const o1 = Date.parse(ORIGINAL_END);
  const starts = [o0, ...ACTS.slice(1).map((a) => houstonMidnight(a.from)), o1];
  return ACTS.map((_, i) => (starts[i + 1]! - starts[i]!) / (o1 - o0));
}

/** UTC instant of 00:00 Houston time on a date, from the IANA zone (no fixed offset). */
export function houstonMidnight(date: string): number {
  const guess = Date.parse(`${date}T00:00:00Z`);
  // Houston is 5 or 6 hours behind UTC in 1961-1969; find the first instant whose Houston date is `date`.
  for (let h = 0; h <= 8; h++) {
    const t = guess + h * 3_600_000;
    if (houstonDate(t) === date) return t;
  }
  throw new RangeError(`no Houston midnight for ${date}`);
}

export type ChipState = 'to-come' | 'in-flight' | 'flown';

/**
 * Mission chip state from how far the feed has played (ms after the run
 * start of the newest played event; -1 if none). Driven only by events
 * already played, so the header never runs ahead of the feed.
 */
export function chipState(m: { readonly launch: number; readonly end?: number }, playedThrough: number): ChipState {
  if (playedThrough < m.launch) return 'to-come';
  if (m.end !== undefined && playedThrough < m.end) return 'in-flight';
  return 'flown';
}

/** The era chip text. */
export function eraLabel(meta: RunMeta | null, playedThrough: number): string {
  if (meta) {
    for (const [m, v] of Object.entries(meta.missions)) {
      if (chipState(v, playedThrough) === 'in-flight') return `NOW: APOLLO ${m} IN FLIGHT`;
    }
    if (playedThrough >= meta.gemini.last) return 'NOW: PROJECT APOLLO';
    if (playedThrough >= meta.gemini.first) return 'NOW: PROJECT GEMINI';
  }
  return 'NOW: PROJECT MERCURY';
}

/** "3 DAYS 11 H", "11 H", "42 MIN": minutes only under an hour. */
export function fmtSpan(ms: number): string {
  const m = Math.max(0, Math.ceil(ms / 60_000));
  if (m < 60) return `${m} MIN`;
  const h = Math.floor(ms / 3_600_000);
  if (h < 24) return `${h} H`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? 'DAY' : 'DAYS'} ${h % 24} H`;
}
