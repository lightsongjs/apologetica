import { defineConfig, devices } from '@playwright/test';

// PORT=4333: alt server decât cel de pe 4321, pornit poate din alt folder
const PORT = process.env.PORT ?? '4321';
const SITE = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: SITE,
    trace: 'on-first-retry',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: {
    command: `npm run dev -- --port ${PORT}`,
    url: SITE,
    reuseExistingServer: true,
  },
});
