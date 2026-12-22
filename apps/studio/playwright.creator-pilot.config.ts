import { defineConfig } from '@playwright/test'
import { tipSeenAt } from './e2e/tip-seen.ts'

const port = '5186'
const origin = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: './e2e-creator-pilot',
  outputDir: './test-results/creator-pilot',
  workers: 1,
  use: {
    baseURL: origin,
    browserName: 'chromium',
    serviceWorkers: 'block',
    storageState: tipSeenAt(origin),
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: 'pnpm exec vite --config vite.app.config.ts',
    url: `${origin}/app.html`,
    reuseExistingServer: false,
    env: {
      SOPHIA_APP_FIXTURE_PORT: port,
      NODE_ENV: 'production',
      VITE_API_URL: '',
      VITE_SOPHIA_CREATIVE_FLOW_LIVE_WORK: '1',
      VITE_SOPHIA_CREATIVE_FLOW_RESEARCH_EXPLORE: '1',
      VITE_SOPHIA_NATIVE_RESOURCES: '1',
      VITE_SOPHIA_CONVERSATIONS: '1',
      VITE_SOPHIA_MANAGED_EXPLORE: '1',
      VITE_SOPHIA_NATIVE_INTERACTIVE: '1',
      VITE_SOPHIA_PREVIEW_ORIGIN: 'http://127.0.0.1:5186',
      VITE_SOPHIA_CREATIVE_FLOW_RESOURCE_SIMULATION: '0',
      VITE_SOPHIA_CREATIVE_FLOW_ASK_SIMULATION: '0',
      VITE_SOPHIA_LOCAL_CREATIVE_FLOW: '',
    },
  },
})
