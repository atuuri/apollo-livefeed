// Real time for the page: the device clock corrected by the server's clock
// (docs/web-app-spec.md, "Time" and "Delivery"). Every API response carries
// the server time in UTC epoch milliseconds; the offset is taken from the
// response with the shortest round trip. The Date header (whole seconds) is
// the fallback when a response has no ms time. All of it is UTC epoch time.

export interface ClockSample {
  /** Server time minus device time, ms. */
  readonly offset: number;
  /** How far off the offset can be, ms (half the round trip, plus rounding). */
  readonly error: number;
}

/** How many recent samples are kept; older ones may be stale after sleep or a clock change. */
export const KEEP_SAMPLES = 8;

export class ServerClock {
  private samples: ClockSample[] = [];
  private best: ClockSample;

  /**
   * @param device the device clock (Date.now by default)
   * @param initialOffset used until the first sample (the ?at= test option in development builds)
   */
  constructor(
    private readonly device: () => number = Date.now,
    initialOffset = 0,
  ) {
    this.best = { offset: initialOffset, error: Infinity };
  }

  /** Corrected real time, UTC epoch ms. */
  now(): number {
    return this.device() + this.best.offset;
  }

  /** Current offset and its error bound. */
  get sample(): ClockSample {
    return this.best;
  }

  /**
   * Record a response. `sent` and `received` are device times around the
   * request; `serverMs` is the response's ms server time, or else
   * `dateHeader` (whole seconds) is used.
   */
  observe(sent: number, received: number, serverMs: number | undefined, dateHeader?: string | null): void {
    const rtt = Math.max(0, received - sent);
    const mid = sent + rtt / 2;
    let s: ClockSample | undefined;
    if (typeof serverMs === 'number' && Number.isFinite(serverMs)) {
      s = { offset: serverMs - mid, error: rtt / 2 };
    } else if (dateHeader) {
      const d = Date.parse(dateHeader);
      // The header is truncated to the second: the true time is in [d, d + 1000).
      if (Number.isFinite(d)) s = { offset: d + 500 - mid, error: rtt / 2 + 500 };
    }
    if (!s) return;
    this.samples.push(s);
    if (this.samples.length > KEEP_SAMPLES) this.samples.shift();
    this.best = this.samples.reduce((a, b) => (b.error <= a.error ? b : a));
  }
}
