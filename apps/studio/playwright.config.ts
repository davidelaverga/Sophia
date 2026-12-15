import { defineConfig } from '@playwright/test'
import { tipSeenAt } from './e2e/tip-seen.ts'

// The room's preservation checks (e2e/, LFE-00's BASE cases) in Chromium, against the fixture page (fixtures/room.html):
// the real Studio components over labelled fixture data, with no API and no call. `@phone` checks run at 390×844 on a
// touch screen; the others on a desktop.
const fixtures = 'http://127.0.0.1:5199'

export default defineConfig({
  testDir: 'e2e',
  // The @reliability suite measures; it runs only through playwright.reliability.config.ts (reliability-measure.md).
  // Signed live Work runs through node:test with disposable PostgreSQL.
  testIgnore: ['reliability/**', '**/e2e/creative-flow/live-work.db.test.mjs'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: fixtures,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    storageState: tipSeenAt(fixtures, 'http://127.0.0.1:5198'),
  },
  projects: [
    { name: 'desktop', grepInvert: /@phone/, use: { viewport: { width: 1280, height: 800 } } },
    {
      name: 'phone',
      grep: /@phone/,
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
    },
  ],
  webServer: [
    {
      command: 'pnpm exec vite --config vite.fixtures.config.ts',
      url: `${fixtures}/room.html`,
      reuseExistingServer: !process.env.CI,
    },
    // The Studio app itself, signed in by a synthetic Auth service (vite.app.config.ts, e2e/app-auth.spec.ts).
    {
      command: 'pnpm exec vite --config vite.app.config.ts',
      url: 'http://127.0.0.1:5198/app.html',
      reuseExistingServer: !process.env.CI,
    },
  ],
})
