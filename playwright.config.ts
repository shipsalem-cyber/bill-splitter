import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  timeout: 45_000,
  use: { channel: 'chrome', viewport: { width: 375, height: 812 } },
  webServer: [
    { command: 'npm run build && npm run preview -- --port 5198 --strictPort', url: 'http://localhost:5198', reuseExistingServer: false },
    { command: 'npm run dev -- --port 5199 --strictPort --bypass-lock', url: 'http://localhost:5199', reuseExistingServer: false },
  ],
});
