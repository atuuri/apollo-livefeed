/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Turnstile site key; empty turns the check off (local development only). */
  readonly VITE_TURNSTILE_SITEKEY?: string;
  /** Cloudflare Web Analytics token; empty leaves the beacon out. */
  readonly VITE_CF_BEACON_TOKEN?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
