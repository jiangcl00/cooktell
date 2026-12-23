import { defineConfig } from '@playwright/test';

/**
 * Clicks through the built app in a real Chrome, the way a phone shows it. Served under /cooktell/, like GitHub Pages
 * does. Two builds, and neither can reach a real family: "demo" has no Supabase settings and runs on the demo data,
 * "cloud" signs in to the stand-in server on this computer (e2e/cloud-server.mjs).
 */
const demo = 'http://localhost:4199/cooktell/';
const cloud = 'http://localhost:4197/cooktell/';
const cloudServer = 'http://localhost:4198';

const serve = (url: string, outDir: string, supabase: string) => ({
  command: `npm run build:e2e -w @cooktell/web -- --outDir ${outDir} && npm run preview:e2e -w @cooktell/web -- --outDir ${outDir} --port ${new URL(url).port}`,
  url,
  env: { VITE_SUPABASE_URL: supabase, VITE_SUPABASE_ANON_KEY: supabase && 'stand-in-public-key' },
  timeout: 90_000,
  reuseExistingServer: false,
});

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
    actionTimeout: 8_000, // a button that is not there fails soon, and says which one
    channel: 'chrome', // the one already installed, here and on GitHub's machines
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'demo', testIgnore: 'cloud.spec.ts', use: { baseURL: demo } },
    { name: 'cloud', testMatch: 'cloud.spec.ts', use: { baseURL: cloud } },
  ],
  webServer: [
    { command: 'node e2e/cloud-server.mjs', url: cloudServer, timeout: 60_000, reuseExistingServer: false },
    serve(demo, 'dist-e2e', ''),
    serve(cloud, 'dist-e2e-cloud', cloudServer),
  ],
});
