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
  /** Prefix for the two feedback feature names, e.g. "preview-" on the preview site; empty in production. */
  readonly VITE_REACTIONS_FEATURE_PREFIX?: string;
  /** Release id of this build, e.g. "2026-12-06.42" (set by the deploy workflow); sent as meta.release with ratings and feedback texts. Empty sends no meta. */
  readonly VITE_RELEASE?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
