import { defineConfig } from '@playwright/test'
import base from './playwright.native-static-design.config.ts'
import { tipSeenAt } from './e2e/tip-seen.ts'

const port = 5368
const url = `http://127.0.0.1:${String(port)}`
const defaults = Array.isArray(base.webServer) ? undefined : base.webServer?.env
const off = `http://127.0.0.1:${String(port + 1)}`

export default defineConfig({
  ...base,
  testDir: './e2e-native-interactive',
  outputDir: './test-results/native-interactive',
  expect: { timeout: 12_000 },
  use: { ...base.use, baseURL: url, storageState: tipSeenAt(url, off) },
  webServer: [true, false].map((on, index) => ({
    command: `pnpm exec vite --port ${String(port + index)} --strictPort`,
    url: `http://127.0.0.1:${String(port + index)}`,
    env: {
      ...defaults,
      VITE_SOPHIA_MANAGED_EXPLORE: '1',
      VITE_SOPHIA_NATIVE_INTERACTIVE: on ? '1' : '',
      VITE_SOPHIA_CREATIVE_FLOW_RESEARCH_EXPLORE: on ? '1' : '',
      VITE_SOPHIA_PREVIEW_ORIGIN: 'https://finch-preview.invalid',
    },
  })),
})
