import { defineConfig } from '@playwright/test';

/** Runs against a production build (`npm run build` first) and the real upstream feeds. */
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://localhost:3461', trace: 'retain-on-failure' },
  webServer: [
    { command: 'npx next start -p 3461', url: 'http://localhost:3461/privacy', timeout: 120_000 },
    // Same build with the NDMA SACHET feed made unreachable.
    { command: 'npx next start -p 3462', url: 'http://localhost:3462/privacy', timeout: 120_000, env: { NODE_OPTIONS: '--require ./e2e/break-feed.cjs' } },
  ],
});
