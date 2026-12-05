import { defineConfig } from '@playwright/test'
import { tipSeenAt } from './e2e/tip-seen.ts'
import studio from './playwright.config.ts'

const port = 5261
const app = `http://127.0.0.1:${String(port)}`

export default defineConfig(studio, {
  testMatch: '**/melih-pilot-fixtures.spec.ts',
  use: { baseURL: app, storageState: tipSeenAt(app) },
  webServer: {
    command: 'pnpm exec vite --config vite.app.config.ts --host 127.0.0.1 --strictPort',
    env: { SOPHIA_APP_FIXTURE_PORT: String(port) },
    url: `${app}/app.html`,
    reuseExistingServer: false,
  },
})
