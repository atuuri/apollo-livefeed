/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Turnstile site key; empty turns the check off (local development only). */
  readonly VITE_TURNSTILE_SITEKEY?: string;
  /** Cloudflare Web Analytics token; empty leaves the beacon out. */
  readonly VITE_CF_BEACON_TOKEN?: string;
  /** Public project key in the feedback service; empty leaves the reactions out. */
  readonly VITE_REACTIONS_KEY?: string;
  /** Feedback service base URL; default https://api.user-reactions.dev. */
  readonly VITE_REACTIONS_ENDPOINT?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
