import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT) || 4188;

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
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Safari's engine: no WebP encoding, so the image fallback is exercised.
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: /studio\.spec\.js/ },
  ],
});
