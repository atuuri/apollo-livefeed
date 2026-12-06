// What the page holds and when it asks for more (the site's spec,
// "Live feed", "End of the week" and "Delivery").
//
// - The browser holds at most 40 played events (the feed) and 30 upcoming
//   ones (the buffer). Nothing is written to disk.
// - An upcoming event moves to the feed when its play time `at` comes.
// - The page asks for more only when the first event it does not hold
//   (`next`) plays within 2 minutes, and never while the tab is hidden.
// - "Show more" asks for 10 older events of this run, up to 40.
// - At Monday 00:00 UTC the feed is cleared, with all "Show more" history,
//   and the new run starts empty.
// - When the API stops answering because the platform's daily limit is
//   used up, the page plays on from its buffer and gives up only once it is
//   empty and a second call has confirmed the limit. Any other server error
//   is retried within seconds and never leads to the limit page.
//
// Time comes in as an argument (the corrected real time, UTC epoch ms), so
// all of this is testable without a browser.
import { constantSchedule } from '../engine/schedule';
import { Api, ApiError, type FeedEvent } from './api';

/** Feed page size: shown on joining, and added by each "Show more". */
export const PAGE = 10;
/** Most played events the page holds. */
export const MAX_PLAYED = 40;
/** Most upcoming events the page holds. */
export const MAX_UPCOMING = 30;
/** Ask for more when the first event not held plays within this time. */
export const LEAD_MS = 120_000;
/** A rollover is animated only if the page saw the boundary pass within this time. */
export const ROLLOVER_WINDOW_MS = 5_000;

export type Status = 'joining' | 'live' | 'offline' | 'capacity' | 'retrying';

export interface PlayerDeps {
  readonly api: Api;
  /** A Turnstile token for joining ('' where the check is off). */
  checkToken(): Promise<string>;
  /** The platform is over capacity and the buffer has run out. */
  onCapacityExhausted(): void;
  /** 0..1, for spreading requests (Math.random by default). */
  random?(): number;
}

export interface TickResult {
  /** Events that started playing in this tick, oldest first. */
  readonly added: readonly FeedEvent[];
  /** The week ended while the page was watching: play the rollover. */
  readonly rollover: boolean;
  /** The run changed without a rollover (arrived or returned after the boundary). */
  readonly newRun: boolean;
}

const backoff = (n: number, first: number, max: number): number => Math.min(max, first * 2 ** Math.max(0, n));

export class Player {
  runStart: number;
  runEnd: number;
  /** Played events of this run, oldest first; at most `visible`. */
  played: FeedEvent[] = [];
  /** Events not yet played, by play time; at most MAX_UPCOMING. */
  upcoming: FeedEvent[] = [];
  /** When the first event not held plays; null before joining. */
  next: number | null = null;
  /** How many feed items are shown: 10, 20, 30 or 40. */
  visible = PAGE;
  /** The oldest played event held is the first of the run, so "Show more" has nothing to add. */
  haveRunStart = true;
  status: Status = 'joining';
  /** Bumped on every change the view must show. */
  version = 0;

  private busy = false;
  private moreBusy = false;
  private retryAt = 0;
  private failures = 0;
  private joined = false;
  private capacityGivenUp = false;
  /** Calls in a row that the platform's daily limit refused. */
  private capacityHits = 0;
  private readonly random: () => number;

  constructor(
    private readonly d: PlayerDeps,
    now: number,
  ) {
    const s = constantSchedule(new Date(now));
    this.runStart = s.runStart.getTime();
    this.runEnd = s.runEnd.getTime();
    this.random = d.random ?? Math.random;
  }

  /** Play time of the newest event held, played or upcoming. */
  private lastKnownAt(): number {
    return this.upcoming.at(-1)?.at ?? this.played.at(-1)?.at ?? -Infinity;
  }

  /** "Show more" can add something. */
  get canShowMore(): boolean {
    return this.joined && this.played.length > 0 && this.played.length < MAX_PLAYED && !this.haveRunStart;
  }

  /** Lets a waiting retry go now (the browser is back online, the tab is visible again). */
  retrySoon(): void {
    this.retryAt = 0;
  }

  /** Advance to `now`: start new runs, play due events, ask for more if needed. */
  tick(now: number): TickResult {
    let rollover = false;
    let newRun = false;
    if (now >= this.runEnd || now < this.runStart) {
      rollover = now >= this.runEnd && now - this.runEnd < ROLLOVER_WINDOW_MS;
      newRun = !rollover;
      const s = constantSchedule(new Date(now));
      this.runStart = s.runStart.getTime();
      this.runEnd = s.runEnd.getTime();
      this.played = [];
      this.visible = PAGE;
      this.haveRunStart = true;
      this.upcoming = this.upcoming.filter((e) => e.at >= this.runStart);
      this.version++;
    }
    const added: FeedEvent[] = [];
    while (this.upcoming.length && this.upcoming[0]!.at <= now) {
      const e = this.upcoming.shift()!;
      if (e.at < this.runStart) continue;
      this.played.push(e);
      added.push(e);
    }
    if (added.length) {
      this.trim();
      this.version++;
    }
    this.maybeFetch(now);
    if (this.status === 'capacity' && this.capacityHits >= 2 && !this.upcoming.length && (this.next === null || this.next <= now) && !this.capacityGivenUp) {
      this.capacityGivenUp = true;
      this.d.onCapacityExhausted();
    }
    return { added, rollover, newRun };
  }

  private trim(): void {
    while (this.played.length > this.visible) {
      this.played.shift();
      this.haveRunStart = false;
    }
  }

  private maybeFetch(now: number): void {
    if (this.busy || now < this.retryAt) return;
    // A session kept from an earlier page load goes straight to the feed: no
    // Turnstile check, so the latest events show at once. If the Worker no
    // longer accepts it (401), the session is dropped and the page joins.
    if (!this.d.api.hasSession) {
      void this.run(now, () => this.join());
      return;
    }
    const room = MAX_UPCOMING - this.upcoming.length;
    // Spread requests over the last 30 s of the lead, so viewers do not all ask at once.
    const lead = LEAD_MS - 30_000 * this.random();
    if (room > 0 && (this.next === null || this.next - now <= lead)) {
      void this.run(now, () => this.feed(room));
    }
  }

  private async run(now: number, job: () => Promise<void>): Promise<void> {
    this.busy = true;
    try {
      await job();
      this.failures = 0;
      this.capacityHits = 0;
      this.retryAt = 0;
      if (this.status !== 'live') {
        this.status = 'live';
        this.version++;
      }
    } catch (e) {
      this.fail(now, e);
    } finally {
      this.busy = false;
    }
  }

  private fail(now: number, e: unknown): void {
    const kind = e instanceof ApiError ? e.kind : 'network';
    const n = this.failures++;
    let status: Status = 'retrying';
    let wait: number;
    this.capacityHits = kind === 'capacity' ? this.capacityHits + 1 : 0;
    switch (kind) {
      case 'network':
        status = 'offline';
        wait = backoff(n, 5_000, 60_000);
        break;
      case 'capacity':
        // One refusal is checked again soon before it counts as the daily limit.
        status = 'capacity';
        wait = this.capacityHits === 1 ? 5_000 : backoff(this.capacityHits - 2, 60_000, 15 * 60_000);
        break;
      case 'server':
        // A passing server error (a failed or slow Worker run): try again soon.
        wait = backoff(n, 2_000, 5 * 60_000);
        break;
      case 'limited':
        wait = 60_000;
        break;
      case 'session':
        this.joined = false;
        wait = n === 0 ? 0 : backoff(n, 5_000, 5 * 60_000);
        break;
      case 'check':
        // The Turnstile check failed: try again quietly (screen mode never asks anyone).
        // The first retry comes quickly, since a first attempt can fail for no lasting reason.
        this.joined = false;
        wait = n === 0 ? 1_000 : backoff(n - 1, 10_000, 5 * 60_000);
        break;
      default:
        wait = backoff(n, 60_000, 15 * 60_000);
    }
    this.retryAt = now + wait;
    if (this.status !== status) {
      this.status = status;
      this.version++;
    }
  }

  private async join(): Promise<void> {
    this.status = 'joining';
    const token = await this.d.checkToken().catch(() => {
      throw new ApiError('check', 0, 'turnstile');
    });
    const r = await this.d.api.join(token);
    this.joined = true;
    this.merge([...r.played, ...r.upcoming], r.next, r.now, true);
  }

  private async feed(room: number): Promise<void> {
    // With nothing held, ask from the run start: the Worker then sends the latest 10 played.
    const since = Number.isFinite(this.lastKnownAt()) ? this.lastKnownAt() : this.runStart - 1;
    const r = await this.d.api.feed(since, room);
    this.joined = true;
    this.merge(r.events, r.next, r.now, false);
  }

  /**
   * Take in events from the Worker. On joining, or when the page has fallen
   * behind (hidden tab, sleep) far enough that the Worker sent the latest
   * 10 played events rather than the ones right after what the page holds,
   * the feed is replaced with them, as on joining mid-run. Otherwise the
   * new events are queued and play in turn.
   */
  private merge(events: readonly FeedEvent[], next: number, serverNow: number, joining: boolean): void {
    const sorted = [...events].sort((a, b) => a.at - b.at);
    const known = this.lastKnownAt();
    const due = sorted.filter((e) => e.at <= serverNow && e.at >= this.runStart && e.at < this.runEnd);
    const overlaps = sorted.length > 0 && sorted[0]!.at <= known;
    const replace = joining || !Number.isFinite(known) || (!overlaps && due.length >= PAGE);
    if (replace) {
      this.played = due.slice(-PAGE);
      this.visible = PAGE;
      this.haveRunStart = due.length < PAGE;
      const after = this.played.at(-1)?.at ?? -Infinity;
      this.upcoming = sorted.filter((e) => e.at > after);
    } else {
      const fresh = sorted.filter((e) => e.at > known);
      this.upcoming.push(...fresh);
    }
    this.upcoming.sort((a, b) => a.at - b.at);
    if (this.upcoming.length > MAX_UPCOMING) {
      next = this.upcoming[MAX_UPCOMING]!.at;
      this.upcoming.length = MAX_UPCOMING;
    }
    this.next = Number.isFinite(next) ? next : null;
    this.capacityGivenUp = false;
    this.version++;
  }

  /** "Show more": 10 older events of this run, up to 40 in all. */
  async showMore(now: number): Promise<void> {
    if (!this.canShowMore || this.moreBusy) return;
    this.moreBusy = true;
    const oldest = this.played[0]!;
    const runStart = this.runStart;
    try {
      const r = await this.d.api.history(oldest.at);
      if (runStart !== this.runStart) return; // the run ended meanwhile
      const older = r.events.filter((e) => e.at < (this.played[0]?.at ?? Infinity) && e.at >= this.runStart).sort((a, b) => a.at - b.at);
      this.visible = Math.min(MAX_PLAYED, this.played.length + PAGE);
      this.played = [...older.slice(-PAGE), ...this.played];
      if (r.events.length < PAGE) this.haveRunStart = true;
      this.trim();
      this.version++;
    } catch (e) {
      this.fail(now, e);
    } finally {
      this.moreBusy = false;
    }
  }
}
