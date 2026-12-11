// Apollo Live Feed: the page. The whole run, 25 May 1961 to 24 July 1969,
// in one week at constant speed, starting again every Monday 00:00 UTC
// (the site's spec, kept with the data and not in this repository). The clock is the engine's
// constantSchedule; events come only from the Worker, a few at a time
// around the current moment (src/lib/player.ts). Dates show each event's
// stored precision through the engine's Houston formatter.
import '@fontsource/jost/latin-500.css';
import '@fontsource/jost/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './style.css';
// Viewer reactions (spec section 6, "Viewer reactions"): thumbs on the stage
// card and on every feed line, open feedback in the footer beside the About and
// Terms links, posted straight to the feedback service (api.user-reactions.dev),
// never to the Worker. The widget is loaded only after its attributes are set
// (see the end of this file).
const REACTIONS_KEY: string = import.meta.env.VITE_REACTIONS_KEY ?? '';
const REACTIONS_ENDPOINT: string = import.meta.env.VITE_REACTIONS_ENDPOINT || 'https://api.user-reactions.dev';
// Put in front of both feature names, so feedback from the preview site ("preview-") is kept apart from production's.
const REACTIONS_FEATURE_PREFIX: string = import.meta.env.VITE_REACTIONS_FEATURE_PREFIX ?? '';
// The release this build belongs to (set by the deploy workflow), sent with
// every rating, feedback text and view as meta.release so feedback and views
// can be told apart by release (views carry meta from widget 0.5.0). Empty in
// local builds: then no release is sent.
const RELEASE: string = import.meta.env.VITE_RELEASE ?? '';
// Sent as meta with every rating and view, so ratings and views from the stage
// card (placement "highlight") and from feed lines (placement "feed") can be told apart.
const reactionMeta = (placement?: 'highlight' | 'feed'): string =>
  JSON.stringify({ ...(placement ? { placement } : {}), ...(RELEASE ? { release: RELEASE } : {}) });

import { constantSchedule } from './engine/schedule';
import { formatHouston } from './engine/format';
import { Api, type FeedEvent } from './lib/api';
import { ServerClock } from './lib/clock';
import { Player, type Status } from './lib/player';
import { ACTS, actAt, actLabel, actShares, chipState, dateLine, eraLabel, fmtSpan, isRunMeta, sourceLine, WEEK_MS, type RunMeta } from './lib/run';
import { preloadTurnstile, turnstileToken } from './lib/turnstile';

declare const __TEST_CLOCK__: boolean;
declare const __SERVICE_WORKER__: boolean;

const SITE_KEY: string = import.meta.env.VITE_TURNSTILE_SITEKEY ?? '';
const $ = (id: string) => document.getElementById(id) as HTMLElement;

const params = new URLSearchParams(location.search);
const screenMode = params.get('mode') === 'screen';
if (screenMode) document.body.classList.add('screen');

// ?at=<ISO instant> starts the page at that real instant and runs on from
// there. Development builds only: production ignores it.
const atParam = __TEST_CLOCK__ ? Date.parse(params.get('at') ?? '') : NaN;
const clock = new ServerClock(Date.now, Number.isNaN(atParam) ? 0 : atParam - Date.now());
// The session token is kept for reloads and return visits (never events).
const SESSION_KEY = 'alf.session';
const api = new Api({
  clock,
  testClock: __TEST_CLOCK__,
  store: {
    get: () => localStorage.getItem(SESSION_KEY),
    set: (v) => (v === null ? localStorage.removeItem(SESSION_KEY) : localStorage.setItem(SESSION_KEY, v)),
  },
});
if (!api.hasSession) preloadTurnstile(SITE_KEY);
const loadedAt = performance.now();

let meta: RunMeta | null = null;
const player = new Player(
  {
    api,
    checkToken: async () => {
      const from = performance.now();
      const token = await turnstileToken(SITE_KEY, $('check'));
      // One line in the console, for telling a slow check from a slow network.
      console.info(`Turnstile check: started ${Math.round(from - loadedAt)} ms after load, took ${Math.round(performance.now() - from)} ms`);
      return token;
    },
    onCapacityExhausted: () => location.assign('/over-capacity.html' + location.search),
  },
  clock.now(),
);

// ---- Formatters ----------------------------------------------------------
const localFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const localWeekly = new Intl.DateTimeFormat(undefined, { weekday: 'long', hour: '2-digit', minute: '2-digit' });
const utcWeekly = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', hour: '2-digit', minute: '2-digit' });
const weekdayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', weekday: 'long' });

const setText = (el: HTMLElement, s: string): void => {
  if (el.textContent !== s) el.textContent = s;
};

// ---- Feed ----------------------------------------------------------------
const items = new Map<number, HTMLLIElement>();
let newestAt = -1;

function makeItem(e: FeedEvent): HTMLLIElement {
  const li = document.createElement('li');
  li.className = (e.tier <= 2 ? 'hl' : '') + (e.tier === 1 ? ' t1' : '');
  const h = document.createElement('div');
  h.className = 'h';
  const d = document.createElement('span');
  d.className = 'd';
  d.textContent = dateLine(e);
  const l = document.createElement('span');
  l.className = 'lbl ' + e.type;
  l.textContent = e.type;
  h.append(d, l);
  const p = document.createElement('p');
  p.textContent = e.feed;
  const s = document.createElement('div');
  s.className = 's';
  s.dataset['src'] = e.src;
  s.textContent = sourceLine(e.src, meta?.titles ?? {});
  if (!REACTIONS_KEY) {
    li.append(h, p, s);
    return li;
  }
  // Thumbs on every line, rating that event by its id, like the stage card's.
  // Attributes are set before the element joins the page, where it reads them.
  const r = document.createElement('user-reactions');
  for (const [k, v] of Object.entries({
    type: 'thumbs',
    feature: REACTIONS_FEATURE_PREFIX + 'apollo-event',
    subject: e.id,
    question: '',
    comment: 'off',
    thanks: 'Thanks',
    'project-key': REACTIONS_KEY,
    endpoint: REACTIONS_ENDPOINT,
    meta: reactionMeta('feed'),
  })) r.setAttribute(k, v);
  const f = document.createElement('div');
  f.className = 'f';
  f.append(s, r);
  li.append(h, p, f);
  return li;
}

function renderFeed(): void {
  const want = player.played.slice(-player.visible).reverse();
  const keep = new Set(want.map((e) => e.at));
  for (const [at, li] of items) if (!keep.has(at)) items.delete(at);
  const nodes = want.map((e) => {
    let li = items.get(e.at);
    if (!li) {
      li = makeItem(e);
      items.set(e.at, li);
    }
    return li;
  });
  const list = $('feed');
  const same = nodes.length === list.children.length && nodes.every((n, i) => list.children[i] === n);
  if (!same) list.replaceChildren(...nodes);
  const top = want[0];
  if (top && top.at !== newestAt) {
    list.querySelector('.new')?.classList.remove('new');
    nodes[0]!.classList.add('new');
    newestAt = top.at;
  }
  ($('more') as HTMLButtonElement).hidden = screenMode || !player.canShowMore;
}

// ---- Card ----------------------------------------------------------------
let cardKey = '';
function setCard(key: string, date: string, type: string, text: string, src: string, eventId = ''): void {
  if (key === cardKey) return;
  cardKey = key;
  // Thumbs only on the event shown now. A new subject makes the widget a new
  // instance (new id, nothing selected). The id is the event's stable id,
  // which viewers already receive; nothing else about the event is sent.
  const r = $('cardReact');
  r.hidden = !eventId || !REACTIONS_KEY;
  if (eventId) r.setAttribute('subject', eventId);
  setText($('cardDate'), date);
  const ct = $('cardType');
  setText(ct, type);
  ct.className = 'lbl ' + type;
  setText($('cardText'), text);
  setText($('cardSrc'), src);
  const card = $('card');
  card.classList.add('fade');
  requestAnimationFrame(() => card.classList.remove('fade'));
}

function renderCard(): void {
  if (rolling) {
    setCard('end', 'END OF RUN', '', 'The run is complete. It starts again now, from 25 May 1961.', '');
    return;
  }
  const e = player.played.at(-1);
  if (e) setCard(`e${e.at}`, dateLine(e), e.type, e.feed, 'Source: ' + sourceLine(e.src, meta?.titles ?? {}), e.id);
  else if (player.next === null) setCard('joining', 'JOINING LIVE', '', '', '');
  else setCard('start', 'THE RUN BEGINS', '', '25 May 1961 to 24 July 1969, in one week.', '');
}

// ---- Announcements: at most one every 10 seconds ---------------------------
let lastAnnounce = -Infinity;
function announce(e: FeedEvent): void {
  const t = performance.now();
  if (t - lastAnnounce < 10_000) return;
  lastAnnounce = t;
  $('announce').textContent = `${dateLine(e)}. ${e.feed}`;
}

// ---- Header ----------------------------------------------------------------
function renderChips(): void {
  const last = player.played.at(-1);
  const through = last ? last.at - player.runStart : -1;
  document.querySelectorAll<HTMLElement>('.chips .m').forEach((el) => {
    const m = el.dataset['m']!;
    const mission = meta?.missions[m];
    const state = mission ? chipState(mission, through) : 'to-come';
    const cls = 'm' + (state === 'in-flight' ? ' live' : state === 'flown' ? ' done' : '');
    if (el.className !== cls) el.className = cls;
    const label = `Apollo ${m}: ${state === 'in-flight' ? 'in flight' : state === 'flown' ? (m === '1' ? 'past' : 'flown') : 'to come'}`;
    if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
  });
  setText($('era'), eraLabel(meta, through));
}

// ---- Footer strip ----------------------------------------------------------
const segs: HTMLElement[] = [];
(() => {
  const strip = $('strip');
  const shares = actShares();
  ACTS.forEach((a, i) => {
    const seg = document.createElement('div');
    seg.className = 'seg';
    seg.setAttribute('role', 'listitem');
    seg.setAttribute('aria-label', `Act ${i + 1}: ${a.name}`);
    seg.title = `${i + 1} · ${a.name}`;
    seg.style.flex = String(shares[i]);
    const s = document.createElement('span');
    s.textContent = actLabel(i + 1);
    s.setAttribute('aria-hidden', 'true');
    seg.append(s);
    strip.insertBefore(seg, $('now'));
    segs.push(seg);
  });
})();

function weekly(ms: number): string {
  return `${localWeekly.format(new Date(ms))} your time (${utcWeekly.format(new Date(ms))} UTC)`;
}

// ---- End of the week ---------------------------------------------------------
// At Monday 00:00 UTC: the card says the run is complete, the feed fades
// out and is cleared, the date counts back from 1969 to 1961, and the new
// run starts on an empty feed. About six seconds.
const ROLL_MS = 6_000;
let rolling = false;
let rollStart = 0;

// ---- Frame -----------------------------------------------------------------
let seenVersion = -1;
let lastStatus: Status | null = null;

const STATUS_TEXT: Record<Status, string> = {
  joining: 'CONNECTING',
  live: '',
  offline: 'OFFLINE · RECONNECTING',
  retrying: 'RECONNECTING',
  capacity: 'PLAYING FROM BUFFER',
};

function frame(): void {
  const now = clock.now();
  const r = player.tick(now);
  if (r.rollover) {
    rolling = true;
    rollStart = performance.now();
    document.body.classList.add('rolling');
  }
  if (r.added.length && !rolling) announce(r.added.at(-1)!);
  // Until the first answer from the API, the feed says that it is loading.
  const loading = player.next === null;
  if ($('loading').hidden === loading) $('loading').hidden = !loading;

  let k = 1;
  if (rolling) {
    k = Math.min(1, (performance.now() - rollStart) / ROLL_MS);
    const year = Math.round(1969 - 8 * Math.min(1, Math.max(0, (k - 0.25) / 0.6)));
    setText($('date'), k < 0.25 ? 'END OF RUN' : String(year));
    setText($('time'), '—');
    if (k >= 1) {
      rolling = false;
      document.body.classList.remove('rolling');
      seenVersion = -1;
    }
  }
  // The feed fades for the first quarter of the rollover before it is cleared.
  if (player.version !== seenVersion && (!rolling || k >= 0.25)) {
    seenVersion = player.version;
    renderFeed();
  }
  renderCard();

  if (!rolling) {
    const s = constantSchedule(new Date(now));
    const d = s.toOriginal(new Date(now));
    setText($('date'), weekdayFmt.format(d) + ' ' + formatHouston(d, 'day'));
    setText($('time'), formatHouston(d, 'minute'));
    setText($('introNow'), (formatHouston(d, 'day') + ', ' + formatHouston(d, 'minute') + ' Houston').toUpperCase());
    const act = actAt(d.getTime());
    setText($('act'), actLabel(act));
    segs.forEach((seg, i) => seg.classList.toggle('cur', i === act - 1));
    renderChips();
  }
  setText($('local'), localFmt.format(new Date(now)));
  $('now').style.left = `calc(${(((now - player.runStart) / WEEK_MS) * 100).toFixed(3)}% - 1px)`;
  setText($('progress'), `THE RUN STARTS AGAIN IN ${fmtSpan(player.runEnd - now)}`);
  setText($('nextRun'), `${localFmt.format(new Date(player.runEnd))} your time`);
  const w = weekly(player.runEnd);
  setText($('every'), w);
  setText($('introStart'), w);
  if (player.status !== lastStatus) {
    lastStatus = player.status;
    setText($('status'), STATUS_TEXT[player.status]);
  }
  requestAnimationFrame(frame);
}

// ---- Run facts (no event text) -------------------------------------------------
async function loadMeta(attempt = 0): Promise<void> {
  try {
    const r = await fetch('/meta/run.json', { cache: 'no-cache' });
    const v: unknown = await r.json();
    if (!isRunMeta(v)) throw new Error('bad run.json');
    meta = v;
    setText($('introCount'), v.count.toLocaleString('en-US'));
    // Source titles are now known.
    document.querySelectorAll<HTMLElement>('#feed .s').forEach((el) => (el.textContent = sourceLine(el.dataset['src'] ?? '', v.titles)));
    cardKey = '';
  } catch {
    setTimeout(() => void loadMeta(attempt + 1), Math.min(300_000, 5_000 * 2 ** attempt));
  }
}

// ---- Intro -------------------------------------------------------------------
const intro = $('intro') as HTMLDialogElement;
function closeIntro(): void {
  if (intro.open) intro.close();
}
$('start').addEventListener('click', closeIntro);
intro.addEventListener('cancel', (ev) => {
  ev.preventDefault();
  closeIntro();
});
// On every visit, so that a viewer who closed it without reading meets it again.
if (!screenMode) intro.showModal();

$('more').addEventListener('click', () => {
  void player.showMore(clock.now()).then(() => {
    seenVersion = -1;
  });
});

// ---- Visibility, network, screen mode ----------------------------------------------
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    player.retrySoon();
    if (screenMode) void keepAwake();
  }
});
window.addEventListener('online', () => player.retrySoon());

async function keepAwake(): Promise<void> {
  try {
    await (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<unknown> } }).wakeLock?.request('screen');
  } catch {
    /* not allowed or not supported */
  }
}

if (screenMode) {
  void keepAwake();
  // Move the whole page by a few pixels every hour, against burn-in.
  const shifts = [
    [0, 0],
    [3, 2],
    [-2, 3],
    [2, -3],
    [-3, -2],
  ] as const;
  let n = 0;
  setInterval(() => {
    n = (n + 1) % shifts.length;
    const [x, y] = shifts[n]!;
    $('app').style.transform = `translate(${x}px, ${y}px)`;
  }, 3_600_000);
}

if (__SERVICE_WORKER__ && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

if (RELEASE) document.documentElement.dataset['release'] = RELEASE;
if (REACTIONS_KEY) {
  for (const [el, placement] of [[$('cardReact'), 'highlight'], [$('openFeedback'), undefined]] as const) {
    el.setAttribute('project-key', REACTIONS_KEY);
    el.setAttribute('endpoint', REACTIONS_ENDPOINT);
    if (REACTIONS_FEATURE_PREFIX) el.setAttribute('feature', REACTIONS_FEATURE_PREFIX + el.getAttribute('feature'));
    const m = reactionMeta(placement);
    if (m !== '{}') el.setAttribute('meta', m);
  }
  $('feedbackRow').hidden = false;
  // The elements read project-key when they upgrade, so define them only now.
  void import('@user-reactions/widget');
}
void loadMeta();
requestAnimationFrame(frame);
