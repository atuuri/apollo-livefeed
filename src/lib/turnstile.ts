// Cloudflare Turnstile, checked once when a session starts (docs/web-app-spec.md,
// "Delivery"). The widget is invisible unless Cloudflare wants an interaction;
// then it appears in its container. Without a site key (local development
// with the check turned off in the Worker) no script is loaded and the token
// is empty.

interface TurnstileApi {
  render(el: HTMLElement, o: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<TurnstileApi> | null = null;

function load(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!loading) {
    loading = new Promise<TurnstileApi>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SCRIPT;
      s.async = true;
      s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')));
      s.onerror = () => {
        loading = null;
        s.remove();
        reject(new Error('turnstile did not load'));
      };
      document.head.append(s);
    });
  }
  return loading;
}

/** Start fetching the Turnstile script now, so the check can begin as soon as it is needed. */
export function preloadTurnstile(siteKey: string): void {
  if (siteKey) load().catch(() => undefined);
}

/** A fresh token for one join. Rejects on error; the caller retries later. */
export function turnstileToken(siteKey: string, container: HTMLElement): Promise<string> {
  if (!siteKey) return Promise.resolve('');
  return load().then(
    (ts) =>
      new Promise<string>((resolve, reject) => {
        container.replaceChildren();
        let id = '';
        const done = (f: () => void) => {
          f();
          queueMicrotask(() => {
            try {
              ts.remove(id);
            } catch {
              /* already gone */
            }
            container.hidden = true;
          });
        };
        container.hidden = false;
        id = ts.render(container, {
          sitekey: siteKey,
          action: 'join',
          appearance: 'interaction-only',
          theme: 'dark',
          callback: (token: string) => done(() => resolve(token)),
          'error-callback': () => done(() => reject(new Error('turnstile error'))),
          'expired-callback': () => done(() => reject(new Error('turnstile expired'))),
          'timeout-callback': () => done(() => reject(new Error('turnstile timeout'))),
        });
      }),
  );
}
