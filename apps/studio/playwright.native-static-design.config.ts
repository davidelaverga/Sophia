// Exercise the real Studio with fictional Finch data at its HTTP boundary. No provider or preview server is used.
import { defineConfig } from '@playwright/test'
import { PROJECT } from './fixtures/data.ts'
import { tipSeenAt } from './e2e/tip-seen.ts'

const studio = 'http://127.0.0.1:5346'

export default defineConfig({
  testDir: './e2e-native-static-design',
  workers: 1,
  use: { baseURL: studio, browserName: 'chromium', storageState: tipSeenAt(studio), trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: 'pnpm exec vite --port 5346 --strictPort',
    url: studio,
    env: {
      VITE_DEV_PROJECT_ID: PROJECT,
      VITE_DEV_IDENTITIES: JSON.stringify([{ name: 'Founder', role: 'admin', token: 'synthetic-founder' }]),
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_PUBLISHABLE_KEY: '',
      VITE_SOPHIA_MANAGED_EXPLORE: '',
      VITE_SOPHIA_NATIVE_STATIC_DESIGN: '1',
      VITE_SOPHIA_CONVERSATIONS: '1',
    },
  },
})
