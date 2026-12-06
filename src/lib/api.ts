// The client side of the apollo-live-feed Worker's API (the site's spec,
// "Delivery"). The Worker is the only source of events: this file never
// sees more than the Worker hands out around the current moment.
//
//   POST /api/join     {turnstile} -> {now, runStart, token, played, upcoming, next}
//   GET  /api/feed     ?since=&room= -> {now, events, next, token?}
//   GET  /api/history  ?before=      -> {now, events, token?}
//
// Every response carries the server time in ms, which feeds the clock.
import type { Precision } from '../engine/types';
import type { ServerClock } from './clock';

/** An event as the Worker sends it. `at` is when it plays, UTC epoch ms. */
export interface FeedEvent {
  readonly id: string;
  /** Stored time, UTC. */
  readonly t: string;
  readonly p: Precision;
  readonly type: string;
  readonly feed: string;
  readonly tier: number;
  /** "source-id p12, 13; other p4". */
  readonly src: string;
  readonly at: number;
}

export interface JoinReply {
  readonly now: number;
  readonly runStart: number;
  readonly token: string;
  readonly played: readonly FeedEvent[];
  readonly upcoming: readonly FeedEvent[];
  readonly next: number;
}

export interface FeedReply {
  readonly now: number;
  readonly events: readonly FeedEvent[];
  readonly next: number;
  readonly token?: string;
}

export interface HistoryReply {
  readonly now: number;
  readonly events: readonly FeedEvent[];
  readonly token?: string;
}

/**
 * Why a call failed:
 * - `network`: no answer at all (offline, DNS, reset)
 * - `capacity`: the platform refused the call without running the Worker,
 *   as when the Free plan's daily requests are used up (a non-JSON 429 or 5xx)
 * - `limited`: the Worker's own rate limit (JSON 429)
 * - `session`: the session token is missing or expired (401): join again
 * - `check`: the Turnstile check failed (403 "check failed")
 * - `refused`: any other refusal (403 origin check, 400, 404)
 */
/**
 * 'capacity' is only the platform's daily request limit (its own 429 page,
 * not the Worker's JSON). Any other server error is 'server': it says nothing
 * about the daily limit and is retried soon.
 */
export type ApiFailure = 'network' | 'capacity' | 'server' | 'limited' | 'session' | 'check' | 'refused';

export class ApiError extends Error {
  constructor(
    readonly kind: ApiFailure,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiOptions {
  /** Base URL of the site; empty for same-origin. */
  readonly base?: string;
  readonly clock: ServerClock;
  /** Development builds only: send the page's clock as x-test-now. */
  readonly testClock?: boolean;
  readonly fetch?: typeof fetch;
  /**
   * Where the session token is kept between page loads, so a reload or a
   * return visit within the token's life needs no new Turnstile check and
   * shows the feed at once. Only the token is kept, never events.
   */
  readonly store?: SessionStore;
}

export interface SessionStore {
  get(): string | null;
  set(value: string | null): void;
}

/** A kept token is trusted for a little less than the Worker's 6 hours. */
export const SESSION_KEEP_MS = 5.75 * 3_600_000;

const isEvent = (e: unknown): e is FeedEvent => {
  const o = e as Record<string, unknown>;
  return (
    typeof o === 'object' &&
    o !== null &&
    typeof o['id'] === 'string' &&
    typeof o['t'] === 'string' &&
    typeof o['p'] === 'string' &&
    typeof o['type'] === 'string' &&
    typeof o['feed'] === 'string' &&
    typeof o['tier'] === 'number' &&
    typeof o['src'] === 'string' &&
    typeof o['at'] === 'number'
  );
};

function events(v: unknown): FeedEvent[] {
  if (!Array.isArray(v)) throw new ApiError('refused', 200, 'bad events');
  return v.filter(isEvent);
}

export class Api {
  private current = '';
  private readonly base: string;
  private readonly doFetch: typeof fetch;

  constructor(private readonly o: ApiOptions) {
    this.base = o.base ?? '';
    this.doFetch = o.fetch ?? ((...a) => fetch(...a));
    this.current = this.restore();
  }

  private get token(): string {
    return this.current;
  }

  /** Every change of the token, a renewal included, is written to the store. */
  private set token(value: string) {
    if (value === this.current) return;
    this.current = value;
    try {
      this.o.store?.set(value ? JSON.stringify({ t: value, at: Date.now() }) : null);
    } catch {
      /* storage blocked: the session lasts for this page load only */
    }
  }

  private restore(): string {
    try {
      const kept = JSON.parse(this.o.store?.get() ?? 'null') as { t?: unknown; at?: unknown } | null;
      if (!kept || typeof kept.t !== 'string' || typeof kept.at !== 'number') return '';
      const age = Date.now() - kept.at;
      return age >= 0 && age < SESSION_KEEP_MS ? kept.t : '';
    } catch {
      return '';
    }
  }

  get hasSession(): boolean {
    return this.token !== '';
  }

  dropSession(): void {
    this.token = '';
  }

  private async call(path: string, init: RequestInit): Promise<Record<string, unknown>> {
    const headers = new Headers(init.headers);
    headers.set('accept', 'application/json');
    if (this.token && !path.startsWith('/api/join')) headers.set('authorization', `Bearer ${this.token}`);
    if (this.o.testClock) headers.set('x-test-now', String(Math.round(this.o.clock.now())));
    const sent = Date.now();
    let res: Response;
    try {
      res = await this.doFetch(this.base + path, { ...init, headers, credentials: 'same-origin', cache: 'no-store' });
    } catch (e) {
      throw new ApiError('network', 0, e instanceof Error ? e.message : 'network error');
    }
    const received = Date.now();
    const isJson = (res.headers.get('content-type') ?? '').includes('application/json');
    let body: Record<string, unknown> | null = null;
    if (isJson) {
      try {
        body = (await res.json()) as Record<string, unknown>;
      } catch {
        body = null;
      }
    }
    const serverMs = body && typeof body['now'] === 'number' ? body['now'] : undefined;
    this.o.clock.observe(sent, received, serverMs, res.headers.get('date'));
    if (!res.ok || !body) {
      const msg = body && typeof body['error'] === 'string' ? body['error'] : `HTTP ${res.status}`;
      if (!body) {
        // Not the Worker talking: a platform error page or a cut connection.
        throw new ApiError(res.status === 429 ? 'capacity' : res.status >= 500 ? 'server' : 'refused', res.status, msg);
      }
      if (res.status === 429) throw new ApiError('limited', 429, msg);
      if (res.status === 401) {
        this.token = '';
        throw new ApiError('session', 401, msg);
      }
      if (res.status === 403 && msg === 'check failed') throw new ApiError('check', 403, msg);
      if (res.status >= 500) throw new ApiError('server', res.status, msg);
      throw new ApiError('refused', res.status, msg);
    }
    if (typeof body['token'] === 'string' && body['token']) this.token = body['token'];
    return body;
  }

  async join(turnstile: string): Promise<JoinReply> {
    const b = await this.call('/api/join', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ turnstile }),
    });
    return {
      now: Number(b['now']),
      runStart: Number(b['runStart']),
      token: String(b['token'] ?? ''),
      played: events(b['played']),
      upcoming: events(b['upcoming']),
      next: Number(b['next']),
    };
  }

  async feed(since: number, room: number): Promise<FeedReply> {
    const b = await this.call(`/api/feed?since=${Math.floor(since)}&room=${Math.max(0, Math.floor(room))}`, { method: 'GET' });
    return { now: Number(b['now']), events: events(b['events']), next: Number(b['next']) };
  }

  async history(before: number): Promise<HistoryReply> {
    const b = await this.call(`/api/history?before=${Math.floor(before)}`, { method: 'GET' });
    return { now: Number(b['now']), events: events(b['events']) };
  }
}
