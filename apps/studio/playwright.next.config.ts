import { defineConfig } from '@playwright/test'
import { tipSeenAt } from './e2e/tip-seen.ts'

// The Violet pilot's Home in the signed-in app (e2e-next/, VP-06): the Studio app on its fixture page with the pilot flag
// on (5194) and with it unset (5195), both behind fixtures/next-app.tsx (vite.next.config.ts). Simulated: the API is
// answered in the page. These specs are not part of the repository's required browser check (playwright.config.ts runs
// e2e/ only); run them on their own: `playwright test -c playwright.next.config.ts`.
// `SOPHIA_CHROME` names a Chrome or Chromium to use instead of the one Playwright installs (a machine without it).
const on = 'http://127.0.0.1:5194'
const off = 'http://127.0.0.1:5195'
const chrome = process.env.SOPHIA_CHROME

export default defineConfig({
  testDir: 'e2e-next',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: on,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    viewport: { width: 1280, height: 800 },
    storageState: tipSeenAt(on, off),
    ...(chrome ? { launchOptions: { executablePath: chrome } } : {}),
  },
  webServer: [
    {
      command: 'pnpm exec vite --config vite.next.config.ts',
      url: `${on}/app.html`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'SOPHIA_NEXT_PAGE=off pnpm exec vite --config vite.next.config.ts',
      url: `${off}/app.html`,
      reuseExistingServer: !process.env.CI,
    },
  ],
})
