import { defineConfig, devices } from '@playwright/test';

// Several checkouts (or sessions) may run the tests at once, so the port comes from this folder's
// path: the same every time here (the config is read again by every worker), different elsewhere.
// CI has one checkout and keeps 4188. E2E_PORT overrides both.
const fromFolder = () => 4200 + ([...process.cwd()].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 1000, 7) % 700);
const PORT = Number(process.env.E2E_PORT) || (process.env.CI ? 4188 : fromFolder());

export default defineConfig({
  testDir: 'tests/e2e',
  // Keep the machine responsive: two browsers at a time is plenty.
  workers: 2,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  webServer: {
    command: `node tests/e2e/server.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}/ready.txt`,
    reuseExistingServer: false,
    timeout: 120000,
  },
  // Every test runs on all three browser engines, so a page that works in Chrome but not in
  // Safari or Firefox cannot get through. Run one with: npx playwright test --project=firefox
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Safari's engine: no WebP encoding, so the image fallback is exercised.
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
});
