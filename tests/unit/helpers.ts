// A Player wired to the placeholder API through a fake fetch, with a
// controllable clock. No network, no browser.
import { Api, type SessionStore } from '../../src/lib/api';
import { ServerClock } from '../../src/lib/clock';
import { Player } from '../../src/lib/player';
import { mockApi } from '../../mock/api';

export const RUN_START = Date.UTC(2026, 10, 30); // Monday 30 Nov 2026 00:00 UTC
export const WEEK = 7 * 86_400_000;

export interface Rig {
  player: Player;
  clock: ServerClock;
  calls: string[];
  /** Replace the server's answer for the next calls (null: back to the mock). */
  override: ((path: string) => Response | Promise<Response> | null) | null;
  now: number;
  exhausted: number;
  /** Tick at `now` and let the fake network answer. */
  step(now: number): Promise<ReturnType<Player['tick']>>;
}

export const flush = () => new Promise((r) => setTimeout(r, 0));

export function rig(start: number, store?: SessionStore, checkToken: () => Promise<string> = async () => ''): Rig {
  const api = mockApi();
  const r: Rig = {
    player: undefined as unknown as Player,
    clock: undefined as unknown as ServerClock,
    calls: [],
    override: null,
    now: start,
    exhausted: 0,
    async step(now) {
      r.now = now;
      const before = r.calls.length;
      const res = r.player.tick(now);
      await Promise.resolve();
      await Promise.resolve();
      if (r.calls.length !== before) {
        await flush();
        await flush();
      }
      return res;
    },
  };
  r.clock = new ServerClock(() => r.now);
  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'https://apollolivefeed.test');
    r.calls.push(url.pathname + url.search);
    const o = r.override?.(url.pathname);
    if (o) return o;
    const auth = new Headers(init?.headers).get('authorization') ?? '';
    const reply = api.handle(init?.method ?? 'GET', url, r.now, auth);
    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const client = new Api({ clock: r.clock, fetch: fakeFetch, ...(store ? { store } : {}) });
  r.player = new Player(
    { api: client, checkToken, onCapacityExhausted: () => void r.exhausted++, random: () => 0.5 },
    start,
  );
  return r;
}
