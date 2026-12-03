import { defineConfig, loadEnv, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

/** Writes sw.js with the list of shell files and a version from their names. */
function serviceWorker(): Plugin {
  return {
    name: 'apollo-live-feed-sw',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && !f.endsWith('.woff') && f !== 'index.html');
      const shell = ['/', '/favicon.svg', '/manifest.webmanifest', ...files.map((f) => '/' + f)];
      const version = createHash('sha256').update(shell.join('\n')).digest('hex').slice(0, 12);
      const src = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8')
        .replace('__VERSION__', version)
        .replace('__SHELL__', JSON.stringify(shell));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
    },
  };
}

/** Cloudflare Web Analytics (cookieless), only when a token is given. */
function analytics(token: string): Plugin {
  return {
    name: 'apollo-live-feed-analytics',
    transformIndexHtml(html) {
      if (!token) return html;
      const tag = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${JSON.stringify({ token })}'></script>`;
      return html.replace('</body>', `${tag}\n</body>`);
    },
  };
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    define: {
      // ?at= and the x-test-now header: development builds only.
      __TEST_CLOCK__: JSON.stringify(mode !== 'production'),
      __SERVICE_WORKER__: JSON.stringify(command === 'build'),
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      assetsInlineLimit: 0,
    },
    plugins: [serviceWorker(), analytics(env['VITE_CF_BEACON_TOKEN'] ?? '')],
    server: {
      // `npm run dev` serves the UI; /api and /meta go to the mock (npm run mock)
      // or a local Worker (wrangler dev) on MOCK_URL.
      proxy: {
        '/api': { target: process.env['API_URL'] ?? 'http://localhost:8788', changeOrigin: false },
        '/meta': { target: process.env['API_URL'] ?? 'http://localhost:8788', changeOrigin: false },
      },
    },
  };
});
