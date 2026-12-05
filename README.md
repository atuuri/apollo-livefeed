# apollo-livefeed

Apollo 1 to 11 live feed in a week, every week.

The public web UI of **Apollo Live Feed** (apollolivefeed.com): the Apollo
program from Kennedy's challenge on 25 May 1961 to the Apollo 11 splashdown
on 24 July 1969, replayed as a live text feed. The whole run plays in one
week at one constant speed (about 426 times real time) and starts again
every Monday 00:00 UTC. Everyone sees the same moment.

> **The feed data is not included in this repository and is not licensed
> under its licence.** The feed lines, their selection and the timeline
> that places them in the weekly run are not part of this repository; the
> page receives a few events at a time from the site's API while it plays.
> The tests here use placeholder events only. The Apache-2.0 licence covers
> the code in this repository and nothing else.

## How it works

- **Static files only.** `npm run build` writes `dist/`: one HTML page,
  hashed scripts and styles, self-hosted fonts (IBM Plex Sans and Mono,
  Jost; SIL Open Font Licence) and a service worker. They are served as
  Cloudflare static assets; the one server in the viewing path is the
  site's Worker, which answers `/api/*`.
- **Events come only from the API**, around the current moment:
  `POST /api/join` (after a Cloudflare Turnstile check) gives the latest
  10 events played and up to 30 upcoming within 30 minutes;
  `GET /api/feed` tops the buffer up when the first event not held plays
  within 2 minutes; `GET /api/history` serves "Show more", 10 at a time,
  never more than 40 back. The page never holds more than 40 played and 30
  upcoming events, and never writes events to disk (`src/lib/player.ts`).
- **Session.** The session token from joining is kept in `localStorage`
  (`alf.session`, the token only) for a little under its 6 hours, so a
  reload or a return visit skips the Turnstile check and shows the feed
  with one `GET /api/feed`. A token the Worker refuses is dropped and the
  page joins again.
- **Time.** Every API response carries the server time in UTC epoch
  milliseconds; the page keeps the offset of the response with the
  shortest round trip, with the `Date` header as fallback
  (`src/lib/clock.ts`). The original timeline is shown in Houston time
  (IANA `America/Chicago`), never with more precision than an event's
  stored time; real-world times (the next run start) are shown in the
  viewer's own time zone.
- **The week schedule and the Houston formatter** in `src/engine/` are
  exact copies of the data repository's engine (see
  `src/engine/README.md`).
- **Offline:** the service worker caches the app shell only; `/api/*` is
  never cached.
- **Viewer reactions** with the `@user-reactions/widget` element (MIT):
  thumbs up/down on the event on the stage card (`feature="apollo-event"`,
  `subject` = the event id, no text box; `impressions="off"` returns
  with widget 0.4.0) and open
  feedback in the footer (`feature="apollo-service"`, one view counted per
  page load). Both post straight to the feedback service at
  `https://api.user-reactions.dev`, never to the Worker, and are hidden in
  screen mode. Without `VITE_REACTIONS_KEY` they are left out. Playback
  never depends on them.
- **Over capacity:** if the API stops answering because the platform's
  daily requests are used up, the page plays on from its buffer, then
  moves to `/over-capacity.html` (served by the Worker), which checks back
  every 15 minutes.

URL options:

- `?mode=screen` for TVs and lobby displays: no intro, no "Show more",
  four feed items, larger type, hidden cursor, a screen wake lock and a
  few-pixel shift every hour.
- `?at=<ISO instant>` starts the page at that real instant and runs on
  from there. **Development builds only** (`npm run build:dev`); it sends
  the page's clock to the API as `x-test-now`, which only the placeholder
  API and the Worker's local development mode honour. Production builds
  ignore it.

## Develop

```bash
npm ci
npm run build:dev    # dist/ with ?at= enabled
npm run mock         # http://localhost:8788: dist/ plus a placeholder API
npm run dev          # Vite on :5173, proxying /api and /meta to :8788 (or API_URL)
npm test             # Vitest unit tests, then Playwright against the mock
npm run soak -- --url http://localhost:8788 --hours 2   # screen-mode soak
```

`mock/` imitates the Worker's API over a placeholder run (`Placeholder
event N.`, source "placeholder") with the same shape as the real one:
first event about 2 minutes in, the last highlight 60 seconds before the
week ends, events at least 5 seconds apart.

Build settings (environment variables at build time):

| Variable | Use |
| --- | --- |
| `VITE_TURNSTILE_SITEKEY` | Turnstile site key. Empty: no check (local Worker with `TURNSTILE_OFF`). Cloudflare's test key `1x00000000000000000000AA` always passes. |
| `VITE_CF_BEACON_TOKEN` | Cloudflare Web Analytics token, if the beacon is not injected by the zone. Empty: no beacon. |
| `VITE_REACTIONS_KEY` | Public project key of the site's project in the feedback service (user-reactions.dev), set in `.env.production` and `.env.development`. Empty: no reactions shown. |
| `VITE_REACTIONS_ENDPOINT` | Feedback service base URL. Default `https://api.user-reactions.dev`. |
| `VITE_REACTIONS_FEATURE_PREFIX` | Put in front of the two feedback feature names (`apollo-event`, `apollo-service`). The preview deploy sets `preview-`, so its feedback is kept apart from production's. Empty in production. |

## Run the whole site

The data and the Worker live in the private data repository. Clone both
side by side and run the Worker's local development mode, which builds the
data, takes the UI from `../apollo-livefeed/dist` and serves both on one
origin (http://localhost:8787, or the forwarded port in GitHub Codespaces).
See the Worker's README there.

## Tests

- `tests/unit/`: the player (joining, the 40 + 30 cap, when it asks for
  more, Show more, the end of the week, falling behind, over capacity,
  expired sessions, offline), the clock sync, date lines and Houston time
  across CST and CDT in 1961-1969, acts by Houston date, header chips.
- `tests/e2e/`: the prototype's reference checks against the placeholder
  API, the first and last minute of a week and the rollover, an act
  change, screen mode, the five viewports (390×844, 844×390, 820×1180,
  1440×900, screen mode 1920×1080), the offline shell, the over-capacity
  page, and a check that `dist/` holds no event data.

## Licence

Code: Apache-2.0 (see `LICENSE`). Fonts: SIL Open Font Licence, from the
`@fontsource` packages. No NASA insignia, logos or patches are used. Feed
data: not included, not licensed.
