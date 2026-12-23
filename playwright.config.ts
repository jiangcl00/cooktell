import { defineConfig } from '@playwright/test';

/**
 * Clicks through the built app in a real Chrome, the way a phone shows it. Runs on the demo data: the build gets no
 * Supabase settings, so these tests can never reach a real family. Served under /cooktell/, like GitHub Pages does.
 */
const url = 'http://localhost:4199/cooktell/';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'e2e/results',
  timeout: 30_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL: url,
    channel: 'chrome', // the one already installed, here and on GitHub's machines
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run build:e2e -w @cooktell/web && npm run preview:e2e -w @cooktell/web',
    url,
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' },
    timeout: 90_000,
    reuseExistingServer: false,
  },
});
