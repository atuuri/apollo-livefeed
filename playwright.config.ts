import { defineConfig } from '@playwright/test';

// The built UI (npm run build:dev) against the placeholder API (mock/).
const PORT = 8790;
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1280, height: 800 } },
  webServer: {
    command: `npx tsx mock/server.ts --port ${PORT}`,
    url: `http://localhost:${PORT}/meta/run.json`,
    reuseExistingServer: false,
  },
});
